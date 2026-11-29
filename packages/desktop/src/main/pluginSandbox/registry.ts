import type { PluginSandboxHandle } from "@pixcode/shared/mcp-apps";
import { randomUUID } from "node:crypto";
import type {
  PluginSandboxRecord,
  PluginSandboxRegisterInput,
  PluginSandboxRegistryPort,
} from "./contract.js";
import {
  PluginSandboxQuotaError,
  buildPluginSandboxPartition,
  buildPluginSandboxShellUrl,
} from "./contract.js";
import { buildPluginSandboxCsp } from "./csp.js";

const DEFAULT_TTL_MS = 6 * 60 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 64;
/** Consistent with HTML transient activation: an input event gives a 5-second window and is consumed in one go. */
export const PLUGIN_SANDBOX_USER_GESTURE_TTL_MS = 5_000;

export interface CreatePluginSandboxRegistryOptions {
  now?: () => number;
  ttlMs?: number;
  maxEntries?: number;
  createId?: () => string;
  /** When dispose, notify the host to terminate (close ports; partition is persistent and isolated according to trusted App identity, protocol is not withdrawn, and storage is unclear). */
  onDispose?: (record: PluginSandboxRecord) => void;
}

interface RegistryEntry {
  record: PluginSandboxRecord;
  expiresAt: number;
  lastUsedAt: number;
  gestureAt: number | null;
  /** Number of live guests; when > 0, it does not participate in TTL expiration. */
  pinned: number;
}

/**
 * Sandbox registry: the sole owner of the main in-process plug-in UI sandbox content and life cycle.
 * Precedent: `createLocalMediaPreviewPathRegistry` - also registers after host verification and cleans up according to TTL / maxEntries.
 */
