// RET-012: When the memory store eliminates sealed turn, model_request is reduced to messageCount, and the mapping result must be consistent with the complete payload.
import { describe, expect, it } from "vitest";
import { SessionEventType, createSessionEvent, type SessionId } from "@pixcode/contracts";
import { mapSessionEvent } from "../src/pixcode-protocol/session-mapper.js";

const sessionId = "session_mapper_model_request" as SessionId;

describe("session-mapper model_request", () => {
  it("RET-012 The slimmed down payload and the full payload map the same messageCount", () => {
    const full = createSessionEvent(SessionEventType.ModelRequest, sessionId, {
      messages: [
        { role: "user", content: "a" },
        { role: "assistant", content: "b" },
        { role: "user", content: "c" },
      ],
      providerId: "p",
      modelId: "m",
      toolCount: 2,
    });
    const slim = createSessionEvent(SessionEventType.ModelRequest, sessionId, {
      messageCount: 3,
      providerId: "p",
      modelId: "m",
      toolCount: 2,
    });
    expect(mapSessionEvent(slim).payload).toEqual(mapSessionEvent(full).payload);
    expect(mapSessionEvent(slim).payload).toMatchObject({ messageCount: 3 });
  });
});
