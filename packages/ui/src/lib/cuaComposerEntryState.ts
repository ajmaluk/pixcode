/**
 * State derivation of the resident entry button of the CUA input box (zero-dependency pure function).
 *
 * Why extract a pure function: The state combination is the Cartesian product of "platform × hidden switch × plug-in state × permission state × session busy",
 * If it is placed in a component or hook, it can only be tested by building a store mock, which does not provide complete coverage. There is no import React or store reading here.
 * All inputs are injected by the caller (useCuaComposerEntry).
 */
import { isCuaPermissionStatusAvailable, type CuaPermissionStatusResult } from "@pixcode/services";
import { isCuaPermissionTccGranted } from "@/lib/cuaPermissionStatusStore.js";
import type { StatusDotTone } from "@/settings/StatusDot.js";

/**
 * There are 4 external UI states; the internal subdivision state is only used for logs and is not directly exposed to users.
 *
 * No "disabled" (plug-in is not enabled) state: Computer control is turned off by default and is not enabled.
 * The new button is no longer rendered as a gray dot, but is not rendered entirely (see the plug-in gate of isEntryVisible), so this state is unreachable.
 */
export type CuaComposerEntryUiState =
  | "starting"
  /** Lazy start: Helper not running (normal idle, autostart on first use) - neutral gray dot, not an error. */
  | "idle"
  | "permission-required"
  | "ready"
  | "error";

export interface CuaComposerEntryInputs {
  /** macOS local desktop and has CUA onboarding capability (UA + preload capability dual judgment). */
  macLocalDesktop: boolean;
  /** Windows local desktop. */
  windowsLocalDesktop: boolean;
  /** "Show computer operation buttons in the input box" on the settings page has been turned off (internal hidden state). */
  hiddenBySettings: boolean;
  /** Whether cuaPermissionService exists; false on the remote host. */
  permissionServiceAvailable: boolean;
  /** pixcode-cua plug-in enabled state. */
  pluginEnabled: boolean;
  /** The pixcode-cua plug-in is being switched. */
  pluginToggling: boolean;
  /** The latest pixcode-cua plug-in operation failed. */
  pluginError: boolean;
  /** Helper permission status. The entry does not query permissions and is always null (idle neutral); the true value is only read on the setting page. */
  permissionStatus: CuaPermissionStatusResult | null;
  /** The turn of any task in the current workspace is running. */
  sessionBusy: boolean;
}

export type CuaComposerEntryView =
  | { visible: false }
  | {
      visible: true;
      uiState: CuaComposerEntryUiState;
      tone: StatusDotTone;
      spinning: boolean;
      tooltipMessageId: string;
      /**
       * open-settings = Jump to the computerUse area of ​​the settings page; none = hover tooltip only.
       * The visible state is always open-settings, and it is none when overridden by session-busy (see the comment at the end of the resolve function).
       */
      clickAction: "open-settings" | "none";
      /** session-busy override: grayed out and does not respond to clicks. Do not change uiState and tone. */
      interactionDisabled: boolean;
    };

const TOOLTIP_MESSAGE_ID: Record<CuaComposerEntryUiState, string> = {
  idle: "chat.toolbar.computerUse.tooltip.idle",
  starting: "chat.toolbar.computerUse.tooltip.starting",
  "permission-required": "chat.toolbar.computerUse.tooltip.permissionRequired",
  ready: "chat.toolbar.computerUse.tooltip.ready",
  error: "chat.toolbar.computerUse.tooltip.error",
};

const BUSY_TOOLTIP_MESSAGE_ID = "chat.toolbar.computerUse.tooltip.sessionBusy";

/**
 * Four levels of visibility doors. Either → does not render the DOM, instead rendering a disabled button:
 * Leaving a gray button in unavailable scenarios will mislead users into thinking that "it will be ready to use once installed."
 */
function isEntryVisible(inputs: CuaComposerEntryInputs): boolean {
  // Platform door: remote workspace / linux local / ordinary Web / mobile phone remote control are not satisfied.
  if (!inputs.macLocalDesktop && !inputs.windowsLocalDesktop) return false;
  // Setting gate: It will no longer be rendered after the user explicitly hides it, and it will not self-heal due to restart or version update.
  if (inputs.hiddenBySettings) return false;
  // Service Gate: Mac status all comes from Helper; when the service is missing, the button cannot reflect any true value.
  // Windows does not have TCC or read Helper permissions, so it is not subject to this gate.
  if (inputs.macLocalDesktop && !inputs.permissionServiceAvailable) return false;
  // The entrance will not be displayed when the computer control plug-in is not enabled to avoid being closed by default or manually closed by the user.
  // The input box still has a gray button used for promotion, making the closed state difficult to identify.
  // The exception is switching: when toggling, pluginEnabled is still the old value before switching. Blocking it all will make "enabled"
  // The spinner disappears into a gap, and the user cannot see any progress when switching back to the session from the settings page.
  if (!inputs.pluginEnabled && !inputs.pluginToggling) return false;
  return true;
}

