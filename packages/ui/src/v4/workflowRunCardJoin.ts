import { workflowRunStepCounts, type WorkflowRunState } from "@pixcode/shared/pixcode-protocol-v4";
import type {
  ConversationRow,
  ConversationRowsPartition,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  PIXCODE_WORKFLOWS_FOR_RUN_MAX_CANDIDATES,
  type PixCodeWorkflowsForRunCandidate,
} from "@pixcode/shared";
import type { WorkflowCausalityGraphData } from "@/components/workflow-graph/types.js";
import type { WorkflowRunCardSummary } from "@/ToolCallBlocks/shared.js";
import { readWorkflowHoleTarget } from "@/ToolCallBlocks/renderers/createWorkflowHoleInput.js";
import { memoizeByRows } from "@/v4/conversationProjectionStore.js";
import {
  isFillWorkflowHoleToolCall,
  isCreateWorkflowToolCall,
  isAmendWorkflowToolCall,
} from "@/lib/workflowToolNames.js";

/**
 * Tool card → connection to dwf run (docs/dynamic-workflow/presentation.md "The tool row").
 *
 * The authoritative source is the `toolCallId` of each run in the `workflowRuns` projection (the schema comment says it is
 * "Tool card → associated key of details page"); the tool row's own output is the only one left under v4
 * The prose picked out by `formatCreateWorkflowModelContent`, `status` / `backgroundTaskId`
 * These structured fields are not on the row at all.
 *
 * It is a pure function rather than a section in the component `useMemo`: counting semantics (settled vs observed) is the only thing here
 * It's worth enumerating rules, and enumerating a Map doesn't require rendering anything.
 */
export function buildWorkflowRunByToolCallId(
  runs: readonly WorkflowRunState[] | undefined,
): ReadonlyMap<string, WorkflowRunCardSummary> {
  const byToolCallId = new Map<string, WorkflowRunCardSummary>();
  for (const run of runs ?? []) {
    // A run without toolCallId has no clickable card and is not included in the table.
    if (!run.toolCallId) continue;
    const { settled, total } = workflowRunStepCounts(run);
    byToolCallId.set(run.toolCallId, {
      runId: run.runId,
      status: run.status,
      ...(run.stopReason === undefined ? {} : { stopReason: run.stopReason }),
      nodesSettled: settled,
      // Scheduled (observed) rather than the total number of entire processes: the number of nodes in a dynamic workflow is determined by the script at runtime.
      nodesTotal: total,
      agents: run.actors.length,
      // Live projection of the entire strip: Card inline timeline with lights, pills and ink.
      run,
      // Recoverability is a status bit (CLI determines by resume gate on run-settled loads, reducer handling), the UI does not derive it.
      ...(run.resumable === true ? { resumable: true as const } : {}),
    });
  }
  return byToolCallId;
}

/**
 * The join table of the runId key (the run state is compact and can be clicked).
 *
 * The tool line of ResumeWorkflowRun is pressed by toolCallId **Never found** run——run.toolCallId crosses in the projection
 * resume follows the original CreateWorkflow line (the intentional semantics of "details page join is continuous", do not change it); and the resume line
 * The display load carries runId (≡ backgroundTaskId ≡ workId), just press runId to connect to the same projection.
 * The identity of the sidebar run tab is also the runId key, and the same tab is opened from the resume line or the original create line.
 */
export function buildWorkflowRunByRunId(
  runs: readonly WorkflowRunState[] | undefined,
): ReadonlyMap<string, WorkflowRunCardSummary> {
  const byRunId = new Map<string, WorkflowRunCardSummary>();
  for (const run of runs ?? []) {
    const { settled, total } = workflowRunStepCounts(run);
    byRunId.set(run.runId, {
      runId: run.runId,
      status: run.status,
      ...(run.stopReason === undefined ? {} : { stopReason: run.stopReason }),
      nodesSettled: settled,
      nodesTotal: total,
      agents: run.actors.length,
      run,
      ...(run.resumable === true ? { resumable: true as const } : {}),
      // Open the associated key of the request: WorkflowRunSidePane and use it to find the CreateWorkflow initiation line (picture and script
      // are on that line). The resume row's own id cannot be used - there is no image in its display.
      ...(run.toolCallId ? { toolCallId: run.toolCallId } : {}),
    });
  }
  return byRunId;
}

/**
 * Who should fill in the `toolCallId` in the request when opening the sidebar run view. It's not the "clicked line", but the one that initiated the run.
 * CreateWorkflow row**——`WorkflowRunSidePane` Use it to find the initiating row in the row window (causalityGraph and script
 * The original text is hung on the display/input parameter of that line; there is no picture in the display of the resume line, filling it in will cause the details page to drop.
 * "It can be seen that there is no such workflow diagram in history"). The projected value is always used when joining summary `toolCallId` with projection; absent
 * The id of the row in the fallback point - the two are equal when the create row is clicked.
 *
 * By the way, to prevent overlay pollution: `openWorkflowRunSidePane` does `{...existing, ...nextTab}` for existing tabs
 * Merge, if the wrong ID is included in the request, the original normal tab will be corrupted.
 */
