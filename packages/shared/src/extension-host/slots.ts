import { z } from "zod";
import { pixcodePluginMentionItemsSchema } from "#src/pixcode-protocol/plugin-host-queries/contract.js";

// Slot catalog and dynamic values (docs/plugins/extension-host.md §6, §16.2, §16.3).
// `EXTENSION_SLOTS` is the single definition of slot IDs: manifest validation, rendering, and docs all read it instead of hardcoding slot IDs elsewhere.

/**
 * What opening an item opens (manifest `slots[...][].target` may have only one of these keys):
 * `view` (extension view), `command` (extension command), `surface` (plugin MCP App surface `ui.surfaces[].id`),
 * or `tool` (plugin MCP server tool). The first two target the extension process.
 */
export const SLOT_TARGET_KINDS = ["view", "command", "surface", "tool"] as const;
export type SlotTargetKind = (typeof SLOT_TARGET_KINDS)[number];

/** Targets inside the extension process: these items become unavailable when the extension process stops (§16.1). */
export function isExtensionTargetKind(kind: SlotTargetKind): kind is "view" | "command" {
  return kind === "view" || kind === "command";
}

/** File extensions for `file.viewer` items: starts with `.`, followed by letters, digits, `.`, `_`, `-` (e.g. `.csv`, `.tar.gz`); case-insensitive. */
export const fileExtensionSchema = z
  .string()
  .regex(/^\.[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/, "a file extension starts with a dot, e.g. .csv");
export const fileExtensionsSchema = z.array(fileExtensionSchema).min(1).max(20);

export interface ExtensionSlotDef {
  /** Target kinds accepted by this slot; items of other kinds are marked unavailable. */
  targets: readonly SlotTargetKind[];
  /** Typical scope of dynamic values, used only for documentation and default rendering; does not restrict `slots.update` scopes. */
  scope: "app" | "workspace" | "session";
  maxItemsPerPlugin: number;
  /**
   * Slot-specific item fields beyond common fields (`fileExtensions` in §16.5). Items still use strict object validation:
   * writing these fields on items in other slots fails as an unknown field.
   */
  itemFields?: z.ZodRawShape;
  /**
   * Return-value schema for `command` targets (§16.3 "Commands can return JSON values"): Window Host validates return values against it.
   * When omitted, command return values are ignored (e.g. `composer.status` clicks).
   */
  commandResult?: z.ZodType;
}

export const EXTENSION_SLOTS = {
  // Composer toolbar, left of the context-usage ring; shown only when `text` is set. Click executes extension command.
  "composer.status": { targets: ["command"], scope: "session", maxItemsPerPlugin: 1 },
  // "Extensions" section on the right-pane "New Tab" start page. Click opens extension view.
  "sidePane.launcher": { targets: ["view"], scope: "workspace", maxItemsPerPlugin: 5 },
  // Left nav after "Plugin Marketplace", one item per plugin (§16.4). Click opens extension view or MCP App surface in the right pane.
  "nav.primary": { targets: ["view", "surface"], scope: "app", maxItemsPerPlugin: 1 },
  // Select viewer by file extension when opening a file (§16.5): extension view tab, or MCP App surface with `open_document`.
  "file.viewer": {
    targets: ["view", "surface"],
    scope: "workspace",
    maxItemsPerPlugin: 5,
    itemFields: { fileExtensions: fileExtensionsSchema },
  },
  // Composer `@` palette, one group per item (§16.6). `command` is an extension command (args `{ query }`, returns candidate array);
  // `tool` is a plugin MCP server tool (CLI `plugins/mentionItems`). Candidate schema is shared with CLI tool results.
  "composer.mention": {
    targets: ["command", "tool"],
    scope: "session",
    maxItemsPerPlugin: 3,
    commandResult: pixcodePluginMentionItemsSchema,
  },
} as const satisfies Record<string, ExtensionSlotDef>;

export type ExtensionSlotId = keyof typeof EXTENSION_SLOTS;
export const EXTENSION_SLOT_IDS = Object.keys(EXTENSION_SLOTS) as ExtensionSlotId[];
export const extensionSlotIdSchema = z.enum(
  EXTENSION_SLOT_IDS as [ExtensionSlotId, ...ExtensionSlotId[]],
);

export function isExtensionSlotId(value: string): value is ExtensionSlotId {
  return Object.hasOwn(EXTENSION_SLOTS, value);
}

/** Max lengths for dynamic values: slots are narrow spaces; longer copy belongs in extension views. */
export const SLOT_TEXT_MAX_LENGTH = 40;
export const SLOT_TOOLTIP_MAX_LENGTH = 200;

/**
 * Unread badge (§18.1 H11): positive integer for unread count, `"dot"` for new content without count. Currently rendered only on `nav.primary`.
 * Cap prevents misuse; UI displays `99+` above 99.
 */
export const SLOT_BADGE_MAX_COUNT = 9999;
export const slotBadgeSchema = z.union([
  z.number().int().min(1).max(SLOT_BADGE_MAX_COUNT),
  z.literal("dot"),
]);
export type SlotBadge = z.infer<typeof slotBadgeSchema>;

export const slotValueSchema = z.strictObject({
  text: z.string().max(SLOT_TEXT_MAX_LENGTH).optional(),
  tooltip: z.string().max(SLOT_TOOLTIP_MAX_LENGTH).optional(),
  visible: z.boolean().optional(),
  badge: slotBadgeSchema.optional(),
});
export type SlotValue = z.infer<typeof slotValueSchema>;

/** Patch for `slots.update`: `null` clears that field. */
export const slotItemPatchSchema = z.strictObject({
  text: z.string().max(SLOT_TEXT_MAX_LENGTH).nullable().optional(),
  tooltip: z.string().max(SLOT_TOOLTIP_MAX_LENGTH).nullable().optional(),
  visible: z.boolean().nullable().optional(),
  badge: slotBadgeSchema.nullable().optional(),
});
export type SlotItemPatch = z.infer<typeof slotItemPatchSchema>;

const SLOT_VALUE_FIELDS = ["text", "tooltip", "visible", "badge"] as const;

/** Merges a patch into the current value for a scope; returns `null` when empty (deletes that scope's value). */
export function applySlotPatch(
  current: SlotValue | undefined,
  patch: SlotItemPatch,
): SlotValue | null {
  const next: Record<string, unknown> = { ...current };
  for (const field of SLOT_VALUE_FIELDS) {
    if (!(field in patch)) continue;
    const value = patch[field];
    if (value === null || value === undefined) delete next[field];
    else next[field] = value;
  }
  return Object.keys(next).length > 0 ? (next as SlotValue) : null;
}

// -- Scope --

export const workspaceRefSchema = z.strictObject({
  workspacePath: z.string().min(1),
  workspaceIdentity: z.string().min(1).optional(),
});
export type WorkspaceRef = z.infer<typeof workspaceRefSchema>;

const sessionIdSchema = z.string().min(1).max(200);

/** Scope passed by extension. Passing `sessionId` is enough; host fills workspace. Defaults to `"app"` when omitted. */
export const scopeInputSchema = z.union([
  z.literal("app"),
  z.strictObject({ workspace: workspaceRefSchema }),
  z.strictObject({ sessionId: sessionIdSchema }),
]);
export type ScopeInput = z.infer<typeof scopeInputSchema>;

/** Scope passed from host to extension (command calls, view instances, events) is always resolved. */
export const resolvedScopeSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("app") }),
  z.strictObject({ kind: z.literal("workspace"), workspace: workspaceRefSchema }),
  z.strictObject({
    kind: z.literal("session"),
    workspace: workspaceRefSchema,
    sessionId: sessionIdSchema,
  }),
]);
export type ResolvedScope = z.infer<typeof resolvedScopeSchema>;

