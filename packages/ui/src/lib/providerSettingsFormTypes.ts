import { isApiKeyAccess } from "@pixcode/provider";
import type {
  ConfigValidationIssue,
  AccountProviderState,
  ModelConfigObject,
  ProviderConfigObject,
  ProviderSettingsProviderView,
} from "@pixcode/provider";

/** Set the Provider state used by the page in an editing session. */
export interface ProviderSettingsFormProvider extends Pick<
  ProviderSettingsProviderView,
  "providerName" | "templateId"
> {
  providerId: string;
  /** Only this explicit rename patch; other editors are not allowed to materialize inherited names into personal configurations. */
  providerNameUpdate?: string | null;
  /** Only the outer patch of this explicit switch; ordinary field editing does not copy and inherit the start and stop values. */
  enabledUpdate?: boolean;
  enabled: boolean;
  /** Registry status based on current Official, Personal and Account Facts. */
  executable: boolean;
  accountState?: AccountProviderState;
  issues?: readonly ConfigValidationIssue[];
  hasPersonalConfig: boolean;
  /** Renderer only modifies and submits this sparse Personal Overlay. */
  personalConfig: ProviderConfigObject;
  /** Read-only inheritance of baseline and instant form display values, not direct persistence. */
  config: ProviderConfigObject;
  models: ProviderSettingsFormModel[];
}

/** Set the Model state used by the page in an editing session. */
export interface ProviderSettingsFormModel {
  kind: "candidate";
  modelId: string;
  builtin: boolean;
  /** Built-in Rule parsing results before Personal Rule overlay, used for editor expression inheritance and sparse coverage. */
  inheritedConfig?: ModelConfigObject;
  personalConfig: ModelConfigObject;
  /** Default or true means following Built-in recommended configuration; false means fixed personal configuration. */
  useRecommendedConfig?: boolean;
  config: ModelConfigObject;
  hasPersonalConfig: boolean;
  executable: boolean;
  selectable: boolean;
  issues?: readonly ConfigValidationIssue[];
}

export function getProviderFormLabel(
  provider: Pick<ProviderSettingsFormProvider, "providerId" | "providerName">,
): string {
  return provider.providerName?.trim() || provider.providerId;
}

export function getProviderFormApiKey(
  provider: Pick<ProviderSettingsFormProvider, "config">,
): string {
  return isApiKeyAccess(provider.config.access) ? (provider.config.access.apiKey ?? "") : "";
}

export function getProviderFormApiKeyManagementUrl(
  provider: Pick<ProviderSettingsFormProvider, "config">,
): string | undefined {
  return isApiKeyAccess(provider.config.access)
    ? (provider.config.access.apiKeyManagementUrl ?? undefined)
    : undefined;
}
