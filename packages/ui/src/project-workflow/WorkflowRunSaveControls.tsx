import { useSavedWorkflowProjectOptions } from "@/project-sidebar/useSavedWorkflowProjectOptions.js";
// Completion card and the pair of controls on the run side panel header (docs/dynamic-workflow/transcript-and-notifications.md
// "Saving the run, and running it again"):
//
//   leading ── "Saved" chip: a fact about the **file**, not the running state, so the background color is neutral instead of green;
//   Trailing ── "Save"/"Run again": The moment a run is finished, the user knows exactly whether it is worth keeping.
//
// Both slots share a controller (`useWorkflowRunSave`), so the same run says the same thing on the card as on the side panel.
// Return a ReactNode instead of rendering into a component: the two slots in the header are structurally separate, but they must be the same query behind them.
import { useMemo, useRef, useState, type ReactNode } from "react";
import { CheckIcon, ArrowUpRightIcon, PlayIcon, SaveIcon } from "lucide-react";
import {
  resolveWorkspaceKey,
  type PixCodeSavedWorkflowEntry,
  type PixCodeWorkflowsForRunCandidate,
} from "@pixcode/shared";
import { Button } from "@/components/ui/button.js";
import { Spinner } from "@/components/ui/spinner.js";
import { toast } from "@/components/ui/toast.js";
import { cn } from "@/components/lib/utils.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { useWorkflowRunSave } from "@/project-workflow/useWorkflowRunSave.js";
import { useSavedWorkflowHub } from "@/v4/savedWorkflowHubContext.js";
import { useOptionalServices } from "@/hooks/useServices.js";
import { SavedWorkflowLaunchDialog } from "@/settings/saved-workflows/SavedWorkflowLaunchDialog.js";
import { WorkflowSavePopover } from "@/components/workflow-timeline/WorkflowSavePopover.js";
import {
  buildWorkflowSaveRequestPrompt,
  type WorkflowSaveDraft,
} from "@/components/workflow-timeline/workflowRunSave.js";

export interface WorkflowRunSaveSlotsHost {
  sessionId?: string;
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string;
  runId: string;
  /** run name: The bullet layer uses it to prefill the description, and the message sent to PixCode uses it to identify "which one just ran." */
  runName?: string;
  /** In the transcription, SaveWorkflow has claimed the candidates for this run (`buildWorkflowSaveCandidatesByRunId`). */
  candidates?: readonly PixCodeWorkflowsForRunCandidate[];
  /**
   * Both doors (read-only, grayscale) are open: default false. When closed, the entire trailing is absent - writing files and starting the engine are
   * It belongs to "Take away the place where the Resume was taken away". The chip is a fact and is not affected by this door.
   */
  canSave?: boolean;
  /** Send that user message; if it is absent, only the "direct save" half of the pop-up layer is left. */
  sendLead?: (text: string) => Promise<void>;
  /**
   * When the word of the verb is reduced to just the icon: `card` (default) = when the completed card is narrower than 480px (container query on card);
   * `never` = always with words (the status header of the run side panel: the buttons there originally have words, and there is no wf-card container).
   */
  verbWord?: "card" | "never";
}

export interface WorkflowRunSaveSlots {
  leading: ReactNode;
  trailing: ReactNode;
}

/** When the card is narrowed below this width, only the icon is left for the verb (the word retreats to the aria-label and prompt). */
const SAVE_WORD_CONTAINER = "@[480px]/wf-card:inline";

