import { z } from "zod";
import {
  modelExecutionSelectionFallbackReasonSchema,
  type ModelExecutionSelectionFallback,
} from "./model-execution.js";
import type { ModelSelection } from "./model-selection.js";
import type { ProviderFamilyDomain } from "./model-provider-family.js";

/**
 * Business error code returned by the acceleration gateway when a card expires mid-turn (HTTP 400 / `provider_code=3402`).
 * See `docs/highspeed/highspeed-card-spec.md`: preserve context and fall back to the original model to finish the turn.
 */
export const HIGHSPEED_CARD_EXPIRED_PROVIDER_ERROR_CODE = "3402";

/**
 * Hidden built-in provider for acceleration cards; endpoints and model lists are provided by PixCode Built-in Provider Config
 * (`config/provider/pixcode-builtin.json`), and only cross-layer IDs live here.
 * Split by account family just like Off-Peak: cards are drawn from the current account's Coding Plan entitlements and never migrate silently across families.
 */
export const HIGHSPEED_PROVIDER_IDS: Readonly<Record<string, string>> = {};

export function resolveHighspeedProviderId(family: ProviderFamilyDomain): string {
  return HIGHSPEED_PROVIDER_IDS[family] ?? `account:${family}-highspeed-card`;
}

/**
 * Determines whether a selection points to an acceleration-card provider. After splitting by family, comparing against a single constant
 * would misclassify an account's card as non-accelerated during queue promotion and silently drop it.
 */
export function isHighspeedProviderId(providerId: string | undefined): boolean {
  if (providerId === undefined) return false;
  return /^account:.+-highspeed-card$/.test(providerId);
}

/**
 * Provider contract value for draw body: server highspeed allowlist accepts only built-in Coding Plan identities.
 * PixCode currently has no built-in Coding Plan account providers, so the allowlist is empty and resolution always returns `null` to fall back.
 */
export const HIGHSPEED_DRAW_PROVIDER_IDS: Readonly<Record<string, string>> = {};

const HIGHSPEED_DRAW_PROVIDER_ID_BY_PROVIDER_ID = new Map<string, string>();

/** Resolves a session-selected provider ID to an allowlisted draw body provider value; returns `null` on miss. */
export function resolveHighspeedDrawProviderId(providerId: string): string | null {
  return HIGHSPEED_DRAW_PROVIDER_ID_BY_PROVIDER_ID.get(providerId) ?? null;
}

export const highspeedCardSchema = z.object({
  card_id: z.string().min(1),
  task_id: z.string().min(1),
  provider: z.string().min(1),
  model: z.string().min(1),
  issued_at: z.number().int().nonnegative(),
  expires_at: z.number().int().nonnegative(),
});

/**
 * Protocol-level card snapshot written to `message.data`. Version field preserves permissive reading of older messages.
 */
export const highspeedMessageMetaSchema = z
  .object({
    schemaVersion: z.literal(1),
    cardId: z.string().min(1),
    ownerKey: z
      .string()
      .regex(/^v1:[a-f0-9]{64}$/)
      .optional(),
    taskId: z.string().min(1),
    provider: z.string().min(1),
    model: z.string().min(1),
    issuedAt: z.number().int().nonnegative(),
    expiresAt: z.number().int().nonnegative(),
    /** Regular Pro/Max decode TPS sampled from Coding Plan health check when sending this turn. */
    regularTps: z.number().positive().optional(),
    /** Completion metrics; written atomically by the same CLI persistence update. */
    outputTokens: z.number().int().nonnegative().optional(),
    durationMs: z.number().nonnegative().optional(),
    /** Card-level average completion TPS sampled from Highspeed healthy usage after card expiry. */
    highspeedTps: z.number().positive().optional(),
    savedDurationMs: z.number().nonnegative().optional(),
    /** True duration breakdown aggregated by CLI from runtime events; client falls back to 20/80 estimate when absent. */
    modelDurationMs: z.number().nonnegative().optional(),
    toolDurationMs: z.number().nonnegative().optional(),
    otherDurationMs: z.number().nonnegative().optional(),
    /** Timestamp when mid-turn accelerated request failed and fell back to regular model; used only for projection fallback hint without altering share stats. */
    fallbackAt: z.number().int().nonnegative().optional(),
    /** Fallback reason: card expired or other acceleration failure; Renderer picks prompt copy accordingly, defaulting legacy data to card expired. */
    fallbackReason: modelExecutionSelectionFallbackReasonSchema.optional(),
  })
  .strict();

export const highspeedDrawRequestSchema = z.object({
  task_id: z.string().min(1),
  provider: z.string().min(1),
  model: z.string().min(1),
});

