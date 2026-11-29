/** When the same round of login has been successful or the success callback is being completed, the late failure of the other path is ignored. */
export function shouldApplyOAuthPollingFailure(
  loginSucceeded: boolean,
  loginSuccessInFlight = false,
): boolean {
  return !loginSucceeded && !loginSuccessInFlight;
}
