import { pixcodeWorkspaceUpdateInteractionPreferencesParamsSchema } from "@pixcode/shared";
import { parseParams, type PixCodeProtocolAgentServerContext } from "./server-types.js";

/**
 * Apply Host global interaction preferences. Each workspace within the shared CLI receives the same settings, and the registry is in-process
 * The authoritative gate shared by main tasks, background tasks and sub-Agents; Host is serially synchronized based on physical connection.
 */
export async function updateInteractionPreferences(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
) {
  const params = parseParams(pixcodeWorkspaceUpdateInteractionPreferencesParamsSchema, rawParams);
  const enabled = params.preferences.askUserQuestionAutoResolutionEnabled;
  context.appRuntimePreferences.askUserQuestionAutoResolutionEnabled = enabled;
  const snoozedInteractionCount =
    await context.v4Interactions.setAskUserQuestionAutoResolutionEnabled(enabled);

  return {
    workspace: params.workspace,
    askUserQuestionAutoResolutionEnabled: enabled,
    snoozedInteractionCount,
  };
}
