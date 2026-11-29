import { z } from "zod";

// Permission grants and protocol versions (docs/plugins/extension-host.md §7.3, §17.3, §17.6, §17.7).
// Grants are permissions declared in plugin manifests and granted by users; each row of the capability table specifies its required grant (`none` means no grant required).
// Per-plugin grants are for attribution and misuse prevention, not a security boundary: all extensions run in the same process (§7.3).

/**
 * Grants requiring user authorization. Session grants form a chain: `fullAccess` implies `write`, `write` implies `read`;
 * `notifications` (§18.1 H8) does not overlap session grants.
 * `sessions.fullAccess` (§17.12, P3e): plugin requests switching sessions in its project to full access (`yolo`), shown as a separate line in the consent dialog.
 */
export const EXTENSION_GRANTS = [
  "sessions.read",
  "sessions.write",
  "sessions.fullAccess",
  "notifications",
] as const;
export const extensionGrantSchema = z.enum(EXTENSION_GRANTS);
export type ExtensionGrant = z.infer<typeof extensionGrantSchema>;

/** Session grant chain, low to high (§17.12): higher grants include lower ones. */
const SESSION_GRANT_CHAIN: readonly ExtensionGrant[] = [
  "sessions.read",
  "sessions.write",
  "sessions.fullAccess",
];

/** Session grants: enable confirmation checks only these (§17.7). */
export function isSessionGrant(grant: ExtensionGrant): boolean {
  return SESSION_GRANT_CHAIN.includes(grant);
}

/**
 * Version of session grant semantics (§17.12 "Existing grants require re-consent"). When `consentRevision` in `grants.json` is lower than this,
 * plugins whose declared grants cover `sessions.write` return to `needs-consent`. 1 = pre-P3e (legacy records without this field); 2 = `sessions.write`
 * can also answer approvals/questions and switch permission modes (user decision 2026-11-06: require re-consent). Increment whenever session grant semantics widen further.
 */
export const EXTENSION_SESSION_CONSENT_REVISION = 2;

/**
 * Whether the consent was recorded before session grant semantics widened and requires re-consent. Checks only declarations covering `sessions.write`:
 * `sessions.read` and `notifications` did not change semantics, so do not disturb users. Missing `consentRevision` defaults to 1.
 */
export function needsSessionReconsent(
  declared: readonly ExtensionGrant[],
  consentRevision: number | undefined,
): boolean {
  return (
    grantsCover(declared, "sessions.write") &&
    (consentRevision ?? 1) < EXTENSION_SESSION_CONSENT_REVISION
  );
}

/** Grant required by a row in the capability table. */
export type CapabilityGrant = "none" | ExtensionGrant;

/** Whether `held` covers `needed`: identical, or `held` is at least as high as `needed` in the session grant chain (`fullAccess` >= `write` >= `read`). */
export function grantCovers(held: ExtensionGrant, needed: ExtensionGrant): boolean {
  if (held === needed) return true;
  const heldRank = SESSION_GRANT_CHAIN.indexOf(held);
  const neededRank = SESSION_GRANT_CHAIN.indexOf(needed);
  return heldRank >= 0 && neededRank >= 0 && heldRank > neededRank;
}

/** Whether a set of grants covers `needed`; `none` is always covered. */
export function grantsCover(held: readonly ExtensionGrant[], needed: CapabilityGrant): boolean {
  return needed === "none" || held.some((grant) => grantCovers(grant, needed));
}

/** Whether every grant in `needed` is covered by `held` (used to detect whether a plugin update expanded declared permissions). */
export function grantsCoverAll(
  held: readonly ExtensionGrant[],
  needed: readonly ExtensionGrant[],
): boolean {
  return needed.every((grant) => grantsCover(held, grant));
}

/** Deduplicates and removes subsumed grants, returning the minimal set in `EXTENSION_GRANTS` order: `["sessions.read","sessions.write"]` -> `["sessions.write"]`. */
export function normalizeGrants(grants: readonly ExtensionGrant[]): ExtensionGrant[] {
  const unique = [...new Set(grants)];
  return EXTENSION_GRANTS.filter(
    (grant) =>
      unique.includes(grant) &&
      !unique.some((other) => other !== grant && grantCovers(other, grant)),
  );
}

