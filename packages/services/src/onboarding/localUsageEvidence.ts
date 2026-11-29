import { readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * "Onboarding evidence" determination of boot eligibility (docs/onboarding-record-spec.md §4).
 *
 * Defect background (2026-10 online error): The original implementation only checks tasks-index, and the index is from the session synchronizer
 * Derived projection - the synchronizer backfills historical tasks after the agent/provider is ready, but the judgment is made after the login is completed and the main interface
 * Executed at mount time, before backfilling. Empty indexes are regarded as "new users", and old users are mistakenly booted (when forensic confirmation is made)
 * All historical task lines are still in WAL but not yet stored in WAL).
 *
 * Evidence source (any hit is an existing user):
 * 1. tasks-index projection (including tombstone, existing users who have cleared the task list will not lose their qualifications);
 * 2. Agent session library - only check the positioning results of **Deterministic Mirror** (Three rounds of review CR-01: Do not copy CLI
 *    Parsing rules, unable to determine (press "unknown" to skip):
 *    - env ​​PIXCODE_SESSION_DB_PATH / PIXCODE_SESSION_DB (when dual aliases coexist, press env key order
 *      The latter is consistent with the assignment order of CLI env adapter);
 *    - storage.sessionDbPath of ~/.pixcode/cli/config.json (CLI createConfig default
 *      The location is at home and will not be migrated with App dataBaseDir);
 *    - default ~/.pixcode/cli/db/db.sqlite(homedir expand).
 *    If the value is a relative path, this evidence source will be skipped as unknown (CLI parses according to the cwd of each workspace, and the host cannot be mirrored);
 *    Project-level configuration overrides are also considered unknown (known limitation, spec §4).
 *    Read-only query session table for at least one row.
 * 3. Old version task snapshot directory (v2/sessions, including .deleted.json).
 *
 * Prohibited alternative criteria (lessons from two rounds of review): existence of tasks-index files, existence of session library files (empty library/
 * Just building the database does not mean that there are sessions), cli/sessions directory (which is the workflow file output). "Cannot read" (not ENOENT)
 * All upward throws are determined by the UI conservatively - cannot be read ≠ no.
 */

const DEFAULT_SESSION_DB_PATH = "~/.pixcode/cli/db/db.sqlite";

/** The directory is not empty. Only ENOENT is considered "no evidence"; other exceptions will be thrown up and will be judged by the UI side. */
async function hasDirEntry(dir: string): Promise<boolean> {
  try {
    return (await readdir(dir)).length > 0;
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw cause;
  }
}

/**
 * On the CLI side, `~/` is expanded by resolvePath to expand homedir and host, which can be mirrored; the absolute path is available as is.
 * The parsing reference for relative paths is the workspace cwd of the agent process (different for each workspace), and the host cannot be mirrored.
 */
function resolveMirroredSessionDbPath(path: string, home: string): string | null {
  if (path.startsWith("~/")) return join(home, path.slice(2));
  if (isAbsolute(path)) return path;
  return null;
}

/** The env double alias takes the last appearing value in env key order (consistent with the override order of the CLI env adapter). */
function pickEnvSessionDbPath(env: NodeJS.ProcessEnv): string | undefined {
  let picked: string | undefined;
  for (const [key, value] of Object.entries(env)) {
    if (
      (key === "PIXCODE_SESSION_DB_PATH" || key === "PIXCODE_SESSION_DB") &&
      value !== undefined
    ) {
      picked = value;
    }
  }
  return picked?.trim() || undefined;
}

export interface ResolveAgentSessionDbPathOptions {
  /** Default process.env. */
  env?: NodeJS.ProcessEnv;
  /** Default os.homedir(). */
  homedirPath?: string;
  /** Defaults to ~/.pixcode/cli/config.json (the default user config location of the CLI createConfig). */
  userConfigPath?: string;
  readConfigFile?: (path: string) => Promise<string>;
}

/**
 * Resolve agent session library path. Return null for "unable to determine" (relative path or project-level override) -
 * Caller skips session evidence source instead of guessing default path (Review 3 CR-01: Relative paths by agent
 * The workspace cwd parsing and project configuration are superimposed according to the workspace, and the host cannot be mirrored). config read/
 * If the parsing fails (non-ENOENT), it will still be thrown: Unable to read ≠ None.
 */
export async function resolveAgentSessionDbPath(
  options: ResolveAgentSessionDbPathOptions = {},
): Promise<string | null> {
  const env = options.env ?? process.env;
  const home = options.homedirPath ?? homedir();
  const readConfigFile = options.readConfigFile ?? ((path) => readFile(path, "utf-8"));

  const fromEnv = pickEnvSessionDbPath(env);
  if (fromEnv) return resolveMirroredSessionDbPath(fromEnv, home);

  // CLI createConfig the default user config Location is home(~/.pixcode/cli/config.json),
  // Not related to App dataBaseDir (review round 3 CR-01 item 1, pixcode-protocol-entrypoint evidence).
  const userConfigPath = options.userConfigPath ?? join(home, ".pixcode", "cli", "config.json");
  let raw: string;
  try {
    raw = await readConfigFile(userConfigPath);
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") {
      return resolveMirroredSessionDbPath(DEFAULT_SESSION_DB_PATH, home);
    }
    throw cause;
  }
  const parsed = JSON.parse(raw) as { storage?: { sessionDbPath?: string } };
  const configured = parsed.storage?.sessionDbPath?.trim();
  if (configured) {
    const mirrored = resolveMirroredSessionDbPath(configured, home);
    if (mirrored === null) return null;
    return mirrored;
  }
  return resolveMirroredSessionDbPath(DEFAULT_SESSION_DB_PATH, home);
}

