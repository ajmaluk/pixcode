import { describe, expect, it, vi } from "vitest";
import { resolveSessionModelContextWindow } from "../src/pixcode-protocol/workspace-model-runtime.js";
import type {
  PixCodeProtocolAgentServerContext,
  PixCodeProtocolSessionRecord,
} from "../src/pixcode-protocol/server-types.js";

describe("Restoring capacity identity boundaries", () => {
  it("The current selection of Runtime takes priority and cannot be resurrected after clearing the recovery candidates.", () => {
    const old = { providerId: "old", modelId: "GLM-5.3" };
    const current = { providerId: "new", modelId: "GLM-5.3-Flash" };
    const getSessionModelSelection = vi.fn<() => typeof current | undefined>(() => current);
    const getModelOption = vi.fn(() => ({ contextWindow: 1_000_000 }));
    const record = {
      app: { runtime: { getSessionModelSelection }, getModelOption },
      restoredModelSelection: old,
    } as unknown as PixCodeProtocolSessionRecord;
    const context = {} as PixCodeProtocolAgentServerContext;
    expect(resolveSessionModelContextWindow(context, record)).toBe(1_000_000);
    expect(getModelOption).toHaveBeenLastCalledWith(current);
    getSessionModelSelection.mockReturnValue(undefined);
    expect(resolveSessionModelContextWindow(context, record)).toBe(1_000_000);
    expect(getModelOption).toHaveBeenLastCalledWith(old);
    delete record.restoredModelSelection;
    getModelOption.mockClear();
    expect(resolveSessionModelContextWindow(context, record)).toBeUndefined();
    expect(getModelOption).not.toHaveBeenCalled();
  });

  it.each([undefined, 0, -1, NaN, Infinity])("invalid capacity %s stays unknown", (contextWindow) => {
    const record = {
      app: {
        runtime: { getSessionModelSelection: () => ({ providerId: "p", modelId: "m" }) },
        getModelOption: () => ({ contextWindow }),
      },
    } as unknown as PixCodeProtocolSessionRecord;
    expect(
      resolveSessionModelContextWindow({} as PixCodeProtocolAgentServerContext, record),
    ).toBeUndefined();
  });
});
