import { z } from "zod";
import {
  conversationShareContentBlockSchema,
  SHARE_CONTENT_LIMITS,
} from "./conversation-share-content.js";

import { toZhOrEnLocale } from "./locale.js";
import type { Locale } from "./protocol.js";
import {
  conversationArtifactTypeSchema,
  conversationRowSchema,
  type WireConversationRow,
} from "./pixcode-protocol-v4/rows.js";

/**
 * The share site splits routes by language: the Chinese site uses a `/cn` prefix, while the English site uses bare `/share`.
 * Web routes, publish link rewriting, and import link rewriting share this single definition instead of duplicating the prefix.
 */
const CONVERSATION_SHARE_LOCALE_PATH_PREFIX: Readonly<Record<"zh-CN" | "en-US", string>> = {
  "zh-CN": "/cn",
  "en-US": "",
};

const CONVERSATION_SHARE_PATHNAME_RE = /^\/(cn\/)?share\/([^/]+)\/?$/u;

/**
 * Parses a share page pathname and returns the undecoded `code` segment and corresponding locale.
 * Accepts only `/share/<code>` and `/cn/share/<code>`; callers are responsible for decoding and validating `code`.
 */
export function parseConversationSharePathname(
  pathname: string,
): { rawCode: string; locale: "zh-CN" | "en-US" } | null {
  const match = CONVERSATION_SHARE_PATHNAME_RE.exec(pathname);
  if (!match) return null;
  return { rawCode: match[2]!, locale: match[1] ? "zh-CN" : "en-US" };
}

/**
 * Rewrites a share URL to the target locale site.
 *
 * Rewrites only when the pathname exactly matches a known share shape, replacing only the
 * locale prefix without touching the `code` segment (avoiding decode/encode round-trip changes).
 * Any other shape is returned unchanged—if the server later changes URL shapes or uses a
 * separate domain, this stays a quiet no-op rather than corrupting the link.
 */
export function localizeConversationShareUrl(shareUrl: string, locale: Locale): string {
  let url: URL;
  try {
    url = new URL(shareUrl);
  } catch {
    return shareUrl;
  }
  const parsed = parseConversationSharePathname(url.pathname);
  if (!parsed) return shareUrl;
  // The share site only has Chinese and English paths; all non-Chinese UI locales use the English site.
  url.pathname = `${CONVERSATION_SHARE_LOCALE_PATH_PREFIX[toZhOrEnLocale(locale)]}/share/${parsed.rawCode}`;
  return url.toString();
}

export const conversationShareAccessModeSchema = z.enum([
  "private",
  "public_readonly",
  "public_importable",
]);
export type ConversationShareAccessMode = z.infer<typeof conversationShareAccessModeSchema>;

/** Share links are rendered as anchors and opened externally; reject script/data/file schemes. */
export const conversationShareUrlSchema = z
  .string()
  .url()
  .refine((value) => {
    try {
      const protocol = new URL(value).protocol;
      return protocol === "http:" || protocol === "https:";
    } catch {
      return false;
    }
  }, "Share URL must use http or https");

/**
 * Share payload version produced and understood by this client.
 *
 * Bump only when `rows` semantics undergo a non-skippable breaking change (adding a new row kind
 * or enum value does not count—those degrade row-by-row in `decodeConversationShareRows`).
 * Bumping breaks new shares for all existing clients and deployed landing-page mirrors at once,
 * so check active version distribution before bumping.
 */
export const CONVERSATION_SHARE_SCHEMA_VERSION = 1;

/**
 * Inbound `schema_version` is always accepted as a number first and then checked via
 * `isConversationShareSchemaVersionSupported`. Using `z.literal` would lump "version too new"
 * together with "malformed response" into `invalid_contract`, showing "Invalid share format"
 * instead of "Please upgrade PixCode".
 */
const conversationShareSchemaVersionSchema = z.number().int().positive();

