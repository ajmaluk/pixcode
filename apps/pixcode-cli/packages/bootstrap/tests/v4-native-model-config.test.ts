// L2: v4 native switchModelConfig - verified to be moved from the old server-operations.switchModelConfig
// Decision semantics are fidelity in the native layer: previous snapshot from getSessionModelSelection before setModel,
// The cross-model parsing target is compatible with thought by setModel, and the explicit thought method of the same model is setThoughtLevel.
// There is no rejection for session. 08-phasing M4 completes the defined L2 layer.
// R-19 (10 §4.2.3) Added: Same value switching → V4CommandNoopError(config.unchanged);
// applyRequestedSessionConfig (createSession.config consumer utility).
import { describe, expect, it, vi } from "vitest";
import { parseCommandEnvelope, type CommandEnvelope } from "@pixcode/shared/pixcode-protocol-v4";
import {
  V4CommandExecutor,
  V4SessionNotFoundError,
} from "../src/pixcode-protocol-v4/commands/executor.js";
import { applyRequestedSessionConfig } from "../src/pixcode-protocol-v4/commands/handlers/model-config.js";
import { V4CommandNoopError } from "../src/pixcode-protocol-v4/index.js";
import type {
  V4CommandCoreHost,
  V4SessionRecordView,
} from "../src/pixcode-protocol-v4/commands/types.js";

/** Structured selection before switching. */
const PREVIOUS_SELECTION = { providerId: "prov-a", modelId: "old-model" };
const TRACE = { traceId: "trace-1", sessionId: "s1" };
const SUPPORTED_THOUGHT_LEVELS = ["low", "medium", "high", "max"];

function makeApp() {
  // calls records the order of cross-method calls (the order itself is transfer semantics: first snapshot the previous, then cut the model, and finally reissue the event).
  const calls: string[] = [];
  return {
    calls,
    sessionId: "s1",
    runtime: {
      getPlanEnabled: vi.fn(() => false),
      setExecutionState: vi.fn(async () => {}),
      getSessionModelSelection: vi.fn(() => {
        calls.push("getSessionModelSelection");
        return PREVIOUS_SELECTION;
      }),
      emitModelSelected: vi.fn(async () => {
        calls.push("emitModelSelected");
      }),
      emitModeChanged: vi.fn(async () => {
        calls.push("emitModeChanged");
      }),
    },
    setModel: vi.fn(async () => {
      calls.push("setModel");
      return { thoughtLevel: undefined };
    }),
    setThoughtLevel: vi.fn(async (level: string) => {
      calls.push("setThoughtLevel");
      return { thoughtLevel: level };
    }),
    getThoughtLevel: vi.fn((): string | undefined => undefined),
    getModelOption: vi.fn(() => ({ reasoning: { defaultLevel: "high" } })),
    listThoughtLevels: vi.fn(() => ["low", "medium", "high", "max"]),
    getMode: vi.fn(() => {
      calls.push("getMode");
      return "build";
    }),
    setMode: vi.fn(async () => {
      calls.push("setMode");
      return {};
    }),
    setFollowupMode: vi.fn(async () => {
      calls.push("setFollowupMode");
    }),
  };
}

function makeRecord(app: ReturnType<typeof makeApp>): V4SessionRecordView {
  return {
    app: app as unknown as V4SessionRecordView["app"],
    workspace: { workspacePath: "/w" },
    persistence: "immediate",
    traceContext: TRACE,
  } as V4SessionRecordView;
}

function makeHost(record: V4SessionRecordView): V4CommandCoreHost {
  return {
    getRecord: (id) => (id === "s1" ? record : undefined),
  };
}

function envelope(sessionId: string, payload: unknown): CommandEnvelope {
  return {
    type: "switchModelConfig",
    payload,
    sessionId,
    commandId: "cmd-1",
    baseRevision: 0,
  } as unknown as CommandEnvelope;
}

