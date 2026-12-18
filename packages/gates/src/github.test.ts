import { describe, expect, it } from "vitest";
import type { GitHubAdapterConfig } from "./config.js";
import {
  AdapterHttpError,
  AdapterNotImplementedError,
  AdapterParseError,
} from "./errors.js";
import { GitHubScmAdapter } from "./github.js";
import type { FetchLike } from "./http.js";

const TEST_GH_CONFIG: GitHubAdapterConfig = {
  apiBaseUrl: "https://api.github.com",
  token: "github_pat_secret_987654",
  owner: "Sourjya-Saha",
  repo: "marked",
  defaultBranch: "master",
  timeoutMs: 5_000,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("github scm adapter scaffold", () => {
  it("finds open, merged, and closed pull requests by head branch", async () => {
    const urls: string[] = [];
    const fetchImpl: FetchLike = async (input, init) => {
      urls.push(String(input));
      const headers = new Headers(init?.headers);
      expect(headers.get("Authorization")).toBe("Bearer github_pat_secret_987654");
      expect(headers.get("Accept")).toBe("application/vnd.github+json");
      return jsonResponse([
        {
          number: 42,
          html_url: "https://github.com/Sourjya-Saha/marked/pull/42",
          state: "closed",
          merged_at: "2026-12-18T10:00:00Z",
          head: { ref: "vegapunk/VP-101" },
        },
      ]);
    };

    const scm = new GitHubScmAdapter({ config: TEST_GH_CONFIG, fetchImpl });
    const pr = await scm.findPullRequest("vegapunk/VP-101");
    expect(pr).toEqual({
      number: 42,
      url: "https://github.com/Sourjya-Saha/marked/pull/42",
      headBranch: "vegapunk/VP-101",
      state: "merged",
    });
    expect(urls[0]).toContain("head=Sourjya-Saha%3Avegapunk%2FVP-101");
  });

  it("returns null on empty PR list or blank headBranch", async () => {
    const fetchImpl: FetchLike = async () => jsonResponse([]);
    const scm = new GitHubScmAdapter({ config: TEST_GH_CONFIG, fetchImpl });
    await expect(scm.findPullRequest("vegapunk/none")).resolves.toBeNull();
    await expect(scm.findPullRequest("  ")).resolves.toBeNull();
  });

  it("handles GitHub HTTP failures without leaking tokens", async () => {
    const fetchImpl: FetchLike = async () =>
      new Response("Bad credentials github_pat_secret_987654", {
        status: 401,
        statusText: "Unauthorized",
      });
    const scm = new GitHubScmAdapter({ config: TEST_GH_CONFIG, fetchImpl });

    await expect(scm.findPullRequest("vegapunk/VP-1")).rejects.toThrow(
      AdapterHttpError
    );
    try {
      await scm.findPullRequest("vegapunk/VP-1");
    } catch (err) {
      expect((err as Error).message).not.toContain("github_pat_secret_987654");
      expect((err as Error).message).toContain("***");
    }
  });

  it("throws AdapterParseError on empty body, invalid JSON, or malformed PR payload", async () => {
    const emptyFetch: FetchLike = async () => new Response("", { status: 200 });
    await expect(
      new GitHubScmAdapter({
        config: TEST_GH_CONFIG,
        fetchImpl: emptyFetch,
      }).findPullRequest("b")
    ).rejects.toThrow(AdapterParseError);

    const nonJsonFetch: FetchLike = async () =>
      new Response("<html>502</html>", { status: 200 });
    await expect(
      new GitHubScmAdapter({
        config: TEST_GH_CONFIG,
        fetchImpl: nonJsonFetch,
      }).findPullRequest("b")
    ).rejects.toThrow(AdapterParseError);

    const nonArrayFetch: FetchLike = async () => jsonResponse({ items: [] });
    await expect(
      new GitHubScmAdapter({
        config: TEST_GH_CONFIG,
        fetchImpl: nonArrayFetch,
      }).findPullRequest("b")
    ).rejects.toThrow(AdapterParseError);

    const badPrFetch: FetchLike = async () =>
      jsonResponse([{ number: "42", state: "open" }]);
    await expect(
      new GitHubScmAdapter({
        config: TEST_GH_CONFIG,
        fetchImpl: badPrFetch,
      }).findPullRequest("b")
    ).rejects.toThrow(AdapterParseError);
  });

  it("evaluates mainStatus from check-runs and combined commit statuses", async () => {
    const passingFetch: FetchLike = async (input) => {
      if (String(input).includes("/check-runs")) {
        return jsonResponse({
          total_count: 2,
          check_runs: [
            { name: "CI", status: "completed", conclusion: "success" },
            { name: "SonarCloud Code Analysis", status: "completed", conclusion: "success" },
          ],
        });
      }
      return jsonResponse({ state: "success", statuses: [] });
    };
    const scmPass = new GitHubScmAdapter({
      config: TEST_GH_CONFIG,
      fetchImpl: passingFetch,
    });
    await expect(scmPass.mainStatus()).resolves.toEqual({
      ciGreen: true,
      sonarGateOk: true,
    });

    const sonarRedFetch: FetchLike = async (input) => {
      if (String(input).includes("/check-runs")) {
        return jsonResponse({
          total_count: 2,
          check_runs: [
            { name: "CI", status: "completed", conclusion: "success" },
            { name: "SonarCloud Code Analysis", status: "completed", conclusion: "failure" },
          ],
        });
      }
      return jsonResponse({ state: "pending", statuses: [] });
    };
    const scmRed = new GitHubScmAdapter({
      config: TEST_GH_CONFIG,
      fetchImpl: sonarRedFetch,
    });
    await expect(scmRed.mainStatus()).resolves.toEqual({
      ciGreen: false,
      sonarGateOk: false,
    });
  });

  it("explicitly rejects Day 2 mutating ScmPort operations during Day 1", async () => {
    const scm = new GitHubScmAdapter({
      config: TEST_GH_CONFIG,
      fetchImpl: async () => jsonResponse([]),
    });

    await expect(scm.pushBranch("/tmp/wt", "vegapunk/VP-1")).rejects.toThrow(
      AdapterNotImplementedError
    );
    await expect(
      scm.openPullRequest("vegapunk/VP-1", "title", "body")
    ).rejects.toThrow(AdapterNotImplementedError);
    await expect(scm.mergePullRequest(1)).rejects.toThrow(
      AdapterNotImplementedError
    );
    await expect(scm.labelPullRequest(1, "needs-human")).rejects.toThrow(
      AdapterNotImplementedError
    );
    await expect(scm.revertMerged(1)).rejects.toThrow(
      AdapterNotImplementedError
    );
  });
});
