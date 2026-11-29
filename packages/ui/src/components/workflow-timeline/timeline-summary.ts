import { workflowRunStepCounts, type WorkflowRunState } from "@pixcode/shared/pixcode-protocol-v4";
import type { WorkflowCausalityGraphData } from "@/components/workflow-graph/types.js";
import { workflowSubagentModelCardLabel } from "./subagent-model-label.js";
import type { WorkflowTimelineModel } from "./timeline-model.js";

/**
 * Copywriting material for card header details and footer summary lines. The summary line for the sidebar status header also reads here - the same run must say the same thing on both sides.
 *
 * Pure function + injected formatMessage: The lightweight intl of this warehouse does not have ICU plural, and singular and plural numbers each have a key.
 */
type FormatMessage = (
  descriptor: { id: string },
  values?: Record<string, string | number>,
) => string;

export interface TimelineCounts {
  phases: number;
  /** The number of unique sub-agent lanes (synthetic lanes are not counted). */
  agents: number;
  steps: number;
}

export function timelineCounts(
  model: WorkflowTimelineModel,
  graph: WorkflowCausalityGraphData | undefined,
): TimelineCounts {
  const lanes = new Set<string>();
  for (const station of model.stations) {
    for (const pill of station.pills) if (pill.laneClass === "agent") lanes.add(pill.lane.id);
  }
  // The draft does not draw pills, and the subagent number is given directly by the scanner.
  const agents = model.draft?.agents ?? lanes.size;
  return { agents, phases: model.stations.length, steps: graph?.steps.length ?? 0 };
}

/** The maximum number of rounds that a station on the loop has visited; 0 when there is no loop or it has not yet arrived. */
export function timelineRounds(model: WorkflowTimelineModel): number {
  let rounds = 0;
  for (const station of model.stations) {
    if (station.onLoop && station.rounds > rounds) rounds = station.rounds;
  }
  return rounds;
}

function count(format: FormatMessage, one: string, many: string, value: number): string {
  return format({ id: value === 1 ? one : many }, { count: value.toLocaleString() });
}

/**
 * The right side of the confirmation window header only says the number of stages—the number of subagents and the number of steps.
 * You can see it at a glance on the timeline below, and repeating it at the top is just noise.
 */
export function workflowPhasesDetail(
  format: FormatMessage,
  model: WorkflowTimelineModel,
  graph: WorkflowCausalityGraphData | undefined,
): string {
  const counts = timelineCounts(model, graph);
  // Open spaces are not counted as stages (docs/dynamic-workflow/presentation.md "Holes on the timeline"): "2 stages · 2 spaces".
  const holes = model.stations.filter(
    (station) => station.hole !== undefined && station.hole.state !== "filled",
  ).length;
  const phases = count(
    format,
    "chat.toolCall.workflow.card.phase",
    "chat.toolCall.workflow.card.phases",
    counts.phases - holes,
  );
  return holes === 0
    ? phases
    : `${phases} · ${count(format, "chat.toolCall.workflow.card.hole", "chat.toolCall.workflow.card.holes", holes)}`;
}

/** The section of the sub-agent: count the running hours during the work, and count the total after finishing (the projection or static image is larger). */
function agentsPart(
  format: FormatMessage,
  model: WorkflowTimelineModel,
  run: WorkflowRunState | undefined,
): string {
  if (run !== undefined && (run.status === "pending" || run.status === "running")) {
    const working = run.actors.filter((actor) => actor.status === "running").length;
    return count(
      format,
      "chat.toolCall.workflow.card.agentWorking",
      "chat.toolCall.workflow.card.agentsWorking",
      working,
    );
  }
  const agents = Math.max(run?.actors.length ?? 0, timelineCounts(model, undefined).agents);
  return count(
    format,
    "chat.toolCall.workflow.card.agent",
    "chat.toolCall.workflow.card.agents",
    agents,
  );
}

/**
 * Details on the right side of the card header: **Only the number of stages and sub-agents** (Don’t say "step" on the card, just leave
 * stages and subagents). Under preparation / To be confirmed, the number of static images is the same; after connecting to run, the number of stages remains unchanged and the number of sub-agents is changed to
 * "n jobs in progress" (running) or total (finished). The number of steps, tokens, rounds, and products are no longer on the list - they remain
 * The summary row of the run details page (`workflowSummaryParts`).
 */
