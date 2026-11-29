/* eslint-disable max-lines -- Provisioning target keeps transaction and rollback invariants together. */
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { atomicWritePrivateTextFile, withFileLock } from "@pixcode/shared/node";
import {
  type PersonalProviderConfigRepository,
  type ProviderConfigLayerUpdate,
} from "@pixcode/provider";
import { decodeProviderConfigFile, encodeProviderConfigFile } from "@pixcode/provider-node";
import {
  providerProvisioningEnvelopeSchema,
  OAUTH_SESSION_REVISION_KEY,
  providerProvisioningResultSchema,
  isProviderProvisioningAccountCredentialKey,
  type ProviderProvisioningEnvelope,
  type ProviderProvisioningResult,
  type ProviderProvisioningErrorCode,
} from "@pixcode/shared";
import type { LocalCredentialService } from "#src/credential/credentialService.js";
import type { ISettingService } from "../setting/setting.js";
import type { ProviderRuntime } from "./providerRuntime.js";
import type { AccountProviderService } from "@pixcode/provider";
import type { IProviderProvisioningTargetService } from "./providerProvisioning.js";
import {
  PROVIDER_PROVISIONING_OAUTH_CREDENTIAL_KEYS,
  PROVIDER_PROVISIONING_LEGACY_OAUTH_CREDENTIAL_KEYS,
  readProvisionablePersonalConfig,
} from "./providerProvisioningSource.js";

const PROVISIONING_SCHEMA_VERSION = 1 as const;

const OAUTH_CREDENTIAL_KEYS = new Set<string>(PROVIDER_PROVISIONING_OAUTH_CREDENTIAL_KEYS);

export interface ProviderProvisioningTargetOptions {
  readonly providerRuntime: ProviderRuntime;
  readonly personalRepository: PersonalProviderConfigRepository;
  readonly accountProviderSource: Pick<AccountProviderService, "refresh">;
  readonly credentialService: Pick<LocalCredentialService, "loadMany" | "updateMany">;
  readonly settingService: ISettingService;
  readonly personalConfigFilePath: string;
  readonly stateFilePath: string;
  readonly listProvisioningCredentialKeys?: () => Promise<readonly string[]>;
}

interface ProvisioningStateRecord {
  readonly syncId: string;
  readonly result: ProviderProvisioningResult;
}

interface ProvisioningStateFile {
  readonly schemaVersion: typeof PROVISIONING_SCHEMA_VERSION;
  readonly records: readonly ProvisioningStateRecord[];
}

