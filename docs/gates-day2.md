# Vegapunk Gates — Day 2 Adapters & Local Gates (`packages/gates`)

This document summarizes **Aritra's Day 2 deliverables** in `@vegapunk/gates`, extending the Day 1 scaffolds into full contract implementations and adding `tests_green` and `scope_ok`.

---

## 1. Day 2 Implementations

| Component | File | Contract / Responsibility |
| --- | --- | --- |
| `SonarIssueSourceAdapter` | [sonarqube.ts](../packages/gates/src/sonarqube.ts) | `IssueSourcePort` with multi-page SonarQube `/api/issues/search` pagination (`p`, `ps`, `paging.total`), token redaction, and safe parsing |
| `GitHubScmAdapter` | [github.ts](../packages/gates/src/github.ts) | Full `ScmPort`: idempotent `pushBranch` (with `Vegapunk-Issue` / `Vegapunk-Shift` trailers and ephemeral `http.<origin>.extraheader` auth), idempotent `openPullRequest` (with 422 race recovery), idempotent `mergePullRequest` (`squash`), `labelPullRequest`, idempotent `revertMerged`, and `mainStatus` |
| `GitWorktreeAdapter` | [worktree.ts](../packages/gates/src/worktree.ts) | `WorktreePort`: isolated detached git worktrees inside a controlled directory with path-traversal/ref validation (`prepare`, `reset`, `remove`) without touching the main working tree |
| `ContainerTestRunnerAdapter` | [test-runner.ts](../packages/gates/src/test-runner.ts) | `TestRunnerPort`: executes target tests via `docker run --network=none --read-only` (`vegapunk-target-runner:latest`), handles timeouts (with `docker rm -f`), exit codes, infra failures, and `node --test` count parsing |
| `TestsGreenGate` / `evaluateTestsGreen` | [gates.ts](../packages/gates/src/gates.ts) | `tests_green` `Gate`: enforces `after.passed && after.failed <= before.failed`; classifies container timeouts/errors as `inconclusive` |
| `ScopeOkGate` / `evaluateScopeOk` | [gates.ts](../packages/gates/src/gates.ts) | `scope_ok` `Gate`: inspects `git diff --numstat HEAD` and untracked files against `policy.maxChangedLines` and `issue.file` (plus directly related test files) |
| Centralized Subprocess Runner | [exec.ts](../packages/gates/src/exec.ts) | Single-module `execFile` wrapper using fixed argument arrays (zero shell strings) |

---

## 2. Integration Notes for Srinjoy (Day 3 Wiring)

- `@vegapunk/gates` depends solely on `@vegapunk/contract` (zero dependency on `@vegapunk/core`).
- For real shifts, construct and wire:
  - `issueSource`: `new SonarIssueSourceAdapter({ config: loadSonarConfigFromEnv() })`
  - `quality`: `new SonarQualityAdapter({ config: loadSonarConfigFromEnv() })`
  - `scm`: `new GitHubScmAdapter({ config: loadGitHubConfigFromEnv(), shiftId })`
  - `worktree`: `new GitWorktreeAdapter({ repoDir, worktreesDir })`
  - `testRunner`: `new ContainerTestRunnerAdapter({ testCommand: process.env.TARGET_TEST_CMD })`
- In `packages/core/src/issue-workflow.ts` (`vp_local_checks`), replace the inline `scopeGate` placeholder with `ScopeOkGate` (or `evaluateScopeOk`) and `evaluateTestsGreen` / `TestsGreenGate` so real worktree diffs and container timeouts (`inconclusive` -> `NEEDS_HUMAN`) are honored.
