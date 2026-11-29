import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type {
  EmbeddedBrowserSitePermissionRecord,
  EmbeddedBrowserSitePermissionStore,
} from "./embeddedBrowserPermissionPolicy.js";

/**
 * Built-in browser site consent record file persistence: independent JSON under userData, atomic write (tmp + rename).
 * Do not enter global settings to avoid coupling with cross-window broadcasts such as themes; when the structure is damaged, restart with an empty record (fail-open
 * Go to "Ask Every Time" and you will not be released by mistake).
 */
export function createEmbeddedBrowserSitePermissionStore(
  filePath: string,
): EmbeddedBrowserSitePermissionStore {
  const tempPath = join(
    dirname(filePath),
    `.${Math.random().toString(36).slice(2)}-site-permissions.tmp`,
  );

  const parseRecord = (raw: string): EmbeddedBrowserSitePermissionRecord => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return {};
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const record: EmbeddedBrowserSitePermissionRecord = {};
    for (const [origin, permissions] of Object.entries(parsed as Record<string, unknown>)) {
      if (!permissions || typeof permissions !== "object" || Array.isArray(permissions)) continue;
      const normalized: Record<string, "allow" | "deny"> = {};
      for (const [permission, state] of Object.entries(permissions as Record<string, unknown>)) {
        if (state === "allow" || state === "deny") normalized[permission] = state;
      }
      if (Object.keys(normalized).length > 0) record[origin] = normalized;
    }
    return record;
  };

  return {
    async load() {
      try {
        return parseRecord(await readFile(filePath, "utf8"));
      } catch {
        return {};
      }
    },
    async persist(record) {
      try {
        await mkdir(dirname(filePath), { recursive: true });
        await writeFile(tempPath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
        await rename(tempPath, filePath);
      } catch {
        await rm(tempPath, { force: true }).catch(() => undefined);
        throw new Error(`failed to persist embedded browser site permissions: ${filePath}`);
      }
    },
  };
}