export const highspeedDrawResponseSchema = z.object({
  code: z.number().int(),
  msg: z.string(),
  data: z.object({
    card: highspeedCardSchema.nullable(),
    next_draw_at: z.number().int().nonnegative(),
  }),
});

export const highspeedHealthyResponseSchema = z.object({
  code: z.number().int(),
  msg: z.string(),
  data: z.object({
    card_id: z.string().min(1),
    prompt_tokens: z.number().int().nonnegative(),
    completion_tokens: z.number().int().nonnegative(),
    duration_seconds: z.number().int().nonnegative(),
  }),
});

export type HighspeedCardApi = z.infer<typeof highspeedCardSchema>;
export type HighspeedMessageMeta = z.infer<typeof highspeedMessageMetaSchema>;
export type HighspeedDrawRequest = z.infer<typeof highspeedDrawRequestSchema>;
export type HighspeedDrawResponse = z.infer<typeof highspeedDrawResponseSchema>;
export type HighspeedHealthyResponse = z.infer<typeof highspeedHealthyResponseSchema>;

export interface HighspeedCardUsage {
  cardId: string;
  promptTokens: number;
  completionTokens: number;
  durationSeconds: number;
}

export interface HighspeedCardSnapshot {
  cardId: string;
  ownerKey?: string;
  taskId: string;
  provider: string;
  model: string;
  issuedAt: number;
  expiresAt: number;
  regularTps?: number;
}

export type HighspeedPrepareFallbackReason =
  | "automation"
  | "cooldown"
  | "draw-miss"
  | "draw-timeout"
  | "expired"
  | "foreign-card"
  | "no-coding-plan"
  | "unavailable";

export interface HighspeedPrepareTurnParams {
  taskId: string;
  /**
   * Provider ID of the session's model selection. The draw body `provider` contract requires an
   * allowlisted built-in Coding Plan identity, resolved by the service layer before sending;
   * callers must not pass the allowlist value directly or forward the full `providerId`
   * (forwarding fails server allowlist validation with 3001 parameter error).
   */
  providerId: string;
  /**
   * Session's currently selected model. In addition to the provider allowlist, the model must belong
   * to the selected Coding Plan provider's catalog (Built-in Provider Config projection) to initiate
   * a new draw; stale `(coding-plan provider, retired model)` pairs degrade as `unavailable` (spec §3 rule 14).
   */
  model: string;
  /**
   * Effective reasoning level for the session. Acceleration swaps only endpoints, not models, so the card's
   * `modelSelection` must carry the same `reasoningLevel`; otherwise CLI Registry rejects the execution selection
   * as `reasoning-level-missing` and throws "Reasoning level is required", failing the entire turn.
   * Omit when the model has no reasoning levels (do not write `options`).
   */
  reasoningLevel?: string;
  /** Indicates only that this turn was dispatched by Automation; never substitute the sticky `cronAutomationId` on Task. */
  automationId?: string;
  waitBudgetMs?: number;
}

/**
 * Per-turn acceleration execution material. Static facts (endpoint, API shape, model capabilities) come from Built-in Provider Config;
 * this carries only "which model was selected for this turn" and "dynamic auth for this execution", never provider definitions.
 */
export interface HighspeedTurnExecution {
  modelSelection: ModelSelection;
  requestAuth: { apiKey: string; headers: Record<string, string> };
  /**
   * Fall back to the original model to finish the turn if any accelerated request fails; card expiry (3402) and other failures report distinct reasons per spec.
   * Fallback `target` is the submitted selection at draw time (original session model + level); CLI prefers it and falls back to the sticky session selection if absent.
   */
  selectionFallback: ModelExecutionSelectionFallback;
}

export type HighspeedPrepareTurnResult =
  | {
      kind: "accelerated";
      card: HighspeedCardSnapshot;
      nextDrawAt: number;
      /** Mocks preserve only acceleration business semantics and can omit this field to use normal session inference routing. */
      execution?: HighspeedTurnExecution;
    }
  | {
      kind: "fallback";
      reason: HighspeedPrepareFallbackReason;
      card?: HighspeedCardSnapshot;
      nextDrawAt: number | null;
    };

export interface HighspeedServiceSnapshot {
  card: HighspeedCardSnapshot | null;
  nextDrawAt: number | null;
  drawing: boolean;
}

export type HighspeedMockScenario =
  | "hit-fast"
  | "miss"
  | "hit-after-timeout"
  | "hit-invalid-model"
  | "hit-queue-edit"
  | "existing-foreign-task-card"
  | "expired-card";
