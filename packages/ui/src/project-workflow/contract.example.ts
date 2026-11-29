import type {
  WorkflowRunSaveController,
  WorkflowRunSaveSubmit,
} from "@/project-workflow/contract.js";
/** Whether the save is successful or not is returned by the Agent. The caller cannot mark the card as saved in advance. */
export function saveCompletedRun(
  controller: Pick<WorkflowRunSaveController, "save">,
  input: WorkflowRunSaveSubmit,
) {
  return controller.save(input);
}
