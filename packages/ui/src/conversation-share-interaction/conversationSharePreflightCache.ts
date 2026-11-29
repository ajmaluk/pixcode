import type {
  ConversationShareFailureIssue,
  ConversationSharePreflightResult,
  ConversationShareTurnPreflightResult,
} from "@/conversation-share-interaction/contract.js";
import { extractConversationPreviewFileReferences } from "@pixcode/shared";
import type { ConversationRow } from "@pixcode/shared/pixcode-protocol-v4";

function hashString(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export interface ConversationShareTurnFingerprintContext {
  capabilitiesFingerprint?: string;
  logEpoch?: string;
  productTurnId?: string;
  remoteSessionId?: string;
  revision?: number;
  sessionId?: string;
  workspaceKey?: string;
}

export function conversationShareTurnFingerprint(
  rows: readonly ConversationRow[],
  productTurnId: string,
  workspacePath = "",
  context: ConversationShareTurnFingerprintContext = {},
): string {
  const turnRows = rows.filter((row) => row.productTurnId === productTurnId);
  const assistantText = turnRows
    .filter((row): row is Extract<ConversationRow, { kind: "assistantText" }> => {
      return row.kind === "assistantText";
    })
    .map((row) => row.text)
    .join("\n\n");
  const candidateFingerprint = extractConversationPreviewFileReferences(
    assistantText,
    workspacePath,
  ).map((candidate) => ({
    kind: candidate.kind,
    path: candidate.path,
    start: candidate.start,
    end: candidate.end,
  }));
  const signature = turnRows.map((row) => ({
    rowId: row.rowId,
    kind: row.kind,
    state: "state" in row ? row.state : undefined,
    status: "status" in row ? row.status : undefined,
    text: "text" in row ? row.text : undefined,
    fileChanges: row.kind === "turnHeader" ? row.fileChanges : undefined,
    display: row.kind === "toolCall" ? row.display : undefined,
    attachments:
      row.kind === "userInput"
        ? row.attachments?.map((attachment) => ({
            ref: attachment.ref,
            fileName: attachment.fileName,
            mime: attachment.mime,
            bytes: attachment.bytes,
          }))
        : undefined,
  }));
  return hashString(
    JSON.stringify({
      scope: {
        workspaceKey: context.workspaceKey ?? workspacePath,
        remoteSessionId: context.remoteSessionId ?? "",
        sessionId: context.sessionId ?? "",
      },
      productTurnId: context.productTurnId ?? productTurnId,
      revision: context.revision,
      logEpoch: context.logEpoch,
      capabilitiesFingerprint: context.capabilitiesFingerprint,
      rows: signature,
      previewCandidates: candidateFingerprint,
    }),
  );
}

export function conversationSharePreflightCacheKey(
  scopeKey: string,
  productTurnId: string,
): string {
  return `${scopeKey}\u0000${productTurnId}`;
}

/**
 * When aggregating the preflight results of multiple turns, remove the same global error that cannot be located to a specific turn/file.
 * Round or file-level questions retain their own positioning fields to avoid merging multiple questions that users really need to deal with.
 */
export function dedupeConversationShareIssues(
  issues: readonly ConversationShareFailureIssue[],
): ConversationShareFailureIssue[] {
  const seen = new Set<string>();
  return issues.filter((issue) => {
    const hasLocator =
      issue.rowId !== undefined ||
      issue.turnOrdinal !== undefined ||
      issue.artifactDisplayName !== undefined;
    // The transport/conversation question itself is the global state; when the turn/artifact question does not have a positioning field,
    // Even if the content is the same, it should be retained to avoid merging multiple pending rounds into one by mistake.
    if (!hasLocator && issue.scope !== "transport" && issue.scope !== "conversation") {
      return true;
    }
    const key = JSON.stringify({
      code: issue.code,
      scope: issue.scope,
      rowId: issue.rowId,
      turnOrdinal: issue.turnOrdinal,
      artifactDisplayName: issue.artifactDisplayName,
      artifactType: issue.artifactType,
      extension: issue.extension,
      mimeType: issue.mimeType,
      actual: issue.actual,
      limit: issue.limit,
      retryAfterMs: issue.retryAfterMs,
      phase: issue.phase,
      allowedFormats: issue.allowedFormats,
      allowedArtifacts: issue.allowedArtifacts,
      availability: issue.availability,
    });
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Split a preflight result into cache entries by turn.
 *
 * The host process under dev will not be restarted with services reconstruction, and the results returned by the old host do not have turnResults.
 * If the caller directly uses `.map`, an exception will be thrown and the downstream catch will report "server-side preflight failure". Here is a downgrade for missing fields:
 * If the details of a certain turn cannot be found, it will fall back to the overall issues. It is better to have a coarser granularity than to describe a successful pre-flight as a failure.
 */
export function buildConversationSharePreflightCacheEntries(
  result: ConversationSharePreflightResult,
  productTurnIds: readonly string[],
  turnFingerprints: ReadonlyMap<string, string>,
): ConversationShareTurnPreflightResult[] {
  const entriesByProductTurnId = new Map(
    (Array.isArray(result.turnResults) ? result.turnResults : []).map((entry) => [
      entry.productTurnId,
      entry,
    ]),
  );
  return productTurnIds.map((productTurnId) => {
    const entry = entriesByProductTurnId.get(productTurnId);
    return {
      ...(entry ?? {
        blockingIssues: result.blockingIssues,
        skippableWarnings: result.skippableWarnings,
        deferredIssues: result.deferredIssues,
      }),
      productTurnId,
      turnFingerprint: turnFingerprints.get(productTurnId),
    };
  });
}

export function getMissingConversationSharePreflightTurnIds(
  scopeKey: string,
  selectedProductTurnIds: readonly string[],
  cache: ReadonlyMap<string, ConversationShareTurnPreflightResult>,
  turnFingerprints?: ReadonlyMap<string, string>,
): string[] {
  return selectedProductTurnIds.filter((productTurnId) => {
    const entry = cache.get(conversationSharePreflightCacheKey(scopeKey, productTurnId));
    return (
      entry === undefined ||
      (turnFingerprints !== undefined &&
        entry.turnFingerprint !== turnFingerprints.get(productTurnId))
    );
  });
}

/**
 * The number of rows, the number of products, and the total size are all constraints for the entire group of selected items. They must be recalculated after canceling/adding rounds, and the total of a certain batch of RPCs cannot be used.
 *
 * Product: Host no longer writes these two aggregate blocking items into the round-robin results, only to artifactBudget. Reason for repair: The previously totaled items exceeding the limit were
 * Hang on to each round and cache by round. After canceling the round, the preflight will not be re-checked. Old over-limit items will always be blocked from being generated. When checked round by round, each batch will only count new rounds.
 * The total never exceeds the limit. Here, press the deduplication key to merge the files of the currently selected round (referencing the same preview file across rounds is only counted once).
 * Entries without artifactBudget (old Host, or the batch returned early due to other blocking) will not be included in the total, and will only be undercounted, and will still be reviewed when publishing.
 */
export function aggregateConversationShareBlockingIssues(
  entries: readonly ConversationShareTurnPreflightResult[],
): ConversationShareFailureIssue[] {
  let issues = entries.flatMap((entry) => entry.blockingIssues);
  if (entries.length > 0 && entries.every((entry) => entry.rowBudget)) {
    const actual = entries.reduce((count, entry) => count + entry.rowBudget!.count, 0);
    const limit = Math.min(...entries.map((entry) => entry.rowBudget!.limit));
    issues = [
      ...issues.filter((issue) => issue.code !== "rows_limit"),
      ...(actual > limit
        ? [{ code: "rows_limit" as const, scope: "conversation" as const, actual, limit }]
        : []),
    ];
  }
  const budgets = entries.flatMap((entry) => (entry.artifactBudget ? [entry.artifactBudget] : []));
  if (budgets.length > 0) {
    const items = new Map(
      budgets.flatMap((budget) => budget.items.map((item) => [item.key, item.bytes] as const)),
    );
    const bytes = [...items.values()].reduce((total, value) => total + value, 0);
    const countLimit = Math.min(...budgets.map((budget) => budget.countLimit));
    const bytesLimit = Math.min(...budgets.map((budget) => budget.bytesLimit));
    if (items.size > countLimit) {
      issues.push({
        code: "artifact_count_limit",
        scope: "conversation",
        actual: items.size,
        limit: countLimit,
      });
    }
    if (bytes > bytesLimit) {
      issues.push({
        code: "artifact_total_size_limit",
        scope: "conversation",
        actual: bytes,
        limit: bytesLimit,
      });
    }
  }
  return dedupeConversationShareIssues(issues);
}