/**
 * Stable protocol versions plugins can rely on (§17.6). `sessions` is session projections (list rows and `readSession` body); `rows` is
 * full rows (following v4 protocol). Additive fields do not bump the version; removing fields or changing semantics does.
 * When manifest-declared version mismatches, the capability reports `incompatible`; omitted means current version.
 */
export const EXTENSION_PROTOCOL_VERSIONS = { sessions: 1, rows: 4 } as const;
export type ExtensionProtocolName = keyof typeof EXTENSION_PROTOCOL_VERSIONS;
export const SESSIONS_PROJECTION_VERSION = EXTENSION_PROTOCOL_VERSIONS.sessions;

/** Manifest `extension.protocols`: which projection versions the plugin reads. */
export const extensionProtocolsSchema = z.strictObject({
  sessions: z.number().int().positive().optional(),
  rows: z.number().int().positive().optional(),
});
export type ExtensionProtocols = z.infer<typeof extensionProtocolsSchema>;

/** Whether the declared protocol version matches the host; omitted counts as matching. */
export function isProtocolCompatible(
  declared: ExtensionProtocols,
  name: ExtensionProtocolName,
): boolean {
  const version = declared[name];
  return version === undefined || version === EXTENSION_PROTOCOL_VERSIONS[name];
}

// -- Grant state, audit entries, and grant facade inputs (§17.7, §17.8) --

/**
 * Grant state of a plugin (owner: Window Host `extensions-service`, persisted in `grants.json`).
 * - `granted`: all manifest-declared grants are granted; calls can use grants in `granted`.
 * - `needs-consent`: manifest declares grants not yet granted, or declared grants expanded after update; session capabilities fail with `not-granted`.
 * - `inactive`: grant record exists, but plugin is absent from current static table (disabled). Disabling does not delete records.
 */
export const extensionGrantStatusSchema = z.enum(["granted", "needs-consent", "inactive"]);
export type ExtensionGrantStatus = z.infer<typeof extensionGrantStatusSchema>;

export const extensionGrantStateSchema = z.strictObject({
  pluginId: z.string().min(1),
  /** Plugin display name (from static table or latest record). */
  name: z.string().min(1),
  /** Manifest-declared grants (subsumed ones stripped); empty when `inactive`. */
  declared: z.array(extensionGrantSchema),
  /** Currently effective grants; empty when `needs-consent` or `inactive`. */
  granted: z.array(extensionGrantSchema),
  /** Recorded granted permissions (used to display and allow revoking in UI when `inactive`). */
  recorded: z.array(extensionGrantSchema),
  status: extensionGrantStatusSchema,
  consentedVersion: z.string().optional(),
  /** Timestamp when user confirmed consent (ms). */
  consentedAt: z.number().int().nonnegative().optional(),
  /** Detail page "System notifications" toggle (§18.1 H8, default on); present only when `notifications` grant is active. */
  notificationsEnabled: z.boolean().optional(),
});
export type ExtensionGrantState = z.infer<typeof extensionGrantStateSchema>;

/** Full grant snapshot: `rev` monotonically increases within a Window Host; receivers replace wholesale. */
export const extensionGrantsSnapshotSchema = z.strictObject({
  rev: z.number().int().nonnegative(),
  plugins: z.array(extensionGrantStateSchema),
});
export type ExtensionGrantsSnapshot = z.infer<typeof extensionGrantsSnapshotSchema>;

export const grantExtensionInputSchema = z.strictObject({
  pluginId: z.string().min(1),
  /** Grants shown in the consent dialog; must equal the manifest's currently declared grants, otherwise the request is stale (manifest changed while dialog was open). */
  grants: z.array(extensionGrantSchema).min(1),
});
export type GrantExtensionInput = z.infer<typeof grantExtensionInputSchema>;

export const revokeExtensionInputSchema = z.strictObject({ pluginId: z.string().min(1) });
export type RevokeExtensionInput = z.infer<typeof revokeExtensionInputSchema>;

