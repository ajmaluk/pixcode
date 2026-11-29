import { z } from "zod";

// Plugin settings (docs/plugins/extension-host.md §16.7): shape of settings.get / settings.onDidChange capabilities.
// Values are effective user-layer values for this plugin (manifest defaults ⊕ user-layer options, including sensitive values), owned by CLI.
// Only for the caller's own plugin: the gateway injects the plugin ID; there is no plugin ID in the input params.

export const extensionSettingValueSchema = z.union([z.string(), z.number(), z.boolean()]);

export const extensionSettingsSchema = z.strictObject({
  values: z.record(z.string(), extensionSettingValueSchema),
});
export type ExtensionSettings = z.infer<typeof extensionSettingsSchema>;

// —— settings.update (§18.1 H1): write user-layer settings for this plugin ——

/** Upper bounds on keys per call, key length, and string value length: prevents malformed inputs from bloating RPC and config files. */
export const EXTENSION_SETTINGS_UPDATE_MAX_KEYS = 64;
export const EXTENSION_SETTINGS_KEY_MAX_LENGTH = 128;
export const EXTENSION_SETTINGS_STRING_MAX_LENGTH = 16384;

const settingKeySchema = z.string().min(1).max(EXTENSION_SETTINGS_KEY_MAX_LENGTH);

/**
 * `values` writes (empty string is also a value), `clear` deletes (deletes sensitive values from both places). At least one must be non-empty, and the same key cannot be both written and cleared.
 * Whether keys belong to this plugin's userConfig and whether value types match are validated by Window Host against the manifest (requires reading the plugin manifest).
 */
export const extensionSettingsUpdateSchema = z
  .strictObject({
    values: z
      .record(
        settingKeySchema,
        z.union([
          z.string().max(EXTENSION_SETTINGS_STRING_MAX_LENGTH),
          // zod 4's number already rejects Infinity and NaN.
          z.number(),
          z.boolean(),
        ]),
      )
      .refine((values) => Object.keys(values).length <= EXTENSION_SETTINGS_UPDATE_MAX_KEYS, {
        message: `at most ${EXTENSION_SETTINGS_UPDATE_MAX_KEYS} keys`,
      })
      .optional(),
    clear: z.array(settingKeySchema).max(EXTENSION_SETTINGS_UPDATE_MAX_KEYS).optional(),
  })
  .refine((input) => Object.keys(input.values ?? {}).length > 0 || (input.clear?.length ?? 0) > 0, {
    message: "settings.update needs values or clear",
  })
  .refine((input) => !(input.clear ?? []).some((key) => Object.hasOwn(input.values ?? {}, key)), {
    message: "a key cannot be both written and cleared",
  });
export type ExtensionSettingsUpdate = z.infer<typeof extensionSettingsUpdateSchema>;
