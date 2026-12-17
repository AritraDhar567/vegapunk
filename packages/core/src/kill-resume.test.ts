import { spawn } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  FAKE_PORT_SYMBOL,
  type Policy,
  type PortBundle,
  type PullRequest,
  type SonarIssue,
} from "@vegapunk/contract";
import { LedgerWriter, readLedger } from "@vegapunk/ledger";
import { createFakePorts } from "@vegapunk/testing";
import {
  YorkGovernor,
  loadCheckpoint,
  runOrResumeIssueWorkflow,
} from "./index.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(HERE, "../../..");

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) {
      rmSync(d, { recursive: true, force: true });
    }
  }
});

const POLICY: Policy = {
  version: 1,
  shiftHours: 8,
  maxIssues: 10,
  concurrency: 1,
  autoMerge: true,
  maxChangedLines: 40,
  neverAutoMerge: ["VULNERABILITY", "SECURITY_HOTSPOT"],
  budget: { maxUsd: 25, maxTirionRuns: 50, tirionTimeoutMs: 10_000 },
  patrol: { pollMs: 10 },
};

const SAMPLE_ISSUE: SonarIssue = {
  key: "CHAOS-1",
  rule: "typescript:S1481",
  type: "CODE_SMELL",
  severity: "MAJOR",
  file: "src/index.ts",
  line: 14,
  message: "Remove unused variable",
  effortMinutes: 10,
};

interface PersistedScmDiskState {
  nextPrNumber: number;
  prs: PullRequest[];
  pushedBranches: string[];
  labels: Record<number, string[]>;
  openPrCalls: number;
  pushBranchCalls: number;
  mergePrCalls: number;
  fixCalls: number;
}

/**
 * Disk-backed fake ports shared across a SIGKILL'd child process and the resumed process,
 * so we can count real cross-process side effects (branches pushed, PRs opened, merges, fixes).
 */
function createDiskBackedPorts(
  dir: string,
  { hangFix = false }: { hangFix?: boolean } = {}
): PortBundle & { readState(): PersistedScmDiskState } {
  const statePath = join(dir, "disk-scm-state.json");
  const readState = (): PersistedScmDiskState => {
    if (!existsSync(statePath)) {
      return {
        nextPrNumber: 1,
        prs: [],
        pushedBranches: [],
        labels: {},
        openPrCalls: 0,
        pushBranchCalls: 0,
        mergePrCalls: 0,
        fixCalls: 0,
      };
    }
    return JSON.parse(readFileSync(statePath, "utf8")) as PersistedScmDiskState;
  };
  const writeState = (st: PersistedScmDiskState) => {
    writeFileSync(`${statePath}.tmp`, JSON.stringify(st, null, 2), "utf8");
    renameSync(`${statePath}.tmp`, statePath);
  };

  const base = createFakePorts([SAMPLE_ISSUE]);
  return {
    issueSource: base.issueSource,
    worktree: base.worktree,
    testRunner: base.testRunner,
    clock: base.clock,
    fixer: {
      [FAKE_PORT_SYMBOL]: true,
      async fix(req) {
        const st = readState();
        st.fixCalls += 1;
        writeState(st);
        if (hangFix) {
          writeFileSync(join(dir, "fix-started.flag"), "1", "utf8");
          await new Promise<void>(() => {
            setInterval(() => {}, 1_000);
          });
        }
        return base.fixer.fix(req);
      },
    },
    scm: {
      [FAKE_PORT_SYMBOL]: true,
      async findPullRequest(headBranch) {
        return readState().prs.find((p) => p.headBranch === headBranch) ?? null;
      },
      async pushBranch(_wt, branch) {
        const st = readState();
        st.pushBranchCalls += 1;
        if (!st.pushedBranches.includes(branch)) {
          st.pushedBranches.push(branch);
        }
        writeState(st);
        return { commitSha: `sha_${branch}` };
      },
      async openPullRequest(branch) {
        const st = readState();
        st.openPrCalls += 1;
        const existing = st.prs.find((p) => p.headBranch === branch);
        if (existing) {
          writeState(st);
          return existing;
        }
        const pr: PullRequest = {
          number: st.nextPrNumber,
          url: `https://github.com/example/repo/pull/${st.nextPrNumber}`,
          headBranch: branch,
          state: "open",
        };
        st.nextPrNumber += 1;
        st.prs.push(pr);
        writeState(st);
        return pr;
      },
      async mergePullRequest(prNumber) {
        const st = readState();
        st.mergePrCalls += 1;
        st.prs = st.prs.map((p) =>
          p.number === prNumber ? { ...p, state: "merged" } : p
        );
        writeState(st);
      },
      async labelPullRequest(prNumber, label) {
        const st = readState();
        const arr = st.labels[prNumber] ?? [];
        if (!arr.includes(label)) arr.push(label);
        st.labels[prNumber] = arr;
        writeState(st);
      },
      async revertMerged(prNumber) {
        return {
          number: prNumber + 1000,
          url: `https://github.com/example/repo/pull/${prNumber + 1000}`,
          headBranch: `vegapunk/revert-${prNumber}`,
          state: "merged",
        };
      },
      async mainStatus() {
        return { ciGreen: true, sonarGateOk: true };
      },
    },
    quality: {
      [FAKE_PORT_SYMBOL]: true,
      async pullRequestGate(prNumber) {
        return {
          status: "OK",
          resolvedIssueKeys: [SAMPLE_ISSUE.key],
          newIssueKeys: [],
          url: `https://sonarcloud.io/pr/${prNumber}`,
        };
      },
      async projectDebtMinutes() {
        return 100;
      },
    },
    readState,
  };
}

