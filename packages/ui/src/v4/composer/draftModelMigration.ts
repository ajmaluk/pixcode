// Server-side rule-driven draft model migration: pure judgment and client-side markup, see docs/chat/draft-model-migration.md for specifications.
// Determine the ModelSelectionView of the read-only target Host, mark it in localStorage of this device, and do not enter the Session or Host state.
import { completeNewModelSelection } from "@pixcode/provider";
import {
  OFFICIAL_PROVIDER_TEMPLATE_IDS,
  type DraftModelMigrationNotice,
  type DraftModelMigrationRule,
} from "@pixcode/shared";
import type { ModelSelection } from "@pixcode/shared/model-selection";
import type { ModelSelectionView } from "@pixcode/services";
import { logger } from "@/logger.js";
import { composerScopeKey, type ComposerScope } from "@/v4/composer/composerDraftStore.js";

/** The only source selected when opening a Root draft at a time; only these two sources participate in the migration. */
export type DraftModelMigrationSource = "rootDraft" | "recent";

export type DraftModelMigrationDecision =
  /** If the conditions are not met yet, no mark will be written, and it will be judged next time it is opened. */
  | { readonly kind: "skip"; readonly reason: string }
  /** This version of the rules has a conclusion for this source, writing the mark but not switching. */
  | { readonly kind: "settle"; readonly reason: string }
  | {
      readonly kind: "migrate";
      readonly from: ModelSelection;
      readonly selection: ModelSelection;
    };

const MARKER_KEY_PREFIX = "pixcode-draft-model-migration:v1:";
const NOTICE_KEY = "pixcode-draft-model-migration-notice:v1";

export function decideDraftModelMigration(input: {
  readonly rule: DraftModelMigrationRule;
  readonly marker: number | undefined;
  /** The original selection in the source when it is opened this time, that is, the parsed input of the View. */
  readonly base: ModelSelection;
  /** Ready View that has completed parsing base. */
  readonly view: ModelSelectionView;
}): DraftModelMigrationDecision {
  const { rule, base, view } = input;
  if ((input.marker ?? 0) >= rule.revision) return { kind: "skip", reason: "already-decided" };
  // The invalid selection maintains the existing behavior of "leave blank and wait for the user to reselect" and does not replace the user with another model.
  const effective = view.effectiveSelection;
  if (!effective || view.selectionIssue) return { kind: "skip", reason: "selection-unavailable" };
  // The account package will be remapped according to the current connection, and the official source and target model must be determined according to the valid Provider.
  const provider = view.providers.find(
    (candidate) => candidate.providerId === effective.providerId,
  );
  if (!provider) return { kind: "skip", reason: "provider-unavailable" };
  const official =
    provider.config.access?.type === "account" ||
    (typeof provider.templateId === "string" &&
      OFFICIAL_PROVIDER_TEMPLATE_IDS.includes(provider.templateId));
  if (!official) return { kind: "settle", reason: "unofficial-provider" };
  if (effective.modelId === rule.targetModelId) return { kind: "settle", reason: "already-target" };
  if (rule.sourceModelIds && !rule.sourceModelIds.includes(effective.modelId))
    return { kind: "settle", reason: "not-source-model" };
  const target = provider.models.find((model) => model.modelId === rule.targetModelId);
  if (!target) return { kind: "skip", reason: "target-unavailable" };
  const reasoningLevel = effective.options?.reasoningLevel;
  const completed =
    reasoningLevel !== undefined &&
    target.config.optionSpecs.reasoningLevel.values.includes(reasoningLevel)
      ? { options: { reasoningLevel } }
      : completeNewModelSelection(view, {
          providerId: provider.providerId,
          modelId: rule.targetModelId,
        });
  if (!completed?.options) return { kind: "skip", reason: "target-unavailable" };
  return {
    kind: "migrate",
    from: effective,
    // Keep the original providerId: View will continue to be responsible for connection remapping of account packages, and the current connection will not be written into the intent.
    selection: {
      providerId: base.providerId,
      modelId: rule.targetModelId,
      options: completed.options,
    },
  };
}

export function readDraftModelMigrationMarker(
  scope: ComposerScope,
  source: DraftModelMigrationSource,
): number | undefined {
  const value = readStorageJson(markerKey(scope));
  const revision = isRecord(value) ? value[source] : undefined;
  return typeof revision === "number" ? revision : undefined;
}

export function writeDraftModelMigrationMarker(
  scope: ComposerScope,
  source: DraftModelMigrationSource,
  revision: number,
): void {
  const key = markerKey(scope);
  const value = readStorageJson(key);
  const current = isRecord(value) ? value : {};
  const existing = current[source];
  // Only forward but not backward: the server rolls back to a lower revision and cannot allow the determined scope to be re-migrated.
  if (typeof existing === "number" && existing >= revision) return;
  writeStorageJson(key, { ...current, [source]: revision });
}

/** Bubbles are only displayed once per rule version per device. */
export function shouldShowDraftModelMigrationNotice(revision: number): boolean {
  const value = readStorageJson(NOTICE_KEY);
  const shown = isRecord(value) ? value.revision : undefined;
  return typeof shown !== "number" || shown < revision;
}

/**
 * Get bubble copy according to the interface language of this device: Exact language → Same language → English → None (no bubbles will pop up).
 * If there are multiple hits at the same level, the key that is exactly the same as the language (such as zh) will be taken first. Otherwise, the first key will be taken in the order issued by the server.
 */
export function resolveDraftModelMigrationNoticeText(
  notice: DraftModelMigrationNotice,
  locale: string,
): string | null {
  const entries = Object.entries(notice).map(([key, text]) => [key.toLowerCase(), text] as const);
  const pick = (exact: string, language: string) =>
    entries.find(([key]) => key === exact)?.[1] ??
    entries.find(([key]) => key === language)?.[1] ??
    entries.find(([key]) => key.startsWith(`${language}-`))?.[1];
  const normalized = locale.toLowerCase();
  return pick(normalized, normalized.split("-")[0]!) ?? pick("en-us", "en") ?? null;
}

export function markDraftModelMigrationNoticeShown(revision: number): void {
  if (shouldShowDraftModelMigrationNotice(revision)) writeStorageJson(NOTICE_KEY, { revision });
}

function markerKey(scope: ComposerScope): string {
  return `${MARKER_KEY_PREFIX}${composerScopeKey(scope)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readStorageJson(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    // Damaged or unreadable marks are treated as undecided; the worst result is that the same rule is decided again.
    return null;
  }
}

function writeStorageJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    logger.lifecycle.warn("[draft-model-migration] Migration mark writing failed", { key, error });
  }
}
