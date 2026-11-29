// CLI handler for v4/conversation/inputPrediction (docs/web-remote-control/mobile-input-prediction.md).
import { describe, expect, it, vi } from "vitest";
import type { MessageWithParts } from "@pixcode/contracts";
import type { InputPredictionModelCall } from "@pixcode/core";
import { V4_METHODS } from "@pixcode/shared/pixcode-protocol-v4";
import { PixCodeProtocolAgentServer } from "../src/pixcode-protocol/server.js";
import {
  ConversationInputPredictionHandler,
  collectInputPredictionTurns,
  type InputPredictionSessionMaterial,
} from "../src/pixcode-protocol/input-prediction-handler.js";

const SHOW_RESPONSE = '{"candidates":[{"text":"commit the code","confidence":0.9}]}';

function material(callModel: InputPredictionModelCall | null): InputPredictionSessionMaterial {
  return {
    turns: [
      { userText: "fix lint", assistantText: "done" },
      { userText: "run unit tests", assistantText: "passed" },
    ],
    callModel,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("ConversationInputPredictionHandler", () => {
  it("Return to show and echo requestId; the same as (session, revision, draft), hitting the cache will no longer adjust the model", async () => {
    const callModel = vi.fn<InputPredictionModelCall>(async () => ({ text: SHOW_RESPONSE }));
    const handler = new ConversationInputPredictionHandler({
      loadSession: async () => material(callModel),
    });
    await expect(handler.handle({ sessionId: "s", revision: 1, requestId: "a" })).resolves.toEqual(
      {
        decision: "show",
        candidates: [{ text: "commit the code", confidence: 0.9 }],
        topConfidence: 0.9,
        requestId: "a",
      },
    );
    await expect(
      handler.handle({ sessionId: "s", revision: 1, requestId: "b" }),
    ).resolves.toMatchObject({ decision: "show", requestId: "b" });
    // A pure blank draft has the same key as no draft.
    await handler.handle({ sessionId: "s", revision: 1, draft: "  " });
    expect(callModel).toHaveBeenCalledTimes(1);
    await handler.handle({ sessionId: "s", revision: 2 });
    expect(callModel).toHaveBeenCalledTimes(2);
  });

  it("A new request in the same session aborts the old request, and the old request returns cancelled.", async () => {
    const first = deferred<{ text: string }>();
    let firstSignal: AbortSignal | undefined;
    const callModel = vi.fn<InputPredictionModelCall>(async (_messages, options) => {
      if (!firstSignal) {
        firstSignal = options.abortSignal;
        return first.promise;
      }
      return { text: SHOW_RESPONSE };
    });
    const handler = new ConversationInputPredictionHandler({
      loadSession: async () => material(callModel),
    });
    const stale = handler.handle({ sessionId: "s", revision: 1, draft: "com", requestId: "old" });
    await vi.waitFor(() => expect(callModel).toHaveBeenCalledTimes(1));
    const fresh = handler.handle({ sessionId: "s", revision: 1, draft: "commit", requestId: "new" });
    await expect(stale).resolves.toEqual({
      decision: "cancelled",
      candidates: [],
      topConfidence: 0,
      requestId: "old",
    });
    expect(firstSignal?.aborted).toBe(true);
    await expect(fresh).resolves.toMatchObject({ decision: "show", requestId: "new" });
  });

  it("Different sessions do not terminate each other", async () => {
    const pending = deferred<{ text: string }>();
    const handler = new ConversationInputPredictionHandler({
      loadSession: async (sessionId) =>
        material(sessionId === "a" ? () => pending.promise : async () => ({ text: SHOW_RESPONSE })),
    });
    const a = handler.handle({ sessionId: "a", revision: 1 });
    await expect(handler.handle({ sessionId: "b", revision: 1 })).resolves.toMatchObject({
      decision: "show",
    });
    pending.resolve({ text: SHOW_RESPONSE });
    await expect(a).resolves.toMatchObject({ decision: "show" });
  });

  it("The session is not in memory or the number of rounds is not enough → suppress_no_context, do not adjust the model", async () => {
    const callModel = vi.fn<InputPredictionModelCall>();
    const missing = new ConversationInputPredictionHandler({ loadSession: async () => null });
    await expect(missing.handle({ sessionId: "s", revision: 0 })).resolves.toMatchObject({
      decision: "suppress_no_context",
    });
    const short = new ConversationInputPredictionHandler({
      loadSession: async () => ({ turns: [{ userText: "hi", assistantText: null }], callModel }),
    });
    await expect(short.handle({ sessionId: "s", revision: 0 })).resolves.toMatchObject({
      decision: "suppress_no_context",
    });
    // 1 round in draft mode is enough.
    callModel.mockResolvedValue({ text: SHOW_RESPONSE });
    await expect(short.handle({ sessionId: "s", revision: 0, draft: "help me" })).resolves.toMatchObject(
      { decision: "show" },
    );
  });

  it("No model, model failure, timeout, read session failure → unavailable; log does not contain draft content; unavailable does not cache", async () => {
    const warn = vi.fn();
    const logger = { warn } as unknown as NonNullable<
      ConstructorParameters<typeof ConversationInputPredictionHandler>[0]["logger"]
    >;
    const noModel = new ConversationInputPredictionHandler({ loadSession: async () => material(null) });
    await expect(noModel.handle({ sessionId: "s", revision: 0 })).resolves.toMatchObject({
      decision: "unavailable",
    });

    const failing = vi.fn<InputPredictionModelCall>(async () => {
      throw new Error("provider down");
    });
    const failed = new ConversationInputPredictionHandler({
      loadSession: async () => material(failing),
      logger,
    });
    await expect(
      failed.handle({ sessionId: "s", revision: 0, draft: "secret draft" }),
    ).resolves.toMatchObject({ decision: "unavailable" });
    await failed.handle({ sessionId: "s", revision: 0, draft: "secret draft" });
    expect(failing).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secret draft");

    const slow = new ConversationInputPredictionHandler({
      loadSession: async () => material(() => new Promise(() => undefined)),
      timeoutMs: 10,
    });
    await expect(slow.handle({ sessionId: "s", revision: 0 })).resolves.toMatchObject({
      decision: "unavailable",
    });

    const broken = new ConversationInputPredictionHandler({
      loadSession: async () => {
        throw new Error("store gone");
      },
      logger,
    });
    await expect(broken.handle({ sessionId: "s", revision: 0 })).resolves.toMatchObject({
      decision: "unavailable",
    });
  });

  it("Model output cannot be parsed → suppress_below_threshold", async () => {
    const handler = new ConversationInputPredictionHandler({
      loadSession: async () => material(async () => ({ text: "Sorry, I cannot" })),
    });
    await expect(handler.handle({ sessionId: "s", revision: 0 })).resolves.toMatchObject({
      decision: "suppress_below_threshold",
      candidates: [],
    });
  });

  it("Illegal parameters directly throw an error (strict schema)", async () => {
    const handler = new ConversationInputPredictionHandler({ loadSession: async () => null });
    await expect(handler.handle({ sessionId: "s" })).rejects.toThrow();
    await expect(handler.handle({ sessionId: "s", revision: 0, extra: 1 })).rejects.toThrow();
  });

  it("dispose aborts all ongoing predictions", async () => {
    const handler = new ConversationInputPredictionHandler({
      loadSession: async () => material(() => new Promise(() => undefined)),
    });
    const pending = handler.handle({ sessionId: "s", revision: 0, requestId: "r" });
    await Promise.resolve();
    await Promise.resolve();
    handler.dispose(new Error("disconnected"));
    await expect(pending).resolves.toMatchObject({ decision: "cancelled", requestId: "r" });
  });
});

function message(
  id: string,
  role: "user" | "assistant",
  text: string,
  extra: Record<string, unknown> = {},
): MessageWithParts {
  return {
    info: { id, sessionID: "s", role, ...extra },
    parts: [{ id: `${id}-p`, type: "text", text }],
  } as unknown as MessageWithParts;
}

describe("collectInputPredictionTurns", () => {
  it("The last non-empty assistant text before real user input is matched to the next real user input; synthetic messages do not count as turns", () => {
    const turns = collectInputPredictionTurns([
      message("u1", "user", "fix lint"),
      message("a1", "assistant", "let me take a look"),
      message("a2", "assistant", "fixed"),
      message("a3", "assistant", ""),
      message("u2", "user", "system injection", { synthetic: true }),
      message("u3", "user", "run unit tests"),
      message("u4", "user", "   "),
    ]);
    expect(turns).toEqual([
      { userText: "fix lint", assistantText: "fixed" },
      { userText: "run unit tests", assistantText: null },
    ]);
  });

  it("When the hidden reminder line is written between prompt and answer, the last answer of this round is still obtained.", () => {
    const hidden = (id: string, source: string) =>
      message(id, "user", `<system-reminder>${source}</system-reminder>`, {
        synthetic: true,
        semantics: { kind: "system_reminder", source, uiVisibility: "hidden" },
      });
    const turns = collectInputPredictionTurns([
      message("u1", "user", "fix lint"),
      hidden("r1", "hook_context"),
      hidden("r2", "date"),
      message("a1", "assistant", "let me take a look"),
      hidden("r3", "hook_context"),
      message("a2", "assistant", "fixed"),
      message("u2", "user", "run unit tests"),
    ]);
    expect(turns).toEqual([
      { userText: "fix lint", assistantText: "fixed" },
      { userText: "run unit tests", assistantText: null },
    ]);
  });
});

describe("server distribution v4/conversation/inputPrediction", () => {
  it("When the session is not in this process, suppress_no_context will be returned and requestId will be echoed; illegal parameters will return a protocol error.", async () => {
    const server = new PixCodeProtocolAgentServer({
      cwd: process.cwd(),
      createPixCodeApp: async () => {
        throw new Error("must not create an app for prediction");
      },
    });
    await expect(
      server.handleMessage({
        id: 1,
        method: V4_METHODS.conversationInputPrediction,
        params: { sessionId: "missing", revision: 0, requestId: "r" },
      }),
    ).resolves.toMatchObject({
      id: 1,
      result: { decision: "suppress_no_context", candidates: [], requestId: "r" },
    });
    const invalid = await server.handleMessage({
      id: 2,
      method: V4_METHODS.conversationInputPrediction,
      params: { sessionId: "missing" },
    });
    expect(invalid && "error" in invalid).toBe(true);
  });
});
