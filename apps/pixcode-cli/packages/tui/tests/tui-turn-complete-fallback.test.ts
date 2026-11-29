import assert from "node:assert/strict";
import test from "node:test";
import type React from "react";
import { applyTurnCompleteFallbackResponse } from "../src/app-turn-complete.js";
import { appendAgentResult } from "../src/app-submit.js";
import type { Message } from "../src/app-model.js";

// The response of turn_complete is a secret: the notification-driven turn does not have applyResult, and the flow may not draw a word.
// (Only when the tool is called or the stream is interrupted midway). This set of tests nailed down three properties: making up when it is time to make up, not making up after having already drawn, and
// And guarded symmetry with appendAgentResult - the same answer never appears twice.

function dispatch(current: Message[], payload: Record<string, unknown>): Message[] {
  let next = current;
  const setMessages: React.Dispatch<React.SetStateAction<Message[]>> = (update) => {
    next = typeof update === "function" ? (update as (m: Message[]) => Message[])(next) : update;
  };
  applyTurnCompleteFallbackResponse(payload, setMessages);
  return next;
}

test("appends the authoritative response when nothing was streamed (tool-only turn)", () => {
  const result = dispatch([], { response: "Workflow settled: 3 findings." });
  assert.equal(result.length, 1);
  assert.equal(result[0]?.role, "agent");
  assert.equal(result[0]?.content, "Workflow settled: 3 findings.");
});

test("does not append when the streamed transcript already carries the response", () => {
  const streamed: Message = {
    content: "Workflow settled: 3 findings.",
    role: "agent",
    streamProjected: true,
  };
  const result = dispatch([streamed], { response: "Workflow settled: 3 findings." });
  assert.equal(result.length, 1);
});

test("empty or missing response is a no-op", () => {
  assert.equal(dispatch([], { response: "" }).length, 0);
  assert.equal(dispatch([], { response: "   " }).length, 0);
  assert.equal(dispatch([], {}).length, 0);
});

test("re-delivery of the same response is idempotent", () => {
  const once = dispatch([], { response: "same answer" });
  const twice = dispatch(once, { response: "same answer" });
  assert.equal(twice.length, 1);
});

test("regression: fallback then applyResult must not duplicate the answer", () => {
  // Scenario where the flow is interrupted in the user's turn: turn_complete comes first (make up for it), then submitPrompt settles,
  // appendAgentResult and run again. The guard only scans streamProjected messages, so the secret messages must have this tag.
  // Otherwise, a second answer to the same paragraph will appear here.
  const afterFallback = dispatch([], { response: "the one answer" });
  const afterResult = appendAgentResult(afterFallback, { response: "the one answer" });
  const occurrences = afterResult.filter((m) => m.content === "the one answer");
  assert.equal(occurrences.length, 1);
});
