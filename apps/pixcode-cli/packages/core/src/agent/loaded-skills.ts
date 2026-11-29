// ============================================================
// "Has a certain skill been loaded in this history?" (docs/dynamic-workflow/authoring.md "The authoring surface")
// ============================================================
// The skill gate of the workflow creation tool (tool/handlers/workflow-skill-gate.ts) asks this sentence. The criterion is deliberately taken from
// The runtime provider makes the history visible, rather than creating a separate session-level Set: the history is what the model remembers at the moment -
// compaction squeezes out the Skill call, and the skill text is no longer there, so the door should be closed again; resume / rewind
// When history is reconstructed, the answers are reconstructed along with it, without the need for a second set of hydration.

import type { RuntimeMessageEntry } from "./message-history.js";

const SKILL_TOOL_NAME = "Skill";

/**
 * Is there a successful `Skill` call in the history that loaded `skillName`.
 *
 * Success = The call made by assistant has a corresponding tool result entry and is not an error. Only sent but no results (still running, rejected)
 * or the result `isError` does not count. The skill name recognizes both the current form `{ skill }` and the old form `{ name }`
 * (SkillInputSchema of contracts accepts both).
 */
export function sessionHasLoadedSkill(
  entries: readonly RuntimeMessageEntry[],
  skillName: string,
): boolean {
  const pendingCallIds = new Set<string>();
  for (const entry of entries) {
    if (entry.kind === "attachment") continue;
    const message = entry.message;
    if (message.role === "assistant") {
      for (const call of message.toolCalls ?? []) {
        if (call.name === SKILL_TOOL_NAME && skillInputNames(call.input) === skillName) {
          pendingCallIds.add(call.id);
        }
      }
      continue;
    }
    if (
      message.role === "tool" &&
      message.toolCallId !== undefined &&
      pendingCallIds.has(message.toolCallId) &&
      message.isError !== true
    ) {
      return true;
    }
  }
  return false;
}

function skillInputNames(input: unknown): string | undefined {
  if (input === null || typeof input !== "object") return undefined;
  const fields = input as { skill?: unknown; name?: unknown };
  if (typeof fields.skill === "string") return fields.skill;
  if (typeof fields.name === "string") return fields.name;
  return undefined;
}
