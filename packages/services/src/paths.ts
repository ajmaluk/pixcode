/* Path rules are maintained centrally: old task snapshots and provider configuration paths are still closed here. */
import { lstatSync } from "node:fs";
import { cp } from "node:fs/promises";
import { createHash } from "node:crypto";
import { basename, join, win32 } from "node:path";
import { homedir } from "node:os";
import { readAssignedCredentialsFile } from "@pixcode/shared/credential-security";
import {
  DATA_BASE_DIR_FORBIDDEN_WINDOWS_INSTALL_DIR_ERROR_CODE,
  PIXCODE_AGENT_RUNTIME,
} from "@pixcode/shared";

let _dataBaseDir: string | null = null;
export const PIXCODE_WINDOWS_APP_INSTALL_DIR_ENV = "PIXCODE_WINDOWS_APP_INSTALL_DIR";
const envDataBaseDir = process.env.PIXCODE_DATA_BASE_DIR?.trim() || null;
const defaultDataBaseDir = process.env.HOME?.trim() || homedir();

export interface DataBaseDirTargetValidationOptions {
  platform?: NodeJS.Platform | string;
  env?: Record<string, string | undefined>;
  appInstallDir?: string | null;
}

export type DataBaseDirTargetValidationResult =
  | { ok: true }
  | {
      ok: false;
      code: typeof DATA_BASE_DIR_FORBIDDEN_WINDOWS_INSTALL_DIR_ERROR_CODE;
      forbiddenDir: string;
    };

/** Set the base directory for app data (replaces homedir() prefix). */
export function setDataBaseDir(dir: string | null): void {
  _dataBaseDir = dir?.trim() || null;
}

/** Get the current base directory. Priority: setDataBaseDir() > env PIXCODE_DATA_BASE_DIR > homedir(). */
export function getDataBaseDir(): string {
  if (_dataBaseDir) return _dataBaseDir;
  if (envDataBaseDir) return envDataBaseDir;
  // The service instance will start a background refresh task; if HOME is dynamically read every time it is called,
  // After testing or hosting environment variables are switched, the old instance may write data to the new instance directory.
  return defaultDataBaseDir;
}

/** {dataBaseDir}/.pixcode */
export function getPixCodeDataRootDir(): string {
  return join(getDataBaseDir(), ".pixcode");
}

/** Real working directory shared by non-project conversations; default ~/.pixcode/workspace/default. */
export function getConversationWorkspaceDir(): string {
  return join(getPixCodeDataRootDir(), "workspace", "default");
}

/** {dataBaseDir}/.pixcode/v2 */
export function getAppConfigDir(): string {
  return join(getPixCodeDataRootDir(), "v2");
}

/**
 * The credential file read and written by this process is the only parsing entry for all credential readers and writers.
 * PIXCODE_CREDENTIALS_FILE for process assembly takes precedence (only Source Server Core setting using its own credential store,
 * whose Agent inherits); otherwise {appConfigDir}/credentials.json. Read when called and not cached when the module is loaded.
 */
export function getCredentialsFilePath(): string {
  return readAssignedCredentialsFile(process.env) ?? join(getAppConfigDir(), "credentials.json");
}

/**
 * Home parsing of Agent-side user-level default directives (personalization) files.
 * Must be used with the CLI adapter (apps/pixcode-cli/packages/adapters/src/context/index.ts
 * resolveUserHomeDir) remains completely consistent: only HOME/USERPROFILE is recognized. Cannot be used instead
 * PIXCODE_DATA_BASE_DIR (the CLI ignores it when reading this file) or PIXCODE_DESKTOP_HOME_DIR
 * (The agent sub-process does not recognize it), otherwise the files written by the App and the files read by the Agent will fork.
 */
export function resolveAgentUserInstructionsHomeDir(env: NodeJS.ProcessEnv = process.env): string {
  const envHome = env.HOME?.trim() || env.USERPROFILE?.trim();
  return envHome && envHome.length > 0 ? envHome : homedir();
}