/**
 * Internal state determination, short circuit from top to bottom (priority is fixed from high to low).
 *
 * Precondition: The caller has passed isEntryVisible, so pluginEnabled || pluginToggling must be satisfied here.
 * "Plug-in not enabled" is no longer a UI state, but does not render, so this function no longer has a corresponding branch.
 */
function resolveUiState(inputs: CuaComposerEntryInputs): CuaComposerEntryUiState {
  // toggling has the highest priority: the intermediate state during the switching process should not be overwritten by the old enabled/permission value.
  // It also captures the only unactivated combination that can pass the plug-in door, which is "unactivated + switching".
  if (inputs.pluginToggling) return "starting";
  if (inputs.pluginError) return "error";

  // Windows does not have TCC: the plug-in is ready when enabled and does not participate in permission determination.
  if (!inputs.macLocalDesktop) return "ready";

  // The lazy start entry does not carry status display, and permissionStatus is always null——
  // There is no intermediate state of "cold start query" (the query will start the Helper on demand, and mounting the query is equivalent to opening the app
  // Just pull up Helper). null is classified into the idle neutral state; the true value is only read in the settings page (query when opening).
  if (inputs.permissionStatus === null) return "idle";

  // Helper is unhealthy (there is no accessibility field in the status) → Error status, corresponding to "Helper startup failed".
  if (!isCuaPermissionStatusAvailable(inputs.permissionStatus)) {
    // The unavailable marked with idle is the normal return packet after the Helper is idle (no access for 300s).
    // Not an error. An error will be reported only if there is a clear failure (no idle mark).
    if ((inputs.permissionStatus as { idle?: true }).idle === true) return "idle";
    return "error";
  }

  // Whether the permissions are available needs to be tested, but the permanent entrance can only be read-only refreshed: the active screenshot probe must be explicit
  // User intent (upstream shouldRunCuaScreenCaptureProbe requires includeFunctionalProbes),
  // screenCaptureProbeOk obtained by background refresh is always false. If it is used to determine readiness, users who have completed authorization will always
  // Stops at the "Lack of macOS permissions" yellow dot. This is the same as the settings page permission line. Instead, use the TCC caliber; when the tool is truly unavailable,
  // Returns a normal error, restored by the model according to the original reason, and the Renderer does not automatically trigger permission guidance.
  return isCuaPermissionTccGranted(inputs.permissionStatus) ? "ready" : "permission-required";
}

export function resolveCuaComposerEntryView(inputs: CuaComposerEntryInputs): CuaComposerEntryView {
  if (!isEntryVisible(inputs)) return { visible: false };

  const uiState = resolveUiState(inputs);
  // session-busy is an interactive overlay: switching plug-ins will change the tool set of all sessions in the workspace.
  // The prompt cache is invalid and the cost is the highest during operation. It does not change uiState/tone and will be automatically restored after all turns are completed.
  // Simplification (user decision-making): The entry of the input box no longer carries the status color point - fixed to be clickable and fixed to the settings page;
  // The status display responsibility is completely handed over to the settings page (open it to start the Helper on demand and read the true value). sessionBusy no longer disables clicks.
  const interactionDisabled = false;

  return {
    visible: true,
    uiState,
    tone: "subtle",
    spinning: uiState === "starting",
    tooltipMessageId: interactionDisabled ? BUSY_TOOLTIP_MESSAGE_ID : TOOLTIP_MESSAGE_ID[uiState],
    // In the past, there were only "not enabled" and
    // permission-required can be clicked, and the three states of ready / starting / error are pure status lights.
    // The online performance is that after the user completes the authorization process and the button turns green, there is no response when clicking again.
    // It reads like it's broken; and the computerUse section of the settings page has things to do in any state - plug-in switches, permission lines,
    // The error details are all there. Therefore, cancel the clickable whitelist, jump when visible, and it will not respond only when session-busy is overridden.
    // (At that time, the button has been grayed out and replaced with a "Session in progress" tooltip. Allowing the jump to continue would be inconsistent with the visual performance).
    clickAction: interactionDisabled ? "none" : "open-settings",
    interactionDisabled,
  };
}
