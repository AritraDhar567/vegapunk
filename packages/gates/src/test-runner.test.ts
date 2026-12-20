import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AdapterCommandError, AdapterConfigError } from "./errors.js";
import type { CommandExecutor, ExecCommandRequest } from "./exec.js";
import {
  ContainerTestRunnerAdapter,
  parseTestOutputCounts,
} from "./test-runner.js";

describe("ContainerTestRunnerAdapter", () => {
  it("parses node --test summaries and falls back cleanly on exit codes", () => {
    const markedOut = [
      "ℹ tests 600",
      "ℹ pass 600",
      "ℹ fail 0",
      "ℹ tests 425",
      "ℹ pass 425",
      "ℹ fail 0",
    ].join("\n");
    expect(parseTestOutputCounts(markedOut, "", 0)).toEqual({
      total: 1025,
      failed: 0,
    });

    expect(parseTestOutputCounts("no summary", "boom", 1)).toEqual({
      total: 1,
      failed: 1,
    });
    expect(parseTestOutputCounts("ok", "", 0)).toEqual({
      total: 1,
      failed: 0,
    });
  });

  it("enforces no-network container flags and passes results on success and test failure", async () => {
    const wt = mkdtempSync(join(tmpdir(), "vp-runner-"));
    try {
      const seenCalls: ExecCommandRequest[] = [];
      const execImpl: CommandExecutor = async (req) => {
        seenCalls.push(req);
        return {
          exitCode: 0,
          stdout: "ℹ tests 425\nℹ pass 425\nℹ fail 0\n",
          stderr: "",
          durationMs: 2500,
          timedOut: false,
        };
      };

      const runner = new ContainerTestRunnerAdapter({ execImpl });
      const res = await runner.run(wt, "before");
      expect(res).toEqual({
        passed: true,
        total: 425,
        failed: 0,
        durationMs: 2500,
      });

      const args = seenCalls[0]!.args;
      expect(args).toContain("--network=none");
      expect(args).toContain("--read-only");
      expect(args).toContain("--cap-drop=ALL");
      expect(args).toContain("--security-opt=no-new-privileges:true");
      expect(args).toContain(`${wt}:/workspace:ro`);

      const failRunner = new ContainerTestRunnerAdapter({
        execImpl: async () => ({
          exitCode: 1,
          stdout: "ℹ tests 425\nℹ pass 424\nℹ fail 1\n",
          stderr: "assertion error",
          durationMs: 1800,
          timedOut: false,
        }),
      });
      const failRes = await failRunner.run(wt, "after");
      expect(failRes.passed).toBe(false);
      expect(failRes.total).toBe(425);
      expect(failRes.failed).toBe(1);
      expect(failRes.failureOutput).toContain("assertion error");
      expect(failRes.failureOutput).toContain("fail 1");
    } finally {
      rmSync(wt, { recursive: true, force: true });
    }
  });

  it("handles timeouts, docker daemon errors, missing worktrees, and secret env rejection", async () => {
    expect(() =>
      new ContainerTestRunnerAdapter({ testCommand: "  " })
    ).toThrow(AdapterConfigError);
    expect(() =>
      new ContainerTestRunnerAdapter({
        containerEnv: { TARGET_GITHUB_TOKEN: "secret" },
      })
    ).toThrow(AdapterConfigError);

    const wt = mkdtempSync(join(tmpdir(), "vp-runner-timeout-"));
    try {
      const removedContainers: string[] = [];
      const timeoutRunner = new ContainerTestRunnerAdapter({
        execImpl: async (req) => {
          if (req.args[0] === "rm") {
            removedContainers.push(req.args[2] ?? "");
            return { exitCode: 0, stdout: "", stderr: "", durationMs: 10, timedOut: false };
          }
          return {
            exitCode: 1,
            stdout: "",
            stderr: "timed out",
            durationMs: 5000,
            timedOut: true,
          };
        },
      });

      await expect(timeoutRunner.run(wt, "after")).rejects.toThrow(
        AdapterCommandError
      );
      expect(removedContainers).toHaveLength(1);

      const daemonDownRunner = new ContainerTestRunnerAdapter({
        execImpl: async () => ({
          exitCode: 125,
          stdout: "",
          stderr: "Cannot connect to the Docker daemon",
          durationMs: 50,
          timedOut: false,
        }),
      });
      await expect(daemonDownRunner.run(wt, "before")).rejects.toThrow(
        AdapterCommandError
      );

      await expect(
        daemonDownRunner.run(join(wt, "does-not-exist"), "before")
      ).rejects.toThrow(AdapterConfigError);
    } finally {
      rmSync(wt, { recursive: true, force: true });
    }
  });
});
