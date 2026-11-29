import type {
  ConversationSharePreflightResult,
  ConversationShareTurnPreflightResult,
} from "@/conversation-share-interaction/contract.js";
import type { ConversationRow } from "@pixcode/shared/pixcode-protocol-v4";
import { logger } from "@/logger.js";
import {
  getConversationShareErrorDetails,
  resolveConversationShareFallbackIssueCode,
} from "@/lib/conversationShareError.js";
import {
  buildConversationSharePreflightCacheEntries,
  conversationShareTurnFingerprint,
} from "@/conversation-share-interaction/conversationSharePreflightCache.js";

type PreflightMeta = Pick<
  ConversationSharePreflightResult,
  "revision" | "logEpoch" | "capabilitiesFingerprint" | "supportedArtifactTypes" | "ttlOptions"
>;

/** Responses are only submitted to the cache held by the SessionPane; request generation is still bound by both scheduler and isCurrent. */
export function createConversationSharePreflightResponseHandlers({
  sessionId,
  workspacePath,
  workspaceIdentity,
  remoteSessionId,
  missingProductTurnIds,
  requestRows,
  selectedShareTurnFingerprints,
  sharePreflightCacheRef,
  sharePreflightMetaRef,
  sharePreflightCacheKey,
  isCurrent,
  onUpdated,
}: {
  sessionId: string;
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string | null;
  missingProductTurnIds: readonly string[];
  requestRows: readonly ConversationRow[];
  selectedShareTurnFingerprints: ReadonlyMap<string, string>;
  sharePreflightCacheRef: {
    current: Map<string, ConversationShareTurnPreflightResult>;
  };
  sharePreflightMetaRef: { current: PreflightMeta };
  sharePreflightCacheKey: (productTurnId: string) => string;
  isCurrent: () => boolean;
  onUpdated: () => void;
}): {
  onResolved: (result: ConversationSharePreflightResult) => void;
  onRejected: (error: unknown) => void;
  onError: (error: unknown) => void;
} {
  return {
    onResolved: (result) => {
      if (!isCurrent()) return;
      // Root cause of the bug: The host process under dev does not restart with services reconstruction, and the old host returns no results.
      // turnResults, direct .map will throw an exception and be reported as "server-side preflight failure" by the downstream catch.
      // The demolition logic for splitting entries is contained in the helper, see conversationSharePreflightCache.
      const resultTurnFingerprints = new Map(
        missingProductTurnIds.map((productTurnId) => [
          productTurnId,
          conversationShareTurnFingerprint(requestRows, productTurnId, workspacePath, {
            workspaceKey: workspaceIdentity?.trim() || workspacePath,
            remoteSessionId: remoteSessionId ?? "",
            sessionId,
            revision: result.revision,
            logEpoch: result.logEpoch,
            capabilitiesFingerprint: result.capabilitiesFingerprint,
          }),
        ]),
      );
      const entries = buildConversationSharePreflightCacheEntries(
        result,
        missingProductTurnIds,
        resultTurnFingerprints,
      );
      // Keep the old meta information when the entry build fails, otherwise the fingerprint of the error final state will become invalid immediately.
      sharePreflightMetaRef.current = {
        revision: result.revision,
        logEpoch: result.logEpoch,
        capabilitiesFingerprint: result.capabilitiesFingerprint,
        supportedArtifactTypes: result.supportedArtifactTypes,
        ...(result.ttlOptions ? { ttlOptions: result.ttlOptions } : {}),
      };
      for (const entry of entries) {
        sharePreflightCacheRef.current.set(sharePreflightCacheKey(entry.productTurnId), entry);
      }
      onUpdated();
    },
    onRejected: (error: unknown) => {
      // This is only used if the RPC/server actually fails; the rendering layer exception in the success callback is caught by the catch at the end.
      // Record diagnostic logs separately. When issues are missing, they are reported as unknown and allowed to be rechecked.
      const details = getConversationShareErrorDetails(error);
      logger.warn("[v4-share] Session sharing precheck failed", {
        sessionId,
        turnCount: missingProductTurnIds.length,
        name: details.name,
        kind: details.kind,
        reasonCode: details.reasonCode,
        issueCount: details.issueCount ?? 0,
        message: error instanceof Error ? error.message : String(error),
      });
      if (!isCurrent()) return;
      const issues =
        details.issues && details.issues.length > 0
          ? details.issues
          : [
              {
                code: resolveConversationShareFallbackIssueCode(details),
                scope: "transport" as const,
              },
            ];
      for (const productTurnId of missingProductTurnIds) {
        sharePreflightCacheRef.current.set(sharePreflightCacheKey(productTurnId), {
          productTurnId,
          turnFingerprint: selectedShareTurnFingerprints.get(productTurnId),
          blockingIssues: issues,
          skippableWarnings: [],
          deferredIssues: [],
        });
      }
      onUpdated();
    },
    onError: (error: unknown) => {
      if (!isCurrent()) return;
      // Checking must also be ended when handling exceptions; the current fingerprint is retained and the existing problem entry is provided for retry.
      for (const productTurnId of missingProductTurnIds) {
        sharePreflightCacheRef.current.set(sharePreflightCacheKey(productTurnId), {
          productTurnId,
          turnFingerprint: selectedShareTurnFingerprints.get(productTurnId),
          blockingIssues: [{ code: "unknown", scope: "transport" }],
          skippableWarnings: [],
          deferredIssues: [],
        });
      }
      onUpdated();
      logger.error("[v4-share] Session sharing pre-check result processing exception", {
        sessionId,
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });
    },
  };
}
