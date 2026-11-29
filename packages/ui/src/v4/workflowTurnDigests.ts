import type {
  WorkflowLaunchMeta,
  WorkflowSettingsAmendMeta,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { WorkflowCausalityGraphData } from "@/components/workflow-graph/types.js";
import type { WorkflowRunCardSummary } from "@/ToolCallBlocks/fileSummaryTypes.js";
import { readWorkflowName } from "@/ToolCallBlocks/renderers/createWorkflowInput.js";
import type { AssistantWorkRow } from "@/v4/conversationTurnFlowItems.js";
import type { WorkflowFillGraph } from "@/v4/workflowRunCardJoin.js";

/**
 * Analysis of end-of-round run cards: which **sources** are named in this round
 * A run. Pure function, along the same lines as `resolveCronAutomationTurnCards`.
 *
 * Three sources, one rule - every source that names runId will produce a card:
 * - Directly launch the wheel (`unit.workflowLaunch`): metadata comes with runId/toolCallId/
 *   Name; it is the only rendering this round (the user row is not visible).
 * - CreateWorkflow line: join by toolCallId (projection `run.toolCallId` is the initiating line); the line itself does not name runId,
 *   Therefore, lines that are not connected to run (rejected/cannot be edited) are not stuck.
 * - ResumeWorkflowRun line: display payload with runId (the projected toolCallId is inherited across resume from the initiating line, by toolCallId
 *   can never be found).
 *
 * The picture is the attribute of run: press the **initiate** toolCallId of run to get it from the chart created by the host, regardless of which line the card is hung on - the resume line
 * So the same picture as the initiating row. The source of live projection (elimination/cold recovery) that cannot be connected is still stuck, `summary` is absent, and the card returns to neutral
 * Single line. Only one card is produced in the same round with the same run (first source).
 *
 * One exception: the in-place settings wheel (`rowOnly`) names a run, but neither starts it nor restores it - it just changes it
 * The maximum concurrency limit for that run. The run's card is already in the round it was activated, so this source only comes out of the top row.
 */
export interface WorkflowTurnDigest {
  key: string;
  /** The source id where this card is hung (replaced with the initiating row id via `resolveWorkflowRunOpenToolCallId` when opening the side panel). */
  toolCallId: string;
  runId: string;
  /** Script `name`; in its absence, the name is localized by the renderer. */
  name: string | undefined;
  graph: WorkflowCausalityGraphData | undefined;
  /** The name and type of the completed blank space (brought by the completed line parameters); only available in the completed run. */
  holeLabels?: WorkflowFillGraph["holeLabels"];
  /** Join summary of the live projection; absent = run is not in the projection, the card returns to a neutral single line ("ended"). */
  summary: WorkflowRunCardSummary | undefined;
  /**
   * Setup wheel: The run of this card is "setup"
   * Which run was revised from and what was changed. When on the field, there is an extra line above the card "Adjusted Settings · ..."; `at` is the time of that round.
   */
  settings?: { amend: WorkflowSettingsAmendMeta; at?: number };
  /**
   * **Only output that line, no card**: Setting wheel that takes effect locally (only changes the concurrency limit, run is flying again, `amend` is not included
   * `predecessorRunId`; docs/dynamic-workflow/concurrency.md). The run named by it has not been replaced and its identity has not changed.
   * The card is already in the round it started in - drawing another here will read as a second run. Always with `settings`.
   */
  rowOnly?: true;
}

interface WorkflowTurnDigestSource {
  workflowLaunch?: WorkflowLaunchMeta;
  assistantWorkRows: readonly AssistantWorkRow[];
  /** The start time of this round (set the time of the row of the round). */
  startedAt?: number;
}

interface WorkflowTurnDigestJoin {
  byToolCallId?: ReadonlyMap<string, WorkflowRunCardSummary>;
  byRunId?: ReadonlyMap<string, WorkflowRunCardSummary>;
  graphByToolCallId?: ReadonlyMap<string, WorkflowCausalityGraphData>;
  /** runId → The latest completed valid script graph (`buildWorkflowFillGraphByRunId`): get it after completion, not the initiating line. */
  fillGraphByRunId?: ReadonlyMap<string, WorkflowFillGraph>;
}

export function resolveWorkflowTurnDigests(
  unit: WorkflowTurnDigestSource,
  join: WorkflowTurnDigestJoin,
): WorkflowTurnDigest[] {
  const digests: WorkflowTurnDigest[] = [];
  const seen = new Set<string>();
  // The graph is an attribute of run ("The model" of "Holes on the timeline" in docs/dynamic-workflow/presentation.md):
  // The completed run takes the picture of the latest completed line, otherwise press launch toolCallId.
  const graphOf = (originToolCallId: string | undefined, runId: string) =>
    join.fillGraphByRunId?.get(runId)?.graph ??
    (originToolCallId === undefined ? undefined : join.graphByToolCallId?.get(originToolCallId));

  const launch = unit.workflowLaunch;
  if (launch !== undefined) {
    // Locally effective setting wheel: `amend` without predecessorRunId (absence means "there is no predecessor, the one who changes is himself",
    // workflow-row-meta.ts). It's the only source that names run but doesn't "start/resume it", so
    // **Does not count** the card playing quota in this round - the source that actually initiated this run in the same round will play its card as usual.
    const rowOnly = launch.amend !== undefined && launch.amend.predecessorRunId === undefined;
    if (!rowOnly) seen.add(launch.runId);
    digests.push({
      graph: graphOf(launch.toolCallId, launch.runId),
      ...(join.fillGraphByRunId?.get(launch.runId) === undefined
        ? {}
        : { holeLabels: join.fillGraphByRunId.get(launch.runId)!.holeLabels }),
      key: `launch:${launch.toolCallId}`,
      name: launch.name,
      runId: launch.runId,
      summary: join.byRunId?.get(launch.runId),
      toolCallId: launch.toolCallId,
      ...(rowOnly ? { rowOnly: true as const } : {}),
      ...(launch.amend === undefined
        ? {}
        : {
            settings: {
              amend: launch.amend,
              ...(unit.startedAt === undefined ? {} : { at: unit.startedAt }),
            },
          }),
    });
  }

  for (const row of unit.assistantWorkRows) {
    if (row.kind !== "toolCall") continue;
    const created = join.byToolCallId?.get(row.toolCallId);
    if (created !== undefined) {
      if (seen.has(created.runId)) continue;
      seen.add(created.runId);
      digests.push({
        graph: graphOf(row.toolCallId, created.runId),
        ...(join.fillGraphByRunId?.get(created.runId) === undefined
          ? {}
          : { holeLabels: join.fillGraphByRunId.get(created.runId)!.holeLabels }),
        key: `${row.rowId}:${row.toolCallId}`,
        name: readWorkflowName(row.input),
        runId: created.runId,
        summary: created,
        toolCallId: row.toolCallId,
      });
      continue;
    }
    if (row.display?.kind !== "resume_workflow_run") continue;
    const runId = row.display.runId;
    if (seen.has(runId)) continue;
    seen.add(runId);
    const resumed = join.byRunId?.get(runId);
    digests.push({
      // The initiating row id is only known when connected to the projection; there is no picture to be found for resume cards that are not in the projection.
      graph: graphOf(resumed?.toolCallId, runId),
      ...(join.fillGraphByRunId?.get(runId) === undefined
        ? {}
        : { holeLabels: join.fillGraphByRunId.get(runId)!.holeLabels }),
      key: `${row.rowId}:${row.toolCallId}`,
      name: undefined,
      runId,
      summary: resumed,
      toolCallId: row.toolCallId,
    });
  }
  return digests;
}