export function resolveWorkflowRunOpenToolCallId(
  rowToolCallId: string,
  workflowRun: WorkflowRunCardSummary | undefined,
): string {
  return workflowRun?.toolCallId ?? rowToolCallId;
}

/**
 * runId → The set of qids where this run is currently parked. The only data source for Workflow notification manifest's Waiting→Answered rollover.
 *
 * The key is present ⟺ run in the projection (the pendingQuestions of the final state run after cold playback have been cleared by the reducer's run-settled); the value is a Set (possibly empty = the last answer has been completed)
 * a), missing key = run not present (eliminated by 8 caps, neutral Question).
 *
 * When there are zero pendingQuestions, the entire key is absent (an established convention of workflow-runs schema), collapsing into an empty Set.
 */
export function buildWorkflowRunPendingQuestionsByRunId(
  runs: readonly WorkflowRunState[] | undefined,
): ReadonlyMap<string, ReadonlySet<string>> {
  const byRunId = new Map<string, ReadonlySet<string>>();
  for (const run of runs ?? []) {
    byRunId.set(run.runId, new Set((run.pendingQuestions ?? []).map((question) => question.qid)));
  }
  return byRunId;
}

/**
 * The "initiation picture" hanging on a line: the picture is an attribute of **run**,
 * Find it by the toolCallId that initiated the run, regardless of which line it hangs on——
 * - CreateWorkflow tool line: `causalityGraph` of `display.kind === "create_workflow"`;
 * - Hub launches directly without tool line: graph hangs in startup wheel turnHeader / userInput line
 *   `workflowLaunch` metadata (same toolCallId, same display schema).
 *
 * Empty images (not even a single ask / files.* in the script) are not worthy of an empty track and are treated as "no image"; the same judgment as the tool card.
 */
function workflowGraphOfRow(
  row: ConversationRow,
): { toolCallId: string; graph: WorkflowCausalityGraphData } | undefined {
  if (row.kind === "toolCall") {
    const display = row.display;
    if (display?.kind !== "create_workflow") return undefined;
    const graph = display.causalityGraph;
    return graph !== undefined && graph.steps.length > 0
      ? { toolCallId: row.toolCallId, graph }
      : undefined;
  }
  if (row.kind === "turnHeader" || row.kind === "userInput") {
    const launch = row.workflowLaunch;
    const display = launch?.display;
    if (launch === undefined || display?.kind !== "create_workflow") return undefined;
    const graph = display.causalityGraph;
    return graph !== undefined && graph.steps.length > 0
      ? { toolCallId: launch.toolCallId, graph }
      : undefined;
  }
  return undefined;
}

/**
 * Initiate the toolCallId → connection table of the graph, and the row window is built in one go. End of wheel run card (three sources: CreateWorkflow line,
 * ResumeWorkflowRun line, direct start wheel) and run details/script transcript side panel are all taken from this table——
 * "Click on the image to initiate toolCallId search" is only implemented in this place. The row window is bounded. It is normal that the initiating row cannot be found in old conversations.
 * Not an error: there is no picture to provide at this time, the card is returned to a single line header, and the side panel reads "Picture not available".
 */
export function buildWorkflowGraphByToolCallId(
  rows: readonly ConversationRow[] | undefined,
): ReadonlyMap<string, WorkflowCausalityGraphData> {
  const byToolCallId = new Map<string, WorkflowCausalityGraphData>();
  for (const row of rows ?? []) {
    const found = workflowGraphOfRow(row);
    // The turnHeader and userInput of the startup wheel each carry a copy of the same metadata: it is determined at first sight.
    if (found !== undefined && !byToolCallId.has(found.toolCallId)) {
      byToolCallId.set(found.toolCallId, found.graph);
    }
  }
  return byToolCallId;
}

/**
 * runId → the latest successfully completed display (docs/dynamic-workflow/presentation.md "Holes on the timeline"
 * "The model"): The output of the `FillWorkflowHole` line is `CreateWorkflowOutput`, and its `causalityGraph` is a **valid script**
 * The picture of the blank body is already standing in the blank position. The card and side panel take "the run id is your own and the latest display": after completion, it is
 * The completion line was preceded by the initiating line. The line window is read in order, and the later ones overwrite the first ones; only the lines that have been successfully edited are recognized (what can be completed if the lines cannot be edited)
 * It has not been connected to run, and its picture is not of this run). The name is taken out from the `fill` block of display (the blank space after completion has no place on the picture;
 * There is no name in the input parameters of the row - the transcript only stores the model's own input parameters); the type is not displayed on the interface.
 */
