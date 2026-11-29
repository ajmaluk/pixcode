import { useEffect, useMemo, useRef, useState } from "react";
import { isRemoteWorkspaceIdentity } from "@pixcode/shared";
import {
  MENTION_ITEMS_ERROR_CODES,
  slotScopeKey,
  type MentionItemsResult,
} from "@pixcode/shared/extension-host";
import { logger } from "@/logger.js";
import {
  composerCommandScope,
  selectComposerMentionEntries,
} from "@/extension-slots/domain/slotSelectors.js";
import {
  useExtensionSlotsState,
  useExtensionsService,
} from "@/extension-slots/adapters/useExtensionSlots.js";
import type { ComposerMentionGroup, ComposerMentionSlotProps } from "@/extension-slots/contract.js";

/** The most recent query issued for each entry. key = scope + query. */
interface IssuedQuery {
  key: string;
  seq: number;
}

/**
 * Grouping of composer.mention (docs/plugins/extension-host.md §16.6): one group per entry, candidates consisting of
 * IExtensionsService.provideMentionItems provides (command takes the extension command, tool takes the CLI).
 *
 * Timing (no cancellation planned):
 * - If the scope or query changes, a new query (seq + 1) is issued for this entry, which is recorded as the "most recent".
 * - When the results come back, only seq is still used from the latest one; earlier results are discarded if they arrive later.
 * - Continue to display the last used candidates when a new query is in progress; display loading when there are no results yet.
 * - The results are unclear when the panel is closed, and the same key is not resent. Reason: The first call of the tool will prompt approval in the session, and the approval card will replace the input box.
 *   The editor is out of focus, and the `@` panel is closed; if it is reopened, it will be resent. After rejecting or "allowing once", the approval will pop up again every time it is opened.
 *   Never see the results. Cost: When you enter the exact same query again, the last result will be displayed. If you enter another word, the query will be repeated.
 */
export function useComposerMentionSlot({
  workspacePath,
  workspaceIdentity,
  sessionId,
  query,
  enabled,
}: ComposerMentionSlotProps): ComposerMentionGroup[] {
  const service = useExtensionsService();
  const { table, snapshot, status } = useExtensionSlotsState(service, (state) => ({
    table: state.table,
    snapshot: state.snapshot,
    status: state.status,
  }));
  const workspace = useMemo(
    () => ({ workspacePath, ...(workspaceIdentity ? { workspaceIdentity } : {}) }),
    [workspacePath, workspaceIdentity],
  );
  const entries = useMemo(
    () => selectComposerMentionEntries({ table, snapshot, status }, { workspace, sessionId }),
    [table, snapshot, status, workspace, sessionId],
  );
  // The tool entry is called on the MCP connection of the session: a session is required (the draft is a warm-up session), and only in the local workspace
  // (The extension facade is in the local Host, and the session in the remote workspace is not in the local CLI).
  const toolAvailable = Boolean(sessionId) && !isRemoteWorkspaceIdentity(workspaceIdentity ?? "");
  const scope = useMemo(() => composerCommandScope(workspace, sessionId), [workspace, sessionId]);
  // The entries array is updated with each snapshot (dynamic value increment); the query only looks at the stable entry ID list to avoid repeated rechecking during streaming.
  const queryableIds = entries
    .filter((entry) => !entry.hostStopped && (entry.target.kind === "command" || toolAvailable))
    .map((entry) => entry.itemId)
    .join("\n");
  const [results, setResults] = useState<ReadonlyMap<string, MentionItemsResult>>(() => new Map());
  const issuedRef = useRef(new Map<string, IssuedQuery>());
  const seqRef = useRef(0);

  useEffect(() => {
    if (!service || !enabled || !queryableIds) return;
    const key = `${slotScopeKey(scope)}\n${query}`;
    for (const entry of queryableIds.split("\n")) {
      if (issuedRef.current.get(entry)?.key === key) continue;
      seqRef.current += 1;
      const seq = seqRef.current;
      issuedRef.current.set(entry, { key, seq });
      void service
        .provideMentionItems({ entry, query, scope, seq })
        .catch((error: unknown): MentionItemsResult => {
          logger.lifecycle.warn("[extension-slots] mention items failed", {
            entry,
            message: error instanceof Error ? error.message : String(error),
          });
          return { seq, status: "error", code: MENTION_ITEMS_ERROR_CODES.internal };
        })
        .then((result) => {
          if (issuedRef.current.get(entry)?.seq !== seq) {
            logger.debug("[extension-slots] stale mention result dropped", { entry, seq });
            return;
          }
          setResults((current) => new Map(current).set(entry, result));
        });
    }
  }, [enabled, query, queryableIds, scope, service]);

  return useMemo(() => {
    if (!enabled) return [];
    return entries.flatMap((entry): ComposerMentionGroup[] => {
      const base = {
        itemId: entry.itemId,
        pluginId: entry.pluginId,
        pluginName: entry.pluginName,
        title: entry.title,
      };
      if (entry.hostStopped) return [{ ...base, state: "stopped", items: [] }];
      if (entry.target.kind === "tool" && !toolAvailable) return [];
      const result = results.get(entry.itemId);
      if (!result) return [{ ...base, state: "loading", items: [] }];
      if (result.status === "unsupported") return [];
      if (result.status === "error") {
        return [{ ...base, state: "error", items: [], errorCode: result.code }];
      }
      return result.items.length > 0 ? [{ ...base, state: "ready", items: result.items }] : [];
    });
  }, [enabled, entries, results, toolAvailable]);
}
