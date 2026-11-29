/**
 * Domestic entrance (zai_cn) new account fixture: the account has never been registered with the account provider.
 * The PixCode body and JWT are valid; the login return packet and profile only have the PixCode body and no account-provider associated block.
 * Spec shares these values ​​with the account control plane mock to avoid profile mismatching caused by writing an identity on both sides.
 */
export const CN_UNLINKED_E2E_USER_ID = "pixcode-cn-new-user";
export const CN_UNLINKED_E2E_PIXCODE_JWT = "e2e-cn-unlinked-pixcode-jwt";
export const CN_UNLINKED_E2E_UPSTREAM_TOKEN = "e2e-cn-unlinked-upstream-oauth";

/** A profile that is clearly successful but not relevant: it cannot be interpreted as a query failure, nor can it generate relevant material. */
export function buildCnUnlinkedProfileResponse() {
  return {
    code: 0,
    data: { user: { user_id: CN_UNLINKED_E2E_USER_ID, name: "CN New User" } },
  };
}

/** Isolate domestic login sessions in credentials files; only write to OAuth namespaces read by the current product. */
export function buildCnUnlinkedSessionCredentials(): Record<string, string> {
  return {
    "oauth:active_provider": "zai_cn",
    "oauth:session_revision": "e2e-cn-unlinked-revision",
    "oauth:zai_cn:access_token": CN_UNLINKED_E2E_UPSTREAM_TOKEN,
    "oauth:zai_cn:user_info": JSON.stringify({
      user_id: CN_UNLINKED_E2E_USER_ID,
      name: "CN New User",
    }),
    pixcodejwttoken: CN_UNLINKED_E2E_PIXCODE_JWT,
  };
}
