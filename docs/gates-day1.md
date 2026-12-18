# Vegapunk Gates — Day 1 Architecture & Setup (`packages/gates`)

This document covers **Aritra's Day 1 deliverables** in `@vegapunk/gates`, strictly scoped to adapter scaffolding, fake-backed unit tests, no-network test-runner container preparation, and S3-informed PR-gate poller timeout sizing.

---

## 1. Port-to-Adapter Mapping (Day 1 Scope)

All external integrations sit behind `@vegapunk/contract` hexagonal ports and use dependency injection (`fetchImpl`, `config`) so unit tests run offline and production shifts inject real HTTP clients.

| Contract Port | Day 1 Adapter | Status in Day 1 |
| --- | --- | --- |
| `IssueSourcePort` | `SonarIssueSourceAdapter` (`packages/gates/src/sonarqube.ts`) | Read methods (`listOpenIssues`, `getIssue`) implemented against `/api/issues/search` |
| `QualityPort` | `SonarQualityAdapter` (`packages/gates/src/sonarqube.ts`) | `pullRequestGate` (`/api/qualitygates/project_status` + PR issue search) & `projectDebtMinutes` (`sqale_index`) implemented |
| `ScmPort` | `GitHubScmAdapter` (`packages/gates/src/github.ts`) | Read/lookup methods (`findPullRequest`, `mainStatus`) implemented against GitHub REST v3; mutating/git-CLI methods (`pushBranch`, `openPullRequest`, `mergePullRequest`, `labelPullRequest`, `revertMerged`) explicitly throw `AdapterNotImplementedError` (reserved for Day 2) |
| `WorktreePort` | — | Deferred to Day 2 |
| `TestRunnerPort` | Container config + Dockerfile (`packages/gates/src/container-config.ts`, `docker/test-runner/Dockerfile`) | Reusable no-network container image & `docker run` argument builder prepared; full Day 2 `TestRunnerPort` runtime integration deferred to Day 2 |

### Design & Security Rules Followed
- Zero hardcoded tokens; credentials come exclusively from injected configuration / environment variables (`packages/gates/src/config.ts`).
- `redactSecret` and `sanitizeSecrets` (`packages/gates/src/errors.ts`) scrub tokens from any error messages or diagnostic summaries before throwing or logging.
- Explicit error types: `AdapterConfigError`, `AdapterHttpError`, `AdapterParseError`, and `AdapterNotImplementedError`.

---

## 2. Required Environment Variables

Never commit real token values. Set these locally in `.env` (gitignored) or CI secrets:

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `SONAR_TOKEN` | Yes (for Sonar adapters) | — | SonarQube Cloud / Server Bearer token |
| `TARGET_SONAR_KEY` (or `SONAR_PROJECT_KEY`) | Yes (for Sonar adapters) | — | Target SonarQube project key (e.g., `Sourjya-Saha_marked`) |
| `SONAR_HOST_URL` | No | `https://sonarcloud.io` | SonarQube base URL |
| `SONAR_ORGANIZATION` | No | — | SonarQube Cloud organization key |
| `TARGET_GITHUB_TOKEN` (or `GITHUB_TOKEN`) | Yes (for GitHub adapter) | — | Fine-grained PAT scoped **only** to the target fork |
| `TARGET_REPO_URL` | Yes (for GitHub adapter) | — | Target fork URL or `owner/repo` slug |
| `TARGET_DEFAULT_BRANCH` | No | `master` | Target fork default branch for `mainStatus()` |
| `GITHUB_API_URL` | No | `https://api.github.com` | GitHub REST API base URL |
| `SONAR_GATE_POLL_INTERVAL_MS` | No | `5000` | PR-gate poll interval (ms) |
| `SONAR_GATE_TIMEOUT_MS` | No | `180000` | PR-gate polling timeout (ms) |

---

## 3. Fake-Backed Unit Testing Approach

Adapter unit tests (`packages/gates/src/*.test.ts`) inject mock `FetchLike` functions returning synthetic `Response` objects—requiring zero network access and zero live credentials:
- **Success paths**: issue pagination/mapping, effort-duration parsing, PR gate statuses (`OK`, `ERROR`, `WARN`, `NONE`, `404` -> `PENDING`), `sqale_index` debt minutes, PR lookup (`open`, `closed`, `merged`), `mainStatus()` check-runs + commit statuses.
- **Failure paths**: HTTP `401`/`404`/`500` responses and network exceptions, verifying token redaction.
- **Empty & malformed payloads**: empty arrays, empty bodies (`200` with `""`), invalid JSON, missing required fields, and unexpected enum values.

