export const PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV = "PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE";
export const PIXCODE_BUILTIN_PROVIDER_BUNDLED_CONFIG_FILE_ENV =
  "PIXCODE_BUILTIN_PROVIDER_BUNDLED_CONFIG_FILE";
export const PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV = "PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE";
export const PERSONAL_PROVIDER_CONFIG_FILE_NAME = "provider_config.json";

export interface NodeProviderRuntimePaths {
  readonly pixcodeBuiltinFilePath: string;
  readonly personalFilePath: string;
}

export function createNodeProviderRuntimePathEnv(
  paths: NodeProviderRuntimePaths,
): Record<string, string> {
  return {
    [PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: paths.pixcodeBuiltinFilePath,
    [PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: paths.personalFilePath,
  };
}

export function resolveNodeProviderRuntimePaths(
  env: Readonly<Record<string, string | undefined>>,
): NodeProviderRuntimePaths | null {
  const pixcodeBuiltinFilePath = env[PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]?.trim();
  const personalFilePath = env[PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]?.trim();
  if (!pixcodeBuiltinFilePath && !personalFilePath) return null;
  if (!pixcodeBuiltinFilePath || !personalFilePath) {
    throw new Error("PixCode Built-in and Personal Provider Config paths must both be provided");
  }
  return Object.freeze({ pixcodeBuiltinFilePath, personalFilePath });
}
