import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

async function runtimeLogReader() {
  const root = await browser.electron.execute(() => process.env.PIXCODE_E2E_RUNTIME_LOG_DIR!);
  const read = async () =>
    (
      await Promise.all(
        (
          await readdir(root)
        )
          .filter((p) => p.endsWith(".log"))
          .sort()
          .map((p) => readFile(join(root, p), "utf8")),
      )
    ).join("\n");
  return read;
}

/** Observe existing Host logs, do not query/overwrite the production cache, and do not create additional parent turns for the model. */
export async function subagentUpdateCursor() {
  const read = await runtimeLogReader();
  const before = await read();
  return async (hostPids?: number[], changedPaths: string[] = []) => {
    await browser.waitUntil(
      async () => {
        const after = await read();
        const lines = after
          .split("\n")
          // Functional matcher for the Host log marker, kept byte-identical (not locale copy).
          .filter(
            (line) =>
              line.includes("Subagent configuration file update completed") &&
              !before.includes(line),
          );
        const matches = (pid?: number) =>
          changedPaths.length
            ? changedPaths.every((path) =>
                lines.some(
                  // The host's path metadata is JSON serialized; raw Windows backslashes cannot be matched directly in the log.
                  (line) =>
                    (!pid || line.includes(`[pid:${pid}]`)) &&
                    line.includes(JSON.stringify(path).slice(1, -1)),
                ),
              )
            : lines.some((line) => !pid || line.includes(`[pid:${pid}]`));
        return hostPids?.length ? hostPids.every(matches) : matches();
      },
      { timeout: 20000, timeoutMsg: "Host did not finish updating the config file" },
    );
  };
}

export function hasCompletedSubagentSettingsLoad(lines: readonly string[]): boolean {
  const initializedHosts = new Set<string>();
  for (const line of lines) {
    const match = line.match(
      /\[pid:(\d+)\] \[pixcode-host\] \[rpc:call\] (plugin-management\.getPluginsOverview|subagents\.list) OK/u,
    );
    if (!match) continue;
    if (match[2] === "plugin-management.getPluginsOverview") initializedHosts.add(match[1]!);
    else if (initializedHosts.has(match[1]!)) return true;
  }
  return false;
}

export async function subagentSettingsReadyCursor() {
  const read = await runtimeLogReader();
  const previousLines = new Set((await read()).split("\n"));
  return async () => {
    await browser.waitUntil(
      async () =>
        hasCompletedSubagentSettingsLoad(
          (await read()).split("\n").filter((line) => !previousLines.has(line)),
        ),
      { timeout: 20000, timeoutMsg: "Subagent settings initial plugin projection did not finish" },
    );
  };
}
