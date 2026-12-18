import type { PullRequest, ScmPort } from "@vegapunk/contract";
import type { GitHubAdapterConfig } from "./config.js";
import { AdapterNotImplementedError, AdapterParseError } from "./errors.js";
import { requestJson, type FetchLike } from "./http.js";

export interface GitHubClientDeps {
  config: GitHubAdapterConfig;
  fetchImpl?: FetchLike;
}

interface RawGitHubPullRequest {
  number?: unknown;
  html_url?: unknown;
  state?: unknown;
  merged_at?: unknown;
  head?: {
    ref?: unknown;
  };
}

interface RawCheckRunsResponse {
  total_count?: unknown;
  check_runs?: unknown;
}

interface RawCheckRun {
  name?: unknown;
  status?: unknown;
  conclusion?: unknown;
}

interface RawCombinedStatusResponse {
  state?: unknown;
  statuses?: unknown;
}

interface RawCommitStatus {
  context?: unknown;
  state?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mapPullRequest(raw: unknown): PullRequest {
  if (!isRecord(raw)) {
    throw new AdapterParseError("GitHub", "Pull request entry is not an object.");
  }
  const pr = raw as RawGitHubPullRequest;
  if (
    typeof pr.number !== "number" ||
    !Number.isInteger(pr.number) ||
    typeof pr.html_url !== "string" ||
    typeof pr.state !== "string" ||
    !isRecord(pr.head) ||
    typeof pr.head.ref !== "string"
  ) {
    throw new AdapterParseError(
      "GitHub",
      "Pull request entry is missing required fields (number, html_url, state, head.ref)."
    );
  }

  let state: PullRequest["state"];
  if (typeof pr.merged_at === "string" && pr.merged_at.length > 0) {
    state = "merged";
  } else if (pr.state === "open" || pr.state === "closed") {
    state = pr.state;
  } else {
    throw new AdapterParseError(
      "GitHub",
      `Unexpected pull request state '${pr.state}'.`
    );
  }

  return {
    number: pr.number,
    url: pr.html_url,
    headBranch: pr.head.ref,
    state,
  };
}

const PASSING_CONCLUSIONS = new Set(["success", "neutral", "skipped"]);

/** Shared HTTP client for GitHub REST API v3 endpoints scoped to the target fork. */
export class GitHubApiClient {
  private readonly config: GitHubAdapterConfig;
  private readonly fetchImpl?: FetchLike;

  constructor(deps: GitHubClientDeps) {
    this.config = deps.config;
    this.fetchImpl = deps.fetchImpl;
  }

  get defaultBranch(): string {
    return this.config.defaultBranch;
  }

  private buildHeaders(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.config.token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "vegapunk-gates",
    };
  }

  private repoUrl(path: string): string {
    return `${this.config.apiBaseUrl}/repos/${encodeURIComponent(
      this.config.owner
    )}/${encodeURIComponent(this.config.repo)}${path}`;
  }

  async findPullRequestsByHead(headBranch: string): Promise<PullRequest[]> {
    const url = new URL(this.repoUrl("/pulls"));
    url.searchParams.set("head", `${this.config.owner}:${headBranch}`);
    url.searchParams.set("state", "all");
    url.searchParams.set("per_page", "10");

    const { data } = await requestJson<unknown>({
      adapter: "GitHub",
      url: url.toString(),
      headers: this.buildHeaders(),
      timeoutMs: this.config.timeoutMs,
      fetchImpl: this.fetchImpl,
      secrets: [this.config.token],
    });

    if (!Array.isArray(data)) {
      throw new AdapterParseError(
        "GitHub",
        "Expected JSON array from GET /pulls."
      );
    }
    return data.map(mapPullRequest);
  }

