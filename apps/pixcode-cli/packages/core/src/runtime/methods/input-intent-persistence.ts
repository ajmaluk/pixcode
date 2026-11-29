import type { SessionStorePort, SessionId } from "@pixcode/contracts";
import type { TurnInputIntentMetadata } from "../deps.js";

/**
 * Assemble the runtime's protocol-independent parameters into complete input facts shared by transcript/ledger.
 *
 * If only text and a set of metadata are saved separately, the recovery end must infer delivery,
 * Steer and dispatch can easily cause live projection and cold snapshot to appear in different states. here at
 * The admission/drain boundary is solidified once, and subsequent consumers can only read it and cannot re-guess it.
 */
export function buildPersistedConversationInputIntent(
  text: string,
  intent: TurnInputIntentMetadata | undefined,
  dispatchState: "queued" | "drained",
): Record<string, unknown> | undefined {
  if (!intent) return undefined;

  const steer = intent.fallbackReasonCode
    ? { state: "fellBack", reasonCode: intent.fallbackReasonCode }
    : intent.admittedDelivery === "guide"
      ? { state: dispatchState === "drained" ? "guided" : "steering" }
      : { state: "notRequested" };

  return {
    ...(intent.inputOrigin ? { inputOrigin: intent.inputOrigin } : {}),
    ...(intent.conversationQuotes ? { conversationQuotes: intent.conversationQuotes } : {}),
    ...(intent.botGroupSource ? { botGroupSource: intent.botGroupSource } : {}),
    sourceCommandId: intent.sourceCommandId,
    queueItemId: intent.queueItemId,
    clientId: intent.clientId,
    kind: intent.kind,
    // goal of message text can be `/goal ...` display copy;admission Already held runtime
    // Parsed canonical objective, persistence must use it first to ensure live/cold equivalence.
    text: intent.text ?? text,
    attachments: intent.attachmentRefs ?? [],
    ...(intent.modelSelection ? { modelSelection: intent.modelSelection } : {}),
    ...(intent.mode ? { mode: intent.mode } : {}),
    ...(intent.planEnabled !== undefined ? { planEnabled: intent.planEnabled } : {}),
    ...(intent.genUiContext !== undefined ? { genUiContext: intent.genUiContext } : {}),
    ...(intent.sharedContextRefs ? { sharedContextRefs: intent.sharedContextRefs } : {}),
    delivery: {
      requested: intent.requestedDelivery,
      admitted: intent.admittedDelivery,
      ...(intent.fallbackReasonCode ? { fallbackReasonCode: intent.fallbackReasonCode } : {}),
    },
    order: {
      admissionSeq: intent.admissionSeq,
      ...(intent.queuePosition !== undefined ? { queuePosition: intent.queuePosition } : {}),
    },
    steer,
    dispatch: { state: dispatchState },
    admittedAt: intent.admittedAt,
    ...(intent.highspeed ? { highspeed: intent.highspeed } : {}),
    ...(intent.provenance ? { provenance: intent.provenance } : {}),
    ...(intent.source ? { source: intent.source } : {}),
  };
}

/** Tighten group task authorization before tool execution; normal text cannot change this trusted metadata tag. */
export async function ensureGroupTaskPermissionScope(
  store: SessionStorePort | undefined,
  sessionId: SessionId,
  intent: TurnInputIntentMetadata | undefined,
): Promise<void> {
  if (!intent?.botGroupSource) return;
  if (!store) throw new Error("Group task permission scope requires persistence");
  const session = await store.getSession(sessionId);
  if (!session) throw new Error("Group task permission scope requires a persisted session");
  if (session.permission?.scope === "session") return;
  await store.updateSession({
    id: sessionId,
    permission: { version: 1, scope: "session", mode: "build" },
  });
}

/** Only propagates along the causal trace of the current execution, not inferred from the last user of the session. */
export const TELEMETRY_INPUT_ORIGIN_ATTRIBUTE = "telemetry.inputOrigin";
export function telemetryInputOrigin(
  intent: TurnInputIntentMetadata | undefined,
  attributes?: Record<string, string | number | boolean>,
): "desktop" | "mobile" | undefined {
  const value = intent?.inputOrigin ?? attributes?.[TELEMETRY_INPUT_ORIGIN_ATTRIBUTE];
  return value === "desktop" || value === "mobile" ? value : undefined;
}
export function backgroundBatchTelemetryAttributes(
  traces: readonly { attributes?: Record<string, string | number | boolean> }[],
): Record<string, string | number | boolean> {
  const origins = traces.map((trace) => telemetryInputOrigin(undefined, trace.attributes));
  const origin = origins[0];
  return {
    ...traces[0]?.attributes,
    [TELEMETRY_INPUT_ORIGIN_ATTRIBUTE]:
      // Only one background round is generated in the same batch; as long as it contains mobile phone triggers, the mobile is retained to prevent the batch from swallowing up remote control statistics.
      origins.includes("mobile")
        ? "mobile"
        : origin && origins.every((value) => value === origin)
          ? origin
          : "unknown",
  };
}

/** The acceptance ledger is the only source; the running round number will change due to restart/rollback and cannot be used as the message sequence number. */
export async function readFirstMessageAttribution(
  store: SessionStorePort | undefined,
  sessionID: SessionId,
  inputId: string | undefined,
  turnNumber: number,
): Promise<boolean | undefined> {
  if (!store?.getSessionInputById || !inputId) return undefined;
  // Only read the current admission record by primary key to avoid scanning and decoding the entire session input for each message.
  const input = await store.getSessionInputById(inputId);
  if (!input || input.sessionID !== sessionID) return undefined;
  if (input.admittedSequence > 0) return false;
  // The old session may only have the admission record of the new version; the first record after migration cannot be mistakenly reported as the first record of the session.
  // Both the persistent admission sequence number and the run turnNumber start from 0, and the latter is only used to exclude old history.
  return input.admittedSequence === 0 && turnNumber === 0 ? true : undefined;
}
