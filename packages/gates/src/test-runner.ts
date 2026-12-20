import { existsSync } from "node:fs";
import type { TestRunSummary, TestRunnerPort } from "@vegapunk/contract";
import {
  DEFAULT_CONTAINER_IMAGE,
  DEFAULT_CONTAINER_TEST_COMMAND,
  assertNoSecretsInContainerEnv,
  buildNoNetworkContainerRunArgs,
} from "./container-config.js";
import { AdapterCommandError, AdapterConfigError } from "./errors.js";
import { execCommand, type CommandExecutor } from "./exec.js";

export interface ContainerTestRunnerOptions {
  imageName?: string;
  testCommand?: string;
  timeoutMs?: number;
  memoryLimit?: string;
  pidsLimit?: number;
  cpus?: string;
  tmpfsSizeMb?: number;
  dockerBinary?: string;
  containerEnv?: Readonly<Record<string, string | undefined>>;
  execImpl?: CommandExecutor;
}

export interface ContainerTestRunResult extends TestRunSummary {
  label: "before" | "after";
  exitCode: number;
  stdoutTail: string;
  stderrTail: string;
}

const DEFAULT_TEST_TIMEOUT_MS = 180_000;
const TAIL_LIMIT = 2000;

function extractTrailingInt(line: string, prefix: string): number | undefined {
  const idx = line.indexOf(prefix);
  if (idx < 0) {
    return undefined;
  }
  const rest = line.slice(idx + prefix.length).trim();
  let end = 0;
  while (end < rest.length) {
    const code = rest.charCodeAt(end);
    if (code < 48 || code > 57) {
      break;
    }
    end += 1;
  }
  if (end === 0) {
    return undefined;
  }
  const parsed = Number.parseInt(rest.slice(0, end), 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * Parses `node --test` summary lines (`ℹ tests N`, `ℹ fail N`) or falls back
 * to exit-code totals without using backtracking regular expressions.
 */
export function parseTestOutputCounts(
  stdout: string,
  stderr: string,
  exitCode: number
): { total: number; failed: number } {
  const combined = `${stdout}\n${stderr}`;
  let nodeTestsSum = 0;
  let nodeFailSum = 0;
  let sawNodeTestSummary = false;

  for (const rawLine of combined.split(/\r?\n/)) {
    const line = rawLine.trim();
    const testsVal = extractTrailingInt(line, "ℹ tests ");
    if (testsVal !== undefined) {
      nodeTestsSum += testsVal;
      sawNodeTestSummary = true;
      continue;
    }
    const failVal = extractTrailingInt(line, "ℹ fail ");
    if (failVal !== undefined) {
      nodeFailSum += failVal;
      sawNodeTestSummary = true;
    }
  }

  if (sawNodeTestSummary && nodeTestsSum > 0) {
    return {
      total: nodeTestsSum,
      failed: exitCode === 0 ? nodeFailSum : Math.max(nodeFailSum, 1),
    };
  }

  return {
    total: 1,
    failed: exitCode === 0 ? 0 : 1,
  };
}

/**
 * Real TestRunnerPort adapter executing target repository tests inside the
 * hardened no-network Docker container (`vegapunk-target-runner:latest`).
 */
export class ContainerTestRunnerAdapter implements TestRunnerPort {
  private readonly imageName: string;
  private readonly testCommand: string;
  private readonly timeoutMs: number;
  private readonly memoryLimit?: string;
  private readonly pidsLimit?: number;
  private readonly cpus?: string;
  private readonly tmpfsSizeMb?: number;
  private readonly dockerBinary: string;
  private readonly containerEnv: Readonly<Record<string, string | undefined>>;
  private readonly execImpl: CommandExecutor;
  private seq = 0;

  constructor(options: ContainerTestRunnerOptions = {}) {
    this.imageName = (options.imageName ?? DEFAULT_CONTAINER_IMAGE).trim();
    this.testCommand = (
      options.testCommand ?? DEFAULT_CONTAINER_TEST_COMMAND
    ).trim();
    if (!this.imageName) {
      throw new AdapterConfigError(
        "ContainerTestRunnerAdapter requires a non-empty imageName."
      );
    }
    if (!this.testCommand) {
      throw new AdapterConfigError(
        "ContainerTestRunnerAdapter requires a non-empty testCommand."
      );
    }
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TEST_TIMEOUT_MS;
    this.memoryLimit = options.memoryLimit;
    this.pidsLimit = options.pidsLimit;
    this.cpus = options.cpus;
    this.tmpfsSizeMb = options.tmpfsSizeMb;
    this.dockerBinary = options.dockerBinary ?? "docker";
    this.containerEnv = options.containerEnv ?? {};
    assertNoSecretsInContainerEnv(this.containerEnv);
    this.execImpl = options.execImpl ?? execCommand;
  }

  /** Runs the test suite inside the isolated container and returns detailed output. */
  async runDetailed(
    worktree: string,
    label: "before" | "after"
  ): Promise<ContainerTestRunResult> {
    if (!worktree.trim() || !existsSync(worktree)) {
      throw new AdapterConfigError(
        `Worktree directory does not exist for test run: '${worktree}'.`
      );
    }

    assertNoSecretsInContainerEnv(this.containerEnv);
    this.seq += 1;
    const containerName = `vegapunk-test-${label}-${process.pid}-${this.seq}`;
    const args = buildNoNetworkContainerRunArgs({
      imageName: this.imageName,
      testCommand: this.testCommand,
      worktreePath: worktree,
      memoryLimit: this.memoryLimit,
      pidsLimit: this.pidsLimit,
      cpus: this.cpus,
      tmpfsSizeMb: this.tmpfsSizeMb,
      containerName,
    });

    // Inject non-secret containerEnv flags right before imageName if provided.
    const extraEnvArgs: string[] = [];
    for (const [k, v] of Object.entries(this.containerEnv)) {
      if (v !== undefined) {
        extraEnvArgs.push("-e", `${k}=${v}`);
      }
    }
    const finalArgs =
      extraEnvArgs.length > 0
        ? [...args.slice(0, -1), ...extraEnvArgs, args[args.length - 1]!]
        : args;

    const result = await this.execImpl({
      command: this.dockerBinary,
      args: finalArgs,
      timeoutMs: this.timeoutMs,
    });

    if (result.timedOut) {
      // Best-effort cleanup of timed-out container so it never lingers.
      await this.execImpl({
        command: this.dockerBinary,
        args: ["rm", "-f", containerName],
        timeoutMs: 10_000,
      }).catch(() => undefined);

      throw new AdapterCommandError({
        adapter: "ContainerTestRunner",
        command: `docker run (${label})`,
        exitCode: result.exitCode,
        stderr: result.stderr || result.stdout,
        timedOut: true,
      });
    }

    // Docker CLI reserves 125 (daemon/run failure), 126 (cannot invoke), 127 (not found).
    if (
      result.exitCode === 125 ||
      result.exitCode === 126 ||
      result.exitCode === 127
    ) {
      throw new AdapterCommandError({
        adapter: "ContainerTestRunner",
        command: `docker run (${label})`,
        exitCode: result.exitCode,
        stderr: result.stderr || result.stdout,
      });
    }

    const counts = parseTestOutputCounts(
      result.stdout,
      result.stderr,
      result.exitCode
    );
    return {
      label,
      passed: result.exitCode === 0,
      total: counts.total,
      failed: counts.failed,
      durationMs: result.durationMs,
      exitCode: result.exitCode,
      stdoutTail: result.stdout.slice(-TAIL_LIMIT),
      stderrTail: result.stderr.slice(-TAIL_LIMIT),
    };
  }

  async run(
    worktree: string,
    label: "before" | "after"
  ): Promise<TestRunSummary> {
    const detailed = await this.runDetailed(worktree, label);
    const combinedFailure = !detailed.passed
      ? [detailed.stderrTail, detailed.stdoutTail]
          .map((s) => s.trim())
          .filter(Boolean)
          .join("\n")
          .slice(-2500)
      : undefined;
    return {
      passed: detailed.passed,
      total: detailed.total,
      failed: detailed.failed,
      durationMs: detailed.durationMs,
      ...(detailed.coveragePct !== undefined
        ? { coveragePct: detailed.coveragePct }
        : {}),
      ...(combinedFailure ? { failureOutput: combinedFailure } : {}),
    };
  }
}