describe("v4 native switchModelConfig", () => {
  it("Submit complete selections across models at once, no need to write new gears after changing models", async () => {
    const app = makeApp();
    const selection = {
      providerId: "prov-b",
      modelId: "new-model",
      options: { reasoningLevel: "high" },
    };
    await new V4CommandExecutor(makeHost(makeRecord(app))).execute(
      envelope("s1", { provider: selection.providerId, model: selection.modelId, thought: "high" }),
    );
    expect(app.setModel).toHaveBeenCalledWith(selection);
    expect(app.setThoughtLevel).not.toHaveBeenCalled();
    expect(app.runtime.emitModelSelected).toHaveBeenCalledWith(
      expect.objectContaining({
        modelSelection: selection,
        previousModelSelection: PREVIOUS_SELECTION,
      }),
    );
  });

  it("If the target gear verification fails, the success event will not be released and the second partial configuration will not be executed.", async () => {
    const app = makeApp();
    app.setModel.mockRejectedValueOnce(new Error("Unsupported reasoning effort"));
    await expect(
      new V4CommandExecutor(makeHost(makeRecord(app))).execute(
        envelope("s1", { provider: "prov-b", model: "new-model", thought: "invalid" }),
      ),
    ).rejects.toThrow("Unsupported reasoning effort");
    expect(app.setModel).toHaveBeenCalledWith({
      providerId: "prov-b",
      modelId: "new-model",
      options: { reasoningLevel: "invalid" },
    });
    expect(app.setThoughtLevel).not.toHaveBeenCalled();
    expect(app.runtime.emitModelSelected).not.toHaveBeenCalled();
  });

  it("Explicitly switch to the same model thought: only adjust setThoughtLevel, and then release the actual gear", async () => {
    const app = makeApp();
    const record = makeRecord(app);
    await new V4CommandExecutor(makeHost(record)).execute(
      envelope("s1", { provider: "prov-a", model: "old-model", thought: "max" }),
    );
    expect(app.setModel).not.toHaveBeenCalled();
    expect(app.setThoughtLevel).toHaveBeenCalledWith("max");
    expect(app.calls).toEqual(["getSessionModelSelection", "setThoughtLevel", "emitModelSelected"]);
    expect(app.runtime.emitModelSelected).toHaveBeenCalledWith({
      modelSelection: {
        providerId: "prov-a",
        modelId: "old-model",
        options: { reasoningLevel: "max" },
      },
      effectiveReasoningLevel: "max",
      previousModelSelection: PREVIOUS_SELECTION,
      supportedThoughtLevels: SUPPORTED_THOUGHT_LEVELS,
      traceContext: TRACE,
    });
  });

  it("The same model explicitly selects effective and the default gear is still saved as sparse Selection pin", async () => {
    const app = makeApp();
    app.getThoughtLevel.mockReturnValue("high");
    const record = makeRecord(app);

    await new V4CommandExecutor(makeHost(record)).execute(
      envelope("s1", { provider: "prov-a", model: "old-model", thought: "high" }),
    );

    expect(app.setThoughtLevel).toHaveBeenCalledWith("high");
    expect(app.runtime.emitModelSelected).toHaveBeenCalledWith(
      expect.objectContaining({
        modelSelection: {
          providerId: "prov-a",
          modelId: "old-model",
          options: { reasoningLevel: "high" },
        },
        effectiveReasoningLevel: "high",
      }),
    );
  });

  it("Explicitly switching to unsupported thought with the same model: fails and does not touch the model identity", async () => {
    const app = makeApp();
    app.setThoughtLevel.mockRejectedValueOnce(new Error("Unsupported reasoning effort: enabled"));
    const record = makeRecord(app);
    await expect(
      new V4CommandExecutor(makeHost(record)).execute(
        envelope("s1", { provider: "prov-a", model: "old-model", thought: "enabled" }),
      ),
    ).rejects.toThrow("Unsupported reasoning effort: enabled");
    expect(app.setModel).not.toHaveBeenCalled();
    expect(app.runtime.emitModelSelected).not.toHaveBeenCalled();
  });

  it("thought Default (empty string): Submit the default level of the target Registry once, and do not adjust setThoughtLevel separately.", async () => {
    const app = makeApp();
    const record = makeRecord(app);
    await new V4CommandExecutor(makeHost(record)).execute(
      envelope("s1", { provider: "prov-a", model: "new-model", thought: "" }),
    );
    expect(app.setThoughtLevel).not.toHaveBeenCalled();
    expect(app.calls).toEqual(["getSessionModelSelection", "setModel", "emitModelSelected"]);
    expect(app.runtime.emitModelSelected).toHaveBeenCalledWith({
      modelSelection: {
        providerId: "prov-a",
        modelId: "new-model",
        options: { reasoningLevel: "high" },
      },
      effectiveReasoningLevel: "high",
      previousModelSelection: PREVIOUS_SELECTION,
      supportedThoughtLevels: SUPPORTED_THOUGHT_LEVELS,
      traceContext: TRACE,
    });
  });

  it("session does not exist: reject and do not touch any core methods", async () => {
    const app = makeApp();
    const record = makeRecord(app);
    await expect(
      new V4CommandExecutor(makeHost(record)).execute(
        envelope("missing", { provider: "p", model: "m", thought: "" }),
      ),
    ).rejects.toThrow(V4SessionNotFoundError);
    expect(app.setModel).not.toHaveBeenCalled();
    expect(app.runtime.emitModelSelected).not.toHaveBeenCalled();
  });

  // R-19: Switching with the same value must not be silently swallowed by accepted - the UI needs to distinguish between "effective" and "this value is original".
  it("Switching with the same value: throw V4CommandNoopError(config.unchanged), the event will not be reissued if the model is not switched.", async () => {
    const app = makeApp();
    const record = makeRecord(app);
    await expect(
      new V4CommandExecutor(makeHost(record)).execute(
        envelope("s1", { provider: "prov-a", model: "old-model", thought: "" }),
      ),
    ).rejects.toThrow(V4CommandNoopError);
    expect(app.setModel).not.toHaveBeenCalled();
    expect(app.setThoughtLevel).not.toHaveBeenCalled();
    expect(app.runtime.emitModelSelected).not.toHaveBeenCalled();
  });

  it("Same model as explicitly selecting the effective value: still fixed to option pin", async () => {
    const app = makeApp();
    app.getThoughtLevel.mockReturnValue("max");
    const record = makeRecord(app);
    await new V4CommandExecutor(makeHost(record)).execute(
      envelope("s1", { provider: "prov-a", model: "old-model", thought: "max" }),
    );
    expect(app.setModel).not.toHaveBeenCalled();
    expect(app.setThoughtLevel).toHaveBeenCalledWith("max");
  });
});

