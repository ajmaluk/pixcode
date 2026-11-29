// ============================================================
// Parsing of model references (string of `subagent_model` → one-time selection)
// ============================================================
//
// Pure functions, zero I/O: host facts are passed in via `ModelCatalogPort` (contracts’
// `interfaces/model-catalog.port.ts`), the parsing itself remains in core. The reason for separation is **measurable**——
// Three-level matching, uppercase and lowercase, gear check and "What to say when you can't figure it out" are the only areas in this set that will be repeatedly changed.
// Once they are mixed with the port implementation, they can only be fixed by integration testing.
//
// There is only one call point: `resolveInput` of `CreateWorkflow` / `AmendWorkflow`. Parsing must occur in
// Confirm window **before** - the window displays the model that will take effect, and the window should not be opened at all for calls that cannot be solved.

import type { ModelCatalogEntry, ModelSelection } from "@pixcode/contracts";
import {
  PIXCODE_MODEL_REASONING_SEPARATOR,
  formatModelPickerValue,
  parseModelPickerValue,
} from "@pixcode/shared/model-selection";

/**
 * Parse the results. Failure will always bring `candidates`: after the model guesses a name incorrectly, the most useful next step information is "Then here
 * "What are they?" Otherwise it will just guess again with a different spelling.
 */
type ModelReferenceResolution =
  | { ok: true; selection: ModelSelection; entry: ModelCatalogEntry; canonical: string }
  | {
      ok: false;
      reason: "not_found" | "ambiguous" | "other_provider" | "disabled" | "reasoning_level_unknown";
      message: string;
      candidates: ModelCatalogEntry[];
    };

/**
 * `not_found` Upper bound on the number of rows in the list. A directory with dozens of providers can list hundreds of lines, and this copy is
 * Directly enter the model context - for the excess part, replace it with "Add the rest to ListModels". That is the only way to get the full amount.
 * Truncation is not.
 */
const MODEL_REFERENCE_CANDIDATE_LINES = 40;

/**
 * Parse the model name mentioned by the user into a selection. Three levels, from high to low specificity (the order is part of the specification,
 * docs/dynamic-workflow/launch.md「`subagent_model` resolves by specificity」):
 *
 *   1. The full name of `providerId/modelId` is an accurate hit;
 *   2. The bare `modelId` is → taken under the **provider** of the current session. It doesn’t matter if other providers have the same name;
 *   3. The bare `modelId` only exists under other providers → `other_provider`, and lists their full names.
 *
 * Levels 2 and 3 are provider boundaries: a naked name never slips silently onto another provider. The rule used to be "Nude names only appear on
 * It hits directly under a provider. As a result, the main agent writes a `GLM-5.3-Flash` according to the example in the skill, and the session runs in
 * On the team plan, this ID happens to be only assigned to the personal key, so the sub-agents all ran to another bill - the user did not ask for it.
 * From now on, there is only one way to write cross-provider: full name, and the skill only allows you to write it when the user names that model.
 *
 * When there is no `current` entry in the directory (the session model is not in the registry), there is no boundary to maintain: the naked name returns "take the only one,
 * Multiple means `ambiguous`".
 *
 * All comparisons are case-insensitive: the registry does not give `modelId` different display names, so there is no "press label to find another round"
 * This file - the only difference between the user's name and the id is the case and the provider prefix.
 *
 * Disabled entries are never silently hit: only return `disabled` when a disabled entry is matched and bring their respective reasons. Skip quietly
 * If it selects another model, the user will get a model he does not want; if it is selected quietly, it will not explode until the sub-agent speaks for the first time.
 *
 * The presence of `$level` must be a legal level of the model (otherwise `reasoning_level_unknown`); when absent, the registry default file is used
 * (Models without gears do not have options). `canonical` is the picker form, using the registry's own spelling - all the way to
 * It is the `run-launched` event of journal, the two read pages and the confirmation window.
 */
