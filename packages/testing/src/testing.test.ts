import { describe, expect, it } from "vitest";
import { assertNoFakes, FakePortInRealShiftError, isFakePort } from "@vegapunk/contract";
import { createFakePorts, createShowcaseFakePorts, SYNTHETIC_SHIFT_ISSUES } from "./index.js";

describe("testing: fake ports", () => {
  it("tags all fake ports so assertNoFakes refuses them", () => {
    const bundle = createFakePorts();
    expect(isFakePort(bundle.scm)).toBe(true);
    expect(isFakePort(bundle.fixer)).toBe(true);
    expect(() => assertNoFakes(bundle)).toThrow(FakePortInRealShiftError);
  });

  it("provides idempotent PR lookup/open/merge/revert on FakeScm", async () => {
    const bundle = createFakePorts([...SYNTHETIC_SHIFT_ISSUES]);
    const pr1 = await bundle.scm.openPullRequest("vegapunk/VP-101", "Fix", "Body");
    const pr2 = await bundle.scm.openPullRequest("vegapunk/VP-101", "Fix", "Body");
    expect(pr1.number).toBe(pr2.number);
    expect(await bundle.scm.findPullRequest("vegapunk/VP-101")).toEqual(pr1);

    await bundle.scm.mergePullRequest(pr1.number);
    await bundle.scm.mergePullRequest(pr1.number);
    expect((await bundle.scm.findPullRequest("vegapunk/VP-101"))?.state).toBe("merged");

    await bundle.scm.labelPullRequest(pr1.number, "needs-human");
    expect(bundle.scm.snapshot().labels[pr1.number]).toEqual(["needs-human"]);

    const rev = await bundle.scm.revertMerged(pr1.number);
    expect(rev.headBranch).toBe("vegapunk/revert-VP-101");
  });

  it("builds showcase fake ports with rejected test override", async () => {
    const bundle = createShowcaseFakePorts();
    const afterBad = await bundle.testRunner.run("/tmp/wt/VP-105", "after");
    expect(afterBad.passed).toBe(false);
    expect(afterBad.failed).toBe(1);
  });
});
