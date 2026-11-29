// Complete the pure logic of "Save/Run again" card (docs/dynamic-workflow/transcript-and-notifications.md
// "Saving the run, and running it again"): name rules, drop point preview, and the message handed to PixCode.
//
// The reason for splitting components into files is the same as globalWorkflowGroupHelpers: these decisions should be able to be tested independently without React.
import type { PixCodeSavedWorkflowScope } from "@pixcode/shared";

/**
 * The legal form of the name, identical verbatim to the agent-side `isValidSavedWorkflowName` (@pixcode/contracts).
 * What I write again here is not to repeat the implementation but **pre-echo**: every time the user types a character, he must know whether this name can be used as a file name.
 * And that rule itself (character set + length + not `.` / `..`) is the line of defense that the path traverses, and neither side can let it loose.
 * The real verdict remains with the agent: here the only responsibility is to speak clearly before clicking.
 */
const SAVED_WORKFLOW_NAME_PATTERN = /^[A-Za-z0-9_.-]+$/u;
export const SAVED_WORKFLOW_NAME_MAX_CHARS = 64;

export function isValidSavedWorkflowNameText(name: string): boolean {
  if (name.length === 0 || name.length > SAVED_WORKFLOW_NAME_MAX_CHARS) return false;
  if (!SAVED_WORKFLOW_NAME_PATTERN.test(name)) return false;
  return name.replaceAll(".", "").length > 0;
}

/**
 * Drop point preview. Write the relative path for the project file (this is what the user sees in his own warehouse), and write the home directory path starting with `~` for the global file.
 * ——That is the home directory of the **agent machine**, so the remote project does not give the global file option at all.
 */
export function savedWorkflowPathPreview(scope: PixCodeSavedWorkflowScope, name: string): string {
  const file = `${name}.dwf.ts`;
  return scope === "global" ? `~/.pixcode/workflows/${file}` : `.pixcode/workflows/${file}`;
}

export interface WorkflowSaveDraft {
  name: string;
  scope: PixCodeSavedWorkflowScope;
  description: string;
}

/**
 * The draft of the moment when the elastic layer opens.
 *
 * The name is only prefilled if the run name itself satisfies the file name rules: the run name is the model's label in the user's language.
 * ("PR Hierarchical Review·Security/Performance/Architecture"), plugging it into the name box will only get a value that will inevitably report an error.
 * The description in turn prefills the run name - it is exactly the sentence "What does this workflow do", and this is what is required on the hub card.
 */
export function initialWorkflowSaveDraft(input: {
  runName?: string;
  scope?: PixCodeSavedWorkflowScope;
}): WorkflowSaveDraft {
  const runName = input.runName?.trim() ?? "";
  return {
    name: isValidSavedWorkflowNameText(runName) ? runName : "",
    scope: input.scope ?? "project",
    description: runName,
  };
}

/**
 * The user message sent by "Let PixCode help me refine and save" (docs/dynamic-workflow/transcript-and-notifications.md
 * "The message the lead sends"). The same precedent as the hub's "promoting to the global situation": GUI writing, automatic publishing, and no user confirmation.
 *
 * Three things must be in the message: **refined** rather than copied (otherwise this path is no different from "direct save"), and that the user has already filled it out
 * Those fields, and `run_id` - it is the **only** persistent connection between this run and the definition saved under a different name for the model
 * (launch.md "`SaveWorkflow`"). The script does not enter the message: the model already has the call to initiate this run.
 */
export function buildWorkflowSaveRequestPrompt(input: {
  locale: string;
  runId: string;
  runName?: string;
  name: string;
  scope: PixCodeSavedWorkflowScope;
  description: string;
}): string {
  const name = input.name.trim();
  const description = input.description.trim();
  const runName = input.runName?.trim();
  const target =
    input.scope === "global"
      ? 'save it as a global workflow (scope: "global")'
      : "save it to this project";
  return [
    `Please distill the workflow that just finished${runName ? ` ("${runName}")` : ""} into a reusable one and ${target} with SaveWorkflow:`,
    "1. Use the script this run actually executed; do not change its logic.",
    "2. Lift the values that change between runs into args (with descriptions and sensible defaults), and write description and whenToUse.",
    name.length > 0
      ? `3. Name it \`${name}\`.`
      : "3. Pick the name yourself (letters, digits and - _ . only).",
    description.length > 0 ? `4. For the description, start from: ${description}` : "",
    `5. Pass run_id: "${input.runId}" to SaveWorkflow, so that run can tell it has been saved.`,
  ]
    .filter((line) => line.length > 0)
    .join("\n");
}