export function useWorkflowRunSaveSlots(host: WorkflowRunSaveSlotsHost): WorkflowRunSaveSlots {
  const { intl, locale } = usePixCodeIntl();
  const format = (id: string) => intl.formatMessage({ id });
  const hub = useSavedWorkflowHub();
  const anchorRef = useRef<HTMLElement | null>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [launchEntry, setLaunchEntry] = useState<PixCodeSavedWorkflowEntry | null>(null);
  const [announcement, setAnnouncement] = useState<string | null>(null);

  const controller = useWorkflowRunSave({
    sessionId: host.sessionId,
    workspacePath: host.workspacePath,
    ...(host.workspaceIdentity === undefined ? {} : { workspaceIdentity: host.workspaceIdentity }),
    ...(host.remoteSessionId === undefined ? {} : { remoteSessionId: host.remoteSessionId }),
    runId: host.runId,
    ...(host.candidates === undefined ? {} : { candidates: host.candidates }),
    ...(hub === null ? {} : { onNavigateToRun: hub.navigateToRun }),
  });
  const entry = controller.entry;

  // "Run on" candidate for global files: same table as the hub global group (local project, not remote). The default falls on this run
  // On your own project - press "Run again" from a card, and the most natural landing point is the project it ran through.
  const projects = useSavedWorkflowProjectOptions();
  const localProjects = useMemo(
    () => projects.filter((project) => !project.workspaceIdentity),
    [projects],
  );
  const runProjectKey = useMemo(
    () =>
      resolveWorkspaceKey({
        workspacePath: host.workspacePath,
        ...(host.workspaceIdentity ? { workspaceIdentity: host.workspaceIdentity } : {}),
      }),
    [host.workspacePath, host.workspaceIdentity],
  );

  const sendLead = host.sendLead;
  const leadHandler =
    sendLead === undefined
      ? undefined
      : async (draft: WorkflowSaveDraft) => {
          await sendLead(
            buildWorkflowSaveRequestPrompt({
              locale,
              runId: host.runId,
              ...(host.runName === undefined ? {} : { runName: host.runName }),
              name: draft.name,
              scope: draft.scope,
              description: draft.description,
            }),
          );
        };

  const handleRunAgain = () => {
    if (entry === undefined || controller.launching) return;
    const hasArgs = entry.args !== undefined && Object.keys(entry.args).length > 0;
    // The global file is always open: it requires a project to "run in", and that is the user's choice rather than the card's inference.
    if (hasArgs || entry.scope === "global") {
      controller.clearLaunchError();
      setLaunchEntry(entry);
      return;
    }
    // Path outside the window: Failure is said in a toast, and the wording is based on the launcher's own reason list (the same set as the "run" of the hub).
    void controller.launch(entry, {}).then((result) => {
      if (!result.ok) {
        toast(intl.formatMessage({ id: `workflows.hub.launch.error.${result.error.reason}` }));
      }
    });
  };

  const leading =
    entry === undefined ? null : (
      <WorkflowRunSavedChip
        entry={entry}
        label={format("chat.toolCall.workflow.saveRun.chip")}
        {...(hub === null
          ? {}
          : {
              hint: format("chat.toolCall.workflow.saveRun.chip.hint"),
              onOpen: () =>
                hub.openWorkflow({
                  name: entry.name,
                  scope: entry.scope,
                  workspacePath: host.workspacePath,
                  ...(host.workspaceIdentity ? { workspaceIdentity: host.workspaceIdentity } : {}),
                }),
            })}
      />
    );

  if (host.canSave !== true) return { leading, trailing: null };

  const verb =
    entry === undefined
      ? {
          label: format("chat.toolCall.workflow.saveRun.action"),
          icon: <SaveIcon className="size-3.5" />,
          testId: "workflow-save-open",
          onClick: (element: HTMLElement) => {
            anchorRef.current = element;
            setPopoverOpen((open) => !open);
          },
        }
      : {
          label: controller.launching
            ? format("chat.toolCall.workflow.saveRun.starting")
            : format("chat.toolCall.workflow.saveRun.runAgain"),
          icon: controller.launching ? (
            <Spinner className="size-3.5" />
          ) : (
            <PlayIcon className="size-3.5" />
          ),
          testId: "workflow-save-run-again",
          onClick: handleRunAgain,
        };

  const trailing = (
    <>
      <ControlHintTooltip title={verb.label} side="top">
        <Button
          aria-expanded={entry === undefined ? popoverOpen : undefined}
          aria-haspopup={entry === undefined ? "dialog" : undefined}
          aria-label={verb.label}
          data-icon="inline-start"
          data-testid={verb.testId}
          disabled={controller.launching}
          onClick={(event) => verb.onClick(event.currentTarget)}
          size="sm"
          type="button"
          variant="outline"
        >
          {verb.icon}
          {/* Only icons are left in the narrow card: the words are retreated to the aria-label and prompts, and the buttons are not allowed to push the header out of the card. */}
          <span
            className={host.verbWord === "never" ? undefined : cn("hidden", SAVE_WORD_CONTAINER)}
          >
            {verb.label}
          </span>
        </Button>
      </ControlHintTooltip>
      <WorkflowSavePopover
        anchorRef={anchorRef}
        host={{
          ...(host.runName === undefined ? {} : { runName: host.runName }),
          directSaveUnsupported: controller.directSaveUnsupported,
          scopeLocked: controller.scopeLocked,
          saving: controller.saving,
          save: controller.save,
          checkNameTaken: controller.checkNameTaken,
          ...(leadHandler === undefined ? {} : { sendLead: leadHandler }),
          onSaved: (saved) => {
            setAnnouncement(
              format(
                saved.scope === "global"
                  ? "chat.toolCall.workflow.saveRun.announce.global"
                  : "chat.toolCall.workflow.saveRun.announce.project",
              ),
            );
            // The focus returns to that slot - it is now "running again".
            anchorRef.current?.focus();
          },
        }}
        onOpenChange={setPopoverOpen}
        open={popoverOpen}
      />
      <SavedWorkflowLaunchDialog
        entry={launchEntry}
        scope={launchEntry?.scope ?? "project"}
        projectLabel={
          localProjects.find(
            (project) =>
              resolveWorkspaceKey({
                workspacePath: project.workspacePath,
                ...(project.workspaceIdentity
                  ? { workspaceIdentity: project.workspaceIdentity }
                  : {}),
              }) === runProjectKey,
          )?.label ?? host.workspacePath
        }
        // The actual parameter passed by this run is the one most likely to be run next time (given by the journal).
        {...(controller.runArgs === undefined ? {} : { initialArgs: controller.runArgs })}
        {...(launchEntry?.scope === "global"
          ? { targets: localProjects, defaultTargetKey: runProjectKey }
          : {})}
        pending={controller.launching}
        error={controller.launchError}
        onOpenChange={(open) => (open ? undefined : setLaunchEntry(null))}
        onSubmit={(submitted, args, target) => {
          void controller
            .launch(
              submitted,
              args,
              target === undefined
                ? undefined
                : {
                    projectId: target.projectId,
                    hostId: target.hostId,
                    workspacePath: target.workspacePath,
                    ...(target.workspaceIdentity
                      ? { workspaceIdentity: target.workspaceIdentity }
                      : {}),
                    ...(target.remoteSessionId ? { remoteSessionId: target.remoteSessionId } : {}),
                  },
            )
            .then((result) => {
              if (result.ok) setLaunchEntry(null);
            });
        }}
      />
      {/* A successful save is played only once: the chip itself appears silently, and the screen reader needs to be informed that this is happening. */}
      <span className="sr-only" aria-live="polite" data-testid="workflow-save-announcement">
        {announcement}
      </span>
    </>
  );

  return { leading, trailing };
}