/** Do not guess semantics when version exceeds this client's knowledge: callers must translate this to an upgrade prompt instead of a generic contract error. */
export function isConversationShareSchemaVersionSupported(version: number): boolean {
  return version <= CONVERSATION_SHARE_SCHEMA_VERSION;
}

/**
 * Decodes public projection `rows` row-by-row, skipping and counting unrecognized rows.
 *
 * The transport layer intentionally does not interpret row semantics (`rows` is `unknown[]` on
 * the wire): an entire share must not fail to open just because one row uses a new kind, new enum
 * value, or new `timelineMarker` type. One mechanism covers all three, so no enum should use
 * `.catch(fallback)`—guessing enum semantics is far more dangerous than dropping a row.
 *
 * The render pipeline is already fault-tolerant (`buildConversationTurnRenderUnits` groups unknown
 * kinds into `assistantWork`, and `ConversationShareReadonlyTimeline` switches skip unknown kinds),
 * so this simply must not throw. The count is returned for callers to surface a soft "Update PixCode
 * to view some content" hint rather than failing silently.
 */
export function decodeConversationShareRows(rows: readonly unknown[]): {
  rows: WireConversationRow[];
  unsupportedCount: number;
  unsupportedKinds: string[];
} {
  const decoded: WireConversationRow[] = [];
  const unsupportedKinds: string[] = [];
  let unsupportedCount = 0;
  for (const row of rows) {
    const parsed = conversationRowSchema.safeParse(row);
    if (parsed.success) {
      decoded.push(parsed.data);
      continue;
    }
    unsupportedCount += 1;
    const kind = (row as { kind?: unknown } | null)?.kind;
    const label = typeof kind === "string" && kind.trim() ? kind.trim() : "unknown";
    if (!unsupportedKinds.includes(label)) unsupportedKinds.push(label);
  }
  return { rows: decoded, unsupportedCount, unsupportedKinds };
}

export const conversationShareSha256Schema = z.string().regex(/^[0-9a-f]{64}$/u);

const conversationShareArtifactDescriptorFields = {
  artifact_id: z.string().trim().min(1),
  logical_artifact_key: z.string().trim().min(1),
  producer_product_turn_id: z.string().trim().min(1),
  artifact_version: z.number().int().positive(),
  state: z.literal("current"),
  ref: z.string().regex(/^pixcode-artifact:\/\/share\/[A-Za-z0-9._~-]+$/u),
  artifact_type: conversationArtifactTypeSchema,
  display_name: z.string().trim().min(1),
  original_path: z.string().min(1).optional(),
  extension: z.string().trim().min(1),
  mime_type: z.string().trim().min(1),
  size_bytes: z.number().int().nonnegative(),
  sha256: conversationShareSha256Schema,
} as const;

/**
 * Outbound descriptor (`upload` / `confirm`): strict to catch our own bugs.
 *
 * Strict outbound / permissive inbound is the general discipline for this contract: an extra
 * field we send is our bug, while an extra field returned by the server is its prerogative.
 */
export const conversationShareArtifactDescriptorSchema = z
  .object(conversationShareArtifactDescriptorFields)
  .strict();
export type ConversationShareArtifactDescriptor = z.infer<
  typeof conversationShareArtifactDescriptorSchema
>;

/** Inbound descriptor (`preview` / `continuation` echo): allows additional server fields. */
export const conversationShareInboundArtifactDescriptorSchema = z.object(
  conversationShareArtifactDescriptorFields,
);

const conversationShareAllowedArtifactShapeSchema = z.object({
  // Intentionally avoid artifact type enum: `capabilities` is a server capability discovery list,
  // and adding a new artifact type on the backend must not fail the entire response validation and
  // break publishing (even for shares with no artifacts). Unknown types are dropped during narrowing—
  // the client cannot produce them and cannot participate in any allow check.
  type: z.string().trim().min(1),
  extensions: z.array(z.string().trim().min(1)),
  mime_types: z.array(z.string().trim().min(1)),
});