function writeChildRunnerScript(dir: string): string {
  const scriptPath = join(dir, "child-runner.mjs");
  const coreUrl = pathToFileURL(join(REPO_ROOT, "packages/core/dist/index.js")).href;
  const ledgerUrl = pathToFileURL(join(REPO_ROOT, "packages/ledger/dist/index.js")).href;
  const testingUrl = pathToFileURL(join(REPO_ROOT, "packages/testing/dist/index.js")).href;
  const contractUrl = pathToFileURL(join(REPO_ROOT, "packages/contract/dist/index.js")).href;

  writeFileSync(
    scriptPath,
    `
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FAKE_PORT_SYMBOL } from ${JSON.stringify(contractUrl)};
import { LedgerWriter } from ${JSON.stringify(ledgerUrl)};
import { createFakePorts } from ${JSON.stringify(testingUrl)};
import { YorkGovernor, runOrResumeIssueWorkflow } from ${JSON.stringify(coreUrl)};

const dir = process.argv[2];
const hangFix = process.argv.includes("--hang-fix");
const shiftDir = join(dir, "runs");
const stateDir = join(dir, "state");

const issue = ${JSON.stringify(SAMPLE_ISSUE)};
const policy = ${JSON.stringify(POLICY)};

const statePath = join(dir, "disk-scm-state.json");
const readState = () => existsSync(statePath)
  ? JSON.parse(readFileSync(statePath, "utf8"))
  : { nextPrNumber: 1, prs: [], pushedBranches: [], labels: {}, openPrCalls: 0, pushBranchCalls: 0, mergePrCalls: 0, fixCalls: 0 };
const writeState = (st) => {
  writeFileSync(statePath + ".tmp", JSON.stringify(st, null, 2), "utf8");
  renameSync(statePath + ".tmp", statePath);
};

const base = createFakePorts([issue]);
const ports = {
  issueSource: base.issueSource,
  worktree: base.worktree,
  testRunner: base.testRunner,
  clock: base.clock,
  fixer: {
    [FAKE_PORT_SYMBOL]: true,
    async fix(req) {
      const st = readState();
      st.fixCalls += 1;
      writeState(st);
      if (hangFix) {
        writeFileSync(join(dir, "fix-started.flag"), "1", "utf8");
        await new Promise(() => { setInterval(() => {}, 1_000); });
      }
      return base.fixer.fix(req);
    }
  },
  scm: {
    [FAKE_PORT_SYMBOL]: true,
    async findPullRequest(headBranch) {
      return readState().prs.find((p) => p.headBranch === headBranch) ?? null;
    },
    async pushBranch(_wt, branch) {
      const st = readState();
      st.pushBranchCalls += 1;
      if (!st.pushedBranches.includes(branch)) st.pushedBranches.push(branch);
      writeState(st);
      return { commitSha: "sha_" + branch };
    },
    async openPullRequest(branch) {
      const st = readState();
      st.openPrCalls += 1;
      const existing = st.prs.find((p) => p.headBranch === branch);
      if (existing) { writeState(st); return existing; }
      const pr = { number: st.nextPrNumber, url: "https://github.com/example/repo/pull/" + st.nextPrNumber, headBranch: branch, state: "open" };
      st.nextPrNumber += 1;
      st.prs.push(pr);
      writeState(st);
      return pr;
    },
    async mergePullRequest(prNumber) {
      const st = readState();
      st.mergePrCalls += 1;
      st.prs = st.prs.map((p) => p.number === prNumber ? { ...p, state: "merged" } : p);
      writeState(st);
    },
    async labelPullRequest(prNumber, label) {
      const st = readState();
      const arr = st.labels[prNumber] ?? [];
      if (!arr.includes(label)) arr.push(label);
      st.labels[prNumber] = arr;
      writeState(st);
    },
    async revertMerged(prNumber) {
      return { number: prNumber + 1000, url: "https://example.com/rev", headBranch: "rev", state: "merged" };
    },
    async mainStatus() { return { ciGreen: true, sonarGateOk: true }; }
  },
  quality: {
    [FAKE_PORT_SYMBOL]: true,
    async pullRequestGate(prNumber) {
      return { status: "OK", resolvedIssueKeys: [issue.key], newIssueKeys: [], url: "https://sonarcloud.io/pr/" + prNumber };
    },
    async projectDebtMinutes() { return 100; }
  }
};

const ledger = LedgerWriter.open({ shiftDir, shiftId: "s-chaos", synthetic: true, now: () => ports.clock.now() });
const york = YorkGovernor.open(stateDir, "s-chaos", policy, ports.clock.now());
await runOrResumeIssueWorkflow(
  { ports, ledger, york, stateDir, gatePollIntervalMs: 1 },
  { issue, shiftId: "s-chaos", baseRef: "main", attempt: 1, policy }
);
`,
    "utf8"
  );
  return scriptPath;
}

