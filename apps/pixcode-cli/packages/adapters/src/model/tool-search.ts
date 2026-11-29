import { TOOL_SEARCH_BETA, type Model, type ToolSearchCapability } from "@pixcode/contracts";

const ANTHROPIC_MESSAGES_API_TYPE = "anthropic-messages";

export function resolveToolSearchCapability(
  apiType: string,
  access: { type: string; mode?: string },
): ToolSearchCapability {
  const protocolSupported = apiType === ANTHROPIC_MESSAGES_API_TYPE;
  const codingPlan =
    access.type === "account" &&
    (access.mode === "individual-coding-plan" || access.mode === "team-coding-plan");
  return Object.freeze({ protocolSupported, defaultEnabled: protocolSupported && codingPlan });
}

export function toolSearchHeaders(headers: Record<string, string> | undefined, enabled?: boolean) {
  if (!enabled) return headers;
  const result = { ...headers };
  const key =
    Object.keys(result).find((name) => name.toLowerCase() === "anthropic-beta") ?? "anthropic-beta";
  result[key] = [
    ...new Set([
      ...(result[key]
        ?.split(",")
        .map((value) => value.trim())
        .filter(Boolean) ?? []),
      TOOL_SEARCH_BETA,
    ]),
  ].join(",");
  return result;
}

/** The model request capability is only determined by the protocol and access method; core projection selects the request form accordingly. */
export function resolveModelRequestCapabilities(
  apiType: string,
  access: { type: string; mode?: string },
): NonNullable<Model["requestCapabilities"]> {
  return {
    toolSearch: resolveToolSearchCapability(apiType, access),
    // Only the Anthropic Messages protocol incorporates reminders into tool results; OpenAI compatible protocols maintain separate user messages.
    foldRemindersIntoToolResults: apiType === ANTHROPIC_MESSAGES_API_TYPE,
    // Anthropic Messages requests without replies with no visible content (only thoughts and blank text) are removed by the core projection step one.
    dropReasoningOnlyOrBlankAssistants: apiType === ANTHROPIC_MESSAGES_API_TYPE,
  };
}