export function resolveModelReference(
  text: string,
  entries: ModelCatalogEntry[],
): ModelReferenceResolution {
  const { reference, level } = splitReasoningLevel(text.trim());
  const qualified = isQualifiedReference(reference);
  const matches = matchEntries(reference, qualified, entries);
  if (matches.length === 0) return notFoundResolution(text, entries);

  const enabled = matches.filter((entry) => entry.disabledReason === undefined);
  if (enabled.length === 0) return disabledResolution(text, matches);

  // provider boundaries (levels 2 and 3). Only look at **available** matches: If the entry with the same name under the current provider is disabled, the naked name
  // You are also not allowed to slip to another provider - it is still a bill that the user has not asked for.
  const sessionEntry = entries.find((entry) => entry.current);
  const guarded = !qualified && sessionEntry !== undefined;
  const home = guarded
    ? enabled.filter((entry) => sameToken(entry.providerId, sessionEntry.providerId))
    : enabled;
  if (guarded && home.length === 0) return otherProviderResolution(text, sessionEntry, enabled);

  // If the same provider/model appears twice in the directory, it is a problem with the host. Silently picking the first one will make "Which one did I choose?"
  // No answer; hitting multiple providers with bare names without a `current` entry also falls here.
  const entry = home.length === 1 ? home[0]! : home.find((candidate) => candidate.current);
  if (entry === undefined) return ambiguousResolution(text, home);

  const options = resolveReasoningOptions(entry, level);
  if (options === undefined) {
    // `resolveReasoningOptions` will only return undefined when the gear is given and it does not match, so the level here must be present.
    return reasoningLevelUnknownResolution(text, entry, level ?? "");
  }

  const selection: ModelSelection = {
    // The registry's spelling, not the user's: `canonical` needs to be backfilled verbatim into the next call.
    providerId: entry.providerId,
    modelId: entry.modelId,
    ...options,
  };
  return { ok: true, selection, entry, canonical: formatModelPickerValue(selection) };
}

/**
 * Normalized `subagent_model` → structured selection. **Only used in handler**: The string that goes there has passed
 * The analysis of `resolveInput`, so if it cannot be solved, it may be that someone has bypassed the normalization - that is a wiring fault, press the wiring fault to shout out,
 * Instead of silently discarding the model that the user wants (the subagent will run on the session model quietly, no one can see it).
 */
export function parseWorkflowSubagentModel(canonical: string | undefined): ModelSelection | undefined {
  if (canonical === undefined) return undefined;
  try {
    return parseModelPickerValue(canonical);
  } catch (cause) {
    throw new Error(
      `workflow subagent_model reached the handler un-canonicalised: ${canonical}`,
      { cause },
    );
  }
}

/**
 * A sentence in the result copy of the effective subagent model (shared by `CreateWorkflow` and `AmendWorkflow`, the shape is the same as
 * `describeWorkflowConcurrencyLimit`). **Only appears when the model is set**: run on the session model does not
 * It can be said that one more sentence will only make the model think that it has chosen something.
 *
 * The half sentence in brackets is for the model itself to hear: it is easiest for it to read "the sub-agent changed the model" as "I also changed it", and then in the next round
 * Rehearses a fake current model to the user.
 */
export function describeWorkflowSubagentModel(canonical: string | undefined): string {
  if (canonical === undefined) return "";
  return ` Subagents run on ${canonical} (the main agent stays on the session model).`;
}

/** The canonical id of the directory entry (without stall): the `id` of `ListModels` is the same shape as the row in the failed list. */
export function formatModelCatalogId(entry: ModelCatalogEntry): string {
  return `${entry.providerId}/${entry.modelId}`;
}

/**
 * Cut out `$level`. The search starting point follows the provider separator (same as `parseModelPickerValue`): provider id
 * There will be no `$` in it, but using the entire string as a model name will cause deformed strings such as `a$b/c` to be cut at the wrong position.
 */
function splitReasoningLevel(text: string): { reference: string; level?: string } {
  const providerSeparatorIndex = text.indexOf("/");
  const searchFrom = providerSeparatorIndex + 1;
  const index = text.indexOf(PIXCODE_MODEL_REASONING_SEPARATOR, searchFrom);
  // The empty side (`$high`, `glm$`) doesn't count as a gear: that's a misspelling, making it fall to not_found to list.
  if (index <= searchFrom || index >= text.length - 1) return { reference: text };
  return { reference: text.slice(0, index), level: text.slice(index + 1) };
}

/** With `/` (and the provider segment is not empty), it is the full name; the rest are processed as bare `modelId`. */
function isQualifiedReference(reference: string): boolean {
  return reference.indexOf("/") > 0;
}

/** Candidate set: The full name is compared according to two segments, and the naked name is compared according to `modelId` (the provider boundary is guarded by the caller). */
function matchEntries(
  reference: string,
  qualified: boolean,
  entries: ModelCatalogEntry[],
): ModelCatalogEntry[] {
  if (qualified) {
    const providerSeparatorIndex = reference.indexOf("/");
    const providerId = reference.slice(0, providerSeparatorIndex);
    const modelId = reference.slice(providerSeparatorIndex + 1);
    return entries.filter(
      (entry) => sameToken(entry.providerId, providerId) && sameToken(entry.modelId, modelId),
    );
  }
  return entries.filter((entry) => sameToken(entry.modelId, reference));
}

/**
 * Gear selection. Returning `undefined` means that the given level is illegal (the call point returns `reasoning_level_unknown` accordingly);
 * Returning `{}` means that this model does not have a gear - note that this is not the same as "the gear is an empty string", so you cannot merge with a null value.
 */