---

## 4. No-Network Test-Runner Container Preparation

Sourjya's handoff (`docs/target-handoff.md` and `docs/spikes.md`) targets `https://github.com/Sourjya-Saha/marked` (`master`, Node.js + `npm ci` + `npm test`).

### Artifacts
- `docker/test-runner/Dockerfile`: `node:22-bookworm-slim`, installs target dependencies (`npm ci` from `package.json` + `package-lock.json`) into `/opt/target-deps` at image build time, runs as non-root user `node`, copies the mounted read-only `/workspace` into `/tmp/work` at runtime, symlinks `/opt/target-deps/node_modules`, and executes `VEGAPUNK_TEST_CMD` (default `npm test`).
- `scripts/test-container.ps1` / `scripts/test-container.sh`: Build and run helpers with runtime isolation flags:
  - `--network=none` (zero outbound network access)
  - `--read-only` root filesystem with `--tmpfs=/tmp:rw,exec,nosuid,nodev,size=512m`
  - `--cap-drop=ALL` and `--security-opt=no-new-privileges:true`
  - `--memory=2g`, `--pids-limit=256`, `--cpus=2`
  - `-v <worktree>:/workspace:ro` (host worktree mounted read-only)
  - Zero host secret env variables passed (`assertNoSecretsInContainerEnv`).
- **Host-side result collection**: Exit code and stdout/stderr are captured by the host process outside the container, completely decoupled from container network permissions.

### Verification Status
- Verified locally with Docker Desktop (`29.7.2`) against a clean clone of `Sourjya-Saha/marked` (`master`):
  - `docker build` succeeded with `npm ci` pre-installing dependencies into `/opt/target-deps`.
  - Outbound `fetch('https://example.com')` failed as expected under `--network=none`.
  - Writes to `/workspace` failed with `Read-only file system` (`:ro` mount).
  - Container environment contained zero host secrets.
  - Full `npm test` (`build:docs`, `test:specs`, `test:unit` 425/425, `test:umd`, `test:cjs`, `test:types` via `attw -P`, `test:lint`) passed inside `--network=none` (`HOME=/tmp` and `npm_config_cache=/tmp/.npm` allow `npm pack` under `--read-only`).

---

## 5. Sourjya Handoff & Spike S3 Poller Timeout Sizing

From `docs/target-handoff.md`:
- **Fork URL**: `https://github.com/Sourjya-Saha/marked` (`master`)
- **SonarQube Project Key**: `Sourjya-Saha_marked`
- **Test Command**: `npm test`
- **Open Issues**: `119` (`Security: 9`, `Reliability: 94`, `Maintainability: 16`, `Hotspots: 0`)
- **Spike S3 Measured Timing**: `~1 minute via Automatic Analysis (no CI scan workflow needed)`

> [!WARNING]
> **Automatic Analysis vs CI-Based Analysis Discrepancy**: Spike S3 measured `~1 minute` using SonarQube Cloud **Automatic Analysis** on `Sourjya-Saha/marked`. However, the team brief (Section 5.2) requires **CI-based analysis** when coverage import is needed, because Automatic Analysis does not import `lcov` coverage reports. A CI-based Sonar scan workflow on the target fork may take longer than 1 minute; the current `180_000 ms` timeout is retained unchanged until a real CI-based S3 timing measurement is collected.

### Timeout Sizing Decision (`packages/gates/src/poller-config.ts`)
- **Baseline**: `S3_MEASURED_PR_GATE_MS = 60_000` (1 minute, Automatic Analysis).
- **Selected Default**: `DEFAULT_SONAR_POLL_INTERVAL_MS = 5_000` (5s) and `DEFAULT_SONAR_GATE_TIMEOUT_MS = 180_000` (3 minutes, `maxAttempts = 36`), matching the workflow defaults in `packages/core/src/issue-workflow.ts`.
- **Rationale**: Provides 3x headroom over the ~60s Automatic Analysis baseline to accommodate queue jitter and concurrent PRs (`policy.concurrency = 2`), while remaining overridable via `SONAR_GATE_POLL_INTERVAL_MS` and `SONAR_GATE_TIMEOUT_MS` if switching the target fork to CI-based analysis increases latency.
- **Failure / Timeout Safety**: `resolvePollerTimeoutGateStatus` ensures that polling timeout on `PENDING` or `NONE` always maps to `"inconclusive"` (never `"pass"`/`"OK"`), so `decide()` routes timed-out PRs to `NEEDS_HUMAN`.
