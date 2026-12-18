import type { GateStatus, PullRequestGateStatus } from "@vegapunk/contract";
import type { EnvRecord } from "./config.js";
import { AdapterConfigError } from "./errors.js";

/**
 * Measured Spike S3 baseline from docs/target-handoff.md:
 * `Sourjya-Saha/marked` via SonarQube Cloud Automatic Analysis completes in ~1 minute.
 */
export const S3_MEASURED_PR_GATE_MS = 60_000;

export const DEFAULT_SONAR_POLL_INTERVAL_MS = 5_000;
/**
 * 3x the ~60s S3 baseline (180s = 36 polls at 5s) to absorb Automatic Analysis
 * queue jitter and concurrent PR bursts without blocking the shift indefinitely.
 */
export const DEFAULT_SONAR_GATE_TIMEOUT_MS = 180_000;

export interface SonarPollerConfig {
  pollIntervalMs: number;
  timeoutMs: number;
  maxAttempts: number;
  s3MeasuredBaselineMs: number;
  source: "s3_measured";
}

function parsePositiveInt(
  raw: string | undefined,
  envName: string,
  fallback: number
): number {
  if (!raw || raw.trim().length === 0) {
    return fallback;
  }
  const parsed = Number(raw.trim());
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new AdapterConfigError(
      `Invalid ${envName}='${raw}': expected a positive integer (milliseconds).`
    );
  }
  return parsed;
}

/**
 * Resolves configurable SonarQube PR-gate polling parameters grounded in Sourjya's
 * Spike S3 measurement (~1 min Automatic Analysis on `Sourjya-Saha/marked`).
 */
export function resolveSonarPollerConfig(
  env: EnvRecord = process.env
): SonarPollerConfig {
  const pollIntervalMs = parsePositiveInt(
    env.SONAR_GATE_POLL_INTERVAL_MS,
    "SONAR_GATE_POLL_INTERVAL_MS",
    DEFAULT_SONAR_POLL_INTERVAL_MS
  );
  const timeoutMs = parsePositiveInt(
    env.SONAR_GATE_TIMEOUT_MS,
    "SONAR_GATE_TIMEOUT_MS",
    DEFAULT_SONAR_GATE_TIMEOUT_MS
  );
  const maxAttempts = Math.max(1, Math.ceil(timeoutMs / pollIntervalMs));

  return {
    pollIntervalMs,
    timeoutMs,
    maxAttempts,
    s3MeasuredBaselineMs: S3_MEASURED_PR_GATE_MS,
    source: "s3_measured",
  };
}

/**
 * Maps a PR-gate status observed when polling times out to a GateStatus.
 * Timeout NEVER implies pass: `PENDING` or `NONE` resolves to `inconclusive`
 * so `decide()` routes the PR to `NEEDS_HUMAN`.
 */
export function resolvePollerTimeoutGateStatus(
  lastStatus: PullRequestGateStatus["status"]
): GateStatus {
  if (lastStatus === "OK") {
    return "pass";
  }
  if (lastStatus === "ERROR") {
    return "fail";
  }
  return "inconclusive";
}
