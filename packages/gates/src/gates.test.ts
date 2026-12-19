import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Policy, SonarIssue, TestRunnerPort } from "@vegapunk/contract";
import { AdapterCommandError } from "./errors.js";
import {
  ScopeOkGate,
  TestsGreenGate,
  evaluateScopeOk,
  evaluateTestsGreen,
  parseGitDiffNumstat,
} from "./gates.js";

const SAMPLE_POLICY: Policy = {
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

const SAMPLE_ISSUE: SonarIssue = {
  key: "VP-201",
  rule: "typescript:S2310",
  type: "CODE_SMELL",
  severity: "MAJOR",
  file: "src/helpers.ts",
  line: 12,
  message: "Do not reassign loop counter",
  effortMinutes: 10,
};

describe("tests_green gate", () => {
  it("passes when after tests pass with no regression, and fails on failure or regression", () => {
    const pass = evaluateTestsGreen(
      { passed: true, total: 425, failed: 0, durationMs: 1000 },
      { passed: true, total: 426, failed: 0, durationMs: 1100 }
    );
    expect(pass.status).toBe("pass");

    const fail = evaluateTestsGreen(
      { passed: true, total: 425, failed: 0, durationMs: 1000 },
      { passed: false, total: 425, failed: 2, durationMs: 1100 }
    );
    expect(fail.status).toBe("fail");

    const regression = evaluateTestsGreen(
      { passed: true, total: 10, failed: 1, durationMs: 500 },
      { passed: true, total: 10, failed: 2, durationMs: 500 }
    );
    expect(regression.status).toBe("fail");
  });

  it("uses cached baseline via recordBefore and returns inconclusive on timeout or error", async () => {
    const calls: string[] = [];
    const runner: TestRunnerPort = {
      async run(_wt, label) {
        calls.push(label);
        return { passed: true, total: 50, failed: 0, durationMs: 100 };
      },
    };
    const gate = new TestsGreenGate({ testRunner: runner });
    await gate.recordBefore("/tmp/wt");
    const res = await gate.run({
      issue: SAMPLE_ISSUE,
      worktree: "/tmp/wt",
      policy: SAMPLE_POLICY,
    });
    expect(res.status).toBe("pass");
    expect(calls).toEqual(["before", "after"]);

    const timeoutGate = new TestsGreenGate({
      testRunner: {
        async run() {
          throw new AdapterCommandError({
            adapter: "ContainerTestRunner",
            command: "docker run (after)",
            exitCode: 1,
            timedOut: true,
          });
        },
      },
    });
    const timedOutRes = await timeoutGate.run({
      issue: SAMPLE_ISSUE,
      worktree: "/tmp/wt",
      policy: SAMPLE_POLICY,
    });
    expect(timedOutRes.status).toBe("inconclusive");
    expect(timedOutRes.reason).toContain("timed out");
  });
});

describe("scope_ok gate", () => {
  it("parses numstat output and enforces expected file + maxChangedLines boundaries", () => {
    const parsed = parseGitDiffNumstat(
      "4\t2\tsrc/helpers.ts\n-\t-\tassets/logo.png\n"
    );
    expect(parsed).toEqual([
      { path: "src/helpers.ts", added: 4, deleted: 2, binary: false },
      { path: "assets/logo.png", added: 0, deleted: 0, binary: true },
    ]);

    const ok = evaluateScopeOk({
      issue: SAMPLE_ISSUE,
      policy: SAMPLE_POLICY,
      diff: {
        files: [
          { path: "src/helpers.ts", added: 5, deleted: 3, binary: false },
          {
            path: "test/unit/helpers.test.ts",
            added: 10,
            deleted: 0,
            binary: false,
          },
        ],
        totalChangedLines: 18,
      },
    });
    expect(ok.status).toBe("pass");

    const tooManyLines = evaluateScopeOk({
      issue: SAMPLE_ISSUE,
      policy: SAMPLE_POLICY,
      diff: {
        files: [
          { path: "src/helpers.ts", added: 35, deleted: 10, binary: false },
        ],
        totalChangedLines: 45,
      },
    });
    expect(tooManyLines.status).toBe("fail");
    expect(tooManyLines.reason).toContain("maxChangedLines");

    const unrelated = evaluateScopeOk({
      issue: SAMPLE_ISSUE,
      policy: SAMPLE_POLICY,
      diff: {
        files: [
          { path: "src/helpers.ts", added: 2, deleted: 1, binary: false },
          { path: "src/other.ts", added: 1, deleted: 1, binary: false },
        ],
        totalChangedLines: 5,
      },
    });
    expect(unrelated.status).toBe("fail");
    expect(unrelated.reason).toContain("src/other.ts");

    const sensitive = evaluateScopeOk({
      issue: SAMPLE_ISSUE,
      policy: SAMPLE_POLICY,
      diff: {
        files: [{ path: ".github/workflows/ci.yml", added: 1, deleted: 0, binary: false }],
        totalChangedLines: 1,
      },
    });
    expect(sensitive.status).toBe("fail");

    const empty = evaluateScopeOk({
      issue: SAMPLE_ISSUE,
      policy: SAMPLE_POLICY,
      diff: { files: [], totalChangedLines: 0 },
    });
    expect(empty.status).toBe("fail");
  });

  it("inspects a real git worktree including untracked files and rejects missing worktrees as inconclusive", async () => {
    const repo = mkdtempSync(join(tmpdir(), "vp-scope-repo-"));
    try {
      execFileSync("git", ["init", "--initial-branch=main", repo], {
        stdio: "ignore",
      });
      execFileSync("git", ["-C", repo, "config", "user.name", "Test"], {
        stdio: "ignore",
      });
      execFileSync(
        "git",
        ["-C", repo, "config", "user.email", "test@example.com"],
        { stdio: "ignore" }
      );
      execFileSync("git", ["-C", repo, "commit", "--allow-empty", "-m", "init"], {
        stdio: "ignore",
      });

      const gate = new ScopeOkGate();
      writeFileSync(join(repo, "helpers.ts"), "export const a = 1;\nexport const b = 2;\n");

      const passRes = await gate.run({
        issue: { ...SAMPLE_ISSUE, file: "helpers.ts" },
        worktree: repo,
        policy: SAMPLE_POLICY,
      });
      expect(passRes.status).toBe("pass");

      // Untracked unrelated file should fail scope_ok
      writeFileSync(join(repo, "rogue.ts"), "export const rogue = true;\n");
      const failRes = await gate.run({
        issue: { ...SAMPLE_ISSUE, file: "helpers.ts" },
        worktree: repo,
        policy: SAMPLE_POLICY,
      });
      expect(failRes.status).toBe("fail");
      expect(failRes.reason).toContain("rogue.ts");

      const missingRes = await gate.run({
        issue: SAMPLE_ISSUE,
        worktree: join(repo, "missing"),
        policy: SAMPLE_POLICY,
      });
      expect(missingRes.status).toBe("inconclusive");
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});
