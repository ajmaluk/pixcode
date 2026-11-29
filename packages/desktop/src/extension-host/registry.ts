import { mkdir } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  ExtensionError,
  applySlotPatch,
  extensionGlobalId,
  type CommandCall,
  type ContributionMessage,
  type CommandInvocation,
  type ContributionSnapshot,
  type ExtensionDeclaration,
  type ExtensionDeclarations,
  type ExtensionModule,
  type ExtensionRunState,
  type OpenViewInput,
  type OpenViewResult,
  type SlotItemPatch,
  type SlotScopeKey,
  type SlotValue,
  type ViewDefinition,
  type ViewServerFactory,
} from "@pixcode/shared/extension-host";
import type { CapabilityClient } from "#src/extension-host/capabilityClient.js";
import type { ViewHost } from "#src/extension-host/viewHost.js";
import {
  createExtensionContext,
  type ExtensionContextHandle,
} from "#src/extension-host/extensionContext.js";
import {
  hostLog,
  registerPluginRoot,
  runAsPlugin,
  unregisterPluginRoot,
} from "#src/extension-host/runtime.js";

// Extension registry: The sole owner of the contribution table (docs/plugins/extension-host.md §3.4, §6, §12.2, §13, §16.1).
// The contribution table only has running status and slot dynamic values: status changes push the entire snapshot; slots.update pushes increments; both share rev, which increases monotonically in each generation.
// Static declarations belong to Window Host: this process does not read plugin.json and only accepts extended declarations verified by Window Host.

const ACTIVATION_TIMEOUT_MS = 10_000;

interface ExtensionRecord {
  decl: ExtensionDeclaration;
  /** Statement change judgment: the entire statement. The setting value is not in the declaration (read by the ability settings.*), and the setting change does not restart the extension. */
  declKey: string;
  activationEvents: Set<string>;
  state: ExtensionRunState;
  reason?: string;
  activation: Promise<void> | null;
  context: ExtensionContextHandle | null;
  module: ExtensionModule | null;
  commands: Map<string, (call: CommandCall) => unknown>;
  views: Map<string, ViewDefinition | ViewServerFactory>;
  /** The global id of the entry declared by this extension. */
  itemIds: Set<string>;
}

/** Registration during activation is cached first and takes effect after successful return. */
interface ActivationTransaction {
  commands: Map<string, (call: CommandCall) => unknown>;
  views: Map<string, ViewDefinition | ViewServerFactory>;
  values: Map<string, Map<SlotScopeKey, SlotValue | null>>;
}

