import { existsSync } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import type {
  Hook,
  HookEvent,
  SettingsDirectoryLocation,
  SettingsDirectorySource,
} from "@pixcode/shared";
import {
  resolveWorkspaceHookTrustIdentity,
  type WorkspaceHookTrustIdentityFs,
} from "@pixcode/shared/managed-worktree";
import {
  buildWorkspaceHookBundleSnapshot,
  createWorkspaceHookSourceInput,
  readWorkspaceHookProjectSources,
  readWorkspaceHookScriptStates,
  resolveWorkspaceHookRuntimeRoot,
  workspaceHooksConfigSchema,
  type WorkspaceHookBundleSnapshotData,
  type WorkspaceHookSourceInput,
  type WorkspaceHooksConfig,
} from "@pixcode/shared/workspace-hook-discovery";
import { parseWorkspaceHookTrustStoreContent } from "@pixcode/shared/workspace-hook-trust-store-file";
import { createServiceLogger, type ServiceLogger } from "#src/logger/serviceLogger.js";
import { getDataBaseDir } from "#src/paths.js";
import type { IHooksService } from "./hooks.js";
import { updateJsonObjectFile } from "#src/fs/atomicFileUtils.js";
import {
  fromLegacyHooksConfig,
  fromProjectSnapshot,
  fromUserPixCodeSource,
  resolveNextRootEnabled,
  toPixCodeHooksEvents,
  type LegacyHooksConfig,
} from "./workspaceHookSettingsModel.js";

/** Read-only file port for Trust identity resolver (Host side node:fs/promises adaptation). */
const trustIdentityFs: WorkspaceHookTrustIdentityFs = {
  readFile: (path) => readFile(path, "utf8"),
  realpath: (path) => realpath(path),
  stat: async (path) => {
    const info = await stat(path).catch(() => null);
    return info ? { isFile: info.isFile(), isDirectory: info.isDirectory() } : null;
  },
};

const SETTINGS_FILE = "settings.json";
const PIXCODE_CONFIG_FILE = "config.json";
const HOOK_EVENTS: readonly HookEvent[] = [
  "SessionStart",
  "UserPromptSubmit",
  "PreToolUse",
  "PermissionRequest",
  "PostToolUse",
  "PostToolUseFailure",
  "Stop",
];

interface PixCodeConfigFile {
  hooks?: WorkspaceHooksConfig;
  [key: string]: unknown;
}

function resolveUserHomeDir(): string {
  const envHome = process.env.HOME?.trim() || process.env.USERPROFILE?.trim();
  return envHome && envHome.length > 0 ? envHome : homedir();
}

function getRootDir(source: SettingsDirectorySource, workspacePath?: string): string {
  const baseDir = workspacePath ?? resolveUserHomeDir();
  if (source === "pixcode") {
    return workspacePath ? join(baseDir, ".pixcode") : join(baseDir, ".pixcode", "cli");
  }
  return join(baseDir, source === "agents" ? ".agents" : ".claude");
}

function getConfigPath(source: SettingsDirectorySource, workspacePath?: string): string {
  return join(
    getRootDir(source, workspacePath),
    source === "pixcode" ? PIXCODE_CONFIG_FILE : SETTINGS_FILE,
  );
}

