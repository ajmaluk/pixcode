import { z } from "zod";
import {
  parsePixCodeBuiltinModelConfigRules,
  parsePixCodeBuiltinProviderConfigRules,
  type ModelConfigRules,
  type ProviderConfigMap,
  type ProviderTemplateMap,
} from "@pixcode/provider";

export const PIXCODE_BUILTIN_RELEASE_SCHEMA_VERSION = 1 as const;
const RETIRED_ZAPI_PROVIDER_ID = "builtin:zapi";

export interface PixCodeBuiltinConfigContent {
  readonly providers: ProviderConfigMap;
  readonly providerTemplates: ProviderTemplateMap;
  readonly modelConfigRules: ModelConfigRules;
}

export interface PixCodeBuiltinRelease {
  readonly schemaVersion: typeof PIXCODE_BUILTIN_RELEASE_SCHEMA_VERSION;
  readonly revision: number;
  readonly config: PixCodeBuiltinConfigContent;
}

const releaseSchema = z
  .object({
    schemaVersion: z.literal(PIXCODE_BUILTIN_RELEASE_SCHEMA_VERSION),
    revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    config: z
      .object({
        providerConfigRules: z.unknown(),
        modelConfigRules: z.unknown(),
      })
      .strict(),
  })
  .strict();

export function decodePixCodeBuiltinRelease(input: unknown): PixCodeBuiltinRelease {
  const parsed = releaseSchema.parse(input);
  const { providers, providerTemplates } = parsePixCodeBuiltinProviderConfigRules(
    parsed.config.providerConfigRules,
  );
  // ZAPI has been retired from the product; old Remote Releases or LKG must not re-publish it
  // through the target Host Registry after the Renderer static entrypoint is removed. Reject the whole incompatible Release so Source falls back to compatible candidates.
  if (providers.has(RETIRED_ZAPI_PROVIDER_ID)) {
    throw new Error(
      `PixCode Built-in Release contains retired Provider: ${RETIRED_ZAPI_PROVIDER_ID}`,
    );
  }
  return Object.freeze({
    schemaVersion: PIXCODE_BUILTIN_RELEASE_SCHEMA_VERSION,
    revision: parsed.revision,
    config: Object.freeze({
      providers,
      providerTemplates,
      modelConfigRules: parsePixCodeBuiltinModelConfigRules(parsed.config.modelConfigRules),
    }),
  });
}

export function encodePixCodeBuiltinRelease(release: PixCodeBuiltinRelease): object {
  return {
    schemaVersion: PIXCODE_BUILTIN_RELEASE_SCHEMA_VERSION,
    revision: release.revision,
    config: {
      providerConfigRules: {
        templateRules: release.config.providerTemplates.toJSON(),
        providerRules: release.config.providers.toJSON(),
      },
      modelConfigRules: release.config.modelConfigRules.toPixCodeBuiltinJSON(),
    },
  };
}

export function serializePixCodeBuiltinRelease(release: PixCodeBuiltinRelease): string {
  return JSON.stringify(encodePixCodeBuiltinRelease(release));
}