/** Provisioning target running in the target Environment; responsible for writing the official Store and rolling back in case of failure. */
export function createProviderProvisioningTarget(
  options: ProviderProvisioningTargetOptions,
): IProviderProvisioningTargetService {
  return {
    async apply(input: ProviderProvisioningEnvelope): Promise<ProviderProvisioningResult> {
      const envelope = providerProvisioningEnvelopeSchema.parse(input);
      return withFileLock(options.stateFilePath, async () => {
        const previousState = await readStateFile(options.stateFilePath);
        const previousResult = previousState?.records.find(
          (record) => record.syncId === envelope.syncId,
        );
        if (previousResult) {
          return {
            ...previousResult.result,
            status: "already-applied",
          } satisfies ProviderProvisioningResult;
        }

        validateCredentialEntries(envelope);
        // Schema v1 accepts the account Key field of the old Source, but the new Host no longer reads or applies it.
        // The old/manual Key remains in the original Store to avoid accidental deletion of credentials shared by other clients during upgrade synchronization.
        const oauthCredentials = envelope.credentials.filter(
          (entry) => entry.scope === "oauth-session",
        );
        await options.providerRuntime.start();
        const before = await captureBeforeState(envelope, options);
        const personalUpdate = parsePersonalConfig(envelope);
        const applied: AppliedProvisioningState = {
          settings: false,
          settingsExpected: envelope.accountSettings,
          settingsVersion: Math.max(
            Date.now(),
            (before.settings.providerFamilyDomainUpdatedAt ?? 0) + 1,
          ),
          credentials: null,
          personalConfig: false,
          personalConfigExpected: personalUpdate,
        };

        let errorCode: ProviderProvisioningErrorCode = "target-write-failed";
        try {
          // Register first and then write: Even if the underlying atomic write throws an error after the replacement is completed, it must enter the rollback set.
          applied.settings = true;
          await options.settingService.update(
            {
              providerFamilyDomainUpdatedAt: applied.settingsVersion,
              providerFamilyDomain: envelope.accountSettings.providerFamilyDomain ?? undefined,
              providerFamilyConnectionSelections:
                envelope.accountSettings.providerFamilyConnectionSelections,
            },
            {
              // Reason: Host synchronization also competes with local connection selection and commits must compare the full snapshot and version captured.
              providerFamilyDomain: before.settings.providerFamilyDomain,
              providerFamilyConnectionSelections:
                before.settings.providerFamilyConnectionSelections,
              providerFamilyDomainUpdatedAt: before.settings.providerFamilyDomainUpdatedAt ?? 0,
            },
          );

          const incomingCredentials = new Map(
            oauthCredentials.map((credential) => [credential.key, credential.value]),
          );
          const credentials = Object.fromEntries(
            Object.keys(before.credentials).map((key) => [
              key,
              incomingCredentials.get(key) ?? null,
            ]),
          );
          // revision belongs to the session commit of the target process and cannot be replayed. Source old generation creates A→B→A.
          // The same syncId has been returned with zeros written in front; each real application generates a new target generation.
          credentials[OAUTH_SESSION_REVISION_KEY] = randomUUID();
          applied.credentials = credentials;
          if (
            !(await options.credentialService.updateMany(credentials, {
              expected: before.credentials,
            }))
          ) {
            throw new Error("OAuth session modified by other operations during sync");
          }

          applied.personalConfig = true;
          await options.personalRepository.update((current) => {
            // Personal may have been edited while other fields were being written; the check and replacement must be within the same file lock.
            if (!samePersonalConfig(current, before.personal)) {
              throw new Error(
                "Personal Provider Config modified by other operations during synchronization",
              );
            }
            return personalUpdate;
          });

          errorCode = "target-refresh-failed";
          await options.accountProviderSource.refresh("provider-provisioning");
          const snapshot =
            await options.providerRuntime.registryService.refresh("provider-provisioning");
          // The disabled default is just the new session preference; treating it as a sync hard condition will cause normal SSH to be blocked by the old model/gear.
          // Preferences are retained as they are and parsed by the Host's existing recommendation logic; if actual writing/refreshing fails, the transaction will still be rolled back.

          const result = {
            syncId: envelope.syncId,
            status: "applied" as const,
            personalProviderCount: personalUpdate.providers.keys().length,
            credentialCount: oauthCredentials.length,
            configRevision: snapshot.sourceRevisions.config,
            rolledBack: false,
          } satisfies ProviderProvisioningResult;
          errorCode = "target-commit-failed";
          await writeStateFile(options.stateFilePath, appendStateRecord(previousState, result));
          return result;
        } catch (error) {
          // Perform CAS verification on each domain before rolling back; if there are other writes during the period, it is better to report
          // rollback_failed, and the user's new configuration cannot be overwritten or deleted with expired snapshots.
          const rollbackError = await rollback(before, applied, options);
          if (rollbackError) {
            return {
              syncId: envelope.syncId,
              status: "rollback_failed",
              personalProviderCount: before.personal.providers.keys().length,
              credentialCount: oauthCredentials.length,
              errorMessage: `${formatError(error)}; Rollback failed: ${formatError(rollbackError)}`,
              errorCode,
              rolledBack: false,
            } satisfies ProviderProvisioningResult;
          }
          return {
            syncId: envelope.syncId,
            status: "failed",
            personalProviderCount: before.personal.providers.keys().length,
            credentialCount: oauthCredentials.length,
            errorMessage: formatError(error),
            errorCode,
            rolledBack: true,
          } satisfies ProviderProvisioningResult;
        }
      });
    },
  };
}