// M5 additive: switchCollaborationMode (UI mode selector → app.setMode + SessionModeChanged reissue).
describe("v4 native switchCollaborationMode", () => {
  it("guarded is switched by the same mode command, and an unknown value will report an error without downgrading.", async () => {
    const app = makeApp();
    const executor = new V4CommandExecutor(makeHost(makeRecord(app)));
    const requested = {
      ...modeEnvelope("s1", { mode: "guarded" }),
      clientId: "test",
      issuedAt: Date.now(),
    };
    const parsed = parseCommandEnvelope(requested);
    if (!parsed.ok) throw parsed.error;
    await executor.execute(parsed.envelope);
    expect(app.setMode).toHaveBeenCalledWith("guarded");
    // The executor only consumes envelopes whose protocol boundaries have been verified, and unknown modes should be rejected at the same boundaries.
    expect(parseCommandEnvelope({ ...requested, payload: { mode: "unsupported" } }).ok).toBe(false);
    expect(app.setMode).toHaveBeenCalledTimes(1);
  });
  function modeEnvelope(sessionId: string, payload: unknown): CommandEnvelope {
    return {
      type: "switchCollaborationMode",
      payload,
      sessionId,
      commandId: "cmd-mode-1",
      baseRevision: 0,
    } as unknown as CommandEnvelope;
  }

  it("Positive path: setMode updates status and events internally uniformly, and the command layer does not reissue them repeatedly.", async () => {
    const app = makeApp();
    const record = makeRecord(app);
    await new V4CommandExecutor(makeHost(record)).execute(modeEnvelope("s1", { mode: "plan" }));
    expect(app.calls).toEqual(["getMode", "setMode"]);
    expect(app.setMode).toHaveBeenCalledWith("plan");
    expect(app.runtime.emitModeChanged).not.toHaveBeenCalled();
  });

  // R-19: Same value switching from silent return (received as accepted) to explicit noop - old behavior and missing projection seeds
  // This superimposed bug is visible to users who have clicked "full access but no response" (runtime is yolo, projected seed or build).
  it("Switching with the same value: throw V4CommandNoopError(config.unchanged) - do not adjust setMode, do not reissue events (no bump revision)", async () => {
    const app = makeApp();
    const record = makeRecord(app);
    await expect(
      new V4CommandExecutor(makeHost(record)).execute(modeEnvelope("s1", { mode: "build" })),
    ).rejects.toThrow(V4CommandNoopError);
    expect(app.setMode).not.toHaveBeenCalled();
    expect(app.runtime.emitModeChanged).not.toHaveBeenCalled();
  });

  it("session does not exist: reject and do not touch any core methods", async () => {
    const app = makeApp();
    const record = makeRecord(app);
    await expect(
      new V4CommandExecutor(makeHost(record)).execute(modeEnvelope("missing", { mode: "plan" })),
    ).rejects.toThrow(V4SessionNotFoundError);
    expect(app.setMode).not.toHaveBeenCalled();
  });

  it("supports offloading: switchCollaborationMode is native", () => {
    const executor = new V4CommandExecutor(makeHost(makeRecord(makeApp())));
    expect(executor.supports("switchCollaborationMode")).toBe(true);
  });
});

