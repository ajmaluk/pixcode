import { describe, expect, it, vi } from "vitest";
import type { AgentRuntimeInternal } from "../src/runtime/internal.js";
import { applyRuntimeExecutionState } from "../src/runtime/execution-state.js";
import { grantPermissionMode } from "../src/runtime/permission-full-access.js";

function fixture() {
  const inputs = [
    {
      pendingInputId: "a",
      intent: { mode: "build", planEnabled: true, modelSelection: { modelId: "one" } },
    },
    { pendingInputId: "b", intent: { mode: "edit", planEnabled: false } },
  ];
  let receipt: unknown;
  const runtime = {
    sessionId: "session",
    sessionPersisted: true,
    config: { mode: "edit", planEnabled: true },
    rootTraceContext: {},
    pendingInputReservations: new Map(),
    activeTurn: {
      pendingInputs: inputs.map((item) => ({ id: item.pendingInputId, intent: item.intent })),
    },
    rebuildProjection: vi.fn(async () => ({ pendingSteerInputs: inputs })),
    sessionStore: {
      sessionEntries: vi.fn(async () =>
        receipt ? [{ id: "session:permission-full-access:permission-1", data: receipt }] : [],
      ),
      commitPermissionFullAccess: vi.fn(async (input) => {
        receipt = input.receipt.data;
      }),
    },
    createEvent: vi.fn((type, payload) => ({
      id: "grant-event",
      type,
      payload,
      sessionId: "session",
      traceId: "trace",
      timestamp: new Date(),
      sequenceNumber: 0,
    })),
    appendEvent: vi.fn(async () => {}),
    eventStore: { getEvents: vi.fn(async () => []) },
    notifyEventSinks: vi.fn(async () => {}),
  };
  return {
    runtime,
    grant: (mode: "guarded" | "yolo" = "yolo") =>
      grantPermissionMode.call(runtime as unknown as AgentRuntimeInternal, "permission-1", mode),
  };
}