/**
 * Agent session library read-only check: session table exists and has at least one row. Library file does not exist = session never persisted =
 * No evidence (stat retains error codes, only ENOENT is considered no evidence - review CR-02: existsSync will
 * EACCES/ENOTDIR swallowed as false); WAL uncheckpointed rows are also visible to read-only connections, and backfilling
 * The timing is irrelevant; other opening/query failures will be thrown up, and the UI will make a conservative decision and not eject. node:sqlite only provides synchronous API,
 * Same precedent as TaskIndexRepo.
 */
export async function hasAnyAgentSessionRow(dbPath: string): Promise<boolean> {
  try {
    await stat(dbPath);
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw cause;
  }
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    // busy_timeout: Wait briefly instead of BUSY immediately when concurrent with a running CLI (WAL holder).
    db.exec("PRAGMA busy_timeout = 2000");
    const hasTable = db
      .prepare(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'session') AS has",
      )
      .get();
    if (!hasTable?.has) return false;
    return Boolean(db.prepare("SELECT 1 FROM session LIMIT 1").get());
  } finally {
    db.close();
  }
}

export interface CreateHasExistingLocalTaskOptions {
  /** Device global task index query; the assembly layer must pass includeDeleted: true (tombstone is also used as evidence). */
  listIndexTasks: () => Promise<unknown[]>;
  /** Agent session library row query (combination resolveAgentSessionDbPath + hasAnyAgentSessionRow); lazy call. */
  hasAgentSessionRow: () => Promise<boolean>;
  /** Old version task snapshot directory ({dataBaseDir}/.pixcode/v2/sessions, including .deleted.json); lazy parsing. */
  resolveLegacyTaskSessionsDir: () => string;
}

export type HasExistingLocalTask = () => Promise<boolean>;

export function createHasExistingLocalTask(
  options: CreateHasExistingLocalTaskOptions,
): HasExistingLocalTask {
  return async () => {
    if ((await options.listIndexTasks()).length > 0) return true;
    if (await options.hasAgentSessionRow()) return true;
    return hasDirEntry(options.resolveLegacyTaskSessionsDir());
  };
}
