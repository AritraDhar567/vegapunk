import { existsSync, mkdirSync, rmSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import type { WorktreePort } from "@vegapunk/contract";
import { AdapterCommandError, AdapterConfigError } from "./errors.js";
import { execCommand, type CommandExecutor } from "./exec.js";

export interface GitWorktreeAdapterOptions {
  repoDir: string;
  worktreesDir: string;
  execImpl?: CommandExecutor;
  gitBinary?: string;
}

/** Validates an issue key so it cannot escape the controlled worktrees directory. */
export function assertSafeWorktreeIssueKey(issueKey: string): string {
  const trimmed = issueKey.trim();
  if (!trimmed || trimmed === "." || trimmed === "..") {
    throw new AdapterConfigError(
      `Invalid issue key for worktree path: '${issueKey}'.`
    );
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i] ?? "";
    const isAllowed =
      (ch >= "a" && ch <= "z") ||
      (ch >= "A" && ch <= "Z") ||
      (ch >= "0" && ch <= "9") ||
      ch === "." ||
      ch === "_" ||
      ch === "-";
    if (!isAllowed) {
      throw new AdapterConfigError(
        `Unsafe character '${ch}' in worktree issue key '${issueKey}'.`
      );
    }
  }
  return trimmed;
}

/** Validates a git ref or commit SHA passed to git worktree commands. */
export function assertSafeGitRef(ref: string): string {
  const trimmed = ref.trim();
  if (
    !trimmed ||
    trimmed.startsWith("-") ||
    trimmed.includes("..") ||
    trimmed.includes("@{") ||
    trimmed.includes("\\")
  ) {
    throw new AdapterConfigError(`Unsafe git baseRef '${ref}'.`);
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code <= 32 || code === 127 || "~^:?*[".includes(trimmed[i] ?? "")) {
      throw new AdapterConfigError(`Invalid character in git baseRef '${ref}'.`);
    }
  }
  return trimmed;
}

/**
 * Real WorktreePort adapter managing isolated git worktrees inside a controlled
 * directory without modifying the main repository working tree.
 */
export class GitWorktreeAdapter implements WorktreePort {
  private readonly repoDir: string;
  private readonly worktreesDir: string;
  private readonly execImpl: CommandExecutor;
  private readonly gitBinary: string;
  private readonly baseRefByIssue = new Map<string, string>();

  constructor(options: GitWorktreeAdapterOptions) {
    if (!options.repoDir.trim() || !options.worktreesDir.trim()) {
      throw new AdapterConfigError(
        "repoDir and worktreesDir must be non-empty for GitWorktreeAdapter."
      );
    }
    this.repoDir = resolve(options.repoDir);
    this.worktreesDir = resolve(options.worktreesDir);
    this.execImpl = options.execImpl ?? execCommand;
    this.gitBinary = options.gitBinary ?? "git";
  }

  /** Resolves a safe worktree path strictly inside `worktreesDir`. */
  resolveWorktreePath(issueKey: string): string {
    const safeKey = assertSafeWorktreeIssueKey(issueKey);
    const target = resolve(this.worktreesDir, safeKey);
    const rel = relative(this.worktreesDir, target);
    if (!rel || rel.startsWith("..") || isAbsolute(rel)) {
      throw new AdapterConfigError(
        `Worktree path '${target}' escapes controlled directory '${this.worktreesDir}'.`
      );
    }
    return target;
  }

  private async runGit(args: readonly string[], allowFailure = false): Promise<string> {
    const res = await this.execImpl({
      command: this.gitBinary,
      args,
      env: { GIT_TERMINAL_PROMPT: "0" },
      timeoutMs: 30_000,
    });
    if (!allowFailure && (res.exitCode !== 0 || res.timedOut)) {
      throw new AdapterCommandError({
        adapter: "GitWorktree",
        command: `git ${args[0] ?? ""}`.trim(),
        exitCode: res.exitCode,
        stderr: res.stderr || res.stdout,
        timedOut: res.timedOut,
      });
    }
    return res.stdout.trim();
  }

  async prepare(issueKey: string, baseRef: string): Promise<string> {
    if (!existsSync(this.repoDir)) {
      throw new AdapterConfigError(
        `Repository directory does not exist: '${this.repoDir}'.`
      );
    }
    const safeRef = assertSafeGitRef(baseRef);
    const wtPath = this.resolveWorktreePath(issueKey);
    mkdirSync(this.worktreesDir, { recursive: true });

    await this.runGit(["-C", this.repoDir, "worktree", "prune"]);

    if (existsSync(wtPath)) {
      if (existsSync(join(wtPath, ".git"))) {
        await this.runGit(["-C", wtPath, "reset", "--hard", safeRef]);
        await this.runGit(["-C", wtPath, "clean", "-fdx"]);
        this.baseRefByIssue.set(issueKey, safeRef);
        return wtPath;
      }
      rmSync(wtPath, { recursive: true, force: true });
    }

    await this.runGit([
      "-C",
      this.repoDir,
      "worktree",
      "add",
      "--detach",
      wtPath,
      safeRef,
    ]);
    this.baseRefByIssue.set(issueKey, safeRef);
    return wtPath;
  }

  async reset(issueKey: string): Promise<void> {
    const wtPath = this.resolveWorktreePath(issueKey);
    if (!existsSync(wtPath) || !existsSync(join(wtPath, ".git"))) {
      throw new AdapterConfigError(
        `Worktree for '${issueKey}' does not exist at '${wtPath}'.`
      );
    }
    const targetRef = this.baseRefByIssue.get(issueKey) ?? "HEAD";
    await this.runGit(["-C", wtPath, "reset", "--hard", targetRef]);
    await this.runGit(["-C", wtPath, "clean", "-fdx"]);
  }

  async remove(issueKey: string): Promise<void> {
    const wtPath = this.resolveWorktreePath(issueKey);
    if (existsSync(wtPath)) {
      const removed = await this.execImpl({
        command: this.gitBinary,
        args: ["-C", this.repoDir, "worktree", "remove", "--force", wtPath],
        env: { GIT_TERMINAL_PROMPT: "0" },
        timeoutMs: 30_000,
      });
      if (removed.exitCode !== 0 && existsSync(wtPath)) {
        rmSync(wtPath, { recursive: true, force: true });
      }
    }
    if (existsSync(this.repoDir)) {
      await this.runGit(["-C", this.repoDir, "worktree", "prune"], true);
    }
    this.baseRefByIssue.delete(issueKey);
  }
}
