import { describe, expect, it, vi } from "vitest";
import {
  completeExternalQueueDrain,
  drainPendingInput,
  hasInlineGuidePendingInput,
} from "../src/runtime/methods/steering.js";

describe("outer FIFO gate of guide inline drain", () => {
  it("During the recovery period of the outer ordinary queue, the guide is prevented from passing over old items, and the tool-batch drain is restored after consumption is empty.", () => {
    const activeTurn = {
      pendingInputs: [{ id: "new-running-input", commandKind: undefined, delivery: "guide" }],
    };
    const runtime = {
      activeTurn,
      pendingInputReservations: new Map<string, string>(),
      queueExternalDrainActive: true,
    };

    expect(hasInlineGuidePendingInput.call(runtime as never, activeTurn as never)).toBe(false);
    completeExternalQueueDrain.call(runtime as never);
    expect(hasInlineGuidePendingInput.call(runtime as never, activeTurn as never)).toBe(true);
  });

  it("When the ordinary future queue is at the front, it still allows the subsequent guide to take the current round.", () => {
    const activeTurn = {
      pendingInputs: [
        { id: "future-queue", commandKind: undefined, delivery: "queue" },
        { id: "current-guide", commandKind: undefined, delivery: "guide" },
      ],
    };
    const runtime = {
      activeTurn,
      pendingInputReservations: new Map<string, string>(),
      queueExternalDrainActive: false,
    };

    expect(hasInlineGuidePendingInput.call(runtime as never, activeTurn as never)).toBe(true);
  });

  it("Inline drain only takes the earliest guide and leaves the normal future queue in place", async () => {
    const futureQueue = {
      id: "future-queue",
      input: "future work",
      queuedAt: new Date(0),
      delivery: "queue",
    };
    const currentGuide = {
      id: "current-guide",
      input: "guide current work",
      queuedAt: new Date(0),
      delivery: "guide",
      intent: {
        genUiContext: [{ path: "/project/example.html", state: { stage: "guide" } }],
      },
    };
    const activeTurn = {
      pendingInputs: [futureQueue, currentGuide],
      turnId: "turn-current",
    };
    const appendedEvents: Array<{ payload: { pendingInputIds?: string[] } }> = [];
    const runtime = {
      activeTurn,
      appendEvent: vi.fn(async (event) => appendedEvents.push(event)),
      createEvent: vi.fn((_type, payload) => ({ payload })),
      messageHistory: { addEntries: vi.fn() },
      now: () => new Date(0),
      pendingInputReservations: new Map<string, string>(),
      persistUserPrompt: vi.fn(async () => undefined),
      sessionId: "session-current",
      workingDirectory: "/workspace",
    };

    await drainPendingInput.call(runtime as never, {
      activeTurn: activeTurn as never,
      events: [],
      traceContext: { traceId: "trace-current" } as never,
    });

    expect(activeTurn.pendingInputs).toEqual([futureQueue]);
    expect(runtime.messageHistory.addEntries).toHaveBeenCalledOnce();
    expect(JSON.stringify(runtime.messageHistory.addEntries.mock.calls[0])).toContain(
      "guide current work",
    );
    expect(JSON.stringify(runtime.messageHistory.addEntries.mock.calls[0])).not.toContain(
      "future work",
    );
    // The page status is hung on the guide's own entry, and no separate status entry is written.
    expect(runtime.messageHistory.addEntries.mock.calls[0]?.[0]).toEqual([
      expect.objectContaining({
        message: { role: "user", content: "guide current work" },
        metadata: expect.objectContaining({
          genUiState: expect.stringContaining(
            '[{"path":"/project/example.html","state":{"stage":"guide"}}]',
          ),
        }),
      }),
    ]);
    expect(appendedEvents).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({ pendingInputIds: ["current-guide"] }),
      }),
    ]);
  });
});
