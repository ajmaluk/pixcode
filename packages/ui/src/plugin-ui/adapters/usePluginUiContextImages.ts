import { useEffect, useRef, useState } from "react";
import type { PluginUiModelContext } from "../domain/pluginUiModelContext.js";
import { buildPluginUiImageFileName } from "../domain/pluginUiImageBlocks.js";

export interface ContextImageAttachmentsPort {
  addAttachmentFiles(files: File[]): string[];
  removeAttachment(id: string): void;
}

/**
 * The semantics of withdrawing attachments are differentiated by caller, and the plug-in context maintains the original behavior:
 * - removeStrategy "current": use the current removeAttachment when canceling (original semantics of third-party plug-in context: withdraw in the new scope after switching the session,
 *   The attachments of the old session remain in the old scope and are still in the old scope when switching back); "attached": Use removeAttachment at the moment of attachment (web page element chip:
 *   When switching sessions, remove the screenshots in the old scope and reattach one with the entry when switching back).
 */
export interface ContextImageAttachmentsOptions<T> {
  toFiles: (context: T) => File[];
  removeStrategy: "current" | "attached";
}

interface MaterializedContext<T> {
  context: T;
  ids: string[];
  /** removeAttachment at the moment of attachment (used when removeStrategy "attached") */
  remove: (id: string) => void;
}

/**
 * Materialize the image with the context entry into a composer image attachment (same pre-upload link as pasting the screenshot), and the plug-in context is shared with the web element chip.
 * The attachment id of each context is recorded here: a new object with the same id (overridden again by updateModelContext / chip) or when the entry is removed,
 * Old attachments will be removed together; after sending, the attachments will be cleaned by composer itself according to the frozen id. The undo here is no-op for the cleaned id.
 * When the attachment is full, addAttachmentFiles will prompt itself and return [], and the entry will only have text as usual.
 */
export function useContextImageAttachments<T extends { id: string }>(
  contexts: readonly T[],
  port: ContextImageAttachmentsPort,
  options: ContextImageAttachmentsOptions<T>,
): ReadonlySet<string> {
  const materialized = useRef(new Map<string, MaterializedContext<T>>());
  /** The attachment id managed here: the caller can display it only on the entry (for example, the web page element reference does not repeat the thumbnail in the attachment line) */
  const [managedIds, setManagedIds] = useState<ReadonlySet<string>>(() => new Set());
  const portRef = useRef(port);
  portRef.current = port;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  useEffect(() => {
    const { toFiles, removeStrategy } = optionsRef.current;
    const release = (entry: MaterializedContext<T>) => {
      const remove =
        removeStrategy === "attached" ? entry.remove : portRef.current.removeAttachment;
      for (const id of entry.ids) {
        remove(id);
      }
    };
    const seen = new Set<string>();
    for (const context of contexts) {
      seen.add(context.id);
      const existing = materialized.current.get(context.id);
      if (existing?.context === context) continue;
      if (existing) {
        release(existing);
        materialized.current.delete(context.id);
      }
      const files = toFiles(context);
      if (files.length === 0) continue;
      materialized.current.set(context.id, {
        context,
        ids: portRef.current.addAttachmentFiles(files),
        remove: portRef.current.removeAttachment,
      });
    }
    for (const [id, entry] of materialized.current) {
      if (seen.has(id)) continue;
      release(entry);
      materialized.current.delete(id);
    }
    const ids = new Set([...materialized.current.values()].flatMap((entry) => entry.ids));
    setManagedIds((current) =>
      current.size === ids.size && [...ids].every((id) => current.has(id)) ? current : ids,
    );
  }, [contexts]);
  // Bugfix (!3450 CR-01): Mapping only lives in this ref. When composer is uninstalled (turn off split screen, etc.) and then hung back in the same session, the mapping is empty.
  // If the entry is still there, another screenshot will be added; if the entry is deleted later, only the new one will be removed, and the old screenshot will remain in the attachment and will be sent out in the next round.
  // "attached" attachments are managed here. When uninstalling, they will be removed and the mapping will be cleared. When remounted, they will be re-attached according to the entry. There will always be one attachment.
  // "current" (third-party plug-in) maintains its original semantics.
  useEffect(() => {
    const entries = materialized.current;
    return () => {
      if (optionsRef.current.removeStrategy !== "attached") return;
      for (const entry of entries.values()) {
        for (const id of entry.ids) entry.remove(id);
      }
      entries.clear();
    };
  }, []);
  return managedIds;
}

function decodeBase64(dataBase64: string): ArrayBuffer {
  const binary = atob(dataBase64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return buffer;
}

function pluginUiContextImageFiles(context: PluginUiModelContext): File[] {
  return (context.images ?? []).map(
    (image, index) =>
      new File(
        [decodeBase64(image.dataBase64)],
        buildPluginUiImageFileName(context.pluginId, index, image.mimeType),
        { type: image.mimeType },
      ),
  );
}

const PLUGIN_UI_CONTEXT_IMAGE_OPTIONS: ContextImageAttachmentsOptions<PluginUiModelContext> = {
  toFiles: pluginUiContextImageFiles,
  // Third-party plug-in contexts retain the same pre-implementation semantics: use the current undo function.
  removeStrategy: "current",
};

/** The image block in the plug-in context → The image attachment under the name of this context will be sent with the next round. */
export function usePluginUiContextImages(
  contexts: readonly PluginUiModelContext[],
  port: ContextImageAttachmentsPort,
): void {
  useContextImageAttachments(contexts, port, PLUGIN_UI_CONTEXT_IMAGE_OPTIONS);
}
