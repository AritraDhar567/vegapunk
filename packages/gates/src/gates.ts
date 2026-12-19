import { existsSync, readFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import type {
  Gate,
  GateContext,
  GateResult,
  Policy,
  SonarIssue,
  TestRunSummary,
  TestRunnerPort,
} from "@vegapunk/contract";
import { AdapterCommandError } from "./errors.js";
import { execCommand, type CommandExecutor } from "./exec.js";

export interface ChangedFileStat {
  path: string;
  added: number;
  deleted: number;
  binary: boolean;
  untracked?: boolean;
}

export interface WorktreeDiffSummary {
  files: readonly ChangedFileStat[];
  totalChangedLines: number;
}

export interface TestsGreenGateOptions {
  testRunner: TestRunnerPort;
  /** Optional hook returning the pre-edit baseline TestRunSummary for a worktree. */
  getBeforeSummary?: (worktree: string) => Promise<TestRunSummary | undefined>;
}

export interface ScopeOkGateOptions {
  execImpl?: CommandExecutor;
  gitBinary?: string;
  /** Allow updating test files whose stem matches the target issue file (default true). */
  allowRelatedTests?: boolean;
  /** Additional explicitly permitted relative paths (optional). */
  extraAllowedPaths?: readonly string[];
}

/** Pure deterministic evaluation of `tests_green` from before/after test summaries. */
export function evaluateTestsGreen(
  before: TestRunSummary,
  after: TestRunSummary
): GateResult {
  const noRegression = after.passed && after.failed <= before.failed;
  const passedCount = Math.max(0, after.total - after.failed);

  if (!after.passed) {
    return {
      gateId: "tests_green",
      status: "fail",
      reason: `Tests failed (${after.failed} failed after edit vs ${before.failed} before)`,
      evidence: { before, after },
    };
  }

  if (after.failed > before.failed) {
    return {
      gateId: "tests_green",
      status: "fail",
      reason: `Test failures regressed (${after.failed} failed after edit vs ${before.failed} before)`,
      evidence: { before, after },
    };
  }

  return {
    gateId: "tests_green",
    status: "pass",
    reason: `Tests passed (${passedCount}/${after.total}, no regression vs baseline ${before.failed} failed)`,
    evidence: { before, after, noRegression },
  };
}

/**
 * `tests_green` Gate — runs target tests via `TestRunnerPort` and classifies
 * test execution errors/timeouts as `inconclusive` rather than pass or fail.
 */
export class TestsGreenGate implements Gate {
  readonly id = "tests_green";
  private readonly testRunner: TestRunnerPort;
  private readonly getBeforeSummary?: (
    worktree: string
  ) => Promise<TestRunSummary | undefined>;
  private readonly beforeCache = new Map<string, TestRunSummary>();

  constructor(options: TestsGreenGateOptions) {
    this.testRunner = options.testRunner;
    this.getBeforeSummary = options.getBeforeSummary;
  }

  /** Captures and caches the pre-edit baseline test run for a worktree. */
  async recordBefore(worktree: string): Promise<TestRunSummary> {
    const summary = await this.testRunner.run(worktree, "before");
    this.beforeCache.set(worktree, summary);
    return summary;
  }

  async run(ctx: GateContext): Promise<GateResult> {
    try {
      const cachedBefore =
        (await this.getBeforeSummary?.(ctx.worktree)) ??
        this.beforeCache.get(ctx.worktree);
      const before =
        cachedBefore ?? (await this.testRunner.run(ctx.worktree, "before"));
      const after = await this.testRunner.run(ctx.worktree, "after");
      return evaluateTestsGreen(before, after);
    } catch (err) {
      if (err instanceof AdapterCommandError) {
        return {
          gateId: this.id,
          status: "inconclusive",
          reason: err.timedOut
            ? `Test execution timed out: ${err.message}`
            : `Test container failed to execute cleanly: ${err.message}`,
          evidence: {
            timedOut: err.timedOut,
            exitCode: err.exitCode,
            command: err.command,
          },
        };
      }
      const message = err instanceof Error ? err.message : String(err);
      return {
        gateId: this.id,
        status: "inconclusive",
        reason: `Test execution errored: ${message}`,
        evidence: { error: message },
      };
    }
  }
}

export function normalizeRepoPath(filePath: string): string {
  let normalized = filePath.trim().replaceAll("\\", "/");
  while (normalized.startsWith("./")) {
    normalized = normalized.slice(2);
  }
  while (normalized.startsWith("/")) {
    normalized = normalized.slice(1);
  }
  return normalized;
}

function stripTestSuffix(stem: string): string {
  for (const suffix of [".test", ".spec", "_test", "_spec", "-test", "-spec"]) {
    if (stem.endsWith(suffix)) {
      return stem.slice(0, stem.length - suffix.length);
    }
  }
  return stem;
}

function fileStemWithoutExtensions(filePath: string): string {
  const file = basename(filePath);
  const ext = extname(file);
  const withoutExt = ext ? file.slice(0, file.length - ext.length) : file;
  return stripTestSuffix(withoutExt).toLowerCase();
}

function isTestFilePath(normalizedPath: string): boolean {
  const lower = normalizedPath.toLowerCase();
  return (
    lower.startsWith("test/") ||
    lower.startsWith("tests/") ||
    lower.includes("/test/") ||
    lower.includes("/tests/") ||
    lower.includes("/__tests__/") ||
    lower.includes(".test.") ||
    lower.includes(".spec.")
  );
}

function isSensitiveSystemPath(normalizedPath: string): boolean {
  const file = basename(normalizedPath).toLowerCase();
  return (
    file === ".env" ||
    file.startsWith(".env.") ||
    normalizedPath.startsWith(".git/") ||
    normalizedPath.startsWith(".github/workflows/")
  );
}

/** Parses `git diff --numstat` output into per-file line counts. */
export function parseGitDiffNumstat(stdout: string): ChangedFileStat[] {
  const files: ChangedFileStat[] = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    const parts = line.split("\t");
    if (parts.length < 3) {
      continue;
    }
    const addedRaw = parts[0] ?? "0";
    const deletedRaw = parts[1] ?? "0";
    const pathPart = parts.slice(2).join("\t");
    const binary = addedRaw === "-" || deletedRaw === "-";
    const added = binary ? 0 : Number.parseInt(addedRaw, 10) || 0;
    const deleted = binary ? 0 : Number.parseInt(deletedRaw, 10) || 0;
    files.push({
      path: normalizeRepoPath(pathPart),
      added,
      deleted,
      binary,
    });
  }
  return files;
}