const conversationShareCapabilitiesBaseFields = {
  content_block_versions: z.record(z.string(), z.number().int().positive()).optional(),
  ttl_ms: z.number().int().positive(),
  // Creator-selectable validity range. Legacy servers omit these two fields, so the client hides the TTL picker and omits `ttl_ms`.
  min_ttl_ms: z.number().int().positive().optional(),
  max_ttl_ms: z.number().int().positive().optional(),
  max_rows: z.number().int().positive(),
  max_payload_bytes: z.number().int().positive(),
  max_artifact_count: z.number().int().nonnegative(),
  max_artifact_bytes: z.number().int().positive(),
  max_total_artifact_bytes: z.number().int().positive(),
};

/**
 * Online response shape: non-strict, with forward-compatible `type` and `access_mode` values.
 *
 * Same rationale as `allowed_artifacts` for `access_modes`: a new backend access mode must not
 * break capability discovery (and thus the entire publish entrypoint) on older clients. Unknown
 * values are dropped during narrowing—clients cannot select modes they do not recognize.
 */
export const conversationShareCapabilitiesWireSchema = z.object({
  ...conversationShareCapabilitiesBaseFields,
  schema_version: conversationShareSchemaVersionSchema,
  access_modes: z.array(z.string().trim().min(1)),
  allowed_artifacts: z.array(conversationShareAllowedArtifactShapeSchema),
});
export type ConversationShareCapabilitiesWire = z.infer<
  typeof conversationShareCapabilitiesWireSchema
>;

/** Internal shape after narrowing: values are narrowed to locally known enums and can remain strict. */
export const conversationShareCapabilitiesDataSchema = z
  .object({
    ...conversationShareCapabilitiesBaseFields,
    schema_version: conversationShareSchemaVersionSchema,
    access_modes: z.array(conversationShareAccessModeSchema),
    allowed_artifacts: z.array(
      z
        .object({
          type: conversationArtifactTypeSchema,
          extensions: z.array(z.string().trim().min(1)),
          mime_types: z.array(z.string().trim().min(1)),
        })
        .strict(),
    ),
  })
  .strict();
export type ConversationShareCapabilities = z.infer<typeof conversationShareCapabilitiesDataSchema>;

/**
 * Drops artifact types and access modes unknown to this client, returning the dropped values for logging.
 *
 * Note that dropping is lossless only for values the client genuinely cannot produce or select.
 * If local preview extraction supports an uploadable extension (see `PREVIEW_FILE_TYPES` in
 * `conversation-preview-artifacts`) without adding the corresponding type to
 * `conversationArtifactTypeSchema`, this will strip a server-allowed type and then use the stripped
 * allowlist to tell the user "this type is unsupported"—that happened to `md` before. `video`/`audio`
 * are explicit exceptions used only for internal preview warnings and must not be added to uploadable artifacts.
 */
export function narrowConversationShareCapabilities(wire: ConversationShareCapabilitiesWire): {
  capabilities: ConversationShareCapabilities;
  unsupportedArtifactTypes: string[];
  unsupportedAccessModes: string[];
} {
  const supported: ConversationShareCapabilities["allowed_artifacts"] = [];
  const unsupportedArtifactTypes: string[] = [];
  for (const entry of wire.allowed_artifacts) {
    const type = conversationArtifactTypeSchema.safeParse(entry.type);
    if (type.success) supported.push({ ...entry, type: type.data });
    else if (!unsupportedArtifactTypes.includes(entry.type))
      unsupportedArtifactTypes.push(entry.type);
  }
  const accessModes: ConversationShareAccessMode[] = [];
  const unsupportedAccessModes: string[] = [];
  for (const mode of wire.access_modes) {
    const parsed = conversationShareAccessModeSchema.safeParse(mode);
    if (parsed.success) accessModes.push(parsed.data);
    else if (!unsupportedAccessModes.includes(mode)) unsupportedAccessModes.push(mode);
  }
  return {
    capabilities: { ...wire, access_modes: accessModes, allowed_artifacts: supported },
    unsupportedArtifactTypes,
    unsupportedAccessModes,
  };
}

