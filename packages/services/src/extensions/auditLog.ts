import { appendFile, mkdir, readFile, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  EXTENSION_AUDIT_RETENTION_DAYS,
  extensionAuditEntrySchema,
  type ExtensionAuditEntry,
} from "@pixcode/shared/extension-host";
import type { ServiceLogger } from "#src/logger/serviceLogger.js";

// audit log (docs/plugins/extension-host.md §17.8):`~/.pixcode/v2/extensions/audit/<date>.jsonl`, written only by this service,
// Retained for 30 days. Write operations are on one line at a time (P3c); authorization and revocation are on one line each. See extensionAuditEntrySchema for fields, do not write prompt words, titles,
// Text, path, setting value, error text. Written serially; date in local time.

const AUDIT_FILE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})\.jsonl$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_RECENT_LIMIT = 20;

export interface AuditLogDeps {
  dir: string;
  logger: Pick<ServiceLogger, "warn">;
  now?: () => number;
}

export interface AuditLog {
  /** Append a row (v, ts are filled in by this function). Only an alarm will be issued on failure, and the caller will not be allowed to fail. */
  append(entry: Omit<ExtensionAuditEntry, "v" | "ts">): Promise<void>;
  /** The most recent audit lines for this plugin, newest first. */
  recent(pluginId: string, limit?: number): Promise<ExtensionAuditEntry[]>;
}

function localDate(ts: number): string {
  const date = new Date(ts);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function createAuditLog(deps: AuditLogDeps): AuditLog {
  const now = deps.now ?? Date.now;
  let chain: Promise<void> = Promise.resolve();
  /** The date of the latest cleanup: Clean up again only when the date changes, no timer is needed. */
  let prunedFor: string | null = null;

  const listFiles = async (): Promise<string[]> =>
    (await readdir(deps.dir).catch(() => [] as string[]))
      .filter((name) => AUDIT_FILE_PATTERN.test(name))
      .sort();

  /** Delete files older than 30 days (according to the date in the file name). */
  const prune = async (today: string) => {
    if (prunedFor === today) return;
    prunedFor = today;
    const cutoff = localDate(now() - EXTENSION_AUDIT_RETENTION_DAYS * DAY_MS);
    for (const name of await listFiles()) {
      if (name.slice(0, 10) < cutoff) await rm(join(deps.dir, name), { force: true });
    }
  };

  return {
    append(entry) {
      const ts = now();
      const line = extensionAuditEntrySchema.parse({ v: 1, ts, ...entry });
      const today = localDate(ts);
      const run = chain.then(async () => {
        await mkdir(deps.dir, { recursive: true });
        await prune(today);
        await appendFile(join(deps.dir, `${today}.jsonl`), `${JSON.stringify(line)}\n`, {
          encoding: "utf8",
          mode: 0o600,
        });
      });
      chain = run.catch((error: unknown) => {
        deps.logger.warn(undefined, "append extension audit failed", {
          code: (error as { code?: unknown } | null)?.code,
        });
      });
      return chain;
    },
    async recent(pluginId, limit = DEFAULT_RECENT_LIMIT) {
      // When the writing in progress is completed, the line just written down can also be read.
      await chain;
      const entries: ExtensionAuditEntry[] = [];
      for (const name of (await listFiles()).reverse()) {
        const text = await readFile(join(deps.dir, name), "utf8").catch(() => "");
        const lines = text.split("\n").filter(Boolean).reverse();
        for (const raw of lines) {
          let value: unknown;
          try {
            value = JSON.parse(raw);
          } catch {
            continue;
          }
          const parsed = extensionAuditEntrySchema.safeParse(value);
          if (!parsed.success || parsed.data.pluginId !== pluginId) continue;
          entries.push(parsed.data);
          if (entries.length >= limit) return entries;
        }
      }
      return entries;
    },
  };
}
