import { app } from "electron";
import { join } from "node:path";
import { PIXCODE_ENV } from "@pixcode/shared";

export function resolvePixCodeBuiltinProviderConfigFilePath(options?: {
  readonly appPath?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly isPackaged?: boolean;
  readonly resourcesPath?: string;
}): string {
  const explicitPath = (options?.env ?? process.env)[
    "PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE"
  ]?.trim();
  if (explicitPath) return explicitPath;
  if (options?.isPackaged ?? app.isPackaged) {
    return join(
      options?.resourcesPath ?? process.resourcesPath,
      "config/provider/pixcode-builtin.json",
    );
  }
  // There is no resources copying step in the development state, and the same source file must be read as the production environment for build injection.
  const filename =
    PIXCODE_ENV === "production" ? "pixcode-builtin.json" : "pixcode-builtin.test.json";
  return join(options?.appPath ?? app.getAppPath(), "../../config/provider", filename);
}
