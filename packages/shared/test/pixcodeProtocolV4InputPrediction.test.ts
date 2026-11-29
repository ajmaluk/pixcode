// Mobile phone remote control input prediction line format (docs/web-remote-control/mobile-input-prediction.md).
import { describe, expect, it } from "vitest";
import {
  V4_METHODS,
  emptyInputPredictionResult,
  helloMessageSchema,
  v4ConversationInputPredictionParamsSchema,
  v4ConversationInputPredictionResultSchema,
} from "../src/pixcode-protocol-v4/index.js";

describe("v4/conversation/inputPrediction line format", () => {
  it("Method name fixed", () => {
    expect(V4_METHODS.conversationInputPrediction).toBe("v4/conversation/inputPrediction");
  });

  it("params strict verification", () => {
    const parse = (value: unknown) => v4ConversationInputPredictionParamsSchema.safeParse(value);
    expect(parse({ sessionId: "s", revision: 0 }).success).toBe(true);
    expect(parse({ sessionId: "s", revision: 3, draft: "help me", requestId: "r1" }).success).toBe(
      true,
    );
    expect(parse({ sessionId: "", revision: 0 }).success).toBe(false);
    expect(parse({ sessionId: "s", revision: -1 }).success).toBe(false);
    expect(parse({ sessionId: "s", revision: 1.5 }).success).toBe(false);
    expect(parse({ sessionId: "s", revision: 0, draft: "x".repeat(4001) }).success).toBe(false);
    expect(parse({ sessionId: "s", revision: 0, requestId: "" }).success).toBe(false);
    expect(parse({ sessionId: "s", revision: 0, unknown: true }).success).toBe(false);
  });

  it("result: Candidates are not trimmed but cannot be pure blank/newline/overlong, up to 3", () => {
    const parse = (candidates: unknown[]) =>
      v4ConversationInputPredictionResultSchema.safeParse({
        decision: "show",
        candidates,
        topConfidence: 0.9,
      });
    expect(parse([{ text: " tests", confidence: 0.9 }]).success).toBe(true);
    expect(parse([{ text: "  ", confidence: 0.9 }]).success).toBe(false);
    expect(parse([{ text: "a\nb", confidence: 0.9 }]).success).toBe(false);
    expect(parse([{ text: "x".repeat(41), confidence: 0.9 }]).success).toBe(false);
    expect(parse([{ text: "a", confidence: 1.1 }]).success).toBe(false);
    expect(parse(Array.from({ length: 4 }, () => ({ text: "a", confidence: 0.5 }))).success).toBe(
      false,
    );
  });

  it("The empty result constructor only echoes the given requestId", () => {
    expect(emptyInputPredictionResult("unavailable")).toEqual({
      decision: "unavailable",
      candidates: [],
      topConfidence: 0,
    });
    expect(
      v4ConversationInputPredictionResultSchema.parse(emptyInputPredictionResult("cancelled", "r")),
    ).toEqual({ decision: "cancelled", candidates: [], topConfidence: 0, requestId: "r" });
  });

  it("hello.capabilities.inputPrediction Optional: the old Host can still be resolved if it is absent", () => {
    const hello = {
      kind: "hello",
      protocolVersion: 3,
      connectionId: "c",
      clientMode: "web-remote-replayable",
      deliveryProfile: "replayable",
      serverTime: 1,
      capabilities: {
        nativeDialogs: false,
        localTerminal: false,
        binaryFrames: false,
        compression: "none",
      },
      auth: {},
    };
    expect(helloMessageSchema.parse(hello).capabilities.inputPrediction).toBeUndefined();
    expect(
      helloMessageSchema.parse({
        ...hello,
        capabilities: { ...hello.capabilities, inputPrediction: true },
      }).capabilities.inputPrediction,
    ).toBe(true);
  });
});
