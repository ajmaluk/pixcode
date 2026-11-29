import { describe, expect, it } from "vitest";
import {
  createSessionId,
  createRootTraceContext,
  SessionEventType,
  type SessionEvent,
} from "@pixcode/contracts";
import {
  conversationTopicFrameSchema,
  WIRE_FAULT_INVALID_PAYLOAD,
  isDeterministicContentFault,
} from "@pixcode/shared/pixcode-protocol-v4";
import { ProductProjection } from "../src/pixcode-protocol-v4/index.js";

/**
 * Closure Rule 13 (docs/v4-refactor/04-sync-and-recovery.md): The last level of the recovery ladder must be non-deniable.
 *
 * Before repair: `rows.window` is `z.array(conversationRowSchema)`, if one line cannot be read, the whole frame will be rejected
 * (`proto.frameAssemblyInvalidPayload`) → Deterministic content fails → Directly force snapshot → The same content is rejected again
 * → `fault.subscription.contentRejected`, the session cannot be opened permanently (2026-09-21 sess_4142de31).
 * After repair: Area B of snapshot is downgraded line by line, area A and deltas are still strict.
 *
 * These use cases are cross-version skewed **consumer** contracts, so they are written in the reserved test suite on the CLI side: schema by
 * Provided by `@pixcode/shared`, the CLI and both sides of the App share the same copy.
 */
function baseSnapshot() {
  const sessionId = createSessionId("row-degradation");
  const trace = createRootTraceContext({ sessionId });
  const projection = new ProductProjection(sessionId, "epoch");
  projection.applyEvent({
    id: "degradation-permission-event",
    sessionId,
    traceId: trace.traceId,
    sequenceNumber: 1,
    timestamp: new Date(),
    type: SessionEventType.PermissionRequested,
    payload: {
      approvalMode: "user-once",
      fullAccessSupported: true,
      requestId: "degradation-request",
      toolCallId: "bash",
      toolName: "Bash",
      riskLevel: "high",
      reason: "Dangerous command",
      input: { command: "rm -rf fixture" },
    },
  } as SessionEvent);
  // Do a JSON round trip, get the exact same original object as on the wire, and create skew on it.
  return JSON.parse(JSON.stringify(projection.getSnapshot())) as {
    rows: { window: Array<Record<string, unknown>>; totalCount: number; firstRowId: number | null };
  };
}

function frameWith(snapshot: unknown) {
  return {
    topic: "conversation/row-degradation",
    subscriptionId: "sub-1",
    fromSeq: 0,
    toSeq: 1,
    sentAt: 0,
    payload: { kind: "snapshot", snapshot },
  };
}

/** A newer sender than this one: a row type that this one does not have. This is the most likely source of skew. */
const UNKNOWN_KIND_ROW = {
  rowId: 9001,
  turnId: "turn-future",
  createdAt: 1_700_000_000_000,
  createdAtSeq: 9001,
  kind: "holographicPreview",
  payload: { anything: true },
};

/** The row type is known, but the required fields are absent (closed set enumeration additions and field renames will fall into this file). */
const SKEWED_TOOL_CALL_ROW = {
  rowId: 9002,
  turnId: "turn-future",
  createdAt: 1_700_000_000_001,
  createdAtSeq: 9002,
  kind: "toolCall",
  toolCallId: "future-call",
  // toolName, status, and inputText are all absent: there is no card to lose, and the entire frame must be rejected before repair.
};

describe("Area B of snapshot is downgraded row by row (closure rule 13)", () => {
  it("Unknown row type only degrades that row, the entire frame is delivered as usual", () => {
    const snapshot = baseSnapshot();
    const knownRowCount = snapshot.rows.window.length;
    snapshot.rows.window.push(UNKNOWN_KIND_ROW);
    const parsed = conversationTopicFrameSchema.parse(frameWith(snapshot));
    if (parsed.payload.kind !== "snapshot") throw new Error("Expected a snapshot payload");
    const rows = parsed.payload.snapshot.rows.window;
    expect(rows).toHaveLength(knownRowCount + 1);
    // The identity and position must be preserved as is: downgrading changes whether it can be rendered, not whether it exists or where it is ranked.
    expect(rows.at(-1)).toEqual({
      kind: "unreadable",
      rowId: 9001,
      turnId: "turn-future",
      createdAt: 1_700_000_000_000,
      createdAtSeq: 9001,
      sourceKind: "holographicPreview",
    });
    // Placeholder lines do not carry any unverifiable facts.
    expect(rows.at(-1)).not.toHaveProperty("payload");
  });

  it("Required field skew of known row type also only degrades that row", () => {
    const snapshot = baseSnapshot();
    snapshot.rows.window.push(SKEWED_TOOL_CALL_ROW);
    const parsed = conversationTopicFrameSchema.parse(frameWith(snapshot));
    if (parsed.payload.kind !== "snapshot") throw new Error("Expected a snapshot payload");
    const degraded = parsed.payload.snapshot.rows.window.at(-1);
    expect(degraded).toMatchObject({ kind: "unreadable", rowId: 9002 });
    // sourceKind retains the original self-reported type, and only during diagnosis can the "unknown type" and "known type but field skew" be distinguished.
    expect(degraded).toHaveProperty("sourceKind", "toolCall");
  });

  it("Legal rows are not affected, and count and cursor facts remain unchanged.", () => {
    const clean = baseSnapshot();
    const skewed = baseSnapshot();
    skewed.rows.window.push(UNKNOWN_KIND_ROW);
    const parsedClean = conversationTopicFrameSchema.parse(frameWith(clean));
    const parsedSkewed = conversationTopicFrameSchema.parse(frameWith(skewed));
    if (parsedClean.payload.kind !== "snapshot" || parsedSkewed.payload.kind !== "snapshot")
      throw new Error("Expected snapshot payloads");
    // The ordering of the union is part of the semantics: members are strictly first, and legal lines cannot be treated as placeholder lines.
    expect(parsedSkewed.payload.snapshot.rows.window.slice(0, -1)).toEqual(
      parsedClean.payload.snapshot.rows.window,
    );
    expect(parsedSkewed.payload.snapshot.rows.totalCount).toBe(skewed.rows.totalCount);
    expect(parsedSkewed.payload.snapshot.rows.firstRowId).toBe(skewed.rows.firstRowId);
  });

  it("Frames are still rejected even when the four fields of RowBase cannot be read.", () => {
    const snapshot = baseSnapshot();
    // Without rowId, the identity and sorting cannot be determined. Downgrading will turn "one less row" into "one misplaced screen" and must fail closed.
    snapshot.rows.window.push({ turnId: "turn-future", kind: "holographicPreview" });
    expect(() => conversationTopicFrameSchema.parse(frameWith(snapshot))).toThrow();
    expect(isDeterministicContentFault(WIRE_FAULT_INVALID_PAYLOAD)).toBe(true);
  });

  it("deltas does not downgrade: losing a line change will cause the projection and authority to diverge", () => {
    expect(() =>
      conversationTopicFrameSchema.parse({
        topic: "conversation/row-degradation",
        subscriptionId: "sub-1",
        fromSeq: 0,
        toSeq: 1,
        sentAt: 0,
        payload: { kind: "deltas", deltas: [{ op: "row.appended", row: UNKNOWN_KIND_ROW }] },
      }),
    ).toThrow();
  });
});
