// Bug root cause (R3A-B-07): When ACK is lost, the remote ChannelClient dispose will first reject sendText in transit.
// ConversationComposer restores the submission text back to draft; at the same time, tab loses remoteSessionId,
// V4PaneConversationProvider returns null, and the entire SessionPane is uninstalled together with the composer.
// In the original implementation, the subscription of "clear composer after command is taken over authoritatively" only lives in the component closure and is lost when uninstalled;
// After reconnection, the new composer backfills the original text from the draft. When the authoritative projection arrives, no one is listening, and the text remains.
// When the user clicks Send again, a second attribution will occur.
//
// Fix: Handle the submission "reverted to draft, but the command has not yet been settled" to this module-level ledger, which will affect the registry.
// The subscription does not die with the component instance; any mounted composer will claim settlement from this module after backfilling the draft.
// The ledger only exists in renderer memory (same level as composerDraftRevision) and does not enter draft persistence or protocol.
// It also does not replay the command; it is only responsible for sending the authoritative conclusion given by the registry to the composer currently holding the text.
import {
  pendingCommandRegistry,
  type PendingCommandResolution,
} from "@/v4/pendingCommandRegistry.js";

export interface UnsettledComposerSubmission {
  commandId: string;
  /** The complete text frozen at the time of submission; the consumer confirms that the backfilled draft is still this submission and not a new input by the user. */
  text: string;
}

type SettledListener = (submission: UnsettledComposerSubmission) => void;

interface TrackedSubmission extends UnsettledComposerSubmission {
  settled: boolean;
  unsubscribe: () => void;
}

const trackedByScope = new Map<string, TrackedSubmission>();
const listenersByScope = new Map<string, Set<SettledListener>>();

function isAuthoritativeResolution(resolution: PendingCommandResolution): boolean {
  return resolution === "accepted" || resolution === "duplicate" || resolution === "authoritative";
}

function deliver(scopeKey: string, tracked: TrackedSubmission): void {
  const listeners = listenersByScope.get(scopeKey);
  if (!listeners || listeners.size === 0) return;
  // A settlement is only consumed once: it is removed from the ledger after being delivered to the currently mounted composer.
  trackedByScope.delete(scopeKey);
  const submission = { commandId: tracked.commandId, text: tracked.text };
  for (const listener of listeners) listener(submission);
}

/**
 * Register a submission that says "The text has been restored to draft, and the order is still awaiting authoritative conclusion."
 * Only the latest submission is retained in the same scope: if an earlier submission has not yet been settled, its body has been overwritten or consumed by the later submission.
 */
export function trackUnsettledComposerSubmission(
  scopeKey: string,
  submission: UnsettledComposerSubmission,
): void {
  trackedByScope.get(scopeKey)?.unsubscribe();
  const tracked: TrackedSubmission = {
    ...submission,
    settled: false,
    unsubscribe: () => undefined,
  };
  trackedByScope.set(scopeKey, tracked);
  tracked.unsubscribe = pendingCommandRegistry.subscribeResolution(
    submission.commandId,
    (resolution) => {
      if (trackedByScope.get(scopeKey) !== tracked) return;
      if (!isAuthoritativeResolution(resolution)) {
        // Explicit failure or discarded: The original text remains in draft; unknown will not generate a settlement notification.
        trackedByScope.delete(scopeKey);
        return;
      }
      tracked.settled = true;
      deliver(scopeKey, tracked);
    },
  );
}

/**
 * Called after composer backfills the draft: If the submission of the scope has been taken over by the authority, it will be delivered synchronously, otherwise it will wait for settlement.
 * Returns the unsubscription function; cancels when the component is uninstalled, and submissions in the ledger continue to wait for the next mount.
 */
export function subscribeComposerSubmissionSettled(
  scopeKey: string,
  listener: SettledListener,
): () => void {
  const listeners = listenersByScope.get(scopeKey) ?? new Set<SettledListener>();
  listeners.add(listener);
  listenersByScope.set(scopeKey, listeners);
  const tracked = trackedByScope.get(scopeKey);
  if (tracked?.settled) deliver(scopeKey, tracked);
  return () => {
    const current = listenersByScope.get(scopeKey);
    current?.delete(listener);
    if (current?.size === 0) listenersByScope.delete(scopeKey);
  };
}
