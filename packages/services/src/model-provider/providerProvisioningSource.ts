import { createSystemCredentialCipher } from "@pixcode/shared/credential-security";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  providerProvisioningEnvelopeSchema,
  OAUTH_SESSION_REVISION_KEY,
  SUPABASE_PROVIDER_ID,
  type ProviderProvisioningCredentialEntry,
  type ProviderProvisioningEnvelope,
} from "@pixcode/shared";
import type {
  PersonalProviderConfigRepository,
  ProviderConfigLayerSnapshot,
} from "@pixcode/provider";
import { decodeProviderConfigFile, encodeProviderConfigFile } from "@pixcode/provider-node";
import { type CredentialCipherProvider } from "../credential/providers/credentialCipherProvider.js";
import type { ISettingService } from "../setting/setting.js";

export const PROVIDER_PROVISIONING_LEGACY_OAUTH_CREDENTIAL_KEYS = [
  "oauth:active_provider",
  `oauth:${SUPABASE_PROVIDER_ID}:access_token`,
  `oauth:${SUPABASE_PROVIDER_ID}:refresh_token`,
  `oauth:${SUPABASE_PROVIDER_ID}:user_info`,
  "pixcodejwttoken",
] as const;

/** OAuth session for v3; old envelopes do not allow new fields to be declared. */
export const PROVIDER_PROVISIONING_OAUTH_CREDENTIAL_KEYS = [
  ...PROVIDER_PROVISIONING_LEGACY_OAUTH_CREDENTIAL_KEYS,
  OAUTH_SESSION_REVISION_KEY,
] as const;

export interface ProviderProvisioningSource {
  read(syncId: string): Promise<ProviderProvisioningEnvelope>;
}

export interface ProviderProvisioningSourceOptions {
  readonly personalRepository: PersonalProviderConfigRepository;
  readonly settingService: ISettingService;
  readonly credentialFilePath: string;
  readonly personalConfigFilePath: string;
  readonly cipherProvider?: CredentialCipherProvider;
}

/** Read provisionable facts from the Local Environment; the full Registry Snapshot is not read or exported. */
export function createProviderProvisioningSource(
  options: ProviderProvisioningSourceOptions,
): ProviderProvisioningSource {
  // The synchronization source will read the snapshot repeatedly; reuse the cipher to avoid re-applying for system credential access for each synchronization.
  const cipher =
    options.cipherProvider ??
    createSystemCredentialCipher({ filePath: options.credentialFilePath });
  return {
    async read(syncId: string): Promise<ProviderProvisioningEnvelope> {
      const [personal, settings, credentials] = await Promise.all([
        readProvisionablePersonalConfig(options.personalRepository, options.personalConfigFilePath),
        options.settingService.get(),
        readProvisioningCredentials(options.credentialFilePath, cipher),
      ]);
      // The default and the rules come from the same lock-holding read, and the values ​​read twice cannot be combined into a non-existent configuration version.
      const personalConfig = encodeProviderConfigFile(personal).config;
      const accountSettings = {
        providerFamilyDomain: settings.providerFamilyDomain ?? null,
        providerFamilyConnectionSelections: settings.providerFamilyConnectionSelections ?? {},
      };
      return providerProvisioningEnvelopeSchema.parse({
        schemaVersion: 3,
        syncId,
        personalConfig,
        accountSettings,
        credentials,
      });
    },
  };
}

/** Distributed reads cannot treat the memory degradation of bad files as authoritative; Source and Target use the same complete read constraints. */
export async function readProvisionablePersonalConfig(
  repository: PersonalProviderConfigRepository,
  filePath: string,
): Promise<ProviderConfigLayerSnapshot> {
  const personal = await repository.read();
  let raw: string;
  try {
    raw = await readFile(filePath, "utf8");
  } catch (error) {
    if (isFileNotFound(error)) {
      const rules = personal.models.toPersonalJSON();
      // If there is no Personal file for the first time, it is a legal empty configuration; after the existing content, the file disappears and old snapshots cannot be exported.
      if (
        personal.providers.keys().length === 0 &&
        rules.providerModelRules.length === 0 &&
        rules.manualProviderModelRules.length === 0 &&
        !personal.providerOrder?.length &&
        personal.defaultModelSelection === undefined
      )
        return personal;
    }
    throw new Error(`Local Personal Provider Config cannot be synchronized: ${filePath}`, {
      cause: error,
    });
  }
  try {
    const decoded = decodeProviderConfigFile(JSON.parse(raw) as unknown);
    const actualRevision = createHash("sha256")
      .update(JSON.stringify(encodeProviderConfigFile(decoded)))
      .digest("hex");
    if (actualRevision !== personal.revision) {
      throw new Error("Personal Provider Config changed during read");
    }
    return personal;
  } catch (error) {
    throw new Error(`Local Personal Provider Config cannot be synchronized: ${filePath}`, {
      cause: error,
    });
  }
}

async function readProvisioningCredentials(
  credentialFilePath: string,
  cipher: CredentialCipherProvider,
): Promise<ProviderProvisioningCredentialEntry[]> {
  let raw: string;
  try {
    raw = await readFile(credentialFilePath, "utf8");
  } catch (error) {
    if (isFileNotFound(error)) return [];
    throw error;
  }
  const parsed = JSON.parse(raw) as unknown;
  if (!isRecord(parsed)) {
    throw new Error("Credential Store must be a JSON object");
  }
  const allowedKeys = new Set<string>(PROVIDER_PROVISIONING_OAUTH_CREDENTIAL_KEYS);
  const entries: ProviderProvisioningCredentialEntry[] = [];
  // The Credential Store may also contain historical records that are not part of the Provisioning allowlist;
  // These records are not the facts of this synchronization, and the synchronization of legitimate account credentials cannot be blocked because their values ​​are damaged.
  // Entries in the allowlist still maintain string and decryption verification to avoid unknown content being transmitted as Secret.
  for (const [key, encrypted] of Object.entries(parsed)) {
    // OAuth certificate renewal no longer relies on the old account Key; its bad ciphertext cannot block remote login status synchronization.
    if (!allowedKeys.has(key)) continue;
    if (typeof encrypted !== "string") {
      throw new Error(`Credential allowlist value must be a string: ${key}`);
    }
    const value = await cipher.decrypt(encrypted);
    if (!value.trim()) continue;
    entries.push({ scope: "oauth-session", key, value });
  }
  return entries;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function isFileNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}

/** Only the physical keys of the Provisioning allowlist are enumerated for the target end to implement replace-allowlist deletion semantics. */
export async function listProviderProvisioningCredentialKeys(
  credentialFilePath: string,
): Promise<readonly string[]> {
  let raw: string;
  try {
    raw = await readFile(credentialFilePath, "utf8");
  } catch (error) {
    if (isFileNotFound(error)) return [];
    throw error;
  }
  const parsed = JSON.parse(raw) as unknown;
  if (!isRecord(parsed)) throw new Error("Credential Store must be a JSON object");
  const oauthKeys = new Set<string>(PROVIDER_PROVISIONING_OAUTH_CREDENTIAL_KEYS);
  return Object.keys(parsed).filter((key) => oauthKeys.has(key));
}