/**
 * Pre-activation confirmation after marketplace install (§17.7, P3b): when other extensions already hold session grants,
 * newly installed code extensions are not activated immediately.
 * `pending`: awaiting user confirmation; `declined`: user chose not to activate. Owner is `grants.json`.
 */
export const extensionActivationHoldSchema = z.enum(["pending", "declined"]);
export type ExtensionActivationHold = z.infer<typeof extensionActivationHoldSchema>;

/** User decision for "confirmation required": activates when `allow` is true, records `declined` when false. */
export const decideExtensionActivationInputSchema = z.strictObject({
  pluginId: z.string().min(1),
  allow: z.boolean(),
});
export type DecideExtensionActivationInput = z.infer<typeof decideExtensionActivationInputSchema>;

/** Detail page "System notifications" toggle (§18.1 H8). */
export const setExtensionNotificationsInputSchema = z.strictObject({
  pluginId: z.string().min(1),
  enabled: z.boolean(),
});
export type SetExtensionNotificationsInput = z.infer<typeof setExtensionNotificationsInputSchema>;

export const describeExtensionEnableInputSchema = z.strictObject({ pluginId: z.string().min(1) });
export type DescribeExtensionEnableInput = z.infer<typeof describeExtensionEnableInputSchema>;

/**
 * Confirmation basis before enabling a plugin (§17.7 "Enable confirmation"): `confirm` is true when another extension
 * already holds session grants and this plugin has extension code (valid, compatible, has `main`); `holders` lists the grant-holding plugins.
 */
export const extensionEnableImpactSchema = z.strictObject({
  confirm: z.boolean(),
  holders: z.array(
    z.strictObject({
      pluginId: z.string().min(1),
      name: z.string().min(1),
      granted: z.array(extensionGrantSchema),
    }),
  ),
});
export type ExtensionEnableImpact = z.infer<typeof extensionEnableImpactSchema>;

/**
 * One audit log line (`~/.pixcode/v2/extensions/audit/<date>.jsonl`, §17.8). One line per write action; grant and revoke each
 * log one line (`capability` is `grants.grant` / `grants.revoke`). Never logs prompts, titles, body text, paths, setting values, or raw errors.
 * `pluginId` in capability calls is self-reported by the extension process for attribution only (§7.3).
 */
export const extensionAuditEntrySchema = z.strictObject({
  v: z.literal(1),
  /** Millisecond timestamp. */
  ts: z.number().int().nonnegative(),
  /** Extension process generation; `null` when no extension process is connected (e.g. operating in grant UI while extension process is stopped). */
  gen: z.number().int().nonnegative().nullable(),
  pluginId: z.string().min(1),
  capability: z.string().min(1),
  grant: z.union([extensionGrantSchema, z.literal("none")]).optional(),
  requestId: z.string().optional(),
  commandId: z.string().optional(),
  target: z
    .strictObject({
      sourceServerId: z.string().optional(),
      sessionId: z.string().optional(),
      projectId: z.string().optional(),
    })
    .optional(),
  outcome: z.enum(["ok", "error"]),
  errorCode: z.string().optional(),
  promptChars: z.number().int().nonnegative().optional(),
  durationMs: z.number().int().nonnegative().optional(),
  /** Answered interaction kind (§17.12). */
  interactionKind: z.enum(["permission", "userInput"]).optional(),
  /** Answer choice: option kind (or `fullAccess`) for permission, `answer` / `decline` / `cancel` for userInput. Never logs content. */
  choice: z.string().max(40).optional(),
  /** Permission mode when switching or creating. */
  mode: z.string().max(40).optional(),
});
export type ExtensionAuditEntry = z.infer<typeof extensionAuditEntrySchema>;

/** Audit file retention in days. */
export const EXTENSION_AUDIT_RETENTION_DAYS = 30;

export const getExtensionRecentActionsInputSchema = z.strictObject({
  pluginId: z.string().min(1),
  limit: z.number().int().min(1).max(50).optional(),
});
export type GetExtensionRecentActionsInput = z.infer<typeof getExtensionRecentActionsInputSchema>;
