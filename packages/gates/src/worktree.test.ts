import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AdapterConfigError } from "./errors.js";
import {
  GitWorktreeAdapter,
  assertSafeGitRef,
  assertSafeWorktreeIssueKey,
} from "./worktree.js";

function initTempRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "vp-wt-repo-"));
  const repoDir = join(dir, "repo");
  execFileSync("git", ["init", "--initial-branch=main", repoDir], {
    stdio: "ignore",
  });
  execFileSync("git", ["-C", repoDir, "config", "user.name", "Test"], {
    stdio: "ignore",
  });
  execFileSync(
    "git",
    ["-C", repoDir, "config", "user.email", "test@example.com"],
    { stdio: "ignore" }
  );
  writeFileSync(join(repoDir, "index.ts"), "export const a = 1;\n");
  execFileSync("git", ["-C", repoDir, "add", "."], { stdio: "ignore" });
  execFileSync("git", ["-C", repoDir, "commit", "-m", "init"], {
    stdio: "ignore",
  });
  return dir;
}

describe("GitWorktreeAdapter", () => {
  it("rejects path traversal, unsafe issue keys, and unsafe baseRefs", () => {
    expect(() => assertSafeWorktreeIssueKey("..")).toThrow(AdapterConfigError);
    expect(() => assertSafeWorktreeIssueKey(".")).toThrow(AdapterConfigError);
    expect(() => assertSafeWorktreeIssueKey("../escape")).toThrow(
      AdapterConfigError
    );
    expect(() => assertSafeWorktreeIssueKey("a/b")).toThrow(AdapterConfigError);
    expect(() => assertSafeWorktreeIssueKey("a\\b")).toThrow(
      AdapterConfigError
    );
    expect(() => assertSafeGitRef("--upload-pack=evil")).toThrow(
      AdapterConfigError
    );
    expect(() => assertSafeGitRef("main..other")).toThrow(AdapterConfigError);
  });

  it("prepares, resets, and removes isolated worktrees without touching main repo", async () => {
    const sandbox = initTempRepo();
    try {
      const repoDir = join(sandbox, "repo");
      const worktreesDir = join(sandbox, "worktrees");
      const adapter = new GitWorktreeAdapter({ repoDir, worktreesDir });

      // Leave an uncommitted change in main repo to prove it stays untouched
      writeFileSync(join(repoDir, "local-note.txt"), "keep-me\n");

      const wt = await adapter.prepare("VP-101", "main");
      expect(wt).toBe(join(worktreesDir, "VP-101"));
      expect(existsSync(join(wt, "index.ts"))).toBe(true);

      // Mutate worktree and add untracked file, then reset
      writeFileSync(join(wt, "index.ts"), "export const a = 999;\n");
      writeFileSync(join(wt, "scratch.tmp"), "dirty\n");
      await adapter.reset("VP-101");

      expect(readFileSync(join(wt, "index.ts"), "utf8").trim()).toBe(
        "export const a = 1;"
      );
      expect(existsSync(join(wt, "scratch.tmp"))).toBe(false);

      // Re-preparing an existing worktree resets cleanly and is idempotent
      writeFileSync(join(wt, "index.ts"), "export const a = 2;\n");
      const wtAgain = await adapter.prepare("VP-101", "main");
      expect(wtAgain).toBe(wt);
      expect(readFileSync(join(wt, "index.ts"), "utf8").trim()).toBe(
        "export const a = 1;"
      );

      // Main repo working tree remained completely untouched
      expect(readFileSync(join(repoDir, "local-note.txt"), "utf8")).toBe(
        "keep-me\n"
      );

      await adapter.remove("VP-101");
      expect(existsSync(wt)).toBe(false);

      // Removing a missing worktree is idempotent; resetting missing worktree errors cleanly
      await expect(adapter.remove("VP-101")).resolves.toBeUndefined();
      await expect(adapter.reset("VP-101")).rejects.toThrow(AdapterConfigError);
    } finally {
      rmSync(sandbox, { recursive: true, force: true });
    }
  });
});
