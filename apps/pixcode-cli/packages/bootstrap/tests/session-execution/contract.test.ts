import { describe, expect, it } from "vitest";
import {
  acquireSessionResidencyFinalization,
  runWithSessionResidencyFinalization,
  createModelExecutionContext,
  waitForSessionResidencyFinalization,
} from "../../src/session-execution/index.js";

describe("Protocol-agnostic session execution material and closing leases", () => {
  it("Restart waits for the finally closing of all old executions. Repeated releases cannot open the barrier in advance.", async () => {
    const record = { residencyFinalizationCount: 0 };
    const first = acquireSessionResidencyFinalization(record);
    const second = acquireSessionResidencyFinalization(record);
    let settled = false;
    const waiting = waitForSessionResidencyFinalization(record).then(() => {
      settled = true;
    });
    first();
    first();
    await Promise.resolve();
    expect(settled).toBe(false);
    second();
    await waiting;
    expect(settled).toBe(true);
    await waitForSessionResidencyFinalization(record);
  });
  it("When nested and released repeatedly, only the original record maintains the count.", () => {
    const record = { residencyFinalizationCount: 0 };
    const releaseFirst = acquireSessionResidencyFinalization(record);
    const releaseSecond = acquireSessionResidencyFinalization(record);
    expect(record.residencyFinalizationCount).toBe(2);
    releaseFirst();
    releaseFirst();
    expect(record.residencyFinalizationCount).toBe(1);
    releaseSecond();
    expect(record.residencyFinalizationCount).toBe(0);
  });
  it.each(["success", "rejected", "thrown"])("releases the lease of the same owner after %s execution", async (kind) => {
    const record = { residencyFinalizationCount: 0 };
    const failure = new Error("execution failed");
    const result = runWithSessionResidencyFinalization(record, () => {
      expect(record.residencyFinalizationCount).toBe(1);
      if (kind === "thrown") throw failure;
      return kind === "rejected" ? Promise.reject(failure) : Promise.resolve("done");
    });
    if (kind === "success") await expect(result).resolves.toBe("done");
    else await expect(result).rejects.toBe(failure);
    expect(record.residencyFinalizationCount).toBe(0);
  });
  it("Each execution uses a separate snapshot of the immutable authentication material", async () => {
    const headers = { Authorization: "test-credential" };
    const context = createModelExecutionContext({ requestAuth: { headers } });
    headers.Authorization = "changed";
    const auth = await context.requestDependencies!.requestAuth!.source.resolve({} as never);
    expect(auth.headers).toEqual({ Authorization: "test-credential" });
    expect(Object.isFrozen(auth)).toBe(true);
    expect(Object.isFrozen(auth.headers)).toBe(true);
    expect(context.selectionScope).toBe("execution");
  });
});
