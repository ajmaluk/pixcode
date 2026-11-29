import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import type {
  DataSyncImportItem,
  DataSyncImportResult,
  DataSyncImportResultItem,
  DataSyncListItem,
  HookDataSyncPayload,
} from "@pixcode/shared";
import {
  WORKSPACE_HOOK_EVENT_NAMES,
  workspaceHookMatcherConfigSchema,
  workspaceHooksConfigSchema,
  type WorkspaceHookDefinition,
  type WorkspaceHookEventName,
} from "@pixcode/shared/workspace-hook-discovery";
import { readJsonObjectFileForUpdate, updateJsonObjectFile } from "#src/fs/atomicFileUtils.js";
import { checkRemoteSyncDirectoryWriteAccess } from "#src/remote-sync/remoteSyncWriteAccess.js";
import { resolveUserHomeDir } from "#src/subagents/subagentStorage.js";
import type { IDataSyncCategoryService } from "./contract.js";
import { errorMessage, stableStringify } from "./syncUtils.js";

type HookGroup = { matcher?: string; hooks: WorkspaceHookDefinition[] };
/** The original hooks object after passing schema verification: merge directly on the original object, and the unknown fields (definitionally transparent fields) are retained as they are. */
type RawHooks = Record<string, unknown> & {
  enabled?: boolean;
  events?: Partial<Record<WorkspaceHookEventName, HookGroup[]>>;
};

interface HookEntry {
  key: string;
  event: WorkspaceHookEventName;
  matcher?: string;
  group: HookGroup;
  index: number;
}