  async getRefHealth(ref: string): Promise<{
    ciGreen: boolean;
    sonarGateOk: boolean;
  }> {
    const checkRunsUrl = this.repoUrl(
      `/commits/${encodeURIComponent(ref)}/check-runs?per_page=100`
    );
    const statusUrl = this.repoUrl(
      `/commits/${encodeURIComponent(ref)}/status`
    );

    const [checkRunsRes, statusRes] = await Promise.all([
      requestJson<RawCheckRunsResponse>({
        adapter: "GitHub",
        url: checkRunsUrl,
        headers: this.buildHeaders(),
        timeoutMs: this.config.timeoutMs,
        fetchImpl: this.fetchImpl,
        secrets: [this.config.token],
      }),
      requestJson<RawCombinedStatusResponse>({
        adapter: "GitHub",
        url: statusUrl,
        headers: this.buildHeaders(),
        timeoutMs: this.config.timeoutMs,
        fetchImpl: this.fetchImpl,
        secrets: [this.config.token],
      }),
    ]);

    if (
      !isRecord(checkRunsRes.data) ||
      !Array.isArray(checkRunsRes.data.check_runs)
    ) {
      throw new AdapterParseError(
        "GitHub",
        "Expected 'check_runs' array in commit check-runs response."
      );
    }
    if (
      !isRecord(statusRes.data) ||
      typeof statusRes.data.state !== "string" ||
      !Array.isArray(statusRes.data.statuses)
    ) {
      throw new AdapterParseError(
        "GitHub",
        "Expected 'state' and 'statuses' array in combined commit status response."
      );
    }

    let checkRunsGreen = true;
    let sonarCheckFound = false;
    let sonarCheckOk = true;

    for (const rawRun of checkRunsRes.data.check_runs) {
      if (!isRecord(rawRun) || typeof rawRun.status !== "string") {
        throw new AdapterParseError(
          "GitHub",
          "Malformed check run entry in commit check-runs response."
        );
      }
      const run = rawRun as RawCheckRun;
      const runPassed =
        run.status === "completed" &&
        typeof run.conclusion === "string" &&
        PASSING_CONCLUSIONS.has(run.conclusion);
      if (!runPassed) {
        checkRunsGreen = false;
      }
      if (typeof run.name === "string" && /sonar/i.test(run.name)) {
        sonarCheckFound = true;
        if (!runPassed) {
          sonarCheckOk = false;
        }
      }
    }

    const statuses = statusRes.data.statuses;
    const commitStatusesGreen =
      statuses.length === 0 || statusRes.data.state === "success";
    for (const rawStatus of statuses) {
      if (!isRecord(rawStatus) || typeof rawStatus.state !== "string") {
        throw new AdapterParseError(
          "GitHub",
          "Malformed status entry in combined commit status response."
        );
      }
      const st = rawStatus as RawCommitStatus;
      if (typeof st.context === "string" && /sonar/i.test(st.context)) {
        sonarCheckFound = true;
        if (st.state !== "success") {
          sonarCheckOk = false;
        }
      }
    }

    const ciGreen = checkRunsGreen && commitStatusesGreen;
    return {
      ciGreen,
      sonarGateOk: sonarCheckFound ? sonarCheckOk : ciGreen,
    };
  }
}

/**
 * Day 1 ScmPort adapter scaffold backed by GitHub REST APIs for read/lookup operations.
 * Mutating and git-CLI ScmPort methods remain explicitly deferred to Day 2.
 */
export class GitHubScmAdapter implements ScmPort {
  private readonly client: GitHubApiClient;

  constructor(depsOrClient: GitHubClientDeps | GitHubApiClient) {
    this.client =
      depsOrClient instanceof GitHubApiClient
        ? depsOrClient
        : new GitHubApiClient(depsOrClient);
  }

  async findPullRequest(headBranch: string): Promise<PullRequest | null> {
    if (!headBranch.trim()) {
      return null;
    }
    const matches = await this.client.findPullRequestsByHead(headBranch);
    return matches[0] ?? null;
  }

  async mainStatus(): Promise<{ ciGreen: boolean; sonarGateOk: boolean }> {
    return this.client.getRefHealth(this.client.defaultBranch);
  }

  async pushBranch(
    _worktree: string,
    _branch: string
  ): Promise<{ commitSha: string }> {
    throw new AdapterNotImplementedError("ScmPort", "pushBranch", "Day 2");
  }

  async openPullRequest(
    _branch: string,
    _title: string,
    _body: string
  ): Promise<PullRequest> {
    throw new AdapterNotImplementedError("ScmPort", "openPullRequest", "Day 2");
  }

  async mergePullRequest(_prNumber: number): Promise<void> {
    throw new AdapterNotImplementedError("ScmPort", "mergePullRequest", "Day 2");
  }

  async labelPullRequest(_prNumber: number, _label: string): Promise<void> {
    throw new AdapterNotImplementedError("ScmPort", "labelPullRequest", "Day 2");
  }

  async revertMerged(_prNumber: number): Promise<PullRequest> {
    throw new AdapterNotImplementedError("ScmPort", "revertMerged", "Day 2");
  }
}
