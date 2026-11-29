import { z } from "zod";
import {
  EXTENSION_API_VERSION,
  extensionGlobalId,
  extensionIconNameSchema,
  extensionLocalIdSchema,
  extensionViewScopeSchema,
  localizedTextSchema,
  resolveActivationEvents,
  validateExtensionManifest,
  type ExtensionManifest,
} from "#src/extension-host/manifest.js";
import {
  manifestIssueSchema,
  parseManifestSlots,
  type ManifestIssue,
  type ParsedSlotItem,
} from "#src/extension-host/manifestSlots.js";
import { SLOT_TARGET_KINDS, extensionSlotIdSchema } from "#src/extension-host/slots.js";
import {
  extensionActivationHoldSchema,
  extensionGrantSchema,
  extensionProtocolsSchema,
  normalizeGrants,
} from "#src/extension-host/grants.js";

// Static table (docs/plugins/extension-host.md §16.1): static manifest declarations whose sole owner is Window Host's
// `extensions-service`. Window Host reads each plugin's `plugin.json` and validates/generates via these pure helpers:
// - Static table: pushed as a whole to Renderer (with `rev`). Includes all plugins, even those without an `extension` key.
// - Extension declarations: includes only valid, compatible `extension` entries, pushed to the extension process (which never reads `plugin.json`).
// Run states (`activating` / `active` / `failed`) and dynamic slot values remain owned by the extension process (`contributions.ts`).

/** `plugin.json` candidate locations, matching CLI plugin discovery priority (`adapters/plugins/index.ts` manifest directory convention). */
export const PLUGIN_MANIFEST_CANDIDATES = [
  [".pixcode-plugin", "plugin.json"],
  [".claude-plugin", "plugin.json"],
  [".codex-plugin", "plugin.json"],
] as const;

const pluginIdSchema = z.string().min(1);

/** Extension command (global ID `<pluginId>/<commandId>`). */
export const staticCommandSchema = z.strictObject({
  id: z.string().min(1),
  pluginId: pluginIdSchema,
  title: localizedTextSchema,
});
export type StaticCommand = z.infer<typeof staticCommandSchema>;

/** Extension view (global ID `<pluginId>/<viewId>`). */
export const staticViewSchema = z.strictObject({
  id: z.string().min(1),
  pluginId: pluginIdSchema,
  title: localizedTextSchema,
  icon: extensionIconNameSchema.optional(),
  /** `"app"`: instance is not recreated when sidebar target session/workspace changes (§18.1 H5); omitted follows sidebar target. */
  scope: extensionViewScopeSchema.optional(),
});
export type StaticView = z.infer<typeof staticViewSchema>;

/** Manifest status of the `extension` key. `invalid` carries field path; `incompatible` carries required API version. */
export const staticExtensionSchema = z.discriminatedUnion("state", [
  z.strictObject({
    state: z.literal("ok"),
    main: z.string().optional(),
    /** Explicitly declared union activation events automatically derived from commands and views. */
    activationEvents: z.array(z.string()),
    commands: z.array(staticCommandSchema),
    views: z.array(staticViewSchema),
    /** Manifest-declared grants with subsumed grants stripped (`write` subsumes `read`, §17.7). Read by both capability gateway and grant UI. */
    grants: z.array(extensionGrantSchema),
    /** Manifest-declared protocol versions; empty object if undeclared (§17.6). */
    protocols: extensionProtocolsSchema,
  }),
  z.strictObject({ state: z.literal("invalid"), path: z.string(), reason: z.string() }),
  z.strictObject({ state: z.literal("incompatible"), required: z.string(), reason: z.string() }),
]);
export type StaticExtension = z.infer<typeof staticExtensionSchema>;

/**
 * Target opened by an item. `id`: `view` and `command` use global IDs (`<pluginId>/<localId>`);
 * `surface` uses `ui.surfaces[].id`; `tool` uses the plugin MCP server's tool name.
 */
export const staticSlotTargetSchema = z.strictObject({
  kind: z.enum(SLOT_TARGET_KINDS),
  id: z.string().min(1),
});
export type StaticSlotTarget = z.infer<typeof staticSlotTargetSchema>;

