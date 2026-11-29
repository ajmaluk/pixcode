import { ChevronRightIcon } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import type { PixCodePermissionRequest } from "@pixcode/shared";
import { CodeBlock } from "@/components/ai-elements/code-block.js";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible.js";
import { cn } from "@/components/lib/utils.js";
import { buildWorkflowTimeline } from "@/components/workflow-timeline/timeline-model.js";
import { workflowPhasesDetail } from "@/components/workflow-timeline/timeline-summary.js";
import { WorkflowCardHeader } from "@/components/workflow-timeline/WorkflowCardChrome.js";
import { WorkflowTimeline } from "@/components/workflow-timeline/WorkflowTimeline.js";
import {
  formatWorkflowArgValue,
  isWorkflowAmendPredecessorLive,
  readWorkflowAdjustableSettings,
  readWorkflowAmendPredecessor,
  readWorkflowAmendScriptInherited,
  readWorkflowAmendTarget,
  readWorkflowMaxConcurrency,
  readWorkflowName,
  readWorkflowSaved,
  readWorkflowScript,
  readWorkflowSubagentModel,
  workflowScriptNamesModels,
  type WorkflowSavedSource,
} from "@/ToolCallBlocks/renderers/createWorkflowInput.js";
import {
  describeWorkflowSubagentModel,
  workflowSubagentModelText,
  workflowSubagentModelTooltip,
} from "@/components/workflow-timeline/subagent-model-label.js";
import { WorkflowAskSettings } from "@/components/workflow-timeline/WorkflowAskSettingsLines.js";
import { WorkflowAskPlainSettings } from "@/components/workflow-timeline/WorkflowAskSettingsParts.js";
import type { WorkflowAskSettingsContent } from "@/components/workflow-timeline/workflowAskSettings.js";
import { useWorkflowSubagentModelProviderName } from "@/hooks/useWorkflowSubagentModelProviderName.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { isAmendWorkflowToolCall, isFillWorkflowHoleToolCall } from "@/lib/workflowToolNames.js";
import { readWorkflowHoleTarget } from "@/ToolCallBlocks/renderers/createWorkflowHoleInput.js";
import { narrowTimelineToFill } from "@/components/workflow-timeline/timeline-holes.js";
import { WorkflowPermissionHoles } from "@/WorkflowPermissionHoles.js";

/**
 * saved source logo: The script run this time comes from a file in the project, not a section currently written in the model.
 *
 * Deliberately there is only one line plus an actual parameter table, and it is placed **above** the timeline: the picture is still the subject of decision-making, and the source and actual parameters are "which copy is running and what parameters are taken"
 * Preface the facts, and only turn to the pictures after reading them. Logos express no trust - Invariant 1: Preservation creates no trust.
 */
function WorkflowSavedSourceBadge({ saved }: { saved: WorkflowSavedSource }) {
  const { intl } = usePixCodeIntl();

  const savedLabel = intl.formatMessage({ id: "chat.permission.workflow.saved.badge" });
  const scopeLabel =
    saved.scope === "project"
      ? intl.formatMessage({ id: "chat.permission.workflow.saved.scope.project" })
      : saved.scope;
  const argsLabel = intl.formatMessage({ id: "chat.permission.workflow.saved.args" });
  const argEntries = Object.entries(saved.args);

  return (
    <div
      className="space-y-1.5 rounded-lg border border-border bg-surface px-2.5 py-2"
      data-workflow-saved-source="true"
    >
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="shrink-0 text-ui-sm font-medium text-foreground-subtle">
          {scopeLabel === undefined ? savedLabel : `${savedLabel} · ${scopeLabel}`}
        </span>
        <span
          className="min-w-0 flex-1 truncate font-mono text-ui-sm text-foreground-subtlest"
          data-workflow-saved-name="true"
          title={saved.path ?? saved.name}
        >
          {saved.name}
        </span>
      </div>

      {saved.path === undefined ? null : (
        <p
          className="min-w-0 truncate font-mono text-ui-xs text-foreground-subtlest"
          data-workflow-saved-path="true"
          title={saved.path}
        >
          {saved.path}
        </p>
      )}

      {argEntries.length === 0 ? null : (
        <dl
          className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5 pt-0.5"
          data-workflow-saved-args="true"
          aria-label={argsLabel}
        >
          {argEntries.map(([key, value]) => (
            <Fragment key={key}>
              <dt className="font-mono text-ui-sm text-foreground-subtlest">{key}</dt>
              <dd className="min-w-0 break-words font-mono text-ui-sm text-foreground-subtle">
                {formatWorkflowArgValue(value)}
              </dd>
            </Fragment>
          ))}
        </dl>
      )}
    </div>
  );
}