export function createPluginSandboxRegistry(
  options: CreatePluginSandboxRegistryOptions = {},
): PluginSandboxRegistryPort & {
  /** Idempotent key → sandboxId, for testing and diagnosis. */
  size(): number;
  clear(): void;
} {
  const now = options.now ?? Date.now;
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  // The sandboxId goes into the resource path; origin is derived from the trusted appIdentity. Historical IDs remain within the legal host character set.
  // CSP host-source only allows ALPHA / DIGIT / "-": the underlined source will be ignored by Chromium.
  // frame-ancestors degrades to 'none', and the plug-in iframe is directly blocked by ERR_BLOCKED_BY_RESPONSE into a blank page.
  const createId = options.createId ?? (() => `sb-${randomUUID().replaceAll("-", "")}`);
  const entries = new Map<string, RegistryEntry>();
  const idByIdempotencyKey = new Map<string, string>();

  // Fix: Different plug-ins can declare surfaces with the same name, and the lack of plugin/workspace will reuse and overwrite the HTML of another plug-in.
  const idempotencyKey = (input: {
    ownerWebContentsId: number;
    workspacePath?: string;
    workspaceIdentity?: string;
    sessionId?: string;
    contentKind?: PluginSandboxRecord["contentKind"];
    pluginId?: string;
    scopeId: string;
    serverName?: string;
    instance: PluginSandboxRecord["instance"];
  }) =>
    JSON.stringify([
      input.ownerWebContentsId,
      input.workspaceIdentity?.trim() || input.workspacePath || "",
      input.sessionId ?? "",
      input.contentKind ?? "mcp-app",
      input.pluginId,
      input.scopeId,
      input.serverName,
      input.instance.token,
    ]);

  const remove = (sandboxId: string, notify: boolean) => {
    const entry = entries.get(sandboxId);
    if (!entry) return;
    entries.delete(sandboxId);
    idByIdempotencyKey.delete(idempotencyKey(entry.record));
    if (notify) options.onDispose?.(entry.record);
  };

  const pruneExpired = (observedAt: number) => {
    for (const [sandboxId, entry] of entries) {
      if (entry.pinned === 0 && entry.expiresAt <= observedAt) remove(sandboxId, true);
    }
  };

  // The handle only carries the presentation fields declared in the registration input (the host bridge has been merged according to "resource level priority, tool level protection"); prefersBorder is in
  // The default on record is false, so determine "whether to declare" by input instead of record.
  const resourceMetaOf = (
    input: Pick<
      PluginSandboxRegisterInput,
      | "prefersBorder"
      | "heightHint"
      | "minFrameHeight"
      | "showInline"
      | "permissions"
      | "backgroundRetention"
    >,
  ): PluginSandboxHandle["resourceMeta"] => {
    const meta = {
      ...(input.permissions?.length ? { permissions: [...input.permissions] } : {}),
      ...(input.prefersBorder !== undefined ? { prefersBorder: input.prefersBorder } : {}),
      ...(input.heightHint !== undefined ? { heightHint: input.heightHint } : {}),
      ...(input.minFrameHeight !== undefined ? { minFrameHeight: input.minFrameHeight } : {}),
      ...(input.showInline !== undefined ? { showInline: input.showInline } : {}),
      ...(input.backgroundRetention !== undefined
        ? { backgroundRetention: input.backgroundRetention }
        : {}),
    };
    return Object.keys(meta).length > 0 ? meta : undefined;
  };

  const toHandle = (record: PluginSandboxRecord): PluginSandboxHandle => ({
    instance: record.instance,
    sandboxId: record.sandboxId,
    initId: record.initId,
    shellUrl: record.shellUrl,
    partition: record.partition,
    ...(record.resourceMeta ? { resourceMeta: record.resourceMeta } : {}),
  });

  return {
    register(input: PluginSandboxRegisterInput): PluginSandboxHandle {
      if (input.contentKind === "extension") {
        // Extension views (docs/plugins/extension-host.md §8) do not belong to the session: they are owned by plugins, without native permissions.
        if (!input.pluginId || input.sessionId || input.serverName || input.permissions?.length)
          throw new Error("Invalid extension view provenance");
      } else {
        if (!input.sessionId) throw new Error("Missing sandbox session");
        if (input.contentKind !== "gen-ui" && (!input.pluginId || !input.serverName))
          throw new Error("Missing MCP App provenance");
        if (
          input.contentKind === "gen-ui" &&
          (input.pluginId || input.serverName || input.permissions?.length)
        )
          throw new Error("Invalid Gen UI capabilities");
      }
      const observedAt = now();
      pruneExpired(observedAt);
      const key = idempotencyKey(input);
      const existingId = idByIdempotencyKey.get(key);
      const existing = existingId ? entries.get(existingId) : undefined;
      if (existing) return toHandle(existing.record);
      // Unmounted prepares may still be transmitting; recycling is completed by the page owner, and Main does not preempt the registration of other windows.
      if (entries.size >= maxEntries) throw new PluginSandboxQuotaError(maxEntries);
      const sandboxId = createId();
      const record: PluginSandboxRecord = {
        instance: input.instance,
        sandboxId,
        initId: 1,
        shellUrl: buildPluginSandboxShellUrl(sandboxId, input.instance.appIdentity),
        partition:
          input.contentKind === "gen-ui"
            ? `gen-ui-${input.instance.appIdentity}`
            : buildPluginSandboxPartition({
                appIdentity: input.instance.appIdentity,
              }),
        ownerWebContentsId: input.ownerWebContentsId,
        ...(input.workspacePath ? { workspacePath: input.workspacePath } : {}),
        ...(input.workspaceIdentity ? { workspaceIdentity: input.workspaceIdentity } : {}),
        ...(input.sessionId ? { sessionId: input.sessionId } : {}),
        contentKind: input.contentKind,
        pluginId: input.pluginId,
        serverName: input.serverName,
        scopeId: input.scopeId,
        html: input.html,
        cspHeader: buildPluginSandboxCsp({
          csp: input.csp,
          cspRelaxations: input.cspRelaxations,
          sandboxId,
          appIdentity: input.instance.appIdentity,
        }),
        ...(input.cspRelaxations ? { cspRelaxations: input.cspRelaxations } : {}),
        ...(input.permissions?.length ? { permissions: [...input.permissions] } : {}),
        prefersBorder: input.prefersBorder ?? false,
        ...(resourceMetaOf(input) ? { resourceMeta: resourceMetaOf(input) } : {}),
      };
      entries.set(sandboxId, {
        record,
        expiresAt: observedAt + ttlMs,
        lastUsedAt: observedAt,
        gestureAt: null,
        pinned: 0,
      });
      idByIdempotencyKey.set(key, sandboxId);
      return toHandle(record);
    },
    get(sandboxId) {
      const observedAt = now();
      pruneExpired(observedAt);
      const entry = entries.get(sandboxId);
      if (!entry) return null;
      entry.lastUsedAt = observedAt;
      return entry.record;
    },
    dispose(sandboxId, initId) {
      if (initId !== undefined && entries.get(sandboxId)?.record.initId !== initId) return;
      remove(sandboxId, true);
    },
    disposeOwner(ownerWebContentsId) {
      for (const [sandboxId, entry] of entries) {
        if (entry.record.ownerWebContentsId === ownerWebContentsId) remove(sandboxId, true);
      }
    },
    pin(sandboxId) {
      const entry = entries.get(sandboxId);
      if (entry) entry.pinned += 1;
    },
    unpin(sandboxId) {
      const entry = entries.get(sandboxId);
      if (entry && entry.pinned > 0) entry.pinned -= 1;
    },
    markUserGesture(sandboxId) {
      const entry = entries.get(sandboxId);
      if (entry) entry.gestureAt = now();
    },
    consumeUserGesture(sandboxId) {
      const entry = entries.get(sandboxId);
      if (!entry || entry.gestureAt === null) return false;
      const fresh = now() - entry.gestureAt <= PLUGIN_SANDBOX_USER_GESTURE_TTL_MS;
      entry.gestureAt = null;
      return fresh;
    },
    size: () => entries.size,
    clear() {
      // It is safe to delete the current item in Map.forEach without copying the key list first.
      entries.forEach((_entry, sandboxId) => remove(sandboxId, true));
    },
  };
}