/** Usable slot items (unusable items appear only in the plugin's `problems`). */
export const staticSlotItemSchema = z.strictObject({
  /** Global item ID: `<pluginId>/<itemId>`. */
  id: z.string().min(1),
  pluginId: pluginIdSchema,
  slot: extensionSlotIdSchema,
  order: z.number().int(),
  icon: extensionIconNameSchema.optional(),
  title: localizedTextSchema.optional(),
  target: staticSlotTargetSchema,
  /** Present only on `file.viewer` items: lowercased, deduplicated file extensions (§16.5). */
  fileExtensions: z.array(z.string().min(2)).optional(),
});
export type StaticSlotItem = z.infer<typeof staticSlotItemSchema>;

export const staticPluginSchema = z.strictObject({
  pluginId: pluginIdSchema,
  name: z.string().min(1),
  version: z.string().optional(),
  /** Manifest's `extension` key; `null` when absent. */
  extension: staticExtensionSchema.nullable(),
  /**
   * Confirmation hold after marketplace install (§17.7, P3b): `pending` awaits user confirmation, `declined` means user chose not to activate.
   * Neither is sent in extension declarations, and Renderer hides their view/command items. Absent means normal activation.
   */
  activation: extensionActivationHoldSchema.optional(),
  slotItems: z.array(staticSlotItemSchema),
  /** Unusable items and unreadable manifests, each with field path. Affects only the specific item while the rest of the plugin works normally. */
  problems: z.array(manifestIssueSchema),
  /** Ignored parts (unknown slot IDs, forward-compatible), diagnostic only. */
  ignored: z.array(manifestIssueSchema),
});
export type StaticPlugin = z.infer<typeof staticPluginSchema>;

/** Full static table: `rev` monotonically increases within a Window Host; receivers replace wholesale. */
export const extensionStaticTableSchema = z.strictObject({
  rev: z.number().int().nonnegative(),
  plugins: z.array(staticPluginSchema),
});
export type ExtensionStaticTable = z.infer<typeof extensionStaticTableSchema>;

/** Single extension handed by Window Host to the extension process: only valid, compatible `extension` entries (§16.1). */
export const extensionDeclarationSchema = z.strictObject({
  pluginId: pluginIdSchema,
  version: z.string().optional(),
  rootPath: z.string().min(1),
  /** Persistent plugin data directory (§18.1 H6) from CLI `plugins/list`; omitted by legacy CLIs, causing extension activation to fail. */
  dataPath: z.string().min(1).optional(),
  main: z.string().optional(),
  activationEvents: z.array(z.string()),
  /** Declared local command/view IDs: `ctx.commands.register` / `ctx.views.register` accept only these. */
  commands: z.array(extensionLocalIdSchema),
  views: z.array(extensionLocalIdSchema),
  /** Local slot item IDs available to this plugin: `ctx.slots.update` accepts only these. */
  slotItems: z.array(extensionLocalIdSchema),
});
export type ExtensionDeclaration = z.infer<typeof extensionDeclarationSchema>;

export const extensionDeclarationsSchema = z.strictObject({
  plugins: z.array(extensionDeclarationSchema),
});
export type ExtensionDeclarations = z.infer<typeof extensionDeclarationsSchema>;

/** Result of Window Host reading `plugin.json`. `missing`: no manifest found at any candidate location (plugins may omit `plugin.json`). */
export type PluginManifestRead =
  | { status: "missing" }
  | { status: "unreadable"; path: string; reason: string }
  | { status: "ok"; manifest: unknown };

export interface PluginManifestSource {
  pluginId: string;
  name: string;
  version?: string;
  rootPath: string;
  dataPath?: string;
}

