import { useEffect, useState } from "react";
import { Info, Workflow } from "lucide-react";
import {
  TID_WORKFLOW_LAUNCH_ARG,
  TID_WORKFLOW_LAUNCH_DIALOG,
  TID_WORKFLOW_LAUNCH_ERROR,
  TID_WORKFLOW_LAUNCH_FIELDS,
  TID_WORKFLOW_LAUNCH_SUBMIT,
  TID_WORKFLOW_LAUNCH_TARGET,
  type PixCodeSavedWorkflowEntry,
} from "@pixcode/shared";
import { testId } from "@pixcode/shared/test-ids";
import { Button } from "@/components/ui/button.js";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.js";
import { Input } from "@/components/ui/input.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.js";
import { Spinner } from "@/components/ui/spinner.js";
import { Switch } from "@/components/ui/switch.js";
import { cn } from "@/components/lib/utils.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { AutomationRunNowIcon } from "@/settings/AutomationDesignPrimitives.js";
import { SettingsFormTextarea } from "@/settings/SettingsFormTextarea.js";
import {
  findAutomationWorkspaceOptionByKey,
  reconcileAutomationWorkspaceSelectionKey,
  resolveAutomationWorkspaceSelectionKey,
  type AutomationWorkspaceOption,
} from "@/settings/automationWorkspaceOptions.js";
import {
  buildSavedWorkflowArgFields,
  collectSavedWorkflowArgs,
  type SavedWorkflowArgField,
  type SavedWorkflowArgFieldError,
} from "@/settings/saved-workflows/savedWorkflowArgsForm.js";
import type { SavedWorkflowLaunchError } from "@/settings/saved-workflows/useSavedWorkflowLauncher.js";

/** The DOM id of the actual parameter control: label's htmlFor and focus after verification failure both recognize it. */
function workflowArgInputId(name: string): string {
  return `workflow-arg-${name}`;
}

interface SavedWorkflowLaunchDialogProps {
  entry: PixCodeSavedWorkflowEntry | null;
  /** It is required for both the scope logo and the "will run immediately in a new session of X" copy; also determines the scope of the launched command. */
  scope: "project" | "global";
  /**
   * The project name in "Will run immediately in a new session of {project}": project file = the name of the project it belongs to; global file = not selected
   * The secret name when "Run on" (use the selected item label after selecting it).
   */
  projectLabel: string;
  onOpenChange: (open: boolean) => void;
  onSubmit: (
    entry: PixCodeSavedWorkflowEntry,
    args: Record<string, unknown>,
    target?: AutomationWorkspaceOption,
  ) => void;
  /**
   * "Run on" project candidate (only global workflow incoming). The selector is rendered when passed in;
   * An empty array means there are no local projects to run - rendering the prompt and disabling submission. When undefined, the window is literally identical to the project file.
   */
  targets?: readonly AutomationWorkspaceOption[];
  /** The default selected project key (active project); if it is not among the candidates, it will fall back to the first candidate. */
  defaultTargetKey?: string | null;
  /**
   * Pre-filled actual parameters: "Run again" of the completion card passes the copy of this run (given by the journal). Keys not included in the declaration are ignored;
   * If it is absent, it will be paved according to the declared default value (the hub's own "operation" is this).
   */
  initialArgs?: Record<string, unknown>;
  /** Launching: main button loading + disabled to prevent repeated clicks (launcher.pending). */
  pending?: boolean;
  /** Failed to start: the inline error area is displayed (title by reason + server message); successfully the window is cleared by closing the group. */
  error?: SavedWorkflowLaunchError | null;
}

