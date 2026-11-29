import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve as resolvePath } from "node:path";
import { PIXCODE_AGENT_RUNTIME, sanitizePixCodeRuntimeEnvInPlace } from "@pixcode/shared";
import { getDataBaseDir, getProviderWorkspaceConfigDir } from "../paths.js";
import { buildRuntimeProcessEnvPatch } from "./runtimeCommandEnv.js";

const PIXCODE_AGENT_WORKDIR_ENV = "PIXCODE_AGENT_WORKDIR";

/** Return the private configuration directory path of provider + workspace in the application */
export function resolveProviderConfigDir(
  _legacyProvider: string,
  _workspacePath: string,
  _workspaceIdentity?: string,
): string {
  return getProviderWorkspaceConfigDir();
}

/** Build a clean Node.js environment and remove Electron/GPU related variables */
export function buildCleanEnv(
  provider: string,
  _configDir: string,
  extra?: Record<string, string>,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!value) continue;
    // Filter out Electron-specific and GPU-related environment variables
    if (key.startsWith("ELECTRON_")) continue;
    if (key.startsWith("ORIGINAL_XDG_")) continue;
    if (key === "NODE_OPTIONS") continue;
    // Bugfix: git bash / WSL environment under Windows will inject SHELL=/usr/bin/bash into process.env.
    // The agent runtime uses SHELL on Windows to start the child process (stdio MCP server),
    // Passing in an invalid POSIX shell path will cause all stdio MCP startups to fail.
    // SHELL cannot be deleted directly, otherwise the agent cannot find the shell and the MCP connection will fail.
    // Here, invalid POSIX paths are replaced with the Windows native shell (ComSpec is preferred, cmd.exe is fallbacked).
    if (key === "SHELL" && process.platform === "win32") {
      const winShell = process.env.ComSpec || "cmd.exe";
      env.SHELL = winShell;
      continue;
    }
    if (key === "GOOGLE_API_KEY") continue;
    env[key] = value;
  }
  // Reason for repair:provider/agent runtime Child processes cannot inherit by default shell inside NODE_ENV, proxy or certificate variables.
  // These runtime inputs must come from PIXCODE_* explicit configuration or app settings pages to avoid user environments polluting model requests and tool subprocesses.
  sanitizePixCodeRuntimeEnvInPlace(env);
  // Bugfix: Windows environment variable names are not case-sensitive, but JS ordinary objects are case-sensitive.
  // When enumerating process.env, PATH usually appears as "Path" (title case),
  // After copying to a normal object, searching for downstream buildRuntimeProcessEnvPatch by "PATH" (all uppercase) will result in undefined.
  // causing it to create a PATH entry containing only tool paths, "PATH" overwrites "Path" when the child process is initialized,
  // Eventually, the agent and its sub-processes lose the entire system PATH and cannot find system commands such as git / node / cmd.
  // Here, Path → PATH is unified to ensure that subsequent codes use consistent uppercase keys.
  if (process.platform === "win32") {
    const nonCanonicalPathKey = Object.keys(env).find(
      (k) => k.toUpperCase() === "PATH" && k !== "PATH",
    );
    if (nonCanonicalPathKey && env[nonCanonicalPathKey]) {
      env.PATH = env[nonCanonicalPathKey]!;
      delete env[nonCanonicalPathKey];
    }
  }
  if (provider === "glm") {
    const glmHome = getDataBaseDir();
    // Bugfix: GLM agent will config/session product written to dataBaseDir down ~/.pixcode/cli.
    // Here, the sub-process HOME is switched to dataBaseDir to ensure that the "write directory" and "runtime read directory" are always consistent.
    env.HOME = glmHome;
    if (process.platform === "win32") {
      env.USERPROFILE = glmHome;
    }
  }
  Object.assign(env, buildRuntimeProcessEnvPatch(env));
  if (extra) Object.assign(env, extra);
  return env;
}

