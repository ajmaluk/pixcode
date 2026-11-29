import {
  normalizeTelemetryUiMode,
  PIXCODE_AGENT_PROVIDER,
  type TelemetryUiMode,
  type PlanIdentitySnapshot,
  type PixCodeProvider,
} from "@pixcode/shared";
import { buildPromptTelemetryExtraDetail } from "@/lib/messageTelemetry.js";
import { encodeCustomModelValue } from "@/lib/pixcodeCustomModelValue.js";
import { legacyTelemetryProviderId } from "@/lib/providerTelemetryIdentity.js";

export function resolveLegacyConversationModelValue(params: {
  configProvider?: string | null;
  modelName?: string | null;
}): string | null | undefined {
  const configProvider = params.configProvider?.trim();
  const modelName = params.modelName?.trim();
  if (!configProvider || !modelName || configProvider === PIXCODE_AGENT_PROVIDER) {
    return params.modelName;
  }
  // Reason for repair: V4 config separates provider/model and saves it. If you report the model directly, the old UI will be lost.
  // `custom:<provider>:<model>` dimension causes the same model to fall into two sets of data bins in the old and new versions.
  return encodeCustomModelValue(legacyTelemetryProviderId(configProvider), modelName);
}

export { resolveLegacyRuntimeModelValue } from "@pixcode/shared/conversation-telemetry";

/** V4 config.provider is the actual model provider id; agentProvider represents the PixCode runtime. */
export function buildV4ConversationPromptTelemetryExtraDetail(params: {
  uiMode?: TelemetryUiMode;
  agentProvider?: PixCodeProvider;
  configProvider?: string | null;
  modelName?: string | null;
  askMode?: string | null;
  providerBaseURL?: string | null;
  planIdentitySnapshot?: PlanIdentitySnapshot | null;
}): Record<string, string> {
  const agentProvider = params.agentProvider ?? PIXCODE_AGENT_PROVIDER;
  const base = buildPromptTelemetryExtraDetail({
    askMode: params.askMode,
    modelName: resolveLegacyConversationModelValue(params),
    provider: agentProvider,
    providerBaseURL: params.providerBaseURL,
    planIdentitySnapshot: params.planIdentitySnapshot,
  });
  return {
    ...base,
    ui_mode: normalizeTelemetryUiMode(params.uiMode),
    message_source: "chat",
    task_trigger: "",
    // Composer sends normally; edit resend is rewritten from SessionPane.handleEdit to edit.
    send_type: "normal",
    model_provider: legacyTelemetryProviderId(
      params.configProvider?.trim() || base.model_provider || "",
    ),
    // agent represents the PixCode runtime and cannot be replaced by the model provider id.
    agent: agentProvider,
  };
}
