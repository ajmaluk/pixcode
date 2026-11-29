import {
  Anchor,
  Blocks,
  Bot,
  Cable,
  LayoutDashboard,
  Terminal,
  WandSparkles,
  type LucideIcon,
} from "lucide-react";
import type { IDataSyncCategoryService, IServiceAccessor } from "@pixcode/services";
import {
  PLUGIN_DATA_SYNC_MAX_ITEM_BYTES,
  SKILL_DATA_SYNC_MAX_ITEM_BYTES,
  type SourceServerWorkspaceHistoryEntry,
  type UserConfigSyncCategory,
} from "@pixcode/shared";
import { getWorkspaceSourceServerId } from "@/conversation-workspace-target/sourceIdentity.js";
import {
  refreshSlashCommandsAfterRemoteSync,
  refreshWorkspacePluginCapabilitiesAfterRemoteSync,
  reloadMcpStoreIfCurrentWorkspace,
} from "@/lib/remotePluginSyncRefresh.js";
import { refreshSharedSkillStoreForWorkspace } from "@/lib/skillStoreRefresh.js";
import {
  invalidateDeferredDraftSessionForRuntimeChange,
  invalidateDeferredDraftSessionForSkillChange,
} from "@/lib/pixcodeDraftSkillInvalidation.js";
import { refreshSubagentsStoreForRemoteWorkspaces } from "@/store/subagentsStore.js";
import type { WorkspaceTabState } from "@/store/tabStore.js";
import type { DataSyncCategoryId } from "@/data-sync/contract.js";
import {
  createPluginCategoryDataSyncService,
  type DataSyncPushControl,
} from "@/data-sync/app/marketplacePluginSync.js";

export interface DataSyncAfterPushContext {
  sourceServerId: string;
  targetServices: IServiceAccessor;
  workspaceHistory?: readonly SourceServerWorkspaceHistoryEntry[];
  /** The workspace tab opened in the current window is used to refresh the running status of the project on the device. */
  workspaceTabs?: readonly WorkspaceTabState[];
}

/**
 * Data synchronization classification adapter. To add a new category, you only need: Service implementation IDataSyncCategoryService → Register here → Copywriting
 * `remoteSync.category.<id>`. The navigation order is the array order (design draft: overview, model provider, sub-agent, plug-in, MCP, skill, command, hook).
 */
export interface DataSyncCategoryAdapter {
  id: DataSyncCategoryId;
  icon: LucideIcon;
  /**
   * Classification service on this end. When pushing, the pop-up window will pass in control to the target side, which is used to "stop" by line (the remote add/install of the marketplace plug-in).
   */
  getService(
    services: IServiceAccessor,
    control?: DataSyncPushControl,
  ): IDataSyncCategoryService<unknown>;
  /** The upper limit of source bytes for a single export/import; when exceeded, it will be pushed serially in batches. */
  maxBatchBytes?: number;
  /** After the push is completed, refresh the running status (list, draft session) that depends on the category. */
  afterPush?(context: DataSyncAfterPushContext): Promise<void>;
}

export const DATA_SYNC_OVERVIEW_ICON = LayoutDashboard;

/** Open the workspace tab on this device in the current window. */
function tabsOnDevice(context: DataSyncAfterPushContext): WorkspaceTabState[] {
  return (context.workspaceTabs ?? []).filter(
    (tab) =>
      getWorkspaceSourceServerId(tab, { workspaceHistory: context.workspaceHistory }) ===
      context.sourceServerId,
  );
}

/** Refresh the skill list of the open workspace on the device and invalidate the draft session (follow the refresh logic of the old skill synchronization entrance). */
async function refreshSkillsAfterPush(context: DataSyncAfterPushContext): Promise<void> {
  for (const tab of tabsOnDevice(context)) {
    await invalidateDeferredDraftSessionForSkillChange({
      workspacePath: tab.workspacePath,
      workspaceIdentity: tab.workspaceIdentity,
      reason: "data-sync-skill-push",
    });
    await refreshSharedSkillStoreForWorkspace({
      workspacePath: tab.workspacePath,
      workspaceIdentity: tab.workspaceIdentity,
      skillsService: context.targetServices.skillsService,
    });
  }
}

/**
 * After the plug-in is pushed, the complete refresh chain of the old plug-in synchronization entrance is reused: skills, slash commands, MCP are refreshed in sequence, and plug-in management notifications are sent.
 */
async function refreshPluginsAfterPush(context: DataSyncAfterPushContext): Promise<void> {
  const { targetServices } = context;
  for (const tab of tabsOnDevice(context)) {
    await refreshWorkspacePluginCapabilitiesAfterRemoteSync({
      commandsService: targetServices.commandsService,
      reason: "data-sync-plugin-push",
      skillsService: targetServices.skillsService,
      workspaceIdentity: tab.workspaceIdentity,
      workspacePath: tab.workspacePath,
      pixcodeAgentService: targetServices.pixcodeAgentService,
    });
  }
}

