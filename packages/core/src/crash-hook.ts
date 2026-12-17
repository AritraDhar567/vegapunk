/**
 * Test-only chaos crash hook. When `VEGAPUNK_CRASH_AT` matches `<step>:<before|after>`
 * (and optional `VEGAPUNK_CRASH_ISSUE`), terminates the current process immediately
 * with SIGKILL to simulate an ungraceful power/process failure.
 */
export function maybeInjectCrash(
  stepId: string,
  phase: "before" | "after",
  issueKey?: string
): void {
  const spec = process.env.VEGAPUNK_CRASH_AT;
  if (!spec) {
    return;
  }
  const targetIssue = process.env.VEGAPUNK_CRASH_ISSUE;
  if (targetIssue && issueKey && targetIssue !== issueKey) {
    return;
  }
  const [targetStep, targetPhase = "before"] = spec.split(":");
  if (targetStep === stepId && targetPhase === phase) {
    process.kill(process.pid, "SIGKILL");
  }
}