interface BeforeState {
  readonly personal: ProviderConfigLayerUpdate;
  readonly settings: Awaited<ReturnType<ISettingService["get"]>>;
  readonly credentials: Readonly<Record<string, string | null>>;
}

interface AppliedProvisioningState {
  settings: boolean;
  settingsExpected: ProviderProvisioningEnvelope["accountSettings"];
  settingsVersion: number;
  credentials: Readonly<Record<string, string | null>> | null;
  personalConfig: boolean;
  personalConfigExpected: ProviderConfigLayerUpdate;
}

function parsePersonalConfig(envelope: ProviderProvisioningEnvelope): ProviderConfigLayerUpdate {
  // Envelopes and local storage reuse the official Personal codec, without creating additional field lists or mode judgments on the receiving end.
  return decodeProviderConfigFile({ schemaVersion: 1, config: envelope.personalConfig });
}

async function captureBeforeState(
  envelope: ProviderProvisioningEnvelope,
  options: ProviderProvisioningTargetOptions,
): Promise<BeforeState> {
  const [personal, settings] = await Promise.all([
    readProvisionablePersonalConfig(options.personalRepository, options.personalConfigFilePath),
    options.settingService.get(),
  ]);
  const credentialKeys = new Set<string>([
    ...OAUTH_CREDENTIAL_KEYS,
    ...((await options.listProvisioningCredentialKeys?.()) ?? []),
    ...envelope.credentials.map((entry) => entry.key),
  ]);
  const credentials = await options.credentialService.loadMany(
    [...credentialKeys].filter((key) => OAUTH_CREDENTIAL_KEYS.has(key)),
  );
  return {
    personal,
    settings,
    credentials,
  };
}

