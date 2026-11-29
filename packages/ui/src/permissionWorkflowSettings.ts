// ============================================================
// "Adjust settings" of the workflow confirmation window: PermissionDialog side
// ============================================================
// docs/dynamic-workflow/launch.md「Adjusting the settings in the window」「The options」; appearance and keyboard
// See docs/dynamic-workflow/presentation.md "The confirmation window".
//
// Detached from PermissionDialog.tsx: There is a list of options common to all confirmation windows, here only the extra ones from the workflow confirmation window are placed
// Three things - where the changed setting exists, which options take it with it, and Shift+Tab to return to the settings control from the option list.

import { useCallback, useState } from "react";
import type { PixCodePermissionOption } from "@pixcode/shared";
import type { WorkflowAskSettingsContent } from "@/components/workflow-timeline/workflowAskSettings.js";
import { getPermissionOptionDisplayKind } from "@/lib/permissionRequest.js";

/** Set the positioning properties of the block: Shift+Tab Return here from the first option. */
export const WORKFLOW_PERMISSION_SETTINGS_SELECTOR = '[data-testid="workflow-permission-settings"]';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The changed settings in the window and "The selected model is not available". Both states record which requestId it belongs to. If there is no match when reading, it will be deemed as none:
 * When changing requests for the same dialog box instance, the effect is not reset to zero - the sub-component will first report the status of the new request after rehanging according to requestId.
 * If the parent component's zeroing effect is executed later than it is, the newly reported "unavailable" will be erased.
 */
export function usePermissionWorkflowSettings(requestId: string) {
  const [content, setContent] = useState<{
    requestId: string;
    value: WorkflowAskSettingsContent | undefined;
  } | null>(null);
  const [blocked, setBlocked] = useState<{ requestId: string; value: boolean } | null>(null);
  const onContentChange = useCallback(
    (value: WorkflowAskSettingsContent | undefined) => setContent({ requestId, value }),
    [requestId],
  );
  const onBlockedChange = useCallback(
    (value: boolean) => setBlocked({ requestId, value }),
    [requestId],
  );
  return {
    content: content?.requestId === requestId ? content.value : undefined,
    blocked: blocked?.requestId === requestId && blocked.value,
    onBlockedChange,
    onContentChange,
  };
}

/** Set only follow the release response: reject and start nothing, the next window of Refine will be called again with the modified model. */
export function isWorkflowSettingsCarrier(option: PixCodePermissionOption): boolean {
  const kind = getPermissionOptionDisplayKind(option.kind);
  return kind === "allowOnce" || kind === "allowAlways";
}

/** After changing the settings, the first two options describe clearly what is carried in this response; the rest of the description remains unchanged. */
export function workflowAdjustedOptionDescriptionId(messageId: string | null): string | null {
  switch (messageId) {
    case "chat.permission.allowOnce.description":
      return "chat.permission.workflow.allowOnce.adjusted";
    case "chat.permission.workflow.allowForSession.description":
      return "chat.permission.workflow.allowForSession.adjusted";
    default:
      return messageId;
  }
}

/**
 * Shift+Tab on the first option: leave the option list and drop to the last control in the settings block (the next stop in reverse),
 * Align focus order with reading order. Returns false if the block is no longer present or has no focusable control, handing back the options list's own loop.
 */
export function focusLastWorkflowSettingsControl(root: HTMLElement | null): boolean {
  const block = root?.querySelector<HTMLElement>(WORKFLOW_PERMISSION_SETTINGS_SELECTOR);
  const controls = block?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
  const last = controls === undefined ? undefined : controls[controls.length - 1];
  if (last === undefined) return false;
  last.focus();
  return true;
}
