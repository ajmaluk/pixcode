import { z } from "zod";
import {
  extensionIconNameSchema,
  extensionLocalIdSchema,
  firstManifestIssue,
  formatManifestPath,
  localizedTextSchema,
} from "#src/extension-host/manifest.js";
import {
  EXTENSION_SLOTS,
  isExtensionSlotId,
  type ExtensionSlotDef,
  type ExtensionSlotId,
  type SlotTargetKind,
} from "#src/extension-host/slots.js";

// Top-level manifest `slots` (docs/plugins/extension-host.md §16.2): entry items grouped by slot ID,
// written identically for plugins with extensions and MCP-App-only plugins. Fault tolerance rules:
// - Unknown slot ID: ignore and record a diagnostic (forward-compatible) without affecting other plugin parts.
// - Unknown item field, exceeding per-plugin cap, or target disallowed by slot: only that item becomes unavailable, with field path.
// Whether view/command targets are available depends on the `extension` key and is checked by `staticTable.ts`.

/** MCP App surface ID (`ui.surfaces[].id`) and MCP tool name: length-limited only; format is defined by their respective sources. */
const externalTargetIdSchema = z.string().min(1).max(128);

/** `target` may contain only one key (§16.2). */
export const manifestSlotTargetSchema = z
  .strictObject({
    view: extensionLocalIdSchema.optional(),
    command: extensionLocalIdSchema.optional(),
    surface: externalTargetIdSchema.optional(),
    tool: externalTargetIdSchema.optional(),
  })
  .refine(
    (target) => Object.keys(target).length === 1,
    "target must have exactly one of view, command, surface, tool",
  );

export type ManifestSlotTarget = z.infer<typeof manifestSlotTargetSchema>;

export const manifestSlotItemSchema = z.strictObject({
  id: extensionLocalIdSchema,
  target: manifestSlotTargetSchema,
  title: localizedTextSchema.optional(),
  icon: extensionIconNameSchema.optional(),
  order: z.number().int().min(-1000).max(1000).optional(),
});
/** Common fields plus slot-specific fields (`itemFields`, e.g. `fileExtensions` for `file.viewer`). */
export type ManifestSlotItem = z.infer<typeof manifestSlotItemSchema> & {
  fileExtensions?: string[];
};

/**
 * Shape of top-level manifest `slots` (type package §17.9): slot ID -> item array. Parsing records only diagnostics for unknown slot IDs;
 * only known slots are listed here for plugin authors writing manifests.
 */
export type ManifestSlots = { readonly [K in ExtensionSlotId]?: readonly ManifestSlotItem[] };

/** Manifest issue: field path + reason. */
export const manifestIssueSchema = z.strictObject({ path: z.string(), reason: z.string() });
export type ManifestIssue = z.infer<typeof manifestIssueSchema>;

export interface ParsedSlotItem {
  slot: ExtensionSlotId;
  /** Item field path, e.g. `slots["composer.status"][0]`. */
  path: string;
  item: ManifestSlotItem;
  /** `id` is the raw value from manifest (`view` and `command` are local IDs). */
  target: { kind: SlotTargetKind; id: string };
}

export interface ParsedSlots {
  items: ParsedSlotItem[];
  /** Unavailable items, each with its field path. */
  problems: ManifestIssue[];
  /** Ignored parts (unknown slot IDs), diagnostic only. */
  ignored: ManifestIssue[];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function targetOf(item: ManifestSlotItem): { kind: SlotTargetKind; id: string } {
  const [kind, id] = Object.entries(item.target)[0] as [SlotTargetKind, string];
  return { kind, id };
}

/** Parses top-level manifest `slots`. `raw` is the raw `slots` value from `plugin.json` (`undefined` if absent). */
export function parseManifestSlots(raw: unknown): ParsedSlots {
  const parsed: ParsedSlots = { items: [], problems: [], ignored: [] };
  if (raw === undefined) return parsed;
  if (!isPlainObject(raw)) {
    parsed.problems.push({ path: "slots", reason: "slots must be an object keyed by slot id" });
    return parsed;
  }
  // Global item ID is `<pluginId>/<itemId>` and must be unique across slots too.
  const ids = new Set<string>();
  for (const [slot, entries] of Object.entries(raw)) {
    const slotPath = formatManifestPath("slots", [slot]);
    if (!isExtensionSlotId(slot)) {
      parsed.ignored.push({ path: slotPath, reason: `unknown slot: ${slot}` });
      continue;
    }
    if (!Array.isArray(entries)) {
      parsed.problems.push({ path: slotPath, reason: "slot items must be an array" });
      continue;
    }
    const def: ExtensionSlotDef = EXTENSION_SLOTS[slot];
    entries.forEach((entry, index) => {
      const path = formatManifestPath("slots", [slot, index]);
      if (index >= def.maxItemsPerPlugin) {
        parsed.problems.push({
          path,
          reason: `${slot} accepts at most ${def.maxItemsPerPlugin} item(s) per plugin`,
        });
        return;
      }
      const schema = def.itemFields
        ? manifestSlotItemSchema.extend(def.itemFields)
        : manifestSlotItemSchema;
      const result = schema.safeParse(entry);
      if (!result.success) {
        parsed.problems.push(firstManifestIssue(result.error, path));
        return;
      }
      const item = result.data as ManifestSlotItem;
      if (ids.has(item.id)) {
        parsed.problems.push({ path: `${path}.id`, reason: `duplicate slot item id: ${item.id}` });
        return;
      }
      ids.add(item.id);
      const target = targetOf(item);
      if (!def.targets.includes(target.kind)) {
        parsed.problems.push({
          path: `${path}.target.${target.kind}`,
          reason: `${slot} does not accept a ${target.kind} target`,
        });
        return;
      }
      parsed.items.push({ slot, path, item, target });
    });
  }
  return parsed;
}
