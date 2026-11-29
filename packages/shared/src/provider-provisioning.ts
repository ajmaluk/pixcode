import { z } from "zod";
import { modelSelectionSchema } from "./model-selection.js";
import { providerFamilyConnectionSelectionSettingsSchema } from "./provider-family-connection-selection.js";

const nonEmptyString = z.string().trim().min(1);

export const providerProvisioningTriggerSchema = z.enum([
  "environment-online",
  "personal-config",
  "configured-default",
  "account-settings",
  "credential",
  // User-triggered retry in the "Model Providers" category of the Data Sync page after the latest failure; emitted only by the Main coordinator.
  "user-retry",
]);
export type ProviderProvisioningTrigger = z.infer<typeof providerProvisioningTriggerSchema>;

/** Credential categories allowed to be transferred across Environments during provisioning. */
export const providerProvisioningCredentialScopeSchema = z.enum([
  "oauth-session",
  "account-provider",
]);

export type ProviderProvisioningCredentialScope = z.infer<
  typeof providerProvisioningCredentialScopeSchema
>;

/** Used only to validate legacy schema v1 envelopes; new Sources do not export and new Targets do not apply these historical keys. */
export function isProviderProvisioningAccountCredentialKey(key: string): boolean {
  const normalized = key.trim();
  return normalized === key && /^account-provider:.+:api-key$/.test(normalized);
}

/** Envelope for Personal Config; specific fields are re-validated by @pixcode/provider in the target Environment. */
export const providerProvisioningPersonalConfigSchema = z
  .object({
    providerConfigRules: z.object({ providerRules: z.array(z.unknown()) }).strict(),
    modelConfigRules: z
      .object({
        providerModelRules: z.array(z.unknown()),
        manualProviderModelRules: z.array(z.unknown()),
      })
      .strict(),
    providerOrder: z.array(nonEmptyString).optional(),
    defaultModelSelection: modelSelectionSchema.optional(),
  })
  .strict();

export type ProviderProvisioningPersonalConfig = z.infer<
  typeof providerProvisioningPersonalConfigSchema
>;

export const providerProvisioningAccountSettingsSchema = z
  .object({
    providerFamilyDomain: z.string().nullable(),
    providerFamilyConnectionSelections: providerFamilyConnectionSelectionSettingsSchema,
  })
  .strict();

export type ProviderProvisioningAccountSettings = z.infer<
  typeof providerProvisioningAccountSettingsSchema
>;

export const providerProvisioningCredentialEntrySchema = z
  .object({
    scope: providerProvisioningCredentialScopeSchema,
    key: nonEmptyString,
    value: z.string(),
  })
  .strict();

export type ProviderProvisioningCredentialEntry = z.infer<
  typeof providerProvisioningCredentialEntrySchema
>;

export const providerProvisioningEnvelopeSchema = z
  .object({
    // v3 carries domestic/linked sessions as a group; legacy Targets must reject unknown versions before any writes.
    schemaVersion: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    syncId: nonEmptyString,
    personalConfig: providerProvisioningPersonalConfigSchema,
    accountSettings: providerProvisioningAccountSettingsSchema,
    credentials: z.array(providerProvisioningCredentialEntrySchema).max(256),
  })
  .strict()
  .refine(
    (value) =>
      value.schemaVersion === 1 ||
      value.credentials.every((entry) => entry.scope === "oauth-session"),
    { message: "Provisioning v2/v3 only accepts OAuth credentials", path: ["credentials"] },
  );

export type ProviderProvisioningEnvelope = z.infer<typeof providerProvisioningEnvelopeSchema>;

/** Only fixed stage codes are passed across processes; remote free-form text must not be exposed as public diagnostics. */
export const providerProvisioningErrorCodeSchema = z.enum([
  "source-read-failed",
  "target-call-failed",
  "target-write-failed",
  "target-refresh-failed",
  "target-commit-failed",
  "target-apply-failed",
  "capability-unavailable",
  "session-unavailable",
  "host-execution-failed",
]);
export type ProviderProvisioningErrorCode = z.infer<typeof providerProvisioningErrorCodeSchema>;

/** Trigger source notified to Main after Host saves local Source; initial online and user retries are generated only by the Main coordinator itself. */
export type ProviderProvisioningSourceTrigger = Exclude<
  ProviderProvisioningTrigger,
  "environment-online" | "user-retry"
>;

/**
 * Latest execution result kept in memory by the Main coordinator per lane (Environment key), queried by sourceServerId.
 * Flows only locally between Main -> Host -> Renderer; not persisted, and excluded from remote workspace RPC contracts and mobile allowlists.
 * - `none`: no lane is registered for this device (no project on this device is open locally); neither dispatch nor retry is possible.
 * - `present`: a lane exists; `running` indicates whether a drain is currently executing; `lastResult` contains only timestamp, outcome, and fixed stage code, with no secrets.
 */
export const providerProvisioningLaneStatusSchema = z.discriminatedUnion("lane", [
  z.object({ lane: z.literal("none") }).strict(),
  z
    .object({
      lane: z.literal("present"),
      running: z.boolean(),
      lastResult: z
        .object({
          at: z.number().int().nonnegative(),
          outcome: z.enum(["success", "failed"]),
          errorCode: providerProvisioningErrorCodeSchema.optional(),
        })
        .strict()
        .optional(),
    })
    .strict(),
]);
export type ProviderProvisioningLaneStatus = z.infer<typeof providerProvisioningLaneStatusSchema>;

export const providerProvisioningResultSchema = z
  .object({
    syncId: nonEmptyString,
    status: z.enum(["applied", "already-applied", "unsupported", "failed", "rollback_failed"]),
    personalProviderCount: z.number().int().nonnegative(),
    credentialCount: z.number().int().nonnegative(),
    configRevision: nonEmptyString.optional(),
    errorMessage: z.string().optional(),
    errorCode: providerProvisioningErrorCodeSchema.optional(),
    rolledBack: z.boolean(),
  })
  .strict();

export type ProviderProvisioningResult = z.infer<typeof providerProvisioningResultSchema>;