export const conversationShareConfirmDataSchema = z.object({
  share_code: z.string().trim().min(1),
  share_url: conversationShareUrlSchema,
  access_mode: conversationShareAccessModeSchema,
  expires_at: z.number().int().nonnegative(),
});
export type ConversationShareRecord = z.infer<typeof conversationShareConfirmDataSchema>;

// Keep outbound requests strict: `schema_version` is hardcoded to our constant, so an extra field is our bug.
export const conversationSharePreparationRequestSchema = z
  .object({
    client_request_id: z.string().trim().min(1),
    title: z.string().trim().min(1),
    schema_version: z.literal(CONVERSATION_SHARE_SCHEMA_VERSION),
    access_mode: conversationShareAccessModeSchema,
    payload_sha256: conversationShareSha256Schema,
    artifact_count: z.number().int().nonnegative(),
    /** Share validity duration; omitted to use server default. Sent only when `capabilities` declares a range. */
    ttl_ms: z.number().int().positive().optional(),
    /** Source session ID (opaque value, no path), returned only to the owner's management list for jumping to the conversation. */
    source_session_id: z.string().trim().min(1).max(128).optional(),
  })
  .strict();
export type ConversationSharePreparationRequest = z.infer<
  typeof conversationSharePreparationRequestSchema
>;

const conversationSharePreparationBaseFields = {
  preparation_id: z.string().trim().min(1),
  access_mode: conversationShareAccessModeSchema,
  expires_at: z.number().int().nonnegative(),
} as const;

export const conversationSharePreparationDataSchema = z.discriminatedUnion("status", [
  z.object({
    ...conversationSharePreparationBaseFields,
    status: z.literal("preparing"),
  }),
  z.object({
    ...conversationSharePreparationBaseFields,
    status: z.literal("confirmed"),
    share: conversationShareConfirmDataSchema,
  }),
]);
export type ConversationSharePreparation = z.infer<typeof conversationSharePreparationDataSchema>;

export const conversationShareArtifactUploadDataSchema = z.object({
  artifact_id: z.string().trim().min(1),
  size_bytes: z.number().int().nonnegative(),
  sha256: conversationShareSha256Schema,
  status: z.literal("uploaded"),
  safety_status: z.string().trim().min(1),
});
export type ConversationShareArtifactUpload = z.infer<
  typeof conversationShareArtifactUploadDataSchema
>;

const conversationShareIntegrityFields = {
  content_blocks_sha256: conversationShareSha256Schema.optional(),
  projection_sha256: conversationShareSha256Schema,
  artifact_set_sha256: conversationShareSha256Schema,
} as const;

/** Inbound integrity: non-strict so future server digest fields do not break responses. */
export const conversationShareIntegritySchema = z.object(conversationShareIntegrityFields);
export type ConversationShareIntegrity = z.infer<typeof conversationShareIntegritySchema>;

/**
 * Outbound integrity: strict. `confirm` only submits two digests (excluding `payload_sha256`),
 * so an extra field is a client bug that must fail immediately rather than being sent to production.
 */
const conversationShareOutboundIntegritySchema = z
  .object(conversationShareIntegrityFields)
  .strict();

// Outbound request: `rows` uses the strict row schema throughout—the emitted projection must be fully understood by us.
export const conversationShareConfirmRequestSchema = z
  .object({
    selected_product_turn_ids: z.array(z.string().trim().min(1)).min(1),
    projection: z
      .object({
        rows: z.array(conversationRowSchema).min(1),
        content_blocks: z
          .array(conversationShareContentBlockSchema)
          .min(1)
          .max(SHARE_CONTENT_LIMITS.blocks)
          .optional(),
      })
      .strict(),
    integrity: conversationShareOutboundIntegritySchema,
    disclosure_confirmation: z
      .object({
        version: z.literal(1),
        accepted_at: z.number().int().nonnegative(),
        acknowledged_no_secret_detection: z.literal(true),
      })
      .strict(),
  })
  .strict();