function declarationKey(decl: ExtensionDeclaration): string {
  return JSON.stringify(decl);
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolvePromise(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Plug-in data directory (docs/plugins/extension-host.md §18.1 H6): It is created before activation. The directory already exists when the extension is obtained.
 * The absence of it in the declaration indicates that plugins/list comes from an old CLI that does not report dataPath. The error only contains error code: the path is in the user directory.
 */
async function ensureDataPath(dataPath: string | undefined): Promise<void> {
  if (!dataPath) throw new Error("the agent did not report the plugin data path; update PixCode");
  try {
    await mkdir(dataPath, { recursive: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | null)?.code;
    throw new Error(`could not create the plugin data directory (${code ?? "error"})`);
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class ExtensionRegistry {
  private readonly records = new Map<string, ExtensionRecord>();
  /** Plug-ins that have failed to be activated within the extension process: will no longer be activated (§12.2). */
  private readonly failedReasons = new Map<string, string>();
  private readonly values = new Map<string, Map<SlotScopeKey, SlotValue>>();
  private readonly listeners = new Set<(message: ContributionMessage) => void>();
  private rev = 0;
  private inventoryChain: Promise<void> = Promise.resolve();
  private restartRequested = false;

  constructor(
    private readonly gen: number,
    private readonly capabilities: CapabilityClient,
    private readonly views: ViewHost,
    private readonly requestRestart: (reason: string) => void,
  ) {}

  onMessage(listener: (message: ContributionMessage) => void): { dispose(): void } {
    this.listeners.add(listener);
    return { dispose: () => this.listeners.delete(listener) };
  }

  /** Current snapshot (does not increment rev): The newly connected party receives this copy first. */
  snapshot(): ContributionSnapshot {
    const values: ContributionSnapshot["values"] = {};
    for (const [itemId, byScope] of this.values) values[itemId] = Object.fromEntries(byScope);
    return {
      kind: "snapshot",
      gen: this.gen,
      rev: this.rev,
      extensions: [...this.records.values()].map((record) => ({
        pluginId: record.decl.pluginId,
        state: record.state,
        ...(record.reason ? { reason: record.reason } : {}),
      })),
      values,
    };
  }

  setDeclarations(declarations: ExtensionDeclarations): Promise<void> {
    // Statement pushes may arrive consecutively; serial processing avoids two comparisons being interleaved.
    const run = this.inventoryChain.then(() => this.applyDeclarations(declarations));
    this.inventoryChain = run.catch(() => {});
    return run;
  }

  /**
   * Execute the command and return its return value (§16.3): brought back to the Window Host as JSON, which verifies it against the slot's schema.
   * Return values ​​that cannot be serialized (cyclic references, BigInt, etc.) are treated as undefined, and a warn is recorded:
   * Otherwise, the RPC return packet serialization fails, the entire call fails, and even the click of composer.status will report an error.
   */
  async executeCommand(input: CommandInvocation): Promise<unknown> {
    const { record, localId } = this.findByGlobalId(input.commandId);
    if (!record?.decl.commands.includes(localId)) {
      throw new ExtensionError("not-declared", `command is not declared: ${input.commandId}`);
    }
    await this.ensureActive(record, `onCommand:${localId}`);
    const run = record.commands.get(localId);
    if (!run) {
      throw new ExtensionError(
        "internal",
        `command is declared but not registered: ${input.commandId}`,
      );
    }
    const pluginId = record.decl.pluginId;
    // The call with parameters is a slot query (composer.mention is once for each key press). According to the root rule, info will not be recorded; clicks will still record one.
    if (!input.args) {
      hostLog("info", `run command ${input.commandId} scope=${input.scope.kind}`, pluginId);
    }
    let result: unknown;
    try {
      result = await runAsPlugin(pluginId, () =>
        run({ scope: input.scope, ...(input.args ? { args: input.args } : {}) }),
      );
    } catch (error) {
      hostLog("error", `command ${input.commandId} failed: ${describe(error)}`, pluginId);
      throw new ExtensionError("internal", `command failed: ${input.commandId}`);
    }
    if (result === undefined) return undefined;
    try {
      return JSON.parse(JSON.stringify(result)) as unknown;
    } catch (error) {
      hostLog(
        "warn",
        `command ${input.commandId} returned a value that is not JSON: ${describe(error)}`,
        pluginId,
      );
      return undefined;
    }
  }

  /**
   * Opening a view instance (§8): Press onView to activate the extension for the first time; the view must have been registered during activation.
   * Subsequent page requests and closures are handled by ViewHost by instance id.
   */
  async openView(input: OpenViewInput): Promise<OpenViewResult> {
    const { record, localId } = this.findByGlobalId(input.viewId);
    if (!record?.decl.views.includes(localId)) {
      throw new ExtensionError("not-declared", `view is not declared: ${input.viewId}`);
    }
    await this.ensureActive(record, `onView:${localId}`);
    const view = record.views.get(localId);
    if (!view) {
      throw new ExtensionError("internal", `view is declared but not registered: ${input.viewId}`);
    }
    return this.views.open({
      instanceId: input.instanceId,
      pluginId: record.decl.pluginId,
      viewId: localId,
      rootPath: record.decl.rootPath,
      scope: input.scope,
      ...(input.input ? { input: input.input } : {}),
      view,
    });
  }

  /** Exit and scheduled restart: All extended deactivates share a time budget. */
  async deactivateAll(budgetMs: number): Promise<void> {
    const records = [...this.records.values()];
    await Promise.race([
      Promise.allSettled(records.map((record) => this.deactivate(record, "host dispose"))),
      new Promise((resolveTimer) => setTimeout(resolveTimer, budgetMs)),
    ]);
  }

  /** Global id `<pluginId>/<localId>` → the extension and local id. Plugin IDs can contain any characters except `/`. */
  private findByGlobalId(globalId: string): { record?: ExtensionRecord; localId: string } {
    const record = [...this.records.values()].find((item) =>
      globalId.startsWith(`${item.decl.pluginId}/`),
    );
    return { record, localId: record ? globalId.slice(record.decl.pluginId.length + 1) : "" };
  }

  /** Activate according to the activation event (when resolved), or wait for the activation in progress to end; it must be active afterwards. */
  private async ensureActive(record: ExtensionRecord, event: string): Promise<void> {
    if (record.state === "resolved") await this.activate(record, event);
    else if (record.activation) await record.activation;
    if (record.state !== "active") {
      throw new ExtensionError("internal", `extension ${record.decl.pluginId} is ${record.state}`);
    }
  }

  private async applyDeclarations(declarations: ExtensionDeclarations): Promise<void> {
    let changed = false;
    const seen = new Set<string>();
    const toActivate: ExtensionRecord[] = [];
    for (const decl of declarations.plugins) {
      const { pluginId } = decl;
      seen.add(pluginId);
      const declKey = declarationKey(decl);
      const existing = this.records.get(pluginId);
      if (existing && existing.declKey === declKey) {
        existing.decl = decl;
        continue;
      }
      if (existing && existing.module) {
        // Node cannot unload a loaded module: the declaration of the activated extension has changed, requesting a Main plan restart.
        if (!this.restartRequested) {
          this.restartRequested = true;
          hostLog(
            "info",
            "declaration of an activated extension changed; requesting planned restart",
            pluginId,
          );
          this.requestRestart(`manifest changed: ${pluginId}`);
        }
        continue;
      }
      if (existing) await this.remove(existing, "manifest changed");
      const record = this.createRecord(decl, declKey);
      this.records.set(pluginId, record);
      registerPluginRoot(decl.rootPath, pluginId);
      changed = true;
      hostLog(
        record.state === "resolved" ? "info" : "warn",
        `extension ${record.state}${record.reason ? `: ${record.reason}` : ""}`,
        pluginId,
      );
      if (record.state === "resolved" && record.activationEvents.has("onAvailable")) {
        toActivate.push(record);
      }
    }
    for (const record of this.records.values()) {
      if (seen.has(record.decl.pluginId)) continue;
      await this.remove(record, "plugin disabled, removed or no longer a valid extension");
      changed = true;
    }
    if (changed) this.pushSnapshot("declarations");
    for (const record of toActivate) void this.activate(record, "onAvailable").catch(() => {});
  }

  private createRecord(decl: ExtensionDeclaration, declKey: string): ExtensionRecord {
    const failedReason = this.failedReasons.get(decl.pluginId);
    return {
      decl,
      declKey,
      activationEvents: new Set(decl.activationEvents),
      state: failedReason ? "failed" : "resolved",
      ...(failedReason ? { reason: failedReason } : {}),
      activation: null,
      context: null,
      module: null,
      commands: new Map(),
      views: new Map(),
      itemIds: new Set(decl.slotItems.map((id) => extensionGlobalId(decl.pluginId, id))),
    };
  }

  private activate(record: ExtensionRecord, event: string): Promise<void> {
    if (record.activation) return record.activation;
    if (record.state !== "resolved") return Promise.resolve();
    const main = record.decl.main;
    if (!main) return Promise.resolve();
    const activation = this.runActivation(record, main, event);
    record.activation = activation;
    return activation;
  }

  private async runActivation(record: ExtensionRecord, main: string, event: string): Promise<void> {
    const { pluginId, rootPath } = record.decl;
    record.state = "activating";
    this.pushSnapshot(`activating ${pluginId}`);
    hostLog("info", `activating (${event})`, pluginId);
    const startedAt = Date.now();
    const tx: ActivationTransaction = { commands: new Map(), views: new Map(), values: new Map() };
    const handle = createExtensionContext(
      {
        pluginId,
        version: record.decl.version ?? "0.0.0",
        rootPath,
        dataPath: record.decl.dataPath ?? "",
        isCommandDeclared: (id) => record.decl.commands.includes(id),
        isSlotItemDeclared: (id) => record.itemIds.has(extensionGlobalId(pluginId, id)),
        isViewDeclared: (id) => record.decl.views.includes(id),
        registerView: (id, view) => {
          const target = record.state === "active" ? record.views : tx.views;
          target.set(id, view);
          return () => {
            if (record.views.get(id) === view) record.views.delete(id);
            if (tx.views.get(id) === view) tx.views.delete(id);
          };
        },
        registerCommand: (id, run) => {
          const target = record.state === "active" ? record.commands : tx.commands;
          target.set(id, run);
          return () => {
            if (record.commands.get(id) === run) record.commands.delete(id);
            if (tx.commands.get(id) === run) tx.commands.delete(id);
          };
        },
        updateSlot: (id, patch, scopeKey) => {
          const itemId = extensionGlobalId(pluginId, id);
          if (record.state === "active") this.updateValue(itemId, patch, scopeKey);
          else {
            const byScope = tx.values.get(itemId) ?? new Map<SlotScopeKey, SlotValue | null>();
            const current = byScope.has(scopeKey)
              ? (byScope.get(scopeKey) ?? undefined)
              : this.values.get(itemId)?.get(scopeKey);
            byScope.set(scopeKey, applySlotPatch(current, patch));
            tx.values.set(itemId, byScope);
          }
        },
      },
      this.capabilities,
    );
    record.context = handle;
    try {
      await ensureDataPath(record.decl.dataPath);
      const entry = resolve(rootPath, main);
      const rel = relative(rootPath, entry);
      if (rel.startsWith("..") || isAbsolute(rel))
        throw new Error("main resolves outside the plugin root");
      const loaded = (await runAsPlugin(pluginId, () => import(pathToFileURL(entry).href))) as
        | Partial<ExtensionModule>
        | { default?: Partial<ExtensionModule> };
      const module = (
        typeof (loaded as Partial<ExtensionModule>).activate === "function"
          ? loaded
          : (loaded as { default?: Partial<ExtensionModule> }).default
      ) as Partial<ExtensionModule> | undefined;
      if (!module || typeof module.activate !== "function") {
        throw new Error("entry does not export activate()");
      }
      record.module = module as ExtensionModule;
      await withTimeout(
        Promise.resolve(runAsPlugin(pluginId, () => module.activate!(handle.ctx))),
        ACTIVATION_TIMEOUT_MS,
        `activate() did not finish within ${ACTIVATION_TIMEOUT_MS / 1000}s`,
      );
      if (record.context !== handle) return; // Removed during activation
      // Commit the transaction: the registration takes effect together with the dynamic value, and then pushes a snapshot.
      for (const [id, run] of tx.commands) record.commands.set(id, run);
      for (const [id, view] of tx.views) record.views.set(id, view);
      for (const [itemId, byScope] of tx.values) {
        for (const [scopeKey, value] of byScope) this.setValue(itemId, scopeKey, value);
      }
      record.state = "active";
      record.activation = null;
      hostLog("info", `activated in ${Date.now() - startedAt}ms`, pluginId);
      this.pushSnapshot(`activated ${pluginId}`);
    } catch (error) {
      handle.dispose();
      if (record.context !== handle) return;
      record.context = null;
      record.commands.clear();
      record.views.clear();
      record.state = "failed";
      record.reason = describe(error);
      record.activation = null;
      this.failedReasons.set(pluginId, record.reason);
      this.clearValues(record);
      hostLog("error", `activation failed: ${record.reason}`, pluginId);
      this.pushSnapshot(`failed ${pluginId}`);
    }
  }

  private async deactivate(record: ExtensionRecord, reason: string): Promise<void> {
    const handle = record.context;
    record.context = null;
    const module = record.module;
    if (module?.deactivate && record.state === "active") {
      try {
        await runAsPlugin(record.decl.pluginId, () => module.deactivate!());
      } catch (error) {
        hostLog("warn", `deactivate failed: ${describe(error)}`, record.decl.pluginId);
      }
    }
    handle?.dispose();
    record.commands.clear();
    record.views.clear();
    await this.views.closePlugin(record.decl.pluginId);
    this.clearValues(record);
    if (handle) hostLog("info", `deactivated (${reason})`, record.decl.pluginId);
  }

  private async remove(record: ExtensionRecord, reason: string): Promise<void> {
    this.records.delete(record.decl.pluginId);
    unregisterPluginRoot(record.decl.rootPath);
    await this.deactivate(record, reason);
  }

  private clearValues(record: ExtensionRecord): void {
    for (const itemId of record.itemIds) this.values.delete(itemId);
  }

  private setValue(itemId: string, scopeKey: SlotScopeKey, value: SlotValue | null): void {
    const byScope = this.values.get(itemId) ?? new Map<SlotScopeKey, SlotValue>();
    if (value) byScope.set(scopeKey, value);
    else byScope.delete(scopeKey);
    if (byScope.size > 0) this.values.set(itemId, byScope);
    else this.values.delete(itemId);
  }

  private updateValue(itemId: string, patch: SlotItemPatch, scopeKey: SlotScopeKey): void {
    const value = applySlotPatch(this.values.get(itemId)?.get(scopeKey), patch);
    this.setValue(itemId, scopeKey, value);
    this.rev += 1;
    this.emit({ kind: "delta", gen: this.gen, rev: this.rev, itemId, scopeKey, value });
  }

  private pushSnapshot(reason: string): void {
    this.rev += 1;
    const snapshot = this.snapshot();
    hostLog(
      "info",
      `contributions snapshot gen=${snapshot.gen} rev=${snapshot.rev} extensions=${snapshot.extensions.length} (${reason})`,
    );
    this.emit(snapshot);
  }

  private emit(message: ContributionMessage): void {
    for (const listener of this.listeners) listener(message);
  }
}
