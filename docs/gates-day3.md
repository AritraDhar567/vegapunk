# Vegapunk Gates — Day 3 Quality Gates, Reconciliation & Chaos Harness (`packages/gates`)

This document covers **Aritra's Day 3 deliverables** in `@vegapunk/gates`, building on the Day 1/Day 2 adapters and integrating cleanly with Srinjoy's `5b5da5e` end-to-end shift pipeline.

---

## 1. Day 3 Components Added

| Component | File | Responsibility |
| --- | --- | --- |
| `SonarQualityAdapter` | [sonarqube.ts](../packages/gates/src/sonarqube.ts) | `QualityPort`: `pullRequestGate(prNumber)` (with up to 500 PR issues per query), `projectDebtMinutes()` (`sqale_index`), `getProjectSnapshot()` |
| `SonarPrGate` & `pollPullRequestGate` | [pr-gates.ts](../packages/gates/src/pr-gates.ts) | Standalone `sonar_pr_gate` `Gate`: polls through `PENDING`/`NONE` using S3 poller config, treats timeouts/auth/rate-limit/malformed errors as `inconclusive` (never `pass`) |
| `IssueResolvedGate` & `evaluateIssueResolved` | [pr-gates.ts](../packages/gates/src/pr-gates.ts) | Standalone `issue_resolved` `Gate`: fails on open/new PR issues or `ERROR`, returns `inconclusive` on `PENDING`/`NONE`/missing project issue/mismatched keys, passes on explicit resolution or SonarCloud PR OK + 0 new issues on scoped edit |
| `evaluateFullGatePipeline` | [pr-gates.ts](../packages/gates/src/pr-gates.ts) | Runs `tests_green`, `scope_ok`, `sonar_pr_gate`, and `issue_resolved` without duplicate PR polling and delegates disposition to `@vegapunk/contract`'s `decide()` |
| `reconcileBootState` | [reconciliation.ts](../packages/gates/src/reconciliation.ts) | Boot reconciliation following the Truth Hierarchy (Real SCM/Sonar -> Checkpoints -> Ledger): aligns open/merged/closed PRs, resets or re-prepares interrupted pre-commit worktrees, removes orphaned terminal worktrees, and reports ledger/SCM disagreements |
| `runRealAdapterChaosMatrix` | [chaos-harness.ts](../packages/gates/src/chaos-harness.ts) | Deterministic real-adapter chaos harness covering 14 failure/recovery scenarios across mocked APIs and real temporary bare git remotes/worktrees |

### Minimal Core Integration Fix
- In [issue-workflow.ts](../packages/core/src/issue-workflow.ts) (`vp_sonar_gate`), wrapped `ports.quality.pullRequestGate(prNumber)` polling in `try/catch` so transient SonarCloud HTTP/network/rate-limit exceptions produce `inconclusive` (`NEEDS_HUMAN`) instead of aborting the issue workflow.

---

## 2. Environment Variables (Names Only — Never Commit Secrets)

