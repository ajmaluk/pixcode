import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

/*
 * Official plug-in cache warm-up (docs/testing/conversation-session-automatic-e2e-ci.md "Official plug-in cache warm-up").
 *
 * Reason for fix: beforeSession of each spec resets HOME. The CLI synchronizes on the event loop when it first handles a request
 * seeds about 1100 official plugin files; this blocks for 8-15s on Windows, session/create queues behind it, and the first case's
 * The "input box cleared" wait therefore times out. Here, use the same CLI in the launcher to only seed the template once, and then in each HOME
 * Copy in before starting Electron; the CLI's seed marker will not be rewritten after a verification hit, and business use cases will no longer bear the cold start overhead.
 */

const execFileAsync = promisify(execFile);
const OFFICIAL_PLUGIN_CACHE_SEGMENTS = [
  ".pixcode",
  "cli",
  "plugins",
  "cache",
  "pixcode-plugins-official",
] as const;
const SEED_TIMEOUT_MS = 180_000;

function officialPluginCacheDir(homeDir: string): string {
  return join(homeDir, ...OFFICIAL_PLUGIN_CACHE_SEGMENTS);
}

/** Use the CLI actually started by E2E to seed the official plug-in cache in the template HOME; `plugin list` will exit after completing the seed. */
export async function prepareOfficialPluginCacheTemplate(input: {
  cliEntryPoint: string;
  templateHome: string;
}): Promise<void> {
  await rm(input.templateHome, { force: true, recursive: true });
  await mkdir(input.templateHome, { recursive: true });
  await execFileAsync(process.execPath, [input.cliEntryPoint, "plugin", "list"], {
    env: {
      ...process.env,
      HOME: input.templateHome,
      USERPROFILE: input.templateHome,
      PIXCODE_DATA_BASE_DIR: input.templateHome,
      PIXCODE_DESKTOP_HOME_DIR: input.templateHome,
    },
    timeout: SEED_TIMEOUT_MS,
    windowsHide: true,
  });
  if (!existsSync(officialPluginCacheDir(input.templateHome))) {
    throw new Error(
      `Official plugin cache prewarm did not create the cache directory: ${input.templateHome}`,
    );
  }
}

/** Copy the template cache to the new HOME; return false if the template does not exist, and the CLI will cold seed as usual. */
export async function installOfficialPluginCacheTemplate(input: {
  homeDir: string;
  templateHome: string;
}): Promise<boolean> {
  const source = officialPluginCacheDir(input.templateHome);
  if (!existsSync(source)) return false;
  await cp(source, officialPluginCacheDir(input.homeDir), { recursive: true });
  return true;
}
