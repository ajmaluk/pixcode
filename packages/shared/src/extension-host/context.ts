import type {
  CapabilityContext,
  CapabilityDisposable,
  ExtensionCapabilityTable,
  LocallyWrappedCapabilityId,
} from "#src/extension-host/capabilities.js";
import type { ResolvedScope, ScopeInput, SlotItemPatch } from "#src/extension-host/slots.js";
import type { ViewDefinition, ViewServerFactory } from "#src/extension-host/views.js";

// ExtensionContext (docs/plugins/extension-host.md §7.1, §7.4) is the single definition:
// the extension process runtime pins it with `satisfies ExtensionContext`, and the P3 type package re-exports from here.

export type Disposable = CapabilityDisposable;

/** Arguments passed by host when a command executes; scope is validated and completed by Window Host. */
export interface CommandCall {
  scope: ResolvedScope;
  /**
   * Slot-provided arguments: `composer.mention` passes `{ query }` (§16.6) and expects a candidate array back;
   * `composer.status` clicks pass no arguments and ignore the return value.
   */
  args?: Readonly<Record<string, unknown>>;
}

/** Local portion of `ctx`: executes inside the extension process without going through Window Host. */
export interface ExtensionLocalContext {
  readonly extension: {
    readonly id: string;
    readonly version: string;
    readonly path: string;
    /** Persistent plugin data directory (§18.1 H6): CLI `data/<pluginId>`, created prior to activation and preserved across plugin updates. */
    readonly dataPath: string;
  };
  readonly log: {
    info(...args: unknown[]): void;
    warn(...args: unknown[]): void;
    error(...args: unknown[]): void;
  };
  readonly commands: {
    register(id: string, run: (call: CommandCall) => unknown): Disposable;
  };
  readonly slots: {
    update(itemId: string, patch: SlotItemPatch, scope?: ScopeInput): void;
  };
  readonly views: {
    /** Style 1 passes `ViewDefinition` (host helper); Style 2 passes a factory returning an `McpServer` (§8). */
    register(id: string, view: ViewDefinition | ViewServerFactory): Disposable;
    /** Capability `views.open`: asks Renderer to open the view and awaits ack; throws `not-declared` in-process if `id` is undeclared. */
    open(id: string, scope?: ScopeInput): Promise<void>;
  };
}

/** Local portion plus capabilities derived from the capability table (excluding locally wrapped capabilities; see `LOCALLY_WRAPPED_CAPABILITIES`). */
export type ExtensionContext = ExtensionLocalContext &
  CapabilityContext<Omit<ExtensionCapabilityTable, LocallyWrappedCapabilityId>>;

/** Shape of a plugin's entrypoint module. */
export interface ExtensionModule {
  activate(ctx: ExtensionContext): void | Promise<void>;
  deactivate?(): void | Promise<void>;
}
