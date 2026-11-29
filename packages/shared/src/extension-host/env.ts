import { z } from "zod";

// App environment (docs/plugins/extension-host.md §16.11): sole owner is Renderer (UI language lives only in Renderer).
// Follows the workbench reporting path: Renderer reports to Window Host on language change, Window Host keeps only the latest copy,
// and extensions read it via env.get / env.onDidChange.

/** BCP 47 language tag, e.g. `zh-CN`, `en-US`. */
export const extensionEnvSchema = z.strictObject({
  locale: z.string().min(2).max(35),
});
export type ExtensionEnv = z.infer<typeof extensionEnvSchema>;