export interface WorkflowFillGraph {
  graph: WorkflowCausalityGraphData;
  holeLabels: ReadonlyMap<string, { name: string }>;
}

function readFillRow(
  row: ConversationRow,
): { runId: string; holeId: string; name?: string; graph: WorkflowCausalityGraphData } | undefined {
  if (row.kind !== "toolCall" || row.status !== "success") return undefined;
  if (!isFillWorkflowHoleToolCall(row)) return undefined;
  const display = row.display;
  if (display?.kind !== "create_workflow" || display.ok !== true) return undefined;
  const graph = display.causalityGraph;
  if (graph === undefined || graph.steps.length === 0) return undefined;
  const target = readWorkflowHoleTarget(row.input, display.fill);
  if (target?.runId === undefined || target.holeId === undefined) return undefined;
  return {
    runId: target.runId,
    holeId: target.holeId,
    ...(target.name === undefined ? {} : { name: target.name }),
    graph,
  };
}

export function buildWorkflowFillGraphByRunId(
  rows: readonly ConversationRow[] | undefined,
): ReadonlyMap<string, WorkflowFillGraph> {
  const byRunId = new Map<string, WorkflowFillGraph>();
  for (const row of rows ?? []) {
    const fill = readFillRow(row);
    if (fill === undefined) continue;
    // Name accumulation across completions: The second completion still has the header of the first completion, and its name is only in the input parameters of the first line.
    const labels = new Map(byRunId.get(fill.runId)?.holeLabels ?? []);
    if (fill.name !== undefined) labels.set(fill.holeId, { name: fill.name });
    byRunId.set(fill.runId, { graph: fill.graph, holeLabels: labels });
  }
  return byRunId;
}

/** The only entrance for card and side panel image retrieval: the image of the completed row is the image of the completed row, otherwise press the toolCallId (including the "Configuration" image borrowing rule) to initiate. */
export function resolveWorkflowRunGraphForRun(
  graphs: ReadonlyMap<string, WorkflowCausalityGraphData>,
  fills: ReadonlyMap<string, WorkflowFillGraph> | undefined,
  toolCallId: string | undefined,
  runId: string | undefined,
  runs: readonly WorkflowRunState[] | undefined,
): WorkflowCausalityGraphData | undefined {
  const fill = runId === undefined ? undefined : fills?.get(runId);
  if (fill !== undefined) return fill.graph;
  return toolCallId === undefined ? undefined : resolveWorkflowRunGraph(graphs, toolCallId, runs);
}

/** "Configuration" revised run launch toolCallId prefix (agent cast `settings-<uuid>`, docs/dynamic-workflow/launch.md). */
export const WORKFLOW_SETTINGS_TOOL_CALL_PREFIX = "settings-";

/**
 * Press the toolCallId to retrieve the image, plus the only image borrowing rule:
 * "Configuration" revised run(`settings-…`) before its setting wheels hit the ground——The main agent is in a round of dialogue, and the setting round should wait for that round.
 * End - there is no picture of it in the line window yet. At this time, the picture of the predecessor is borrowed through `resumedFrom`: its script is the copy of the predecessor according to the structure.
 * No other runs are borrowed - the modified script draws a different picture. The precursor itself may also be a "configuration", so it can be traced up the chain with ring protection.
 */
export function resolveWorkflowRunGraph(
  graphs: ReadonlyMap<string, WorkflowCausalityGraphData>,
  toolCallId: string,
  runs: readonly WorkflowRunState[] | undefined,
): WorkflowCausalityGraphData | undefined {
  const visited = new Set<string>();
  let current: string | undefined = toolCallId;
  while (current !== undefined && !visited.has(current)) {
    visited.add(current);
    const graph = graphs.get(current);
    if (graph !== undefined) return graph;
    if (!current.startsWith(WORKFLOW_SETTINGS_TOOL_CALL_PREFIX)) return undefined;
    const settingsToolCallId: string = current;
    const run: WorkflowRunState | undefined = runs?.find(
      (candidate) => candidate.toolCallId === settingsToolCallId,
    );
    const predecessorId: string | undefined = run?.resumedFrom;
    current =
      predecessorId === undefined
        ? undefined
        : runs?.find((candidate) => candidate.runId === predecessorId)?.toolCallId;
  }
  return undefined;
}

