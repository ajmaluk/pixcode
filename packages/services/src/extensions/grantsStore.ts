import { readFile } from "node:fs/promises";
import { Emitter, type Event } from "@pixcode/rpc";
import { atomicWritePrivateTextFile, backupCorruptFile } from "@pixcode/shared/node";
import {
  extensionActivationHoldSchema,
  extensionGrantSchema,
  grantsCover,
  grantsCoverAll,
  EXTENSION_SESSION_CONSENT_REVISION,
  isSessionGrant,
  needsSessionReconsent,
  normalizeGrants,
  type ExtensionActivationHold,
  type ExtensionGrant,
  type ExtensionGrantState,
  type ExtensionGrantsSnapshot,
  type ExtensionStaticTable,
  type StaticPlugin,
} from "@pixcode/shared/extension-host";
import { z } from "zod";
import type { ServiceLogger } from "#src/logger/serviceLogger.js";

// Grant records (docs/plugins/extension-host.md §17.7): this service is the sole owner; the file is
// `~/.pixcode/v2/extensions/grants.json`. No record means denied. Uninstall deletes the record; disabling does not.
//
//   grants.json (records) ⊕ static table (tiers and versions declared by the manifest) ──► effective tiers + full grant state (with rev)
//
// On plugin update (static table re-read) the record is recomputed against the manifest: declarations do not exceed the record → do not ask again, silently record the new version; declarations grew → back to pending grant
// (session capabilities report not-granted), the record is kept and waits for user confirmation; declarations shrank → the record is automatically narrowed.
// When the record's consentRevision is below the current value and the declarations cover sessions.write → also back to pending grant (§17.12, session tier semantics widened).
// Effective tiers are always computed from "record ⊕ most recent static table"; no second copy is maintained.

const GRANTS_FILE_VERSION = 1;

const grantRecordSchema = z.object({
  grants: z.array(extensionGrantSchema),
  consentedVersion: z.string().optional(),
  consentedAt: z.number().int().nonnegative(),
  /** Version of the session tier semantics at consent time (§17.12); old files lack this field, treat it as 1. */
  consentRevision: z.number().int().positive().optional(),
  /** The detail page's "system notifications" toggle is off (§18.1 H8); absent means on, old files still read fine. */
  notificationsOff: z.literal(true).optional(),
});
type GrantRecord = z.infer<typeof grantRecordSchema>;

/** Confirmation after installing from the plugin store and before activation (§17.7, P3b): pending awaits user confirmation, declined means the user chose not to activate. */
const activationRecordSchema = z.object({
  state: extensionActivationHoldSchema,
  version: z.string().optional(),
  at: z.number().int().nonnegative(),
});
type ActivationRecord = z.infer<typeof activationRecordSchema>;

const grantsFileSchema = z.object({
  version: z.literal(GRANTS_FILE_VERSION),
  plugins: z.record(z.string(), grantRecordSchema),
  // Optional key (P3b): old files still read fine without it.
  activations: z.record(z.string(), activationRecordSchema).optional(),
});

export interface GrantsStoreDeps {
  filePath: string;
  logger: Pick<ServiceLogger, "info" | "warn">;
  now?: () => number;
}

