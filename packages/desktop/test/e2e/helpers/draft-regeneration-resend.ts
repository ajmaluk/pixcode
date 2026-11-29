// The test-focused reissue switch fails when the draft replacement fails ("Draft session has been switched, please resend", product competition is scheduled separately).
// Only takes effect on the immediately following sendV4Prompt.
// Reason for repair: The switch was originally placed in the module variable of v4-conversation. After arm, this case will leak to
// The next case of the same worker; wdio beforeTest calls reset at the beginning of each case.
let armed = false;

/** Called by the restart preparation helper; only takes effect on the immediately following sendV4Prompt. */
export function armDraftRegenerationResendOnce(): void {
  armed = true;
}

/** sendV4Prompt reads and clears the switch. */
export function consumeDraftRegenerationResend(): boolean {
  const value = armed;
  armed = false;
  return value;
}

/** Cleared at the beginning of each case, switches that have been armed but not sent are not left for the next case. */
export function resetDraftRegenerationResend(): void {
  armed = false;
}