export type ConversationShareConfirmRequest = z.infer<typeof conversationShareConfirmRequestSchema>;

const conversationSharePublicMetadataSchema = z.object({
  title: z.string(),
  access_mode: conversationShareAccessModeSchema,
  created_at: z.number().int().nonnegative(),
  expires_at: z.number().int().nonnegative(),
});

export const conversationSharePreviewArtifactSchema =
  conversationShareInboundArtifactDescriptorSchema.extend({
    // Public URLs flow into links, media, and fetch; API responses must not launch other protocols.
    url: z
      .string()
      .url()
      .refine((url) => /^https?:\/\//iu.test(url)),
    url_expires_at: z.number().int().nonnegative(),
  });

/**
 * Inbound wire shape: `rows` is `unknown[]`, degraded row-by-row via `decodeConversationShareRows`.
 *
 * The transport layer intentionally ignores row semantics—otherwise older clients would fail to
 * open the whole share on a single new row kind. The public type `ConversationSharePreview` is the
 * decoded shape and is not inferred from this schema.
 */
export const conversationSharePreviewDataSchema = z.object({
  schema_version: conversationShareSchemaVersionSchema,
  share: conversationSharePublicMetadataSchema,
  rows: z.array(z.unknown()),
  content_blocks: z.array(z.unknown()).optional(),
  artifacts: z.array(conversationSharePreviewArtifactSchema),
  integrity: conversationShareIntegritySchema,
});
export type ConversationSharePreviewWire = z.infer<typeof conversationSharePreviewDataSchema>;
export type ConversationSharePreview = Omit<ConversationSharePreviewWire, "rows"> & {
  rows: WireConversationRow[];
  /** Number of unrecognized rows skipped by this client; when >0, the UI must show a soft "Update PixCode to view some content" hint. */
  unsupportedRowCount: number;
};

export const conversationShareContinuationRequestSchema = z
  .object({
    schema_version: z.literal(CONVERSATION_SHARE_SCHEMA_VERSION),
    client_request_id: z.string().trim().min(1),
  })
  .strict();
export type ConversationShareContinuationRequest = z.infer<
  typeof conversationShareContinuationRequestSchema
>;

export const conversationShareContinuationArtifactSchema =
  conversationShareInboundArtifactDescriptorSchema.extend({
    download_url: conversationSharePreviewArtifactSchema.shape.url,
    download_url_expires_at: z.number().int().nonnegative(),
  });

export const conversationShareContinuationDataSchema = z.object({
  schema_version: conversationShareSchemaVersionSchema,
  import_grant_id: z.string().trim().min(1),
  import_grant_expires_at: z.number().int().nonnegative(),
  share: conversationSharePublicMetadataSchema.extend({
    share_id: z.string().trim().min(1),
  }),
  rows: z.array(z.unknown()),
  content_blocks: z.array(z.unknown()).optional(),
  artifacts: z.array(conversationShareContinuationArtifactSchema),
  integrity: conversationShareIntegritySchema,
});
export type ConversationShareContinuationWire = z.infer<
  typeof conversationShareContinuationDataSchema
>;
export type ConversationShareContinuation = Omit<ConversationShareContinuationWire, "rows"> & {
  rows: WireConversationRow[];
  /** Unparsed raw rows: preserved verbatim when persisting a read-only copy so unknown fields are not permanently stripped. */
  rawRows: readonly unknown[];
  /** Number of unrecognized rows skipped by this client; when >0, the UI must show a soft "Update PixCode to view some content" hint. */
  unsupportedRowCount: number;
};

/** Business error codes known to this client; not enum-validated on the wire so unknown codes preserve server `msg` and fall into `unknown`. */
export const conversationShareKnownErrorCodeSchema = z.union([
  z.literal(3001),
  z.literal(3002),
  z.literal(3200),
  z.literal(3201),
  z.literal(3203),
  z.literal(3204),
  z.literal(3205),
  z.literal(3206),
  z.literal(3207),
  z.literal(3208),
  z.literal(3209),
  z.literal(3210),
  z.literal(3211),
  z.literal(3212),
  z.literal(3213),
  z.literal(3214),
  z.literal(3215),
  z.literal(3216),
  z.literal(3217),
  z.literal(3218),
]);
export type ConversationShareApiErrorCode = z.infer<typeof conversationShareKnownErrorCodeSchema>;

const SHARE_ERROR_KIND_BY_CODE = {
  3001: "invalid_contract",
  3002: "rate_limited",
  3200: "feature_disabled",
  3201: "authentication_required",
  3203: "unsupported_schema_version",
  3204: "invalid_contract",
  3205: "invalid_conversation",
  3206: "disclosure_required",
  3207: "unsafe_structure",
  3208: "artifact_not_allowed",
  3209: "limit_exceeded",
  3210: "upload_incomplete",
  3211: "not_found",
  3212: "expired",
  3213: "authentication_required",
  3214: "import_not_allowed",
  3215: "safety_check_pending",
  3216: "safety_check_rejected",
  3217: "safety_check_unavailable",
  3218: "revoked",
} as const satisfies Record<ConversationShareApiErrorCode, string>;

export type ConversationShareErrorKind =
  | (typeof SHARE_ERROR_KIND_BY_CODE)[ConversationShareApiErrorCode]
  | "service_unavailable"
  | "network"
  | "unknown";

/** Shared classification for desktop and web; error codes express business semantics, while unknown codes still map HTTP statuses. */
export function classifyConversationShareError(
  status: number,
  code?: number,
): ConversationShareErrorKind {
  const known = conversationShareKnownErrorCodeSchema.safeParse(code);
  if (known.success) return SHARE_ERROR_KIND_BY_CODE[known.data];
  if (status === 401) return "authentication_required";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "service_unavailable";
  if (status === 403 || status === 404) return "not_found";
  if (status === 410) return "expired";
  if (status === 413) return "limit_exceeded";
  // Separate HTTP rejection from broken response contracts; classify as `invalid_contract` only when a 2xx response lacks a contract.
  return status >= 200 && status < 300 && code === undefined ? "invalid_contract" : "unknown";
}

const rejectionCoordinateSchema = z
  .string()
  .min(1)
  .max(65)
  .regex(/^[A-Za-z0-9_.[\]~-]+$/u);
// Protocol max length for `artifact_id` is 128, and server sanitization may append a `~`. Do not
// reuse the 65-char coordinate limit, or long IDs get dropped and the client cannot look up the file.
const rejectionArtifactIdSchema = z
  .string()
  .min(1)
  .max(129)
  .regex(/^[A-Za-z0-9_.[\]~-]+$/u);
export const conversationShareRejectionSchema = z.object({
  rule: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z][a-z0-9_]*$/u),
  path: rejectionCoordinateSchema.optional().catch(undefined),
  field: rejectionCoordinateSchema.optional().catch(undefined),
  row_index: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional().catch(undefined),
  row_kind: rejectionCoordinateSchema.optional().catch(undefined),
  /** Publisher-assigned `artifact_id` involved in a server rejection; used to look up the filename and turn. */
  artifact_id: rejectionArtifactIdSchema.optional().catch(undefined),
  /** Actual value and limit for limit-exceeded rules. */
  actual: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional().catch(undefined),
  limit: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional().catch(undefined),
});
export type ConversationShareRejection = z.infer<typeof conversationShareRejectionSchema>;