/** Pure deterministic evaluation of `scope_ok` against policy.maxChangedLines and issue.file. */
export function evaluateScopeOk(params: {
  issue: Pick<SonarIssue, "key" | "file">;
  policy: Pick<Policy, "maxChangedLines">;
  diff: WorktreeDiffSummary;
  allowRelatedTests?: boolean;
  extraAllowedPaths?: readonly string[];
}): GateResult {
  const expectedFile = normalizeRepoPath(params.issue.file);
  const expectedStem = fileStemWithoutExtensions(expectedFile);
  const allowRelatedTests = params.allowRelatedTests ?? true;
  const extraSet = new Set(
    (params.extraAllowedPaths ?? []).map(normalizeRepoPath)
  );

  if (params.diff.files.length === 0) {
    return {
      gateId: "scope_ok",
      status: "fail",
      reason: "No modified files detected in worktree.",
      evidence: {
        expectedFile,
        maxChangedLines: params.policy.maxChangedLines,
        totalChangedLines: 0,
        changedFiles: [],
      },
    };
  }

  const unexpectedFiles: string[] = [];
  const binaryFiles: string[] = [];

  for (const file of params.diff.files) {
    const normPath = normalizeRepoPath(file.path);
    if (file.binary) {
      binaryFiles.push(normPath);
    }
    if (normPath === expectedFile || extraSet.has(normPath)) {
      continue;
    }
    if (isSensitiveSystemPath(normPath)) {
      unexpectedFiles.push(normPath);
      continue;
    }
    if (
      allowRelatedTests &&
      isTestFilePath(normPath) &&
      expectedStem.length > 0 &&
      fileStemWithoutExtensions(normPath) === expectedStem
    ) {
      continue;
    }
    unexpectedFiles.push(normPath);
  }

  const changedFiles = params.diff.files.map((f) => normalizeRepoPath(f.path));
  const evidence = {
    expectedFile,
    maxChangedLines: params.policy.maxChangedLines,
    totalChangedLines: params.diff.totalChangedLines,
    changedFiles,
    unexpectedFiles,
    binaryFiles,
    fileStats: params.diff.files,
  };

  if (unexpectedFiles.length > 0) {
    return {
      gateId: "scope_ok",
      status: "fail",
      reason: `Modified unexpected file(s) outside ${expectedFile}: ${unexpectedFiles.join(", ")}`,
      evidence,
    };
  }

  if (binaryFiles.length > 0) {
    return {
      gateId: "scope_ok",
      status: "fail",
      reason: `Binary file modification not permitted in automated fix: ${binaryFiles.join(", ")}`,
      evidence,
    };
  }

  if (params.diff.totalChangedLines > params.policy.maxChangedLines) {
    return {
      gateId: "scope_ok",
      status: "fail",
      reason: `Changed ${params.diff.totalChangedLines} lines, exceeding policy.maxChangedLines (${params.policy.maxChangedLines})`,
      evidence,
    };
  }

  return {
    gateId: "scope_ok",
    status: "pass",
    reason: `Changes scoped to ${changedFiles.join(", ")} (${params.diff.totalChangedLines}/${params.policy.maxChangedLines} lines)`,
    evidence,
  };
}

