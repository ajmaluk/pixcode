import { execFile } from "node:child_process";
import { lstat, readFile, readdir, readlink, realpath, rm } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
// External probes have an execution budget; a timeout only indicates that a decision cannot be made and should never be used to allow deletion.
const PROCESS_PROBE_TIMEOUT_MS = 10_000;

export class PreinstalledToolsInUse extends Error {
  constructor(
    message = "The managed resource is still in use or cannot be confirmed to be free.",
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

interface WindowsProcesses {
  paths: string[];
  /** The process name of the path that cannot be read has been converted to lowercase. */
  pathlessNames: string[];
}

function isWithin(root: string, target: string): boolean {
  const normalized = process.platform === "win32" ? target.toLowerCase() : target;
  const base = process.platform === "win32" ? root.toLowerCase() : root;
  const rest = relative(base, normalized);
  return !isAbsolute(rest) && rest !== ".." && !rest.startsWith(`..${sep}`);
}

/**
 * Root cause: The old probe judged all user processes that could not read the path as "unconfirmable". When processes such as ctfmon are resident and privileges are not elevated, the path cannot be read.
 * Tools can never be deleted on Windows; checking the owners one by one takes about 16 seconds, which exceeds the probe budget. No more checking the owner here,
 * Processes that cannot read the path are compared against the process name instead (see assertDirectoriesIdle).
 */
async function windowsProcesses(): Promise<WindowsProcesses> {
  const script = `[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); $rows=@(Get-CimInstance Win32_Process -ErrorAction Stop | ForEach-Object { [pscustomobject]@{ pid=[int]$_.ProcessId; path=$_.ExecutablePath; name=$_.Name } }); ConvertTo-Json -InputObject $rows -Compress`;
  const { stdout } = await exec(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    { windowsHide: true, timeout: PROCESS_PROBE_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 },
  );
  const value: unknown = JSON.parse(stdout.trim());
  if (!Array.isArray(value) || value.length === 0)
    throw new Error("Unable to read Windows process table");
  const pids = new Set<number>();
  const paths: string[] = [];
  const pathlessNames: string[] = [];
  for (const item of value) {
    if (
      !item ||
      typeof item !== "object" ||
      !("pid" in item) ||
      typeof item.pid !== "number" ||
      !("name" in item) ||
      typeof item.name !== "string"
    )
      throw new Error("Windows process record is invalid");
    pids.add(item.pid);
    if ("path" in item && typeof item.path === "string" && item.path) paths.push(item.path);
    else pathlessNames.push(item.name.toLowerCase());
  }
  if (!pids.has(process.pid))
    throw new Error("The process table is missing the current preinstalled process");
  return { paths, pathlessNames };
}

/** When the path cannot be read, only the process name is available: if it has the same name as a file in the directory, it cannot be excluded from being occupied, and it would rather refuse to be deleted. */
async function assertNoPathlessProcessNamedLike(root: string, names: string[]): Promise<void> {
  const running = new Set(names);
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true }))
    if (!entry.isDirectory() && running.has(entry.name.toLowerCase()))
      throw new PreinstalledToolsInUse();
}

async function assertMacDirectoryIdle(directory: string): Promise<void> {
  // The comm of ps may only have basename; lsof matches the real program/library mapping, and txt filtering avoids ordinary reading blocking deletion.
  // When lsof has no match, exit=1; the p field means it is occupied, and the program in use cannot be mistaken for idle because of exit=1.
  let stdout = "";
  let stderr = "";
  try {
    ({ stdout, stderr } = await exec(
      "/usr/sbin/lsof",
      ["-n", "-P", "-a", "-u", String(process.getuid!()), "-d", "txt", "+D", directory, "-F0pf"],
      { timeout: PROCESS_PROBE_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 },
    ));
  } catch (error) {
    const result = error as { code?: unknown; stdout?: string; stderr?: string };
    stdout = result.stdout ?? "";
    stderr = result.stderr ?? "";
    if (result.code !== 1) throw error;
  }
  if (stdout.split("\0").some((field) => /^\n?p\d+$/.test(field)))
    throw new PreinstalledToolsInUse();
  if (stderr.trim() || stdout.trim())
    throw new Error("Unable to confirm process occupancy of managed directory");
}

