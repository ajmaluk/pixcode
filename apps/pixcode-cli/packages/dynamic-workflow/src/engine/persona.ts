// ============================================================
// Two pure functions of actor persona: normalization (createActor) and cached identity (matchImportedActor)
// ============================================================
// Unpacked from engine.ts / imported-cache.ts: Both are answers to "What things count in persona?" You can't live in the same place
// I added a field on one side and forgot to exclude it on the other side (docs/execution-engine.md "Engine-side persona").

import { MAX_WEB_SEARCH_BUDGET_PER_ASK, type PersonaBudget, type PersonaSpec } from "./types.js";

/**
 * persona normalization: the string is treated as system prompt; the display name falls to persona.name.
 *
 * The object persona only takes recognized keys (`budget` only takes legal integers, the rest only string values): it comes from the online JSON of the sandbox, and persona will fall into it as is
 * Journal, cache comparison and host's session creation path - a strange value inserted by a script through type assertion (`model: 42`, redundant
 * keys) should not be moved all the way. The absence of `model` is the "subagent model that runs run".
 */
export function normalizePersona(
  name: string | undefined,
  persona: string | PersonaSpec | undefined,
): PersonaSpec {
  const base: PersonaSpec = {};
  if (typeof persona === "string") {
    base.system = persona;
  } else if (persona !== null && typeof persona === "object") {
    if (typeof persona.name === "string") base.name = persona.name;
    if (typeof persona.system === "string") base.system = persona.system;
    if (typeof persona.model === "string") base.model = persona.model;
    const budget = normalizeBudget(persona.budget);
    if (budget !== undefined) base.budget = budget;
  }
  if (base.name === undefined && name !== undefined) base.name = name;
  return base;
}

/**
 * The parts of persona involved in cache identity comparison: name and system prompt, **excluding `model`**
 * (docs/dynamic-workflow/authoring.md "Choosing a model per subagent").
 *
 * Changing the model and changing the persona are not the same thing: the transcription produced by the old system prompt is connected to the new persona, which is identity confusion, and "this
 * subagent to run another model" is the user's explicit choice of **next** work - with `AmendWorkflow`
 * `subagent_model` The same rule (execution-engine.md "Subagent sessions"): Completed activities are imported as usual,
 * Next live ask run on new model. Counting model into identity, changing a referee's model will cause it to rerun the entire segment.
 */
export function personaIdentity(persona: PersonaSpec): PersonaSpec {
  // `budget` is the same way: increasing the budget is the user's choice for the next work (amend adds the budget after being truncated), and the completed work should not be rerun.
  const { model: _model, budget: _budget, ...identity } = persona;
  void _model;
  void _budget;
  return identity;
}

/**
 * Only valid budget values ​​are left: 0 – an integer from {@link MAX_WEB_SEARCH_BUDGET_PER_ASK}. Compilation period 9013 has blocked other writing methods.
 * The weird value that got here could only come from a type assertion; throw it away and the subagent uses the default budget. Leaving nothing behind means the entire `budget` is absent.
 */
function normalizeBudget(budget: unknown): PersonaBudget | undefined {
  if (budget === null || typeof budget !== "object") return undefined;
  const webSearch = (budget as PersonaBudget).webSearch;
  if (
    typeof webSearch !== "number" ||
    !Number.isInteger(webSearch) ||
    webSearch < 0 ||
    webSearch > MAX_WEB_SEARCH_BUDGET_PER_ASK
  ) {
    return undefined;
  }
  return { webSearch };
}
