import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  materializePixCodeBuiltinProviderConfig,
  NodePixCodeBuiltinProviderConfigSource,
  PERSONAL_PROVIDER_CONFIG_FILE_NAME,
  resolvePixCodeBuiltinCachePaths,
  resolvePixCodeBuiltinClientPlatform,
  PIXCODE_BUILTIN_PROVIDER_BUNDLED_CONFIG_FILE_ENV,
  PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV,
  PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV,
  type PixCodeBuiltinRefreshEvent,
} from "@pixcode/provider-node";
import { resolveRuntimePixCodeEndpointOrigin, PIXCODE_VERSION } from "@pixcode/shared";
import type { CliEnv } from "./env.js";

export const SEA_PIXCODE_BUILTIN_PROVIDER_CONFIG_ASSET_KEY = "pixcode-provider/pixcode-builtin.json";

export function createCliProviderRefreshReporter(
  stderr: Pick<NodeJS.WriteStream, "write"> = process.stderr,
) {
  return {
    onBuiltinRefreshError(error: unknown) {
      stderr.write(
        `PixCode Built-in refresh failed: ${error instanceof Error ? error.message : "unknown error"}\n`,
      );
    },
    onBuiltinRefreshResult(event: PixCodeBuiltinRefreshEvent) {
      // TTL checks are not a production event; successful updates only leave traces by default and cannot output CDN URL query parameters or content.
      if (event.result === "updated" || process.env.NODE_ENV !== "production") {
        stderr.write(
          `PixCode Built-in ${event.result}${event.reason ? ` (${event.reason})` : ""}${event.revision === undefined ? "" : ` revision=${event.revision} source=CDN`}\n`,
        );
      }
    },
  };
}

type SeaProviderConfigAssets = Pick<typeof import("node:sea"), "getAsset" | "isSea">;

interface PrepareCliProviderRuntimeEnvOptions {
  readonly argv: readonly string[];
  readonly env: CliEnv;
  readonly dataBaseDir?: string;
  readonly entrypoint?: string;
  readonly sea?: SeaProviderConfigAssets;
  readonly appVersion?: string;
  readonly platform?: string;
}

/** Provider Config that locates the same Environment for the CLI Entry selected to run Core or write the model. */
export async function prepareCliProviderRuntimeEnv(
  options: PrepareCliProviderRuntimeEnvOptions,
): Promise<Record<string, string>> {
  if (!requiresProviderRuntime(options.argv)) return {};

  const explicitPixCodeBuiltin = options.env[PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]?.trim();
  const explicitPersonal = options.env[PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]?.trim();
  const dataBaseDir = options.dataBaseDir ?? options.env.PIXCODE_DATA_BASE_DIR?.trim() ?? homedir();
  if (explicitPixCodeBuiltin && explicitPersonal) {
    return {
      [PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: explicitPixCodeBuiltin,
      [PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: explicitPersonal,
    };
  }

  const pixcodeBuiltinFilePath =
    explicitPixCodeBuiltin ??
    (await resolveBundledPixCodeBuiltinProviderConfig({
      dataBaseDir,
      entrypoint: options.entrypoint ?? process.argv[1],
      sea: options.sea ?? getSeaProviderConfigAssets(),
    }));
  const personalFilePath =
    explicitPersonal ?? join(dataBaseDir, ".pixcode", "v2", PERSONAL_PROVIDER_CONFIG_FILE_NAME);
  const appVersion = options.appVersion ?? PIXCODE_VERSION;
  const platform = options.platform ?? resolvePixCodeBuiltinClientPlatform();
  const pixcodeEndpointOrigin = resolveRuntimePixCodeEndpointOrigin(options.env);
  const cachePaths = resolvePixCodeBuiltinCachePaths({
    environmentConfigRoot: join(dataBaseDir, ".pixcode", "v2"),
    platform,
    appVersion,
    pixcodeEndpointOrigin,
  });
  const source = new NodePixCodeBuiltinProviderConfigSource({
    bundledFilePath: pixcodeBuiltinFilePath,
    activeFilePath: cachePaths.activeFilePath,
    watch: false,
  });
  // The entry only prepares resources and paths; the download is held and canceled by the Prompt/TUI long-life cycle Runtime.
  try {
    await source.read();
  } finally {
    source.dispose();
  }

  return {
    [PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: cachePaths.activeFilePath,
    [PIXCODE_BUILTIN_PROVIDER_BUNDLED_CONFIG_FILE_ENV]: pixcodeBuiltinFilePath,
    [PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: personalFilePath,
  };
}

function requiresProviderRuntime(argv: readonly string[]): boolean {
  if (argv.some((arg) => arg === "--help" || arg === "-h" || arg === "--version" || arg === "-v")) {
    return false;
  }
  if (
    argv.some(
      (arg) =>
        arg === "--prompt" ||
        arg.startsWith("--prompt=") ||
        arg === "--target" ||
        arg.startsWith("--target="),
    )
  ) {
    return true;
  }

  const command = argv[0];
  if (command === undefined || command.startsWith("-")) return true;
  return (
    command === "tui" ||
    command === "app-server" ||
    command === "agent-server" ||
    command === "login" ||
    command === "logout"
  );
}

async function resolveBundledPixCodeBuiltinProviderConfig(input: {
  readonly dataBaseDir: string;
  readonly entrypoint: string | undefined;
  readonly sea: SeaProviderConfigAssets | undefined;
}): Promise<string> {
  if (input.sea?.isSea()) {
    const content = input.sea.getAsset(SEA_PIXCODE_BUILTIN_PROVIDER_CONFIG_ASSET_KEY, "utf8");
    return materializePixCodeBuiltinProviderConfig({
      environmentConfigRoot: join(input.dataBaseDir, ".pixcode", "v2"),
      content,
    });
  }

  const entrypoint = input.entrypoint?.trim();
  if (!entrypoint) throw new Error("Unable to locate CLI PixCode Built-in Provider Config: missing entrypoint path");
  // Global bin may be a symlink; resolve bundled config relative to the real entrypoint.
  const entryDirectory = dirname(realpathSync(resolve(entrypoint)));
  const candidates = [
    join(entryDirectory, "provider", "pixcode-builtin.json"),
    resolve(entryDirectory, "../../../../../config/provider/pixcode-builtin.json"),
  ];
  const candidate = candidates.find((filePath) => existsSync(filePath));
  if (candidate) return candidate;
  throw new Error(`Unable to locate CLI PixCode Built-in Provider Config: ${candidates.join(", ")}`);
}

function getSeaProviderConfigAssets(): SeaProviderConfigAssets | undefined {
  const getBuiltinModule = process.getBuiltinModule as
    | ((id: "node:sea") => typeof import("node:sea"))
    | undefined;
  return getBuiltinModule?.("node:sea");
}
