import {
  CUSTOM_SUPPLIER_KEY_PREFIX,
  GHOST_SUPPLIER_KEY_PREFIX,
  buildNativeSupplierKey,
  resolveSupplierKeyFromModelDisplayValue,
  type PixCodeConfigOption,
  type PixCodeProvider,
  type PixCodeTaskMeta,
} from "@pixcode/shared";
import { decodeCustomModelValue } from "@/lib/pixcodeCustomModelValue.js";

interface ModelConfigSyncScope {
  provider: PixCodeProvider;
  supplierKey: string;
}

export interface ModelConfigSyncWorkspaceSnapshot {
  activeTaskId: string | null;
  selectedProvider: PixCodeProvider;
  selectedSupplierKey: string;
  configOptions: PixCodeConfigOption[] | null;
  optimisticTaskListByTaskId: Record<string, Pick<PixCodeTaskMeta, "provider">>;
  taskListCache: PixCodeTaskMeta[] | null;
}

export function parseCustomProviderIdFromSupplierKey(supplierKey: string): string | null {
  const normalizedSupplierKey = supplierKey.trim();
  if (normalizedSupplierKey.startsWith(CUSTOM_SUPPLIER_KEY_PREFIX)) {
    const providerId = normalizedSupplierKey.slice(CUSTOM_SUPPLIER_KEY_PREFIX.length).trim();
    return providerId || null;
  }

  if (!normalizedSupplierKey.startsWith(GHOST_SUPPLIER_KEY_PREFIX)) {
    return null;
  }

  const firstSeparatorIndex = normalizedSupplierKey.indexOf(":", GHOST_SUPPLIER_KEY_PREFIX.length);
  const secondSeparatorIndex =
    firstSeparatorIndex >= 0 ? normalizedSupplierKey.indexOf(":", firstSeparatorIndex + 1) : -1;
  if (secondSeparatorIndex < 0) {
    return null;
  }

  const encodedIdentity = normalizedSupplierKey.slice(secondSeparatorIndex + 1);
  let identity = encodedIdentity;
  try {
    identity = decodeURIComponent(encodedIdentity);
  } catch {
    identity = encodedIdentity;
  }

  // After the custom provider configuration is modified, the current model may be in ghost
  // supplier status, key is in the form of ghost:glm:no-preference:provider=provider-demo...
  // Only identifying custom:* will cause subsequent provider registry refreshes to fail to locate the custom provider.
  // Here, the provider metadata is restored from the ghost identity to ensure that the corresponding configuration can be refreshed after saving the configuration.
  const providerSegment = identity
    .split(",")
    .map((segment) => segment.trim())
    .find((segment) => segment.startsWith("provider="));
  const providerId = providerSegment?.slice("provider=".length).trim();
  return providerId || null;
}

export function isCustomSupplierKeyForProvider(supplierKey: string, providerId: string): boolean {
  return parseCustomProviderIdFromSupplierKey(supplierKey) === providerId.trim();
}

function isCustomSupplierKey(supplierKey: string): boolean {
  return parseCustomProviderIdFromSupplierKey(supplierKey) !== null;
}

function resolveModelSupplierKeyFromConfigOptions(
  configOptions: PixCodeConfigOption[] | null,
  provider: PixCodeProvider,
): string | null {
  const modelValue = resolveModelValueFromConfigOptions(configOptions);
  if (!modelValue) {
    return null;
  }

  return resolveSupplierKeyFromModelDisplayValue(provider, modelValue);
}

function resolveActiveTaskProvider(
  snapshot: ModelConfigSyncWorkspaceSnapshot,
): PixCodeProvider | null {
  const activeTaskId = snapshot.activeTaskId?.trim();
  if (!activeTaskId) {
    return null;
  }

  const taskProvider =
    snapshot.optimisticTaskListByTaskId[activeTaskId]?.provider ??
    snapshot.taskListCache?.find((task) => task.taskId === activeTaskId)?.provider ??
    null;

  return taskProvider ?? null;
}

export function resolveWorkspaceModelConfigSyncScope(
  snapshot: ModelConfigSyncWorkspaceSnapshot,
): ModelConfigSyncScope {
  const activeTaskProvider = resolveActiveTaskProvider(snapshot);
  if (!activeTaskProvider) {
    return {
      provider: snapshot.selectedProvider,
      supplierKey: snapshot.selectedSupplierKey,
    };
  }

  const modelSupplierKey = resolveModelSupplierKeyFromConfigOptions(
    snapshot.configOptions,
    activeTaskProvider,
  );
  if (modelSupplierKey && isCustomSupplierKey(modelSupplierKey)) {
    return {
      provider: activeTaskProvider,
      supplierKey: modelSupplierKey,
    };
  }

  if (activeTaskProvider === snapshot.selectedProvider) {
    // Bugfix: PixCode Agent return packages in custom provider runs often only carry pure model names (such as glm-5.1),
    // Direct derivation based on the model value will misjudge it as a native supplier, causing the settings page to be refreshed to the wrong scope after saving.
    // When the current provider is consistent with selectedProvider, the pure model name cannot prove that supplier has changed, so selectedSupplierKey continues to be used.
    return {
      provider: activeTaskProvider,
      supplierKey: snapshot.selectedSupplierKey,
    };
  }

  if (modelSupplierKey) {
    return {
      provider: activeTaskProvider,
      supplierKey: modelSupplierKey,
    };
  }

  return {
    provider: activeTaskProvider,
    supplierKey: buildNativeSupplierKey(activeTaskProvider),
  };
}

function resolveModelValueFromConfigOptions(
  configOptions: PixCodeConfigOption[] | null,
): string | null {
  const modelOption = configOptions?.find(
    (option) => option.category === "model" && option.type === "select",
  );

  if (!modelOption) {
    return null;
  }

  const modelValue = modelOption.currentValue;
  const normalizedModelValue =
    typeof modelValue === "string" ? modelValue.trim() : String(modelValue ?? "").trim();

  return normalizedModelValue.length > 0 ? normalizedModelValue : null;
}

export function resolveModelNameForConfigSync(params: {
  configOptions: PixCodeConfigOption[] | null;
  selectedProvider: PixCodeProvider;
  providerId: string;
  providerModels: string[];
}): string | undefined {
  const modelValue = resolveModelValueFromConfigOptions(params.configOptions);
  if (!modelValue) {
    return undefined;
  }

  const decodedCustomValue = decodeCustomModelValue(modelValue);
  if (decodedCustomValue?.providerId === params.providerId) {
    const customModelName = decodedCustomValue.modelName?.trim();
    if (customModelName && params.providerModels.includes(customModelName)) {
      return customModelName;
    }

    return undefined;
  }

  if (params.providerModels.includes(modelValue)) {
    return modelValue;
  }

  return undefined;
}
