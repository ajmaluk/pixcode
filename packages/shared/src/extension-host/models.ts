import { z } from "zod";

// Return value of capability models.list (docs/plugins/extension-host.md §18.1 H9): same view as the input box model selector.

export const extensionModelSchema = z.strictObject({
  /** `<providerId>/<modelId>`. Model id may contain `/`: read providerId and modelId separately instead of splitting id. */
  id: z.string().min(1),
  providerId: z.string().min(1),
  modelId: z.string().min(1),
  /** Same as selector, which is modelId (model config has no display name). */
  label: z.string().min(1),
  /** Display name of provider; falls back to providerId if absent. */
  providerName: z.string().min(1),
});
export type ExtensionModel = z.infer<typeof extensionModelSchema>;

export const extensionModelListSchema = z.array(extensionModelSchema);