/**
 * Run confirmation block of CreateWorkflow / AmendWorkflow (docs/dynamic-workflow/presentation.md "The confirmation window"): header (question +
 * Name, there is only `N phases` on the right side - there is no "compiled" light starting from 2026-09-09, and sub-agents and steps are no longer counted) + lineage (only revisions have it) + two items run
 * Settings (the model is at the top and the upper bound is at the bottom; the value in the `adjustable_settings` sentence can be changed when the agent backfills it) + saved logo + **Timeline** + Collapse script.
 * Deny / Refine / Run are still given by PermissionDialog; the changed settings are handed back to it via `onSettingsChange`, which is sent with the Allow response.
 *
 * The revision confirmation window only appears when the predecessor is a run of **other sessions** (or a run that the user has stopped manually): the question is replaced with "Adjust this workflow?", and the lineage line says which run to change and whether it is still running.
 *
 * Permission blocks usually disable collapsing (see comments on PermissionDialog getPermissionBlockInteraction); timeline and name
 * It is the key content for decision-making and cannot be folded. The script is the audit detail layer.
 */
export function WorkflowPermissionBlock({
  onSettingsBlockedChange,
  onSettingsChange,
  remoteSessionId,
  request,
  sessionModel,
  settingsDisabled = false,
  workspaceIdentity,
  workspacePath,
}: {
  /** The selected subagent model is unavailable: Allow to wait for the user to change it. */
  onSettingsBlockedChange?: (blocked: boolean) => void;
  /** The user changed the settings in the window: only the changed fields are included; if all changes are returned, it will be undefined. */
  onSettingsChange?: (content: WorkflowAskSettingsContent | undefined) => void;
  remoteSessionId?: string;
  request: PixCodePermissionRequest;
  /** Session current model: The name of the "session model" item. */
  sessionModel?: { providerId: string; modelId: string };
  /**Answer on the way: The control is disabled along with the option. */
  settingsDisabled?: boolean;
  workspaceIdentity?: string;
  /** Scope of session model manifest (given by PermissionDialog): model menu and provider name are read from it. */
  workspacePath?: string;
}) {
  const { intl } = usePixCodeIntl();

  // The raw of v4 ask is the tool input parameter (detail: payload.input of product-projection).
  // Share the read rules of create-workflow.tsx with the chat card to prevent the two places from parsing the same input parameters separately.
  const scriptText = readWorkflowScript(request.raw);
  const workflowName = readWorkflowName(request.raw);
  const saved = readWorkflowSaved(request.raw);
  // Revisions are judged by tool name (kind/title is the tool name attached to v4 ask); lineage is only true for revisions.
  const amend = isAmendWorkflowToolCall(request);
  // Confirmation window for blank completion (docs/dynamic-workflow/launch.md "Approval"): The question is replaced with "Complete this blank?", and the timeline is completed
  // Draft stage line (new station between ghost neighbors on either side). The name and type are backfilled by the tool in the `hole` block of the input parameter.
  const fill = isFillWorkflowHoleToolCall(request);
  const holeTarget = fill ? readWorkflowHoleTarget(request.raw) : undefined;
  const amendTarget = amend ? readWorkflowAmendTarget(request.raw) : undefined;
  const predecessor = amend ? readWorkflowAmendPredecessor(request.raw) : undefined;
  // This revision follows the predecessor’s script:
  // The script entered in the parameter is the one backfilled by the CLI - the graph and folding draw the script to be run as usual, and the lineage line says "the script remains unchanged".
  const scriptInherited = amend && readWorkflowAmendScriptInherited(request.raw);
  // Concurrency upper limit: Create and Amend are the same
  // Enter the parameter field, so it is not forked by the tool name - what is approved is "run with this upper limit", and it must be stated in both windows. Enter here
  // The clamp of resolveInput has been passed, so the number on the window is the boundary that will take effect.
  const maxConcurrency = readWorkflowMaxConcurrency(request.raw);
  // Sub-agent model: a "condition proposed by the user" in the same family as the concurrency upper limit,
  // And it should be said more clearly than it should be said - the approval is "let these subagents run on another model". The input parameters here have been resolvedInput
  // It is parsed into a canonical string, so the id on the window is the one that will actually be used. The main agent is not affected, so the copywriting only talks about the sub-agents.
  const subagentModel = readWorkflowSubagentModel(request.raw);
  // The agent says what adjustments can be applied to this host (docs/dynamic-workflow/launch.md "Adjusting the settings in the
  // window"); the absence (old agent) means that only the fields set by the call are drawn, plain text - the changes that the agent will lose will not be provided in the window.
  const adjustable = readWorkflowAdjustableSettings(request.raw);
  // The model list must have a scope to be read; when it cannot be read, the model line is retreated to one sentence, and the upper bound is still adjustable.
  const hasModelScope = Boolean(workspacePath?.trim() || workspaceIdentity?.trim());
  // The specification string is only entered into the tooltip: the model name is stated on the screen (add thinking intensity if necessary), and the naming rules are the same as those in the model menu.
  const subagentModelProviderName = useWorkflowSubagentModelProviderName(workspacePath);
  const describedSubagentModel = useMemo(
    () =>
      subagentModel === undefined
        ? undefined
        : describeWorkflowSubagentModel(subagentModel, {
            formatMessage: intl.formatMessage.bind(intl),
            ...(subagentModelProviderName === undefined
              ? {}
              : { providerName: subagentModelProviderName }),
          }),
    [intl, subagentModel, subagentModelProviderName],
  );

  // Empty images (not even a single ask / files.* call in the script) are not worth an empty track; the same rule as chat cards.
  const display = request.display?.kind === "create_workflow" ? request.display : null;
  const causalityGraph =
    display?.causalityGraph !== undefined && display.causalityGraph.steps.length > 0
      ? display.causalityGraph
      : undefined;
  const hasGraph = causalityGraph !== undefined;
  const holeId = holeTarget?.holeId;
  const holeName = holeTarget?.name;
  const model = useMemo(() => {
    if (causalityGraph === undefined) return undefined;
    if (holeId === undefined) return buildWorkflowTimeline(causalityGraph, undefined);
    const labels = new Map(holeName === undefined ? [] : [[holeId, { name: holeName }]]);
    const whole = buildWorkflowTimeline(causalityGraph, undefined, labels);
    return narrowTimelineToFill(whole, holeId) ?? whole;
  }, [causalityGraph, holeId, holeName]);

  // The script is collapsed by default when there is a picture; there is no picture to see in the zero-step script, and the code is the only content, which is expanded by default.
  const [scriptOpen, setScriptOpen] = useState(!hasGraph);

  // PermissionDialog will reuse the same component instance across requests (resetting internal state only by requestId),
  // You must return to the default collapsed state after changing the request, otherwise the last expansion will leak to the next workflow.
  useEffect(() => {
    setScriptOpen(!hasGraph);
  }, [hasGraph, request.requestId]);

  const fallbackName = intl.formatMessage({ id: "chat.toolCall.workflow.fallbackName" });
  const title = intl.formatMessage({
    id: fill
      ? "chat.permission.workflow.hole.title"
      : amend
        ? "chat.permission.workflow.amend.title"
        : "chat.permission.workflow.title",
  });
  const amendsLabel = intl.formatMessage({ id: "chat.permission.workflow.amends" });
  const stillRunningLabel = intl.formatMessage({ id: "chat.permission.workflow.amends.running" });
  const scriptUnchangedLabel = intl.formatMessage({
    id: "chat.permission.workflow.amends.scriptUnchanged",
  });
  const scriptToggleLabel = intl.formatMessage({
    id: scriptOpen ? "chat.permission.workflow.hideScript" : "chat.permission.workflow.showScript",
  });
  const detail =
    model === undefined
      ? undefined
      : workflowPhasesDetail(intl.formatMessage.bind(intl), model, causalityGraph);

  return (
    <div className="space-y-3" data-workflow-permission-block="true">
      {/* The question is at the top: the general title of the pop-up window "requires permission" is immediately above it, and the two sentences read together are the complete decision-making question;
          The name then serves as the title for the timeline beneath it. */}
      <WorkflowCardHeader
        detail={detail}
        expanded
        kind={title}
        name={fill ? (holeName ?? holeId ?? fallbackName) : (workflowName ?? fallbackName)}
      />

      {/* Holes on the timeline (docs/dynamic-workflow/presentation.md "Holes on the timeline"): open holes and their types,
          Add another sentence: "It will pause when running to a blank space." */}
      <WorkflowPermissionHoles holes={causalityGraph?.holes} />

      {/* lineage line (revised only): It is close to the name line and together with it forms the header of "What is to be changed this time"; the precursor is still running
          Say more "will be stopped" - the user approves not only a new script, but also stops an ongoing run. */}
      {amendTarget === undefined ? null : (
        <div
          className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5"
          data-workflow-amends="true"
          {...(isWorkflowAmendPredecessorLive(predecessor)
            ? { "data-workflow-amends-live": "true" }
            : {})}
          {...(scriptInherited ? { "data-workflow-amends-script-inherited": "true" } : {})}
        >
          <span className="shrink-0 text-ui-xs text-foreground-subtlest">{amendsLabel}</span>
          <span
            className="min-w-0 truncate font-mono text-ui-xs text-foreground-subtlest"
            title={amendTarget}
          >
            {amendTarget}
          </span>
          {scriptInherited ? (
            <span className="shrink-0 text-ui-xs text-foreground-subtlest">
              · {scriptUnchangedLabel}
            </span>
          ) : null}
          {isWorkflowAmendPredecessorLive(predecessor) ? (
            <span className="shrink-0 text-ui-xs text-warning">· {stillRunningLabel}</span>
          ) : null}
        </div>
      )}

      {/* Two run settings: "What are the constraints on this run" in the same family as the lineage line, followed immediately before the source logo.
          When adjustable, the two sentences are always there (tell what will happen without moving); press requestId to rehang, and change the request to return to the starting point of the new parameters. */}
      {adjustable === undefined ? (
        <WorkflowAskPlainSettings
          maxConcurrency={maxConcurrency}
          scriptNamesModels={workflowScriptNamesModels(request.raw)}
          subagentModel={
            describedSubagentModel === undefined
              ? undefined
              : {
                  text: workflowSubagentModelText(
                    intl.formatMessage.bind(intl),
                    describedSubagentModel,
                  ),
                  tooltip: workflowSubagentModelTooltip(
                    intl.formatMessage.bind(intl),
                    describedSubagentModel,
                  ),
                }
          }
        />
      ) : (
        <WorkflowAskSettings
          key={request.requestId}
          adjustable={{
            ...adjustable,
            subagentModel: adjustable.subagentModel && hasModelScope,
          }}
          disabled={settingsDisabled}
          input={request.raw}
          scope={{
            workspacePath: workspacePath ?? "",
            ...(workspaceIdentity === undefined ? {} : { workspaceIdentity }),
            ...(remoteSessionId === undefined ? {} : { remoteSessionId }),
            ...(sessionModel === undefined ? {} : { sessionModel }),
          }}
          {...(onSettingsChange === undefined ? {} : { onContentChange: onSettingsChange })}
          {...(onSettingsBlockedChange === undefined
            ? {}
            : { onBlockedChange: onSettingsBlockedChange })}
        />
      )}

      {saved ? <WorkflowSavedSourceBadge saved={saved} /> : null}

      {model === undefined ? null : <WorkflowTimeline className="py-1" model={model} />}

      {scriptText ? (
        <Collapsible open={scriptOpen} onOpenChange={setScriptOpen}>
          <CollapsibleTrigger className="flex min-w-0 items-center gap-1 rounded-md py-0.5 text-left text-ui-xs font-medium text-foreground-subtlest transition-colors hover:text-foreground-subtle">
            <ChevronRightIcon
              className={cn("size-3.5 shrink-0 transition-transform", scriptOpen && "rotate-90")}
            />
            <span className="min-w-0 truncate">{scriptToggleLabel}</span>
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-1.5">
            {/* Height limit and scrollable: long scripts no longer hold up the confirmation window. */}
            <div className="max-h-72 overflow-auto" data-testid="workflow-script-scroll">
              <CodeBlock
                code={scriptText}
                language="typescript"
                renderMermaid={false}
                showLineNumbers
              />
            </div>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  );
}
