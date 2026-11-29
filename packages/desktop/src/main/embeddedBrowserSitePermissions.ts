import type {
  EmbeddedBrowserSitePermissionRecord,
  EmbeddedBrowserSitePermissionStore,
} from "./embeddedBrowserPermissionPolicy.js";

/**
 * Built-in module-level manager for browser site consent records:
 * - The permission check/request handler needs to be read synchronously (Electron check handler does not have an asynchronous version),
 *   Therefore, the record is resident in memory, and the persistence (store) is asynchronously placed on the write path;
 * - "Website Permissions" and "Clear Browser Data" on the settings page are read and written by the same module to ensure that they are consistent with the decision-making caliber.
 * The module-level singleton has the same model as getPluginSandboxHost: a single instance of the main process, without concurrent write competition.
 */
let record: EmbeddedBrowserSitePermissionRecord = {};
let store: EmbeddedBrowserSitePermissionStore | null = null;
let logger: { warn: (...args: unknown[]) => void } | null = null;

export async function initEmbeddedBrowserSitePermissions(input: {
  store?: EmbeddedBrowserSitePermissionStore;
  logger: { warn: (...args: unknown[]) => void };
}): Promise<void> {
  store = input.store ?? null;
  logger = input.logger;
  record = {};
  if (store) {
    try {
      record = await store.load();
    } catch (error) {
      input.logger.warn("[embedded-browser-permission] site permission store load failed:", error);
    }
  }
}

export function getEmbeddedBrowserSitePermission(
  origin: string,
  permission: string,
): "allow" | "deny" | undefined {
  return record[origin]?.[permission];
}

export function getEmbeddedBrowserSitePermissionSnapshot(): EmbeddedBrowserSitePermissionRecord {
  return structuredClone(record);
}

export async function writeEmbeddedBrowserSitePermission(
  origin: string,
  permission: string,
  state: "allow" | "deny",
): Promise<void> {
  record[origin] = { ...record[origin], [permission]: state };
  await persist();
}

/** Passing "ask" in state means deleting the record (returning to each query). */
export async function removeEmbeddedBrowserSitePermission(
  origin: string,
  permission: string,
): Promise<void> {
  const permissions = record[origin];
  if (!permissions) return;
  const next = { ...permissions };
  delete next[permission];
  if (Object.keys(next).length === 0) delete record[origin];
  else record[origin] = next;
  await persist();
}

export async function removeEmbeddedBrowserSitePermissionOrigin(origin: string): Promise<void> {
  delete record[origin];
  await persist();
}

export async function clearEmbeddedBrowserSitePermissions(): Promise<void> {
  record = {};
  await persist();
}

async function persist(): Promise<void> {
  if (!store) return;
  try {
    await store.persist(record);
  } catch (error) {
    // The memory record has taken effect, and the disk placement failure will only be downgraded to "ask every time" after restarting, without blocking the decision-making.
    logger?.warn("[embedded-browser-permission] site permission store persist failed:", error);
  }
}

/** For testing only: Isolate module-level status. */
export function resetEmbeddedBrowserSitePermissionsForTest(): void {
  record = {};
  store = null;
  logger = null;
}
