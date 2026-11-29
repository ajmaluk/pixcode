import type {
  WorkflowRunPendingQuestion,
  WorkflowRunState,
} from "@pixcode/shared/pixcode-protocol-v4";
import { laneDisplayName } from "@/components/workflow-graph/lane-name.js";
import { phaseDisplayName } from "@/components/workflow-graph/phase-name.js";
import type { WorkflowCausalityGraphData } from "@/components/workflow-graph/types.js";
import type {
  TimelinePill,
  WorkflowTimelineModel,
} from "@/components/workflow-timeline/timeline-model.js";
import { pillActivity } from "@/components/workflow-timeline/timeline-pill-activity.js";
import { pillInstanceKey } from "@/components/workflow-timeline/roster-model.js";
import {
  WorkflowAgentPill,
  type WorkflowAgentPillOpen,
} from "@/components/workflow-timeline/WorkflowAgentPill.js";
import { WorkflowRunQuestionRow } from "@/app-shell/WorkflowRunQuestionRow.js";
import {
  SpinePillTrailer,
  type useWorkflowActorModelLabels,
} from "@/app-shell/WorkflowRunSpineParts.js";
import type { WorkflowActorInstance } from "@/app-shell/workflowRunPanel.js";

/**
 * Wiring of pills on the spine of the detail page (docs/dynamic-workflow/presentation.md "The spine"). from
 * WorkflowRunPhaseList.tsx demolition (max-lines door): Here we only care about the opening and closing, placement and blank space of the nodes, how to name the pills, how to open them,
 * Everything written on the tail groove is here. Pure function factory: The list is called once per frame to get three closures, without its own state.
 */
type FormatMessage = (
  descriptor: { id: string },
  values?: Record<string, string | number>,
) => string;

export interface PhasePillRenderers {
  nameOf: (pill: TimelinePill) => string;
  pillProps: (pill: TimelinePill) => Parameters<typeof WorkflowAgentPill>[0];
  renderPill: (pill: TimelinePill) => JSX.Element;
}

export function phasePillRenderers({
  actorModels,
  format,
  graph,
  model,
  now,
  onOpenActor,
  onOpenWorkspace,
  questionsByInstance,
  run,
}: {
  model: WorkflowTimelineModel;
  graph: WorkflowCausalityGraphData;
  run: WorkflowRunState | undefined;
  format: FormatMessage;
  actorModels: ReturnType<typeof useWorkflowActorModelLabels>;
  questionsByInstance: ReadonlyMap<string, WorkflowRunPendingQuestion[]>;
  now: number;
  onOpenActor?: (instance: WorkflowActorInstance) => void;
  onOpenWorkspace?: (phaseId: string) => void;
}): PhasePillRenderers {
  const pillKey = pillInstanceKey;
  const nameOf = (pill: TimelinePill) => pill.runtimeName ?? laneDisplayName(pill.lane, format);
  const phaseNameOf = (phaseId: string) => {
    const station = model.stations.find((candidate) => candidate.id === phaseId);
    return station === undefined ? phaseId : phaseDisplayName(station.naming, format);
  };

  // Then hand over the slot identity: if the session id is present, then go with it; if not, open the placeholder tab.
  const openActor = (pill: TimelinePill) => {
    const slot = pill.slot;
    if (onOpenActor === undefined || slot === undefined) return;
    const sessionId = pill.instance?.sessionId;
    onOpenActor({
      ordinal: slot.ordinal,
      ...(sessionId === undefined ? {} : { sessionId }),
      siteId: slot.siteId,
      status:
        pill.status === "running"
          ? "running"
          : pill.status === "done" || pill.status === "failed"
            ? "completed"
            : "waiting",
      ...(pill.runtimeName === undefined ? {} : { name: pill.runtimeName }),
    });
  };

  /** Common wiring for pills (name, status, openable); the entire row of pills is shared with the "List All" closely packed pills. */
  const pillProps = (pill: TimelinePill) => {
    const label = nameOf(pill);
    const openable = onOpenActor !== undefined && pill.slot !== undefined;
    // The same script line opens the syntax: open the entire run script transcript and fall to the first card of this station.
    const workspacePhaseId = onOpenWorkspace === undefined ? undefined : pill.workspace?.phaseId;
    const open: WorkflowAgentPillOpen | undefined = openable
      ? {
          data: {
            "data-agent-key": pillKey(pill) ?? "",
            "data-agent-session-id": pill.instance?.sessionId ?? "",
            "data-agent-status": pill.status ?? "pending",
          },
          label: format({ id: "chat.toolCall.workflow.timeline.openAgent" }, { name: label }),
          onOpen: () => openActor(pill),
          testId: "workflow-run-agent-open",
        }
      : workspacePhaseId !== undefined
        ? {
            data: { "data-phase-id": workspacePhaseId },
            label: format(
              { id: "chat.toolCall.workflow.timeline.openScript" },
              { phase: phaseNameOf(workspacePhaseId) },
            ),
            onOpen: () => onOpenWorkspace?.(workspacePhaseId),
            testId: "workflow-run-workspace-open",
          }
        : undefined;
    const actorModel = actorModels.get(pillKey(pill) ?? "");
    return {
      avatarIndex: pill.avatarIndex,
      laneClass: pill.laneClass,
      name: label,
      status: pill.status,
      title: actorModel === undefined ? label : `${label}\n${actorModel.canonical}`,
      ...(open === undefined ? {} : { open }),
    };
  };

  const renderPill = (pill: TimelinePill) => {
    const activity = pillActivity(graph, run, pill);
    const key = pillKey(pill);
    const questions = key === undefined ? [] : (questionsByInstance.get(key) ?? []);
    const counts: string[] = [];
    if (activity.asks > 0) {
      counts.push(
        format({ id: "chat.toolCall.workflow.graph.card.tasks" }, { count: activity.asks }),
      );
    }
    if (activity.reads > 0) {
      counts.push(
        format({ id: "chat.toolCall.workflow.graph.card.reads" }, { count: activity.reads }),
      );
    }
    // The openable pill is <button>: it only wraps the content in the block-level parent element, and the line width will vary according to the length of the name.
    // Vertical flex containers allow each row to fill the width of its own column (the same mechanism used to create columns of pills above and below the card).
    return (
      <div className="flex min-w-0 flex-col" key={pill.key}>
        <WorkflowAgentPill {...pillProps(pill)}>
          <SpinePillTrailer counts={counts} modelName={actorModels.get(key ?? "")?.name} />
        </WorkflowAgentPill>
        {/* The question hangs below the questioner, and one step back (26px): it belongs to this row, not to this station. */}
        {questions.map((question) => (
          <WorkflowRunQuestionRow
            className="ml-[26px]"
            key={question.qid}
            now={now}
            question={question}
          />
        ))}
      </div>
    );
  };

  return { nameOf, pillProps, renderPill };
}
