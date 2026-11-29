import { describe, expect, it } from "vitest";
import {
  SessionEventType,
  type SessionEvent,
  type TurnInputIntentMetadata,
} from "@pixcode/contracts";
import { queueItemSchema } from "@pixcode/shared/pixcode-protocol-v4";
import { ProductProjection } from "../src/pixcode-protocol-v4/index.js";
import { inputIntentMetadataFromQueueItem } from "../src/pixcode-protocol-v4/commands/input-intent.js";

const intent: TurnInputIntentMetadata = {
  sourceCommandId: "source-command",
  queueItemId: "queued-input",
  clientId: "desktop-client",
  kind: "sendText",
  text: "continue execution",
  modelSelection: { providerId: "provider", modelId: "model", options: { reasoningLevel: "high" } },
  mode: "yolo",
  planEnabled: false,
  admissionSeq: 1,
  admittedAt: 1234,
  requestedDelivery: "queue",
  admittedDelivery: "queue",
  queuePosition: 0,
  attachmentRefs: [{ ref: "artifact://note", fileName: "note.txt", mime: "text/plain", bytes: 3 }],
  sharedContextRefs: [{ kind: "shared_context_import", context_id: "shared-context" }],
  genUiContext: [{ path: "/project/example.html", state: { stage: "entry" } }],
  source: { kind: "session", sessionId: "source-session", title: "source session" },
  provenance: {
    sourceCommandId: "original-command",
    queueItemId: "original-queue",
    clientId: "mobile-client",
  },
};

function queuedEvent(sequence: number, metadata?: TurnInputIntentMetadata): SessionEvent {
  return {
    id: `event-${sequence}`,
    sessionId: "session",
    turnId: "turn",
    type: SessionEventType.TurnSteerQueued,
    timestamp: new Date(1234 + sequence),
    traceId: "trace",
    sequenceNumber: sequence,
    payload: {
      pendingInputId: "queued-input",
      input: sequence === 1 ? intent.text : "modified body",
      queueLength: 1,
      delivery: "queue",
      ...(metadata ? { intent: metadata } : {}),
    },
  } as SessionEvent;
}

describe("Todo151 Queue Submit fact round trip", () => {
  it("The old tail block is decoded at the CLI queue entry, and the model snapshot is improved together with the clean body", () => {
    const projection = new ProductProjection("session", "epoch");
    const event = queuedEvent(1);
    const text = `continue execution\n\n<untrusted_gen_ui_state>\n${JSON.stringify(intent.genUiContext)}\n</untrusted_gen_ui_state>`;
    projection.applyEvent({ ...event, payload: { ...event.payload, input: text } } as SessionEvent);
    const item = queueItemSchema.parse(projection.getSnapshot().queue.items[0]);
    expect(item.text).toBe("continue execution");
    expect(inputIntentMetadataFromQueueItem(item, item.text).genUiContext).toEqual(
      intent.genUiContext,
    );
  });
  it.each(["queue", "guide"] as const)(
    "%s delivery through real event projection and promotion loses no fields",
    (requestedDelivery) => {
      const projection = new ProductProjection("session", "epoch");
      const submitted = {
        ...intent,
        requestedDelivery,
        ...(requestedDelivery === "guide"
          ? { fallbackReasonCode: "guide.attachmentsUnsupported" }
          : {}),
      };
      projection.applyEvent(queuedEvent(1, submitted));
      const item = queueItemSchema.parse(projection.getSnapshot().queue.items[0]);
      expect(inputIntentMetadataFromQueueItem(item, item.text)).toEqual(submitted);
    },
  );

  it("Old edit events with only body retain the same original selection, context and source", () => {
    const projection = new ProductProjection("session", "epoch");
    projection.applyEvent(queuedEvent(1, intent));
    projection.applyEvent(queuedEvent(2));
    const item = projection.getSnapshot().queue.items[0]!;
    expect(inputIntentMetadataFromQueueItem(item, item.text)).toEqual({
      ...intent,
      text: "modified body",
    });
  });
});
