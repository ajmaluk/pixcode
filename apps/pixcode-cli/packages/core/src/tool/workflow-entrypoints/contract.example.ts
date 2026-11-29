import type { WorkflowToolEntrypoints } from "./contract.js";
import type { ToolRegistry } from "../registry.js";

/** Only register the existing entrance; the call still enters the public scheduling, parameter verification and approval chain. */
export function exampleWorkflowToolEntrypoints(
  registry: Pick<ToolRegistry, "register">,
  entries: WorkflowToolEntrypoints,
): void {
  registry.register(entries.amendWorkflow);
  registry.register(entries.listModels);
  registry.register(entries.fillWorkflowHole);
}