/**
 * Transcription of "Which workflow does the model save this run as?" (docs/dynamic-workflow/transcript-and-notifications.md
 * "Which workflow a run is saved as"): The successful `SaveWorkflow` row in the row window, click it to enter the acknowledgment
 * `run_id` goes under that run name.
 *
 * This is a **candidate** rather than a conclusion: the line only says "the model saved this name at the time", and whether the file is still there and whether it is that copy, the reason
 * `workflows/forRun` on the agent side is parsed again. So the output is not read here, and nothing other than success or failure is judged——
 * Lines other than `status === "success"` (compilation failed, rejected, still streaming) were not originally written to the file.
 *
 * The same rules as other connections: pure function, one-pass line window, and identity only recognized in the parameter channel (this does not happen in display).
 */
export type WorkflowSaveCandidate = PixCodeWorkflowsForRunCandidate;

function readWorkflowSaveCandidate(
  row: ConversationRow,
): { runId: string; candidate: WorkflowSaveCandidate } | undefined {
  if (row.kind !== "toolCall" || row.toolName !== "SaveWorkflow" || row.status !== "success") {
    return undefined;
  }
  const input = row.input;
  if (typeof input !== "object" || input === null) return undefined;
  const record = input as Record<string, unknown>;
  const runId = typeof record.run_id === "string" ? record.run_id.trim() : "";
  const name = typeof record.name === "string" ? record.name.trim() : "";
  if (runId.length === 0 || name.length === 0) return undefined;
  const scope = record.scope === "global" || record.scope === "project" ? record.scope : undefined;
  return { runId, candidate: { name, ...(scope === undefined ? {} : { scope }) } };
}

export function buildWorkflowSaveCandidatesByRunId(
  rows: readonly ConversationRow[] | undefined,
): ReadonlyMap<string, readonly WorkflowSaveCandidate[]> {
  const byRunId = new Map<string, WorkflowSaveCandidate[]>();
  for (const row of rows ?? []) {
    const found = readWorkflowSaveCandidate(row);
    if (found === undefined) continue;
    const list = byRunId.get(found.runId) ?? [];
    // Re-saving with the same name (changing the metadata and saving again) leaves only one candidate: parsing it once and parsing it three times have the same answer.
    if (list.some((entry) => entry.name === found.candidate.name)) continue;
    // The candidate upper bound of the protocol is maintained here: the earliest ones are retained in the excess (the ones saved first are more likely to be still there).
    if (list.length >= PIXCODE_WORKFLOWS_FOR_RUN_MAX_CANDIDATES) continue;
    list.push(found.candidate);
    byRunId.set(found.runId, list);
  }
  return byRunId;
}

/**
 * Bug root cause: SessionPane calls selectWorkflowJoinRows every time the snapshot changes (every frame during streaming). Identify each by name
 * The tool line runs regular normalization multiple times. A session of about 8000 lines takes about 1ms per frame, and increases with the history length. The protocol line is immutable and the content changes
 * New objects must be generated, so caching judgment results by row objects does not require invalidation logic; WeakMap will not extend the life of the row.
 * After partitioning, the tail section must be re-filtered every frame. This layer of caching eliminates the need to repeat regularization and normalization for unchanged tool lines in the tail section.
 */
const workflowJoinToolRowVerdicts = new WeakMap<ConversationRow, boolean>();

function isWorkflowJoinToolRow(row: Extract<ConversationRow, { kind: "toolCall" }>): boolean {
  const cached = workflowJoinToolRowVerdicts.get(row);
  if (cached !== undefined) return cached;
  const verdict =
    row.display?.kind === "create_workflow" ||
    isCreateWorkflowToolCall(row) ||
    isAmendWorkflowToolCall(row) ||
    isFillWorkflowHoleToolCall(row) ||
    row.toolName === "SaveWorkflow";
  workflowJoinToolRowVerdicts.set(row, verdict);
  return verdict;
}

/** Ordinary message frames do not affect Workflow connections; the relevant original rows are retained, and dependencies are reused by the caller after shallow comparison. */
export function selectWorkflowJoinRows(
  rows: readonly ConversationRow[] | undefined,
): ConversationRow[] {
  return (rows ?? []).filter((row) => {
    if (row.kind === "turnHeader" || row.kind === "userInput")
      return row.workflowLaunch !== undefined;
    return row.kind === "toolCall" && isWorkflowJoinToolRow(row);
  });
}

const workflowJoinRowsByRows = memoizeByRows(selectWorkflowJoinRows);

/**
 * The result is the same as selectWorkflowJoinRows(history ++ tail); the history segment results are cached by reference, and only the tail wheel is filtered each frame.
 * When the tail wheel has no relevant rows, it directly returns the history segment array, and the caller's shallow comparison does not need to compare item by item.
 */
export function selectWorkflowJoinRowsInPartition(
  partition: ConversationRowsPartition | null,
): ConversationRow[] {
  if (!partition) return [];
  const history = workflowJoinRowsByRows(partition.history);
  const tail = workflowJoinRowsByRows(partition.tail);
  return tail.length === 0 ? history : [...history, ...tail];
}
