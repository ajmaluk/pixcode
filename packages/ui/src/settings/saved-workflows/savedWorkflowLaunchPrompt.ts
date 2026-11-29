// Hub's "Create via Conversation/Revise in Conversation" pre-filled copy.
// They are ordinary user messages: only pre-filled drafts, not automatically sent, and the user then writes what they want to change/build.
// Exception for "promote to global" copy (buildSavedWorkflowPromotePrompt): it acts as createSession.firstInput
// **Automatically sent**, so the complete command instead of the beginning.

/** "Revise in conversation": only pre-filled, not automatically sent - the user then writes what they want to change. */
export function buildSavedWorkflowRevisePrompt(input: {
  name: string;
  path: string;
  locale: string;
  scope?: "project" | "global";
}): string {
  // When revising the global file, add the sentence "Keep scope: "global"" to allow the model to fall back to the same file when overwritten and saved.
  const globalReminder =
    input.scope === "global" ? 'It is a global workflow; keep scope: "global" when saving. ' : "";
  return `Please revise the saved workflow "${input.name}" (${input.path}): ${globalReminder}`;
}

/** Empty / Top column "Created through conversation": Prefill a beginning. */
export function buildSavedWorkflowCreatePrompt(
  _locale: string,
  scope?: "project" | "global",
): string {
  if (scope === "global") {
    return 'Help me design a workflow and save it as a global workflow (scope: "global") with SaveWorkflow once it works: ';
  }
  return "Help me design a workflow and save it to this project once it works: ";
}

/**
 * "Promote to global": A complete command to summarize the project file into a global file (sent automatically, not pre-filled at the beginning).
 *
 * Just give the name and path, and the model will read the file by itself. Lists are user-adjusted: read → find repository-specific citations → extract args or neutral
 * Expression → Maintain causal structure → SaveWorkflow(scope: "global", name can be changed) → Summary; you can say no when naturally binding projects.
 * It is clearly stated that "do not modify the original file": two copies coexist and user self-deletion is the established boundary (invariant 9).
 */
export function buildSavedWorkflowPromotePrompt(input: {
  name: string;
  path: string;
  locale: string;
}): string {
  return [
    `Promote the saved project workflow "${input.name}" (${input.path}) to a global workflow. Global workflows are visible to every project and can run from any of them, so it must not depend on anything in this repository. Follow these steps:`,
    "1. Read the file and understand its causal structure (which subagents, in what order, with what hand-offs).",
    "2. Find everything that refers to this repository: concrete paths, commands, directory layout, naming conventions, branch names, and so on.",
    "3. Lift those into `args` declarations (with descriptions and sensible defaults) or rewrite them in project-neutral terms, keeping the causal structure intact.",
    '4. Save it with SaveWorkflow using scope: "global". Keep the name or pick a better one. Do not modify the original project workflow file.',
    "5. Finish with a short summary of what you generalized and which points became arguments.",
    "If the workflow is inherently bound to this project and cannot be generalized meaningfully, say why and stop without saving.",
  ].join("\n");
}