export const conversationShareRequestIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._:-]{1,128}$/u);

/**
 * Do not enum-restrict `code` on error envelopes: when the backend introduces a new business code,
 * older clients should still read the server `msg` rather than failing envelope parsing into a contextless "HTTP 4xx".
 */
export const conversationShareErrorEnvelopeSchema = z.object({
  code: z.number().int(),
  msg: z.string(),
  logid: conversationShareRequestIdSchema.optional().catch(undefined),
  data: conversationShareRejectionSchema.optional().catch(undefined),
});
export type ConversationShareErrorEnvelope = z.infer<typeof conversationShareErrorEnvelopeSchema>;

/**
 * Share TTL options: defaults and selectable ranges come from the same `capabilities` used for publishing.
 * Returns `undefined` when the server declares no range, so callers hide the selector and omit `ttl_ms`.
 */
export interface ConversationShareTtlOptions {
  defaultMs: number;
  minMs: number;
  maxMs: number;
}

export function resolveConversationShareTtlOptions(
  capabilities: Pick<ConversationShareCapabilities, "ttl_ms" | "min_ttl_ms" | "max_ttl_ms">,
): ConversationShareTtlOptions | undefined {
  const { ttl_ms: defaultMs, min_ttl_ms: minMs, max_ttl_ms: maxMs } = capabilities;
  if (minMs === undefined || maxMs === undefined || minMs > maxMs) return undefined;
  if (defaultMs < minMs || defaultMs > maxMs) return undefined;
  return { defaultMs, minMs, maxMs };
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Shared TTL presets for publish and management pages; displays only values within the server range, merged with the server default. */
export const CONVERSATION_SHARE_TTL_PRESETS_MS: readonly number[] = [
  HOUR_MS,
  DAY_MS,
  7 * DAY_MS,
  30 * DAY_MS,
];

export function conversationShareTtlChoices(options: ConversationShareTtlOptions): number[] {
  const choices = new Set(
    CONVERSATION_SHARE_TTL_PRESETS_MS.filter(
      (value) => value >= options.minMs && value <= options.maxMs,
    ),
  );
  choices.add(options.defaultMs);
  return [...choices].sort((left, right) => left - right);
}

/** Page size for management lists; matches server default and is passed explicitly to avoid relying on server defaults. Shared by Web and desktop. */
export const CONVERSATION_SHARE_MANAGE_PAGE_SIZE = 20;

/** Management API status is only `active` or `revoked`; any other value is a contract error. */
export const conversationShareManagedStatusSchema = z.enum(["active", "revoked"]);
export type ConversationShareManagedStatus = z.infer<typeof conversationShareManagedStatusSchema>;

export const conversationShareManagedItemSchema = z.object({
  share_id: z.string().trim().min(1),
  share_code: z.string().trim().min(1),
  share_url: conversationShareUrlSchema,
  title: z.string(),
  access_mode: conversationShareAccessModeSchema,
  status: conversationShareManagedStatusSchema,
  created_at: z.number().int().nonnegative(),
  expires_at: z.number().int().nonnegative(),
  /** Source session ID uploaded at publish time; absent on older servers or legacy shares. */
  source_session_id: z.string().min(1).optional(),
});
export type ConversationShareManagedItem = z.infer<typeof conversationShareManagedItemSchema>;

export const conversationShareManagedListSchema = z.object({
  items: z.array(conversationShareManagedItemSchema),
  next_cursor: z.string().min(1).optional(),
});
export type ConversationShareManagedList = z.infer<typeof conversationShareManagedListSchema>;

// Keep outbound requests strict; callers guarantee at least one field is present.
export const conversationShareManagedUpdateRequestSchema = z
  .object({
    access_mode: conversationShareAccessModeSchema.optional(),
    ttl_ms: z.number().int().positive().optional(),
  })
  .strict();
export type ConversationShareManagedUpdateRequest = z.infer<
  typeof conversationShareManagedUpdateRequestSchema
>;

export function createConversationShareSuccessEnvelopeSchema<TSchema extends z.ZodType>(
  dataSchema: TSchema,
) {
  return z.object({
    code: z.literal(0),
    // `msg` used to be `z.literal("")`: if the backend ever returned "ok", every success response would fail contract validation.
    msg: z.string(),
    data: dataSchema,
  });
}
