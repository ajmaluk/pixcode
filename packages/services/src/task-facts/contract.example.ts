import type { TaskFactsContract, TaskFactTarget } from "#src/task-facts/contract.js";
/** The caller sends the intent; it cannot update the local header or create a new retry queue first. */
export async function renameTaskExample(facts: TaskFactsContract, target: TaskFactTarget) {
  return facts.mutate(target, { type: "rename", title: "Review project" });
}