function countLinesInFile(fullPath: string): { lines: number; binary: boolean } {
  const buf = readFileSync(fullPath);
  if (buf.includes(0)) {
    return { lines: 0, binary: true };
  }
  if (buf.length === 0) {
    return { lines: 0, binary: false };
  }
  let lines = 1;
  for (let i = 0; i < buf.length; i += 1) {
    if (buf[i] === 10) {
      lines += 1;
    }
  }
  if (buf[buf.length - 1] === 10) {
    lines -= 1;
  }
  return { lines, binary: false };
}

/**
 * `scope_ok` Gate — inspects git diff + untracked files in `ctx.worktree`
 * and enforces `policy.maxChangedLines` and expected-file boundaries.
 */
export class ScopeOkGate implements Gate {
  readonly id = "scope_ok";
  private readonly execImpl: CommandExecutor;
  private readonly gitBinary: string;
  private readonly allowRelatedTests: boolean;
  private readonly extraAllowedPaths: readonly string[];

  constructor(options: ScopeOkGateOptions = {}) {
    this.execImpl = options.execImpl ?? execCommand;
    this.gitBinary = options.gitBinary ?? "git";
    this.allowRelatedTests = options.allowRelatedTests ?? true;
    this.extraAllowedPaths = options.extraAllowedPaths ?? [];
  }

  async run(ctx: GateContext): Promise<GateResult> {
    if (!ctx.worktree.trim() || !existsSync(ctx.worktree)) {
      return {
        gateId: this.id,
        status: "inconclusive",
        reason: `Worktree does not exist for scope inspection: '${ctx.worktree}'`,
        evidence: { worktree: ctx.worktree },
      };
    }

    try {
      const [diffRes, untrackedRes] = await Promise.all([
        this.execImpl({
          command: this.gitBinary,
          args: ["-C", ctx.worktree, "diff", "--numstat", "HEAD"],
          timeoutMs: 15_000,
        }),
        this.execImpl({
          command: this.gitBinary,
          args: [
            "-C",
            ctx.worktree,
            "ls-files",
            "--others",
            "--exclude-standard",
          ],
          timeoutMs: 15_000,
        }),
      ]);

      if (diffRes.exitCode !== 0 || untrackedRes.exitCode !== 0) {
        return {
          gateId: this.id,
          status: "inconclusive",
          reason: `Git diff inspection failed in '${ctx.worktree}': ${(diffRes.stderr || untrackedRes.stderr).trim()}`,
          evidence: {
            diffExitCode: diffRes.exitCode,
            untrackedExitCode: untrackedRes.exitCode,
          },
        };
      }

      const files = parseGitDiffNumstat(diffRes.stdout);
      const seenPaths = new Set(files.map((f) => f.path));

      for (const rawPath of untrackedRes.stdout.split(/\r?\n/)) {
        const relPath = normalizeRepoPath(rawPath);
        if (!relPath || seenPaths.has(relPath)) {
          continue;
        }
        const fullPath = join(ctx.worktree, relPath);
        const counted = existsSync(fullPath)
          ? countLinesInFile(fullPath)
          : { lines: 0, binary: false };
        files.push({
          path: relPath,
          added: counted.lines,
          deleted: 0,
          binary: counted.binary,
          untracked: true,
        });
        seenPaths.add(relPath);
      }

      const totalChangedLines = files.reduce(
        (sum, f) => sum + f.added + f.deleted,
        0
      );

      return evaluateScopeOk({
        issue: ctx.issue,
        policy: ctx.policy,
        diff: { files, totalChangedLines },
        allowRelatedTests: this.allowRelatedTests,
        extraAllowedPaths: this.extraAllowedPaths,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        gateId: this.id,
        status: "inconclusive",
        reason: `Scope inspection errored: ${message}`,
        evidence: { error: message },
      };
    }
  }
}
