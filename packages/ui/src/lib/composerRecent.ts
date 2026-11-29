import { isHighspeedProviderId } from "@pixcode/shared";
import { modelSelectionSchema, type ModelSelection } from "@pixcode/shared/model-selection";
import { submissionModeSchema, type SubmissionMode } from "@pixcode/shared/pixcode-protocol-v4";
import type { ModelSelectionView } from "@pixcode/services";
import { logger } from "@/logger.js";
import { composerScopeKey, type ComposerScope } from "@/v4/composer/composerDraftStore.js";

// The old key is used, and only the history of ModelSelection is saved when reading.
const COMPOSER_RECENT_KEY_PREFIX = "pixcode-model-selection-recent-v1";

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface ComposerRecent {
  readonly modelSelection?: ModelSelection;
  readonly mode?: SubmissionMode;
}

interface RecentScopeReceipt {
  scope: ComposerScope;
  order: number;
}

export interface FullAccessRecentReceipt extends RecentScopeReceipt {
  mode: "yolo" | "guarded";
}

export interface ComposerRecentReceipt extends RecentScopeReceipt {
  selection: { modelSelection: ModelSelection; mode: SubmissionMode };
}
let lastReceiptOrder = 0;
export function captureRecentOrder(): number {
  lastReceiptOrder = Math.max(Date.now() * 1000, lastReceiptOrder + 1);
  return lastReceiptOrder;
}

export function prepareComposerRecentReceipt(
  scope: ComposerScope,
  selection: ComposerRecentReceipt["selection"],
): ComposerRecentReceipt {
  return {
    scope: { ...scope },
    selection: JSON.parse(JSON.stringify(selection)),
    order: captureRecentOrder(),
  };
}
export function acceptComposerRecentReceipt(
  receipt: ComposerRecentReceipt | FullAccessRecentReceipt,
  storage: StorageLike | null = browserStorage(),
): boolean {
  if (!storage) return false;
  const submission = "selection" in receipt ? receipt.selection : undefined;
  const selection = modelSelectionSchema.safeParse(submission?.modelSelection);
  const mode = submissionModeSchema.safeParse("mode" in receipt ? receipt.mode : submission?.mode);
  if (
    !mode.success ||
    (submission && (!selection.success || isHighspeedProviderId(selection.data.providerId)))
  )
    return true;
  const key = resolveComposerRecentKey("", undefined, receipt.scope);
  try {
    let previous: { order?: number; modeOrder?: number } | null = null;
    try {
      previous = JSON.parse(storage.getItem(key) ?? "null");
    } catch {
      /* Destroyed preferences can be replaced by true acceptance. */
    }
    // Receipts/queries/snapshots may arrive repeatedly; the persistence order makes it impossible to roll back the default configuration even if old receipts are refreshed.
    if (typeof previous?.order === "number" && previous.order >= receipt.order) return true;
    // Authorization only advances the order of permissions. Receipts submitted earlier can still complete the model, but newer authorizations cannot be revoked.
    const updateMode = receipt.order > (previous?.modeOrder ?? previous?.order ?? -1);
    if (!submission && !updateMode) return true;
    storage.setItem(
      key,
      JSON.stringify({
        ...previous,
        ...(submission && selection.success
          ? { modelSelection: selection.data, order: receipt.order }
          : {}),
        ...(updateMode ? { mode: mode.data, modeOrder: receipt.order } : {}),
      }),
    );
    return true;
  } catch (error) {
    logger.warn(
      "[ComposerRecent] Admission configuration handover failed, command recovery clues retained",
      error,
    );
    return false;
  }
}

let submissionSequence = 0;
const acceptedSequences = new WeakMap<StorageLike, Map<string, number>>();

function resolveComposerRecentKey(
  workspacePath: string,
  workspaceIdentity?: string,
  scope?: ComposerScope,
): string {
  if (scope) return `pixcode-composer-recent:v2:${composerScopeKey(scope)}`;
  const workspaceKey = workspaceIdentity?.trim() || workspacePath;
  return `${COMPOSER_RECENT_KEY_PREFIX}:${workspaceKey}`;
}

