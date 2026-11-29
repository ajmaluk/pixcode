/**
 * Composer automatically focuses on decision-making (pure function, separated from React/DOM to facilitate single testing).
 *
 * Create a new task (startDraft increments draftFocusVersion)/switch session (sessionId→scope change)/mount
 * Will request to return the cursor to the input box, but whether it is really focused depends on three states:
 * - `skip`: not enabled (vertical cut background pane, autoFocusEnabled=false) or mobile viewport
 *   (Auto-focus will pop up the soft keyboard, which makes the experience more disturbing) - No focus, no temporary storage of intentions.
 * - `defer`: enabled but not editable by composer (temporarily disabled when switching to a connected session) - focus intent
 *   Temporarily stored, wait until disabled→false can be edited and then redeemed.
 * - `focus-now`: Enabled and editable, focus immediately.
 */
export type ComposerAutoFocusDecision = "focus-now" | "defer" | "skip";

export interface ComposerAutoFocusOptions {
  /** Host gating (SessionPane.focused): Only the focus pane is automatically focused. */
  autoFocusEnabled: boolean;
  /** Whether composer is not editable (v4: sessionId is connecting). */
  disabled: boolean;
  /** Whether to use mobile text input viewport. */
  isMobileViewport: boolean;
}

export function resolveComposerAutoFocus({
  autoFocusEnabled,
  disabled,
  isMobileViewport,
}: ComposerAutoFocusOptions): ComposerAutoFocusDecision {
  if (!autoFocusEnabled || isMobileViewport) return "skip";
  if (disabled) return "defer";
  return "focus-now";
}
