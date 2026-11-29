import { describe, expect, it } from "vitest";
import {
  decodeMessageRow,
  decodePartRow,
  decodeSessionEntryRow,
  isCollaborationMode,
} from "../src/storage/session-store/codecs.js";

describe("session message model selection codec", () => {
  it("Persistent mode codec retains guarded and does not discard it as default", () => {
    expect(isCollaborationMode("guarded")).toBe(true);
    expect(isCollaborationMode("unsupported")).toBe(false);
  });
  it("Timeline's current Selection does not pad values ​​from the old capitalization identity, nor does it expose the old alias", () => {
    const part = decodePartRow({
      id: "part-current",
      message_id: "message-1",
      session_id: "session-1",
      sequence: 1,
      time_created: 1,
      time_updated: 1,
      data: JSON.stringify({
        type: "timeline",
        timelineType: "model_change",
        display: "separator",
        toModel: {
          providerID: "old-provider",
          modelID: "old-model",
          variant: "high",
        },
        toModelSelection: { providerId: "current" },
      }),
    });
    expect(part).not.toHaveProperty("toModel");
    expect(JSON.stringify(part)).not.toContain("old-provider");
    expect(JSON.stringify(part)).not.toContain("old-model");
  });

  it.each([null, {}, { providerId: "new-provider" }])(
    "the current user Selection is not backfilled from the old model even when incomplete: %j",
    (modelSelection) => {
      const message = decodeMessageRow({
        id: "message-new",
        session_id: "session-1",
        sequence: 1,
        time_created: 1,
        time_updated: 1,
        data: JSON.stringify({
          role: "user",
          modelSelection,
          model: { providerID: "old-provider", modelID: "old-model", variant: "high" },
        }),
      });
      expect(message).not.toHaveProperty("model");
      expect(message).not.toHaveProperty("modelSelection");
      expect(JSON.stringify(message)).not.toContain("old-provider");
    },
  );

  it.each([
    undefined,
    null,
    {},
    { providerId: "p" },
    { providerId: "p", modelId: "m", options: { reasoningLevel: 3 } },
  ])("Invalid Subtask chooses not to block text reading: %j", (modelSelection) => {
    const part = decodePartRow({
      id: "part-subtask",
      message_id: "message-1",
      session_id: "session-1",
      sequence: 1,
      time_created: 1,
      time_updated: 1,
      data: JSON.stringify({
        type: "subtask",
        prompt: "preserved subtask body",
        description: "description",
        agent: "worker",
        modelSelection,
      }),
    });
    expect(part).toMatchObject({ prompt: "preserved subtask body" });
    expect(part).not.toHaveProperty("model");
  });

  it("Valid but currently non-existing Timeline models are retained with label, without checking the Registry", () => {
    const toModelSelection = {
      providerId: "removed-provider",
      modelId: "removed-model",
      label: "legacy model",
    };
    const part = decodePartRow({
      id: "part-timeline",
      message_id: "message-1",
      session_id: "session-1",
      sequence: 1,
      time_created: 1,
      time_updated: 1,
      data: JSON.stringify({ type: "timeline", timelineType: "model_change", toModelSelection }),
    });
    expect(part).toMatchObject({ toModel: toModelSelection });
  });

  it("When the current assistant identity field exists but is missing, the value will not be filled in from the old uppercase field.", () => {
    const message = decodeMessageRow({
      id: "message-new",
      session_id: "session-1",
      sequence: 1,
      time_created: 1,
      time_updated: 1,
      data: JSON.stringify({
        role: "assistant",
        providerId: "",
        modelId: "current",
        providerID: "old-provider",
        modelID: "old-model",
        variant: "high",
      }),
    });
    expect(message).not.toHaveProperty("providerID");
    expect(message).not.toHaveProperty("variant");
    expect(JSON.stringify(message)).not.toContain("old-provider");
  });

  it.each([{}, { reasoningLevel: "low" }, { reasoningLevel: 3 }])(
    "current entry options take precedence; thoughtLevel must not patch them: %j",
    (options) => {
      const entry = decodeSessionEntryRow({
        id: "entry-current",
        session_id: "session-1",
        type: "runtime/model_selection",
        time_created: 1,
        time_updated: 1,
        data: JSON.stringify({
          providerId: "legacy-provider",
          modelId: "legacy-model",
          modelSelection: { providerId: "provider-a", modelId: "model-a", options },
          thoughtLevel: "high",
        }),
      });
      expect(entry.data).not.toHaveProperty("thoughtLevel");
      expect(entry.data).toMatchObject({ providerId: "provider-a", modelId: "model-a", options });
    },
  );

  it("When accounting is updated and the new User field is missing, the old selection will not be re-imported in Reader.", () => {
    const message = decodeMessageRow({
      id: "message-1",
      session_id: "session-1",
      sequence: 1,
      time_created: 1,
      time_updated: 1,
      data: JSON.stringify({
        role: "user",
        time: { created: 1 },
        agent: "pixcode-agent",
        model: { providerID: "provider-a", modelID: "model-a", variant: "high" },
      }),
    });

    expect(message).toMatchObject({ role: "user", agent: "pixcode-agent" });
    expect(message).not.toHaveProperty("modelSelection");
    expect(message).not.toHaveProperty("model");
  });

  it("When accounting is updated and new Assistant fields are missing, the source will not be re-imported in Reader.", () => {
    const message = decodeMessageRow({
      id: "message-2",
      session_id: "session-1",
      sequence: 2,
      time_created: 2,
      time_updated: 2,
      data: JSON.stringify({
        role: "assistant",
        time: { created: 2 },
        parentID: "message-1",
        providerID: "provider-a",
        modelID: "model-a",
        variant: "high",
        mode: "build",
        agent: "pixcode-agent",
        path: { cwd: "/workspace", root: "/workspace" },
        cost: 0,
        tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      }),
    });

    expect(message).toMatchObject({ role: "assistant", parentID: "message-1" });
    expect(message).not.toHaveProperty("providerId");
    expect(message).not.toHaveProperty("modelId");
    expect(message).not.toHaveProperty("providerID");
    expect(message).not.toHaveProperty("modelID");
    expect(message).not.toHaveProperty("variant");
  });

  it("When accounting is updated and the new Timeline field is missing, the content type is retained but the model is not re-imported.", () => {
    const part = decodePartRow({
      id: "part-1",
      message_id: "message-2",
      session_id: "session-1",
      sequence: 1,
      time_created: 2,
      time_updated: 2,
      data: JSON.stringify({
        type: "timeline",
        timelineType: "model_change",
        display: "separator",
        fromModel: { providerID: "provider-a", modelID: "model-a", variant: "low" },
        toModel: {
          providerID: "provider-b",
          modelID: "model-b",
          variant: "high",
          label: "Model B",
        },
      }),
    });

    expect(part).toMatchObject({ type: "timeline", timelineType: "model_change" });
    expect(part).not.toHaveProperty("fromModel");
    expect(part).not.toHaveProperty("toModel");
  });

  it("Ordinary entry readers no longer import the old thoughtLevel and must first undergo a one-time migration.", () => {
    const entry = decodeSessionEntryRow({
      id: "entry-1",
      session_id: "session-1",
      type: "runtime/model_selection",
      time_created: 1,
      time_updated: 1,
      data: JSON.stringify({
        providerId: "provider-a",
        modelId: "model-a",
        thoughtLevel: "high",
      }),
    });
    expect(entry.data).toBeUndefined();
  });
});