export interface GrantsStore {
  /** Resolves after grants.json is read (an unreadable file is treated as having no records; it does not reject). */
  readonly ready: Promise<void>;
  /** Changes to the whole grant state (rev increments). */
  readonly onDidChange: Event<ExtensionGrantsSnapshot>;
  snapshot(): ExtensionGrantsSnapshot;
  /** Whether the permission covering this tier is currently granted (record ⊕ most recent static table). */
  covers(pluginId: string, grant: ExtensionGrant): boolean;
  /**
   * Called after the static table is re-read: narrow the record to the manifest and silently record the new version. Returns plugins whose effective tiers shrank (callers abort their in-flight calls).
   */
  reconcile(table: ExtensionStaticTable): string[];
  /**
   * User confirms a grant: grants must equal the tiers currently declared by the manifest. After writing the file, call afterCommit (writes the audit), then publish the new state.
   * Returns the granted tiers.
   */
  grant(
    pluginId: string,
    grants: readonly ExtensionGrant[],
    afterCommit?: (tiers: ExtensionGrant[]) => Promise<void>,
  ): Promise<ExtensionGrant[]>;
  /** Revoke and delete the record (uninstall goes through here too), same ordering as grant. Returns the revoked tiers; empty when there is no record. */
  revoke(
    pluginId: string,
    afterCommit?: (tiers: ExtensionGrant[]) => Promise<void>,
  ): Promise<ExtensionGrant[]>;
  /**
   * Detail page "system notifications" toggle (§18.1 H8): only changeable while the notifications tier is in effect. Same ordering as grant (write file → afterCommit → publish).
   * Returns whether it changed (false when the value is unchanged, with no file write).
   */
  setNotificationsEnabled(
    pluginId: string,
    enabled: boolean,
    afterCommit?: () => Promise<void>,
  ): Promise<boolean>;
  /** Plugins holding an effective session permission (for activation checks; session tiers only), excluding exclude. */
  holders(exclude?: string): Array<{ pluginId: string; name: string; granted: ExtensionGrant[] }>;
  /** Whether this plugin is awaiting activation confirmation (pending) or the user chose not to activate (declined). */
  activationHold(pluginId: string): ExtensionActivationHold | undefined;
  /** Do not activate right after a store install (§17.7): record it as pending and write the file. */
  holdActivation(pluginId: string, version: string | undefined): Promise<void>;
  /** The user's decision: allow deletes the record (activation), otherwise it is recorded as declined. Returns false when there is no pending record. */
  decideActivation(pluginId: string, allow: boolean): Promise<boolean>;
  /** Delete the record (re-enable from settings, uninstall). Returns false when there is no record. */
  clearActivation(pluginId: string): Promise<boolean>;
  dispose(): void;
}

function okExtension(plugin: StaticPlugin | undefined) {
  return plugin?.extension?.state === "ok" ? plugin.extension : null;
}

