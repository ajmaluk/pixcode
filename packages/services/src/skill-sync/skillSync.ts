import type { SkillDataSyncPayload } from "@pixcode/shared";
import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";
import type { IDataSyncCategoryService } from "../data-sync/contract.js";

/** Skill synchronization service: The data synchronization pop-up window uses the unified shape of IDataSyncCategoryService. */
export type ISkillSyncService = IDataSyncCategoryService<SkillDataSyncPayload>;

export const ISkillSyncService = createServiceDescriptor<ISkillSyncService>(
  ServiceChannels.SkillSync,
);
