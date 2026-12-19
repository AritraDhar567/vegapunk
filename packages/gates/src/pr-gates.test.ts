import { describe, expect, it } from "vitest";
import type {
  Clock,
  Gate,
  IssueSourcePort,
  Policy,
  PullRequestGateStatus,
  QualityPort,
  SonarIssue,
} from "@vegapunk/contract";
import { AdapterHttpError, AdapterParseError } from "./errors.js";
import {
  IssueResolvedGate,
  SonarPrGate,
  evaluateFullGatePipeline,
  evaluateIssueResolved,
  evaluateSonarPrGate,
} from "./pr-gates.js";

const TEST_POLICY: Policy = {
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

const TEST_ISSUE: SonarIssue = {
  key: "AaKIaQi2v2QS2ug_3gv7",
  rule: "typescript:S2310",
  type: "CODE_SMELL",
  severity: "MAJOR",
  file: "src/helpers.ts",
  line: 361,
  message: "Do not reassign loop counter",
  effortMinutes: 10,
};

function makeFakeClock(): Clock & { sleeps: number[] } {
  let ms = Date.parse("2026-12-20T01:00:00Z");
  const sleeps: number[] = [];
  return {
    sleeps,
    now: () => new Date(ms),
    sleep: async (dur) => {
      sleeps.push(dur);
      ms += dur;
    },
  };
}

describe("sonar_pr_gate", () => {
  it("handles OK, ERROR, async PENDING->OK, NONE timeout, and missing PR", async () => {
    const okGate = new SonarPrGate({
      quality: {
        pullRequestGate: async () => ({
          status: "OK",
          resolvedIssueKeys: [TEST_ISSUE.key],
          newIssueKeys: [],
          url: "https://sonarcloud.io/summary/new_code?id=Sourjya-Saha_marked&pullRequest=3",
        }),
        projectDebtMinutes: async () => 500,
      },
    });
    const passRes = await okGate.run({
      issue: TEST_ISSUE,
      worktree: "/tmp/wt",
      prNumber: 3,
      policy: TEST_POLICY,
    });
    expect(passRes.status).toBe("pass");
    expect(passRes.evidence.prNumber).toBe(3);

    const failRes = evaluateSonarPrGate({
      prNumber: 4,
      gateStatus: {
        status: "ERROR",
        resolvedIssueKeys: [],
        newIssueKeys: ["NEW-1"],
      },
    });
    expect(failRes.status).toBe("fail");

    // Polls asynchronously through PENDING and NONE until OK
    let attempts = 0;
    const clock = makeFakeClock();
    const asyncGate = new SonarPrGate({
      quality: {
        pullRequestGate: async (): Promise<PullRequestGateStatus> => {
          attempts += 1;
          if (attempts === 1) {
            return { status: "NONE", resolvedIssueKeys: [], newIssueKeys: [] };
          }
          if (attempts === 2) {
            return { status: "PENDING", resolvedIssueKeys: [], newIssueKeys: [] };
          }
          return { status: "OK", resolvedIssueKeys: [], newIssueKeys: [] };
        },
        projectDebtMinutes: async () => 500,
      },
      clock,
      pollerConfig: {
        pollIntervalMs: 5_000,
        maxAttempts: 5,
        timeoutMs: 25_000,
        s3MeasuredBaselineMs: 60_000,
      },
    });
    const asyncRes = await asyncGate.run({
      issue: TEST_ISSUE,
      worktree: "/tmp/wt",
      prNumber: 5,
      policy: TEST_POLICY,
    });
    expect(asyncRes.status).toBe("pass");
    expect(attempts).toBe(3);
    expect(clock.sleeps).toEqual([5_000, 5_000]);

    // Timeout on PENDING or NONE never approves
    const timeoutClock = makeFakeClock();
    const timeoutGate = new SonarPrGate({
      quality: {
        pullRequestGate: async () => ({
          status: "PENDING",
          resolvedIssueKeys: [],
          newIssueKeys: [],
        }),
        projectDebtMinutes: async () => 500,
      },
      clock: timeoutClock,
      pollerConfig: {
        pollIntervalMs: 5_000,
        maxAttempts: 3,
        timeoutMs: 15_000,
        s3MeasuredBaselineMs: 60_000,
      },
    });
    const timeoutRes = await timeoutGate.run({
      issue: TEST_ISSUE,
      worktree: "/tmp/wt",
      prNumber: 6,
      policy: TEST_POLICY,
    });
    expect(timeoutRes.status).toBe("inconclusive");
    expect(timeoutRes.reason).toContain("timed out");

    const missingPr = await okGate.run({
      issue: TEST_ISSUE,
      worktree: "/tmp/wt",
      policy: TEST_POLICY,
    });
    expect(missingPr.status).toBe("inconclusive");
  });

  it("classifies auth errors, rate limits, timeouts, and malformed responses as inconclusive", async () => {
    const errors: Error[] = [
      new AdapterHttpError({
        adapter: "SonarQube",
        status: 401,
        statusText: "Unauthorized",
        url: "https://sonarcloud.io/api/qualitygates/project_status",
      }),
      new AdapterHttpError({
        adapter: "SonarQube",
        status: 429,
        statusText: "Too Many Requests",
        url: "https://sonarcloud.io/api/qualitygates/project_status",
        rateLimited: true,
        retryAfterSeconds: 30,
      }),
      new AdapterHttpError({
        adapter: "SonarQube",
        status: 0,
        statusText: "NETWORK_ERROR",
        url: "https://sonarcloud.io/api/qualitygates/project_status",
      }),
      new AdapterParseError("SonarQube", "Malformed JSON payload"),
    ];

    for (const err of errors) {
      const gate = new SonarPrGate({
        quality: {
          pullRequestGate: async () => {
            throw err;
          },
          projectDebtMinutes: async () => 0,
        },
        clock: makeFakeClock(),
      });
      const res = await gate.run({
        issue: TEST_ISSUE,
        worktree: "/tmp/wt",
        prNumber: 99,
        policy: TEST_POLICY,
      });
      expect(res.status).toBe("inconclusive");
    }
  });
});

describe("issue_resolved gate", () => {
  it("handles explicit resolution, scoped SonarCloud OK, open/new issues, mismatches, pending/stale analysis, and wrong project", async () => {
    expect(
      evaluateIssueResolved({
        issue: TEST_ISSUE,
        prNumber: 3,
        gateStatus: {
          status: "OK",
          resolvedIssueKeys: [TEST_ISSUE.key],
          newIssueKeys: [],
        },
      }).status
    ).toBe("pass");

    // SonarCloud PR analysis returns [] for baseline master issues until merge
    expect(
      evaluateIssueResolved({
        issue: TEST_ISSUE,
        prNumber: 3,
        gateStatus: {
          status: "OK",
          resolvedIssueKeys: [],
          newIssueKeys: [],
        },
        localChecksPassed: true,
        sourceIssue: TEST_ISSUE,
      }).status
    ).toBe("pass");

    // Still open / new issue introduced -> fail
    const stillOpen = evaluateIssueResolved({
      issue: TEST_ISSUE,
      prNumber: 3,
      gateStatus: {
        status: "OK",
        resolvedIssueKeys: [],
        newIssueKeys: [TEST_ISSUE.key],
      },
    });
    expect(stillOpen.status).toBe("fail");
    expect(stillOpen.reason).toContain("remains open");

    // Mismatched resolvedIssueKeys -> inconclusive
    expect(
      evaluateIssueResolved({
        issue: TEST_ISSUE,
        prNumber: 3,
        gateStatus: {
          status: "OK",
          resolvedIssueKeys: ["OTHER-ISSUE"],
          newIssueKeys: [],
        },
      }).status
    ).toBe("inconclusive");

    // Pending or stale (NONE) analysis -> never resolved
    expect(
      evaluateIssueResolved({
        issue: TEST_ISSUE,
        prNumber: 3,
        gateStatus: {
          status: "PENDING",
          resolvedIssueKeys: [],
          newIssueKeys: [],
        },
      }).status
    ).toBe("inconclusive");
    expect(
      evaluateIssueResolved({
        issue: TEST_ISSUE,
        prNumber: 3,
        gateStatus: {
          status: "NONE",
          resolvedIssueKeys: [],
          newIssueKeys: [],
        },
      }).status
    ).toBe("inconclusive");

    // Missing issue in target Sonar project or file mismatch -> inconclusive
    expect(
      evaluateIssueResolved({
        issue: TEST_ISSUE,
        prNumber: 3,
        gateStatus: {
          status: "OK",
          resolvedIssueKeys: [],
          newIssueKeys: [],
        },
        sourceIssue: null,
      }).status
    ).toBe("inconclusive");
    expect(
      evaluateIssueResolved({
        issue: TEST_ISSUE,
        prNumber: 3,
        gateStatus: {
          status: "OK",
          resolvedIssueKeys: [],
          newIssueKeys: [],
        },
        sourceIssue: { ...TEST_ISSUE, file: "src/different.ts" },
      }).status
    ).toBe("inconclusive");
  });

  it("queries QualityPort and IssueSourcePort cleanly and handles API errors as inconclusive", async () => {
    const issueSource: IssueSourcePort = {
      listOpenIssues: async () => [TEST_ISSUE],
      getIssue: async () => TEST_ISSUE,
    };
    const quality: QualityPort = {
      pullRequestGate: async () => ({
        status: "OK",
        resolvedIssueKeys: [TEST_ISSUE.key],
        newIssueKeys: [],
      }),
      projectDebtMinutes: async () => 500,
    };

    const gate = new IssueResolvedGate({
      quality,
      issueSource,
      clock: makeFakeClock(),
    });
    const ok = await gate.run({
      issue: TEST_ISSUE,
      worktree: "/tmp/wt",
      prNumber: 3,
      policy: TEST_POLICY,
    });
    expect(ok.status).toBe("pass");

    const errorGate = new IssueResolvedGate({
      quality,
      issueSource: {
        listOpenIssues: async () => [],
        getIssue: async () => {
          throw new AdapterParseError("SonarQube", "Malformed issue object");
        },
      },
      clock: makeFakeClock(),
    });
    const errRes = await errorGate.run({
      issue: TEST_ISSUE,
      worktree: "/tmp/wt",
      prNumber: 3,
      policy: TEST_POLICY,
    });
    expect(errRes.status).toBe("inconclusive");
  });
});

describe("gate pipeline + decide() integration", () => {
  const passGate = (id: string): Gate => ({
    id,
    run: async () => ({
      gateId: id,
      status: "pass",
      reason: `${id} passed`,
      evidence: {},
    }),
  });
  const failGate = (id: string): Gate => ({
    id,
    run: async () => ({
      gateId: id,
      status: "fail",
      reason: `${id} failed`,
      evidence: {},
    }),
  });

  it("routes MERGE, REJECT, and NEEDS_HUMAN cleanly through decide() with single PR poll", async () => {
    let pollCount = 0;
    const quality: QualityPort = {
      pullRequestGate: async () => {
        pollCount += 1;
        return {
          status: "OK",
          resolvedIssueKeys: [TEST_ISSUE.key],
          newIssueKeys: [],
        };
      },
      projectDebtMinutes: async () => 500,
    };

    const merged = await evaluateFullGatePipeline({
      ctx: {
        issue: TEST_ISSUE,
        worktree: "/tmp/wt",
        prNumber: 3,
        policy: TEST_POLICY,
      },
      testsGreenGate: passGate("tests_green"),
      scopeOkGate: passGate("scope_ok"),
      quality,
      clock: makeFakeClock(),
    });
    expect(pollCount).toBe(1);
    expect(merged.gateResults).toHaveLength(4);
    expect(merged.decision.decision).toBe("MERGE");

    // Vulnerability must go to NEEDS_HUMAN even when all 4 gates pass
    const vuln = await evaluateFullGatePipeline({
      ctx: {
        issue: { ...TEST_ISSUE, type: "VULNERABILITY" },
        worktree: "/tmp/wt",
        prNumber: 3,
        policy: TEST_POLICY,
      },
      testsGreenGate: passGate("tests_green"),
      scopeOkGate: passGate("scope_ok"),
      quality,
      clock: makeFakeClock(),
    });
    expect(vuln.decision.decision).toBe("NEEDS_HUMAN");

    // Any gate failure -> REJECT
    const rejected = await evaluateFullGatePipeline({
      ctx: {
        issue: TEST_ISSUE,
        worktree: "/tmp/wt",
        prNumber: 3,
        policy: TEST_POLICY,
      },
      testsGreenGate: passGate("tests_green"),
      scopeOkGate: failGate("scope_ok"),
      quality,
      clock: makeFakeClock(),
    });
    expect(rejected.decision.decision).toBe("REJECT");
  });
});