/** User configuration synchronization channel (shared by sub-agent/command/hook) is bound into a single category service by category. */
function bindUserConfigSyncCategory(
  services: IServiceAccessor,
  category: UserConfigSyncCategory,
): IDataSyncCategoryService<unknown> {
  const channel = services.userConfigSyncService;
  return {
    listSyncItems: () => channel.listSyncItems({ category }),
    getSyncContentHashes: ({ keys }) => channel.getSyncContentHashes({ category, keys }),
    checkSyncWriteAccess: () => channel.checkSyncWriteAccess({ category }),
    exportSyncItems: ({ keys }) => channel.exportSyncItems({ category, keys }),
    importSyncItems: ({ payload, items }) =>
      channel.importSyncItems({
        category,
        payload: payload as Parameters<typeof channel.importSyncItems>[0]["payload"],
        items,
      }),
  };
}

/**
 * Refreshes child agents in slash (/) suggestions for open projects on this device.
 * Root cause of the bug: The original implementation refreshes by targetServices (source-settings service), but it is recommended that the cache be bucketed by project services, and none of them can be refreshed.
 * Correction method: Refresh the registered services of each project one by one, and skip if the service cannot be obtained (see refreshSubagentsStoreForRemoteWorkspaces).
 */
async function refreshSubagentsAfterPush(context: DataSyncAfterPushContext): Promise<void> {
  await refreshSubagentsStoreForRemoteWorkspaces(tabsOnDevice(context));
}

/** After MCP push, only the project currently pointed to by the global MCP store is refreshed (the current project is not switched), see reloadMcpStoreIfCurrentWorkspace. */
async function refreshMcpAfterPush(context: DataSyncAfterPushContext): Promise<void> {
  for (const tab of tabsOnDevice(context)) {
    await reloadMcpStoreIfCurrentWorkspace({
      workspacePath: tab.workspacePath,
      workspaceIdentity: tab.workspaceIdentity,
    });
  }
}

/**
 * After the hook is pushed, the preheating session of the open project on the device will be invalidated, and it will go through the same entrance as the settings page save hook (HooksSection).
 * Repair: Originally there was no push post-processing here because "the Agent side uses the existing configuration reading timing". But the session only reads the hook once when it is created,
 * The new task page opened before pushing has already established a preheating session, and the first message sent does not execute the push hook; saving the local settings page will invalidate the preheating session, so the two ends are inconsistent.
 */
async function refreshHooksAfterPush(context: DataSyncAfterPushContext): Promise<void> {
  for (const tab of tabsOnDevice(context)) {
    await invalidateDeferredDraftSessionForRuntimeChange({
      logScope: "hooks",
      reason: "data-sync-hook-push",
      workspacePath: tab.workspacePath,
      workspaceIdentity: tab.workspaceIdentity,
    });
  }
}

/** Refresh the slash commands of the open project on the device after the command is pushed (follow the command refresh after the plug-in is synchronized). */
async function refreshCommandsAfterPush(context: DataSyncAfterPushContext): Promise<void> {
  for (const tab of tabsOnDevice(context)) {
    await refreshSlashCommandsAfterRemoteSync({
      commandsService: context.targetServices.commandsService,
      reason: "data-sync-command-push",
      workspacePath: tab.workspacePath,
      workspaceIdentity: tab.workspaceIdentity?.trim() || null,
    });
  }
}

export const DATA_SYNC_CATEGORIES: readonly DataSyncCategoryAdapter[] = [
  {
    id: "subagents",
    icon: Bot,
    getService: (services) => bindUserConfigSyncCategory(services, "subagents"),
    afterPush: refreshSubagentsAfterPush,
  },
  // Plug-in classification = inline plug-in (pluginSyncService) + marketplace plug-in (add/install orchestration of plug-in management service).
  {
    id: "plugins",
    icon: Blocks,
    getService: (services, control) => createPluginCategoryDataSyncService(services, control),
    maxBatchBytes: PLUGIN_DATA_SYNC_MAX_ITEM_BYTES,
    afterPush: refreshPluginsAfterPush,
  },
  {
    id: "mcp",
    icon: Cable,
    getService: (services) => services.mcpSyncService,
    afterPush: refreshMcpAfterPush,
  },
  {
    id: "skills",
    icon: WandSparkles,
    getService: (services) => services.skillSyncService,
    maxBatchBytes: SKILL_DATA_SYNC_MAX_ITEM_BYTES,
    afterPush: refreshSkillsAfterPush,
  },
  {
    id: "commands",
    icon: Terminal,
    getService: (services) => bindUserConfigSyncCategory(services, "commands"),
    afterPush: refreshCommandsAfterPush,
  },
  {
    id: "hooks",
    icon: Anchor,
    getService: (services) => bindUserConfigSyncCategory(services, "hooks"),
    afterPush: refreshHooksAfterPush,
  },
];
