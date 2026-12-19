import { describe, expect, it } from "vitest";
import { runRealAdapterChaosMatrix } from "./chaos-harness.js";

describe("real-adapter chaos harness", () => {
  it("passes every failure, timeout, rate-limit, idempotency, and recovery scenario with zero duplicates", async () => {
    const report = await runRealAdapterChaosMatrix();
    expect(report.total).toBeGreaterThanOrEqual(10);
    expect(report.failed).toBe(0);
    for (const r of report.results) {
      expect(r.passed, `${r.id}: ${r.title} (${r.observedOutcome})`).toBe(true);
      expect(r.duplicatePrs).toBe(0);
      expect(r.duplicateBranches).toBe(0);
      expect(r.cleanedUp).toBe(true);
    }
  });
});
