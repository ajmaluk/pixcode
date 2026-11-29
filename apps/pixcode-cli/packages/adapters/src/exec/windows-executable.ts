import { extname, win32 } from "node:path";

const DEFAULT_WINDOWS_PATHEXT = [".COM", ".EXE", ".BAT", ".CMD"];

export function getWindowsEnvValue(
  env: NodeJS.ProcessEnv,
  key: string,
): string | undefined {
  const lowerKey = key.toLowerCase();
  const match = Object.keys(env).find((envKey) => envKey.toLowerCase() === lowerKey);
  return match ? env[match] : undefined;
}

/** Windows default shell: ComSpec in the environment, use the naked name cmd.exe when missing. All paths executed by cmd.exe in adapters share this rule. */
export function resolveWindowsComSpec(env: NodeJS.ProcessEnv): string {
  return getWindowsEnvValue(env, "ComSpec") ?? "cmd.exe";
}

export function windowsExecutableCandidates(
  file: string,
  env: NodeJS.ProcessEnv,
  cwd?: string,
): string[] {
  const pathExts = getWindowsPathExts(env);
  const fileCandidates = windowsExtensionCandidates(file, pathExts);

  if (hasWindowsPathSeparator(file) || win32.isAbsolute(file)) {
    const basePath =
      !win32.isAbsolute(file) && cwd ? win32.resolve(cwd, file) : win32.normalize(file);
    return windowsExtensionCandidates(basePath, pathExts);
  }

  const dirs = splitWindowsPath(getWindowsEnvValue(env, "PATH") ?? "");
  return dirs.flatMap((dir) => fileCandidates.map((candidate) => win32.join(dir, candidate)));
}

/**
 * Directory list of Windows PATH: split by `;`, remove leading and trailing double quotes, and skip empty entries.
 * Reason for fix: The entry can be written as `"C:\Program Files\Git\cmd"`, and the quotation marks will be removed when Node is started by its naked name;
 * It turns out that if you spell the path with quotation marks, no program in such a directory can be found.
 */
export function splitWindowsPath(value: string): string[] {
  return value
    .split(win32.delimiter)
    .map((entry) => entry.replace(/^"/, "").replace(/"$/, ""))
    .filter((entry) => entry.length > 0);
}

function windowsExtensionCandidates(file: string, pathExts: string[]): string[] {
  if (extname(file)) return [file];
  return [file, ...pathExts.map((extension) => `${file}${extension.toLowerCase()}`)];
}

function getWindowsPathExts(env: NodeJS.ProcessEnv): string[] {
  const raw = getWindowsEnvValue(env, "PATHEXT");
  const values = raw
    ?.split(";")
    .map((extension) => extension.trim())
    .filter((extension) => extension.length > 0);
  return values && values.length > 0 ? values : DEFAULT_WINDOWS_PATHEXT;
}

function hasWindowsPathSeparator(value: string): boolean {
  return value.includes("\\") || value.includes("/");
}
