import { pixcodeWorkspaceUpdateOffPeakToolPolicyParamsSchema } from "@pixcode/shared";
import { parseParams, type PixCodeProtocolAgentServerContext } from "./server-types.js";

/**
 * Off-Peak tool surface access control is grayscale effective and local workspace. The shared pool only contains local workspace and supports the same conditions;
 * The remote end remains independent, so it can be cached per process. createRecord for legacy create/resume, v4 createSession and v4 cold recovery
 * (subscribe → resumePersistedSession, no host parameter channel) unified reading.
 * Only records created/restored later are affected; the tool surface of active records is not recycled (consistent with the grayscale midway flipping strategy).
 */
export async function updateOffPeakToolPolicy(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
) {
  const params = parseParams(pixcodeWorkspaceUpdateOffPeakToolPolicyParamsSchema, rawParams);
  context.appRuntimePreferences.offPeakToolEnabled = params.enabled;
  return { workspace: params.workspace, enabled: params.enabled };
}
