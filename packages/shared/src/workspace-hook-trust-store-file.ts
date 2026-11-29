import { z } from "zod";

/**
 * Workspace Hook Trust store file format (`workspace-hook-trust-v1.json`)
 * Single authority schema.
 *
 * The full schema cannot exist only in contracts (CLI side, zod3):
 * The services layer cannot rely on packages under apps, so it has to hand-write local field verification (just see
 * workspaceIdentity and digest shape). The result is the same "JSON is legal but the structure is illegal"
 * store files, runtime/adapters are judged corrupt (fail-closed blocks all), services
 * However, the digest is displayed as trusted - the UI displays "Trusted" and the execution layer always rejects it.
 * And it cannot be diagnosed through a unified path. The trust store is a permission boundary and all consumers must trust the same
 * The documentation reaches the same conclusion, so the schema sinks to shared as single-source, contracts side
 * re-export This module maintains compatibility with existing import paths.
 *
 * Note: contracts and this module belong to two instances of zod3 / zod4 respectively. This schema must not be used
 * Composite reference to zod3 schema inside contracts (currently re-export only, no composition).
 */

export const WORKSPACE_HOOK_TRUST_STORE_SCHEMA_VERSION = 1 as const;

/** Consistent with contracts' workspaceHookEventNameSchema (7 existing events). */
const workspaceHookEventNameSchema = z.enum([
  "SessionStart",
  "UserPromptSubmit",
  "PreToolUse",
  "PermissionRequest",
  "PostToolUse",
  "PostToolUseFailure",
  "Stop",
]);

const nonEmptyStringSchema = z.string().trim().min(1);
const sha256DigestSchema = z.string().regex(/^[a-f0-9]{64}$/u);
const nonnegativeIntegerSchema = z.number().int().nonnegative();

export const workspaceHookTrustRecordSchema = z
  .object({
    workspaceIdentity: nonEmptyStringSchema,
    hookDeclarationDigest: sha256DigestSchema,
    digestAlgorithm: z.literal("sha256"),
    decision: z.literal("trusted"),
    grantedAt: z.string().datetime(),
    lastUsedAt: z.string().datetime().optional(),
    bundleDigestAtGrant: sha256DigestSchema.optional(),
    eventAtGrant: workspaceHookEventNameSchema,
    displayCommandAtGrant: nonEmptyStringSchema,
    sourcePathAtGrant: nonEmptyStringSchema,
    sourceDiscoveryOrderAtGrant: nonnegativeIntegerSchema.optional(),
    matcherAtGrant: z.string().nullable().optional(),
    matcherIndexAtGrant: nonnegativeIntegerSchema.optional(),
    hookIndexAtGrant: nonnegativeIntegerSchema.optional(),
    appVersionAtGrant: nonEmptyStringSchema.optional(),
  })
  .strict();
export type WorkspaceHookTrustRecord = z.infer<typeof workspaceHookTrustRecordSchema>;

export const workspaceHookTrustStoreFileSchema = z
  .object({
    schemaVersion: z.literal(WORKSPACE_HOOK_TRUST_STORE_SCHEMA_VERSION),
    records: z.array(workspaceHookTrustRecordSchema),
  })
  .strict()
  .superRefine((store, context) => {
    const keys = store.records.map(
      (record) => `${record.workspaceIdentity}\u0000${record.hookDeclarationDigest}`,
    );
    if (new Set(keys).size !== keys.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["records"],
        message: "workspace identity and declaration digest keys must be unique",
      });
    }
  });
export type WorkspaceHookTrustStoreFile = z.infer<typeof workspaceHookTrustStoreFileSchema>;

export type WorkspaceHookTrustStoreParseResult =
  | { status: "ok"; file: WorkspaceHookTrustStoreFile }
  | { status: "invalid" };

/**
 * Parse trust store file contents. JSON syntax errors and schema verification failures are unified into
 * `invalid`——The two are equivalent in consumption semantics: the file is not trusted and must fail-closed,
 * No partial results may be returned.
 */
export function parseWorkspaceHookTrustStoreContent(
  content: string,
): WorkspaceHookTrustStoreParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content) as unknown;
  } catch {
    return { status: "invalid" };
  }
  const result = workspaceHookTrustStoreFileSchema.safeParse(parsed);
  if (!result.success) return { status: "invalid" };
  return { status: "ok", file: result.data };
}
