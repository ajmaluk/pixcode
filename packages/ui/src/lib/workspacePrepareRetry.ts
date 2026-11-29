import { isNonRetryableWorkspacePrepareError, type PixCodeProvider } from "@pixcode/shared";

export function shouldAutoRetryWorkspacePrepare(errorMessage: string) {
  // Bugfix: The remote PixCode Agent often fails in Docker due to mismatched resources, missing optional dependencies, or the process exits immediately after startup.
  // These errors didn't hit the "no auto-retry" list before, and the draft state warmup would keep returning to loading, making it seem like the user was stuck forever.
  // Here, "exit before initialization/timeout/missing dependencies" are regarded as deterministic failures, stop automatic retry, and let the UI fail as soon as possible.
  // Bugfix: prepareWorkspace will trigger OAuth when the provider is not logged in; if the user has not completed the login,
  // Previously, automatic retries would repeatedly pull up the same process, resulting in "repeated login/loading".
  // Here, the lack of authentication/login timeout is also regarded as not being able to be automatically retried, and instead it is left to the user to manually retry to trigger the next login.
  // Bugfix: The non-retry error mode affects both UI automatic retry and service MCP-fallback.
  // The shared central definition is reused here to avoid missing synchronization again after each end maintains a string list.
  return !isNonRetryableWorkspacePrepareError(errorMessage);
}

export function shouldRestartWorkspaceProcessBeforePrepareRetry(_params: {
  provider: PixCodeProvider;
  errorMessage: string;
}): boolean {
  // Only glm provider left: restart-retry strategy for third-party CLI crash scripts no longer needed.
  return false;
}
