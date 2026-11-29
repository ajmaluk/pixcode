import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, parse, resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import {
  PIXCODE_RUNTIME_ENV_KEY,
  buildPixCodeToolEnvPassthroughEnv,
  mintStandalonePixCodeCuaBrokerCredentials,
  normalizePixCodeRuntimeEnv,
  sanitizePixCodeRuntimeEnv,
  sanitizePixCodeRuntimeEnvInPlace,
  type PixCodeRuntimeEnv,
} from "@pixcode/shared/runtime-env";

export type CliEnv = Record<string, string | undefined>;

export type DotenvLoadResult = {
  error?: Error;
  keys: string[];
  loaded: boolean;
  path?: string;
};

export type LoadCliDotenvOptions = {
  cwd?: string;
  env?: CliEnv;
};

export function prepareCliRuntimeEnv(
  env: CliEnv = process.env,
  argv: readonly string[] = process.argv,
): CliEnv {
  const prepared = {
    ...sanitizePixCodeRuntimeEnv(env),
    ...buildPixCodeToolEnvPassthroughEnv(env),
  };
  applyCliRuntimeEnvDefaults(prepared, argv);
  return prepared;
}

export function applyCliRuntimeEnvSanitization(
  env: CliEnv,
  argv: readonly string[] = process.argv,
): void {
  const toolEnvPassthrough = buildPixCodeToolEnvPassthroughEnv(env);
  sanitizePixCodeRuntimeEnvInPlace(env);
  Object.assign(env, toolEnvPassthrough);
  applyCliRuntimeEnvDefaults(env, argv);
}

const STANDALONE_CUA_PLATFORMS: ReadonlySet<NodeJS.Platform> = new Set(["darwin", "win32"]);

/** For rules, see docs/design/v2/cua-standalone-in-process-broker.md "Form Determination". */
export function mintStandaloneCuaCredentialsIfEligible(input: {
  isProtocol: boolean;
  isPluginHost: boolean;
  platform: NodeJS.Platform;
}): boolean {
  if (input.isProtocol || input.isPluginHost) return false;
  if (!STANDALONE_CUA_PLATFORMS.has(input.platform)) return false;
  return mintStandalonePixCodeCuaBrokerCredentials();
}

export const findDotenv = (startDir: string): string | undefined => {
  let current = resolve(startDir);
  const root = parse(current).root;

  while (true) {
    const candidate = resolve(current, ".env");
    // Users may .env used as a directory (e.g. ~/.env/modelscope).
    // existsSync only checks existence and does not distinguish between files/directories; isFile must be checked explicitly to avoid loadDotenv errors.
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return candidate;
    }

    if (current === root) {
      return undefined;
    }

    const parent = dirname(current);
    if (parent === current) {
      return undefined;
    }
    current = parent;
  }
};

export const loadCliDotenv = (options: LoadCliDotenvOptions = {}): DotenvLoadResult => {
  const env = options.env ?? process.env;
  const dotenvPath = findDotenv(options.cwd ?? process.cwd());

  if (!dotenvPath) {
    return {
      keys: [],
      loaded: false,
    };
  }

  // The build used to inline .env values into dist. Loading at the CLI boundary
  // keeps secrets runtime-scoped and lets users rotate .env without rebuilding.
  const result = loadDotenv({
    override: false,
    path: dotenvPath,
    processEnv: env,
    quiet: true,
  });

  if (result.error) {
    return {
      error: result.error,
      keys: [],
      loaded: false,
      path: dotenvPath,
    };
  }

  return {
    keys: Object.keys(result.parsed ?? {}),
    loaded: true,
    path: dotenvPath,
  };
};

export function shouldLoadCliDotenvForProtocolServer(env: CliEnv): boolean {
  return resolveCliRuntimeEnv(env, process.argv) === "development";
}

function applyCliRuntimeEnvDefaults(env: CliEnv, argv: readonly string[]): void {
  env[PIXCODE_RUNTIME_ENV_KEY] = resolveCliRuntimeEnv(env, argv);
  applyBetaStorageDefault(env, argv);
}

function resolveCliRuntimeEnv(env: CliEnv, argv: readonly string[]): PixCodeRuntimeEnv {
  const explicit = normalizePixCodeRuntimeEnv(env[PIXCODE_RUNTIME_ENV_KEY]);
  if (explicit) {
    return explicit;
  }

  // NODE_ENV is no longer read by the CLI runtime. The source code tsx entry still represents the local development form.
  // But this determination comes from the entry path, not from NODE_ENV in the user shell.
  const entrypoint = (argv[1] ?? "").replace(/\\/g, "/");
  return entrypoint.endsWith(".ts") && entrypoint.includes("packages/cli/src")
    ? "development"
    : "production";
}

function applyBetaStorageDefault(env: CliEnv, argv: readonly string[]): void {
  if (env.PIXCODE_STORAGE_DIR?.trim()) return;
  const explicitBeta = env.PIXCODE_BETA === "1" || env.PIXCODE_ENV === "beta";
  const invokedAsBeta = argv.some((arg) => /(^|[/\\])pixcode-beta(?:$|\.)/u.test(arg));
  if (!explicitBeta && !invokedAsBeta) return;
  env.PIXCODE_STORAGE_DIR = join(homedir(), ".pixcode-beta");
}