/**
 * Only mount the controller when there is a service context (spec "Gates": cards without session context - static rendering, playback, sharing read-only
 * Timeline - just the same card as it was, without a single control). The controller needs to check the agent, but these hosts have no agent to check;
 * The reason for using a layer of boundary instead of checking empty in the hook is that the hook cannot be called conditionally.
 */
export function WorkflowRunSaveSlotsBoundary({
  children,
  host,
}: {
  children: (slots: WorkflowRunSaveSlots | null) => ReactNode;
  host: WorkflowRunSaveSlotsHost;
}) {
  const services = useOptionalServices();
  if (services === null) return <>{children(null)}</>;
  return <WorkflowRunSaveSlotsMount host={host}>{children}</WorkflowRunSaveSlotsMount>;
}

function WorkflowRunSaveSlotsMount({
  children,
  host,
}: {
  children: (slots: WorkflowRunSaveSlots | null) => ReactNode;
  host: WorkflowRunSaveSlotsHost;
}) {
  const slots = useWorkflowRunSaveSlots(host);
  return <>{children(slots)}</>;
}

/** "Saved" chip: The shape of the chip to be answered, `bg-surface` neutral bottom - it talks about files, not running status. */
function WorkflowRunSavedChip({
  entry,
  hint,
  label,
  onOpen,
}: {
  entry: PixCodeSavedWorkflowEntry;
  hint?: string;
  label: string;
  /** Absence means the center is unreachable (mobile phone remote control shell): the chip is drawn as pure text. */
  onOpen?: () => void;
}) {
  const content = (
    <>
      <CheckIcon aria-hidden className="size-3" />
      {label}
      {onOpen === undefined ? null : (
        // It only appears when hovering/keyboard focus, and does not occupy space normally: chip is a word, and there should not be a blank space after the word.
        <ArrowUpRightIcon
          aria-hidden
          className="hidden size-3 group-hover/saved-chip:block group-focus-visible/saved-chip:block"
        />
      )}
    </>
  );
  const className =
    "group/saved-chip flex shrink-0 items-center gap-1 rounded-full bg-surface py-0.5 pl-1.5 pr-2 text-ui-xs font-medium text-foreground-subtle";
  if (onOpen === undefined) {
    return (
      <span className={className} data-testid="workflow-saved-chip">
        {content}
      </span>
    );
  }
  return (
    <ControlHintTooltip title={hint ?? label} side="top">
      <button
        className={cn(className, "hover:bg-hover hover:text-foreground")}
        data-testid="workflow-saved-chip"
        onClick={onOpen}
        title={entry.name}
        type="button"
      >
        {content}
      </button>
    </ControlHintTooltip>
  );
}
