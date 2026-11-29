import { describe, expect, it, vi } from "vitest";
import type { ConversationTopicFrame } from "@pixcode/shared/pixcode-protocol-v4";
import { measureTopicNotificationEnvelopeBytes } from "@pixcode/shared/pixcode-protocol-v4";
import { emitReservedTopicFrame } from "../src/pixcode-protocol-v4/v4-gateway.js";
import type { TopicFrameReservation } from "../src/pixcode-protocol-v4/topic-frame-reservation.js";

function frame(text = ""): ConversationTopicFrame {
  return {
    topic: "conversation/session-delivery",
    subscriptionId: "sub-delivery",
    fromSeq: 0,
    toSeq: 1,
    sentAt: 1,
    payload: {
      kind: "deltas",
      deltas: text ? [{ op: "row.delta", rowId: 1, path: "text", append: text }] : [],
    },
  };
}

describe("V4 gateway physical reservation delivery", () => {
  it("If emit fails midway, do not commit; retry uses the same logical id/content and commit after all successes.", () => {
    const commit = vi.fn(() => true);
    const reservation: TopicFrameReservation<ConversationTopicFrame> = {
      logicalFrameId: "logical-stable",
      logicalFrameOrdinal: 1,
      frame: frame("text🙂".repeat(180_000)),
      commit,
    };
    const firstAttempt: unknown[] = [];
    let firstIndex = 0;
    expect(() =>
      emitReservedTopicFrame(reservation, (wire) => {
        firstAttempt.push(wire);
        if (firstIndex++ === 1) throw new Error("emit failed");
      }),
    ).toThrow("emit failed");
    expect(commit).not.toHaveBeenCalled();

    const retry: unknown[] = [];
    expect(emitReservedTopicFrame(reservation, (wire) => retry.push(wire))).toBe(true);
    expect(firstAttempt).toHaveLength(2);
    expect(retry.length).toBeGreaterThan(2);
    expect(retry.slice(0, firstAttempt.length)).toEqual(firstAttempt);
    expect(
      retry.every(
        (wire) => (wire as { logicalFrameId: string }).logicalFrameId === "logical-stable",
      ),
    ).toBe(true);
    const checksums = retry.map(
      (wire) => (wire as { checksum?: { value: string } }).checksum?.value,
    );
    expect(new Set(checksums).size).toBe(1);
    expect(commit).toHaveBeenCalledTimes(1);
    for (const wire of retry) {
      expect(measureTopicNotificationEnvelopeBytes(wire as never).maxBytes).toBeLessThanOrEqual(
        1024 * 1024,
      );
    }
  });
});
