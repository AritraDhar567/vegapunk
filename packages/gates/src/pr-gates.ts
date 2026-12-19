import {
  decide,
  type Clock,
  type DecisionOutcome,
  type Gate,
  type GateContext,
  type GateResult,
  type IssueSourcePort,
  type PullRequestGateStatus,
  type QualityPort,
  type SonarIssue,
} from "@vegapunk/contract";
import {
  AdapterConfigError,
  AdapterHttpError,
  AdapterParseError,
} from "./errors.js";
import {
  resolvePollerTimeoutGateStatus,
  resolveSonarPollerConfig,
  type SonarPollerConfig,
} from "./poller-config.js";

const SYSTEM_CLOCK: Clock = {
  now: () => new Date(),
  sleep: (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export interface PollPullRequestGateOptions {
  quality: QualityPort;
  prNumber: number;
  clock?: Clock;
  pollerConfig?: Pick<
    SonarPollerConfig,
    "pollIntervalMs" | "maxAttempts" | "timeoutMs" | "s3MeasuredBaselineMs"
  >;
}

export interface PollPullRequestGateResult {
  gateStatus: PullRequestGateStatus;
  polls: number;
  timedOut: boolean;
}

export interface SonarPrGateOptions {
  quality: QualityPort;
  clock?: Clock;
  pollerConfig?: Pick<
    SonarPollerConfig,
    "pollIntervalMs" | "maxAttempts" | "timeoutMs" | "s3MeasuredBaselineMs"
  >;
}

export interface IssueResolvedGateOptions {
  quality: QualityPort;
  issueSource?: IssueSourcePort;
  clock?: Clock;
  pollerConfig?: Pick<
    SonarPollerConfig,
    "pollIntervalMs" | "maxAttempts" | "timeoutMs" | "s3MeasuredBaselineMs"
  >;
  /**
   * Whether local tests & scope checks passed on the scoped edit.
   * When SonarCloud PR analysis returns `resolvedIssueKeys: []` on an OK gate
   * with 0 new issues, this guards PR-level confirmation (matches `core` workflow).
   */
  localChecksPassed?: boolean;
  /** Require `issue.key` to appear explicitly in `resolvedIssueKeys`. */
  requireExplicitResolution?: boolean;
}

function classifyPortError(err: unknown): {
  kind: string;
  message: string;
  httpStatus?: number;
  rateLimited?: boolean;
  retryAfterSeconds?: number;
} {
  if (err instanceof AdapterHttpError) {
    const kind =
      err.status === 401 || err.status === 403
        ? "auth_error"
        : err.rateLimited
          ? "rate_limited"
          : err.status === 0
            ? "network_timeout"
            : "http_error";
    return {
      kind,
      message: err.message,
      httpStatus: err.status,
      rateLimited: err.rateLimited,
      ...(err.retryAfterSeconds !== undefined
        ? { retryAfterSeconds: err.retryAfterSeconds }
        : {}),
    };
  }
  if (err instanceof AdapterParseError) {
    return { kind: "malformed_response", message: err.message };
  }
  if (err instanceof AdapterConfigError) {
    return { kind: "config_error", message: err.message };
  }
  return {
    kind: "unexpected_error",
    message: err instanceof Error ? err.message : String(err),
  };
}

/**
 * Polls `QualityPort.pullRequestGate(prNumber)` until analysis settles (`OK` or `ERROR`)
 * or `maxAttempts` is reached while status remains `PENDING` / `NONE`.
 */
export async function pollPullRequestGate(
  options: PollPullRequestGateOptions
): Promise<PollPullRequestGateResult> {
  const clock = options.clock ?? SYSTEM_CLOCK;
  const cfg = options.pollerConfig ?? resolveSonarPollerConfig();
  const maxAttempts = Math.max(1, Math.floor(cfg.maxAttempts));

  let polls = 1;
  let gateStatus = await options.quality.pullRequestGate(options.prNumber);

  while (
    polls < maxAttempts &&
    (gateStatus.status === "PENDING" || gateStatus.status === "NONE")
  ) {
    await clock.sleep(cfg.pollIntervalMs);
    polls += 1;
    gateStatus = await options.quality.pullRequestGate(options.prNumber);
  }

  const timedOut =
    gateStatus.status === "PENDING" || gateStatus.status === "NONE";
  return { gateStatus, polls, timedOut };
}

/** Pure deterministic evaluator for `sonar_pr_gate`. */
export function evaluateSonarPrGate(params: {
  prNumber: number;
  gateStatus: PullRequestGateStatus;
  polls?: number;
  timedOut?: boolean;
}): GateResult {
  const { prNumber, gateStatus } = params;
  const mappedStatus = resolvePollerTimeoutGateStatus(gateStatus.status);
  const evidence: Record<string, unknown> = {
    prNumber,
    sonarStatus: gateStatus.status,
    polls: params.polls ?? 1,
    timedOut: Boolean(params.timedOut),
    newIssueKeys: gateStatus.newIssueKeys,
    resolvedIssueKeys: gateStatus.resolvedIssueKeys,
    ...(gateStatus.url ? { url: gateStatus.url } : {}),
  };

  if (mappedStatus === "pass") {
    return {
      gateId: "sonar_pr_gate",
      status: "pass",
      reason: "SonarQube PR quality gate is OK",
      evidence,
    };
  }

  if (mappedStatus === "fail") {
    return {
      gateId: "sonar_pr_gate",
      status: "fail",
      reason: "SonarQube PR quality gate is ERROR",
      evidence,
    };
  }

  const timeoutNote = params.timedOut ? " (poller timed out)" : "";
  return {
    gateId: "sonar_pr_gate",
    status: "inconclusive",
    reason: `SonarQube PR quality gate status is ${gateStatus.status}${timeoutNote}`,
    evidence,
  };
}

/**
 * `sonar_pr_gate` Gate — polls SonarCloud PR analysis and treats missing/pending
 * analysis, timeouts, rate limits, auth failures, and malformed payloads as `inconclusive`.
 */
export class SonarPrGate implements Gate {
  readonly id = "sonar_pr_gate";
  private readonly quality: QualityPort;
  private readonly clock: Clock;
  private readonly pollerConfig?: SonarPrGateOptions["pollerConfig"];

  constructor(options: SonarPrGateOptions) {
    this.quality = options.quality;
    this.clock = options.clock ?? SYSTEM_CLOCK;
    this.pollerConfig = options.pollerConfig;
  }

  async run(ctx: GateContext): Promise<GateResult> {
    if (
      ctx.prNumber === undefined ||
      !Number.isInteger(ctx.prNumber) ||
      ctx.prNumber <= 0
    ) {
      return {
        gateId: this.id,
        status: "inconclusive",
        reason: "Cannot evaluate sonar_pr_gate without a valid pull request number.",
        evidence: { prNumber: ctx.prNumber ?? null },
      };
    }

    try {
      const polled = await pollPullRequestGate({
        quality: this.quality,
        prNumber: ctx.prNumber,
        clock: this.clock,
        pollerConfig: this.pollerConfig,
      });
      return evaluateSonarPrGate({
        prNumber: ctx.prNumber,
        gateStatus: polled.gateStatus,
        polls: polled.polls,
        timedOut: polled.timedOut,
      });
    } catch (err) {
      const classified = classifyPortError(err);
      return {
        gateId: this.id,
        status: "inconclusive",
        reason: `SonarQube PR quality gate check failed (${classified.kind}): ${classified.message}`,
        evidence: {
          prNumber: ctx.prNumber,
          ...classified,
        },
      };
    }
  }
}

/** Pure deterministic evaluator for `issue_resolved`. */
export function evaluateIssueResolved(params: {
  issue: Pick<SonarIssue, "key" | "file">;
  prNumber: number;
  gateStatus: PullRequestGateStatus;
  localChecksPassed?: boolean;
  requireExplicitResolution?: boolean;
  sourceIssue?: SonarIssue | null;
}): GateResult {
  const { issue, prNumber, gateStatus } = params;
  const resolvedKeys = Array.from(new Set(gateStatus.resolvedIssueKeys));
  const newKeys = Array.from(new Set(gateStatus.newIssueKeys));
  const evidence: Record<string, unknown> = {
    issueKey: issue.key,
    expectedFile: issue.file,
    prNumber,
    sonarStatus: gateStatus.status,
    resolvedIssueKeys: resolvedKeys,
    newIssueKeys: newKeys,
    ...(gateStatus.url ? { url: gateStatus.url } : {}),
  };

  if (newKeys.length > 0) {
    const stillContainsTarget = newKeys.includes(issue.key);
    return {
      gateId: "issue_resolved",
      status: "fail",
      reason: stillContainsTarget
        ? `Issue ${issue.key} remains open on PR #${prNumber} (${newKeys.join(", ")})`
        : `Introduced new SonarQube issues: ${newKeys.join(", ")}`,
      evidence,
    };
  }

  if (gateStatus.status === "ERROR") {
    return {
      gateId: "issue_resolved",
      status: "fail",
      reason: `SonarQube PR #${prNumber} quality gate is ERROR; cannot confirm ${issue.key} resolution`,
      evidence,
    };
  }

  if (gateStatus.status === "PENDING" || gateStatus.status === "NONE") {
    return {
      gateId: "issue_resolved",
      status: "inconclusive",
      reason: `SonarQube analysis for PR #${prNumber} is ${gateStatus.status}; cannot confirm ${issue.key} resolution`,
      evidence,
    };
  }

  // Optional cross-check against IssueSourcePort when supplied
  if (params.sourceIssue !== undefined) {
    if (params.sourceIssue === null) {
      return {
        gateId: "issue_resolved",
        status: "inconclusive",
        reason: `Issue ${issue.key} was not found in target SonarQube project`,
        evidence: { ...evidence, sourceIssueFound: false },
      };
    }
    if (params.sourceIssue.file !== issue.file) {
      return {
        gateId: "issue_resolved",
        status: "inconclusive",
        reason: `SonarQube issue ${issue.key} belongs to '${params.sourceIssue.file}', not '${issue.file}'`,
        evidence: {
          ...evidence,
          sourceIssueFile: params.sourceIssue.file,
        },
      };
    }
  }

  const explicitMatch = resolvedKeys.includes(issue.key);
  if (explicitMatch) {
    return {
      gateId: "issue_resolved",
      status: "pass",
      reason: `Issue ${issue.key} resolved with 0 new issues`,
      evidence,
    };
  }

  if (resolvedKeys.length > 0) {
    return {
      gateId: "issue_resolved",
      status: "inconclusive",
      reason: `Could not confirm ${issue.key} resolution on PR #${prNumber}; resolved keys reported: ${resolvedKeys.join(", ")}`,
      evidence,
    };
  }

  const localOk = params.localChecksPassed ?? true;
  if (localOk && !params.requireExplicitResolution) {
    return {
      gateId: "issue_resolved",
      status: "pass",
      reason: `SonarCloud PR #${prNumber} quality gate OK with 0 new issues on scoped edit (${issue.file})`,
      evidence,
    };
  }

  return {
    gateId: "issue_resolved",
    status: "inconclusive",
    reason: `Could not confirm ${issue.key} resolution on PR #${prNumber}`,
    evidence,
  };
}

/**
 * `issue_resolved` Gate — verifies original SonarQube issue resolution on the PR
 * without mistaking pending/stale analysis or missing project metadata for resolution.
 */
export class IssueResolvedGate implements Gate {
  readonly id = "issue_resolved";
  private readonly quality: QualityPort;
  private readonly issueSource?: IssueSourcePort;
  private readonly clock: Clock;
  private readonly pollerConfig?: IssueResolvedGateOptions["pollerConfig"];
  private readonly localChecksPassed: boolean;
  private readonly requireExplicitResolution: boolean;

  constructor(options: IssueResolvedGateOptions) {
    this.quality = options.quality;
    this.issueSource = options.issueSource;
    this.clock = options.clock ?? SYSTEM_CLOCK;
    this.pollerConfig = options.pollerConfig;
    this.localChecksPassed = options.localChecksPassed ?? true;
    this.requireExplicitResolution = options.requireExplicitResolution ?? false;
  }

  async run(ctx: GateContext): Promise<GateResult> {
    if (
      ctx.prNumber === undefined ||
      !Number.isInteger(ctx.prNumber) ||
      ctx.prNumber <= 0
    ) {
      return {
        gateId: this.id,
        status: "inconclusive",
        reason: "Cannot verify issue_resolved without a valid pull request number.",
        evidence: { issueKey: ctx.issue.key, prNumber: ctx.prNumber ?? null },
      };
    }

    try {
      const polled = await pollPullRequestGate({
        quality: this.quality,
        prNumber: ctx.prNumber,
        clock: this.clock,
        pollerConfig: this.pollerConfig,
      });

      let sourceIssue: SonarIssue | null | undefined;
      if (this.issueSource) {
        sourceIssue = await this.issueSource.getIssue(ctx.issue.key);
      }

      return evaluateIssueResolved({
        issue: ctx.issue,
        prNumber: ctx.prNumber,
        gateStatus: polled.gateStatus,
        localChecksPassed: this.localChecksPassed,
        requireExplicitResolution: this.requireExplicitResolution,
        sourceIssue,
      });
    } catch (err) {
      const classified = classifyPortError(err);
      return {
        gateId: this.id,
        status: "inconclusive",
        reason: `Issue resolution check failed (${classified.kind}): ${classified.message}`,
        evidence: {
          issueKey: ctx.issue.key,
          prNumber: ctx.prNumber,
          ...classified,
        },
      };
    }
  }
}

/**
 * Evaluates all Day 2/3 gates (`tests_green`, `scope_ok`, `sonar_pr_gate`, `issue_resolved`)
 * without duplicate PR-gate polling and passes results to `@vegapunk/contract`'s `decide()`.
 */
export async function evaluateFullGatePipeline(params: {
  ctx: GateContext;
  testsGreenGate: Gate;
  scopeOkGate: Gate;
  quality: QualityPort;
  issueSource?: IssueSourcePort;
  clock?: Clock;
  pollerConfig?: SonarPrGateOptions["pollerConfig"];
}): Promise<{
  gateResults: GateResult[];
  decision: DecisionOutcome;
}> {
  const testsResult = await params.testsGreenGate.run(params.ctx);
  const scopeResult = await params.scopeOkGate.run(params.ctx);
  const localPassed =
    testsResult.status === "pass" && scopeResult.status === "pass";

  if (
    params.ctx.prNumber === undefined ||
    !Number.isInteger(params.ctx.prNumber) ||
    params.ctx.prNumber <= 0
  ) {
    const missingPr: GateResult = {
      gateId: "sonar_pr_gate",
      status: "inconclusive",
      reason: "Pull request number unavailable for SonarQube PR gate check.",
      evidence: {},
    };
    const gateResults = [testsResult, scopeResult, missingPr];
    return {
      gateResults,
      decision: decide(gateResults, params.ctx.policy, params.ctx.issue),
    };
  }

  let sonarGateResult: GateResult;
  let issueResolvedResult: GateResult;

  try {
    const polled = await pollPullRequestGate({
      quality: params.quality,
      prNumber: params.ctx.prNumber,
      clock: params.clock,
      pollerConfig: params.pollerConfig,
    });
    sonarGateResult = evaluateSonarPrGate({
      prNumber: params.ctx.prNumber,
      gateStatus: polled.gateStatus,
      polls: polled.polls,
      timedOut: polled.timedOut,
    });
    const sourceIssue = params.issueSource
      ? await params.issueSource.getIssue(params.ctx.issue.key)
      : undefined;
    issueResolvedResult = evaluateIssueResolved({
      issue: params.ctx.issue,
      prNumber: params.ctx.prNumber,
      gateStatus: polled.gateStatus,
      localChecksPassed: localPassed,
      sourceIssue,
    });
  } catch (err) {
    const classified = classifyPortError(err);
    sonarGateResult = {
      gateId: "sonar_pr_gate",
      status: "inconclusive",
      reason: `SonarQube PR gate errored (${classified.kind}): ${classified.message}`,
      evidence: { prNumber: params.ctx.prNumber, ...classified },
    };
    issueResolvedResult = {
      gateId: "issue_resolved",
      status: "inconclusive",
      reason: `Issue resolution check errored (${classified.kind}): ${classified.message}`,
      evidence: {
        issueKey: params.ctx.issue.key,
        prNumber: params.ctx.prNumber,
        ...classified,
      },
    };
  }

  const gateResults = [
    testsResult,
    scopeResult,
    sonarGateResult,
    issueResolvedResult,
  ];
  return {
    gateResults,
    decision: decide(gateResults, params.ctx.policy, params.ctx.issue),
  };
}
