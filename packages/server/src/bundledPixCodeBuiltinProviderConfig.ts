import { materializePixCodeBuiltinProviderConfig } from "@pixcode/services/node";

declare const __PIXCODE_BUILTIN_PROVIDER_CONFIG_JSON__: string | undefined;

export interface MaterializeBundledPixCodeBuiltinProviderConfigOptions {
  readonly environmentConfigRoot: string;
  readonly content: string;
}

/** Returns the PixCode Built-in Provider Config embedded into the remote Server at build time. */
export function readBundledPixCodeBuiltinProviderConfig(): string {
  if (typeof __PIXCODE_BUILTIN_PROVIDER_CONFIG_JSON__ !== "string") {
    throw new Error("This build does not embed the PixCode built-in provider config");
  }
  return __PIXCODE_BUILTIN_PROVIDER_CONFIG_JSON__;
}

/**
 * Atomically materializes the PixCode Built-in Config to a fixed resource copy for its environment.
 * Exits the old process before upgrading; does not keep historical files growing by content hash.
 */
export async function materializeBundledPixCodeBuiltinProviderConfig(
  options: MaterializeBundledPixCodeBuiltinProviderConfigOptions,
): Promise<string> {
  return materializePixCodeBuiltinProviderConfig(options);
}
