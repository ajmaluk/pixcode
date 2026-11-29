import { z } from "zod";
import { extensionGrantSchema, extensionProtocolsSchema } from "#src/extension-host/grants.js";

// Plugin manifest `extension` key (docs/plugins/extension-host.md §5). Slot items live in top-level `slots` (§16.2),
// defined in `manifestSlots.ts`; both are validated when Window Host reads manifests (§16.1).

/**
 * Extension API version, distinct from the App version. Manifest `engines.pixcode` checks compatibility against it.
 * 1.1.0 (P3a): manifest `grants` / `protocols`, four `sessions.*` read capabilities, parameterized subscriptions, new error codes.
 * 1.2.0 (P3b + P4): session read connection (list, session state, rows, `readRows`); subscriptions support `onError`, admission/backend errors reach extensions;
 *   host capabilities for dot and GitLab (§18.1: app-scoped views, `dataPath`, `models.list`, nav badges, `grants.request`, system notifications).
 * 1.3.0 (P3c): eight session facade write actions (optional `requestId` on `ctx`, filled by extension process); `sendToSession` accepts `model`.
 * 1.4.0 (P3e): plugins can answer approvals/questions and switch permission modes for sessions in plugin projects (`onDidChangeInteractions`,
 *   `resolveInteraction`, `setPermissionMode`); `createSession` accepts `mode`; grant `sessions.fullAccess` (full access).
 */
export const EXTENSION_API_VERSION = "1.4.0";

/** Local IDs in manifests: lowercase letters, digits, `.`, `_`, `-`. Global ID is `<pluginId>/<id>`. */
export const extensionLocalIdSchema = z
  .string()
  .regex(/^[a-z0-9._-]{1,64}$/, "id must use lowercase letters, digits, '.', '_' or '-'");

export const localizedTextSchema = z.union([
  z.string().min(1).max(80),
  z
    .record(z.string().min(2).max(16), z.string().min(1).max(80))
    .refine((value) => Object.keys(value).length > 0, "title map must not be empty"),
]);
export type LocalizedText = z.infer<typeof localizedTextSchema>;

/** Lucide icon name (kebab-case). Shell renders only allowlisted icons and shows a generic plugin icon for others. */
export const extensionIconNameSchema = z.string().regex(/^[a-z0-9-]{1,48}$/, "invalid icon name");

const relativeMainSchema = z
  .string()
  .min(1)
  .refine(
    (value) =>
      !/^([a-zA-Z]:|[\\/])/.test(value) && !value.split(/[\\/]+/).some((part) => part === ".."),
    "main must be a path inside the plugin root",
  );

const activationEventSchema = z
  .string()
  .regex(
    /^(onAvailable|onCommand:[a-z0-9._-]{1,64}|onView:[a-z0-9._-]{1,64})$/,
    "unknown activation event",
  );

const commandSchema = z.strictObject({ id: extensionLocalIdSchema, title: localizedTextSchema });
/** View scope declaration (§18.1 H5): `"app"` only; when omitted, follows sidebar target (session or workspace). */
export const extensionViewScopeSchema = z.literal("app");
export type ExtensionViewScope = z.infer<typeof extensionViewScopeSchema>;

const viewSchema = z.strictObject({
  id: extensionLocalIdSchema,
  title: localizedTextSchema,
  icon: extensionIconNameSchema.optional(),
  scope: extensionViewScopeSchema.optional(),
});

const ENGINE_RANGE_PATTERN = /^(\^)?(\d+)\.(\d+)\.(\d+)$/;

const extensionEnginesSchema = z.strictObject({
  pixcode: z.string().regex(ENGINE_RANGE_PATTERN, "engines.pixcode must be ^x.y.z or x.y.z"),
});

/** Step 1: read only `engines.pixcode`, passing remaining fields through. */
const extensionEnginesProbeSchema = z.object({
  engines: z.object({
    pixcode: z.string().regex(ENGINE_RANGE_PATTERN, "engines.pixcode must be ^x.y.z or x.y.z"),
  }),
});

/** Step 2: once version is compatible, strictly validate the entire `extension` object. */
export const extensionManifestSchema = z
  .strictObject({
    engines: extensionEnginesSchema,
    main: relativeMainSchema.optional(),
    activationEvents: z.array(activationEventSchema).optional(),
    /** Grants requiring user authorization (§17.7). Capabilities for undeclared grants fail with `not-declared`. */
    grants: z.array(extensionGrantSchema).optional(),
    /** Protocol versions against which the plugin reads session projections (§17.6). */
    protocols: extensionProtocolsSchema.optional(),
    contributes: z
      .strictObject({
        commands: z.array(commandSchema).optional(),
        views: z.array(viewSchema).optional(),
      })
      .optional(),
  })
  .superRefine((manifest, ctx) => {
    const commands = new Set<string>();
    manifest.contributes?.commands?.forEach((command, index) => {
      if (commands.has(command.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["contributes", "commands", index, "id"],
          message: `duplicate command id: ${command.id}`,
        });
      }
      commands.add(command.id);
    });
    const views = new Set<string>();
    manifest.contributes?.views?.forEach((view, index) => {
      if (views.has(view.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["contributes", "views", index, "id"],
          message: `duplicate view id: ${view.id}`,
        });
      }
      views.add(view.id);
    });
    manifest.activationEvents?.forEach((event, index) => {
      const [kind, id] = event.split(":");
      const declared = kind === "onCommand" ? commands : kind === "onView" ? views : null;
      if (declared && id && !declared.has(id)) {
        ctx.addIssue({
          code: "custom",
          path: ["activationEvents", index],
          message: `activation event refers to an undeclared id: ${event}`,
        });
      }
    });
  });
