import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  WEB_ELEMENT_CONTEXT_ADD_TO_CHAT_EVENT,
  WEB_ELEMENT_CONTEXT_REMOVE_FROM_CHAT_EVENT,
  WEB_ELEMENT_CONTEXT_UPDATE_ONLY,
  dispatchWebElementContextsRemoved,
  createWebElementContextId,
  getWebElementContextWorkspaceKey,
  isWebElementContextAddToChatEvent,
  isWebElementContextPayload,
  isWebElementContextRemoveFromChatEvent,
  type WebElementContextComposerAttachment,
} from "@/lib/webElementContext.js";
import { isComposerEditScopeId } from "@/composer-edit-mode/contract.js";

interface WebElementContextRemovePayload {
  id: string;
  workspacePath: string;
  workspaceIdentity?: string;
}

export interface UseWebElementContextsOptions {
  workspacePath: string;
  workspaceIdentity?: string;
  listenAddToChatEvents?: boolean;
  scopeId?: string | null;
}

export interface UseWebElementContextsResult {
  contexts: readonly WebElementContextComposerAttachment[];
  hasContexts: boolean;
  removeContext: (id: string) => void;
  clearContexts: () => void;
  /** The user deletes in the input box (the browser will be notified to uncheck) */
  removeContextByUser: (id: string) => void;
  clearContextsByUser: () => void;
  /** Clear after the message is sent (notify the browser to forget these references) */
  removeSentContexts: (ids: string[]) => void;
}

function isRemovePayload(payload: unknown): payload is WebElementContextRemovePayload {
  const candidate = payload as WebElementContextRemovePayload;
  return (
    typeof payload === "object" &&
    payload !== null &&
    typeof candidate.id === "string" &&
    candidate.id.length > 0 &&
    typeof candidate.workspacePath === "string" &&
    candidate.workspacePath.length > 0 &&
    (candidate.workspaceIdentity === undefined || typeof candidate.workspaceIdentity === "string")
  );
}

function toComposerAttachment(
  payload: Parameters<typeof isWebElementContextPayload>[0],
): Omit<WebElementContextComposerAttachment, "ordinal"> | null {
  if (!isWebElementContextPayload(payload)) {
    return null;
  }
  return {
    ...payload,
    id: payload.id ?? createWebElementContextId(),
  };
}

// Cache the unsent web page element context according to the composer draft scope; switch back to the original state after switching tasks or entering/exiting the editing state.
const scopedWebElementContexts = new Map<string, readonly WebElementContextComposerAttachment[]>();

function webElementScopeKey(workspaceKey: string, scopeId: string | null) {
  return `${workspaceKey}\0${scopeId ?? ""}`;
}

/** Before entering the editing state, preset the web element context of the message to be edited for the edit scope. */
export function seedWebElementContextsForScope(
  workspacePath: string,
  workspaceIdentity: string | undefined,
  scopeId: string,
  contexts: readonly WebElementContextComposerAttachment[],
) {
  const key = webElementScopeKey(
    getWebElementContextWorkspaceKey(workspacePath, workspaceIdentity),
    scopeId,
  );
  if (contexts.length > 0) scopedWebElementContexts.set(key, [...contexts]);
  else scopedWebElementContexts.delete(key);
}

/**
 * Reason for repair: Previously, the prompt word was compiled into `## Element N` according to the position when it was sent, and the screenshot was named element-N.png according to the position when added.
 * If the front chip is deleted and the two are misaligned, the model will align the screenshot to other elements. Change to a stable number assigned when joining, shared by both parties.
 */
function withOrdinal(
  items: readonly WebElementContextComposerAttachment[],
  attachment: Omit<WebElementContextComposerAttachment, "ordinal">,
): readonly WebElementContextComposerAttachment[] {
  const existing = items.find((item) => item.id === attachment.id);
  if (existing) {
    return items.map((item) =>
      item.id === attachment.id ? { ...attachment, ordinal: existing.ordinal } : item,
    );
  }
  const ordinal = items.reduce((max, item) => Math.max(max, item.ordinal), 0) + 1;
  return [...items, { ...attachment, ordinal }];
}