describe("Approval box full access", () => {
  it("The draft only authorizes memory. If the release fails, retry and reuse the original event without overwriting subsequent modes.", async () => {
    const { runtime, grant } = fixture();
    runtime.sessionPersisted = false;
    runtime.rebuildProjection.mockResolvedValue({ pendingSteerInputs: [] });
    runtime.activeTurn.pendingInputs = [];
    const published: unknown[] = [];
    runtime.createEvent.mockImplementation((type, payload) => ({
      id: `event-${runtime.createEvent.mock.calls.length}`,
      type,
      payload,
      sessionId: "session",
      traceId: "trace",
      timestamp: new Date(),
      sequenceNumber: 0,
    }));
    runtime.appendEvent.mockRejectedValueOnce(new Error("event failed"));
    await expect(grant()).rejects.toThrow("event failed");
    expect(runtime.config.mode).toBe("yolo");
    runtime.appendEvent.mockImplementation(async (event) => {
      published.push(event);
    });
    runtime.eventStore.getEvents.mockImplementation(async () => published);
    await applyRuntimeExecutionState(
      runtime as unknown as AgentRuntimeInternal,
      { mode: "build", planEnabled: false },
      { source: "command" },
    );
    await grant();
    expect(runtime.sessionStore.commitPermissionFullAccess).not.toHaveBeenCalled();
    expect(runtime.createEvent).toHaveBeenCalledTimes(2);
    expect(runtime.appendEvent.mock.calls[0]?.[0]).toBe(runtime.appendEvent.mock.calls[1]?.[0]);
    expect(published).toHaveLength(2);
    expect(runtime.config).toEqual({ mode: "build", planEnabled: false });
  });
  it.each(["guarded", "yolo"] as const)(
    "keeps Runtime and each Plan entry, updating only this target to %s",
    async (mode) => {
      const { runtime, grant } = fixture();
      await grant(mode);
      expect(runtime.config).toEqual({ mode, planEnabled: true });
      expect(runtime.activeTurn.pendingInputs.map((item) => item.intent)).toEqual([
        { mode, planEnabled: true, modelSelection: { modelId: "one" } },
        { mode, planEnabled: false },
      ]);
      expect(runtime.sessionStore.commitPermissionFullAccess).toHaveBeenCalledOnce();
      expect(runtime.appendEvent).toHaveBeenCalledOnce();
    },
  );
  it("Retrying the same request cannot upgrade a saved discretionary authorization to full access", async () => {
    const { runtime, grant } = fixture();
    runtime.appendEvent.mockRejectedValueOnce(new Error("event failed"));
    await expect(grant("guarded")).rejects.toThrow("event failed");
    await expect(grant("yolo")).rejects.toMatchObject({
      reasonCode: "fault.permissionGrant.committed.guarded",
    });
    await grant("guarded");
    expect(runtime.sessionStore.commitPermissionFullAccess).toHaveBeenCalledOnce();
    expect(runtime.config.mode).toBe("guarded");
  });
  it("Authorization retries still strictly deny corrupted receipts and do not re-fetch the queue or submit permissions", async () => {
    const { runtime, grant } = fixture();
    runtime.sessionStore.sessionEntries.mockResolvedValueOnce([
      {
        id: "session:permission-full-access:permission-1",
        data: { interactionId: "permission-1", event: null },
      },
    ]);
    await expect(grant()).rejects.toThrow();
    expect(runtime.sessionStore.commitPermissionFullAccess).not.toHaveBeenCalled();
    expect(runtime.rebuildProjection).not.toHaveBeenCalled();
    expect(runtime.appendEvent).not.toHaveBeenCalled();
    expect(runtime.config.mode).toBe("edit");
  });
  it("If the transaction fails, the memory will not be modified and the success will not be published.", async () => {
    const { runtime, grant } = fixture();
    runtime.sessionStore.commitPermissionFullAccess.mockRejectedValueOnce(new Error("disk full"));
    await expect(grant()).rejects.toThrow("disk full");
    expect(runtime.config.mode).toBe("edit");
    expect(runtime.activeTurn.pendingInputs[0]?.intent.mode).toBe("build");
    expect(runtime.appendEvent).not.toHaveBeenCalled();
  });
  it("If the event fails after submission, it can be retried. The fixed target will not overwrite the messages added to the queue later.", async () => {
    const { runtime, grant } = fixture();
    runtime.appendEvent.mockRejectedValueOnce(new Error("event failed"));
    await expect(grant()).rejects.toThrow("event failed");
    runtime.activeTurn.pendingInputs.push({
      id: "later",
      intent: { mode: "edit", planEnabled: false },
    });
    await grant();
    expect(runtime.sessionStore.commitPermissionFullAccess).toHaveBeenCalledOnce();
    expect(runtime.activeTurn.pendingInputs.at(-1)?.intent.mode).toBe("edit");
  });
  it("Guide refuses to escalate privileges when it is consuming or the queue has been reserved. You can try again later.", async () => {
    const { runtime, grant } = fixture();
    Object.assign(runtime, { pendingInputDrains: 1 });
    await expect(grant()).rejects.toThrow("busy");
    Object.assign(runtime, { pendingInputDrains: 0 });
    runtime.pendingInputReservations.set("a", "reservation");
    await expect(grant()).rejects.toThrow("busy");
    runtime.pendingInputReservations.clear();
    await grant();
    expect(runtime.sessionStore.commitPermissionFullAccess).toHaveBeenCalledOnce();
  });
  it("If permissions are changed after publishing fails, old events will be supplemented first; retrying after late approval will not cover newer selections.", async () => {
    const { runtime, grant } = fixture();
    const published: unknown[] = [];
    runtime.appendEvent.mockRejectedValueOnce(new Error("event failed"));
    await expect(grant()).rejects.toThrow("event failed");
    runtime.appendEvent.mockImplementation(async (event) => {
      published.push(event);
    });
    runtime.eventStore.getEvents.mockImplementation(async () => published);
    await applyRuntimeExecutionState(
      runtime as unknown as AgentRuntimeInternal,
      { mode: "build", planEnabled: false },
      { source: "command" },
    );
    expect(published.map((event: any) => event.payload.mode)).toEqual(["yolo", "build"]);
    await grant();
    expect(runtime.config).toEqual({ mode: "build", planEnabled: false });
    expect(published).toHaveLength(2);
  });
});
