import { existsSync, readdirSync } from "node:fs";
import type {
  IssueSourcePort,
  IssueState,
  LedgerEvent,
  PullRequest,
  PullRequestGateStatus,
  QualityPort,
  ScmPort,
  SonarIssue,
  WorktreePort,
} from "@vegapunk/contract";

export interface PersistedCheckpointSummary {
  issueKey: string;
  shiftId: string;
  phase: string;
  completedNodeIds: readonly string[];
  nextNodeIds: readonly string[];
  issue?: SonarIssue;
}

export type ReconciliationActionKind =
  | "reset_worktree"
  | "prepare_missing_worktree"
  | "cleanup_terminal_worktree"
  | "align_pr_open"
  | "align_pr_merged"
  | "align_pr_closed"
  | "resume_issue"
  | "skip_terminal";

export interface ReconciliationAction {
  issueKey: string;
  kind: ReconciliationActionKind;
  detail: string;
  prNumber?: number;
  prUrl?: string;
  sonarStatus?: PullRequestGateStatus["status"];
}

export interface StateDisagreement {
  issueKey: string;
  kind:
    | "ledger_missing_merge"
    | "checkpoint_behind_scm"
    | "orphaned_terminal_worktree";
  truthSource: "scm" | "ledger";
  detail: string;
}

export interface BootReconciliationOptions {
  shiftId: string;
  baseRef: string;
  checkpoints: readonly PersistedCheckpointSummary[];
  ledgerEvents: readonly LedgerEvent[];
  ports: {
    scm: Pick<ScmPort, "findPullRequest">;
    quality?: Pick<QualityPort, "pullRequestGate">;
    issueSource?: Pick<IssueSourcePort, "getIssue">;
    worktree?: Pick<WorktreePort, "prepare" | "reset" | "remove">;
  };
  worktreesDir?: string;
  existingWorktreeKeys?: readonly string[];
}

export interface BootReconciliationReport {
  resumedIssues: SonarIssue[];
  alignedMergedPrs: Array<{
    issueKey: string;
    prNumber: number;
    rolledBack: boolean;
  }>;
  actions: ReconciliationAction[];
  disagreements: StateDisagreement[];
  resetWorktrees: string[];
  cleanedWorktrees: string[];
  warnings: string[];
}

interface LedgerIssueSummary {
  lastState?: IssueState;
  hasMergedEvent: boolean;
  hasRollbackEvent: boolean;
  isTerminal: boolean;
  prNumber?: number;
}

const TERMINAL_STATES = new Set<IssueState>([
  "NEEDS_HUMAN",
  "REJECTED",
  "ROLLED_BACK",
]);