export function workflowHeaderDetail(
  format: FormatMessage,
  model: WorkflowTimelineModel,
  graph: WorkflowCausalityGraphData | undefined,
  run: WorkflowRunState | undefined,
  /**
   * Subagent model name (parsed, see subagent-model-label.ts): the detail string already says "several subagents", model name
   * Following it is the final paragraph, the same light text - no chip, no prefix. Strength and specification strings are left to the tooltip.
   * This section is missing for runs that have not specified a model.
   */
  subagentModelName?: string,
): string {
  const parts = [workflowPhasesDetail(format, model, graph), agentsPart(format, model, run)];
  if (subagentModelName !== undefined) {
    parts.push(subagentModelName);
  }
  return parts.join(" · ");
}

/**
 * Header detail string + its tooltip, calculated at once: the two cards (v4 round end summary, old host running card) must say the same sentence,
 * Therefore, "whether to add the model name" and "what to put in the tooltip" are only implemented in this way. When the timeline model cannot be built, the whole part is absent.
 */
export function workflowCardDetail(
  format: FormatMessage,
  model: WorkflowTimelineModel | undefined,
  graph: WorkflowCausalityGraphData | undefined,
  run: WorkflowRunState | undefined,
  /** providerId → provider name; if absent, the name will be returned to bare modelId (provider id will never be displayed). */
  providerName?: (providerId: string) => string | undefined,
): { detail: string; title?: string } | undefined {
  if (model === undefined) {
    return undefined;
  }
  const subagentModel = workflowSubagentModelCardLabel(run?.subagentModel, {
    formatMessage: format,
    ...(providerName === undefined ? {} : { providerName }),
  });
  return {
    detail: workflowHeaderDetail(format, model, graph, run, subagentModel?.name),
    ...(subagentModel === undefined ? {} : { title: subagentModel.title }),
  };
}

/**
 * Each section of the summary line of the run details page: `1 agent working · 4/7 steps · 42,118 tokens · round 2`; the final state is replaced by
 * `3 agents · 11/11 steps · … · 3 rounds · 2 artifacts`. The return value is just a string, with separators drawn by the rendering party.
 * The last number is the **product** (the output delivered to the user by the script through `artifact.*`), not the `report` entry: the Results area has
 * Withdraw, "results" no longer has a landing point on the screen.
 * Cards in the chat (tool card footer, round end summary) no longer use it - the cards only say stages and sub-agents
 * (`workflowHeaderDetail`); Only the details page of this line is left to be read.
 */
export function workflowSummaryParts(
  format: FormatMessage,
  model: WorkflowTimelineModel,
  run: WorkflowRunState,
  options: {
    tokens?: boolean;
    /**
     * Subagent model name (parsed, see subagent-model-label.ts): when present is the **first paragraph** of the summary line -
     * This line is originally "a few numbers of this run", and model is its first word. The status header therefore no longer places the model chip.
     */
    subagentModelName?: string;
  } = {},
): string[] {
  const parts: string[] = [];
  if (options.subagentModelName !== undefined) {
    parts.push(
      format(
        { id: "chat.toolCall.workflow.run.subagentModel.label" },
        { model: options.subagentModelName },
      ),
    );
  }
  const active = run.status === "pending" || run.status === "running";
  if (active) {
    const working = run.actors.filter((actor) => actor.status === "running").length;
    parts.push(
      count(
        format,
        "chat.toolCall.workflow.card.agentWorking",
        "chat.toolCall.workflow.card.agentsWorking",
        working,
      ),
    );
  } else {
    const agents = Math.max(run.actors.length, timelineCounts(model, undefined).agents);
    parts.push(
      count(
        format,
        "chat.toolCall.workflow.card.agent",
        "chat.toolCall.workflow.card.agents",
        agents,
      ),
    );
  }
  // The only implementation of step counting @pixcode/shared: inside the table + outside the table (instances that do not enter the table after hitting the boundary are still counted as steps).
  const { settled, total } = workflowRunStepCounts(run);
  parts.push(format({ id: "chat.toolCall.workflow.card.steps" }, { done: settled, total }));
  if (options.tokens !== false) {
    parts.push(
      format(
        { id: "chat.toolCall.workflow.card.tokens" },
        { count: run.usage.spentTokens.toLocaleString() },
      ),
    );
  }
  const rounds = timelineRounds(model);
  if (rounds >= 2) {
    parts.push(
      active
        ? format({ id: "chat.toolCall.workflow.card.round" }, { count: rounds })
        : format({ id: "chat.toolCall.workflow.card.rounds" }, { count: rounds }),
    );
  }
  const artifacts = run.artifacts?.length ?? 0;
  if (artifacts > 0) {
    parts.push(
      count(
        format,
        "chat.toolCall.workflow.card.artifact",
        "chat.toolCall.workflow.card.artifacts",
        artifacts,
      ),
    );
  }
  return parts;
}
