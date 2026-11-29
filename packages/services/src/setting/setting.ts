import type { AppSettings } from "@pixcode/shared";
import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";

/** Host private assembly port: only reads the local submitted directory, prohibits recursive reading of settings or network. */
export type WorkspaceSettingsProjection = Pick<
  AppSettings,
  "lastActiveWorkspace" | "lastWorkspaceSession" | "recentProjects" | "lastActiveTabIndex"
>;

export interface ISettingService {
  get(): Promise<AppSettings>;
  /** Full connection mapping writes must pass in the original snapshot and operating versions; the service compares and increments the versions within the lock. */
  update(
    patch: Partial<AppSettings>,
    expectedAccountSettings?: Pick<
      AppSettings,
      | "providerFamilyDomain"
      | "providerFamilyConnectionSelections"
      | "providerFamilyDomainUpdatedAt"
    >,
  ): Promise<void>;
  /** Change the data base directory: copy data from old → new location, then persist the setting. */
  updateDataBaseDir(newDir: string | undefined): Promise<void>;
  /**
   * Read the user-defined instruction (personalized) file `~/.pixcode/AGENTS.md`.
   * Empty content is returned when the file is missing; filePath is used to check whether it is consistent with the actual reading path of the Agent.
   */
  getUserInstructions(): Promise<{ content: string; filePath: string }>;
  /** Atomicly write user-defined instruction (personalized) files and create `~/.pixcode` directories on demand. */
  saveUserInstructions(content: string): Promise<{ filePath: string }>;
}

export const ISettingService = createServiceDescriptor<ISettingService>(ServiceChannels.Setting);