// R-19: createSession.config consumes sharedware - request config to override runtime default,
// It only takes effect on the difference part and reissues events with the same source as the switch command (the log is self-sufficient).
describe("Verify the current Environment Provider before cutting the model", () => {
  function makeResolvingHost(
    record: V4SessionRecordView,
    outcome: { available: boolean; reason?: string },
    captured: string[],
  ): V4CommandCoreHost {
    return {
      getRecord: (id) => (id === "s1" ? record : undefined),
      ensureProviderAvailable: async (_sessionId, providerId) => {
        captured.push(providerId);
        return outcome;
      },
    };
  }

  it("The provider has been parsed and released before registry:setModel, and cross-provider switching takes effect.", async () => {
    const app = makeApp();
    const record = makeRecord(app);
    const captured: string[] = [];
    await new V4CommandExecutor(makeResolvingHost(record, { available: true }, captured)).execute(
      envelope("s1", { provider: "prov-b", model: "new-model", thought: "" }),
    );
    expect(captured).toEqual(["prov-b"]);
    expect(app.setModel).toHaveBeenCalledWith({
      providerId: "prov-b",
      modelId: "new-model",
      options: { reasoningLevel: "high" },
    });
    expect(app.runtime.emitModelSelected).toHaveBeenCalled();
  });

  it("provider is not in registry (applied:false): failed reasonCode=provider.notInRegistry, no model cut/no reissue", async () => {
    const app = makeApp();
    const record = makeRecord(app);
    const captured: string[] = [];
    await expect(
      new V4CommandExecutor(
        makeResolvingHost(
          record,
          { available: false, reason: "provider_not_in_registry" },
          captured,
        ),
      ).execute(envelope("s1", { provider: "prov-x", model: "m", thought: "" })),
    ).rejects.toMatchObject({ reasonCode: "provider.notInRegistry" });
    expect(app.setModel).not.toHaveBeenCalled();
    expect(app.runtime.emitModelSelected).not.toHaveBeenCalled();
  });
});