/** Only synchronize hooks of user-level `~/.pixcode/cli/config.json`; read-only sources under `~/.agents` and `~/.claude` are not read. */
function userConfigPath(): string {
  return join(resolveUserHomeDir(), ".pixcode", "cli", "config.json");
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Alignment key: event + matcher + type + command, process plus args, command plus shell. The modified command becomes a new item. */
function toHookKey(
  event: WorkspaceHookEventName,
  matcher: string | undefined,
  definition: WorkspaceHookDefinition,
): string {
  const variant = definition.type === "process" ? definition.args : definition.shell;
  return sha256(
    JSON.stringify([event, matcher ?? null, definition.type, definition.command, variant ?? null]),
  );
}

/**
 * Content hashing: The entire JSON sorted by definition key after enabled is excluded. Two definitions with the same key will only appear in the remaining fields
 * (timeout, async, status copy, transparent transmission field); enabled is processed according to the general rules of enabled status and does not participate in comparison.
 */
function hashHookDefinition(definition: WorkspaceHookDefinition): string {
  const { enabled: _enabled, ...comparable } = definition;
  return sha256(stableStringify(comparable));
}

/** The inline description shows the complete command: spell args in the process type, and add quotes if the parameters contain blanks or quotation marks. */
function describeCommand(definition: WorkspaceHookDefinition): string {
  if (definition.type !== "process" || !definition.args?.length) return definition.command;
  const args = definition.args.map((arg) =>
    arg === "" || /[\s"']/u.test(arg) ? JSON.stringify(arg) : arg,
  );
  return [definition.command, ...args].join(" ");
}

/** Strict parsing hooks: Missing hooks are treated as empty; an error is thrown when the structure is illegal, and it cannot be regarded as an empty configuration in both reading and writing. */
function parseRawHooks(value: unknown, path: string): RawHooks {
  if (value === undefined) return {};
  const parsed = workspaceHooksConfigSchema.safeParse(value);
  if (!parsed.success) {
    throw new Error(`hooks in ${path} are invalid: ${parsed.error.issues[0]?.message ?? ""}`);
  }
  return value as RawHooks;
}

/** Expand according to the fixed order of events, groups and definitions; when duplicate keys appear at the same end, take the first one. */
function collectHookEntries(hooks: RawHooks): Map<string, HookEntry> {
  const entries = new Map<string, HookEntry>();
  for (const event of WORKSPACE_HOOK_EVENT_NAMES) {
    for (const group of hooks.events?.[event] ?? []) {
      group.hooks.forEach((definition, index) => {
        const key = toHookKey(event, group.matcher, definition);
        if (entries.has(key)) return;
        entries.set(key, {
          key,
          event,
          ...(group.matcher !== undefined ? { matcher: group.matcher } : {}),
          group,
          index,
        });
      });
    }
  }
  return entries;
}

async function readUserHooks(): Promise<RawHooks> {
  const path = userConfigPath();
  return parseRawHooks((await readJsonObjectFileForUpdate(path)).hooks, path);
}

/** Verify entries from the peer: the event is legal, the definition conforms to the schema, and the recalculated key is consistent with the request. */
function validatePayloadItem(
  key: string,
  payloadItem: HookDataSyncPayload["items"][number] | undefined,
): string | null {
  if (!payloadItem) return "hook is missing from the sync payload";
  if (!(WORKSPACE_HOOK_EVENT_NAMES as readonly string[]).includes(payloadItem.event)) {
    return `invalid hook event: ${String(payloadItem.event)}`;
  }
  const group = workspaceHookMatcherConfigSchema.safeParse({
    ...(payloadItem.matcher !== undefined ? { matcher: payloadItem.matcher } : {}),
    hooks: [payloadItem.definition],
  });
  if (!group.success) return "invalid hook definition";
  if (toHookKey(payloadItem.event, payloadItem.matcher, payloadItem.definition) !== key) {
    return "hook definition does not match the sync key";
  }
  return null;
}

/**
 * obtained by rereading before writing hooks Apply an import on. New only appends to `events[event]` middle matcher same group
 * (If not, create a new group), bring the source enabled; overwrite the original position and replace the definition and keep the target end enabled.
 * Other hooks, groups and fields remain unchanged.
 */
function applyImportItem(
  hooks: RawHooks,
  entries: Map<string, HookEntry>,
  item: DataSyncImportItem,
  payloadItem: HookDataSyncPayload["items"][number] | undefined,
): DataSyncImportResultItem {
  const invalid = validatePayloadItem(item.key, payloadItem);
  if (invalid || !payloadItem) return { key: item.key, status: "failed", error: invalid ?? "" };
  const definition = structuredClone(payloadItem.definition);
  const existing = entries.get(item.key);
  if (item.mode === "createOnly") {
    // After the list is loaded, the same key definition appears on the target end: no writing, prompting to refresh and try again.
    if (existing) return { key: item.key, status: "conflict" };
    const events = (hooks.events ??= {});
    const groups = (events[payloadItem.event] ??= []);
    let group = groups.find((candidate) => candidate.matcher === payloadItem.matcher);
    if (group) {
      group.hooks.push(definition);
    } else {
      group = {
        ...(payloadItem.matcher !== undefined ? { matcher: payloadItem.matcher } : {}),
        hooks: [definition],
      };
      groups.push(group);
    }
    entries.set(item.key, {
      key: item.key,
      event: payloadItem.event,
      ...(payloadItem.matcher !== undefined ? { matcher: payloadItem.matcher } : {}),
      group,
      index: group.hooks.length - 1,
    });
    return { key: item.key, status: "created" };
  }
  const current = existing?.group.hooks[existing.index];
  if (
    !existing ||
    !current ||
    !item.expectedTargetHash ||
    hashHookDefinition(current) !== item.expectedTargetHash
  ) {
    return { key: item.key, status: "conflict" };
  }
  // General rules for enabled status: When overriding, the remaining fields are replaced by the source, and the enabled on the target side is retained (the same is not written when the target side is not set).
  const { enabled: _sourceEnabled, ...replacement } = definition;
  existing.group.hooks[existing.index] = (
    current.enabled !== undefined ? { ...replacement, enabled: current.enabled } : replacement
  ) as WorkspaceHookDefinition;
  return { key: item.key, status: "updated" };
}

function planImport(
  config: Record<string, unknown>,
  path: string,
  params: { payload: HookDataSyncPayload; items: DataSyncImportItem[] },
): { next: Record<string, unknown>; results: DataSyncImportResultItem[]; changed: boolean } {
  const hooks = structuredClone(parseRawHooks(config.hooks, path));
  const entries = collectHookEntries(hooks);
  const payloadByKey = new Map(params.payload.items.map((item) => [item.key, item]));
  const results = params.items.map((item) =>
    applyImportItem(hooks, entries, item, payloadByKey.get(item.key)),
  );
  const changed = results.some(
    (result) => result.status === "created" || result.status === "updated",
  );
  if (!changed) return { next: config, results, changed };
  // Root-level enabled is only on but not off: the target is turned on when the source is on, and the original value of the target is maintained when the source is off or not set.
  if (params.payload.rootEnabled) hooks.enabled = true;
  return { next: { ...config, hooks }, results, changed };
}

/** The data synchronization method of hook classification is registered in the user-config-sync channel (the same implementation at both ends). Workspace trust records are out of sync. */
export function createHookDataSyncMethods(): IDataSyncCategoryService<HookDataSyncPayload> {
  return {
    async listSyncItems() {
      const entries = collectHookEntries(await readUserHooks());
      const items: DataSyncListItem[] = [...entries.values()].map((entry) => {
        const definition = entry.group.hooks[entry.index]!;
        return {
          key: entry.key,
          name: entry.matcher !== undefined ? `${entry.event} · ${entry.matcher}` : entry.event,
          description: describeCommand(definition),
          // JSON entry hashing is very cheap and is returned directly; without signature, pop-up windows are not cached.
          contentHash: hashHookDefinition(definition),
          enabled: definition.enabled !== false,
        };
      });
      return { items, homeDir: resolveUserHomeDir() };
    },

    async getSyncContentHashes(params) {
      const entries = collectHookEntries(await readUserHooks());
      const hashes: Record<string, string> = {};
      for (const key of params.keys) {
        const entry = entries.get(key);
        if (entry) hashes[key] = hashHookDefinition(entry.group.hooks[entry.index]!);
      }
      return { hashes };
    },

    async checkSyncWriteAccess() {
      return await checkRemoteSyncDirectoryWriteAccess(dirname(userConfigPath()));
    },

    async exportSyncItems(params) {
      const hooks = await readUserHooks();
      const entries = collectHookEntries(hooks);
      return {
        sourceHomeDir: resolveUserHomeDir(),
        rootEnabled: hooks.enabled === true,
        items: params.keys.map((key) => {
          const entry = entries.get(key);
          if (!entry) throw new Error(`hook sync item not found: ${key}`);
          return {
            key,
            event: entry.event,
            ...(entry.matcher !== undefined ? { matcher: entry.matcher } : {}),
            definition: structuredClone(entry.group.hooks[entry.index]!),
          };
        }),
      };
    },

    async importSyncItems(params): Promise<DataSyncImportResult> {
      const path = userConfigPath();
      try {
        // First try the calculation on the current content: do not touch the file when there are no written items (conflicts, verification failures).
        const preview = planImport(await readJsonObjectFileForUpdate(path), path, params);
        if (!preview.changed) return { results: preview.results };
        let results = preview.results;
        // Reread before writing → only merge selected definitions → atomic replacement; when the file is damaged or the hooks are illegal, an error is thrown and no writing is performed.
        await updateJsonObjectFile(path, (current) => {
          const planned = planImport(current, path, params);
          results = planned.results;
          return planned.next;
        });
        return { results };
      } catch (error) {
        const message = errorMessage(error);
        return {
          results: params.items.map((item) => ({
            key: item.key,
            status: "failed",
            error: message,
          })),
        };
      }
    },
  };
}
