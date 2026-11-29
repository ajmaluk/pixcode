import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { DEFAULT_WORKSPACE } from "./desktop-app.js";

/**
 * Workspace Hook Trust e2e fixture (HK05–HK07, HK18).
 *
 * The key difference from hooks-lifecycle-fixture: the audit object of hook trust is workspace
 * (project) level `.pixcode/config.json` instead of user level CLI config; and this configuration
 * It must be downloaded before the first agent process is cold started (resetE2EHome of wdio.conf.ts will
 * This spec calls installHookTrustFixture again), otherwise SessionStart soft access control
 * Will not take effect on the first turn.
 */

export const E2E_HOOK_TRUST_LABELS = {
  sessionStartA: "hook-trust-session-start-a",
  sessionStartB: "hook-trust-session-start-b",
  promptSubmit: "hook-trust-prompt-submit",
} as const;

/** HK18: A statement that the entry script does not exist, has no auditable content, cannot be trusted and will not be executed (D24). */
export const E2E_HOOK_TRUST_SCRIPT_MISSING_LABEL = "hook-trust-script-missing";

const WORKSPACE_PIXCODE_DIR = join(DEFAULT_WORKSPACE, ".pixcode");
const CONFIG_PATH = join(WORKSPACE_PIXCODE_DIR, "config.json");
const RECORDER_PATH = join(WORKSPACE_PIXCODE_DIR, "hook-trust-e2e-recorder.mjs");
const EVIDENCE_DIR = join(DEFAULT_WORKSPACE, ".hook-trust-e2e");
const EVIDENCE_PATH = join(EVIDENCE_DIR, "executions.jsonl");
// The Trust store is located under the isolated E2E HOME (= the parent directory of DEFAULT_WORKSPACE),
// Consistent with adapters' resolveWorkspaceHookTrustStorePath default value.
const TRUST_STORE_PATH = join(
  dirname(DEFAULT_WORKSPACE),
  ".pixcode",
  "security",
  "workspace-hook-trust-v1.json",
);

export interface HookTrustExecutionRecord {
  event: string;
  label: string;
  executedAt: string;
}

export interface HookTrustStoreRecord {
  workspaceIdentity: string;
  hookDeclarationDigest: string;
  decision: string;
  eventAtGrant?: string;
}

function processHook(event: string, label: string): Record<string, unknown> {
  return {
    type: "process",
    command: process.execPath,
    // Absolute path: project hook is an untrusted executable configuration, and relative path resolution relies on cwd, which is unstable.
    args: [RECORDER_PATH, EVIDENCE_DIR, event, label],
    enabled: true,
    timeoutMs: 10000,
    statusMessage: `Workspace Hook Trust E2E — ${event} ${label}`,
  };
}

// Node script entries with relative paths are recognized as direct entries; this file is intentionally not created.
function missingScriptHook(): Record<string, unknown> {
  return {
    type: "process",
    command: "node",
    args: [".pixcode/hook-trust-missing-script.mjs", E2E_HOOK_TRUST_SCRIPT_MISSING_LABEL],
    enabled: true,
    timeoutMs: 10000,
  };
}

export async function installHookTrustFixture(): Promise<void> {
  await mkdir(WORKSPACE_PIXCODE_DIR, { recursive: true });
  await rm(EVIDENCE_DIR, { recursive: true, force: true });

  await writeFile(RECORDER_PATH, RECORDER_SOURCE, "utf8");
  await writeFile(
    CONFIG_PATH,
    `${JSON.stringify(
      {
        hooks: {
          enabled: true,
          timeoutMs: 10000,
          maxOutputBytes: 32768,
          events: {
            SessionStart: [
              {
                matcher: "startup",
                hooks: [
                  processHook("SessionStart", E2E_HOOK_TRUST_LABELS.sessionStartA),
                  processHook("SessionStart", E2E_HOOK_TRUST_LABELS.sessionStartB),
                ],
              },
            ],
            UserPromptSubmit: [
              {
                hooks: [processHook("UserPromptSubmit", E2E_HOOK_TRUST_LABELS.promptSubmit)],
              },
            ],
            Stop: [{ hooks: [missingScriptHook()] }],
          },
        },
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
}

export async function restoreHookTrustFixture(): Promise<void> {
  await rm(CONFIG_PATH, { force: true });
  await rm(RECORDER_PATH, { force: true });
  await rm(EVIDENCE_DIR, { recursive: true, force: true });
}

export async function readHookTrustExecutions(): Promise<HookTrustExecutionRecord[]> {
  try {
    return (await readFile(EVIDENCE_PATH, "utf8"))
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as HookTrustExecutionRecord);
  } catch (error) {
    if (isMissingFileError(error)) return [];
    throw error;
  }
}

export async function waitForHookTrustExecution(
  label: string,
  timeoutMsg: string,
  timeout = 30000,
): Promise<HookTrustExecutionRecord> {
  let record: HookTrustExecutionRecord | undefined;
  await browser.waitUntil(
    async () => {
      record = (await readHookTrustExecutions()).find((item) => item.label === label);
      return Boolean(record);
    },
    { timeout, timeoutMsg },
  );
  return record!;
}

/** Read the persistent Trust store; returns null if the file does not exist (no trust yet). */
export async function readHookTrustStore(): Promise<HookTrustStoreRecord[] | null> {
  let raw: string;
  try {
    raw = await readFile(TRUST_STORE_PATH, "utf8");
  } catch (error) {
    if (isMissingFileError(error)) return null;
    throw error;
  }
  const parsed = JSON.parse(raw) as { records?: HookTrustStoreRecord[] };
  return parsed.records ?? [];
}

export async function waitForHookTrustStoreRecords(
  predicate: (records: HookTrustStoreRecord[]) => boolean,
  timeoutMsg: string,
  timeout = 30000,
): Promise<HookTrustStoreRecord[]> {
  let latest: HookTrustStoreRecord[] = [];
  await browser.waitUntil(
    async () => {
      const records = await readHookTrustStore();
      if (!records) return false;
      latest = records;
      return predicate(records);
    },
    { timeout, timeoutMsg },
  );
  return latest;
}

function isMissingFileError(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "ENOENT");
}

// recorder only does one thing: append an execution record to evidence JSONL for e2e to assert
// "Untrusted Hook zero execution" and "trusted natural event execution".
const RECORDER_SOURCE = String.raw`import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const outputDirectory = process.argv[2];
const event = process.argv[3] ?? "unknown";
const label = process.argv[4] ?? "unknown";
await mkdir(outputDirectory, { recursive: true });
await appendFile(
  join(outputDirectory, "executions.jsonl"),
  JSON.stringify({ event, label, executedAt: new Date().toISOString() }) + "\n",
  "utf8",
);
`;
