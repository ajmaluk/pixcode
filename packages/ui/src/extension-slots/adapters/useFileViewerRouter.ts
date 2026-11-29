import { useCallback, useEffect, useMemo } from "react";
import { getPathLeaf } from "@/lib/path.js";
import { logger } from "@/logger.js";
import { getExtensionSlotsStore } from "@/extension-slots/app/extensionSlotsStore.js";
import { useExtensionsService } from "@/extension-slots/adapters/useExtensionSlots.js";
import { selectFileViewer } from "@/extension-slots/domain/slotSelectors.js";
import type { FileViewerRouter } from "@/extension-slots/contract.js";

/** Deduplication key for conflict logs: Each static table (rev) records the same group of plug-ins only once. */
const loggedConflicts = new Set<string>();

/**
 * The search entry of file.viewer (docs/plugins/extension-host.md §16.5) is called by the route to open the file.
 * Do not subscribe to rendering: the caller is an App-level panel hook, and the contribution table increment (up to 2 times per second during streaming) cannot make it re-render.
 * Therefore, the latest copy of the store is read when calling; the subscription (retain) is maintained during the mount, so that the store has data.
 * When there is no extended facade (Web, mobile phone remote control), null is always returned.
 */
export function useFileViewerRouter({
  workspacePath,
  workspaceIdentity,
}: {
  workspacePath: string;
  workspaceIdentity?: string;
}): FileViewerRouter {
  const service = useExtensionsService();
  const entry = useMemo(() => (service ? getExtensionSlotsStore(service) : null), [service]);
  useEffect(() => entry?.retain(), [entry]);
  return useCallback(
    (path: string) => {
      if (!entry) return null;
      const sources = entry.store.getState();
      const workspace = {
        workspacePath,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
      };
      const match = selectFileViewer(sources, getPathLeaf(path), workspace);
      if (!match) return null;
      if (match.others.length > 0) {
        const key = `${sources.table?.rev ?? 0}:${[match.route.pluginId, ...match.others].join(",")}`;
        if (!loggedConflicts.has(key)) {
          loggedConflicts.add(key);
          logger.lifecycle.warn("[extension-slots] file viewer conflict", {
            path,
            winner: match.route.pluginId,
            others: match.others,
          });
        }
      }
      return match.route;
    },
    [entry, workspaceIdentity, workspacePath],
  );
}