/** `{home}/.pixcode/AGENTS.md`: The only source of truth file for user-defined instructions (personalization). */
export function getAgentUserInstructionsFilePath(env: NodeJS.ProcessEnv = process.env): string {
  return join(resolveAgentUserInstructionsHomeDir(env), ".pixcode", "AGENTS.md");
}

function readEnvValue(env: Record<string, string | undefined>, key: string): string | undefined {
  const direct = env[key]?.trim();
  if (direct) {
    return direct;
  }

  const lowerKey = key.toLowerCase();
  for (const [candidateKey, value] of Object.entries(env)) {
    if (candidateKey.toLowerCase() !== lowerKey) {
      continue;
    }
    const trimmed = value?.trim();
    if (trimmed) {
      return trimmed;
    }
  }

  return undefined;
}

function normalizeWindowsComparablePath(pathValue: string): string | null {
  const trimmed = pathValue.trim();
  if (!trimmed) {
    return null;
  }

  const normalized = win32.normalize(trimmed).replace(/[\\/]+$/, "");
  if (!normalized) {
    return null;
  }

  return win32
    .resolve(normalized)
    .replace(/[\\/]+$/, "")
    .toLowerCase();
}

function isWindowsPathEqualOrInside(pathValue: string, rootValue: string): boolean {
  const normalizedPath = normalizeWindowsComparablePath(pathValue);
  const normalizedRoot = normalizeWindowsComparablePath(rootValue);
  if (!normalizedPath || !normalizedRoot) {
    return false;
  }

  return normalizedPath === normalizedRoot || normalizedPath.startsWith(`${normalizedRoot}\\`);
}

