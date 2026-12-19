import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Clock, Policy, SonarIssue } from "@vegapunk/contract";
import type { GitHubAdapterConfig, SonarAdapterConfig } from "./config.js";
import { AdapterCommandError, AdapterHttpError } from "./errors.js";
import type { CommandExecutor } from "./exec.js";
import { TestsGreenGate } from "./gates.js";
import { GitHubScmAdapter } from "./github.js";
import type { FetchLike } from "./http.js";
import {
  SonarPrGate,
  evaluateFullGatePipeline,
} from "./pr-gates.js";
import { reconcileBootState } from "./reconciliation.js";
import { SonarIssueSourceAdapter, SonarQualityAdapter } from "./sonarqube.js";
import { ContainerTestRunnerAdapter } from "./test-runner.js";
import { GitWorktreeAdapter } from "./worktree.js";

export interface ChaosScenarioResult {
  id: string;
  title: string;
  mode: "simulated" | "real_local_git";
  passed: boolean;
  observedOutcome: string;
  duplicatePrs: number;
  duplicateBranches: number;
  cleanedUp: boolean;
  evidence: Record<string, unknown>;
}

export interface ChaosMatrixReport {
  total: number;
  passed: number;
  failed: number;
  results: ChaosScenarioResult[];
}

const FAST_CLOCK: Clock = {
  now: () => new Date("2026-12-20T01:00:00Z"),
  sleep: async () => {},
};

const CHAOS_POLICY: Policy = {
  version: 1,
  shiftHours: 8,
  maxIssues: 40,
  concurrency: 2,
  autoMerge: true,
  maxChangedLines: 40,
  neverAutoMerge: ["VULNERABILITY", "SECURITY_HOTSPOT"],
  budget: { maxUsd: 25, maxTirionRuns: 80, tirionTimeoutMs: 900_000 },
  patrol: { pollMs: 300_000 },
};

const CHAOS_ISSUE: SonarIssue = {
  key: "VP-CHAOS-1",
  rule: "typescript:S2310",
  type: "CODE_SMELL",
  severity: "MAJOR",
  file: "src/app.ts",
  line: 1,
  message: "Avoid reassigning loop counter",
  effortMinutes: 10,
};

const SONAR_TEST_CONFIG: SonarAdapterConfig = {
  baseUrl: "https://sonarcloud.io",
  token: `sim-${randomUUID()}`,
  projectKey: "Sourjya-Saha_marked",
  timeoutMs: 2_000,
};

const GH_TEST_CONFIG: GitHubAdapterConfig = {
  apiBaseUrl: "https://api.github.com",
  token: `sim-${randomUUID()}`,
  owner: "Sourjya-Saha",
  repo: "marked",
  defaultBranch: "master",
  timeoutMs: 2_000,
};

function jsonRes(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

const FIXED_GIT_PATHS = [
  "/usr/bin/git",
  "/bin/git",
  "/usr/local/bin/git",
  "/opt/homebrew/bin/git",
  "C:\\Program Files\\Git\\cmd\\git.exe",
  "C:\\Program Files\\Git\\bin\\git.exe",
];

function resolveGitBinary(): string {
  for (const candidate of FIXED_GIT_PATHS) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    "Could not locate git executable in fixed system directories."
  );
}