export function readComposerRecent(
  workspacePath: string,
  workspaceIdentity?: string,
  storage: StorageLike | null = browserStorage(),
  scope?: ComposerScope,
): ComposerRecent | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(resolveComposerRecentKey(workspacePath, workspaceIdentity, scope));
    if (!raw) return null;
    const record: unknown = JSON.parse(raw);
    if (!record || typeof record !== "object" || Array.isArray(record)) return null;
    // The two leaves are independently verified: expired models or bad data cannot also lose legal permissions, and vice versa.
    const selection = modelSelectionSchema.safeParse(
      "modelSelection" in record ? record.modelSelection : record,
    );
    const mode = submissionModeSchema.safeParse("mode" in record ? record.mode : undefined);
    // Self-healing (spec §5.1): The stock Recent may be overwritten by the acceleration wheel and written to the hidden acceleration Provider, which is displayed in the model view
    // Resolving to provider-not-found will cause the model selector of the new task draft to be stuck in an empty state. Discard model by leaf, keep
    // mode, the new draft falls back to the default selection; the same caliber as readSessionModelSelection, which discards accelerated resident entries.
    const healedSelection =
      selection.success && !isHighspeedProviderId(selection.data.providerId)
        ? selection.data
        : undefined;
    if (!healedSelection && !mode.success) return null;
    return {
      ...(healedSelection ? { modelSelection: healedSelection } : {}),
      ...(mode.success ? { mode: mode.data } : {}),
    };
  } catch {
    return null;
  }
}

/** Captured when a real Submission is initiated; the return function is only called after accepted ACK. */
export function captureComposerRecentSubmission(
  workspacePath: string,
  submission: { readonly modelSelection: ModelSelection; readonly mode: SubmissionMode },
  workspaceIdentity?: string,
  storage: StorageLike | null = browserStorage(),
  scope?: ComposerScope,
): () => void {
  if (!storage) return () => {};
  const key = resolveComposerRecentKey(workspacePath, workspaceIdentity, scope);
  const mode = submissionModeSchema.safeParse(submission.mode);
  const modelSelection = normalizeSparseModelSelection(submission.modelSelection);
  if (modelSelection && isHighspeedProviderId(modelSelection.providerId)) {
    // Bottom line (spec §5.1): The acceleration provider is a single-round execution identity and is not in any model directory. Writing to Recent will cause
    // New task draft seed resolves to empty. The normal link is passed in by the SessionPane in the acceleration wheel to Composer's original selection, here
    // Only intercept the path of the payload call directly after overwriting; skip and do not advance the sequence number, and retain the last legal record.
    logger.warn(
      "[ComposerRecent] Submits pointing to the accelerator provider, skipping the preference record",
      {
        workspacePath,
        workspaceIdentity,
      },
    );
    return () => {};
  }
  if (!mode.success || !modelSelection) {
    // Recent is an attached preference after sending; when input is abnormal, only the record is discarded and the authoritative command cannot be blocked.
    logger.warn(
      "[ComposerRecent] The recently submitted configuration format is invalid and the preference record is skipped",
      {
        workspacePath,
        workspaceIdentity,
      },
    );
    return () => {};
  }
  const sequence = ++submissionSequence;
  const recent = {
    modelSelection,
    mode: mode.data,
  };
  let accepted = acceptedSequences.get(storage);
  if (!accepted) {
    accepted = new Map();
    acceptedSequences.set(storage, accepted);
  }
  return () => {
    // Saving only the model will cause the first migration of Root to lose permissions; both fields must be saved together.
    // Within the same Renderer, the most recently accepted submissions are fetched in order of initiation to prevent late ACKs across Panes from writing back old preferences.
    // Unaccepted candidates do not advance the watermark and do not change the draft or CLI input queue.
    if (sequence <= (accepted.get(key) ?? 0)) return;
    accepted.set(key, sequence);
    try {
      storage.setItem(key, JSON.stringify(recent));
    } catch (error) {
      // The authoritative send has been accepted and the local preference write failure must not report it as a send failure.
      logger.warn("[ComposerRecent] Failed to save recently submitted configuration", {
        workspacePath,
        workspaceIdentity,
        error,
      });
    }
  };
}