const packagedResourcesPath =
  typeof (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath === "string"
    ? (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath
    : null;

function resolveExistingPath(candidates: Array<string | null | undefined>): string | null {
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function resolvePlatformScopedBundledAgentRoots(moduleDir?: string): Array<string | null> {
  const platformKey = `${process.platform}-${process.arch}`;
  return [
    resolvePath(process.cwd(), "bundled-agents", platformKey),
    resolvePath(process.cwd(), "packages", "desktop", "bundled-agents", platformKey),
    // dev:web will be started with pnpm --filter @pixcode/server dev, and cwd will be in packages/server.
    // PixCode Agent resources may be located in bundled-agents/<platform> at the desktop package or repository root.
    // All platform directory candidates in the warehouse are unified here, and desktop/web/server share a set of parsing links.
    resolvePath(process.cwd(), "..", "desktop", "bundled-agents", platformKey),
    moduleDir ? resolvePath(moduleDir, "..", "..", "desktop", "bundled-agents", platformKey) : null,
    moduleDir ? resolvePath(moduleDir, "..", "..", "bundled-agents", platformKey) : null,
  ];
}

function resolveLegacyBundledResourceRoots(moduleDir?: string): Array<string | null> {
  return [
    resolvePath(process.cwd(), "bundled-resources"),
    resolvePath(process.cwd(), "packages", "desktop", "bundled-resources"),
    resolvePath(process.cwd(), "..", "desktop", "bundled-resources"),
    moduleDir ? resolvePath(moduleDir, "..", "..", "desktop", "bundled-resources") : null,
    moduleDir ? resolvePath(moduleDir, "..", "..", "bundled-resources") : null,
  ];
}

export function findPixCodeAgentRuntimeBinary(): string | null {
  const runtime = PIXCODE_AGENT_RUNTIME;
  const entrySegments = runtime.resolveEntrySegments(process.platform);
  const resourceSegments = [runtime.bundledResourceDir, ...entrySegments];
  const envPath = process.env[runtime.binaryEnvVar];
  if (envPath && existsSync(envPath)) {
    return envPath;
  }

  // import.meta.dirname is undefined in the packaged CJS bundle (pixcode-server.cjs),
  // Passing it directly to resolvePath will report "paths[0]" argument must be of type string.
  // Null value protection is implemented here, and the corresponding candidate path is constructed only when import.meta.dirname exists.
  const moduleDir: string | undefined = import.meta.dirname;
  const platformScopedRoots = resolvePlatformScopedBundledAgentRoots(moduleDir);
  const legacyRoots = resolveLegacyBundledResourceRoots(moduleDir);

  const candidates = [
    packagedResourcesPath ? resolvePath(packagedResourcesPath, ...resourceSegments) : null,
    resolvePath(homedir(), ".pixcode", "server", "agents", ...resourceSegments),
    ...platformScopedRoots.map((root) =>
      root ? resolvePath(root, runtime.bundledResourceDir, ...entrySegments) : null,
    ),
    ...legacyRoots.map((root) => (root ? resolvePath(root, ...resourceSegments) : null)),
  ];
  return resolveExistingPath(candidates);
}

/**
 * Find the agent's JS bundle (resources/glm/pixcode.cjs).
 * In the desktop packaging state, the built-in Electron Node runtime of the app is used to directly execute the bundle, and there is no independent Node binary built into the package.
 * The candidate directory is completely parallel to findPixCodeAgentRuntimeBinary, except that the entry is replaced by the platform-independent nodeBundleEntryFile.
 * Don't check GLM_BINARY_PATH - that env points to the native binary, and the semantics are different.
 */
export function findPixCodeAgentRuntimeNodeBundle(): string | null {
  const runtime = PIXCODE_AGENT_RUNTIME;
  const entrySegments = runtime.resolveNodeBundleSegments();
  const resourceSegments = [runtime.bundledResourceDir, ...entrySegments];

  // Consistent with findPixCodeAgentRuntimeBinary, import.meta.dirname in the packaged CJS bundle is undefined.
  // Here, after performing null value protection, candidate paths in the warehouse are constructed.
  const moduleDir: string | undefined = import.meta.dirname;
  const platformScopedRoots = resolvePlatformScopedBundledAgentRoots(moduleDir);
  const legacyRoots = resolveLegacyBundledResourceRoots(moduleDir);

  const candidates = [
    packagedResourcesPath ? resolvePath(packagedResourcesPath, ...resourceSegments) : null,
    resolvePath(homedir(), ".pixcode", "server", "agents", ...resourceSegments),
    ...platformScopedRoots.map((root) =>
      root ? resolvePath(root, runtime.bundledResourceDir, ...entrySegments) : null,
    ),
    ...legacyRoots.map((root) => (root ? resolvePath(root, ...resourceSegments) : null)),
  ];
  return resolveExistingPath(candidates);
}

/** Find the corresponding binary path according to the provider */
export function findBinary(provider: string): string | null {
  if (provider !== "glm") {
    return null;
  }
  // GLM development state: PIXCODE_AGENT_WORKDIR or adjacent directory discovery, return the source code entry path as "binary"
  const devEntry = findGlmDevEntry();
  if (devEntry) {
    return devEntry.agentPath;
  }
  return findPixCodeAgentRuntimeBinary();
}

/**
 * GLM development source code entrance discovery.
 * PIXCODE_AGENT_WORKDIR is read first.
 * When not set looks for pixcode-cli/glm in a directory adjacent to cwd.
 */
interface GlmDevEntry {
  workdir: string;
  entryArg: string;
  agentPath: string;
}

function resolveGlmDevEntry(workdir: string): GlmDevEntry | null {
  const candidates = [
    ["packages", "cli", "src", "main.ts"],
    ["src", "cli.ts"],
  ];
  for (const segments of candidates) {
    const agentPath = resolvePath(workdir, ...segments);
    if (existsSync(agentPath)) {
      return {
        workdir,
        entryArg: segments.join("/"),
        agentPath,
      };
    }
  }
  return null;
}

function findGlmDevEntry(): GlmDevEntry | null {
  const workdir = process.env[PIXCODE_AGENT_WORKDIR_ENV];
  if (workdir) {
    const entry = resolveGlmDevEntry(workdir);
    if (entry) {
      return entry;
    }
  }
  // Bugfix: The cwd of the desktop dev process is packages/desktop. The old logic only checks the parent of cwd.
  // It will mistakenly find packages/pixcode-cli instead of ../pixcode-cli next to the repository. Here we first locate the warehouse root upward,
  // Then click "Repository Adjacent Directory" to discover the local GLM source code, while retaining the cwd adjacent directory as a non-monorepo cover.
  const repoRoot = findWorkspaceRoot(process.cwd());
  const anchorDirs = [repoRoot, process.cwd()].filter((anchor): anchor is string =>
    Boolean(anchor),
  );
  // The historical R&D directory will unexpectedly seize the release entrance; the custom directory is explicitly specified by PIXCODE_AGENT_WORKDIR.
  const candidates = ["pixcode-cli", "glm"];
  const seen = new Set<string>();
  for (const anchorDir of anchorDirs) {
    for (const name of candidates) {
      const candidate = resolvePath(anchorDir, "..", name);
      if (seen.has(candidate)) {
        continue;
      }
      seen.add(candidate);
      const entry = resolveGlmDevEntry(candidate);
      if (entry) {
        return entry;
      }
    }
  }
  return null;
}

function findWorkspaceRoot(startDir: string): string | null {
  let current = resolvePath(startDir);
  while (true) {
    if (existsSync(resolvePath(current, "pnpm-workspace.yaml"))) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}