export function useWebElementContexts({
  workspacePath,
  workspaceIdentity,
  listenAddToChatEvents = true,
  scopeId = null,
}: UseWebElementContextsOptions): UseWebElementContextsResult {
  const [contexts, setContexts] = useState<readonly WebElementContextComposerAttachment[]>([]);
  const workspaceKey = getWebElementContextWorkspaceKey(workspacePath, workspaceIdentity);
  const scopeKey = webElementScopeKey(workspaceKey, scopeId);
  const contextsRef = useRef(contexts);
  contextsRef.current = contexts;
  const scopeKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const previousKey = scopeKeyRef.current;
    if (previousKey === scopeKey) return;
    if (previousKey !== null) {
      // The edit scope in the composer editing state is discarded after use and is not cached.
      if (contextsRef.current.length > 0 && !isComposerEditScopeId(previousKey))
        scopedWebElementContexts.set(previousKey, contextsRef.current);
      else scopedWebElementContexts.delete(previousKey);
    }
    scopeKeyRef.current = scopeKey;
    const restored = scopedWebElementContexts.get(scopeKey) ?? [];
    scopedWebElementContexts.delete(scopeKey);
    setContexts(restored);
  }, [scopeKey]);
  useEffect(
    () => () => {
      // Retains the unsent context of the current scope when composer uninstalls (turns off split screen, etc.).
      const key = scopeKeyRef.current;
      if (key !== null && contextsRef.current.length > 0 && !isComposerEditScopeId(key))
        scopedWebElementContexts.set(key, contextsRef.current);
    },
    [],
  );

  const removeContext = useCallback((id: string) => {
    setContexts((items) => items.filter((item) => item.id !== id));
  }, []);

  const clearContexts = useCallback(() => {
    setContexts([]);
  }, []);

  useEffect(() => {
    if (!listenAddToChatEvents || typeof window === "undefined") {
      return;
    }

    const handleAdd = (event: Event) => {
      if (!isWebElementContextAddToChatEvent(event)) {
        return;
      }
      const updateOnly =
        (event.detail as unknown as Record<string, unknown>)[WEB_ELEMENT_CONTEXT_UPDATE_ONLY] ===
        true;
      const { [WEB_ELEMENT_CONTEXT_UPDATE_ONLY]: _marker, ...detail } =
        event.detail as unknown as Record<string, unknown>;
      const attachment = toComposerAttachment(detail as unknown as typeof event.detail);
      if (!attachment) {
        return;
      }
      // Updates such as screenshots only apply to existing references with the same id in this input box (!3450 SG-04):
      // I cut the session before returning the screenshot. The input box of the new session does not have this entry and cannot be accepted as a new reference.
      if (updateOnly && !contextsRef.current.some((item) => item.id === attachment.id)) {
        return;
      }
      const eventWorkspaceKey = getWebElementContextWorkspaceKey(
        attachment.workspacePath,
        attachment.workspaceIdentity,
      );
      if (eventWorkspaceKey !== workspaceKey) {
        return;
      }
      event.preventDefault();
      setContexts((items) => withOrdinal(items, attachment));
    };

    const handleRemove = (event: Event) => {
      if (!isWebElementContextRemoveFromChatEvent(event)) {
        return;
      }
      if (!isRemovePayload(event.detail)) {
        return;
      }
      const eventWorkspaceKey = getWebElementContextWorkspaceKey(
        event.detail.workspacePath,
        event.detail.workspaceIdentity,
      );
      if (eventWorkspaceKey !== workspaceKey) {
        return;
      }
      event.preventDefault();
      removeContext(event.detail.id);
    };

    window.addEventListener(WEB_ELEMENT_CONTEXT_ADD_TO_CHAT_EVENT, handleAdd);
    window.addEventListener(WEB_ELEMENT_CONTEXT_REMOVE_FROM_CHAT_EVENT, handleRemove);
    return () => {
      window.removeEventListener(WEB_ELEMENT_CONTEXT_ADD_TO_CHAT_EVENT, handleAdd);
      window.removeEventListener(WEB_ELEMENT_CONTEXT_REMOVE_FROM_CHAT_EVENT, handleRemove);
    };
  }, [listenAddToChatEvents, removeContext, workspaceKey]);

  // User deletes quote in input box/sends with message: tells browser (design tool will uncheck or forget quote accordingly).
  // The browser request to withdraw (handleRemove) does not go here to avoid triggering back and forth.
  const broadcastRemoved = useCallback(
    (ids: string[], reason: "user" | "sent") =>
      dispatchWebElementContextsRemoved({
        ids,
        reason,
        workspacePath,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
      }),
    [workspaceIdentity, workspacePath],
  );
  const removeContextByUser = useCallback(
    (id: string) => {
      removeContext(id);
      broadcastRemoved([id], "user");
    },
    [broadcastRemoved, removeContext],
  );
  const clearContextsByUser = useCallback(() => {
    broadcastRemoved(
      contextsRef.current.map((item) => item.id),
      "user",
    );
    clearContexts();
  }, [broadcastRemoved, clearContexts]);
  const removeSentContexts = useCallback(
    (ids: string[]) => {
      for (const id of ids) removeContext(id);
      broadcastRemoved(ids, "sent");
    },
    [broadcastRemoved, removeContext],
  );

  return useMemo(
    () => ({
      contexts,
      hasContexts: contexts.length > 0,
      removeContext,
      clearContexts,
      removeContextByUser,
      clearContextsByUser,
      removeSentContexts,
    }),
    [
      clearContexts,
      clearContextsByUser,
      contexts,
      removeContext,
      removeContextByUser,
      removeSentContexts,
    ],
  );
}