function collectWindowsForbiddenAppInstallDirs(
  options: Required<Pick<DataBaseDirTargetValidationOptions, "env">> &
    Pick<DataBaseDirTargetValidationOptions, "appInstallDir">,
): string[] {
  const env = options.env;
  const programFiles = readEnvValue(env, "ProgramFiles");
  const programFilesX86 = readEnvValue(env, "ProgramFiles(x86)");
  const programW6432 = readEnvValue(env, "ProgramW6432");
  const localAppData = readEnvValue(env, "LOCALAPPDATA");
  const candidates = [
    options.appInstallDir,
    readEnvValue(env, PIXCODE_WINDOWS_APP_INSTALL_DIR_ENV),
    programFiles ? win32.join(programFiles, "PixCode") : null,
    programFilesX86 ? win32.join(programFilesX86, "PixCode") : null,
    programW6432 ? win32.join(programW6432, "PixCode") : null,
    localAppData ? win32.join(localAppData, "Programs", "PixCode") : null,
  ];
  const seen = new Set<string>();
  const result: string[] = [];

  for (const candidate of candidates) {
    const normalized =
      typeof candidate === "string" ? normalizeWindowsComparablePath(candidate) : null;
    if (!candidate || !normalized || seen.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    result.push(candidate);
  }

  return result;
}

export function validateDataBaseDirTarget(
  targetBaseDir: string,
  options: DataBaseDirTargetValidationOptions = {},
): DataBaseDirTargetValidationResult {
  if ((options.platform ?? process.platform) !== "win32") {
    return { ok: true };
  }

  for (const forbiddenDir of collectWindowsForbiddenAppInstallDirs({
    env: options.env ?? process.env,
    appInstallDir: options.appInstallDir ?? null,
  })) {
    if (isWindowsPathEqualOrInside(targetBaseDir, forbiddenDir)) {
      return {
        ok: false,
        code: DATA_BASE_DIR_FORBIDDEN_WINDOWS_INSTALL_DIR_ERROR_CODE,
        forbiddenDir,
      };
    }
  }

  return { ok: true };
}

export function getExportLogStageDir(): string {
  return join(getPixCodeDataRootDir(), "export-log-stage");
}

export function getExportLogDir(): string {
  return join(getPixCodeDataRootDir(), "export-log");
}

export function getFeedbackRootDir(): string {
  return join(getPixCodeDataRootDir(), "feedback");
}

export function getFeedbackAttachmentDir(): string {
  return join(getFeedbackRootDir(), "attachments");
}

export function getFeedbackLogArchiveDir(): string {
  return join(getFeedbackRootDir(), "logs");
}

export function getGitCheckpointIndexRootDir(): string {
  return join(getPixCodeDataRootDir(), "git-checkpoint-index");
}

/** ~/.pixcode/v2/tasks-index.sqlite */
export function getTasksIndexDatabasePath(): string {
  return join(getAppConfigDir(), "tasks-index.sqlite");
}

/** Workspace-level identity key: Remotely use workspaceIdentity first, local fallback to workspacePath. */
function getWorkspaceKey(workspacePath: string, workspaceIdentity?: string): string {
  return workspaceIdentity?.trim() || workspacePath;
}

/** Consistent with PixCode session persistence: use the first 12 bits of SHA-256 of workspaceKey */
export function getWorkspaceHash(workspacePath: string, workspaceIdentity?: string): string {
  return createHash("sha256")
    .update(getWorkspaceKey(workspacePath, workspaceIdentity))
    .digest("hex")
    .slice(0, 12);
}

/** ~/.pixcode/v2/sessions/{workspaceHash} */
function getTaskSessionDir(workspacePath: string, workspaceIdentity?: string): string {
  return join(getAppConfigDir(), "sessions", getWorkspaceHash(workspacePath, workspaceIdentity));
}

/** ~/.pixcode/v2/sessions/{workspaceHash}/{taskId}.json */
export function getLegacyTaskSessionSnapshotPath(
  workspacePath: string,
  taskId: string,
  workspaceIdentity?: string,
): string {
  return join(getTaskSessionDir(workspacePath, workspaceIdentity), `${taskId}.json`);
}

/** ~/.pixcode/v2/sessions/{workspaceHash}/{taskId}.deleted.json */
export function getLegacyDeletedTaskSessionSnapshotPath(
  workspacePath: string,
  taskId: string,
  workspaceIdentity?: string,
): string {
  return join(getTaskSessionDir(workspacePath, workspaceIdentity), `${taskId}.deleted.json`);
}

/**
 * GLM(only agent provider) configuration directory:~/.pixcode/cli.
 * Bugfix: GLM configuration is changed to directly read and write the global configuration directory of the new version of pixcode-cli, without workspace isolation.
 * Avoid configuration drift in different workspaces on the same machine.
 */
export function getProviderWorkspaceConfigDir(): string {
  return PIXCODE_AGENT_RUNTIME.nativeConfigDir
    ? join(getDataBaseDir(), PIXCODE_AGENT_RUNTIME.nativeConfigDir)
    : join(getDataBaseDir(), ".pixcode", "cli");
}

/**
 * Copy the .pixcode/v2 data directory from one base dir to another.
 * Excludes setting.json and its transient atomic-write siblings — bootstrap
 * state must only live at the default homedir location.
 */
export async function copyDataDirectory(oldBaseDir: string, newBaseDir: string): Promise<void> {
  const oldDir = join(oldBaseDir, ".pixcode", "v2");
  const newDir = join(newBaseDir, ".pixcode", "v2");
  await cp(oldDir, newDir, {
    recursive: true,
    force: false,
    filter: (source) => {
      const sourceName = basename(source);
      if (sourceName === "setting.json" || sourceName.startsWith("setting.json.")) {
        // setting.json.lock and setting.json.*.tmp are transiently created/deleted by atomic writes,
        // Scanning for a lost lock during the replication process will trigger ENOENT and cause the data directory migration to fail.
        // These files are in the intermediate state of bootstrap writing and cannot be migrated to the new data root.
        return false;
      }
      // fs.cp cannot copy symbolic links (EPERM) in a non-elevated Windows environment.
      // Skipping symbolic links can prevent fs.cp from reporting EPERM in non-privilege-elevated environments in Windows.
      try {
        if (lstatSync(source).isSymbolicLink()) return false;
      } catch {
        // Let cp handle it when lstat fails.
      }
      return true;
    },
  });
}
