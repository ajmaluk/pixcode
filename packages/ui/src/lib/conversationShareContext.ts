const SHARE_CONTEXT_BLOCK_PATTERN =
  /(?:\n\n)?# pixcode-share-context:\n```pixcode-share-context\n([\s\S]*?)\n```\s*$/u;

export interface ConversationShareContextReference {
  contextId: string;
  shareUrl: string;
}

/**
 * Retrieve the share handover context that is still attachable from the session snapshot.
 *
 * Deliberately only eat snapshot (does not accept independent parameters): This line was broken once - composer originally read a parallel
 * sharedContextImport prop, but SessionPane is never passed, so the first message never carries sharedContextRefs.
 * On the CLI side, pending→reserved→attached cannot move forward, and the model cannot get the shared content (the read-only block at the top is displayed as usual,
 * So it cannot be seen with the naked eye). Snapshot is something that composer must get, and it can be deduced from it that it is impossible to miss the connection again.
 *
 * legacy shape (title only, no contextId) returns null: cannot be constructed without contextId
 * SharedContextRefs, attach is out of the question.
 */
export function resolveAttachableShareContext(
  sharedContextImport:
    | { contextId: string; title: string; shareUrl: string; status: string }
    | { title: string }
    | null
    | undefined,
): { contextId: string; title: string; shareUrl: string; status: string } | null {
  if (!sharedContextImport || !("contextId" in sharedContextImport)) return null;
  return sharedContextImport.status === "discarded" ? null : sharedContextImport;
}

function isReference(value: unknown): value is ConversationShareContextReference {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  if (Object.keys(candidate).some((key) => key !== "contextId" && key !== "shareUrl")) return false;
  if (typeof candidate.contextId !== "string" || typeof candidate.shareUrl !== "string")
    return false;
  try {
    const url = new URL(candidate.shareUrl);
    return /^\/cn\/share\/[^/]+$/u.test(url.pathname) && !url.search && !url.hash;
  } catch {
    return false;
  }
}

/**
 * Strip any possible share URL tail blocks from historical messages from the visible text.
 *
 * This block is no longer produced: it is purely self-produced and sold by renderer (there are no consumers in CLI/shared), and its only function is
 * It drives a chip that has been cut off, but the price is to stuff the share URL into the text sent to the model. The write side has been removed, here
 * Only the reading end is retained to prevent messages sent between "wiring repair and chip deletion" from displaying bare markup as text.
 */
export function parseConversationShareContext(text: string): {
  visibleContent: string;
  reference: ConversationShareContextReference | null;
} {
  const match = text.match(SHARE_CONTEXT_BLOCK_PATTERN);
  if (!match) return { visibleContent: text, reference: null };
  try {
    const parsed: unknown = JSON.parse(match[1] ?? "");
    return isReference(parsed)
      ? { visibleContent: text.slice(0, match.index).trimEnd(), reference: parsed }
      : { visibleContent: text, reference: null };
  } catch {
    return { visibleContent: text, reference: null };
  }
}
