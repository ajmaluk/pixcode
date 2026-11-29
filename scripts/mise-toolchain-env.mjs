import { delimiter, dirname } from "node:path";

/**
 * Ensure all child processes use the same Node runtime as the launcher.
 *
 * `mise run` executes TOML tasks via a shell; when another Node installation
 * appears earlier in the subshell's PATH, pnpm will launch package scripts with
 * the wrong runtime even though mise itself selected the right version for the
 * task. Prepending the launcher's Node directory pins the entire child-process
 * chain without depending on the user's home directory layout.
 */
export function withPinnedNodePath(env, nodeExecutablePath) {
  const nodeDirectory = dirname(nodeExecutablePath);
  // Node's env object on Windows typically uses `Path`; reading only uppercase
  // `PATH` would drop pnpm.cmd's directory from child environments and break
  // internal pnpm invocations in dev:desktop.
  const pathKey = typeof env.PATH === "string" ? "PATH" : "Path";
  const existingPath = typeof env[pathKey] === "string" ? env[pathKey] : "";
  const pathEntries = existingPath
    .split(delimiter)
    .filter(Boolean)
    .filter((entry) => entry !== nodeDirectory);

  return {
    ...env,
    [pathKey]: [nodeDirectory, ...pathEntries].join(delimiter),
  };
}