function execGit(args: string[]): string {
  return execFileSync(resolveGitBinary(), args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function initBareAndSeedRepo(sandbox: string): {
  bareRepo: string;
  seedRepo: string;
} {
  const bareRepo = join(sandbox, "remote.git");
  const seedRepo = join(sandbox, "seed");
  execGit(["init", "--bare", "--initial-branch=master", bareRepo]);
  execGit(["clone", bareRepo, seedRepo]);
  execGit(["-C", seedRepo, "config", "user.name", "Chaos"]);
  execGit(["-C", seedRepo, "config", "user.email", "chaos@example.com"]);
  mkdirSync(join(seedRepo, "src"), { recursive: true });
  writeFileSync(join(seedRepo, "src", "app.ts"), "export const v = 1;\n");
  execGit(["-C", seedRepo, "add", "."]);
  execGit(["-C", seedRepo, "commit", "-m", "init"]);
  execGit(["-C", seedRepo, "push", "origin", "HEAD:refs/heads/master"]);
  return { bareRepo, seedRepo };
}

/**
 * Executes the deterministic real-adapter chaos matrix using actual `packages/gates`
 * adapter & gate classes against controlled local mocks and isolated temp git repos.
 */
export async function runRealAdapterChaosMatrix(): Promise<ChaosMatrixReport> {
  const results: ChaosScenarioResult[] = [];
  const tempRoots: string[] = [];

  const makeSandbox = (prefix: string) => {
    const dir = mkdtempSync(join(tmpdir(), prefix));
    tempRoots.push(dir);
    return dir;
  };

  try {
    // 1. SonarCloud API timeout -> inconclusive (never pass), token redacted
    {
      const timeoutFetch: FetchLike = async () => {
        throw new Error(`request timed out using ${SONAR_TEST_CONFIG.token}`);
      };
      const quality = new SonarQualityAdapter({
        config: SONAR_TEST_CONFIG,
        fetchImpl: timeoutFetch,
      });
      const gate = new SonarPrGate({
        quality,
        clock: FAST_CLOCK,
        pollerConfig: { pollIntervalMs: 1, maxAttempts: 2, timeoutMs: 2, s3MeasuredBaselineMs: 60_000 },
      });
      const res = await gate.run({
        issue: CHAOS_ISSUE,
        worktree: join(tmpdir(), "wt"),
        prNumber: 1,
        policy: CHAOS_POLICY,
      });
      const safeMsg = !res.reason.includes(SONAR_TEST_CONFIG.token);
      results.push({
        id: "C01_sonar_timeout",
        title: "SonarCloud API timeout routes to inconclusive without token leak",
        mode: "simulated",
        passed: res.status === "inconclusive" && safeMsg,
        observedOutcome: res.status,
        duplicatePrs: 0,
        duplicateBranches: 0,
        cleanedUp: true,
        evidence: { reason: res.reason },
      });
    }

    // 2. SonarCloud rate limiting (429)
    {
      const rateFetch: FetchLike = async () =>
        jsonRes({ errors: [{ msg: "Rate limit" }] }, 429, { "Retry-After": "30" });
      const source = new SonarIssueSourceAdapter({
        config: SONAR_TEST_CONFIG,
        fetchImpl: rateFetch,
      });
      let caughtRateLimited = false;
      try {
        await source.listOpenIssues(5);
      } catch (err) {
        caughtRateLimited =
          err instanceof AdapterHttpError &&
          err.rateLimited &&
          err.retryAfterSeconds === 30;
      }
      const gate = new SonarPrGate({
        quality: new SonarQualityAdapter({
          config: SONAR_TEST_CONFIG,
          fetchImpl: rateFetch,
        }),
        clock: FAST_CLOCK,
      });
      const gateRes = await gate.run({
        issue: CHAOS_ISSUE,
        worktree: join(tmpdir(), "wt"),
        prNumber: 2,
        policy: CHAOS_POLICY,
      });
      results.push({
        id: "C02_sonar_rate_limit",
        title: "SonarCloud 429 rate limiting captured and classified inconclusive",
        mode: "simulated",
        passed: caughtRateLimited && gateRes.status === "inconclusive",
        observedOutcome: gateRes.status,
        duplicatePrs: 0,
        duplicateBranches: 0,
        cleanedUp: true,
        evidence: gateRes.evidence,
      });
    }

    // 3. GitHub API timeout
    {
      const scm = new GitHubScmAdapter({
        config: GH_TEST_CONFIG,
        fetchImpl: async () => {
          throw new Error(`ETIMEDOUT with ${GH_TEST_CONFIG.token}`);
        },
      });
      let safeTimeout = false;
      try {
        await scm.findPullRequest("vegapunk/VP-CHAOS-1");
      } catch (err) {
        safeTimeout =
          err instanceof AdapterHttpError &&
          err.status === 0 &&
          !err.message.includes(GH_TEST_CONFIG.token);
      }
      results.push({
        id: "C03_github_timeout",
        title: "GitHub API timeout throws sanitized AdapterHttpError(0)",
        mode: "simulated",
        passed: safeTimeout,
        observedOutcome: safeTimeout ? "sanitized_timeout_error" : "unexpected",
        duplicatePrs: 0,
        duplicateBranches: 0,
        cleanedUp: true,
        evidence: {},
      });
    }

    // 4. GitHub API rate limiting (403 x-ratelimit-remaining: 0)
    {
      const scm = new GitHubScmAdapter({
        config: GH_TEST_CONFIG,
        fetchImpl: async () =>
          jsonRes({ message: "API rate limit exceeded" }, 403, {
            "x-ratelimit-remaining": "0",
            "Retry-After": "60",
          }),
      });
      let rateLimited = false;
      try {
        await scm.mainStatus();
      } catch (err) {
        rateLimited = err instanceof AdapterHttpError && err.rateLimited;
      }
      results.push({
        id: "C04_github_rate_limit",
        title: "GitHub 403 rate limit detected cleanly",
        mode: "simulated",
        passed: rateLimited,
        observedOutcome: rateLimited ? "rate_limited" : "unexpected",
        duplicatePrs: 0,
        duplicateBranches: 0,
        cleanedUp: true,
        evidence: {},
      });
    }

    // 5. Interrupted branch push + idempotent retry on real local bare git repo
    {
      const sandbox = makeSandbox("vp-chaos-push-");
      const { bareRepo, seedRepo } = initBareAndSeedRepo(sandbox);
      const wtAdapter = new GitWorktreeAdapter({
        repoDir: seedRepo,
        worktreesDir: join(sandbox, "wt"),
      });
      const wt = await wtAdapter.prepare(CHAOS_ISSUE.key, "master");
      writeFileSync(join(wt, "src", "app.ts"), "export const v = 2;\n");

      let failNextPush = true;
      const flakyExec: CommandExecutor = async (req) => {
        if (failNextPush && req.args.includes("push")) {
          failNextPush = false;
          return {
            exitCode: 1,
            stdout: "",
            stderr: "fatal: simulated network drop during push",
            durationMs: 10,
            timedOut: false,
          };
        }
        const { execCommand } = await import("./exec.js");
        return execCommand(req);
      };

      const scm = new GitHubScmAdapter({
        config: GH_TEST_CONFIG,
        fetchImpl: async () => jsonRes([]),
        execImpl: flakyExec,
        remoteUrl: bareRepo,
        shiftId: "chaos-1",
      });

      let firstFailed = false;
      try {
        await scm.pushBranch(wt, `vegapunk/${CHAOS_ISSUE.key}`);
      } catch (err) {
        firstFailed = err instanceof AdapterCommandError;
      }
      const second = await scm.pushBranch(wt, `vegapunk/${CHAOS_ISSUE.key}`);
      const third = await scm.pushBranch(wt, `vegapunk/${CHAOS_ISSUE.key}`);
      const refsOut = execGit(["-C", bareRepo, "branch", "--list"]);
      const branchMatches = refsOut
        .split(/\r?\n/)
        .filter((l) => l.includes(`vegapunk/${CHAOS_ISSUE.key}`)).length;
      await wtAdapter.remove(CHAOS_ISSUE.key);

      results.push({
        id: "C05_interrupted_push",
        title: "Interrupted branch push recovers idempotently with 1 remote branch",
        mode: "real_local_git",
        passed:
          firstFailed &&
          second.commitSha === third.commitSha &&
          branchMatches === 1 &&
          !existsSync(wt),
        observedOutcome: `sha=${second.commitSha}`,
        duplicatePrs: 0,
        duplicateBranches: Math.max(0, branchMatches - 1),
        cleanedUp: !existsSync(wt),
        evidence: { branchMatches, commitSha: second.commitSha },
      });
    }

    // 6 & 7. PR creation interrupted + PR already exists (422 race & existing lookup)
    {
      let createCalls = 0;
      const openPr = {
        number: 501,
        html_url: "https://github.com/Sourjya-Saha/marked/pull/501",
        state: "open",
        head: { ref: `vegapunk/${CHAOS_ISSUE.key}` },
      };
      let prCreatedOnServer = false;
      const raceFetch: FetchLike = async (input, init) => {
        const method = init?.method ?? "GET";
        if (method === "GET" && String(input).includes("/pulls?")) {
          return jsonRes(prCreatedOnServer ? [openPr] : []);
        }
        if (method === "POST" && String(input).endsWith("/pulls")) {
          createCalls += 1;
          prCreatedOnServer = true;
          return jsonRes({ message: "Already exists" }, 422);
        }
        throw new Error(`Unexpected ${method} ${String(input)}`);
      };
      const scm = new GitHubScmAdapter({
        config: GH_TEST_CONFIG,
        fetchImpl: raceFetch,
      });
      const first = await scm.openPullRequest(
        `vegapunk/${CHAOS_ISSUE.key}`,
        "fix",
        "body"
      );
      const second = await scm.openPullRequest(
        `vegapunk/${CHAOS_ISSUE.key}`,
        "fix",
        "body"
      );

      // Reconcile checkpoint that missed open_pr while GitHub already holds PR #501
      const recon = await reconcileBootState({
        shiftId: "chaos-1",
        baseRef: "master",
        checkpoints: [
          {
            issueKey: CHAOS_ISSUE.key,
            shiftId: "chaos-1",
            phase: "after_superstep",
            completedNodeIds: ["claim", "prepare_wt", "fix", "local_checks", "commit_push"],
            nextNodeIds: ["open_pr"],
            issue: CHAOS_ISSUE,
          },
        ],
        ledgerEvents: [],
        ports: { scm },
      });

      results.push({
        id: "C06_C07_pr_interrupted_and_exists",
        title: "Interrupted PR creation / 422 race & boot reconciliation avoid duplicate PRs",
        mode: "simulated",
        passed:
          first.number === 501 &&
          second.number === 501 &&
          createCalls === 1 &&
          recon.disagreements.some((d) => d.kind === "checkpoint_behind_scm"),
        observedOutcome: `pr=#${first.number}`,
        duplicatePrs: 0,
        duplicateBranches: 0,
        cleanedUp: true,
        evidence: { createCalls, disagreements: recon.disagreements },
      });
    }

    // 8. Merge response lost/delayed (409 after server merged) + reconciliation
    {
      let mergeAttempts = 0;
      const scm = new GitHubScmAdapter({
        config: GH_TEST_CONFIG,
        fetchImpl: async (input, init) => {
          const url = String(input);
          const method = init?.method ?? "GET";
          if (method === "GET" && url.endsWith("/pulls/600")) {
            return jsonRes({
              number: 600,
              html_url: "https://github.com/Sourjya-Saha/marked/pull/600",
              state: mergeAttempts === 0 ? "open" : "closed",
              merged: mergeAttempts > 0,
              merged_at: mergeAttempts > 0 ? "2026-12-20T01:00:00Z" : null,
              head: { ref: `vegapunk/${CHAOS_ISSUE.key}` },
            });
          }
          if (method === "PUT" && url.endsWith("/pulls/600/merge")) {
            mergeAttempts += 1;
            return jsonRes({ message: "Already merged" }, 409);
          }
          throw new Error(`Unexpected ${method} ${url}`);
        },
      });
      await scm.mergePullRequest(600);
      await scm.mergePullRequest(600);
      results.push({
        id: "C08_merge_response_lost",
        title: "Lost/409 merge response verifies merged state idempotently",
        mode: "simulated",
        passed: mergeAttempts === 1,
        observedOutcome: "idempotent_merge_confirmed",
        duplicatePrs: 0,
        duplicateBranches: 0,
        cleanedUp: true,
        evidence: { mergeAttempts },
      });
    }

    // 9. Worktree cleanup failure & stale directory recovery
    {
      const sandbox = makeSandbox("vp-chaos-wt-");
      const { seedRepo } = initBareAndSeedRepo(sandbox);
      const wtDir = join(sandbox, "wt");
      const adapter = new GitWorktreeAdapter({
        repoDir: seedRepo,
        worktreesDir: wtDir,
      });
      // Plant stale non-git directory where worktree should go
      const stalePath = join(wtDir, CHAOS_ISSUE.key);
      mkdirSync(stalePath, { recursive: true });
      writeFileSync(join(stalePath, "stale.txt"), "junk");

      const prepared = await adapter.prepare(CHAOS_ISSUE.key, "master");
      const recoveredValidWt = existsSync(join(prepared, "src", "app.ts"));

      // Simulate failing worktree.remove during boot reconciliation (must warn, not crash)
      const recon = await reconcileBootState({
        shiftId: "chaos-1",
        baseRef: "master",
        checkpoints: [],
        ledgerEvents: [
          {
            v: 1,
            id: "chaos-1:VP-CHAOS-1:pr_merged:1",
            seq: 1,
            ts: "2026-12-20T01:00:00Z",
            shiftId: "chaos-1",
            agent: "shaka",
            type: "pr_merged",
            issueKey: CHAOS_ISSUE.key,
            state: "MERGED",
            message: "Merged PR #1",
            evidence: { prUrl: "https://github.com/Sourjya-Saha/marked/pull/1" },
          },
        ],
        existingWorktreeKeys: [CHAOS_ISSUE.key],
        ports: {
          scm: { findPullRequest: async () => null },
          worktree: {
            prepare: async () => prepared,
            reset: async () => {},
            remove: async () => {
              throw new Error("EBUSY: directory locked");
            },
          },
        },
      });

      await adapter.remove(CHAOS_ISSUE.key);
      results.push({
        id: "C09_worktree_cleanup_failure",
        title: "Stale worktree recovery & non-fatal cleanup error handling on boot",
        mode: "real_local_git",
        passed:
          recoveredValidWt &&
          recon.warnings.some((w) => w.includes("EBUSY")) &&
          !existsSync(prepared),
        observedOutcome: "recovered_and_warned",
        duplicatePrs: 0,
        duplicateBranches: 0,
        cleanedUp: !existsSync(prepared),
        evidence: { warnings: recon.warnings },
      });
    }

    // 10. Docker container timeout -> docker rm -f cleanup + TestsGreenGate inconclusive
    {
      const wt = makeSandbox("vp-chaos-docker-");
      let rmCalled = false;
      const runner = new ContainerTestRunnerAdapter({
        execImpl: async (req) => {
          if (req.args[0] === "rm") {
            rmCalled = true;
            return { exitCode: 0, stdout: "", stderr: "", durationMs: 5, timedOut: false };
          }
          return {
            exitCode: 1,
            stdout: "",
            stderr: "container timed out",
            durationMs: 10_000,
            timedOut: true,
          };
        },
      });
      const gate = new TestsGreenGate({
        testRunner: runner,
        getBeforeSummary: async () => ({
          passed: true,
          total: 10,
          failed: 0,
          durationMs: 100,
        }),
      });
      const res = await gate.run({
        issue: CHAOS_ISSUE,
        worktree: wt,
        policy: CHAOS_POLICY,
      });
      results.push({
        id: "C10_docker_timeout",
        title: "Container timeout triggers docker rm -f and returns inconclusive",
        mode: "simulated",
        passed: rmCalled && res.status === "inconclusive",
        observedOutcome: res.status,
        duplicatePrs: 0,
        duplicateBranches: 0,
        cleanedUp: rmCalled,
        evidence: res.evidence,
      });
    }

    // 11. Missing Sonar analysis (404 / NONE) -> SonarPrGate & IssueResolvedGate inconclusive -> NEEDS_HUMAN
    {
      const missingFetch: FetchLike = async () =>
        new Response("Not Found", { status: 404 });
      const quality = new SonarQualityAdapter({
        config: SONAR_TEST_CONFIG,
        fetchImpl: missingFetch,
      });
      const pipeline = await evaluateFullGatePipeline({
        ctx: {
          issue: CHAOS_ISSUE,
          worktree: join(tmpdir(), "wt"),
          prNumber: 77,
          policy: CHAOS_POLICY,
        },
        testsGreenGate: {
          id: "tests_green",
          run: async () => ({
            gateId: "tests_green",
            status: "pass",
            reason: "ok",
            evidence: {},
          }),
        },
        scopeOkGate: {
          id: "scope_ok",
          run: async () => ({
            gateId: "scope_ok",
            status: "pass",
            reason: "ok",
            evidence: {},
          }),
        },
        quality,
        clock: FAST_CLOCK,
        pollerConfig: {
          pollIntervalMs: 1,
          maxAttempts: 2,
          timeoutMs: 2,
          s3MeasuredBaselineMs: 60_000,
        },
      });
      results.push({
        id: "C11_missing_sonar_analysis",
        title: "Missing Sonar PR analysis routes via decide() to NEEDS_HUMAN",
        mode: "simulated",
        passed:
          pipeline.decision.decision === "NEEDS_HUMAN" &&
          pipeline.gateResults.every((g) => g.status !== "fail"),
        observedOutcome: pipeline.decision.decision,
        duplicatePrs: 0,
        duplicateBranches: 0,
        cleanedUp: true,
        evidence: { decision: pipeline.decision },
      });
    }

    // 12, 13, 14. Restart during incomplete op + duplicate retry + ledger/SCM disagreement
    {
      const sandbox = makeSandbox("vp-chaos-recon-");
      const { seedRepo } = initBareAndSeedRepo(sandbox);
      const wtDir = join(sandbox, "wt");
      const wtAdapter = new GitWorktreeAdapter({
        repoDir: seedRepo,
        worktreesDir: wtDir,
      });
      const wt = await wtAdapter.prepare("VP-INCOMPLETE", "master");
      writeFileSync(join(wt, "src", "app.ts"), "export const dirty = true;\n");
      const mergedWt = await wtAdapter.prepare("VP-MERGED-DIRTY", "master");

      const recon = await reconcileBootState({
        shiftId: "chaos-1",
        baseRef: "master",
        worktreesDir: wtDir,
        checkpoints: [
          {
            issueKey: "VP-INCOMPLETE",
            shiftId: "chaos-1",
            phase: "after_superstep",
            completedNodeIds: ["claim", "prepare_wt"],
            nextNodeIds: ["fix"],
            issue: { ...CHAOS_ISSUE, key: "VP-INCOMPLETE" },
          },
          {
            issueKey: "VP-MERGED-DIRTY",
            shiftId: "chaos-1",
            phase: "after_superstep",
            completedNodeIds: ["claim", "prepare_wt", "fix", "local_checks", "commit_push", "open_pr", "sonar_gate", "decide", "merge_or_queue"],
            nextNodeIds: ["record"],
            issue: { ...CHAOS_ISSUE, key: "VP-MERGED-DIRTY" },
          },
        ],
        ledgerEvents: [
          {
            v: 1,
            id: "chaos-1:VP-MERGED-DIRTY:pr_opened:1",
            seq: 1,
            ts: "2026-12-20T01:00:00Z",
            shiftId: "chaos-1",
            agent: "edison",
            type: "pr_opened",
            issueKey: "VP-MERGED-DIRTY",
            state: "PR_OPEN",
            message: "PR #901 opened",
            evidence: { prUrl: "https://github.com/Sourjya-Saha/marked/pull/901" },
          },
        ],
        ports: {
          scm: {
            findPullRequest: async (branch) => {
              if (branch === "vegapunk/VP-MERGED-DIRTY") {
                return {
                  number: 901,
                  url: "https://github.com/Sourjya-Saha/marked/pull/901",
                  headBranch: branch,
                  state: "merged",
                };
              }
              return null;
            },
          },
          worktree: wtAdapter,
        },
      });

      await wtAdapter.remove("VP-INCOMPLETE");

      const passed =
        recon.resetWorktrees.includes("VP-INCOMPLETE") &&
        recon.cleanedWorktrees.includes("VP-MERGED-DIRTY") &&
        !existsSync(mergedWt) &&
        recon.resumedIssues.length === 1 &&
        recon.resumedIssues[0]?.key === "VP-INCOMPLETE" &&
        recon.alignedMergedPrs.some((m) => m.prNumber === 901) &&
        recon.disagreements.some(
          (d) => d.issueKey === "VP-MERGED-DIRTY" && d.kind === "ledger_missing_merge"
        );

      results.push({
        id: "C12_C13_C14_restart_reconcile_disagreement",
        title: "Crash recovery resets pre-commit worktree, cleans merged worktree, and flags ledger/SCM disagreement",
        mode: "real_local_git",
        passed,
        observedOutcome: `resumed=${recon.resumedIssues.map((i) => i.key).join(",")}`,
        duplicatePrs: 0,
        duplicateBranches: 0,
        cleanedUp: !existsSync(mergedWt) && !existsSync(wt),
        evidence: {
          resetWorktrees: recon.resetWorktrees,
          cleanedWorktrees: recon.cleanedWorktrees,
          disagreements: recon.disagreements,
        },
      });
    }
  } finally {
    for (const root of tempRoots) {
      rmSync(root, { recursive: true, force: true });
    }
  }

  const passedCount = results.filter((r) => r.passed).length;
  return {
    total: results.length,
    passed: passedCount,
    failed: results.length - passedCount,
    results,
  };
}