async function linuxProcessProgram(pid: string): Promise<string | undefined> {
  try {
    return await readlink(join("/proc", pid, "exe"));
  } catch (error) {
    // Root cause: Even if non-dumpable processes such as ssh-agent belong to this user, EACCES will occur when reading exe.
    // The old implementation treated this as "unconfirmable" and deletion and old version recycling were always rejected as long as there were such processes on the machine.
    // The entry is an exec target with an absolute path, and the argv[0] of the resource program must be in the version directory; the cmdline of such a process can still be read.
    if ((error as NodeJS.ErrnoException).code !== "EACCES") throw error;
    const argv0 = (await readFile(join("/proc", pid, "cmdline"), "utf8")).split("\0")[0] ?? "";
    if (!isAbsolute(argv0)) return undefined;
    // argv[0] is the writing method when calling, which may be through the symbolic link of the data root; it is compared according to the real path like exe.
    return await realpath(argv0).catch(() => argv0);
  }
}

async function assertDirectoriesIdle(
  directories: string[],
  windows?: WindowsProcesses,
): Promise<void> {
  const roots = await Promise.all(directories.map((directory) => realpath(directory)));
  if (process.platform === "darwin") {
    for (const directory of roots) await assertMacDirectoryIdle(directory);
    return;
  }
  if (process.platform === "win32") {
    for (const path of windows!.paths)
      if (roots.some((root) => isWithin(root, path))) throw new PreinstalledToolsInUse();
    for (const root of roots) await assertNoPathlessProcessNamedLike(root, windows!.pathlessNames);
    return;
  }
  if (process.platform !== "linux")
    throw new Error("There is no process occupancy probe in the current system");
  const uid = process.getuid!();
  for (const name of await readdir("/proc")) {
    if (!/^\d+$/.test(name)) continue;
    try {
      const status = await readFile(join("/proc", name, "status"), "utf8");
      if (Number(/^Uid:\s+(\d+)/m.exec(status)?.[1]) !== uid) continue;
      const executable = await linuxProcessProgram(name);
      if (executable && roots.some((root) => isWithin(root, executable)))
        throw new PreinstalledToolsInUse();
    } catch (error) {
      // The kernel thread does not have an exe, and the exited process will disappear; other failures cannot be interpreted as no occupation.
      if (
        (error as NodeJS.ErrnoException).code !== "ENOENT" &&
        (error as NodeJS.ErrnoException).code !== "ESRCH"
      )
        throw error;
    }
  }
}

/** Unable to confirm that occupancy equals in-use; serial ownership is guaranteed by the tool owner and no disk locks are created. */
export async function assertPreinstalledDirectoriesIdle(directories: string[]): Promise<void> {
  const present: string[] = [];
  for (const directory of directories) {
    try {
      await lstat(directory);
      present.push(directory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  if (present.length === 0) return;
  try {
    await assertDirectoriesIdle(
      present,
      process.platform === "win32" ? await windowsProcesses() : undefined,
    );
  } catch (error) {
    if (error instanceof PreinstalledToolsInUse) throw error;
    throw new PreinstalledToolsInUse("Process occupancy check not completed", { cause: error });
  }
}
export async function guardedRemoveDirectories(directories: string[]): Promise<void> {
  await assertPreinstalledDirectoriesIdle(directories);
  for (const directory of directories) await removePreinstalledDirectory(directory);
}

/**
 * Root cause: When a process just exits on Windows, there is a delay of less than 100 milliseconds in handle release (actual measurement), and if it is deleted immediately, EPERM will be reported.
 * The system has no "handle released" notification to wait for, so use rm's own retry, which only takes effect for errors such as EPERM and EBUSY.
 */
export async function removePreinstalledDirectory(directory: string): Promise<void> {
  await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
