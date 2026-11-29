import {
  isSyntheticLaneId,
  type WorkflowCausalityGraphData,
} from "@/components/workflow-graph/types.js";
import { isPlainRecord } from "@/ToolCallBlocks/renderers/createWorkflowInput.js";

/**
 * The target of the FillWorkflowHole row is blank (docs/dynamic-workflow/presentation.md "The fill row"): `run_id` /
 * `hole_id` comes from the input parameters of the line (written by the model); **The name, draft path and line number come from the `fill` block of display**, and the tool parses it from
 * The blank space is written into the output and projected as it is. The `hole` block in the input parameter is backfilled by resolveInput for permission rules, transcript
 * Do not save it (2026-09-28 First Solitaire test: the row title that only reads input parameters became `hole#1`) - it is still read here, just for the confirmation window
 * Get the path to parse the input parameters. When display is present, display will prevail. Detach (max-lines gate) from createWorkflowInput.ts.
 */
export interface WorkflowHoleTarget {
  runId: string | undefined;
  holeId: string | undefined;
  name: string | undefined;
  draftPath: string | undefined;
  line: number | undefined;
}

/** display's `fill` block (same shape as shared's toolCallCreateWorkflowDisplaySchema.fill), unparsed as is. */
export interface WorkflowDisplayFill {
  siteId: string;
  name: string;
  draftPath?: string;
  line?: number;
}

function trimmed(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text.length > 0 ? text : undefined;
}

export function readWorkflowHoleTarget(
  input: unknown,
  fill?: WorkflowDisplayFill,
): WorkflowHoleTarget | undefined {
  if (!isPlainRecord(input)) return undefined;
  const hole = isPlainRecord(input.hole) ? input.hole : undefined;
  const line = fill?.line ?? hole?.line;
  return {
    runId: trimmed(input.run_id),
    holeId: trimmed(input.hole_id) ?? trimmed(fill?.siteId),
    name: trimmed(fill?.name) ?? trimmed(hole?.name),
    draftPath: trimmed(fill?.draftPath) ?? trimmed(hole?.draft_path),
    line: typeof line === "number" && Number.isInteger(line) && line > 0 ? line : undefined,
  };
}

/** Completion body (`script`): The same channel as the script of CreateWorkflow, from which the pen sweep stage of the flow draft is drawn. */
export function readWorkflowHoleBody(input: unknown): string | undefined {
  return isPlainRecord(input) && typeof input.script === "string" ? input.script : undefined;
}

/**
 * Several stages and sub-agents are written down in one completion ("Blank has been completed · {name} · {k} stages · {m} sub-agents"):
 * Stages and sites with `fill === holeId` on the graph of the valid script. Leaving your own stage blank (stageless completion) does not count as a stage.
 */
export function workflowFillCounts(
  graph: WorkflowCausalityGraphData | undefined,
  holeId: string,
): { phases: number; agents: number } {
  if (graph === undefined) return { agents: 0, phases: 0 };
  const phases = (graph.phases ?? []).filter((phase) => phase.fill === holeId).length;
  const lanes = new Set<string>();
  for (const step of graph.steps) {
    // Open inner spaces (kind `hole`, lane `main`) written in by completion are not subagents.
    if (step.fill === holeId && step.kind !== "hole" && !isSyntheticLaneId(step.lane)) {
      lanes.add(step.lane);
    }
  }
  return { agents: lanes.size, phases };
}
