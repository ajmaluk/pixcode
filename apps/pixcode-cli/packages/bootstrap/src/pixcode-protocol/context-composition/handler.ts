// CLI side handling of v4/conversation/contextComposition. Spec: apps/pixcode-cli/docs/design/v2/model/context-composition.md §3.3.
//
// existing-only: Returns null if the session is not in memory, and does not cold start or restore the session for queries.
// The revision number is read before the measurement: if there are changes during the measurement period, the later notification will have a larger revision number, and the consumer will discard the old result accordingly.
import {
  v4ConversationContextCompositionParamsSchema,
  v4ConversationContextCompositionResultSchema,
  type V4ConversationContextCompositionResult,
} from "@pixcode/shared/pixcode-protocol-v4";
import { parseParams, type PixCodeProtocolAgentServerContext } from "../server-types.js";
import { getContextCompositionTracker } from "./tracker.js";

export async function getConversationContextComposition(
  context: Pick<
    PixCodeProtocolAgentServerContext,
    "contextCompositionTracker" | "notify" | "sessions"
  >,
  rawParams: unknown,
): Promise<V4ConversationContextCompositionResult> {
  const params = parseParams(v4ConversationContextCompositionParamsSchema, rawParams);
  const record = context.sessions.get(params.sessionId);
  if (!record) return { composition: null };
  const revision = getContextCompositionTracker(context).revision(params.sessionId);
  const measurement = await record.app.runtime.getContextComposition({
    ...(params.modelSelection ? { modelSelection: params.modelSelection } : {}),
    traceContext: record.traceContext,
  });
  return v4ConversationContextCompositionResultSchema.parse({
    composition: measurement ? { sessionId: params.sessionId, revision, ...measurement } : null,
  });
}