| Variable | Owner | Required For | Notes |
| --- | --- | --- | --- |
| `SONAR_TOKEN` | Aritra (`gates`) | Live SonarQube API (`IssueSourcePort`, `QualityPort`) | Bearer auth; masked in all logs/errors |
| `TARGET_SONAR_KEY` | Aritra (`gates`) | Live SonarQube API | Target project key (`Sourjya-Saha_marked`); overrides CI `SONAR_PROJECT_KEY` |
| `TARGET_SONAR_ORGANIZATION` | Aritra (`gates`) | Optional SonarCloud org | Prevents Vegapunk CI `SONAR_ORGANIZATION` from leaking onto target queries |
| `TARGET_GITHUB_TOKEN` | Aritra (`gates`) | Live GitHub SCM (`ScmPort`) | Fork-scoped PAT (`Sourjya-Saha/marked`) |
| `TARGET_REPO_URL` | Aritra (`gates`) | Live GitHub SCM | Target fork URL (`https://github.com/Sourjya-Saha/marked`) |
| `TARGET_DEFAULT_BRANCH` | Aritra (`gates`) | Optional GitHub SCM | Default `master` |
| `TARGET_TEST_CMD` | Aritra (`gates`) | Container `TestRunnerPort` | Target test command (`npm test`) |
| `SONAR_GATE_POLL_INTERVAL_MS` / `SONAR_GATE_TIMEOUT_MS` | Aritra (`gates`) | Optional PR poller | Defaults `5000` / `180000` (3x Spike S3 ~1m baseline) |
| `NVIDIA_API_KEY`, `OMEGA_MODEL`, `TIRION_PROVIDER_PROFILE`, `TIRION_MODEL` | Srinjoy (`core`) | Live Tirion / Omega LLM calls | Isolated to Edison/Shaka; never forwarded to test containers |
| `TIRION_VORTEX_*`, `SONAR_ORGANIZATION`, `SONAR_PROJECT_KEY` | Srinjoy / CI | Tirion Vortex & Vegapunk CI | CI `SONAR_ORGANIZATION` is isolated from `TARGET_SONAR_KEY` |

---

## 3. Chaos Matrix Summary (`runRealAdapterChaosMatrix`)

| Scenario | Mode | Expected / Verified Behavior |
| --- | --- | --- |
| `C01_sonar_timeout` | Simulated HTTP | Returns `inconclusive`; token redacted |
| `C02_sonar_rate_limit` | Simulated HTTP (`429`) | Parses `Retry-After`; returns `inconclusive` |
| `C03_github_timeout` | Simulated HTTP | Throws sanitized `AdapterHttpError(0)` |
| `C04_github_rate_limit` | Simulated HTTP (`403`) | Flags `rateLimited: true` |
| `C05_interrupted_push` | Real local bare git | Fails safely on drop; retries idempotently (`1` remote branch, `0` duplicates) |
| `C06_C07_pr_interrupted_and_exists` | Simulated HTTP + `reconcileBootState` | Recovers `422` race, flags `checkpoint_behind_scm`, opens `0` duplicate PRs |
| `C08_merge_response_lost` | Simulated HTTP (`409`) | Re-checks merged PR state idempotently |
| `C09_worktree_cleanup_failure` | Real local git + fault hook | Recovers stale non-git dir; surfaces `EBUSY` cleanup as non-fatal warning |
| `C10_docker_timeout` | Mocked `CommandExecutor` | Invokes `docker rm -f` and routes `TestsGreenGate` to `inconclusive` |
| `C11_missing_sonar_analysis` | Simulated HTTP (`404`) | Pipeline routes to `NEEDS_HUMAN` via `decide()` |
| `C12_C13_C14_restart_reconcile_disagreement` | Real local git + `reconcileBootState` | Resets pre-commit worktree, removes orphaned merged worktree, flags `ledger_missing_merge` |

---

## 4. Verification Commands & Known Limitations

- **Gates unit, reconciliation & chaos tests**: `pnpm exec vitest run --coverage packages/gates`
- **Workspace checks**: `pnpm lint`, `pnpm typecheck`, `pnpm build`
- **Safe read-only live API smoke**: `pnpm vegapunk status --limit 3` + read-only `SonarQualityAdapter` / `GitHubScmAdapter` queries against `Sourjya-Saha_marked` PR #3
- **Docker no-network container**: `docker run --rm --network=none --read-only ... vegapunk-target-runner:latest`
- **Limitations**:
  - `packages/core/src/core.test.ts` (Tirion POSIX path/mock-script assertions at lines 299 & 419), `packages/core/src/kill-resume.test.ts:366` (`signal === "SIGKILL"`), and `scripts/vegapunk.test.ts:215` fail on Windows due to Windows path separators / POSIX `SIGKILL` semantics (all pass on Linux CI).
  - Live destructive SCM operations (push/PR/merge/revert against `Sourjya-Saha/marked`) are intentionally excluded from automated chaos tests and verified only via mocked HTTP + local bare git remotes.
