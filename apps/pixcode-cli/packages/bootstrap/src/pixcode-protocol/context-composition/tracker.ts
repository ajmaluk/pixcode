// context constitutes the unique owner of the revision number. Spec: apps/pixcode-cli/docs/design/v2/model/context-composition.md §3.4.
//
// The runtime calls the listener synchronously at the change point; here it is merged by session: multiple changes in the same event loop only increase the revision number by one.
// Only send one notification (queueMicrotask, no timer). The revision number is incremented by one when it is changed for the first time, and queries arriving in the same round
// What is read is the new value, and subsequent notifications will not trigger an extra pull.
// The revision number survives with the CLI process and is not reset during runtime reconstruction (cold recovery); it restarts from 0 after the CLI process is restarted.
import {
  V4_NOTIFICATIONS,
  v4ConversationContextCompositionChangedSchema,
  type ContextCompositionChangedEvent,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { AgentRuntime } from "@pixcode/core";
import type { PixCodeProtocolAgentServerContext } from "../server-types.js";

export class ContextCompositionRevisionTracker {
  private readonly revisions = new Map<string, number>();
  private readonly pending = new Set<string>();

  constructor(private readonly emit: (event: ContextCompositionChangedEvent) => void) {}

  /** Current revision number; 0 for sessions that have never changed. */
  revision(sessionId: string): number {
    return this.revisions.get(sessionId) ?? 0;
  }

  markChanged(sessionId: string): void {
    if (this.pending.has(sessionId)) return;
    this.pending.add(sessionId);
    this.revisions.set(sessionId, this.revision(sessionId) + 1);
    queueMicrotask(() => {
      this.pending.delete(sessionId);
      this.emit(
        v4ConversationContextCompositionChangedSchema.parse({
          sessionId,
          revision: this.revision(sessionId),
        }),
      );
    });
  }
}

/** Each protocol server has a copy of the tracker, which is hung on the context and survives the reconstruction of cross-session records. */
export function getContextCompositionTracker(
  context: Pick<PixCodeProtocolAgentServerContext, "contextCompositionTracker" | "notify">,
): ContextCompositionRevisionTracker {
  context.contextCompositionTracker ??= new ContextCompositionRevisionTracker((params) =>
    context.notify({ method: V4_NOTIFICATIONS.conversationContextCompositionChanged, params }),
  );
  return context.contextCompositionTracker;
}

/** Wiring when session record is created: composition change of runtime → tracker. Return the unsubscribe function. */
export function subscribeSessionContextComposition(
  context: Pick<PixCodeProtocolAgentServerContext, "contextCompositionTracker" | "notify">,
  sessionId: string,
  runtime: Partial<Pick<AgentRuntime, "subscribeContextCompositionChanged">> | undefined,
): () => void {
  // The test stub's runtime may not have this method (`as never`), and its absence means it will not be wired.
  if (typeof runtime?.subscribeContextCompositionChanged !== "function") return () => {};
  const tracker = getContextCompositionTracker(context);
  return runtime.subscribeContextCompositionChanged(() => tracker.markChanged(sessionId));
}