describe("applyRequestedSessionConfig (createSession.config consumption)", () => {
  it("Model differences: setModel → setThoughtLevel → emitModelSelected (previous fidelity)", async () => {
    const app = makeApp();
    app.setModel.mockImplementationOnce(async () => {
      app.calls.push("setModel");
      return { thoughtLevel: "medium" };
    });
    const record = makeRecord(app);
    await applyRequestedSessionConfig(makeHost(record), record, {
      provider: "prov-b",
      model: "new-model",
      thought: "high",
    });
    expect(app.setModel).toHaveBeenCalledWith("prov-b/new-model");
    expect(app.setThoughtLevel).toHaveBeenCalledWith("high");
    expect(app.runtime.emitModelSelected).toHaveBeenCalledWith({
      modelSelection: {
        providerId: "prov-b",
        modelId: "new-model",
        options: { reasoningLevel: "high" },
      },
      effectiveReasoningLevel: "high",
      previousModelSelection: PREVIOUS_SELECTION,
      supportedThoughtLevels: SUPPORTED_THOUGHT_LEVELS,
      traceContext: TRACE,
    });
  });

  it("Model difference and thought not supported by target: keep setModel actual gear and publish target model as usual", async () => {
    const app = makeApp();
    app.setModel.mockImplementationOnce(async () => {
      app.calls.push("setModel");
      return { thoughtLevel: "max" };
    });
    const record = makeRecord(app);
    await applyRequestedSessionConfig(makeHost(record), record, {
      provider: "default-deepseek",
      model: "deepseek-v4-flash",
      thought: "enabled",
    });
    expect(app.setThoughtLevel).not.toHaveBeenCalled();
    expect(app.runtime.emitModelSelected).toHaveBeenCalledWith({
      modelSelection: {
        providerId: "default-deepseek",
        modelId: "deepseek-v4-flash",
      },
      effectiveReasoningLevel: "max",
      previousModelSelection: PREVIOUS_SELECTION,
      supportedThoughtLevels: SUPPORTED_THOUGHT_LEVELS,
      traceContext: TRACE,
    });
  });

  it("Some fields (only for thought): provider/model falls back to the current value of runtime", async () => {
    const app = makeApp();
    const record = makeRecord(app);
    await applyRequestedSessionConfig(makeHost(record), record, { thought: "max" });
    expect(app.setModel).not.toHaveBeenCalled();
    expect(app.setThoughtLevel).toHaveBeenCalledWith("max");
    expect(app.runtime.emitModelSelected).toHaveBeenCalledWith({
      modelSelection: {
        providerId: "prov-a",
        modelId: "old-model",
        options: { reasoningLevel: "max" },
      },
      effectiveReasoningLevel: "max",
      previousModelSelection: PREVIOUS_SELECTION,
      supportedThoughtLevels: SUPPORTED_THOUGHT_LEVELS,
      traceContext: TRACE,
    });
  });

  it("Identical to runtime: zero calls to zero events (no idle delta)", async () => {
    const app = makeApp();
    const record = makeRecord(app);
    await applyRequestedSessionConfig(makeHost(record), record, {
      provider: "prov-a",
      model: "old-model",
      thought: "",
      mode: "build",
      followupMode: "queue",
    });
    expect(app.setModel).not.toHaveBeenCalled();
    expect(app.setMode).not.toHaveBeenCalled();
    expect(app.setFollowupMode).not.toHaveBeenCalled();
    expect(app.runtime.emitModelSelected).not.toHaveBeenCalled();
    expect(app.runtime.emitModeChanged).not.toHaveBeenCalled();
  });

  it("Mode differences are updated atomically by the Runtime; illegal mode values ​​are ignored by range closing", async () => {
    const app = makeApp();
    const record = makeRecord(app);
    await applyRequestedSessionConfig(makeHost(record), record, { mode: "yolo" });
    expect(app.runtime.setExecutionState).toHaveBeenCalledWith({ mode: "yolo" }, TRACE);
    expect(app.runtime.emitModeChanged).not.toHaveBeenCalled();

    const app2 = makeApp();
    const record2 = makeRecord(app2);
    await applyRequestedSessionConfig(makeHost(record2), record2, { mode: "auto" });
    expect(app2.setMode).not.toHaveBeenCalled();
    expect(app2.runtime.emitModeChanged).not.toHaveBeenCalled();
  });

  it("followupMode=guide is written explicitly; queue (same value as default) is skipped to avoid idling events.", async () => {
    const app = makeApp();
    const record = makeRecord(app);
    await applyRequestedSessionConfig(makeHost(record), record, { followupMode: "guide" });
    expect(app.setFollowupMode).toHaveBeenCalledWith("guide");
  });
});
