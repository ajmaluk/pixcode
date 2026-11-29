interface SuccessfulPluginEnabledChangeOptions {
  submit: () => Promise<boolean>;
  isCurrent: () => boolean;
  onSuccess: () => void | Promise<void>;
}

/**
 * Only if the current startup and shutdown of the plug-in has been confirmed successfully by the server, can the authorization boot or running state refresh be continued.
 *
 * The old process opened the authorization popup before the CUA-enabled RPC was completed; when the RPC failed or the response was late after page switching,
 * Users will still see an expired pop-up window that allows continued authorization, resulting in a split state of "plug-in not enabled but authorized".
 */
export async function runAfterSuccessfulPluginEnabledChange({
  submit,
  isCurrent,
  onSuccess,
}: SuccessfulPluginEnabledChangeOptions): Promise<boolean> {
  const succeeded = await submit();
  if (!succeeded || !isCurrent()) {
    return false;
  }

  await onSuccess();
  return true;
}