/** Storage key for dynamic values: `app`, `ws:<workspaceKey>`, `session:<sessionId>`. */
export type SlotScopeKey = "app" | `ws:${string}` | `session:${string}`;

export function workspaceScopeKey(workspace: WorkspaceRef): `ws:${string}` {
  // Same rule as `resolveWorkspaceKey`: prefer identity, fall back to path.
  return `ws:${workspace.workspaceIdentity?.trim() || workspace.workspacePath}`;
}

export function slotScopeKey(scope: ScopeInput | ResolvedScope | undefined): SlotScopeKey {
  if (scope === undefined || scope === "app") return "app";
  if ("kind" in scope) {
    if (scope.kind === "app") return "app";
    if (scope.kind === "workspace") return workspaceScopeKey(scope.workspace);
    return `session:${scope.sessionId}`;
  }
  if ("sessionId" in scope) return `session:${scope.sessionId}`;
  return workspaceScopeKey(scope.workspace);
}

/**
 * Field-by-field merge at render time: priority `session > workspace > app`.
 * `keys` are given from lowest to highest; missing scopes are skipped.
 */
export function mergeSlotValues(
  values: Readonly<Record<string, SlotValue>> | undefined,
  keys: readonly SlotScopeKey[],
): SlotValue {
  const merged: SlotValue = {};
  if (!values) return merged;
  for (const key of keys) {
    const value = values[key];
    if (!value) continue;
    for (const field of SLOT_VALUE_FIELDS) {
      if (value[field] !== undefined) (merged as Record<string, unknown>)[field] = value[field];
    }
  }
  return merged;
}