function extractPrNumberFromUrl(url: string | undefined): number | undefined {
  if (!url) {
    return undefined;
  }
  const marker = "/pull/";
  const idx = url.lastIndexOf(marker);
  if (idx < 0) {
    return undefined;
  }
  const raw = url.slice(idx + marker.length).trim();
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function summarizeLedgerByIssue(
  events: readonly LedgerEvent[]
): Map<string, LedgerIssueSummary> {
  const byIssue = new Map<string, LedgerIssueSummary>();
  for (const ev of events) {
    if (!ev.issueKey) {
      continue;
    }
    const cur = byIssue.get(ev.issueKey) ?? {
      hasMergedEvent: false,
      hasRollbackEvent: false,
      isTerminal: false,
    };
    if (ev.state) {
      cur.lastState = ev.state;
      if (TERMINAL_STATES.has(ev.state)) {
        cur.isTerminal = true;
      }
    }
    if (ev.type === "pr_merged") {
      cur.hasMergedEvent = true;
      cur.prNumber = extractPrNumberFromUrl(ev.evidence?.prUrl) ?? cur.prNumber;
    }
    if (ev.type === "rollback") {
      cur.hasRollbackEvent = true;
      cur.isTerminal = true;
    }
    byIssue.set(ev.issueKey, cur);
  }
  return byIssue;
}

function discoverWorktreeKeys(options: BootReconciliationOptions): Set<string> {
  const keys = new Set<string>(options.existingWorktreeKeys ?? []);
  if (options.worktreesDir && existsSync(options.worktreesDir)) {
    for (const entry of readdirSync(options.worktreesDir, {
      withFileTypes: true,
    })) {
      if (entry.isDirectory()) {
        keys.add(entry.name);
      }
    }
  }
  return keys;
}

async function safeRemoveWorktree(params: {
  issueKey: string;
  worktree?: Pick<WorktreePort, "remove">;
  worktreeKeys: Set<string>;
  cleanedWorktrees: string[];
  actions: ReconciliationAction[];
  warnings: string[];
}): Promise<void> {
  if (!params.worktree) {
    return;
  }
  try {
    await params.worktree.remove(params.issueKey);
    params.worktreeKeys.delete(params.issueKey);
    params.cleanedWorktrees.push(params.issueKey);
    params.actions.push({
      issueKey: params.issueKey,
      kind: "cleanup_terminal_worktree",
      detail: `Removed leftover worktree for terminal issue ${params.issueKey}`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    params.warnings.push(
      `Failed to remove worktree for ${params.issueKey}: ${msg}`
    );
  }
}

/**
 * Reconciles interrupted checkpoints, ledger records, worktrees, GitHub PRs,
 * and SonarQube PR gate state according to Vegapunk's Truth Hierarchy:
 * 1) Real-world SCM/SonarQube -> 2) Checkpoints -> 3) Ledger.
 */
export async function reconcileBootState(
  options: BootReconciliationOptions
): Promise<BootReconciliationReport> {
  const ledgerByIssue = summarizeLedgerByIssue(options.ledgerEvents);
  const worktreeKeys = discoverWorktreeKeys(options);

  const resumedIssues: SonarIssue[] = [];
  const alignedMergedPrs: BootReconciliationReport["alignedMergedPrs"] = [];
  const actions: ReconciliationAction[] = [];
  const disagreements: StateDisagreement[] = [];
  const resetWorktrees: string[] = [];
  const cleanedWorktrees: string[] = [];
  const warnings: string[] = [];

  const mergedMap = new Map<
    number,
    { issueKey: string; prNumber: number; rolledBack: boolean }
  >();
  for (const [issueKey, info] of ledgerByIssue.entries()) {
    if (info.hasMergedEvent && info.prNumber !== undefined) {
      mergedMap.set(info.prNumber, {
        issueKey,
        prNumber: info.prNumber,
        rolledBack: info.hasRollbackEvent,
      });
    }
  }

  for (const cp of options.checkpoints) {
    if (cp.shiftId !== options.shiftId || cp.phase === "finished") {
      continue;
    }

    const ledgerInfo = ledgerByIssue.get(cp.issueKey);
    let issue = cp.issue;
    if (!issue && options.ports.issueSource) {
      try {
        issue =
          (await options.ports.issueSource.getIssue(cp.issueKey)) ?? undefined;
      } catch (err) {
        warnings.push(
          `Could not fetch issue ${cp.issueKey} from IssueSourcePort: ${
            err instanceof Error ? err.message : String(err)
          }`
        );
      }
    }
    if (!issue) {
      warnings.push(
        `Skipping incomplete checkpoint for ${cp.issueKey}: issue metadata unavailable.`
      );
      continue;
    }

    const branch = `vegapunk/${issue.key}`;
    let existingPr: PullRequest | null = null;
    try {
      existingPr = await options.ports.scm.findPullRequest(branch);
    } catch (err) {
      warnings.push(
        `SCM lookup failed for ${branch}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }

    if (existingPr?.state === "merged") {
      const rolledBack = Boolean(ledgerInfo?.hasRollbackEvent);
      mergedMap.set(existingPr.number, {
        issueKey: issue.key,
        prNumber: existingPr.number,
        rolledBack,
      });
      if (!ledgerInfo?.hasMergedEvent) {
        disagreements.push({
          issueKey: issue.key,
          kind: "ledger_missing_merge",
          truthSource: "scm",
          detail: `PR #${existingPr.number} is already merged on GitHub, but ledger lacks pr_merged.`,
        });
      }
      actions.push({
        issueKey: issue.key,
        kind: "align_pr_merged",
        detail: `PR #${existingPr.number} already merged on GitHub; skipping duplicate execution`,
        prNumber: existingPr.number,
        prUrl: existingPr.url,
      });
      if (worktreeKeys.has(issue.key)) {
        await safeRemoveWorktree({
          issueKey: issue.key,
          worktree: options.ports.worktree,
          worktreeKeys,
          cleanedWorktrees,
          actions,
          warnings,
        });
      }
      continue;
    }

    if (ledgerInfo?.isTerminal) {
      actions.push({
        issueKey: issue.key,
        kind: "skip_terminal",
        detail: `Ledger already records terminal state ${ledgerInfo.lastState}`,
      });
      if (worktreeKeys.has(issue.key)) {
        await safeRemoveWorktree({
          issueKey: issue.key,
          worktree: options.ports.worktree,
          worktreeKeys,
          cleanedWorktrees,
          actions,
          warnings,
        });
      }
      continue;
    }

    const completed = new Set(cp.completedNodeIds);
    if (existingPr?.state === "open") {
      if (!completed.has("open_pr")) {
        disagreements.push({
          issueKey: issue.key,
          kind: "checkpoint_behind_scm",
          truthSource: "scm",
          detail: `PR #${existingPr.number} is already open on GitHub, but checkpoint did not record open_pr.`,
        });
      }

      let sonarStatus: PullRequestGateStatus["status"] | undefined;
      if (options.ports.quality) {
        try {
          const gate = await options.ports.quality.pullRequestGate(
            existingPr.number
          );
          sonarStatus = gate.status;
        } catch (err) {
          warnings.push(
            `Sonar PR gate probe failed for PR #${existingPr.number}: ${
              err instanceof Error ? err.message : String(err)
            }`
          );
        }
      }

      actions.push({
        issueKey: issue.key,
        kind: "align_pr_open",
        detail: `Aligned open PR #${existingPr.number} for ${issue.key}`,
        prNumber: existingPr.number,
        prUrl: existingPr.url,
        ...(sonarStatus ? { sonarStatus } : {}),
      });
      resumedIssues.push(issue);
      continue;
    }

    if (existingPr?.state === "closed") {
      actions.push({
        issueKey: issue.key,
        kind: "align_pr_closed",
        detail: `Previous PR #${existingPr.number} was closed unmerged; eligible for clean retry`,
        prNumber: existingPr.number,
        prUrl: existingPr.url,
      });
    }

    // Reset worktree if prepared but not yet cleanly committed/pushed
    if (
      options.ports.worktree &&
      completed.has("prepare_wt") &&
      !completed.has("commit_push")
    ) {
      try {
        await options.ports.worktree.reset(issue.key);
        resetWorktrees.push(issue.key);
        actions.push({
          issueKey: issue.key,
          kind: "reset_worktree",
          detail: `Reset worktree for ${issue.key} after pre-commit interruption`,
        });
      } catch {
        try {
          await options.ports.worktree.prepare(issue.key, options.baseRef);
          resetWorktrees.push(issue.key);
          actions.push({
            issueKey: issue.key,
            kind: "prepare_missing_worktree",
            detail: `Re-prepared missing worktree for ${issue.key}`,
          });
        } catch (prepErr) {
          warnings.push(
            `Worktree recovery failed for ${issue.key}: ${
              prepErr instanceof Error ? prepErr.message : String(prepErr)
            }`
          );
        }
      }
    }

    actions.push({
      issueKey: issue.key,
      kind: "resume_issue",
      detail: `Resuming ${issue.key} from checkpoint phase '${cp.phase}'`,
    });
    resumedIssues.push(issue);
  }

  // Clean up any orphaned worktrees on disk whose issues are terminal in the ledger
  for (const wtKey of [...worktreeKeys]) {
    const info = ledgerByIssue.get(wtKey);
    if (info && (info.isTerminal || info.lastState === "MERGED")) {
      disagreements.push({
        issueKey: wtKey,
        kind: "orphaned_terminal_worktree",
        truthSource: "ledger",
        detail: `Worktree for terminal issue ${wtKey} (${info.lastState}) remained on disk after interruption.`,
      });
      await safeRemoveWorktree({
        issueKey: wtKey,
        worktree: options.ports.worktree,
        worktreeKeys,
        cleanedWorktrees,
        actions,
        warnings,
      });
    }
  }

  alignedMergedPrs.push(...mergedMap.values());

  return {
    resumedIssues,
    alignedMergedPrs,
    actions,
    disagreements,
    resetWorktrees,
    cleanedWorktrees,
    warnings,
  };
}
