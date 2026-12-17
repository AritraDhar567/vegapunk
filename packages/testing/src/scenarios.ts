import type { SonarIssue } from "@vegapunk/contract";
import { createFakePorts, type FakePortBundle } from "./fakes.js";

/** Default 8 synthetic SonarQube issues exercising green, rejected, needs-human, and rollback paths. */
export const SYNTHETIC_SHIFT_ISSUES: readonly SonarIssue[] = [
  {
    key: "VP-101",
    rule: "typescript:S1481",
    type: "CODE_SMELL",
    severity: "MINOR",
    file: "src/parser/tokens.ts",
    line: 42,
    message: "Remove unused local variable 'fallback'",
    effortMinutes: 10,
  },
  {
    key: "VP-102",
    rule: "typescript:S3776",
    type: "CODE_SMELL",
    severity: "MAJOR",
    file: "src/queue/scheduler.ts",
    line: 88,
    message: "Refactor this function to reduce its Cognitive Complexity from 22 to 15",
    effortMinutes: 25,
  },
  {
    key: "VP-103",
    rule: "typescript:S2259",
    type: "BUG",
    severity: "CRITICAL",
    file: "src/cache/store.ts",
    line: 19,
    message: "Handle possible undefined dereference of 'entry'",
    effortMinutes: 15,
  },
  {
    key: "VP-104",
    rule: "typescript:S2068",
    type: "VULNERABILITY",
    severity: "BLOCKER",
    file: "src/auth/jwt.ts",
    line: 12,
    message: "Hard-coded fallback credential detected; requires human review",
    effortMinutes: 30,
  },
  {
    key: "VP-105",
    rule: "typescript:S1854",
    type: "BUG",
    severity: "MAJOR",
    file: "src/worker/retry.ts",
    line: 64,
    message: "Remove useless assignment to 'attempts'",
    effortMinutes: 10,
  },
  {
    key: "VP-106",
    rule: "typescript:S4325",
    type: "CODE_SMELL",
    severity: "MAJOR",
    file: "src/http/client.ts",
    line: 103,
    message: "Unnecessary type assertion on parsed payload",
    effortMinutes: 10,
  },
  {
    key: "VP-107",
    rule: "typescript:S6582",
    type: "CODE_SMELL",
    severity: "MINOR",
    file: "src/utils/format.ts",
    line: 27,
    message: "Prefer optional chaining over manual null check",
    effortMinutes: 5,
  },
  {
    key: "VP-108",
    rule: "typescript:S3699",
    type: "BUG",
    severity: "CRITICAL",
    file: "src/sync/lock.ts",
    line: 55,
    message: "Return value of void function is used",
    effortMinutes: 20,
  },
];

/**
 * Configures a FakePortBundle for the `vegapunk shift --fake` showcase:
 * - VP-101..103, 107, 108 merge cleanly
 * - VP-104 is VULNERABILITY -> NEEDS_HUMAN even with passing gates
 * - VP-105 fails tests_green after edit -> REJECTED
 * - VP-106 passes PR gate, merges, and triggers post-merge main degradation -> Atlas rollback
 */
export function createShowcaseFakePorts(): FakePortBundle {
  const ports = createFakePorts([...SYNTHETIC_SHIFT_ISSUES]);

  ports.testRunner.setAfterResult("VP-105", {
    passed: false,
    total: 42,
    failed: 1,
    durationMs: 350,
    coveragePct: 83.2,
  });

  ports.quality.setIssueGate("VP-106", {
    status: "OK",
    resolvedIssueKeys: ["VP-106"],
    newIssueKeys: [],
  });

  return ports;
}
