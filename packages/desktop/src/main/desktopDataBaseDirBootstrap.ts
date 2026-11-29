import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { setDataBaseDir } from "@pixcode/services/node";
import { PIXCODE_CREDENTIALS_FILE_ENV } from "@pixcode/shared/credential-security";

export function resolveBootstrapSettingsFile(homePath: string = homedir()): string {
  return join(homePath, ".pixcode", "v2", "setting.json");
}

export function extractBootstrapDataBaseDir(rawValue: unknown): string | null {
  if (!rawValue || typeof rawValue !== "object") {
    return null;
  }

  const dataBaseDir = (rawValue as { dataBaseDir?: unknown }).dataBaseDir;
  if (typeof dataBaseDir !== "string") {
    return null;
  }

  const trimmed = dataBaseDir.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readBootstrapDataBaseDirFromDisk(
  settingsFile: string = resolveBootstrapSettingsFile(),
): string | null {
  if (!existsSync(settingsFile)) {
    return null;
  }

  try {
    const raw = readFileSync(settingsFile, "utf-8");
    return extractBootstrapDataBaseDir(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function applyEarlyDataBaseDirBootstrap(): string | null {
  // Bug reason (review CR-01): PIXCODE_CREDENTIALS_FILE is the process assembly of Source Server Core, credential path resolution
  // It will be used first. Main cipher, Host credential service when Desktop is launched from a shell / launchctl environment with this variable set
  // The Agent will instead use an externally specified credential database (such as the Server's own database). Desktop is not a legal source for this variable,
  // Delete once before any credential readers are created and Host fork. Main, Host and Agent all use only the Desktop data root.
  delete process.env[PIXCODE_CREDENTIALS_FILE_ENV];
  const dataBaseDir = readBootstrapDataBaseDirFromDisk();
  if (dataBaseDir) {
    // Inject dataBaseDir early in the startup process to prevent logger/crashReporter from creating a directory based on the default HOME first.
    // As a result, when switching to a custom directory later, logs and crash dumps fall into two sets of paths.
    setDataBaseDir(dataBaseDir);
  }
  return dataBaseDir;
}
