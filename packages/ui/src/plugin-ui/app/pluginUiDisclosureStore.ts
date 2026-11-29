/**
 * The user manually pins/collapses the plug-in card (renderer view state, not persisted).
 * The key is sessionKey + toolCallId; true = fixed and permanent (does not enter the folding area), false = collapses (enters the folding area), and is not recorded according to the default rules
 * (Forced permanent/automatically expanded in the last three rounds). Resource-level `showInline` is also written to true when the handle arrives (only when not manually logged).
 */
const pinsBySession = new Map<string, ReadonlyMap<string, boolean>>();
const emptyPins: ReadonlyMap<string, boolean> = new Map();
const listeners = new Set<() => void>();

export function getPluginUiManualPin(sessionKey: string, toolCallId: string): boolean | undefined {
  return getPluginUiDisclosureSnapshot(sessionKey).get(toolCallId);
}

export function setPluginUiManualPin(
  sessionKey: string,
  toolCallId: string,
  pinned: boolean | undefined,
): void {
  const previous = getPluginUiDisclosureSnapshot(sessionKey);
  if (previous.get(toolCallId) === pinned) return;
  const next = new Map(previous);
  if (pinned === undefined) next.delete(toolCallId);
  else next.set(toolCallId, pinned);
  if (next.size === 0) pinsBySession.delete(sessionKey);
  else pinsBySession.set(sessionKey, next);
  for (const listener of listeners) listener();
}

/** The original global version propagates the fixed operations of other sessions to the current timeline; the snapshot only changes with the session it belongs to. */
export function getPluginUiDisclosureSnapshot(sessionKey: string): ReadonlyMap<string, boolean> {
  return pinsBySession.get(sessionKey) ?? emptyPins;
}

export function subscribePluginUiDisclosure(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** For testing: clear all records. */
export function resetPluginUiDisclosureForTest(): void {
  pinsBySession.clear();
  listeners.clear();
}
