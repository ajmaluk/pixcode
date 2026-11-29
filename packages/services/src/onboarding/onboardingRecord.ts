import type {
  OnboardingRecordEntry,
  OnboardingRecordEntryInput,
  OnboardingRecordFile,
  OnboardingDecision,
} from "@pixcode/shared";
import { ServiceChannels, type AppSettings } from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";

/** When the login state changes, press record to backfill the field range of settings (settings is still the only source of truth at runtime). */
export interface OnboardingSettingsSyncPatch {
  onboardingOccupation?: AppSettingsPatchOccupation;
  proactiveSuggestionsEnabled?: boolean;
  memoryEnabled?: boolean;
}

type AppSettingsPatchOccupation = NonNullable<AppSettings["onboardingOccupation"]>;

export interface IOnboardingRecordService {
  /**
   * Add a boot completion record. Create and solidify deviceMid when the file does not exist (the value in the file will be used as the authority later);
   * The userId is completed internally by the service according to the current login status and is not passed by the caller.
   */
  appendRecord(deviceMid: string, entry: OnboardingRecordEntryInput): Promise<void>;
  /** Trigger judgment: true when the current user (login→userId; apikey/not logged in→null) has no corresponding record or the file does not exist. */
  shouldOnboard(deviceMid: string): Promise<boolean>;
  /** Persistence is dismissed when the user closes the first boot; it is a no-op when there is already a response. */
  dismissOnboarding(deviceMid: string): Promise<void>;
  /**
   * Login claim: When there is no entry for the current userId and there is an anonymous (null) entry, the null entry is handed over to the userId.
   * (Rewrite rather than copy to avoid double entries from the same boot behavior polluting upload statistics). The same person answered "Not logged in once → Log in"
   * You will no longer be booted again as a new user; it is expected that booting will be triggered again after losing records in anonymous mode.
   * It is an idempotent no-op operation when not logged in (userId=null) or when there is already an entry.
   */
  claimAnonymousRecord(): Promise<void>;
  /** The most recent answer of the current user (pre-filled when the guide is opened again); if there is no record, null is returned. */
  getLatestEntry(): Promise<OnboardingRecordEntry | null>;
  /**
   * Synchronize the current user's latest answer in the record back to settings (change the account to restore the user's occupation/preferences,
   * The content of the recommended area switches accordingly). Skip the null fields and backfill them by conservative default (occupation other, preference off),
   * Consistent with boot skip behavior; settings are not changed when the user has no records.
   */
  syncSettingsFromRecord(): Promise<OnboardingSettingsSyncPatch | null>;
  /**
   * After the user manually modifies the preferences, the record is written back in reverse (the record maintains "the user's latest preferences",
   * Consistent with the settings manual entry, number change synchronization will not revive a closed switch). Ignore if there are no entries for the current user.
   */
  updateRecordPreferences(
    patch: Partial<
      Pick<OnboardingRecordEntryInput, "memoryEnabled" | "proactiveSuggestionsEnabled">
    >,
  ): Promise<void>;
  /** Read the entire record file (used by the subsequent upload server); return null if the file does not exist. */
  getRecords(): Promise<OnboardingRecordFile | null>;
  /** Delete log files (for debugging). */
  clearRecords(): Promise<void>;
}

/** Factory input parameters: userId parsing and injection (oauthCredentialRepo is used for formal assembly and stubs are used for testing). */
export interface CreateOnboardingRecordServiceOptions {
  loadUserId: () => Promise<string | null>;
  hasExistingLocalTask: () => Promise<boolean>;
}

export type OnboardingRecordServiceFactory = (
  options: CreateOnboardingRecordServiceOptions,
) => IOnboardingRecordService;

export const IOnboardingRecordService = createServiceDescriptor<IOnboardingRecordService>(
  ServiceChannels.OnboardingRecord,
);

export type {
  OnboardingDecision,
  OnboardingRecordEntry,
  OnboardingRecordEntryInput,
  OnboardingRecordFile,
};