function buildLocation(
  source: SettingsDirectorySource,
  workspacePath?: string,
): SettingsDirectoryLocation {
  return {
    source,
    scope: workspacePath ? "project" : "user",
    directoryPath: getRootDir(source, workspacePath),
    ...(workspacePath ? { projectPath: workspacePath } : {}),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isHookEvent(value: string): value is HookEvent {
  return (HOOK_EVENTS as readonly string[]).includes(value);
}

function isNodeError(error: unknown, code: string): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === code;
}

async function readJsonFile<T>(filePath: string): Promise<T | null> {
  try {
    if (!existsSync(filePath)) return null;
    const parsed = JSON.parse(await readFile(filePath, "utf8")) as unknown;
    return isRecord(parsed) ? (parsed as T) : null;
  } catch {
    return null;
  }
}

async function readUserPixCodeSource(): Promise<WorkspaceHookSourceInput | undefined> {
  const path = getConfigPath("pixcode");
  const config = await readJsonFile<Record<string, unknown>>(path);
  const parsed = workspaceHooksConfigSchema.safeParse(config?.hooks);
  if (!parsed.success) return undefined;
  return {
    ...createWorkspaceHookSourceInput({
      path,
      workingDirectory: resolveUserHomeDir(),
      hooks: parsed.data,
      discoveryOrder: 0,
      explicitProjectConfig: true,
    }),
    editable: true,
  };
}

async function loadLegacyHooksFromLocation(
  source: "agents" | "claude",
  workspacePath?: string,
): Promise<Hook[]> {
  return fromLegacyHooksConfig({
    legacyConfig: await readJsonFile<LegacyHooksConfig>(getConfigPath(source, workspacePath)),
    location: buildLocation(source, workspacePath),
    isHookEvent,
  });
}

/**
 * Read the persistent workspace hook trust digest collection.
 *
 * The entire function cannot be wrapped in `try { ... } catch { return new Set(); }`:
 * Corrupted/unreadable files are indistinguishable from "no trust records" and have zero diagnostics. Root cause: Trust store read failed and was
 * After swallowing, the caller can only mark all hooks as `pending_trust` ("requires review"), and the Runtime side
 * Explicit detection of trust store corruption and hard blocking with `blocked_untrusted` - user sees an audit entry
 * But no matter how it is approved, Runtime will not release it. This is a presentation/runtime divergence (both sides are fail-closed).
 *
 * Handwritten local field verification (isRecord + digest regular) and runtime/adapters
 * The complete strict schema used leads to inconsistent conclusions - "JSON is legal but the structure is illegal" (missing schemaVersion,
 * Files with illegal decisions, illegal timestamps, unknown fields, etc.) will be regarded as partially credible by this layer, but the runtime will determine
 * Corrupt blocks everything, the UI displays "Trusted" and the Hook never executes. The trust store is the permission boundary, and all consumers
 * readers must come to the same conclusion about the same file: use shared instead
 * parseWorkspaceHookTrustStoreContent (single authoritative sinking implementation of contracts schema),
 * Any parse failure will be corrupt + fail-closed and no partial digest will be returned.
 *
 * Note: Storage directory resolution (storage.dir of ~/, relative path processing) and Runtime side
 * resolveWorkspaceHookTrustStorePath (adapters) are logically equivalent but are inline - architectural services
 * There should be no reverse dependence on adapters. Unification needs to sink to the shared layer. Only the duplication is recorded here.
 */
async function readPersistentWorkspaceHookTrustDigests(
  workspaceIdentity: string,
  logger: ServiceLogger,
): Promise<{ digests: Set<string>; corrupt: boolean }> {
  const userConfig = (await readJsonFile<Record<string, unknown>>(getConfigPath("pixcode"))) ?? {};
  const storage = isRecord(userConfig.storage) ? userConfig.storage : {};
  const configured = typeof storage.dir === "string" ? storage.dir.trim() : "";
  const home = resolveUserHomeDir();
  const storageRoot = configured
    ? configured.startsWith("~/")
      ? join(home, configured.slice(2))
      : isAbsolute(configured)
        ? resolve(configured)
        : resolve(home, configured)
    : join(home, ".pixcode");
  const trustFilePath = join(storageRoot, "security", "workspace-hook-trust-v1.json");

  // Asynchronous reading + ENOENT distinction: no existsSync preflight required - synchronous calls will block the service
  // thread, and there is a TOCTOU window between "Check→Read"; the ENOENT of readFile itself is
  // The authoritative "file does not exist" signal.
  let content: string;
  try {
    content = await readFile(trustFilePath, "utf8");
  } catch (error) {
    if (isNodeError(error, "ENOENT")) {
      // File does not exist ⇒ Reasonable no record, returns empty set and does not mark corrupt.
      return { digests: new Set<string>(), corrupt: false };
    }
    // The services layer directly console.warn and cannot enter the unified service log file, nor can it
    // Inject sink in test. Use an injectable ServiceLogger instead; this is a low-frequency reversible downgrade, use warn.
    logger.warn(
      undefined,
      "Workspace Hook Trust store is unreadable and fail-closed. All persistent trust records are ignored.",
      {
        path: trustFilePath,
        error: error instanceof Error ? error.message : String(error),
      },
    );
    return { digests: new Set<string>(), corrupt: true };
  }

  // JSON syntax errors and schema verification failures are collectively judged as corrupt (the same as runtime/adapters).
  const parsedStore = parseWorkspaceHookTrustStoreContent(content);
  if (parsedStore.status === "invalid") {
    logger.warn(
      undefined,
      "The Workspace Hook Trust store structure does not conform to the schema and has been fail-closed. All persistent trust records are ignored.",
      { path: trustFilePath },
    );
    return { digests: new Set<string>(), corrupt: true };
  }

  const digests = new Set<string>(
    parsedStore.file.records
      .filter((record) => record.workspaceIdentity === workspaceIdentity)
      .map((record) => record.hookDeclarationDigest),
  );
  return { digests, corrupt: false };
}

async function loadHooksImpl(
  params: {
    workspaceIdentity?: string;
    workspacePath: string;
    scope?: "all" | "user";
  },
  logger: ServiceLogger,
): Promise<{
  hooks: Hook[];
  hooksEnabled: boolean;
  workspaceHookSnapshot?: WorkspaceHookBundleSnapshotData;
}> {
  const workspacePath = resolve(params.workspacePath);
  if (params.scope === "user") {
    const userSource = await readUserPixCodeSource();
    const runtimeRoot = resolveWorkspaceHookRuntimeRoot([userSource?.hooks]);
    const hooks = [
      ...fromUserPixCodeSource({
        source: userSource,
        runtimeRoot,
        workspacePath,
        location: buildLocation("pixcode"),
      }),
      ...(await loadLegacyHooksFromLocation("agents")),
      ...(await loadLegacyHooksFromLocation("claude")),
    ];
    return { hooks, hooksEnabled: hooks.some((hook) => hook.enabled) };
  }
  // External fields (snapshot, Settings rows) maintain workspaceKey: review binding and routing match it (D23).
  const workspaceIdentity = params.workspaceIdentity?.trim() || workspacePath;
  // Trust identity is only used to read persistent Trust records and must be calculated by the same resolver as the CLI side:
  // The managed worktree is normalized to the source repository, and the remaining workspaces are equal to workspaceKey.
  const trustIdentity = await resolveWorkspaceHookTrustIdentity(
    { workspacePath, workspaceIdentity: params.workspaceIdentity, dataBaseDir: getDataBaseDir() },
    trustIdentityFs,
  );
  const [{ sources: projectSources }, userSource] = await Promise.all([
    readWorkspaceHookProjectSources({ workingDirectory: workspacePath }),
    readUserPixCodeSource(),
  ]);
  const runtimeRoot = resolveWorkspaceHookRuntimeRoot([
    userSource?.hooks,
    ...projectSources.map((source) => source.hooks),
  ]);
  const workspaceHookSnapshot = buildWorkspaceHookBundleSnapshot({
    workspaceIdentity,
    workspacePath,
    sources: projectSources,
    runtimeRoot,
    // Bind with the same entry script of Runtime (D24), so that the digest displayed in Settings can be consistent with the Agent's Trust determination.
    scriptStates: await readWorkspaceHookScriptStates({ workspacePath, sources: projectSources }),
  });
  const persistentTrust = await readPersistentWorkspaceHookTrustDigests(trustIdentity, logger);
  const persistentTrustedDigests = persistentTrust.digests;
  const hooks = [
    ...fromProjectSnapshot({
      sources: projectSources,
      snapshot: workspaceHookSnapshot,
      workspaceIdentity,
      workspacePath,
      persistentTrustedDigests,
    }),
    ...(await loadLegacyHooksFromLocation("agents", workspacePath)),
    ...(await loadLegacyHooksFromLocation("claude", workspacePath)),
    ...fromUserPixCodeSource({
      source: userSource,
      runtimeRoot,
      workspacePath,
      location: buildLocation("pixcode"),
    }),
    ...(await loadLegacyHooksFromLocation("agents")),
    ...(await loadLegacyHooksFromLocation("claude")),
  ];
  return {
    hooks,
    hooksEnabled: hooks.some((hook) => hook.enabled),
    ...(workspaceHookSnapshot ? { workspaceHookSnapshot } : {}),
    ...(persistentTrust.corrupt ? { trustStoreCorrupt: true } : {}),
  };
}

/**
 * Root cause: The old implementation uses readJsonFile to read before writing. When the read fails or the JSON is damaged, null is returned and written back as an empty object.
 * Other configurations such as MCP and plug-ins in config.json will be flushed.
 * Fix: Use updateJsonObjectFile instead - no error occurs when the file is damaged, reread before writing, only change the hooks field, atomic replacement.
 */
async function writePixCodeHooksConfig(
  workspacePath: string | undefined,
  hooks: Hook[],
): Promise<void> {
  await updateJsonObjectFile(getConfigPath("pixcode", workspacePath), (current) => {
    const existingConfig = current as PixCodeConfigFile;
    const enabled = resolveNextRootEnabled(existingConfig.hooks?.enabled, hooks);
    return {
      ...existingConfig,
      hooks: {
        ...existingConfig.hooks,
        ...(enabled !== undefined ? { enabled } : {}),
        events: toPixCodeHooksEvents(hooks),
      },
    };
  });
}

async function saveHooksImpl(params: {
  workspaceIdentity?: string;
  workspacePath: string;
  scope?: "all" | "user";
  hooks: Hook[];
}): Promise<void> {
  const currentProjectConfigPath = resolve(params.workspacePath, ".pixcode", "config.json");
  const userHooks = params.hooks.filter(
    (hook) =>
      hook.editable !== false &&
      (!hook.location || (hook.location.source === "pixcode" && hook.location.scope === "user")),
  );
  const projectHooks = params.hooks.filter(
    (hook) =>
      hook.editable !== false &&
      hook.location?.source === "pixcode" &&
      hook.location.scope === "project" &&
      (!hook.configuredState ||
        resolve(hook.configuredState.sourcePath) === currentProjectConfigPath),
  );
  await writePixCodeHooksConfig(undefined, userHooks);
  if (params.scope !== "user") {
    await writePixCodeHooksConfig(params.workspacePath, projectHooks);
  }
}

export function createHooksService(
  options: {
    logger?: ServiceLogger;
    grantWorkspaceHookTrust?: NonNullable<IHooksService["grantWorkspaceHookTrust"]>;
  } = {},
): IHooksService {
  const logger = options.logger ?? createServiceLogger("hooks-service");
  return {
    loadHooks: (params) => loadHooksImpl(params, logger),
    saveHooks: saveHooksImpl,
    ...(options.grantWorkspaceHookTrust
      ? { grantWorkspaceHookTrust: options.grantWorkspaceHookTrust }
      : {}),
  };
}
