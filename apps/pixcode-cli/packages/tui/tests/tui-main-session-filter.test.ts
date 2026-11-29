// Main session gate (WP-F, user directive 2026-08-23).
//
// The original event of the actor/child session will be thrown into the same event of the parent runtime via notifyExternalChildSessionEvent
// The external sink sets ** and retains the child's own sessionId. TUI's resident subscription and per-turn onEvent are both hung on that collection.
// Therefore, without filtering, the actor's streaming increment, tool call, submit_result, and turn_complete will be drawn into the main transcription.
//
// At the same time, it must be proven that there is no over-filtering: the dwf progress is the parent session event, and the tool card and settlement completion round must be alive as usual.
import assert from "node:assert/strict";
import test from "node:test";
import { SessionEventType, createSessionEvent, type SessionEvent } from "@pixcode/contracts";
import { isMainSessionEvent } from "../src/app-session-event-handler.js";

const MAIN = "session-main";
const ACTOR = "session-actor-1";

function eventFrom(sessionId: string, type: SessionEventType = SessionEventType.AssistantMessage) {
  return { ...createSessionEvent(type, sessionId as never, {}), sessionId } as SessionEvent;
}

test("every noisy actor event kind is dropped, not just some", () => {
  // The noise that users see is these categories: streaming increment, tool call (submit_result goes tool_call_*), and round end.
  for (const type of [
    SessionEventType.ModelStreaming,
    SessionEventType.AssistantMessage,
    SessionEventType.ToolCallScheduled,
    SessionEventType.ToolCallResult,
    SessionEventType.ToolCallError,
    SessionEventType.TurnStarted,
    SessionEventType.TurnComplete,
  ]) {
    assert.equal(isMainSessionEvent(eventFrom(ACTOR, type), MAIN), false, `${type} leaked`);
    assert.equal(isMainSessionEvent(eventFrom(MAIN, type), MAIN), true, `${type} wrongly dropped`);
  }
});

test("dwf progress from the parent session survives the gate (the card must keep working)", () => {
  // Progress events are appended to the parent session (session.events.ts:134). Overdoing the filtering will turn the tool card back into a dead text projection.
  const progress = eventFrom(MAIN, SessionEventType.DynamicWorkflowRunProgress);
  assert.equal(isMainSessionEvent(progress, MAIN), true);
});

test("an unknown main session id fails open rather than blanking the transcript", () => {
  // For windows that cannot get the ID (the app has not been built yet), it is better to render more than to leave the whole area blank.
  assert.equal(isMainSessionEvent(eventFrom(ACTOR), undefined), true);
  assert.equal(isMainSessionEvent(eventFrom(MAIN), ""), true);
});

test("an event with no sessionId fails open", () => {
  const anonymous = { ...eventFrom(MAIN), sessionId: undefined } as unknown as SessionEvent;
  assert.equal(isMainSessionEvent(anonymous, MAIN), true);
});

test("the gate follows the session across a swap rather than pinning the first id", () => {
  // /new /resume /fork After that, the main session is changed; the gate reads the ID at that time, so the events of the new session pass as usual.
  // And the events of the old session (and possibly the flying tail) are judged as foreign.
  const afterSwap = "session-main-2";
  assert.equal(isMainSessionEvent(eventFrom(afterSwap), afterSwap), true);
  assert.equal(isMainSessionEvent(eventFrom(MAIN), afterSwap), false);
});
