// Editor identity (docs/ui/composer-edit-mode.md "lock ownership"): editorId exists in sessionStorage and will be used after refreshing;
// The browser "copy tab" will copy sessionStorage together. Two online pages may share the same id, and the copied page will
// The lock being edited on the original page is released as its own legacy lock. Each page holds a Web Lock with the same name during the life cycle: if you fail to apply, it will be explained.
// Another online page is in use, please change your ID and apply again. The lock is automatically released as the page is unloaded, and no timeout is required.
import { useSyncExternalStore } from "react";
import { logger } from "@/logger.js";
import { getV4EditorId, regenerateV4EditorId } from "@/v4/commandFactory.js";

interface EditorIdentity {
  editorId: string;
  /** It has been confirmed that no other online page uses this id; no lock command will be issued before confirmation, and legacy locks will not be automatically released. */
  confirmed: boolean;
}

const listeners = new Set<() => void>();
let identity: EditorIdentity | null = null;
let ready: Promise<string> | null = null;

function publish(next: EditorIdentity) {
  identity = next;
  for (const listener of listeners) listener();
}

/** Hold the Web Lock named by editorId until the page is unloaded; returned false if occupied. */
function holdEditorLock(locks: LockManager, editorId: string): Promise<boolean> {
  return new Promise((acquired) => {
    void locks
      .request(`pixcode-v4-editor:${editorId}`, { ifAvailable: true }, (lock) => {
        acquired(lock !== null);
        // Returning an unended Promise: the lock is held until the page is unloaded.
        return lock ? new Promise<never>(() => {}) : undefined;
      })
      .catch((error: unknown) => {
        logger.warn(
          "[v4-composer-edit] Editor identity lock application failed, the current editorId will be used.",
          error,
        );
        acquired(true);
      });
  });
}

async function confirmEditorIdentity(): Promise<string> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  let editorId = getV4EditorId();
  if (locks) {
    while (!(await holdEditorLock(locks, editorId))) {
      const previous = editorId;
      editorId = regenerateV4EditorId();
      logger.info(
        "[v4-composer-edit] editorId has been used by another online page, change to new id",
        {
          previous,
          editorId,
        },
      );
    }
  }
  publish({ editorId, confirmed: true });
  return editorId;
}

/** The editorId of this page after confirmation; multiple calls share the same confirmation. */
export function ensureEditorIdentity(): Promise<string> {
  ready ??= confirmEditorIdentity();
  return ready;
}

function getIdentity(): EditorIdentity {
  identity ??= { editorId: getV4EditorId(), confirmed: false };
  return identity;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  void ensureEditorIdentity();
  return () => listeners.delete(listener);
}

export function useEditorIdentity(): EditorIdentity {
  return useSyncExternalStore(subscribe, getIdentity, getIdentity);
}
