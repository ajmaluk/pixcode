import { createHash, randomUUID } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type {
  PreinstalledToolEntry,
  PreinstalledToolInstallation,
} from "@pixcode/shared/preinstalled-tools";

const shellQuote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
const isWindows = process.platform === "win32";
/** A shim copy that has been removed but is still running and cannot be deleted temporarily; see docs/preinstalled-tools/windows-entry-shim.md for specifications. */
const RETIRED_DIR = ".retired";

/** Run inspection and public entry share placeholder parsing, and no separate set of tool startup parameters is maintained. */
export function expandPreinstalledValue(
  value: string,
  installationDir: string,
  checkTempDir?: string,
): string {
  const values: Record<string, string | undefined> = {
    INSTALL_DIR: installationDir,
    INSTALL_DIR_URL: pathToFileURL(installationDir).href,
    CHECK_TEMP_DIR: checkTempDir,
    CHECK_TEMP_URL: checkTempDir ? pathToFileURL(checkTempDir).href : undefined,
  };
  return value.replace(
    /\$\{(INSTALL_DIR|INSTALL_DIR_URL|CHECK_TEMP_DIR|CHECK_TEMP_URL)\}/g,
    (_match, name: string) => {
      const replacement = values[name];
      if (replacement === undefined)
        throw new Error(`Entry is missing placeholder context: ${name}`);
      return replacement;
    },
  );
}

/** The executable file name of the entry in the bin directory: Windows is a shim copy, other platforms are sh scripts. */
export function preinstalledEntryExecutable(name: string): string {
  return isWindows ? `${name}.exe` : name;
}

/** All file names occupied by an entry in the bin directory. */
export function preinstalledEntryFiles(name: string): string[] {
  return isWindows ? [`${name}.exe`, `${name}.shim`] : [name];
}

async function writeAtomically(directory: string, name: string, content: string | Buffer) {
  const temporary = join(directory, `.${name}-${randomUUID()}`);
  try {
    await writeFile(temporary, content, { mode: 0o755 });
    await rename(temporary, join(directory, name));
  } finally {
    await rm(temporary, { force: true });
  }
}

/** Try our best to delete the removed shim copies; those that are still running are left for the next portal maintenance. Failure will not affect the portal status. */
async function cleanRetiredEntries(binDir: string): Promise<void> {
  let names: string[];
  try {
    names = await readdir(join(binDir, RETIRED_DIR));
  } catch {
    return;
  }
  await Promise.all(
    names.map((name) => rm(join(binDir, RETIRED_DIR, name), { force: true }).catch(() => {})),
  );
}

/**
 * A running .exe on Windows cannot be deleted, nor can it be overwritten by rename, but it can be renamed and removed (actual test on Ticket No. 13).
 * After the name is changed, the new call cannot find the entry immediately; the running call completes as usual and returns the target's exit code.
 */
async function retireExecutable(binDir: string, name: string): Promise<void> {
  const retired = join(binDir, RETIRED_DIR, `${name.replace(/\.exe$/i, "")}-${randomUUID()}.exe`);
  await mkdir(join(binDir, RETIRED_DIR), { recursive: true });
  try {
    await rename(join(binDir, name), retired);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  await rm(retired, { force: true }).catch(() => {});
}

/** Remove a bin file; rename the .exe on Windows and remove it first, and delete other files directly. */
export async function removePreinstalledEntryFile(binDir: string, name: string): Promise<void> {
  if (isWindows && name === RETIRED_DIR) return cleanRetiredEntries(binDir);
  if (isWindows && /\.exe$/i.test(name)) return retireExecutable(binDir, name);
  await rm(join(binDir, name), { recursive: true, force: true });
}

const sha256 = async (path: string) =>
  createHash("sha256")
    .update(await readFile(path))
    .digest("hex");

async function writeWindowsEntries(
  binDir: string,
  record: PreinstalledToolInstallation,
  checkTempDir: string | undefined,
  windowsEntryShim: string | undefined,
): Promise<void> {
  if (!windowsEntryShim)
    throw new Error("Missing Windows entry shim; cannot write the preinstalled tools entry");
  const shimHash = await sha256(windowsEntryShim);
  const expand = (value: string) =>
    expandPreinstalledValue(value, record.installationDir, checkTempDir);
  for (const entry of record.entries) {
    const config = {
      schemaVersion: 1,
      target: join(record.installationDir, entry.target),
      args: entry.args.map(expand),
      env: entry.env.map((variable) =>
        variable.action === "unset"
          ? { name: variable.name, action: variable.action }
          : { name: variable.name, action: variable.action, value: expand(variable.value) },
      ),
    };
    // Write the configuration first and then put it in the .exe: the entrance is only visible when the .exe appears, and the configuration must be ready when it is visible.
    await writeAtomically(binDir, `${entry.name}.shim`, JSON.stringify(config));
    const executable = `${entry.name}.exe`;
    const current = await sha256(join(binDir, executable)).catch(() => undefined);
    if (current === shimHash) continue;
    if (current !== undefined) await retireExecutable(binDir, executable);
    const temporary = join(binDir, `.${executable}-${randomUUID()}`);
    try {
      await copyFile(windowsEntryShim, temporary);
      await rename(temporary, join(binDir, executable));
    } finally {
      await rm(temporary, { force: true });
    }
  }
  await cleanRetiredEntries(binDir);
}

/** The entry is just a derivative file of the installation record; the record has been released before writing, and the initialization is restored according to the record. */
export async function writePreinstalledEntries(
  binDir: string,
  record: PreinstalledToolInstallation,
  options: { checkTempDir?: string; windowsEntryShim?: string } = {},
): Promise<void> {
  await mkdir(binDir, { recursive: true });
  if (isWindows)
    return writeWindowsEntries(binDir, record, options.checkTempDir, options.windowsEntryShim);
  for (const entry of record.entries) {
    const expand = (value: string) =>
      expandPreinstalledValue(value, record.installationDir, options.checkTempDir);
    const arguments_ = [join(record.installationDir, entry.target), ...entry.args.map(expand)];
    const shellEnvironment = entry.env.map((variable) => {
      if (variable.action === "unset") return `unset ${variable.name}`;
      const assign = `export ${variable.name}=${shellQuote(expand(variable.value))}`;
      return variable.action === "set"
        ? assign
        : `if [ "\${${variable.name}+x}" != x ]; then ${assign}; fi`;
    });
    await writeAtomically(
      binDir,
      entry.name,
      `#!/bin/sh\n${shellEnvironment.join("\n")}\nexec ${arguments_.map(shellQuote).join(" ")} "$@"\n`,
    );
  }
}

/** Only the entrance to this tool will be removed; other tools will continue to be available. On Windows, first remove the .exe and then delete the configuration. */
export async function removePreinstalledEntries(
  binDir: string,
  entries: readonly PreinstalledToolEntry[],
): Promise<void> {
  for (const entry of entries)
    for (const name of preinstalledEntryFiles(entry.name))
      await removePreinstalledEntryFile(binDir, name);
  if (isWindows) await cleanRetiredEntries(binDir);
}