export interface ResolvedPluginManifest {
  entry: StaticPlugin;
  /** Valid, compatible extension declaration; `null` when `extension` key is absent, invalid, or incompatible. */
  declaration: ExtensionDeclaration | null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Views/commands referenced by items must be declared in a valid, compatible `extension`; otherwise only that item becomes unavailable. */
function checkExtensionTarget(
  parsed: ParsedSlotItem,
  extension: StaticExtension | null,
  manifest: ExtensionManifest | null,
): ManifestIssue | null {
  const { kind, id } = parsed.target;
  if (kind !== "view" && kind !== "command") return null;
  const path = `${parsed.path}.target.${kind}`;
  if (!extension) return { path, reason: `the plugin has no extension for this ${kind}` };
  if (extension.state !== "ok") return { path, reason: `the extension is ${extension.state}` };
  const declared =
    kind === "view"
      ? (manifest?.contributes?.views ?? []).some((view) => view.id === id)
      : (manifest?.contributes?.commands ?? []).some((command) => command.id === id);
  return declared ? null : { path, reason: `${kind} is not declared: ${id}` };
}

/** Validates a plugin manifest and produces its static table entry and optional extension declaration. Pure function, no I/O. */
export function resolvePluginManifest(
  source: PluginManifestSource,
  read: PluginManifestRead,
  hostVersion: string = EXTENSION_API_VERSION,
): ResolvedPluginManifest {
  const { pluginId } = source;
  const entry: StaticPlugin = {
    pluginId,
    name: source.name,
    ...(source.version ? { version: source.version } : {}),
    extension: null,
    slotItems: [],
    problems: [],
    ignored: [],
  };
  if (read.status === "missing") return { entry, declaration: null };
  if (read.status === "unreadable") {
    entry.problems.push({ path: read.path, reason: read.reason });
    return { entry, declaration: null };
  }
  const raw = read.manifest;
  if (!isPlainObject(raw)) {
    entry.problems.push({ path: "plugin.json", reason: "plugin.json must be a JSON object" });
    return { entry, declaration: null };
  }

  let manifest: ExtensionManifest | null = null;
  if ("extension" in raw) {
    const validation = validateExtensionManifest(raw.extension, hostVersion);
    if (validation.status === "ok") {
      manifest = validation.manifest;
      entry.extension = {
        state: "ok",
        ...(manifest.main ? { main: manifest.main } : {}),
        activationEvents: [...resolveActivationEvents(manifest)],
        commands: (manifest.contributes?.commands ?? []).map((command) => ({
          id: extensionGlobalId(pluginId, command.id),
          pluginId,
          title: command.title,
        })),
        views: (manifest.contributes?.views ?? []).map((view) => ({
          id: extensionGlobalId(pluginId, view.id),
          pluginId,
          title: view.title,
          ...(view.icon ? { icon: view.icon } : {}),
          ...(view.scope ? { scope: view.scope } : {}),
        })),
        grants: normalizeGrants(manifest.grants ?? []),
        protocols: manifest.protocols ?? {},
      };
    } else if (validation.status === "invalid") {
      entry.extension = { state: "invalid", path: validation.path, reason: validation.reason };
    } else {
      entry.extension = {
        state: "incompatible",
        required: validation.required,
        reason: validation.reason,
      };
    }
  }

  const slots = parseManifestSlots(raw.slots);
  entry.problems.push(...slots.problems);
  entry.ignored.push(...slots.ignored);
  const usableItemIds: string[] = [];
  for (const parsed of slots.items) {
    const problem = checkExtensionTarget(parsed, entry.extension, manifest);
    if (problem) {
      entry.problems.push(problem);
      continue;
    }
    const { item, target } = parsed;
    usableItemIds.push(item.id);
    entry.slotItems.push({
      id: extensionGlobalId(pluginId, item.id),
      pluginId,
      slot: parsed.slot,
      order: item.order ?? 0,
      ...(item.icon ? { icon: item.icon } : {}),
      ...(item.title ? { title: item.title } : {}),
      // Extensions are case-insensitive: normalize to lowercase in the static table so Renderer only does a single lowercase lookup.
      ...(item.fileExtensions
        ? {
            fileExtensions: [
              ...new Set(item.fileExtensions.map((extension) => extension.toLowerCase())),
            ],
          }
        : {}),
      target: {
        kind: target.kind,
        id:
          target.kind === "view" || target.kind === "command"
            ? extensionGlobalId(pluginId, target.id)
            : target.id,
      },
    });
  }

  if (!manifest || entry.extension?.state !== "ok") return { entry, declaration: null };
  return {
    entry,
    declaration: {
      pluginId,
      ...(source.version ? { version: source.version } : {}),
      rootPath: source.rootPath,
      ...(source.dataPath ? { dataPath: source.dataPath } : {}),
      ...(manifest.main ? { main: manifest.main } : {}),
      activationEvents: entry.extension.activationEvents,
      commands: (manifest.contributes?.commands ?? []).map((command) => command.id),
      views: (manifest.contributes?.views ?? []).map((view) => view.id),
      slotItems: usableItemIds,
    },
  };
}

/** Finds an extension view by global ID (only within valid, compatible extensions). */
export function findStaticView(
  table: ExtensionStaticTable | null,
  viewId: string,
): StaticView | undefined {
  for (const plugin of table?.plugins ?? []) {
    if (plugin.extension?.state !== "ok") continue;
    const view = plugin.extension.views.find((candidate) => candidate.id === viewId);
    if (view) return view;
  }
  return undefined;
}
