import { describe, expect, it } from "vitest";
import {
  createSessionEvent,
  createSessionId,
  createTurnId,
  SessionEventType,
  type SessionEvent,
} from "@pixcode/contracts";
import { AgentRuntime } from "../src/runtime.js";
import { createTestSessionEventStore } from "./test-event-store.js";

/**
 * Two narrow joints for external sub-runtime (dwf actor / legacy script workflow uses them to do transcript live).
 * The sub-runtime is constructed outside the class, so it can neither get private eventStore nor adjust private notifyEventSinks.
 */
describe("agent runtime external child session seams", () => {
  const parentSessionId = createSessionId("parent-session");
  const childSessionId = createSessionId("child-session");

  function childEvent(): SessionEvent {
    return createSessionEvent(
      SessionEventType.SessionTitleUpdated,
      childSessionId,
      { previousTitle: "", source: "first_input", title: "workflow actor a#1@1" },
      { sequenceNumber: 1, traceId: "trace-child", turnId: createTurnId("turn-child") },
    );
  }

  it("What is handed over is this runtime’s own event store (for sharing by child runtimes)", () => {
    const eventStore = createTestSessionEventStore();
    const runtime = new AgentRuntime(parentSessionId, {}, { eventStore });

    expect(runtime.getSessionEventStore()).toBe(eventStore);
  });

  it("External sub-session events fan out to external sinks, retaining sub-sessionId", async () => {
    const eventStore = createTestSessionEventStore();
    const constructorSinkEvents: SessionEvent[] = [];
    const subscribedSinkEvents: SessionEvent[] = [];
    const runtime = new AgentRuntime(
      parentSessionId,
      {},
      {
        eventStore,
        eventSink: {
          onSessionEvent: (event) => {
            constructorSinkEvents.push(event);
          },
        },
      },
    );
    runtime.subscribeEvents({
      onSessionEvent: (event) => {
        subscribedSinkEvents.push(event);
      },
    });

    const event = childEvent();
    await runtime.notifyExternalChildSessionEvent({ childSessionId, event });

    // Raw child event, unchanged: The protocol layer is routed to the detached live session according to event.sessionId.
    expect(constructorSinkEvents).toEqual([event]);
    expect(subscribedSinkEvents).toEqual([event]);
    expect(constructorSinkEvents[0]!.sessionId).toBe(childSessionId);
    expect(constructorSinkEvents[0]!.sequenceNumber).toBe(1);
  });

  it("Only notify but not append: neither the parent session nor the child session has many events in the store.", async () => {
    const eventStore = createTestSessionEventStore();
    const runtime = new AgentRuntime(parentSessionId, {}, { eventStore });

    await runtime.notifyExternalChildSessionEvent({ childSessionId, event: childEvent() });

    // The child runtime has been appended to the library according to its own sessionId; appending on the parent side is the second copy of the same event.
    expect(await eventStore.getEvents(parentSessionId)).toHaveLength(0);
    expect(await eventStore.getEvents(childSessionId)).toHaveLength(0);
  });

  it("An error thrown by a single sink does not affect other sinks (the isolation of notifyEventSinks continues)", async () => {
    const eventStore = createTestSessionEventStore();
    const received: SessionEvent[] = [];
    const runtime = new AgentRuntime(
      parentSessionId,
      {},
      {
        eventStore,
        eventSink: {
          onSessionEvent: () => {
            throw new Error("sink boom");
          },
        },
      },
    );
    runtime.subscribeEvents({
      onSessionEvent: (event) => {
        received.push(event);
      },
    });

    await expect(
      runtime.notifyExternalChildSessionEvent({ childSessionId, event: childEvent() }),
    ).resolves.toBeUndefined();
    expect(received).toHaveLength(1);
  });
});
