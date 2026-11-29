import type { ToolEntry } from "../types.js";
export {
  AmendWorkflowInputSchema,
  FillWorkflowHoleInputSchema,
  ListModelsInputSchema,
} from "@pixcode/contracts";

/** Reuse the original ToolEntry and executor contract, without wrapping the handler or copying the tool configuration. */
export interface WorkflowToolEntrypoints {
  readonly amendWorkflow: ToolEntry;
  readonly listModels: ToolEntry;
  readonly fillWorkflowHole: ToolEntry;
}
