import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { pathToFileURL } from "node:url";
import { tsImport } from "tsx/esm/api";

const repositoryRoot = resolve(import.meta.dirname, "..");

/** @param {{root?: string, env?: Record<string, string | undefined>}} options */
export async function resolveBuiltinProviderBuildEnvironment({
  root = repositoryRoot,
  env = process.env,
} = {}) {
  let value = env.PIXCODE_ENV;
  if (!value?.trim()) {
    const files = [
      ".env",
      ...(env.NODE_ENV === "production"
        ? [".env.production"]
        : [".env.development", ".env.development.local"]),
    ];
    for (const file of files) {
      let content;
      try {
        content = await readFile(resolve(root, file), "utf8");
      } catch (error) {
        if (error.code === "ENOENT") continue;
        throw error;
      }
      const parsed = parseEnv(content);
      if (parsed.PIXCODE_ENV !== undefined) value = parsed.PIXCODE_ENV;
    }
  }
  const normalized = value?.trim().toLowerCase() || "test";
  if (normalized !== "test" && normalized !== "production") {
    throw new Error(`Invalid PIXCODE_ENV for Built-in Provider build: ${normalized}`);
  }
  return normalized;
}

/** @param {{root?: string, env?: Record<string, string | undefined>}} options */
export async function loadBuiltinProviderConfig({ root = repositoryRoot, env = process.env } = {}) {
  const environment = await resolveBuiltinProviderBuildEnvironment({ root, env });
  const filename =
    environment === "production" ? "pixcode-builtin.json" : "pixcode-builtin.test.json";
  const sourcePath = resolve(root, "config/provider", filename);
  try {
    const content = await readFile(sourcePath, "utf8");
    // Reuse the full runtime Release validation at build time to catch schema incompatibilities before packaging succeeds.
    // tsx is only used by build tools to load repo TS; it is not bundled into the product and does not duplicate validation rules.
    // On Windows, absolute drive letters are treated as URL schemes by ESM, so convert to a file URL to share one loader across platforms.
    const { decodePixCodeBuiltinRelease } = await tsImport(
      pathToFileURL(
        resolve(repositoryRoot, "packages/provider-node/src/pixcode-builtin-release.ts"),
      ).href,
      import.meta.url,
    );
    decodePixCodeBuiltinRelease(JSON.parse(content));
    return { environment, sourcePath, content };
  } catch (error) {
    throw new Error(`Invalid Built-in Provider config (${environment}): ${sourcePath}`, {
      cause: error,
    });
  }
}

/** @param {{directory: string, root?: string, env?: Record<string, string | undefined>}} options */
export async function stageBuiltinProviderConfig({ directory, ...options }) {
  const config = await loadBuiltinProviderConfig(options);
  await mkdir(directory, { recursive: true });
  // bootstrap can reuse JS, but must not reuse standalone config assets from a previous environment/version.
  await writeFile(resolve(directory, "pixcode-builtin.json"), config.content, "utf8");
  return config;
}