async function rollback(
  before: BeforeState,
  applied: AppliedProvisioningState,
  options: ProviderProvisioningTargetOptions,
): Promise<Error | undefined> {
  const errors: unknown[] = [];
  if (applied.personalConfig) {
    try {
      await options.personalRepository.update((current) => {
        if (samePersonalConfig(current, before.personal)) return current;
        if (!samePersonalConfig(current, applied.personalConfigExpected)) {
          throw new Error(
            "Personal Provider Config was modified by other operations during synchronization, skipping rollback",
          );
        }
        // The default selection shares a CAS with the Provider/Model; it is not possible to individually roll back the blended state or overwrite the new selection.
        return before.personal;
      });
    } catch (error) {
      errors.push(error);
    }
  }
  if (applied.credentials) {
    try {
      const current = await options.credentialService.loadMany(Object.keys(before.credentials));
      if (!sameCredentials(current, before.credentials)) {
        // Comparison and rollback writing are completed within the same credential lock; the entire group is retained during concurrent logins, and the two generations of sessions are not spliced ​​key by key.
        if (
          !(await options.credentialService.updateMany(
            { ...before.credentials, [OAUTH_SESSION_REVISION_KEY]: randomUUID() },
            { expected: applied.credentials },
          ))
        ) {
          throw new Error(
            "OAuth session modified by other operations during sync, skipping entire set of rollbacks",
          );
        }
      }
    } catch (error) {
      errors.push(error);
    }
  }
  if (applied.settings) {
    try {
      const current = await options.settingService.get();
      const previousSettings = toProvisioningAccountSettings(before.settings);
      if (sameAccountSettings(current, previousSettings)) {
        // The write failure occurred before disk placement, and the target was already in the state before rollback.
      } else if (
        !sameAccountSettings(current, applied.settingsExpected) ||
        (current.providerFamilyDomainUpdatedAt ?? 0) !== applied.settingsVersion
      ) {
        errors.push(
          new Error(
            "Account Settings were modified by other operations during synchronization, skipping rollback",
          ),
        );
      } else {
        await options.settingService.update(
          {
            providerFamilyDomain: before.settings.providerFamilyDomain,
            providerFamilyConnectionSelections: before.settings.providerFamilyConnectionSelections,
          },
          {
            // Reason: There is still a race condition between ownership checking and writing, and rollback must also compare this submitted version within the lock.
            providerFamilyDomain: current.providerFamilyDomain,
            providerFamilyConnectionSelections: current.providerFamilyConnectionSelections,
            providerFamilyDomainUpdatedAt: applied.settingsVersion,
          },
        );
      }
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length > 0) {
    return new Error(errors.map(formatError).join(";"));
  }
  try {
    await options.accountProviderSource.refresh("provider-provisioning-rollback");
    await options.providerRuntime.registryService.refresh("provider-provisioning-rollback");
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
  return undefined;
}

function samePersonalConfig(
  left: ProviderConfigLayerUpdate,
  right: ProviderConfigLayerUpdate,
): boolean {
  return (
    JSON.stringify(encodeProviderConfigFile(left)) ===
    JSON.stringify(encodeProviderConfigFile(right))
  );
}

function toProvisioningAccountSettings(
  settings: Awaited<ReturnType<ISettingService["get"]>>,
): ProviderProvisioningEnvelope["accountSettings"] {
  return {
    providerFamilyDomain: settings.providerFamilyDomain ?? null,
    providerFamilyConnectionSelections: settings.providerFamilyConnectionSelections ?? {},
  };
}

function sameAccountSettings(
  current: Awaited<ReturnType<ISettingService["get"]>>,
  expected: ProviderProvisioningEnvelope["accountSettings"],
): boolean {
  return JSON.stringify(toProvisioningAccountSettings(current)) === JSON.stringify(expected);
}

function sameCredentials(
  left: Readonly<Record<string, string | null>>,
  right: Readonly<Record<string, string | null>>,
): boolean {
  return Object.keys(right).every((key) => left[key] === right[key]);
}

function validateCredentialEntries(envelope: ProviderProvisioningEnvelope): void {
  const seen = new Set<string>();
  const oauthKeys =
    envelope.schemaVersion === 3
      ? OAUTH_CREDENTIAL_KEYS
      : new Set<string>(PROVIDER_PROVISIONING_LEGACY_OAUTH_CREDENTIAL_KEYS);
  for (const entry of envelope.credentials) {
    if (seen.has(entry.key)) throw new Error(`Repeat Provisioning Credential key: ${entry.key}`);
    seen.add(entry.key);
    const allowed =
      (entry.scope === "oauth-session" && oauthKeys.has(entry.key)) ||
      (entry.scope === "account-provider" && isProviderProvisioningAccountCredentialKey(entry.key));
    if (!allowed) throw new Error(`Credential key not allowed to be synchronized: ${entry.key}`);
  }
}

async function readStateFile(filePath: string): Promise<ProvisioningStateFile | null> {
  try {
    const parsed = JSON.parse(await readFile(filePath, "utf8")) as Record<string, unknown>;
    if (parsed.schemaVersion !== PROVISIONING_SCHEMA_VERSION) {
      return null;
    }
    const rawRecords = Array.isArray(parsed.records)
      ? parsed.records
      : parsed.syncId && parsed.result
        ? [{ syncId: parsed.syncId, result: parsed.result }]
        : [];
    const records = rawRecords.flatMap((record) => {
      if (typeof record !== "object" || record === null) return [];
      const candidate = record as Record<string, unknown>;
      if (typeof candidate.syncId !== "string" || !candidate.syncId.trim()) return [];
      const result = providerProvisioningResultSchema.safeParse(candidate.result);
      return result.success ? [{ syncId: candidate.syncId, result: result.data }] : [];
    });
    return { schemaVersion: PROVISIONING_SCHEMA_VERSION, records };
  } catch (error) {
    if (isFileNotFound(error)) return null;
    return null;
  }
}

function appendStateRecord(
  previousState: ProvisioningStateFile | null,
  result: ProviderProvisioningResult,
): ProvisioningStateFile {
  const records = [
    ...(previousState?.records ?? []).filter((record) => record.syncId !== result.syncId),
    { syncId: result.syncId, result },
  ];
  return {
    schemaVersion: PROVISIONING_SCHEMA_VERSION,
    records,
  };
}

function writeStateFile(filePath: string, state: ProvisioningStateFile): Promise<void> {
  return atomicWritePrivateTextFile(filePath, `${JSON.stringify(state, null, 2)}\n`);
}

function isFileNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
