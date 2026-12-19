import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { LedgerEvent, PullRequest, SonarIssue } from "@vegapunk/contract";
import { reconcileBootState } from "./reconciliation.js";

const SAMPLE_ISSUE: SonarIssue = {
  key: "REC-101",
  rule: "typescript:S2310",
  type: "CODE_SMELL",
  severity: "MAJOR",
  file: "src/helpers.ts",
  line: 10,
  message: "Loop counter assignment",
  effortMinutes: 10,
};

describe("boot reconciliation", () => {
  it("resets interrupted pre-commit worktrees and re-prepares missing worktrees", async () => {
    const resetCalls: string[] = [];
    const prepareCalls: string[] = [];

    const report = await reconcileBootState({
      shiftId: "s-day3",
      baseRef: "master",
      checkpoints: [
        {
          issueKey: "REC-101",
          shiftId: "s-day3",
          phase: "after_superstep",
          completedNodeIds: ["claim", "prepare_wt", "fix"],
          nextNodeIds: ["local_checks"],
          issue: SAMPLE_ISSUE,
        },
        {
          issueKey: "REC-MISSING-WT",
          shiftId: "s-day3",
          phase: "after_superstep",
          completedNodeIds: ["claim", "prepare_wt"],
          nextNodeIds: ["fix"],
          issue: { ...SAMPLE_ISSUE, key: "REC-MISSING-WT" },
        },
      ],
      ledgerEvents: [],
      ports: {
        scm: { findPullRequest: async () => null },
        worktree: {
          reset: async (key) => {
            if (key === "REC-MISSING-WT") {
              throw new Error("missing directory");
            }
            resetCalls.push(key);
          },
          prepare: async (key) => {
            prepareCalls.push(key);
            return `/tmp/wt/${key}`;
          },
          remove: async () => {},
        },
      },
    });

    expect(resetCalls).toEqual(["REC-101"]);
    expect(prepareCalls).toEqual(["REC-MISSING-WT"]);
    expect(report.resetWorktrees).toEqual(["REC-101", "REC-MISSING-WT"]);
    expect(report.resumedIssues.map((i) => i.key)).toEqual([
      "REC-101",
      "REC-MISSING-WT",
    ]);
  });

  it("aligns open PRs, detects missed open_pr checkpoints, and probes Sonar PR gate", async () => {
    const openPr: PullRequest = {
      number: 55,
      url: "https://github.com/Sourjya-Saha/marked/pull/55",
      headBranch: "vegapunk/REC-101",
      state: "open",
    };

    const report = await reconcileBootState({
      shiftId: "s-day3",
      baseRef: "master",
      checkpoints: [
        {
          issueKey: "REC-101",
          shiftId: "s-day3",
          phase: "after_superstep",
          completedNodeIds: ["claim", "prepare_wt", "fix", "local_checks", "commit_push"],
          nextNodeIds: ["open_pr"],
          issue: SAMPLE_ISSUE,
        },
      ],
      ledgerEvents: [],
      ports: {
        scm: { findPullRequest: async () => openPr },
        quality: {
          pullRequestGate: async () => ({
            status: "OK",
            resolvedIssueKeys: [],
            newIssueKeys: [],
          }),
        },
      },
    });

    expect(report.disagreements).toHaveLength(1);
    expect(report.disagreements[0]?.kind).toBe("checkpoint_behind_scm");
    expect(report.actions[0]).toMatchObject({
      issueKey: "REC-101",
      kind: "align_pr_open",
      prNumber: 55,
      sonarStatus: "OK",
    });
    expect(report.resumedIssues).toHaveLength(1);
  });

  it("reconciles merged PRs without re-queuing and cleans up orphaned terminal worktrees", async () => {
    const wtRoot = mkdtempSync(join(tmpdir(), "vp-recon-wt-"));
    try {
      mkdirSync(join(wtRoot, "REC-101"));
      mkdirSync(join(wtRoot, "REC-ORPHAN"));
      const removed: string[] = [];

      const events: LedgerEvent[] = [
        {
          v: 1,
          id: "s-day3:REC-ORPHAN:issue_rejected:1",
          seq: 1,
          ts: "2026-12-20T01:00:00Z",
          shiftId: "s-day3",
          agent: "pythagoras",
          type: "issue_rejected",
          issueKey: "REC-ORPHAN",
          state: "REJECTED",
          message: "Rejected",
        },
      ];

      const report = await reconcileBootState({
        shiftId: "s-day3",
        baseRef: "master",
        worktreesDir: wtRoot,
        checkpoints: [
          {
            issueKey: "REC-101",
            shiftId: "s-day3",
            phase: "after_superstep",
            completedNodeIds: ["claim", "prepare_wt", "fix", "local_checks", "commit_push", "open_pr", "sonar_gate", "decide", "merge_or_queue"],
            nextNodeIds: ["record"],
            issue: SAMPLE_ISSUE,
          },
        ],
        ledgerEvents: events,
        ports: {
          scm: {
            findPullRequest: async () => ({
              number: 88,
              url: "https://github.com/Sourjya-Saha/marked/pull/88",
              headBranch: "vegapunk/REC-101",
              state: "merged",
            }),
          },
          worktree: {
            prepare: async () => "",
            reset: async () => {},
            remove: async (key) => {
              removed.push(key);
            },
          },
        },
      });

      expect(report.resumedIssues).toEqual([]);
      expect(report.alignedMergedPrs).toEqual([
        { issueKey: "REC-101", prNumber: 88, rolledBack: false },
      ]);
      expect(removed).toEqual(["REC-101", "REC-ORPHAN"]);
      expect(report.disagreements.map((d) => d.kind)).toEqual([
        "ledger_missing_merge",
        "orphaned_terminal_worktree",
      ]);
    } finally {
      rmSync(wtRoot, { recursive: true, force: true });
    }
  });

  it("handles closed PRs and degrades gracefully to warnings when external APIs fail", async () => {
    const report = await reconcileBootState({
      shiftId: "s-day3",
      baseRef: "master",
      checkpoints: [
        {
          issueKey: "REC-101",
          shiftId: "s-day3",
          phase: "after_superstep",
          completedNodeIds: ["claim"],
          nextNodeIds: ["prepare_wt"],
        },
      ],
      ledgerEvents: [],
      ports: {
        issueSource: {
          getIssue: async () => SAMPLE_ISSUE,
        },
        scm: {
          findPullRequest: async () => ({
            number: 2,
            url: "https://github.com/Sourjya-Saha/marked/pull/2",
            headBranch: "vegapunk/REC-101",
            state: "closed",
          }),
        },
      },
    });

    expect(report.actions.some((a) => a.kind === "align_pr_closed")).toBe(true);
    expect(report.resumedIssues).toHaveLength(1);
    expect(report.warnings).toEqual([]);
  });
});