async function spawnNodeChild(
  scriptPath: string,
  args: string[],
  envExtra: Record<string, string>
): Promise<{ code: number | null; signal: NodeJS.Signals | null; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [scriptPath, ...args], {
      cwd: REPO_ROOT,
      env: { ...process.env, ...envExtra },
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr?.on("data", (d) => {
      stderr += String(d);
    });
    child.once("exit", (code, signal) => resolve({ code, signal, stderr }));
  });
}

describe("core: kill-and-resume chaos matrix", () => {
  it("survives SIGKILL before every critical step boundary with 0 duplicate PRs and no repeated finished steps", async () => {
    const crashBoundaries = [
      "prepare_wt:before",
      "fix:before",
      "local_checks:before",
      "commit_push:before",
      "open_pr:before",
      "sonar_gate:before",
      "decide:before",
      "merge_or_queue:before",
      "record:before",
    ];

    for (const boundary of crashBoundaries) {
      const dir = makeTempDir("vp-chaos-");
      const script = writeChildRunnerScript(dir);
      const crash = await spawnNodeChild(script, [dir], {
        VEGAPUNK_CRASH_AT: boundary,
        VEGAPUNK_CRASH_ISSUE: SAMPLE_ISSUE.key,
      });
      expect(crash.signal, crash.stderr).toBe("SIGKILL");

      const stateDir = join(dir, "state");
      const saved = loadCheckpoint(stateDir, SAMPLE_ISSUE.key);
      expect(saved).not.toBeNull();
      expect(saved?.checkpoint.phase).toBe("after_superstep");

      // Resume in fresh run
      const ports = createDiskBackedPorts(dir);
      const ledger = LedgerWriter.open({
        shiftDir: join(dir, "runs"),
        shiftId: "s-chaos",
        synthetic: true,
        now: () => ports.clock.now(),
      });
      const york = YorkGovernor.open(stateDir, "s-chaos", POLICY, ports.clock.now());

      const resumed = await runOrResumeIssueWorkflow(
        { ports, ledger, york, stateDir, gatePollIntervalMs: 1 },
        {
          issue: SAMPLE_ISSUE,
          shiftId: "s-chaos",
          baseRef: "main",
          attempt: 1,
          policy: POLICY,
        }
      );

      expect(resumed.resumed).toBe(true);
      expect(resumed.run.status).toBe("succeeded");
      expect((resumed.run.output as { finalState: string }).finalState).toBe("MERGED");

      // Verify zero duplicate PRs / branches / merges / fixes
      const scmState = ports.readState();
      expect(scmState.prs).toHaveLength(1);
      expect(scmState.prs[0]?.state).toBe("merged");
      expect(scmState.openPrCalls).toBe(1);
      expect(scmState.pushBranchCalls).toBe(1);
      expect(scmState.mergePrCalls).toBe(1);
      expect(scmState.fixCalls).toBe(1);

      const events = readLedger(join(dir, "runs", "ledger.jsonl"));
      expect(events.some((e) => e.type === "step_retried_after_crash")).toBe(true);
      expect(events.filter((e) => e.type === "pr_opened")).toHaveLength(1);
      expect(events.filter((e) => e.type === "pr_merged")).toHaveLength(1);
    }
  }, 60_000);

  it("survives an external SIGKILL mid-flight during fix() and resumes cleanly", async () => {
    const dir = makeTempDir("vp-chaos-ext-");
    const script = writeChildRunnerScript(dir);

    const child = spawn(process.execPath, [script, dir, "--hang-fix"], {
      cwd: REPO_ROOT,
      env: process.env,
      stdio: "ignore",
    });

    const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
      (resolve) => child.once("exit", (code, signal) => resolve({ code, signal }))
    );

    const started = Date.now();
    while (!existsSync(join(dir, "fix-started.flag"))) {
      if (Date.now() - started > 15_000) {
        child.kill("SIGKILL");
        throw new Error("Timed out waiting for child fix step to begin");
      }
      await new Promise((r) => setTimeout(r, 25));
    }

    child.kill("SIGKILL");
    const crash = await exited;
    expect(crash.signal).toBe("SIGKILL");

    const stateDir = join(dir, "state");
    const saved = loadCheckpoint(stateDir, SAMPLE_ISSUE.key);
    expect(saved?.checkpoint.completedNodeIds).toEqual(["input", "claim", "prepare_wt"]);
    expect(saved?.checkpoint.nextNodeIds).toEqual(["fix"]);

    // Resume in fresh process state
    const ports = createDiskBackedPorts(dir, { hangFix: false });
    const ledger = LedgerWriter.open({
      shiftDir: join(dir, "runs"),
      shiftId: "s-chaos",
      synthetic: true,
      now: () => ports.clock.now(),
    });
    const york = YorkGovernor.open(stateDir, "s-chaos", POLICY, ports.clock.now());

    const resumed = await runOrResumeIssueWorkflow(
      { ports, ledger, york, stateDir, gatePollIntervalMs: 1 },
      {
        issue: SAMPLE_ISSUE,
        shiftId: "s-chaos",
        baseRef: "main",
        attempt: 1,
        policy: POLICY,
      }
    );

    expect(resumed.resumed).toBe(true);
    expect(resumed.retriedStep).toBe("fix");
    expect((resumed.run.output as { finalState: string }).finalState).toBe("MERGED");
    expect(ports.readState().prs).toHaveLength(1);
    expect(ports.readState().fixCalls).toBe(2); // 1 aborted in-flight + 1 retried
  });
});