/**
 * Argument window: Header = Workflow icon + name (mono)
 * + Scope logo + Description; "Run in" (global file); Argument list; Sentence "Will run immediately in a new session of X"; Main button
 * "run". Click "Run" = GUI direct start (no model round, no confirmation window): loading period is disabled, failure is in the inline error area
 * The display and window remain, and the window is successfully closed from the group and switched to a new session. This window will not pop up for project files without actual parameters (the group will be started directly).
 *
 * Bugfix (the window overflows the viewport when there are many actual parameters): The window originally had no height limit, and the header, actual parameters, description, error area and buttons were all in the same place.
 * In a non-scrolling block; the DialogContent is vertically centered, so dozens of actual parameters push the title/close out of the top edge of the viewport, and push "Cancel/Run"
 * If the lower edge is pushed out, the page itself will not scroll, and the entire window will become unusable. The number of actual parameters is determined by the declaration and has no upper bound, so the fix is ​​on the layout: window
 * Height limit (as long as the content grows to the viewport minus the margin), divided into three sections, only the middle section ("Run on" + actual parameters) rolls by itself, the head and bottom
 * (Description, Error Area, Button) Pin. See "The launch dialog" in docs/dynamic-workflow/launch.md.
 */
export function SavedWorkflowLaunchDialog({
  entry,
  scope,
  projectLabel,
  onOpenChange,
  onSubmit,
  targets,
  defaultTargetKey,
  initialArgs,
  pending = false,
  error = null,
}: SavedWorkflowLaunchDialogProps) {
  const { intl } = usePixCodeIntl();
  const [fields, setFields] = useState<SavedWorkflowArgField[]>([]);
  const [errors, setErrors] = useState<Record<string, SavedWorkflowArgFieldError>>({});
  const [targetKey, setTargetKey] = useState<string | null>(null);
  // Fields to be brought into view after validation fails. Each failure is a new object. If the same field fails twice in a row, it will be rolled again.
  const [revealRequest, setRevealRequest] = useState<{ name: string } | null>(null);

  // Bugfix: After the actual parameter area is scrolled by itself, the error field and its error text may be far outside the visual area. After clicking "Run", nothing will appear on the screen.
  // No change, looks like the button is broken. Put it in the effect instead of the submission callback: you have to wait for the error copy to be rendered, and the entire line (label +
  // control + error copy) can be scrolled into view together; the focus then falls on the control, and preventScroll prevents the browser from scrolling again.
  useEffect(() => {
    if (!revealRequest) return;
    const control = document.getElementById(workflowArgInputId(revealRequest.name));
    if (!control) return;
    (control.closest("[data-workflow-arg-row]") ?? control).scrollIntoView({ block: "nearest" });
    control.focus({ preventScroll: true });
  }, [revealRequest]);

  useEffect(() => {
    setFields(buildSavedWorkflowArgFields(entry?.args, initialArgs));
    setErrors({});
  }, [entry, initialArgs]);

  // Keep still valid selections when candidates change, otherwise fall back to default item, first candidate, or null (reconcile the same set of rules).
  useEffect(() => {
    if (!targets) {
      setTargetKey(null);
      return;
    }
    const defaultOption = defaultTargetKey
      ? findAutomationWorkspaceOptionByKey(targets, defaultTargetKey)
      : undefined;
    setTargetKey((current) =>
      reconcileAutomationWorkspaceSelectionKey(targets, current, defaultOption),
    );
  }, [targets, defaultTargetKey]);

  const hasTargets = targets !== undefined;
  const noLocalProject = hasTargets && targets.length === 0;
  const selectedTarget = targets
    ? findAutomationWorkspaceOptionByKey(targets, targetKey)
    : undefined;
  // "Will run immediately in a new session of {project}": The global file uses the selected "Run in" project name, and the project file uses the name of the project it belongs to.
  const noteProject = selectedTarget?.label ?? projectLabel;
  // The number of lines in the middle section ("run on" counts as one line). The content starting from three lines must be higher than the lower limit of 6rem before the lower limit is given and shrinkage is allowed;
  // It will not shrink when there are one or two lines - if the lower limit is added unconditionally, the most common single argument window will have an extra blank space out of thin air.
  const fieldRowCount = fields.length + (hasTargets ? 1 : 0);

  const scopeBadge = intl.formatMessage({
    id:
      scope === "global"
        ? "workflows.hub.launch.scope.global"
        : "workflows.hub.launch.scope.project",
  });

  const updateField = (name: string, value: string) => {
    setFields((current) =>
      current.map((field) => (field.name === name ? { ...field, value } : field)),
    );
    setErrors((current) => {
      if (!(name in current)) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  };

  const handleSubmit = () => {
    if (!entry) return;
    if (noLocalProject || pending) return;
    const collected = collectSavedWorkflowArgs(fields);
    if (!collected.ok) {
      setErrors(collected.errors);
      // Take the first error field in the order of declaration.
      const firstInvalid = fields.find((field) => field.name in collected.errors);
      if (firstInvalid) setRevealRequest({ name: firstInvalid.name });
      return;
    }
    onSubmit(entry, collected.args, selectedTarget);
  };

  return (
    <Dialog open={entry !== null} onOpenChange={onOpenChange}>
      {/* Height limit + three-section: form's min-h-0 allows the middle section to shrink in the flex column; when the viewport is so short that it cannot even fit the two pinned sections,
          The middle section stops at its own lower limit, and is scrolled as a whole by the window's own overflow-y-auto, so any section is still within reach. */}
      <DialogContent
        className="flex max-h-[min(calc(100dvh-2rem),45rem)] flex-col overflow-y-auto sm:max-w-[480px]"
        data-testid={TID_WORKFLOW_LAUNCH_DIALOG}
      >
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <Workflow className="size-4 shrink-0 text-foreground-subtle" aria-hidden="true" />
            <span className="min-w-0 truncate font-mono">{entry?.name}</span>
            <span className="shrink-0 rounded-sm border border-border px-1.5 py-0.5 text-ui-xs font-normal leading-none text-foreground-subtlest">
              {scopeBadge}
            </span>
          </DialogTitle>
          {entry?.description ? (
            <p className="text-ui-sm text-foreground-subtle">{entry.description}</p>
          ) : null}
        </DialogHeader>
        <form
          className="flex min-h-0 flex-1 flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            handleSubmit();
          }}
        >
          {fieldRowCount > 0 ? (
            // Negative outer margin + equal padding: the scroll bar sticks to the edge of the window, and the focus/error stroke of the control is not cut off by overflow;
            // Leave 2 units vertically, just to cover the 8px click hotspot where the Switch extends out of itself, otherwise there will only be a short form of the switch.
            // There will be a few more pixels to scroll through.
            // Bugfix (two inner and outer scroll bars): Radix's Switch / Select will each have an absolutely positioned hidden in the form.
            // Native controls. When the scroll area is not a positioning ancestor, their containing blocks fall on DialogContent, but the static position remains
            // In a list with a depth of several thousand pixels - it is not clipped by the scroll area, but stretches the window itself out of the scrollable range, so there is more outer layer of the window.
            // A scroll bar. relative makes the scroll area a containing block, and these controls scroll with the list.
            <div
              data-testid={TID_WORKFLOW_LAUNCH_FIELDS}
              className={cn(
                "relative -mx-4 -my-2 flex flex-col gap-4 overflow-y-auto overscroll-contain px-4 py-2",
                fieldRowCount >= 3 ? "min-h-24 flex-1" : "shrink-0",
              )}
            >
              {hasTargets ? (
                <div className="flex shrink-0 flex-col gap-1.5">
                  <span className="text-ui-base font-medium text-foreground">
                    {intl.formatMessage({ id: "workflows.hub.launch.target" })}
                  </span>
                  {noLocalProject ? (
                    <p className="text-ui-sm text-foreground-subtle">
                      {intl.formatMessage({ id: "workflows.hub.launch.noLocalProject" })}
                    </p>
                  ) : (
                    <Select value={targetKey ?? undefined} onValueChange={setTargetKey}>
                      <SelectTrigger data-testid={TID_WORKFLOW_LAUNCH_TARGET}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {targets.map((option) => {
                          const key = resolveAutomationWorkspaceSelectionKey(option);
                          return (
                            <SelectItem key={key} value={key}>
                              {option.label}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              ) : null}
              {fields.map((field) => {
                const fieldError = errors[field.name];
                const inputId = workflowArgInputId(field.name);
                const errorText = fieldError
                  ? intl.formatMessage({ id: `workflows.hub.launch.error.${fieldError}` })
                  : null;
                return (
                  <div
                    key={field.name}
                    data-workflow-arg-row={field.name}
                    className="flex shrink-0 flex-col gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                          <label
                            htmlFor={inputId}
                            className="font-mono text-ui-base font-medium text-foreground"
                          >
                            {field.name}
                          </label>
                          {field.required ? (
                            <span className="rounded-sm border border-border px-1.5 py-0.5 text-ui-xs leading-none text-foreground-subtlest">
                              {intl.formatMessage({ id: "workflows.hub.launch.required" })}
                            </span>
                          ) : null}
                        </div>
                        {field.description ? (
                          <p className="text-ui-sm text-foreground-subtle">{field.description}</p>
                        ) : null}
                      </div>
                      {field.type === "boolean" ? (
                        <Switch
                          id={inputId}
                          data-testid={testId(TID_WORKFLOW_LAUNCH_ARG, field.name)}
                          aria-label={field.name}
                          checked={field.value === "true"}
                          onCheckedChange={(checked) =>
                            updateField(field.name, checked ? "true" : "false")
                          }
                        />
                      ) : null}
                    </div>
                    {field.type === "json" ? (
                      <SettingsFormTextarea
                        id={inputId}
                        data-testid={testId(TID_WORKFLOW_LAUNCH_ARG, field.name)}
                        className={cn("min-h-20 font-mono", fieldError && "border-destructive")}
                        value={field.value}
                        aria-invalid={Boolean(fieldError)}
                        onChange={(event) => updateField(field.name, event.target.value)}
                      />
                    ) : field.type === "boolean" ? null : (
                      <Input
                        id={inputId}
                        data-testid={testId(TID_WORKFLOW_LAUNCH_ARG, field.name)}
                        type={field.type === "number" ? "number" : "text"}
                        inputMode={field.type === "number" ? "decimal" : undefined}
                        className={cn("font-mono", fieldError && "border-destructive")}
                        value={field.value}
                        aria-invalid={Boolean(fieldError)}
                        onChange={(event) => updateField(field.name, event.target.value)}
                      />
                    )}
                    {errorText ? <p className="text-ui-sm text-destructive">{errorText}</p> : null}
                  </div>
                );
              })}
            </div>
          ) : null}
          <div className="flex shrink-0 flex-col gap-4">
            <div className="flex items-start gap-2 rounded-lg bg-surface px-3 py-2.5 text-ui-base text-foreground-subtle">
              <span className="flex size-5 shrink-0 items-center justify-center">
                <Info className="size-4" aria-hidden="true" />
              </span>
              <p className="min-w-0 leading-5">
                {intl.formatMessage({ id: "workflows.hub.launch.note" }, { project: noteProject })}
              </p>
            </div>
            {error ? (
              <div
                data-testid={TID_WORKFLOW_LAUNCH_ERROR}
                className="flex flex-col gap-1.5 rounded-lg border border-destructive/40 px-3 py-2.5"
              >
                <p className="text-ui-sm font-medium text-destructive">
                  {intl.formatMessage({ id: `workflows.hub.launch.error.${error.reason}` })}
                </p>
                {error.message ? (
                  <pre className="max-h-40 min-w-0 overflow-auto whitespace-pre-wrap break-words font-mono text-ui-sm text-foreground-subtle">
                    {error.message}
                  </pre>
                ) : null}
              </div>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={pending}
                onClick={() => onOpenChange(false)}
              >
                {intl.formatMessage({ id: "workflows.hub.launch.cancel" })}
              </Button>
              <Button
                type="submit"
                size="lg"
                data-icon="inline-start"
                data-testid={TID_WORKFLOW_LAUNCH_SUBMIT}
                disabled={noLocalProject || pending}
              >
                {pending ? (
                  <Spinner className="size-4" />
                ) : (
                  <AutomationRunNowIcon className="size-4" aria-hidden="true" />
                )}
                {intl.formatMessage({ id: "workflows.hub.launch.submit" })}
              </Button>
            </DialogFooter>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
