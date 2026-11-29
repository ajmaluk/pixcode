import type { UserConfigSyncCategory, UserConfigSyncPayloadMap } from "@pixcode/shared";
import { createCommandDataSyncMethods } from "./commandDataSync.js";
import type { IDataSyncCategoryService, IUserConfigSyncService } from "./contract.js";
import { createHookDataSyncMethods } from "./hookDataSync.js";
import { createSubagentDataSyncMethods } from "./subagentDataSync.js";

type CategoryMethods = {
  [C in UserConfigSyncCategory]: IDataSyncCategoryService<UserConfigSyncPayloadMap[C]>;
};

/**
 * User configuration synchronization channel: implementation assigned to each category by category (new categories are appended to categories).
 * Category comes from RPC and is verified at runtime; unknown values ​​directly report an error without falling back to any category.
 */
export function createUserConfigSyncService(): IUserConfigSyncService {
  const categories: CategoryMethods = {
    subagents: createSubagentDataSyncMethods(),
    commands: createCommandDataSyncMethods(),
    hooks: createHookDataSyncMethods(),
  };

  function resolve<C extends UserConfigSyncCategory>(category: C): CategoryMethods[C] {
    if (!Object.hasOwn(categories, category)) {
      throw new Error(`unknown user config sync category: ${String(category)}`);
    }
    return categories[category];
  }

  return {
    listSyncItems: async ({ category }) => await resolve(category).listSyncItems(),
    getSyncContentHashes: async ({ category, keys }) =>
      await resolve(category).getSyncContentHashes({ keys }),
    checkSyncWriteAccess: async ({ category }) => await resolve(category).checkSyncWriteAccess(),
    exportSyncItems: async ({ category, keys }) =>
      await resolve(category).exportSyncItems({ keys }),
    importSyncItems: async ({ category, payload, items }) =>
      await resolve(category).importSyncItems({ payload, items }),
  };
}
