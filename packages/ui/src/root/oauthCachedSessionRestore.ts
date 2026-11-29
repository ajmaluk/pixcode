import type { OAuthCachedSessionRestoreResult, UserInfo } from "@pixcode/shared";
import type { AlertDialogRequest } from "@/store/alertDialogStore.js";

/** Use the same login recovery entrance for startup expiration and runtime revocation, without restarting the process or retaining the avatar display. */
export async function requestOAuthReauthentication(params: {
  setUser: (user: UserInfo | null) => void;
  requestAlert: (request: AlertDialogRequest) => Promise<boolean>;
  onReauthenticationRequired: () => void;
  copy: AlertDialogRequest;
  shouldReauthenticate?: () => Promise<boolean>;
}): Promise<void> {
  if (params.shouldReauthenticate && !(await params.shouldReauthenticate())) return;
  params.setUser(null);
  await params.requestAlert(params.copy);
  // New logins may have been completed while the prompt is waiting; only old expired events where the owner is still logged out are consumed.
  if (params.shouldReauthenticate && !(await params.shouldReauthenticate())) return;
  params.onReauthenticationRequired();
}

export async function applyCachedOAuthSessionRestoreResult(params: {
  result: OAuthCachedSessionRestoreResult;
  setUser: (user: UserInfo | null) => void;
  requestAlert: (request: AlertDialogRequest) => Promise<boolean>;
  onReauthenticationRequired: () => void;
  copy: AlertDialogRequest;
  shouldReauthenticate?: () => Promise<boolean>;
}): Promise<boolean> {
  if (params.result.status === "authenticated") {
    params.setUser(params.result.userInfo);
    return true;
  }

  if (params.result.status === "reauthentication-required") {
    // The authentication fact has expired and the UI login status cannot be cleared after the user confirms the pop-up window.
    await requestOAuthReauthentication(params);
  }

  return false;
}