function resolveReasoningOptions(
  entry: ModelCatalogEntry,
  level: string | undefined,
): { options?: { reasoningLevel: string } } | undefined {
  if (level !== undefined) {
    // The registry's own spelling wins: the `HIGH` typed by the user must be changed to `high` in the directory, otherwise the canonical backfill will be deformed once.
    const matched = entry.reasoningLevels.find((candidate) => sameToken(candidate, level));
    return matched === undefined ? undefined : { options: { reasoningLevel: matched } };
  }
  if (entry.reasoningLevels.length === 0 || entry.defaultReasoningLevel === undefined) return {};
  return { options: { reasoningLevel: entry.defaultReasoningLevel } };
}

/**
 * Not Found: List of **optional** ids. Disabled items are not included in the list - let the model choose from a list of items that it cannot use,
 * It will only lead to a second failure. Mark the entry for the current session with `[current]`: it is the equivalent of "set nothing", mark it
 * Only then does the model realize that choosing it means not choosing it.
 */
function notFoundResolution(text: string, entries: ModelCatalogEntry[]): ModelReferenceResolution {
  const candidates = entries.filter((entry) => entry.disabledReason === undefined);
  const shown = candidates.slice(0, MODEL_REFERENCE_CANDIDATE_LINES);
  const overflow = candidates.length - shown.length;
  const lines = shown.map(
    (entry) => `${formatModelCatalogId(entry)}${entry.current ? " [current]" : ""}`,
  );
  if (overflow > 0) lines.push(`… and ${overflow} more.`);
  const body =
    candidates.length === 0
      ? "No models are configured on this host."
      : ["Available models:", ...lines].join("\n");
  return {
    ok: false,
    reason: "not_found",
    message: `No configured model matches \`${text}\`. ${body}\n\nPass one of these ids, or call ListModels.`,
    candidates,
  };
}

/**
 * Naked names are only available under other providers: they do not cross bills for users. The copywriter tells the model the rules—it mostly chooses them on its own
 * For a "lightweight" model, what you should do is ask the user; if the user named it, the full name is in the list, just copy it over.
 */
function otherProviderResolution(
  text: string,
  sessionEntry: ModelCatalogEntry,
  candidates: ModelCatalogEntry[],
): ModelReferenceResolution {
  const lines = candidates.map((entry) => formatModelCatalogId(entry));
  // The session provider uses a human-readable name: the providerId of the team plan is a string of UUIDs, which no one can recognize when printed.
  const sessionProvider = sessionEntry.providerLabel ?? sessionEntry.providerId;
  return {
    ok: false,
    reason: "other_provider",
    message: `\`${text}\` is not configured under the session's provider (${sessionProvider}), only under:\n${lines.join("\n")}\n\nA bare model name never moves the subagents to another provider. Do not pick one on your own: if you think it would help, ask the user first; once they asked for that model, pass its full \`providerId/modelId\`.`,
    candidates,
  };
}

/** The same name is hung under multiple providers, and none of them belongs to the current session: only the caller can write the full name. */
function ambiguousResolution(
  text: string,
  candidates: ModelCatalogEntry[],
): ModelReferenceResolution {
  const lines = candidates.map((entry) => formatModelCatalogId(entry));
  return {
    ok: false,
    reason: "ambiguous",
    message: `\`${text}\` is configured under more than one provider:\n${lines.join("\n")}\n\nPass the full \`providerId/modelId\` of the one you want.`,
    candidates,
  };
}

/** Only disabled entries are matched: state the reason together with the reason, otherwise the user will see "This model does not exist" even though it is clearly in the list. */
function disabledResolution(
  text: string,
  candidates: ModelCatalogEntry[],
): ModelReferenceResolution {
  const lines = candidates.map(
    (entry) => `${formatModelCatalogId(entry)} — ${entry.disabledReason}`,
  );
  return {
    ok: false,
    reason: "disabled",
    message: `\`${text}\` matches a model that cannot be used on this host:\n${lines.join("\n")}\n\nResolve that with the user, or call ListModels and pick another id.`,
    candidates,
  };
}

/** The gear is illegal: the model is correct, but the gear is wrong - so the list gives the gear of the model, not the entire catalog. */
function reasoningLevelUnknownResolution(
  text: string,
  entry: ModelCatalogEntry,
  level: string,
): ModelReferenceResolution {
  const id = formatModelCatalogId(entry);
  const levels =
    entry.reasoningLevels.length === 0
      ? `${id} has no reasoning levels — drop the \`$\` suffix.`
      : `Its levels are: ${entry.reasoningLevels.join(", ")}.${
          entry.defaultReasoningLevel === undefined
            ? ""
            : ` Omit the suffix to use ${entry.defaultReasoningLevel}.`
        }`;
  return {
    ok: false,
    reason: "reasoning_level_unknown",
    message: `\`${level}\` is not a reasoning level of ${id}. ${levels}`,
    candidates: [entry],
  };
}

/** The comparison caliber of id: it is case-insensitive after blanks are removed from both ends. The id in the registry is an identifier, not a free text. */
function sameToken(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}