export function createGrantsStore(deps: GrantsStoreDeps): GrantsStore {
  const now = deps.now ?? Date.now;
  const records = new Map<string, GrantRecord>();
  const activations = new Map<string, ActivationRecord>();
  const plugins = new Map<string, StaticPlugin>();
  const changes = new Emitter<ExtensionGrantsSnapshot>();
  let current: ExtensionGrantsSnapshot = { rev: 0, plugins: [] };
  let currentKey = "[]";
  let writeChain: Promise<void> = Promise.resolve();
  let disposed = false;

  /** State of one plugin; a plugin with neither declared tiers nor a record does not appear in the grant state. */
  const stateOf = (pluginId: string): ExtensionGrantState | null => {
    const plugin = plugins.get(pluginId);
    const record = records.get(pluginId);
    const extension = okExtension(plugin);
    const declared = extension?.grants ?? [];
    if (!extension || declared.length === 0) {
      // Plugin is disabled (absent from the static table) or the extension cannot run: keep the record, only surface it in the UI for display and revocation.
      if (!record) return null;
      return {
        pluginId,
        name: plugin?.name ?? pluginId,
        declared: [],
        granted: [],
        recorded: normalizeGrants(record.grants),
        status: "inactive",
        ...(record.consentedVersion ? { consentedVersion: record.consentedVersion } : {}),
        consentedAt: record.consentedAt,
      };
    }
    const granted = Boolean(
      record &&
      grantsCoverAll(record.grants, declared) &&
      !needsSessionReconsent(declared, record.consentRevision),
    );
    return {
      pluginId,
      name: plugin!.name,
      declared: [...declared],
      granted: granted ? [...declared] : [],
      recorded: record ? normalizeGrants(record.grants) : [],
      status: granted ? "granted" : "needs-consent",
      ...(record?.consentedVersion ? { consentedVersion: record.consentedVersion } : {}),
      ...(record ? { consentedAt: record.consentedAt } : {}),
      ...(granted && declared.includes("notifications")
        ? { notificationsEnabled: !record?.notificationsOff }
        : {}),
    };
  };

  const effective = (pluginId: string): ExtensionGrant[] => stateOf(pluginId)?.granted ?? [];

  /** Recompute the whole grant state; increment rev and notify only when the content changed. */
  const publish = () => {
    const ids = [...new Set([...plugins.keys(), ...records.keys()])].sort();
    const next = ids.flatMap((id) => {
      const state = stateOf(id);
      return state ? [state] : [];
    });
    const key = JSON.stringify(next);
    if (key === currentKey) return;
    currentKey = key;
    current = { rev: current.rev + 1, plugins: next };
    changes.fire(current);
  };

  /** Serialized writes: each write is queued behind the previous one, so the file always holds the latest record. Failures only warn; the in-memory record remains the single source of truth. */
  const persist = () => {
    const content = JSON.stringify(
      {
        version: GRANTS_FILE_VERSION,
        plugins: Object.fromEntries(records),
        ...(activations.size > 0 ? { activations: Object.fromEntries(activations) } : {}),
      },
      null,
      2,
    );
    const run = writeChain.then(() => atomicWritePrivateTextFile(deps.filePath, `${content}\n`));
    writeChain = run.catch((error: unknown) => {
      deps.logger.warn(undefined, "write extension grants failed", {
        code: (error as { code?: unknown } | null)?.code,
      });
    });
    return run;
  };

  /**
   * Commit order for user grant or revoke: write file → afterCommit (audit row) → publish the new state.
   * Bug root cause (PLM-EXT-P3A runtime logs): publishing happened before writing the audit, so the Renderer received the new rev and immediately re-read "recent operations",
   * reading before the audit row was written, so the revoke row was invisible. Changed to publish after the audit is written, so the audit read on a rev change always includes this operation.
   * On file write failure, restore the in-memory record and throw without publishing: the grant state stays consistent with the file.
   */
  const commit = async (
    pluginId: string,
    previous: GrantRecord | undefined,
    tiers: ExtensionGrant[],
    afterCommit: ((tiers: ExtensionGrant[]) => Promise<void>) | undefined,
  ) => {
    try {
      await persist();
    } catch (error) {
      if (previous) records.set(pluginId, previous);
      else records.delete(pluginId);
      throw error;
    }
    await afterCommit?.(tiers);
    publish();
  };

  const ready = (async () => {
    let text: string;
    try {
      text = await readFile(deps.filePath, "utf8");
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code !== "ENOENT") {
        deps.logger.warn(undefined, "read extension grants failed", {
          code: (error as { code?: unknown } | null)?.code,
        });
      }
      return;
    }
    let parsed: z.infer<typeof grantsFileSchema> | null = null;
    try {
      const result = grantsFileSchema.safeParse(JSON.parse(text));
      parsed = result.success ? result.data : null;
    } catch {
      parsed = null;
    }
    if (!parsed) {
      // Unparseable means no grant (deny); keep a backup as evidence, and the next write overwrites the original file.
      await backupCorruptFile(deps.filePath).catch(() => undefined);
      deps.logger.warn(undefined, "extension grants file is invalid; treating it as empty");
      return;
    }
    if (disposed) return;
    for (const [pluginId, record] of Object.entries(parsed.plugins)) records.set(pluginId, record);
    for (const [pluginId, record] of Object.entries(parsed.activations ?? {}))
      activations.set(pluginId, record);
    // Do not publish here: a static table re-read waits for ready, then reconcile computes the state from the manifest and publishes, avoiding an initial state where everything is inactive.
    deps.logger.info(undefined, `extension grants loaded plugins=${records.size}`);
  })();

  return {
    ready,
    onDidChange: changes.event,
    snapshot: () => current,
    covers: (pluginId, grant) => grantsCover(effective(pluginId), grant),
    reconcile(table) {
      const before = new Map(
        [...plugins.keys(), ...records.keys()].map((id) => [id, effective(id)]),
      );
      plugins.clear();
      for (const plugin of table.plugins) plugins.set(plugin.pluginId, plugin);
      let changed = false;
      for (const [pluginId, record] of records) {
        const plugin = plugins.get(pluginId);
        const extension = okExtension(plugin);
        if (!extension) continue; // Disabled or the extension cannot run: leave the record alone.
        const declared = extension.grants;
        if (declared.length === 0) {
          // The new version no longer needs any tier: automatically narrow to empty, i.e. delete the record.
          records.delete(pluginId);
          changed = true;
          deps.logger.info(
            undefined,
            `extension grants dropped plugin=${pluginId} (no longer declared)`,
          );
          continue;
        }
        if (!grantsCoverAll(record.grants, declared)) {
          // Declarations grew: back to pending grant; keep the record and wait for user confirmation in the grant dialog.
          deps.logger.info(
            undefined,
            `extension grants need consent plugin=${pluginId} (declared grew)`,
          );
          continue;
        }
        if (needsSessionReconsent(declared, record.consentRevision)) {
          // Consent given before the session tier semantics widened: back to pending grant; narrowing and recording the new version below still apply, without bumping consentRevision.
          deps.logger.info(
            undefined,
            `extension grants need consent plugin=${pluginId} (consent revision ${record.consentRevision ?? 1} < ${EXTENSION_SESSION_CONSENT_REVISION})`,
          );
        }
        const narrowed = normalizeGrants(record.grants).join(",") !== declared.join(",");
        const version = plugin?.version;
        const versionChanged = version !== undefined && version !== record.consentedVersion;
        if (!narrowed && !versionChanged) continue;
        records.set(pluginId, {
          ...record,
          grants: [...declared],
          ...(version !== undefined ? { consentedVersion: version } : {}),
        });
        changed = true;
        deps.logger.info(
          undefined,
          `extension grants ${narrowed ? "narrowed" : "kept"} plugin=${pluginId} tiers=${declared.join(",")}${versionChanged ? " (new version recorded)" : ""}`,
        );
      }
      if (changed) void persist().catch(() => undefined);
      publish();
      // Plugins whose effective tiers shrank: in-flight calls must be aborted (they report not-granted when they finish).
      return [...before].flatMap(([pluginId, held]) => {
        const next = effective(pluginId);
        return held.some((grant) => !grantsCover(next, grant)) ? [pluginId] : [];
      });
    },
    async grant(pluginId, grants, afterCommit) {
      await ready;
      const plugin = plugins.get(pluginId);
      const declared = okExtension(plugin)?.grants ?? [];
      const requested = normalizeGrants(grants);
      // Tiers shown in the dialog must equal the tiers currently declared by the manifest: if the manifest changed while the dialog was open, the user must confirm again.
      if (declared.length === 0 || requested.join(",") !== declared.join(",")) {
        throw new Error("the grant request does not match the plugin manifest");
      }
      const previous = records.get(pluginId);
      records.set(pluginId, {
        grants: [...declared],
        ...(plugin?.version !== undefined ? { consentedVersion: plugin.version } : {}),
        consentedAt: now(),
        consentRevision: EXTENSION_SESSION_CONSENT_REVISION,
        // Re-granting (e.g. declarations grew) keeps the notification toggle the user turned off on the detail page.
        ...(previous?.notificationsOff ? { notificationsOff: true as const } : {}),
      });
      await commit(pluginId, previous, [...declared], afterCommit);
      return [...declared];
    },
    async revoke(pluginId, afterCommit) {
      await ready;
      const record = records.get(pluginId);
      if (!record) return [];
      records.delete(pluginId);
      const revoked = normalizeGrants(record.grants);
      await commit(pluginId, record, revoked, afterCommit);
      return revoked;
    },
    async setNotificationsEnabled(pluginId, enabled, afterCommit) {
      await ready;
      const record = records.get(pluginId);
      if (!record || !grantsCover(effective(pluginId), "notifications")) {
        throw new Error("notifications are not granted to this plugin");
      }
      if (!record.notificationsOff === enabled) return false;
      const next: GrantRecord = { ...record };
      if (enabled) delete next.notificationsOff;
      else next.notificationsOff = true;
      records.set(pluginId, next);
      try {
        await persist();
      } catch (error) {
        records.set(pluginId, record);
        throw error;
      }
      await afterCommit?.();
      publish();
      return true;
    },
    holders(exclude) {
      // Session tiers only: a plugin holding just the notifications tier does not count as "holding a session permission" (§17.7, §18.1 H8).
      return current.plugins.flatMap((state) => {
        const granted = state.granted.filter(isSessionGrant);
        return state.pluginId !== exclude && granted.length > 0
          ? [{ pluginId: state.pluginId, name: state.name, granted }]
          : [];
      });
    },
    activationHold: (pluginId) => activations.get(pluginId)?.state,
    async holdActivation(pluginId, version) {
      await ready;
      const previous = activations.get(pluginId);
      activations.set(pluginId, {
        state: "pending",
        ...(version !== undefined ? { version } : {}),
        at: now(),
      });
      try {
        await persist();
      } catch (error) {
        if (previous) activations.set(pluginId, previous);
        else activations.delete(pluginId);
        throw error;
      }
    },
    async decideActivation(pluginId, allow) {
      await ready;
      const previous = activations.get(pluginId);
      if (previous?.state !== "pending") return false;
      if (allow) activations.delete(pluginId);
      else activations.set(pluginId, { ...previous, state: "declined", at: now() });
      try {
        await persist();
      } catch (error) {
        activations.set(pluginId, previous);
        throw error;
      }
      return true;
    },
    async clearActivation(pluginId) {
      await ready;
      const previous = activations.get(pluginId);
      if (!previous) return false;
      activations.delete(pluginId);
      try {
        await persist();
      } catch (error) {
        activations.set(pluginId, previous);
        throw error;
      }
      return true;
    },
    dispose() {
      disposed = true;
      changes.dispose();
    },
  };
}
