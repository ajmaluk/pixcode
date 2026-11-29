import { z } from "zod";
import { parsePluginStoreOrder, type PluginStoreOrder } from "./pluginStoreOrder.js";

/** Bubble copy: locale tag -> plain text; contains only validated entries, with no client-side default copy. */
export type DraftModelMigrationNotice = Readonly<Record<string, string>>;

/** Draft model migration rule pushed by ops; see docs/chat/draft-model-migration.md for semantics. */
export interface DraftModelMigrationRule {
  revision: number;
  targetModelId: string;
  sourceModelIds?: string[];
  /** No bubble is shown when omitted or no valid entries exist; migration proceeds normally. */
  notice?: DraftModelMigrationNotice;
}

/** Only explicitly opted-in public fields enter the service snapshot; account or provider configs are never forwarded. */
export interface ClientConfigSnapshot {
  pluginStoreOrder: PluginStoreOrder | null;
  zsrcUrl: string | null;
  uiPluginRecommendations: { pluginId: string; surfaceId: string }[];
  draftModelMigration: DraftModelMigrationRule | null;
}

/** Refresh interval is part of the reader's caching policy and does not enter the public snapshot. */
export interface ClientConfigResponse {
  snapshot: ClientConfigSnapshot;
  refreshIntervalMs: number;
}

const uiPluginRecommendationsSchema = z.array(
  z.object({
    pluginId: z.string().trim().min(1),
    surfaceId: z.string().trim().min(1),
  }),
);

const migrationModelIdSchema = z.string().trim().min(1);
// Any invalid migration field invalidates the entire rule so a partial rule cannot switch drafts to an undeclared model; notice is validated per entry separately.
const draftModelMigrationSchema = z.object({
  revision: z.number().int().positive(),
  targetModelId: migrationModelIdSchema,
  sourceModelIds: z.array(migrationModelIdSchema).min(1).optional(),
});

const NOTICE_LOCALE_PATTERN = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
const NOTICE_MAX_CHARACTERS = 256;
const NOTICE_LINE_BREAK_PATTERN = /[\r\n\u2028\u2029]/;

// Notice copy is advisory only: drop invalid entries individually, and treat an unusable table as unconfigured without invalidating the migration rule.
function parseDraftModelMigrationNotice(value: unknown): DraftModelMigrationNotice | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const entries = Object.entries(value).flatMap(([locale, text]) => {
    if (!NOTICE_LOCALE_PATTERN.test(locale) || typeof text !== "string") return [];
    const trimmed = text.trim();
    return trimmed &&
      Array.from(trimmed).length <= NOTICE_MAX_CHARACTERS &&
      !NOTICE_LINE_BREAK_PATTERN.test(trimmed)
      ? [[locale, trimmed] as const]
      : [];
  });
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

function parseDraftModelMigration(value: unknown): DraftModelMigrationRule | null {
  const rule = draftModelMigrationSchema.safeParse(value).data;
  if (!rule) return null;
  const notice = parseDraftModelMigrationNotice((value as { notice?: unknown }).notice);
  return notice ? { ...rule, notice } : rule;
}

const zsrcSchema = z.object({
  url: z
    .string()
    .trim()
    .url()
    .refine((value) => /^https?:\/\//i.test(value)),
});

// Ops can tune refresh down to minutes; cap remains at the original 1 hour, and missing/invalid values cannot make clients poll faster or slower than before.
const REFRESH_INTERVAL_DEFAULT_SECONDS = 3600;
const REFRESH_INTERVAL_MIN_SECONDS = 60;
const REFRESH_INTERVAL_MAX_SECONDS = 3600;

/** Shared by ClientConfigService and Built-in refresh; input is response data.configs. */
export function resolveClientConfigRefreshIntervalMs(configs: unknown): number {
  const value =
    configs && typeof configs === "object" && !Array.isArray(configs)
      ? (configs as Record<string, unknown>).clientConfigRefreshIntervalSeconds
      : undefined;
  const seconds =
    typeof value === "number" && Number.isFinite(value) && value > 0
      ? Math.min(
          Math.max(Math.floor(value), REFRESH_INTERVAL_MIN_SECONDS),
          REFRESH_INTERVAL_MAX_SECONDS,
        )
      : REFRESH_INTERVAL_DEFAULT_SECONDS;
  return seconds * 1000;
}

export const clientConfigReadOptionsSchema = z.object({
  forceRefresh: z.boolean().optional(),
});
export type ClientConfigReadOptions = z.infer<typeof clientConfigReadOptionsSchema>;

const envelopeSchema = z.object({
  code: z.literal(0),
  data: z
    .object({
      configs: z
        .object({
          pluginStoreOrder: z.unknown().optional(),
          zsrc: z.unknown().optional(),
          uiPluginRecommendations: z.unknown().optional(),
          draftModelMigration: z.unknown().optional(),
          clientConfigRefreshIntervalSeconds: z.unknown().optional(),
        })
        .nullish(),
    })
    .nullish(),
});

export function parseClientConfigResponse(payload: unknown): ClientConfigResponse {
  const parsed = envelopeSchema.safeParse(payload);
  if (!parsed.success) throw new Error("Invalid public client config response");
  const configs = parsed.data.data?.configs;
  return {
    snapshot: {
      pluginStoreOrder: parsePluginStoreOrder(configs?.pluginStoreOrder),
      uiPluginRecommendations:
        uiPluginRecommendationsSchema.safeParse(configs?.uiPluginRecommendations).data ?? [],
      zsrcUrl: zsrcSchema.safeParse(configs?.zsrc).data?.url ?? null,
      draftModelMigration: parseDraftModelMigration(configs?.draftModelMigration),
    },
    refreshIntervalMs: resolveClientConfigRefreshIntervalMs(configs),
  };
}

export function parseClientConfigSnapshot(payload: unknown): ClientConfigSnapshot {
  return parseClientConfigResponse(payload).snapshot;
}