export type ExtensionManifest = z.infer<typeof extensionManifestSchema>;

export type ExtensionManifestValidation =
  | { status: "ok"; manifest: ExtensionManifest }
  | { status: "invalid"; path: string; reason: string }
  | { status: "incompatible"; required: string; reason: string };

/**
 * Formats a Zod path as a manifest field path, e.g. `extension.contributes.commands[0].titel` or
 * `slots["composer.status"][0].target.view`. `root` is the top-level manifest key.
 */
export function formatManifestPath(root: string, path: readonly PropertyKey[]): string {
  let out = root;
  for (const part of path) {
    if (typeof part === "number") out += `[${part}]`;
    else if (typeof part === "string" && /^[A-Za-z_$][\w$]*$/.test(part)) out += `.${part}`;
    else out += `[${JSON.stringify(String(part))}]`;
  }
  return out;
}

export function formatExtensionManifestPath(path: readonly PropertyKey[]): string {
  return formatManifestPath("extension", path);
}

/** Extracts the first validation issue formatted as `{ path, reason }`. `root` is the top-level manifest key. */
export function firstManifestIssue(
  error: z.ZodError,
  root: string,
): { path: string; reason: string } {
  // Prefer reporting unknown fields first: a typo'd field (e.g. `titel`) also triggers missing-required-field errors, and pointing at the typo is clearer.
  const issue = error.issues.find((item) => item.code === "unrecognized_keys") ?? error.issues[0];
  if (!issue) return { path: root, reason: "invalid manifest" };
  // Include the unknown field's own path so authors can locate it directly.
  if (issue.code === "unrecognized_keys" && issue.keys[0]) {
    return {
      path: formatManifestPath(root, [...issue.path, issue.keys[0]]),
      reason: `unknown field: ${issue.keys[0]}`,
    };
  }
  return { path: formatManifestPath(root, issue.path), reason: issue.message };
}

function parseVersion(value: string): [number, number, number] | null {
  const match = ENGINE_RANGE_PATTERN.exec(value);
  if (!match) return null;
  return [Number(match[2]), Number(match[3]), Number(match[4])];
}

function compareVersions(a: [number, number, number], b: [number, number, number]): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/** Supports only `^x.y.z` and exact versions; major version must match host. */
export function isExtensionEngineCompatible(
  range: string,
  hostVersion: string = EXTENSION_API_VERSION,
): boolean {
  const required = parseVersion(range);
  const host = parseVersion(hostVersion);
  if (!required || !host) return false;
  if (!range.startsWith("^")) return compareVersions(required, host) === 0;
  if (required[0] !== host[0]) return false;
  // `^0.y.z` matches only the same `0.y` per semver.
  if (required[0] === 0 && required[1] !== host[1]) return false;
  return compareVersions(host, required) >= 0;
}

/**
 * Two-step validation:
 * 1. Read only `engines.pixcode`. Missing or malformed -> `invalid`; incompatible version -> `incompatible`, ignoring remaining fields.
 * 2. Once compatible, strictly validate the entire `extension` object; unknown fields -> `invalid` with field path.
 */
export function validateExtensionManifest(
  raw: unknown,
  hostVersion: string = EXTENSION_API_VERSION,
): ExtensionManifestValidation {
  const engines = extensionEnginesProbeSchema.safeParse(raw);
  if (!engines.success) {
    return { status: "invalid", ...firstManifestIssue(engines.error, "extension") };
  }
  const required = engines.data.engines.pixcode;
  if (!isExtensionEngineCompatible(required, hostVersion)) {
    return {
      status: "incompatible",
      required,
      reason: `requires extension API ${required}, host provides ${hostVersion}`,
    };
  }
  const manifest = extensionManifestSchema.safeParse(raw);
  if (!manifest.success) {
    return { status: "invalid", ...firstManifestIssue(manifest.error, "extension") };
  }
  return { status: "ok", manifest: manifest.data };
}

/** Activation events: explicitly declared union every command's `onCommand` and every view's `onView` (derived automatically from manifest). */
export function resolveActivationEvents(manifest: ExtensionManifest): Set<string> {
  const events = new Set(manifest.activationEvents ?? []);
  for (const command of manifest.contributes?.commands ?? []) events.add(`onCommand:${command.id}`);
  for (const view of manifest.contributes?.views ?? []) events.add(`onView:${view.id}`);
  return events;
}

export function extensionGlobalId(pluginId: string, localId: string): string {
  return `${pluginId}/${localId}`;
}
