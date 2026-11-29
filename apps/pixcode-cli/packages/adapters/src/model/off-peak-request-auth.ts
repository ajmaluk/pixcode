import type {
  ModelInvocationContext,
  ModelRequestAuth,
  ModelRequestAuthSourceInput,
} from "@pixcode/contracts";
import type { PixCodeProviderAccountAccess } from "@pixcode/shared";

/** Distributing snapshots only fixes the ticket and login scope; short-term PAT must be resolved to the original owner on every HTTP attempt. */
export async function refreshOffPeakRequestAuth(params: {
  auth: ModelRequestAuth;
  input: ModelRequestAuthSourceInput & { rejectedProjectTokenFingerprint?: string };
  accountAccess: PixCodeProviderAccountAccess;
  refresh?: ModelInvocationContext["refreshRuntimeHeadersBeforeAttempt"];
}): Promise<ModelRequestAuth> {
  const { auth } = params;
  if (!auth.accountScope) return auth;
  if (!params.refresh) throw new Error("Off-peak request auth owner is unavailable");
  const result = await params.refresh({
    ...params.input,
    accountAccess: params.accountAccess,
    expectedAccountScope: auth.accountScope,
    reason: "model-request",
  });
  if (
    !result.headersApplied ||
    !result.requestAuth?.apiKey?.trim() ||
    result.requestAuth.accountScope !== auth.accountScope
  )
    throw new Error("project_token_scope_invalidated");
  const headers = { ...auth.headers };
  for (const name of Object.keys(headers)) {
    if (name.toLowerCase() === "x-coding-plan-api-key") delete headers[name];
  }
  return {
    ...auth,
    apiKeyId: result.requestAuth.apiKeyId,
    headers: { ...headers, "X-Coding-Plan-Api-Key": result.requestAuth.apiKey },
  };
}