export function resolveDraftInitialModelSelection(
  view: ModelSelectionView | null,
  recent: ModelSelection | null,
): { readonly selection: ModelSelection | null; readonly invalidated: boolean } {
  // When the Registry has not yet arrived, the existing draft intention cannot be mistakenly judged as invalid; first keep it as it is, which is equivalent to the same Hook
  // After receiving the View, perform semantic verification.
  if (!view) return { selection: recent, invalidated: false };
  if (recent) {
    const model = findModel(view, recent);
    if (!model) return { selection: null, invalidated: true };
    const reasoning = recent.options?.reasoningLevel;
    if (
      reasoning === undefined ||
      !model.config.optionSpecs.reasoningLevel.values.includes(reasoning)
    ) {
      // Still retains the Provider/Model identity, but clears the invalid position; Composer does not pop up the generalization notification.
      // Let the empty Reasoning control directly ask the user to make a new explicit choice.
      return {
        selection: { providerId: recent.providerId, modelId: recent.modelId },
        invalidated: true,
      };
    }
    return { selection: recent, invalidated: false };
  }
  return {
    selection:
      view.preferredSelection && isSelectionInView(view, view.preferredSelection)
        ? view.preferredSelection
        : null,
    invalidated: recent !== null,
  };
}

export function isSelectionInView(view: ModelSelectionView, selection: ModelSelection): boolean {
  const model = findModel(view, selection);
  if (!model) return false;
  const reasoning = selection.options?.reasoningLevel;
  const reasoningSpec = model.config.optionSpecs.reasoningLevel;
  return reasoning !== undefined && reasoningSpec.values.includes(reasoning);
}

/** When selecting an identity, only the Provider, model and gear will be viewed; the order of object keys or additional fields will not affect the comparison. */
export function isSameModelSelection(
  left: ModelSelection | null | undefined,
  right: ModelSelection | null | undefined,
): boolean {
  return (
    left?.providerId === right?.providerId &&
    left?.modelId === right?.modelId &&
    left?.options?.reasoningLevel === right?.options?.reasoningLevel
  );
}

/**
 * The only entry point for server-side draft model migration rewriting Recent (docs/chat/draft-model-migration.md).
 * The stored value is only written when it is still equal to the selection at the time of judgment, and mode, order, and modeOrder are retained; during this period, the receipt is actually sent.
 * When overwriting, rewriting will be given up and actual sending will be given priority.
 */
export function replaceComposerRecentModelSelection(
  scope: ComposerScope,
  expected: ModelSelection,
  next: ModelSelection,
  storage: StorageLike | null = browserStorage(),
): boolean {
  if (!storage) return false;
  const key = resolveComposerRecentKey("", undefined, scope);
  try {
    const raw = storage.getItem(key);
    const record: unknown = raw ? JSON.parse(raw) : null;
    if (!record || typeof record !== "object" || Array.isArray(record)) return false;
    const wrapped = "modelSelection" in record;
    const current = modelSelectionSchema.safeParse(wrapped ? record.modelSelection : record);
    if (!current.success || !isSameModelSelection(current.data, expected)) return false;
    storage.setItem(
      key,
      JSON.stringify(wrapped ? { ...record, modelSelection: next } : { modelSelection: next }),
    );
    return true;
  } catch (error) {
    logger.lifecycle.warn(
      "[ComposerRecent] Draft model migration and rewrite Recent failed",
      error,
    );
    return false;
  }
}

function findModel(view: ModelSelectionView, selection: ModelSelection) {
  return view.providers
    .find((provider) => provider.providerId === selection.providerId)
    ?.models.find((candidate) => candidate.modelId === selection.modelId);
}

function normalizeSparseModelSelection(selection: ModelSelection): ModelSelection | null {
  const candidate =
    selection && typeof selection === "object" && !Array.isArray(selection) ? selection : null;
  const options = candidate?.options;
  const normalizedOptions =
    options?.reasoningLevel !== undefined ? { reasoningLevel: options.reasoningLevel } : {};
  const parsed = modelSelectionSchema.safeParse({
    providerId: candidate?.providerId,
    modelId: candidate?.modelId,
    ...(Object.keys(normalizedOptions).length > 0 ? { options: normalizedOptions } : {}),
  });
  return parsed.success ? parsed.data : null;
}

function browserStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
