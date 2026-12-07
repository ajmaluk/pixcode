import { useSetInterfaceModeWithTelemetry } from "@/lib/appTelemetry.js";
import { DataSyncSection } from "@/data-sync/index.js";
import { getWorkspaceSourceServerId } from "@/conversation-workspace-target/sourceIdentity.js";
/* oxlint-disable eslint(max-lines) */
import { ArrowLeft, type LucideIcon } from "lucide-react";
import { useStore } from "zustand";
import {
  marketingNavigation,
  finishMarketingNavigation,
  marketingSettingsSections,
} from "@/lib/marketingNavigation.js";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import type {
  AppSettings,
  DesktopCloseToTrayCapability,
  IntegratedTerminalShellOption,
  IntegratedTerminalShellSelection,
  UserInfo,
  PixCodeInteractionBehavior,
} from "@pixcode/shared";
import { isLocale } from "@pixcode/shared";
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_SETTINGS_USAGE_TAB,
  testId,
} from "@pixcode/shared/test-ids";
import { Button } from "@/components/ui/button.js";
import { toast } from "@/components/ui/toast.js";
import { DesktopWindowFrame } from "@/DesktopWindowFrame.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { usePlatform } from "@/hooks/usePlatform.js";
import { logger } from "@/logger.js";
import { getPathLeaf } from "@/lib/path.js";
import { useProviderSettingsView } from "@/hooks/useProviderSettingsView.js";
import {
  addPendingSettingsSectionListener,
  clearPendingSettingsPluginOrigin,
  clearPendingSettingsHookWorkspacePath,
  clearPendingSettingsPluginScopeKey,
  consumeInitialSettingsSection,
  consumePendingSettingsSourceServerId,
  consumePendingSettingsSourceServerDetails,
  consumePendingSettingsPluginOrigin,
  consumePendingSettingsHookWorkspacePath,
  consumePendingSettingsPluginScopeKey,
  consumePendingSettingsPluginTab,
  consumePendingSettingsModelProviderTarget,
  consumePendingSettingsUsageTab,
  resolveSettingsSection,
  setPendingSettingsSectionIntent,
  shouldFallbackSettingsUsageTabToApp,
  writeLastSettingsSectionPreference,
  type SettingsModelProviderTarget,
} from "@/lib/settingsNavigation.js";
import { readSidebarUsageCodingPlanSourcePreference } from "@/lib/sidebarUsageCodingPlanProviderPreference.js";
import {
  ArchiveManagement,
  ProjectManagement,
  useOptionalProjectDirectory,
} from "@/project-sidebar/index.js";
import { resolveRecentRemoteProjectPreference } from "@/project-sidebar/remote-project-connection.js";
import {
  SettingsShareManagement,
  type SettingsShareTaskTarget,
} from "@/conversation-share-interaction/SettingsShareManagement.js";
import { ModelProviderSection } from "@/settings/ModelProviderSection.js";
import { useCodingPlanUpgradeDialog } from "@/settings/CodingPlanUpgradeDialogProvider.js";
import { UsageStatsSection, type UsageStatsSectionTab } from "@/settings/UsageStatsSection.js";
import type { CodingPlanUsageSource } from "@/settings/usage-stats/CodingPlanUsagePanel.js";
import { SubagentsSection } from "@/settings/SubagentsSection.js";
import { AutomationsSection } from "@/settings/AutomationsSection.js";
import { SegmentPill } from "@/settings/PluginStoreListView.js";
import { PluginsSection } from "@/settings/PluginsSection.js";
import { HooksSection } from "@/settings/HooksSection.js";
import { WorkspaceFileSearchSection } from "@/settings/WorkspaceFileSearchSection.js";
import { MemorySettingsPage } from "@/settings/MemorySettingsSection.js";
import { PersonalizationSection } from "@/settings/PersonalizationSection.js";
import { BrowserSettingsSection } from "@/settings/BrowserSettingsSection.js";
import { ComputerUseSection } from "@/settings/ComputerUseSection.js";
import { ShortcutSettingsSection } from "@/settings/ShortcutSettingsSection.js";
import { SoftwareUpdateSection } from "@/settings/SoftwareUpdateSection.js";
import {
  SettingsSearch,
  SettingsSearchTargetContext,
  type SettingsSearchId,
} from "@/settings-search/index.js";
import { resolveComputerUseAvailability } from "@/settings/computerUseAvailability.js";
import { MigrationSection } from "@/settings/MigrationSection.js";
import { SETTINGS_FRAME_CONTENT_CLASSNAME } from "@/settings/SettingsPageParts.js";
import {
  SettingsBreadcrumbProvider,
  SettingsHeaderBreadcrumb,
  type SettingsBreadcrumbItem,
} from "@/settings/SettingsHeaderBreadcrumb.js";
import { usePixCodeStore } from "@/store/StoreProvider.js";
import { useTabStore } from "@/store/TabStoreProvider.js";
import { isWorkspaceTab } from "@/store/tabStore.js";
import type { Theme } from "@/useTheme.js";
import { WindowsTopLeftLogo } from "@/WindowsTopLeftLogo.js";

import { DesktopWindowControls } from "@/DesktopWindowControls.js";
import { WorkspaceHelpMenuButton } from "@/WorkspaceHelpMenuButton.js";
import { WorkspaceSidebarFooter } from "@/WorkspaceSidebarFooter.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import { cn } from "@/components/lib/utils.js";
import { useSelectDirectory } from "@/hooks/usePlatform.js";
import { ServiceProvider, useServices } from "@/hooks/useServices.js";
import { DEFAULT_APP_TOOL_SEARCH_MODE, type AppToolSearchMode } from "@pixcode/shared";
import { useSettings } from "@/hooks/useSettingService.js";
import type { CreateTaskRequest, RemoteConnectionOpenPreference } from "@/app-shell/types.js";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { resolveModelProviderConnectivityWorkspacePath } from "@/lib/modelProviderConnectivityTarget.js";
import {
  createSettingsPageConfig,
  GeneralSectionContent,
  AgentBehaviorSectionContent,
  TaskAutoArchiveSettings,
  isSettingsSectionAvailable,
  resolveSettingsSectionForPlatform,
} from "@/settingsPageHelpers.js";
import { SourceServerManagementPanel } from "@/settings/SourceServerManagementPanel.js";
import { useSourceServerManagementSnapshot } from "@/hooks/useSourceServerManagementSnapshot.js";
import { useOptionalRemoteWorkspaceController } from "@/remote/useRemoteWorkspaceController.js";
import { AppearanceSectionContent } from "./settingsCodePreview.js";
import type { SettingsSectionId } from "@/lib/settingsNavigation.js";
import { requestPluginStoreOpen } from "@/lib/pluginStoreNavigation.js";
import {
  runUserAction,
  runUserActionAsync,
  type UserActionResult,
  type UserActionTrigger,
} from "@/lib/userActionTelemetry.js";
import type { SettingsUserActionFeatureId } from "@/lib/userActionTraceCatalog.js";

function runSettingsActionAsync<T>(options: {
  featureId: SettingsUserActionFeatureId;
  action: string;
  trigger: UserActionTrigger;
  operation: () => Promise<T>;
  completed: UserActionResult;
  failureStage?: string;
}): Promise<T> {
  return runUserActionAsync({
    input: {
      featureId: options.featureId,
      action: options.action,
      trigger: options.trigger,
    },
    operation: options.operation,
    completed: options.completed,
    failureStage: options.failureStage ?? "settings_commit",
  });
}

function SettingsUsageProviderTabs({
  activeTab,
  codingPlanSources,
  onTabChange,
}: {
  activeTab: UsageStatsSectionTab;
  codingPlanSources: CodingPlanUsageSource[];
  onTabChange: (tab: UsageStatsSectionTab) => void;
}) {
  const { intl } = usePixCodeIntl();
  const tabItems = [
    {
      id: "app" as const,
      label: intl.formatMessage({ id: "settings.usage.tab.appUsage" }),
    },
    ...codingPlanSources.map((source, index) => ({
      id: createSettingsUsageCodingPlanTabId(source.id),
      label: resolveSettingsUsageCodingPlanTabLabel({
        defaultLabel: intl.formatMessage({
          id: "settings.usage.tab.codingPlan",
        }),
        hasMultiplePersonalSources:
          codingPlanSources.filter((item) => !isTeamCodingPlanUsageSource(item)).length > 1,
        index,
        source,
      }),
    })),
  ];
  const visibleActiveTab =
    activeTab === "codingPlan" && codingPlanSources[0]
      ? createSettingsUsageCodingPlanTabId(codingPlanSources[0].id)
      : activeTab;

  return (
    <div className="flex items-center gap-1.5">
      {tabItems.map((item) => (
        <SegmentPill
          key={item.id}
          active={visibleActiveTab === item.id}
          label={item.label}
          testId={testId(TID_SETTINGS_USAGE_TAB, item.id)}
          onClick={() => onTabChange(item.id)}
        />
      ))}
    </div>
  );
}

function isTeamCodingPlanUsageSource(source: CodingPlanUsageSource): boolean {
  return "planKind" in source.accountAccess && source.accountAccess.planKind === "team-coding-plan";
}

function createSettingsUsageCodingPlanTabId(sourceId: string): UsageStatsSectionTab {
  return `codingPlan:${sourceId}`;
}

function resolveSettingsUsageCodingPlanSourceId(tab: UsageStatsSectionTab): string | null {
  return tab.startsWith("codingPlan:") ? tab.slice("codingPlan:".length) : null;
}

function resolveSettingsUsageCodingPlanTabLabel({
  defaultLabel,
  hasMultiplePersonalSources,
  source,
}: {
  defaultLabel: string;
  hasMultiplePersonalSources: boolean;
  index: number;
  source: CodingPlanUsageSource;
}): string {
  if (isTeamCodingPlanUsageSource(source)) {
    return source.label.trim() || source.label;
  }
  if (hasMultiplePersonalSources) {
    return source.label.replace(/\s*-\s*Coding Plan$/i, "").trim() || source.label;
  }
  return defaultLabel;
}

function SettingsSidebarButton({
  icon: Icon,
  label,
  active,
  children,
  className,
  ...buttonProps
}: {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  children?: ReactNode;
  className?: string;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <ControlHintTooltip title={label} side="right" align="center">
      <button
        {...buttonProps}
        type={buttonProps.type ?? "button"}
        aria-label={label}
        className={cn(
          "flex h-8 w-full items-center gap-2 rounded-xl px-2.5 text-left transition-colors",
          "max-lg:mx-auto max-lg:size-10 max-lg:justify-center max-lg:px-0",
          "compact-web:mx-0 compact-web:h-8 compact-web:w-auto compact-web:shrink-0 compact-web:px-2.5",
          active
            ? "bg-surface-hover text-foreground"
            : "text-remote-foreground-muted hover:bg-surface-hover hover:text-foreground",
          className,
        )}
      >
        <span className="flex size-4 shrink-0 items-center justify-center text-current">
          <Icon className="size-4 text-foreground" />
        </span>
        <span className="min-w-0 flex-1 max-lg:sr-only compact-web:not-sr-only">
          {children ?? <span className="truncate text-ui-base text-foreground">{label}</span>}
        </span>
      </button>
    </ControlHintTooltip>
  );
}

export function SettingsPage({
  isDesktop,
  isWindowsDesktop,
  isMacDesktop,
  isWebRemoteControl = false,
  windowsWindowControlsRightPaddingPx: _windowsWindowControlsRightPaddingPx,
  captionWorkspacePath,
  onBack,
  onOpenTask,
  onCreateTask,
  onOpenWorkspace,
  onOpenRemoteWorkspace,
  allowOpenWorkspace = true,
  onLogin,
  onLogout,
  user,
}: {
  isDesktop?: boolean;
  isWindowsDesktop?: boolean;
  isMacDesktop?: boolean;
  isWebRemoteControl?: boolean;
  windowsWindowControlsRightPaddingPx?: number;
  captionWorkspacePath?: string | null;
  onBack?: () => void;
  /** Jump to the specified session in the settings page (share management "Jump Conversation"); Root injection. */
  onOpenTask?: (target: SettingsShareTaskTarget) => void;
  onCreateTask?: (request?: CreateTaskRequest) => void;
  onOpenWorkspace?: () => void;
  onOpenRemoteWorkspace?: (preference?: RemoteConnectionOpenPreference) => void;
  /** Remote device card "New Task": Activate the open tab of the device and open a new draft (Root injection). */
  allowOpenWorkspace?: boolean;
  onLogin?: () => void;
  onLogout?: () => void;
  user?: UserInfo | null;
}) {
  const { intl, localePreference, setLocalePreference } = usePixCodeIntl();
  const { settingsSectionGroups, settingsSections } = useMemo(
    () =>
      createSettingsPageConfig({
        isDesktop: Boolean(isDesktop),
        isMacDesktop: Boolean(isMacDesktop),
        isWindowsDesktop: Boolean(isWindowsDesktop),
      }),
    [isDesktop, isMacDesktop, isWindowsDesktop],
  );
  const isLinuxDesktop = Boolean(isDesktop && !isMacDesktop && !isWindowsDesktop);
  const usesInlineWindowControls = Boolean(isWindowsDesktop || isLinuxDesktop);
  const platform = usePlatform();
  const remoteWorkspaceController = useOptionalRemoteWorkspaceController();
  const [activeSection, setActiveSection] = useState<SettingsSectionId>(() => {
    const initialSection = consumeInitialSettingsSection("general");
    const visibleInitialSection = resolveSettingsSectionForPlatform(
      initialSection,
      settingsSections,
    );
    // The current landing point must also be written when the settings page is mounted for the first time. Otherwise, the user will directly open and then exit.
    // You may still fall back to the old default entry next time because there is no preference record.
    writeLastSettingsSectionPreference(visibleInitialSection);
    return visibleInitialSection;
  });
  const [targetSourceServerId, setTargetSourceServerId] = useState(
    consumePendingSettingsSourceServerId,
  );
  const [searchTarget, setSearchTarget] = useState<{ id: SettingsSearchId } | null>(null);
  const [targetSourceServerDetails, setTargetSourceServerDetails] = useState(
    consumePendingSettingsSourceServerDetails,
  );
  const [pluginTab, setPluginTab] = useState(() => consumePendingSettingsPluginTab());
  const settingsNavRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = settingsNavRef.current;
    // Only compact-web horizontal navigation will overflow horizontally; when going directly to a certain partition from other entrances, the current item will be scrolled into the visible area.
    // Desktop vertical navigation does not overflow horizontally and does not enter this branch.
    if (!nav || nav.scrollWidth <= nav.clientWidth) {
      return;
    }
    nav
      .querySelector<HTMLElement>('[aria-current="page"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeSection]);

  // Linux close-to-tray ability query (spec: docs/desktop/linux-close-to-tray.md): when opening the settings page
  // Main-side detection (with stale cache) is triggered via platform IPC, and the user restarts after installing the AppIndicator extension
  // The setting page can clear the gray area; Web/remote control without bridge will not query.
  const [linuxCloseToTrayCapability, setLinuxCloseToTrayCapability] =
    useState<DesktopCloseToTrayCapability | null>(null);
  useEffect(() => {
    if (!isLinuxDesktop) {
      return;
    }
    let cancelled = false;
    platform
      .getCloseToTrayCapability?.()
      .then((capability) => {
        if (!cancelled) {
          setLinuxCloseToTrayCapability(capability);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isLinuxDesktop, platform]);
  const linuxCloseToTray = isLinuxDesktop
    ? {
        // The lock is unavailable when pressed during detection to prevent the window from being closed and lost due to accidental opening before the query is completed.
        disabled: linuxCloseToTrayCapability === null || !linuxCloseToTrayCapability.supported,
        unavailable: linuxCloseToTrayCapability?.supported === false,
        gnomeLikeHint:
          linuxCloseToTrayCapability?.supported === false &&
          linuxCloseToTrayCapability.gnomeLikeWithoutTray,
      }
    : undefined;
  const marketingRequest = useStore(marketingNavigation, (state) => state.request);
  useEffect(() => {
    if (marketingRequest?.target.page !== "settings") return;
    const target = marketingRequest.target;
    const section = target.section ? marketingSettingsSections[target.section] : activeSection;
    if (!settingsSections.some((item) => item.id === section)) {
      finishMarketingNavigation(marketingRequest.id, new Error("marketing_navigation_unavailable"));
    } else if (activeSection === section && !target.provider_id) {
      finishMarketingNavigation(marketingRequest.id);
    }
  }, [activeSection, marketingRequest, settingsSections]);
  const [pluginNavigationOrigin, setPluginNavigationOrigin] = useState(() =>
    consumePendingSettingsPluginOrigin(),
  );
  const [pluginScopeKey, setPluginScopeKey] = useState(() =>
    consumePendingSettingsPluginScopeKey(),
  );
  const [hookWorkspacePath, setHookWorkspacePath] = useState(() =>
    consumePendingSettingsHookWorkspacePath(),
  );
  const [settingsSectionNavigationVersion, setSettingsSectionNavigationVersion] = useState(0);
  useEffect(() => {
    // React Strict Mode will double-execute the state initializer; the source and scopeKey will be cleaned after the mounting is completed.
    // Marketplace only returns the User installed view; Workspace is still entered through the configuration layer switch of the settings page itself.
    clearPendingSettingsPluginOrigin();
    clearPendingSettingsPluginScopeKey();
    clearPendingSettingsHookWorkspacePath();
  }, []);
  const [settingsBreadcrumbItems, setSettingsBreadcrumbItems] = useState<
    readonly SettingsBreadcrumbItem[]
  >([]);
  const interfaceMode = usePixCodeStore((state) => state.interfaceMode);
  const setInterfaceMode = useSetInterfaceModeWithTelemetry(platform, "app.setting");
  const theme = usePixCodeStore((state) => state.theme);
  const setTheme = usePixCodeStore((state) => state.setTheme);
  const codePreviewSettings = usePixCodeStore((state) => state.codePreviewSettings);
  const setCodePreviewSettings = usePixCodeStore((state) => state.setCodePreviewSettings);
  const fontSmoothingEnabled = usePixCodeStore((state) => state.fontSmoothingEnabled);
  const setFontSmoothingEnabled = usePixCodeStore((state) => state.setFontSmoothingEnabled);
  const uiFontSizePx = usePixCodeStore((state) => state.uiFontSizePx);
  const setUiFontSizePx = usePixCodeStore((state) => state.setUiFontSizePx);
  const hideProjectDeviceNames = usePixCodeStore((state) => state.hideProjectDeviceNames);
  const setHideProjectDeviceNames = usePixCodeStore((state) => state.setHideProjectDeviceNames);
  const notificationEnabled = usePixCodeStore((state) => state.notificationEnabled);
  const setNotificationEnabled = usePixCodeStore((state) => state.setNotificationEnabled);
  const notificationSoundEnabled = usePixCodeStore((state) => state.notificationSoundEnabled);
  const setNotificationSoundEnabled = usePixCodeStore((state) => state.setNotificationSoundEnabled);
  const usageProviderSettingsRead = useProviderSettingsView();
  const usageProviderSettingsLoading = usageProviderSettingsRead.state.status !== "ready";
  const usageSubscribedTeamProducts = useMemo(() => [], []);
  const [usageActiveTab, setUsageActiveTab] = useState<UsageStatsSectionTab>(() => {
    const pendingTab = consumePendingSettingsUsageTab();
    return pendingTab === "codingPlan" ? "codingPlan" : (pendingTab ?? "app");
  });
  const usagePersonalCodingPlanSources = useMemo<CodingPlanUsageSource[]>(() => [], []);
  const usageTeamCodingPlanSources = useMemo<CodingPlanUsageSource[]>(() => [], []);
  const usageCodingPlanSources = useMemo(
    () => [...usagePersonalCodingPlanSources, ...usageTeamCodingPlanSources],
    [usagePersonalCodingPlanSources, usageTeamCodingPlanSources],
  );
  const selectedUsageCodingPlanSourceId =
    usageActiveTab === "codingPlan"
      ? (usageCodingPlanSources[0]?.id ?? null)
      : resolveSettingsUsageCodingPlanSourceId(usageActiveTab);
  const selectedUsageCodingPlanSource =
    usageCodingPlanSources.find((source) => source.id === selectedUsageCodingPlanSourceId) ?? null;
  const showUsageCodingPlanTab = usageCodingPlanSources.length > 0;
  const checkingUsageCodingPlanTab = usageProviderSettingsLoading;
  const [initialModelProviderTarget] = useState(() => consumePendingSettingsModelProviderTarget());
  const { openCodingPlanUpgrade } = useCodingPlanUpgradeDialog();
  const [pendingModelProviderTarget, setPendingModelProviderTarget] = useState<
    SettingsModelProviderTarget | undefined
  >(() => initialModelProviderTarget);
  const handleUsageTabSelect = useCallback((tab: UsageStatsSectionTab) => {
    setUsageActiveTab(tab);
  }, []);
  /*
   * Usage statistics are account-level sources and are no longer bound to the current workspace connection method.
   * The old entry will only write the "codingPlan" intent; it needs to fall to the real source after sources are loaded.
   * Entries such as the remaining balance "More" will first write the source preference (current coding plan type/team project),
   * This source will be selected first when parsing, and will fall back to the first true source if it is missing or unavailable.
   */
  useEffect(() => {
    if (usageActiveTab !== "codingPlan" || !usageCodingPlanSources[0]) {
      return;
    }
    const preferredSourceId = readSidebarUsageCodingPlanSourcePreference();
    const preferredSource = preferredSourceId
      ? usageCodingPlanSources.find((source) => source.id === preferredSourceId)
      : undefined;
    setUsageActiveTab(
      createSettingsUsageCodingPlanTabId((preferredSource ?? usageCodingPlanSources[0]).id),
    );
  }, [usageActiveTab, usageCodingPlanSources]);
  useEffect(() => {
    if (
      usageActiveTab === "app" ||
      usageActiveTab === "codingPlan" ||
      selectedUsageCodingPlanSource
    ) {
      return;
    }
    setUsageActiveTab(
      usageCodingPlanSources[0]
        ? createSettingsUsageCodingPlanTabId(usageCodingPlanSources[0].id)
        : "app",
    );
  }, [selectedUsageCodingPlanSource, usageActiveTab, usageCodingPlanSources]);
  const setNewUserOnboardingOpen = usePixCodeStore((state) => state.setNewUserOnboardingOpen);
  // "Open Guidance" on the "General" page opens the career guidance; the migration wizard can only be entered from the "Migration" on the data synchronization page.
  const openOccupationOnboarding = () => setNewUserOnboardingOpen(true);
  const requestMigrationDialog = usePixCodeStore((state) => state.requestOnboardingDialog);
  const setActiveSettingsSection = useCallback(
    (section: SettingsSectionId, fallbackSection: SettingsSectionId = activeSection) => {
      const resolvedSection = resolveSettingsSection(section, fallbackSection);
      setSearchTarget(null);
      setActiveSection(resolvedSection);
      writeLastSettingsSectionPreference(resolvedSection);
    },
    [activeSection],
  );
  const navigateToSettingsSection = (section: SettingsSectionId, setting?: SettingsSearchId) => {
    setPluginNavigationOrigin(undefined);
    setTargetSourceServerId(undefined);
    // SG-01: The worktree review context only belongs to the "Go to review" navigation; click the normal entrance when entering the hook in the sidebar or search.
    setHookWorkspacePath(undefined);
    setSettingsSectionNavigationVersion((version) => version + 1);
    setActiveSettingsSection(section);
    if (setting) setSearchTarget({ id: setting });
  };
  useEffect(() => {
    if (!isSettingsSectionAvailable(activeSection, Boolean(isDesktop))) {
      setActiveSettingsSection("general");
    }
  }, [activeSection, isDesktop, setActiveSettingsSection]);
  const handleOpenCodingPlanUpgradeSettings = useCallback(
    (
      providerId: string,
      funnelContext?: import("@/lib/codingPlanFunnelTelemetry.js").CodingPlanFunnelContext,
    ) => {
      openCodingPlanUpgrade({
        providerId,
        funnelContext,
      });
    },
    [openCodingPlanUpgrade],
  );
  const handleOpenModelProviderSettings = useCallback(() => {
    setActiveSettingsSection("modelProvider");
  }, [setActiveSettingsSection]);
  const handleOpenUsageSettings = useCallback(() => {
    // The gear/back button in the sidebar footer of the settings page reuses onBack.
    // However, the "Usage Statistics" of the avatar menu should stay on the settings page and switch to Usage, and cannot return to the workspace.
    setActiveSettingsSection("usage");
  }, [setActiveSettingsSection]);
  const activeWorkspacePath = useTabStore((state) => state.activeWorkspacePath);
  const activateTab = useTabStore((state) => state.activateTab);
  const openSettingsTab = useTabStore((state) => state.openSettingsTab);
  const tabs = useTabStore((state) => state.tabs);
  const workspaceTabs = useMemo(() => tabs.filter(isWorkspaceTab), [tabs]);
  // After Settings is opened, activeTab will become settings. Local reverse check of activeTab and read identity will be stable and lost.
  // Here, the "recently activated workspace identity" maintained by tabStore is read instead, so that plug-in management can continue to hit the correct remote end.
  const activeWorkspaceIdentity = useTabStore(
    (state) => state.activeWorkspaceIdentity ?? undefined,
  );
  const activeWorkspaceTab = useTabStore((state) => {
    const workspacePath = state.activeWorkspacePath;
    if (!workspacePath) {
      return null;
    }
    const workspaceIdentity = state.activeWorkspaceIdentity ?? undefined;
    const matchingTabs = state.tabs
      .filter(isWorkspaceTab)
      .filter((tab) => tab.workspacePath === workspacePath);
    return (
      matchingTabs.find((tab) =>
        workspaceIdentity ? tab.workspaceIdentity === workspaceIdentity : !tab.workspaceIdentity,
      ) ??
      matchingTabs[0] ??
      null
    );
  });
  const localModelProviderConnectivityWorkspacePath = useMemo(
    () =>
      resolveModelProviderConnectivityWorkspacePath({
        activeWorkspacePath,
        activeWorkspaceIdentity,
        activeWorkspaceTab,
        workspaceTabs,
      }),
    [activeWorkspaceIdentity, activeWorkspacePath, activeWorkspaceTab, workspaceTabs],
  );
  const isRemoteModelProviderWorkspace = Boolean(
    activeWorkspaceIdentity?.trim() ||
    activeWorkspaceTab?.remoteSessionId?.trim() ||
    activeWorkspaceTab?.remoteTarget,
  );
  const selectDirectory = useSelectDirectory();
  const services = useServices();
  const localHostServices = useBaseWorkspaceServices();
  const projectDirectory = useOptionalProjectDirectory();
  // SettingsPage may be hung under the ServiceProvider of the remote workspace; the shared settings belong to the local Host.
  // Reading and writing must always go through the local settingService, otherwise the remote setting will be written.
  const { settings: sharedSettings, update: updateSharedSettings } = useSettings({
    services: localHostServices,
  });
  const sourceManagement = localHostServices.sourceServerManagementService;
  const { snapshot: sourceManagementSnapshot } = useSourceServerManagementSnapshot(
    sourceManagement,
    {
      onError: (error) =>
        logger.warn("[SettingsPage] Failed to read Source status", {
          error: error instanceof Error ? error.message : String(error),
        }),
    },
  );
  const memoryWorkspaceDisplayNames = useMemo(() => {
    const names = new Set<string>();
    // The project order of Memory Scope is based on settings.json recentProjects; the open
    // Workspace only replenishes projects that have not yet been persisted and cannot preempt the sorting of recent projects.
    for (const path of sharedSettings?.recentProjects ?? []) {
      const name = getPathLeaf(path).trim();
      if (name) names.add(name);
    }
    for (const tab of workspaceTabs) {
      const name = tab.label.trim() || getPathLeaf(tab.workspacePath).trim();
      if (name) names.add(name);
    }
    return [...names];
  }, [sharedSettings?.recentProjects, workspaceTabs]);
  const toolSearchMode = sharedSettings?.toolSearchMode ?? DEFAULT_APP_TOOL_SEARCH_MODE;
  const nativeSearchEnhancementsEnabled = sharedSettings?.nativeSearchEnhancementsEnabled !== false;
  const totalTokensReminderEnabled = sharedSettings?.totalTokensReminderEnabled === true;
  const agentAlwaysBackgroundEnabled = sharedSettings?.agentAlwaysBackgroundEnabled !== false;
  const askUserQuestionAutoResolutionEnabled =
    sharedSettings?.askUserQuestionAutoResolutionEnabled !== false;
  const modelIoFullRetentionEnabled = sharedSettings?.modelIoFullRetentionEnabled === true;
  const [dataBaseDir, setDataBaseDir] = useState("");
  const [terminalInheritSystemProfile, setTerminalInheritSystemProfile] = useState(true);
  const [terminalFontFamily, setTerminalFontFamily] = useState("");
  const [integratedTerminalShell, setIntegratedTerminalShell] =
    useState<IntegratedTerminalShellSelection>({ mode: "auto" });
  const [integratedTerminalShellOptions, setIntegratedTerminalShellOptions] = useState<
    IntegratedTerminalShellOption[]
  >([]);
  const [httpProxy, setHttpProxy] = useState("");
  const [httpProxyNoProxy, setHttpProxyNoProxy] = useState("");
  const [httpProxyCaCertPath, setHttpProxyCaCertPath] = useState("");
  const [embeddedBrowserAllowInsecureCertificates, setEmbeddedBrowserAllowInsecureCertificates] =
    useState(false);
  const [taskAutoArchiveEnabled, setTaskAutoArchiveEnabled] = useState(false);
  const [taskAutoArchiveOlderThanDays, setTaskAutoArchiveOlderThanDays] = useState(30);
  const [closeToTrayOnWindows, setCloseToTrayOnWindows] = useState(Boolean(isWindowsDesktop));
  const [
    desktopChromiumHardwareAccelerationEnabled,
    setDesktopChromiumHardwareAccelerationEnabled,
  ] = useState(true);
  const [receivePreviewUpdates, setReceivePreviewUpdates] = useState(false);
  const [autoDownloadAndInstallUpdates, setAutoDownloadAndInstallUpdates] = useState(false);
  const [messageStreamShowReasoning, setMessageStreamShowReasoning] = useState(true);
  const [messageStreamShowTodos, setMessageStreamShowTodos] = useState(false);
  const [pixcodeInteractionBehavior, setPixCodeInteractionBehavior] =
    useState<PixCodeInteractionBehavior>("queue");
  const [defaultHomeDir, setDefaultHomeDir] = useState("");
  const [hostPlatform, setHostPlatform] = useState("");

  useEffect(() => {
    if (
      !shouldFallbackSettingsUsageTabToApp({
        activeTab: usageActiveTab === "app" ? "app" : "codingPlan",
        checkingCodingPlanTab: checkingUsageCodingPlanTab,
        loadingModelProviders: usageProviderSettingsLoading,
        showCodingPlanTab: showUsageCodingPlanTab,
      })
    ) {
      return;
    }

    // The remaining quota entry will first write the Coding Plan tab intention, and then open the settings page.
    // If the first frame provider/entitlement is still loading, rewind immediately, which will make "More" appear to only have App Usage turned on.
    // Here, wait for the data to confirm that there is no package before going back to avoid empty entries from misleading users.
    setUsageActiveTab("app");
  }, [
    checkingUsageCodingPlanTab,
    showUsageCodingPlanTab,
    usageSubscribedTeamProducts.length,
    usageActiveTab,
    usageProviderSettingsLoading,
  ]);

  useEffect(
    () =>
      addPendingSettingsSectionListener((section, detail) => {
        // When the SettingsPage is open, click "Personalization/MCP" and other settings entrances from quickpick again.
        // The page will not be remounted, and no one has consumed the previously written pending section. It looks like there is no response when clicking.
        // Subscribe here to jump to the same window intention and immediately switch the current setting partition.
        setActiveSettingsSection(section, activeSection);
        // Set the entry to be a first-level routing boundary. The old New/Edit/Detail substate must be destroyed even if it still falls in the same section.
        setSettingsSectionNavigationVersion((version) => version + 1);
        setTargetSourceServerId(section === "remoteDevices" ? detail?.sourceServerId : undefined);
        setTargetSourceServerDetails(
          section === "remoteDevices" && detail?.sourceServerDetails === true,
        );
        if (section === "usage" && detail?.usageTab) {
          setUsageActiveTab(detail.usageTab);
        }
        // MCP standalone partitions also receive workspace intents, otherwise in-session auditing would accidentally fall to the user configuration.
        setPluginScopeKey(detail?.pluginScopeKey);
        setHookWorkspacePath(detail?.hookWorkspacePath);
        if (resolveSettingsSection(section) === "plugin" && detail?.pluginTab) {
          setPluginTab(detail.pluginTab);
          setPluginNavigationOrigin(detail.pluginOrigin);
        } else if (resolveSettingsSection(section) !== "plugin") {
          setPluginNavigationOrigin(undefined);
        }
        if (section === "modelProvider" && detail?.modelProviderId) {
          setPendingModelProviderTarget({
            providerId: detail.modelProviderId,
          });
        }
      }),
    [activeSection, setActiveSettingsSection],
  );

  useEffect(() => {
    let active = true;
    // Reason for repair: The services of the remote tab belong to Source, but Main startup, native picker and
    // Native shell enumeration uses Desktop configuration; reading and writing must belong to the same base host and cannot be switched with tabs.
    localHostServices.settingService
      .get()
      .then((settings: AppSettings) => {
        if (!active) return;
        setDataBaseDir(settings.dataBaseDir ?? "");
        setIntegratedTerminalShell(settings.integratedTerminalShell ?? { mode: "auto" });
        setHttpProxy(settings.httpProxy ?? "");
        setHttpProxyNoProxy(settings.httpProxyNoProxy ?? "");
        setHttpProxyCaCertPath(settings.httpProxyCaCertPath ?? "");
        setEmbeddedBrowserAllowInsecureCertificates(
          settings.embeddedBrowserAllowInsecureCertificates ?? false,
        );
        setCloseToTrayOnWindows(settings.closeToTrayOnWindows ?? Boolean(isWindowsDesktop));
        setDesktopChromiumHardwareAccelerationEnabled(
          settings.desktopChromiumHardwareAccelerationEnabled ?? true,
        );
      })
      .catch(() => {});
    localHostServices.systemService
      .info()
      .then((info) => {
        if (!active) return;
        setDefaultHomeDir(info.homedir);
        setHostPlatform(info.platform);
        if (info.platform !== "win32") {
          setIntegratedTerminalShellOptions([]);
          return;
        }
        void localHostServices.systemService
          .listIntegratedTerminalShells()
          .then((options) => {
            if (active) setIntegratedTerminalShellOptions(options);
          })
          .catch(() => {
            if (active) setIntegratedTerminalShellOptions([]);
          });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [localHostServices.systemService, localHostServices.settingService, isWindowsDesktop]);

  useEffect(() => {
    let active = true;
    // Terminal Profile and task archives are consumed by the target Environment and are still read from the Source; old responses are discarded after switching.
    services.settingService
      .get()
      .then((settings: AppSettings) => {
        if (!active) return;
        setTerminalInheritSystemProfile(settings.terminalInheritSystemProfile ?? true);
        setTerminalFontFamily(settings.terminalFontFamily ?? "");
        setTaskAutoArchiveEnabled(settings.taskAutoArchiveEnabled ?? false);
        setTaskAutoArchiveOlderThanDays(settings.taskAutoArchiveOlderThanDays ?? 30);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [services.settingService]);

  useEffect(() => {
    if (!sharedSettings) {
      return;
    }
    setMessageStreamShowReasoning(sharedSettings.messageStreamShowReasoning ?? true);
    setMessageStreamShowTodos(sharedSettings.messageStreamShowTodos ?? false);
    setPixCodeInteractionBehavior(sharedSettings.pixcodeInteractionBehavior ?? "queue");
    setReceivePreviewUpdates(sharedSettings.receivePreviewUpdates ?? false);
    setAutoDownloadAndInstallUpdates(sharedSettings.autoDownloadAndInstallUpdates ?? false);
  }, [sharedSettings]);
  const handleTerminalInheritSystemProfileChange = useCallback(
    async (enabled: boolean) => {
      await runSettingsActionAsync({
        featureId: "settings.terminal",
        action: "toggle_system_profile",
        trigger: "switch",
        operation: () => services.settingService.update({ terminalInheritSystemProfile: enabled }),
        completed: {
          resultSource: "setting_service",
          stateAfter: enabled ? "enabled" : "disabled",
        },
      });
      setTerminalInheritSystemProfile(enabled);
    },
    [services.settingService],
  );
  const handleTerminalFontFamilyChange = useCallback(
    async (fontFamily: string) => {
      const normalizedFontFamily = fontFamily.trim();
      await runSettingsActionAsync({
        featureId: "settings.terminal",
        action: "save_font_family",
        trigger: "button",
        operation: () =>
          services.settingService.update({ terminalFontFamily: normalizedFontFamily }),
        completed: { resultSource: "setting_service", configured: normalizedFontFamily.length > 0 },
      });
      setTerminalFontFamily(normalizedFontFamily);
    },
    [services.settingService],
  );
  const handleIntegratedTerminalShellChange = useCallback(
    async (selection: IntegratedTerminalShellSelection) => {
      await runSettingsActionAsync({
        featureId: "settings.terminal",
        action: "change_shell",
        trigger: "select",
        operation: () =>
          localHostServices.settingService.update({ integratedTerminalShell: selection }),
        completed: {
          resultSource: "setting_service",
          valueAfter: selection.mode === "auto" ? "auto" : "explicit",
        },
      });
      setIntegratedTerminalShell(selection);
    },
    [localHostServices.settingService],
  );
  const handleToolSearchModeChange = useCallback(
    async (mode: AppToolSearchMode) => {
      await runSettingsActionAsync({
        featureId: "settings.search",
        action: "change_tool_search_mode",
        trigger: "select",
        operation: () => updateSharedSettings({ toolSearchMode: mode }),
        completed: { resultSource: "shared_settings", valueAfter: mode },
      });
    },
    [updateSharedSettings],
  );
  const handleNativeSearchEnhancementsEnabledChange = useCallback(
    async (enabled: boolean) => {
      await runSettingsActionAsync({
        featureId: "settings.search",
        action: "toggle_native_search",
        trigger: "switch",
        operation: () => updateSharedSettings({ nativeSearchEnhancementsEnabled: enabled }),
        completed: {
          resultSource: "shared_settings",
          stateAfter: enabled ? "enabled" : "disabled",
        },
      });
    },
    [updateSharedSettings],
  );
  const handleTotalTokensReminderEnabledChange = useCallback(
    async (enabled: boolean) => {
      await runSettingsActionAsync({
        featureId: "settings.conversation",
        action: "toggle_total_tokens_reminder",
        trigger: "switch",
        operation: () => updateSharedSettings({ totalTokensReminderEnabled: enabled }),
        completed: {
          resultSource: "shared_settings",
          stateAfter: enabled ? "enabled" : "disabled",
        },
      });
    },
    [updateSharedSettings],
  );
  const handleAgentAlwaysBackgroundEnabledChange = useCallback(
    async (enabled: boolean) => {
      await runSettingsActionAsync({
        featureId: "settings.conversation",
        action: "toggle_agent_always_background",
        trigger: "switch",
        operation: () => updateSharedSettings({ agentAlwaysBackgroundEnabled: enabled }),
        completed: {
          resultSource: "shared_settings",
          stateAfter: enabled ? "enabled" : "disabled",
        },
      });
    },
    [updateSharedSettings],
  );
  const handleAskUserQuestionAutoResolutionEnabledChange = useCallback(
    async (enabled: boolean) => {
      await runSettingsActionAsync({
        featureId: "settings.conversation",
        action: "toggle_ask_user_auto_resolution",
        trigger: "switch",
        operation: () => updateSharedSettings({ askUserQuestionAutoResolutionEnabled: enabled }),
        completed: {
          resultSource: "shared_settings",
          stateAfter: enabled ? "enabled" : "disabled",
        },
      });
    },
    [updateSharedSettings],
  );
  const handleModelIoFullRetentionEnabledChange = useCallback(
    async (enabled: boolean) => {
      await runSettingsActionAsync({
        featureId: "settings.conversation",
        action: "toggle_model_io_retention",
        trigger: "switch",
        operation: () => updateSharedSettings({ modelIoFullRetentionEnabled: enabled }),
        completed: {
          resultSource: "shared_settings",
          stateAfter: enabled ? "enabled" : "disabled",
        },
      });
    },
    [updateSharedSettings],
  );
  const handleHttpProxyChange = useCallback(
    async (proxy: string) => {
      const normalizedProxy = proxy.trim();
      await runSettingsActionAsync({
        featureId: "settings.network",
        action: "save_http_proxy",
        trigger: "button",
        operation: () =>
          localHostServices.settingService.update({
            // Bugfix: RPC will discard undefined; the clearing agent must pass an empty string, and the service layer will delete the old fields.
            httpProxy: normalizedProxy,
          }),
        completed: {
          resultSource: "setting_service",
          configured: normalizedProxy.length > 0,
          requiresRestart: true,
        },
      });
      setHttpProxy(normalizedProxy);
      toast(intl.formatMessage({ id: "settings.httpProxySavedHint" }));
    },
    [localHostServices.settingService, intl],
  );
  const handleHttpProxyNoProxyChange = useCallback(
    async (noProxy: string) => {
      const normalizedNoProxy = noProxy
        .split(",")
        .map((token) => token.trim())
        .filter(Boolean)
        .join(",");
      await runSettingsActionAsync({
        featureId: "settings.network",
        action: "save_no_proxy",
        trigger: "button",
        operation: () =>
          localHostServices.settingService.update({
            // Bugfix: You must pass an empty string when clearing No Proxy, otherwise the old bypass rules will continue to affect the next startup.
            httpProxyNoProxy: normalizedNoProxy,
          }),
        completed: { resultSource: "setting_service", configured: normalizedNoProxy.length > 0 },
      });
      setHttpProxyNoProxy(normalizedNoProxy);
      toast(intl.formatMessage({ id: "settings.httpProxySavedHint" }));
    },
    [localHostServices.settingService, intl],
  );
  const handleHttpProxyCaCertPathChange = useCallback(
    async (caCertPath: string) => {
      const normalizedCaCertPath = caCertPath.trim();
      await runSettingsActionAsync({
        featureId: "settings.network",
        action: "save_ca_certificate",
        trigger: "button",
        operation: () =>
          localHostServices.settingService.update({
            // Bugfix: When clearing a custom CA, an empty string must be passed, otherwise the old NODE_EXTRA_CA_CERTS path will remain.
            httpProxyCaCertPath: normalizedCaCertPath,
          }),
        completed: {
          resultSource: "setting_service",
          configured: normalizedCaCertPath.length > 0,
          requiresRestart: true,
        },
      });
      setHttpProxyCaCertPath(normalizedCaCertPath);
      toast(intl.formatMessage({ id: "settings.httpProxySavedHint" }));
    },
    [localHostServices.settingService, intl],
  );
  const handleDataBaseDirChange = useCallback(
    async (dir: string) => {
      await runSettingsActionAsync({
        featureId: "settings.storage",
        action: "change_data_directory",
        trigger: "button",
        operation: () => localHostServices.settingService.updateDataBaseDir(dir || undefined),
        completed: { resultSource: "setting_service", requiresRestart: true },
        failureStage: "data_directory_update",
      });
      // Bugfix: When migration fails, you cannot change the local status to the failed path first, otherwise the settings page will mistakenly show that it has been switched.
      setDataBaseDir(dir);
    },
    [localHostServices.settingService],
  );
  const handleTaskAutoArchiveEnabledChange = useCallback(
    async (enabled: boolean) => {
      await runSettingsActionAsync({
        featureId: "settings.task",
        action: "toggle_auto_archive",
        trigger: "switch",
        operation: () => services.settingService.update({ taskAutoArchiveEnabled: enabled }),
        completed: {
          resultSource: "setting_service",
          stateAfter: enabled ? "enabled" : "disabled",
        },
      });
      setTaskAutoArchiveEnabled(enabled);
    },
    [services.settingService],
  );
  const handleTaskAutoArchiveOlderThanDaysChange = useCallback(
    async (days: number) => {
      await runSettingsActionAsync({
        featureId: "settings.task",
        action: "change_auto_archive_days",
        trigger: "select",
        operation: () => services.settingService.update({ taskAutoArchiveOlderThanDays: days }),
        completed: { resultSource: "setting_service", valueAfter: String(days) },
      });
      setTaskAutoArchiveOlderThanDays(days);
    },
    [services.settingService],
  );
  const handleCloseToTrayOnWindowsChange = useCallback(
    async (enabled: boolean) => {
      await runSettingsActionAsync({
        featureId: "settings.desktop",
        action: "toggle_close_to_tray",
        trigger: "switch",
        operation: () => localHostServices.settingService.update({ closeToTrayOnWindows: enabled }),
        completed: {
          resultSource: "setting_service",
          stateAfter: enabled ? "enabled" : "disabled",
        },
      });
      platform.syncAppSettings?.({ closeToTrayOnWindows: enabled });
      setCloseToTrayOnWindows(enabled);
    },
    [localHostServices.settingService, platform],
  );
  // keep-awake: Use useSettings to write to the disk in a unified manner + syncAppSettings, and share the same status source with the Automations/create page entry.
  const handleKeepAwakeWhileRunningChange = useCallback(
    async (enabled: boolean) => {
      await runSettingsActionAsync({
        featureId: "settings.desktop",
        action: "toggle_keep_awake",
        trigger: "switch",
        operation: () => updateSharedSettings({ keepAwakeWhileRunning: enabled }),
        completed: {
          resultSource: "shared_settings",
          stateAfter: enabled ? "enabled" : "disabled",
        },
      });
    },
    [updateSharedSettings],
  );
  // Native offline push switch: The setting file is the only data source. Main reads it before each report. No additional notification is required to Main.
  const handleMobilePushEnabledChange = useCallback(
    async (enabled: boolean) => {
      await runSettingsActionAsync({
        featureId: "settings.notification",
        action: "toggle_mobile_push",
        trigger: "switch",
        operation: () => updateSharedSettings({ mobilePushEnabled: enabled }),
        completed: {
          resultSource: "shared_settings",
          stateAfter: enabled ? "enabled" : "disabled",
        },
      });
    },
    [updateSharedSettings],
  );
  const handleDesktopChromiumHardwareAccelerationChange = useCallback(
    async (enabled: boolean) => {
      await runSettingsActionAsync({
        featureId: "settings.desktop",
        action: "toggle_hardware_acceleration",
        trigger: "switch",
        operation: () =>
          localHostServices.settingService.update({
            desktopChromiumHardwareAccelerationEnabled: enabled,
          }),
        completed: {
          resultSource: "setting_service",
          stateAfter: enabled ? "enabled" : "disabled",
          requiresRestart: true,
        },
      });
      setDesktopChromiumHardwareAccelerationEnabled(enabled);
      toast(
        intl.formatMessage({
          id: "settings.desktopChromiumHardwareAccelerationSavedHint",
        }),
      );
    },
    [localHostServices.settingService, intl],
  );
  const handleEmbeddedBrowserAllowInsecureCertificatesChange = useCallback(
    async (enabled: boolean) => {
      await runSettingsActionAsync({
        featureId: "settings.browser",
        action: "toggle_insecure_certificates",
        trigger: "switch",
        operation: () =>
          localHostServices.settingService.update({
            embeddedBrowserAllowInsecureCertificates: enabled,
          }),
        completed: {
          resultSource: "setting_service",
          stateAfter: enabled ? "enabled" : "disabled",
          requiresRestart: true,
        },
      });
      setEmbeddedBrowserAllowInsecureCertificates(enabled);
      // The certificate policy is installed on the Session when main is started. After modification, verifyProc must be replaced only after restarting.
      toast(
        intl.formatMessage({
          id: "settings.embeddedBrowserAllowInsecureCertificatesSavedHint",
        }),
      );
    },
    [localHostServices.settingService, intl],
  );
  const handleReceivePreviewUpdatesChange = useCallback(
    async (enabled: boolean) => {
      await runSettingsActionAsync({
        featureId: "settings.update",
        action: "toggle_preview_updates",
        trigger: "switch",
        operation: () => updateSharedSettings({ receivePreviewUpdates: enabled }),
        completed: {
          resultSource: "shared_settings",
          stateAfter: enabled ? "enabled" : "disabled",
        },
      });
      setReceivePreviewUpdates(enabled);
    },
    [updateSharedSettings],
  );
  const handleAutoDownloadAndInstallUpdatesChange = useCallback(
    async (enabled: boolean) => {
      await runSettingsActionAsync({
        featureId: "settings.update",
        action: "toggle_auto_update",
        trigger: "switch",
        operation: () => updateSharedSettings({ autoDownloadAndInstallUpdates: enabled }),
        completed: {
          resultSource: "shared_settings",
          stateAfter: enabled ? "enabled" : "disabled",
        },
      });
      setAutoDownloadAndInstallUpdates(enabled);
    },
    [updateSharedSettings],
  );
  const handleMessageStreamShowReasoningChange = useCallback(
    async (enabled: boolean) => {
      await runSettingsActionAsync({
        featureId: "settings.conversation",
        action: "toggle_show_reasoning",
        trigger: "switch",
        operation: () => updateSharedSettings({ messageStreamShowReasoning: enabled }),
        completed: {
          resultSource: "shared_settings",
          stateAfter: enabled ? "enabled" : "disabled",
        },
      });
      setMessageStreamShowReasoning(enabled);
    },
    [updateSharedSettings],
  );
  const handleMessageStreamShowTodosChange = useCallback(
    async (enabled: boolean) => {
      await runSettingsActionAsync({
        featureId: "settings.conversation",
        action: "toggle_show_todos",
        trigger: "switch",
        operation: () => updateSharedSettings({ messageStreamShowTodos: enabled }),
        completed: {
          resultSource: "shared_settings",
          stateAfter: enabled ? "enabled" : "disabled",
        },
      });
      setMessageStreamShowTodos(enabled);
    },
    [updateSharedSettings],
  );
  const handlePixCodeInteractionBehaviorChange = useCallback(
    async (behavior: PixCodeInteractionBehavior) => {
      await runSettingsActionAsync({
        featureId: "settings.conversation",
        action: "change_interaction_behavior",
        trigger: "select",
        operation: () => updateSharedSettings({ pixcodeInteractionBehavior: behavior }),
        completed: { resultSource: "shared_settings", valueAfter: behavior },
      });
      setPixCodeInteractionBehavior(behavior);
    },
    [updateSharedSettings],
  );
  const handleFooterLocaleChange = useCallback(
    (value: string) => {
      if (value === "system") {
        runUserAction({
          input: { featureId: "settings.locale", action: "change_locale", trigger: "select" },
          operation: () => setLocalePreference("system"),
          completed: { resultSource: "local_commit", valueAfter: "system" },
          failureStage: "local_commit",
        });
        return;
      }
      if (isLocale(value)) {
        runUserAction({
          input: { featureId: "settings.locale", action: "change_locale", trigger: "select" },
          operation: () => setLocalePreference(value),
          completed: { resultSource: "local_commit", valueAfter: value },
          failureStage: "local_commit",
        });
      }
    },
    [setLocalePreference],
  );
  const handleFooterThemeChange = useCallback(
    (value: string) => {
      if (
        value === "light" ||
        value === "dark" ||
        value === "pixcode-light" ||
        value === "pixcode-dark" ||
        value === "system"
      ) {
        runUserAction({
          input: { featureId: "settings.appearance", action: "change_theme", trigger: "select" },
          operation: () => setTheme(value as Theme),
          completed: { resultSource: "local_commit", valueAfter: value },
          failureStage: "local_commit",
        });
      }
    },
    [setTheme],
  );
  const handleCodePreviewSettingsChange = useCallback(
    (patch: Parameters<typeof setCodePreviewSettings>[0]) => {
      const [key] = Object.keys(patch);
      const action =
        key === "lightTheme"
          ? "change_code_light_theme"
          : key === "darkTheme"
            ? "change_code_dark_theme"
            : key === "showLineNumbers"
              ? "toggle_code_line_numbers"
              : key === "wrapLongLines"
                ? "toggle_code_line_wrap"
                : "change_code_font_size";
      const value = Object.values(patch)[0];
      return runUserAction({
        input: { featureId: "settings.appearance", action, trigger: "select" },
        operation: () => setCodePreviewSettings(patch),
        completed: {
          resultSource: "local_commit",
          ...(typeof value === "boolean"
            ? { stateAfter: value ? ("enabled" as const) : ("disabled" as const) }
            : { valueAfter: String(value) }),
        },
        failureStage: "local_commit",
      });
    },
    [setCodePreviewSettings],
  );
  const activeSectionMeta = settingsSections.find((section) => section.id === activeSection);
  // Grayscale verdict arrives asynchronously: the sections list may change after mounting (e.g. computerUse section is removed by Grayscale).
  // If the user is staying in the removed section, fall back to the first visible area to prevent the entire page from returning null.
  useEffect(() => {
    setActiveSection((current) => resolveSettingsSectionForPlatform(current, settingsSections));
  }, [settingsSections]);
  if (!activeSectionMeta) {
    return null;
  }

  const activeSectionLabel = intl.formatMessage({
    id: activeSectionMeta.contentTitleId ?? activeSectionMeta.titleId,
  });
  const settingsBreadcrumbSectionLabel =
    activeSection === "plugin" && pluginNavigationOrigin === "plugin-store"
      ? intl.formatMessage({ id: "workspace.openPluginsSettings" })
      : activeSectionLabel;
  const visibleSettingsBreadcrumbItems =
    settingsBreadcrumbItems[0]?.label === settingsBreadcrumbSectionLabel
      ? settingsBreadcrumbItems
      : [];
  const hasVisibleSettingsBreadcrumb = visibleSettingsBreadcrumbItems.length >= 2;
  const showActiveSectionTitle =
    !hasVisibleSettingsBreadcrumb ||
    (activeSection === "plugin" && pluginNavigationOrigin === "plugin-store");

  return (
    <SettingsSearchTargetContext.Provider value={searchTarget}>
      <DesktopWindowFrame
        title={intl.formatMessage({ id: "settings.title" })}
        isDesktop={isDesktop}
        isMacDesktop={isMacDesktop}
        isWindowsDesktop={isWindowsDesktop}
      >
        <div
          data-testid={TID_SETTINGS_PAGE}
          data-active-section={activeSection}
          // The implicit auto line will stretch the window by the content height of the Memory viewer, and then be cropped by the DesktopWindowFrame without scroll bars.
          // Fixed to a single minmax(0, 1fr) line so that both the normal settings page and the internal scrolling viewer are bounded by the remaining height of the window.
          className="relative grid h-screen min-h-full w-full grid-cols-[68px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] lg:grid-cols-[268px_minmax(0,1fr)] compact-web:grid-cols-1 compact-web:grid-rows-[auto_minmax(0,1fr)]"
        >
          {isWindowsDesktop ? <WindowsTopLeftLogo /> : null}

          {usesInlineWindowControls ? (
            <div
              className={cn(
                "absolute z-30 mt-px mr-px flex h-12 items-center gap-0.5 px-2 pointer-events-auto [app-region:no-drag]",
                // After the outer margin changes, the floating operation group must also be synchronized, otherwise it will be misaligned with the content header.
                isWindowsDesktop ? "right-1.5 top-1.5" : "right-1 top-1",
              )}
            >
              {/* Reason for the bug: The Windows/Linux settings page still retains the old caption down arrow, which is inconsistent with the main interface and macOS help entry.
                  Reuse the question mark help button uniformly and place it next to the self-drawn window control in the normal flex flow.
                  The separate title layer for Settings also needs to account for 4px of outer space and 1px of border to align with the Workspace control group. */}
              <WorkspaceHelpMenuButton isDesktop={Boolean(isDesktop)} />
              <DesktopWindowControls />
            </div>
          ) : null}
          {/* The 68px icon bar will occupy the content width under the mobile phone's narrow screen Web, and it will be changed to a horizontal scrolling navigation bar at the top under compact-web.
              spec:docs/settings-narrow-layout.md */}
          <aside className="min-w-0">
            <div className="flex h-full flex-col compact-web:flex-row compact-web:items-center">
              <div className="h-12 [app-region:drag] compact-web:hidden"></div>
              <div className="px-2 pb-3 pt-3 compact-web:shrink-0 compact-web:py-1.5 compact-web:pr-0">
                {onBack ? (
                  <ControlHintTooltip
                    title={intl.formatMessage({
                      id: "workspace.backToWorkspace",
                    })}
                    side="right"
                    align="center"
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      size="lg"
                      data-testid={TID_SETTINGS_BACK_BUTTON}
                      aria-label={intl.formatMessage({
                        id: "workspace.backToWorkspace",
                      })}
                      className="m-1 w-[calc(100%-0.5rem)] justify-start gap-2 rounded-xl bg-surface px-1.5 text-remote-foreground-muted hover:bg-surface-hover hover:text-foreground max-lg:m-1 max-lg:size-10 max-lg:justify-center max-lg:px-0"
                      onClick={() => {
                        runUserAction({
                          input: {
                            featureId: "settings.navigation",
                            action: "back_to_workspace",
                            trigger: "button",
                          },
                          operation: () => {
                            if (pluginNavigationOrigin === "plugin-store") {
                              requestPluginStoreOpen("user");
                            }
                            onBack?.();
                          },
                          completed: { resultSource: "local_commit" },
                          failureStage: "navigation_commit",
                        });
                      }}
                    >
                      <ArrowLeft className="size-4" />
                      <span className="max-lg:sr-only">
                        {intl.formatMessage({
                          id: "workspace.backToWorkspace",
                        })}
                      </span>
                    </Button>
                  </ControlHintTooltip>
                ) : null}
              </div>

              <div className="px-3 pb-3 max-lg:flex max-lg:justify-center compact-web:shrink-0 compact-web:px-1 compact-web:pb-0">
                <SettingsSearch
                  sections={settingsSections}
                  availability={{
                    desktop: Boolean(isDesktop),
                    windowsHost: hostPlatform === "win32",
                    tray: Boolean(isWindowsDesktop || isLinuxDesktop),
                    notWindows: !isWindowsDesktop,
                    macDesktop: Boolean(isDesktop && isMacDesktop),
                    computerUse: resolveComputerUseAvailability({
                      isDesktop: Boolean(isDesktop),
                      isMacDesktop: Boolean(isMacDesktop),
                      isWindowsDesktop: Boolean(isWindowsDesktop),
                      remoteSessionId: activeWorkspaceTab?.remoteSessionId,
                      remoteTarget: activeWorkspaceTab?.remoteTarget,
                      workspaceIdentity: activeWorkspaceIdentity,
                    }).supported,
                  }}
                  onSelect={({ section, setting }) => navigateToSettingsSection(section, setting)}
                />
              </div>

              <nav
                ref={settingsNavRef}
                aria-label={intl.formatMessage({ id: "settings.navLabel" })}
                className="flex-1 overflow-y-auto px-2 pb-3 compact-web:min-w-0 compact-web:overflow-x-auto compact-web:overflow-y-hidden compact-web:py-1.5"
              >
                <div className="space-y-4 compact-web:flex compact-web:items-center compact-web:gap-2 compact-web:space-y-0">
                  {settingsSectionGroups.map((group, groupIndex) => {
                    const groupLabel = intl.formatMessage({
                      id: group.titleId,
                    });
                    const groupLabelId = `settings-sidebar-group-${group.id}`;

                    return (
                      <div
                        key={group.id}
                        role="group"
                        aria-labelledby={groupLabelId}
                        className={cn(
                          "space-y-1 compact-web:flex compact-web:shrink-0 compact-web:items-center compact-web:gap-1 compact-web:space-y-0",
                          groupIndex > 0 &&
                            "max-lg:border-t max-lg:border-border max-lg:pt-3 compact-web:border-t-0 compact-web:border-l compact-web:pt-0 compact-web:pl-2",
                        )}
                      >
                        <div
                          id={groupLabelId}
                          className="px-2.5 pb-1 text-ui-sm font-medium text-remote-foreground-muted max-lg:sr-only"
                        >
                          {groupLabel}
                        </div>
                        {group.sections
                          .filter(({ id }) => isSettingsSectionAvailable(id, Boolean(isDesktop)))
                          .map(({ id, icon: Icon, titleId }) => {
                            const isActive = activeSection === id;
                            const label = intl.formatMessage({ id: titleId });

                            return (
                              <SettingsSidebarButton
                                key={id}
                                icon={Icon}
                                label={label}
                                active={isActive}
                                aria-current={isActive ? "page" : undefined}
                                data-testid={testId(TID_SETTINGS_SECTION_NAV, id)}
                                data-settings-section-nav={id}
                                onClick={() => {
                                  runUserAction({
                                    input: {
                                      featureId: "settings.navigation",
                                      action: "open_section",
                                      trigger: "button",
                                    },
                                    operation: () => navigateToSettingsSection(id),
                                    completed: { resultSource: "local_commit", sectionId: id },
                                    failureStage: "navigation_commit",
                                  });
                                }}
                              >
                                <span className="flex min-w-0 flex-1 items-center gap-2">
                                  <span className="truncate text-ui-base text-foreground">
                                    {label}
                                  </span>
                                </span>
                              </SettingsSidebarButton>
                            );
                          })}
                      </div>
                    );
                  })}
                </div>
              </nav>

              <div className="max-lg:hidden">
                <WorkspaceSidebarFooter
                  theme={theme}
                  localeMenuValue={localePreference}
                  onLocaleChange={handleFooterLocaleChange}
                  onThemeChange={handleFooterThemeChange}
                  onSettingsButtonClick={onBack}
                  onUsageClick={handleOpenUsageSettings}
                  onUpgradeClick={handleOpenCodingPlanUpgradeSettings}
                  onLogin={onLogin}
                  onLogout={onLogout}
                  settingsButtonMode="back"
                  user={user}
                  // The avatar menu is the shared menu of WorkspaceSidebarFooter, and the Settings scene cannot lose the desktop platform capabilities.
                  // Before, isDesktop was not transparently transmitted here, resulting in the same avatar menu missing the interface zoom entry on the settings page.
                  isDesktop={isDesktop}
                />
              </div>
            </div>
          </aside>

          <section
            data-settings-content-frame="true"
            className={cn(
              "flex min-h-0 flex-col",
              // The desktop platform uniformly reuses the panel inset of the main workspace; the left side is still connected to the navigation, and the top is taken over by an independent drag and drop blank.
              isDesktop ? (isWindowsDesktop ? "pr-1.5 pb-1.5" : "pr-1 pb-1") : "p-0",
            )}
          >
            <div
              data-settings-top-inset={isDesktop ? "true" : undefined}
              // The lower panel uses h-full; the top margin cannot participate in flex shrinkage, otherwise 6px will become a decimal pixel.
              className={cn(
                "shrink-0 [app-region:drag]",
                isDesktop && (isWindowsDesktop ? "h-1.5" : "h-1"),
                isMacDesktop && "max-lg:h-16",
              )}
            />
            <div
              data-settings-panel-frame="true"
              className={cn(
                "relative flex flex-col min-h-0 h-full border border-border bg-background",
                // Directly writing pixel rounded corners will bypass the design token; the settings page and workspace reuse rounded-md (default 6px).
                isWindowsDesktop ? "rounded-md" : "rounded-xl",
              )}
            >
              {!usesInlineWindowControls ? (
                <div
                  className={cn(
                    // Settings uses the same question mark positioning as new task: positioning in the content panel, the outer layer gives way to the self-drawing window button area, and the inner layer remains top-2.5/right-2.5.
                    "absolute top-0 z-50 h-10 w-10 pointer-events-auto [app-region:no-drag]",
                    "right-0",
                  )}
                >
                  <div className="absolute right-2.5 top-2.5 pointer-events-auto [app-region:no-drag]">
                    <WorkspaceHelpMenuButton
                      className="relative z-50 [app-region:no-drag]"
                      isDesktop={Boolean(isDesktop)}
                    />
                  </div>
                </div>
              ) : null}
              <SettingsBreadcrumbProvider
                onItemsChange={setSettingsBreadcrumbItems}
                sectionLabel={settingsBreadcrumbSectionLabel}
              >
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="flex h-12 shrink-0">
                    <div
                      // The Settings narrow layout will harvest icon rail in max-lg like the left navigation.
                      // At this time, the outer layer has provided a top drag/avoidance area of ​​max-lg:h-16, and retaining h-10 in the inner layer will push the content further down.
                      // Electron's drag area cannot overlap with the help/window button hit area in the upper right corner;
                      // Here, the right button area is removed from the drag bar to prevent the real mouse click from being swallowed by the title bar drag.
                      // Windows/Linux settings pages jointly avoid the upper right corner menu and inline window control group.

                      className={cn(
                        "min-w-0 flex-1 [app-region:drag]",
                        // Four 28px buttons, 2px spacing within the group, and 8px padding left and right, for a total of 134px.
                        usesInlineWindowControls ? "mr-[134px]" : "mr-12",
                      )}
                    >
                      <SettingsHeaderBreadcrumb
                        ariaLabel={intl.formatMessage({
                          id: "settings.breadcrumbLabel",
                        })}
                        items={visibleSettingsBreadcrumbItems}
                      />
                    </div>
                  </div>
                  <>
                    <main className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
                      <div
                        className={cn(
                          SETTINGS_FRAME_CONTENT_CLASSNAME,
                          "flex flex-col gap-8",
                          isMacDesktop && "pt-0",
                          // isWindowsDesktop && "pt-12",
                        )}
                      >
                        {/* Data synchronization comes with titles and migration portals to avoid repeated display of titles and spacing in public page headers. */}
                        {activeSection !== "dataSync" ? (
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex min-w-0 flex-wrap items-center gap-3">
                                {showActiveSectionTitle ? (
                                  <h2 className="text-ui-settings-title font-semibold tracking-tight text-foreground lg:text-ui-settings-title-lg">
                                    {activeSectionLabel}
                                  </h2>
                                ) : null}
                                {!hasVisibleSettingsBreadcrumb && activeSectionMeta.titleBadgeId ? (
                                  <span className="inline-flex h-6 items-center rounded-md border border-border px-2 text-ui-xs font-semibold tracking-normal text-foreground">
                                    {intl.formatMessage({
                                      id: activeSectionMeta.titleBadgeId,
                                    })}
                                  </span>
                                ) : null}
                                {activeSection === "usage" ? (
                                  <SettingsUsageProviderTabs
                                    activeTab={usageActiveTab}
                                    codingPlanSources={usageCodingPlanSources}
                                    onTabChange={handleUsageTabSelect}
                                  />
                                ) : null}
                              </div>
                            </div>
                            {activeSection === "projects" ? (
                              <p className="mt-2 max-w-2xl text-ui-base text-foreground-subtle">
                                {intl.formatMessage({ id: "projectManagement.intro" })}
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                        <div className="space-y-8">
                          {activeSection === "general" ? (
                            <GeneralSectionContent
                              localePreference={localePreference}
                              interfaceMode={interfaceMode}
                              setInterfaceMode={setInterfaceMode}
                              isDesktop={isDesktop}
                              isWindowsDesktop={isWindowsDesktop}
                              isLinuxDesktop={isLinuxDesktop}
                              linuxCloseToTray={linuxCloseToTray}
                              platform={platform}
                              notificationEnabled={notificationEnabled}
                              notificationSoundEnabled={notificationSoundEnabled}
                              closeToTrayOnWindows={closeToTrayOnWindows}
                              keepAwakeWhileRunning={sharedSettings?.keepAwakeWhileRunning ?? false}
                              mobilePushEnabled={sharedSettings?.mobilePushEnabled ?? true}
                              onMobilePushEnabledChange={handleMobilePushEnabledChange}
                              desktopChromiumHardwareAccelerationEnabled={
                                desktopChromiumHardwareAccelerationEnabled
                              }
                              receivePreviewUpdates={receivePreviewUpdates}
                              autoDownloadAndInstallUpdates={autoDownloadAndInstallUpdates}
                              dataBaseDir={dataBaseDir}
                              terminalInheritSystemProfile={terminalInheritSystemProfile}
                              terminalFontFamily={terminalFontFamily}
                              integratedTerminalShell={integratedTerminalShell}
                              integratedTerminalShellOptions={integratedTerminalShellOptions}
                              httpProxy={httpProxy}
                              httpProxyNoProxy={httpProxyNoProxy}
                              httpProxyCaCertPath={httpProxyCaCertPath}
                              defaultHomeDir={defaultHomeDir}
                              showIntegratedTerminalShell={hostPlatform === "win32"}
                              setLocalePreference={handleFooterLocaleChange}
                              setNotificationEnabled={(enabled) =>
                                runUserAction({
                                  input: {
                                    featureId: "settings.notification",
                                    action: "toggle_notification",
                                    trigger: "switch",
                                  },
                                  operation: () => setNotificationEnabled(enabled),
                                  completed: {
                                    resultSource: "local_commit",
                                    stateAfter: enabled ? "enabled" : "disabled",
                                  },
                                  failureStage: "local_commit",
                                })
                              }
                              setNotificationSoundEnabled={(enabled) =>
                                runUserAction({
                                  input: {
                                    featureId: "settings.notification",
                                    action: "toggle_notification_sound",
                                    trigger: "switch",
                                  },
                                  operation: () => setNotificationSoundEnabled(enabled),
                                  completed: {
                                    resultSource: "local_commit",
                                    stateAfter: enabled ? "enabled" : "disabled",
                                  },
                                  failureStage: "local_commit",
                                })
                              }
                              onDataBaseDirChange={handleDataBaseDirChange}
                              onSelectDataBaseDir={selectDirectory}
                              onTerminalInheritSystemProfileChange={
                                handleTerminalInheritSystemProfileChange
                              }
                              onTerminalFontFamilyChange={handleTerminalFontFamilyChange}
                              onIntegratedTerminalShellChange={handleIntegratedTerminalShellChange}
                              onHttpProxyChange={handleHttpProxyChange}
                              onHttpProxyNoProxyChange={handleHttpProxyNoProxyChange}
                              onHttpProxyCaCertPathChange={handleHttpProxyCaCertPathChange}
                              onCloseToTrayOnWindowsChange={handleCloseToTrayOnWindowsChange}
                              onKeepAwakeWhileRunningChange={handleKeepAwakeWhileRunningChange}
                              onDesktopChromiumHardwareAccelerationChange={
                                handleDesktopChromiumHardwareAccelerationChange
                              }
                              onReceivePreviewUpdatesChange={handleReceivePreviewUpdatesChange}
                              onAutoDownloadAndInstallUpdatesChange={
                                handleAutoDownloadAndInstallUpdatesChange
                              }
                              onOpenOnboardingDialog={() =>
                                runUserAction({
                                  input: {
                                    featureId: "settings.navigation",
                                    action: "open_onboarding",
                                    trigger: "button",
                                  },
                                  operation: openOccupationOnboarding,
                                  completed: { resultSource: "local_commit" },
                                  failureStage: "dialog_open",
                                })
                              }
                            />
                          ) : activeSection === "agentBehavior" ? (
                            <AgentBehaviorSectionContent
                              toolSearchMode={toolSearchMode}
                              onToolSearchModeChange={handleToolSearchModeChange}
                              nativeSearchEnhancementsEnabled={nativeSearchEnhancementsEnabled}
                              onNativeSearchEnhancementsEnabledChange={
                                handleNativeSearchEnhancementsEnabledChange
                              }
                              totalTokensReminderEnabled={totalTokensReminderEnabled}
                              onTotalTokensReminderEnabledChange={
                                handleTotalTokensReminderEnabledChange
                              }
                              agentAlwaysBackgroundEnabled={agentAlwaysBackgroundEnabled}
                              onAgentAlwaysBackgroundEnabledChange={
                                handleAgentAlwaysBackgroundEnabledChange
                              }
                              messageStreamShowReasoning={messageStreamShowReasoning}
                              messageStreamShowTodos={messageStreamShowTodos}
                              pixcodeInteractionBehavior={pixcodeInteractionBehavior}
                              askUserQuestionAutoResolutionEnabled={
                                askUserQuestionAutoResolutionEnabled
                              }
                              modelIoFullRetentionEnabled={modelIoFullRetentionEnabled}
                              onMessageStreamShowReasoningChange={
                                handleMessageStreamShowReasoningChange
                              }
                              onMessageStreamShowTodosChange={handleMessageStreamShowTodosChange}
                              onPixCodeInteractionBehaviorChange={
                                handlePixCodeInteractionBehaviorChange
                              }
                              onAskUserQuestionAutoResolutionEnabledChange={
                                handleAskUserQuestionAutoResolutionEnabledChange
                              }
                              onModelIoFullRetentionEnabledChange={
                                handleModelIoFullRetentionEnabledChange
                              }
                              replyLanguage={sharedSettings?.replyLanguage}
                            />
                          ) : activeSection === "dataSync" ? (
                            isDesktop ? (
                              <DataSyncSection
                                snapshot={sourceManagementSnapshot}
                                deviceSyncStateService={localHostServices.deviceSyncStateService}
                                onOpenRemoteConnection={onOpenRemoteWorkspace}
                                onOpenMigration={requestMigrationDialog}
                              />
                            ) : null
                          ) : activeSection === "remoteDevices" ? (
                            sharedSettings && isDesktop && sourceManagement ? (
                              <SourceServerManagementPanel
                                key={`remote:${settingsSectionNavigationVersion}`}
                                targetSourceServerId={targetSourceServerId}
                                targetSourceServerDetails={targetSourceServerDetails}
                                onTargetSourceServerFocused={() => {
                                  setTargetSourceServerId(undefined);
                                  setTargetSourceServerDetails(false);
                                }}
                                management={sourceManagement}
                                onCreateConnection={
                                  onOpenRemoteWorkspace
                                    ? () =>
                                        onOpenRemoteWorkspace({ completion: "device-management" })
                                    : undefined
                                }
                                onConnectProfile={
                                  remoteWorkspaceController
                                    ? (profileId) =>
                                        remoteWorkspaceController.dispatch({
                                          type: "connect-device",
                                          profileId,
                                          effect: "device-management",
                                        })
                                    : onOpenRemoteWorkspace
                                      ? (profileId) =>
                                          onOpenRemoteWorkspace({
                                            preferredProfileId: profileId,
                                            completion: "device-management",
                                          })
                                      : undefined
                                }
                                onDisconnectSource={
                                  remoteWorkspaceController
                                    ? (sourceServerId) =>
                                        remoteWorkspaceController.dispatch({
                                          type: "disconnect-device",
                                          sourceServerId,
                                        })
                                    : undefined
                                }
                                onOpenProject={
                                  onOpenRemoteWorkspace
                                    ? async (sourceServerId, path, profileId) => {
                                        // Only uploading a directory will be treated as a new creation by Root; reuse the unique directory owner in the sidebar and fix the original entry simultaneously.
                                        const preference =
                                          projectDirectory &&
                                          resolveRecentRemoteProjectPreference(
                                            projectDirectory.directory,
                                            {
                                              sourceServerId,
                                              path,
                                              profileId,
                                            },
                                          );
                                        if (!preference) {
                                          throw Object.assign(
                                            new Error("remote-project.entry-not-found"),
                                            {
                                              code: "recent-project-unresolved",
                                            },
                                          );
                                        }
                                        onBack?.();
                                        onOpenRemoteWorkspace(preference);
                                      }
                                    : undefined
                                }
                                onShowUpdateDetails={(sourceServerId) => {
                                  setPendingSettingsSectionIntent("remoteDevices", {
                                    sourceServerId,
                                    sourceServerDetails: true,
                                  });
                                  openSettingsTab();
                                }}
                                workspaceTabs={workspaceTabs}
                                onShowInSidebar={(sourceServerId) => {
                                  const target = workspaceTabs.find(
                                    (tab) =>
                                      getWorkspaceSourceServerId(tab, {
                                        workspaceHistory:
                                          sourceManagementSnapshot?.workspaceHistory,
                                      }) === sourceServerId,
                                  );
                                  onBack?.();
                                  if (target) {
                                    // It has been confirmed that you only need to return to the device workspace; the old project DOM identifier has been removed and it will no longer look for it asynchronously and seize focus.
                                    activateTab(target.id);
                                  }
                                }}
                                settings={sharedSettings}
                                onUpdateSettings={updateSharedSettings}
                                hideProjectDeviceNames={hideProjectDeviceNames}
                                onHideProjectDeviceNamesChange={setHideProjectDeviceNames}
                              />
                            ) : (
                              <p className="text-ui-sm text-remote-foreground-muted">
                                {intl.formatMessage({
                                  id: sharedSettings ? "settings.source.empty" : "common.loading",
                                })}
                              </p>
                            )
                          ) : activeSection === "softwareUpdate" ? (
                            <SoftwareUpdateSection isDesktop={Boolean(isDesktop)} />
                          ) : activeSection === "appearance" ? (
                            <AppearanceSectionContent
                              isMacDesktop={Boolean(isDesktop && isMacDesktop)}
                              fontSmoothingEnabled={fontSmoothingEnabled}
                              setFontSmoothingEnabled={setFontSmoothingEnabled}
                              codePreviewSettings={codePreviewSettings}
                              setCodePreviewSettings={handleCodePreviewSettingsChange}
                              theme={theme}
                              setTheme={(nextTheme) => handleFooterThemeChange(nextTheme)}
                              uiFontSizePx={uiFontSizePx}
                              setUiFontSizePx={(fontSizePx) =>
                                runUserAction({
                                  input: {
                                    featureId: "settings.appearance",
                                    action: "change_ui_font_size",
                                    trigger: "keyboard",
                                  },
                                  operation: () => setUiFontSizePx(fontSizePx),
                                  completed: {
                                    resultSource: "local_commit",
                                    valueAfter: String(fontSizePx),
                                  },
                                  failureStage: "local_commit",
                                })
                              }
                            />
                          ) : activeSection === "shortcuts" ? (
                            <ShortcutSettingsSection isDesktop={Boolean(isDesktop)} />
                          ) : activeSection === "modelProvider" ? (
                            <ServiceProvider services={localHostServices}>
                              {/* The model configuration belongs to the local global source of truth; it cannot be injected into the remote Host when activating the remote workspace. */}
                              <ModelProviderSection
                                workspacePath={activeWorkspacePath ?? captionWorkspacePath ?? ""}
                                connectivityWorkspacePath={
                                  localModelProviderConnectivityWorkspacePath
                                }
                                connectivityWorkspaceRequired={isRemoteModelProviderWorkspace}
                                pendingModelProviderTarget={pendingModelProviderTarget}
                                onConsumePendingModelProviderTarget={() =>
                                  setPendingModelProviderTarget(undefined)
                                }
                              />
                            </ServiceProvider>
                          ) : activeSection === "personalization" ? (
                            // Personalized instructions are edited on the local machine ~/.pixcode/AGENTS.md(Agent the file actually read).
                            // Only the desktop local entry can be edited: the base services of mobile phone remote control may belong to the remote
                            // Source (remoteWorkspaceServiceCollection registers the remote settingService),
                            // The editor will write to the wrong machine; the web client only displays local desktop guidance.
                            <PersonalizationSection
                              settingService={localHostServices.settingService}
                              isDesktop={Boolean(isDesktop)}
                            />
                          ) : activeSection === "memory" ? (
                            <MemorySettingsPage
                              workspacePath={activeWorkspacePath}
                              workspaceIdentity={activeWorkspaceIdentity}
                              isDesktop={Boolean(isDesktop)}
                              workspaceDisplayNames={memoryWorkspaceDisplayNames}
                            />
                          ) : activeSection === "plugin" ? (
                            <PluginsSection
                              key={`plugin:${settingsSectionNavigationVersion}`}
                              isDesktop={Boolean(isDesktop)}
                              isMacDesktop={Boolean(isMacDesktop)}
                              isWindowsDesktop={Boolean(isWindowsDesktop)}
                              isWebRemoteControl={isWebRemoteControl}
                              initialTab={pluginTab}
                              initialScopeKey={pluginScopeKey}
                              workspacePath={activeWorkspacePath}
                              workspaceIdentity={activeWorkspaceIdentity}
                              showMarketplaceBreadcrumb={pluginNavigationOrigin === "plugin-store"}
                              onCreateTask={onCreateTask}
                              onOpenPluginStore={(_returnScopeKey, intent) => {
                                // To add market and browsing plug-ins, leave the settings layer first and then display the store.
                                requestPluginStoreOpen({ returnScopeKey: "user", intent });
                                onBack?.();
                              }}
                            />
                          ) : activeSection === "mcp" ? (
                            <PluginsSection
                              key={`mcp:${settingsSectionNavigationVersion}`}
                              mode="mcp"
                              initialScopeKey={pluginScopeKey}
                              isWebRemoteControl={isWebRemoteControl}
                              workspacePath={activeWorkspacePath}
                              workspaceIdentity={activeWorkspaceIdentity}
                              onCreateTask={onCreateTask}
                              onOpenPluginStore={(_returnScopeKey, intent) => {
                                // To add market and browsing plug-ins, leave the settings layer first and then display the store.
                                requestPluginStoreOpen({ returnScopeKey: "user", intent });
                                onBack?.();
                              }}
                            />
                          ) : activeSection === "skill" ? (
                            <PluginsSection
                              key={`skill:${settingsSectionNavigationVersion}`}
                              mode="skill"
                              isWebRemoteControl={isWebRemoteControl}
                              workspacePath={activeWorkspacePath}
                              workspaceIdentity={activeWorkspaceIdentity}
                              onCreateTask={onCreateTask}
                              onOpenPluginStore={(_returnScopeKey, intent) => {
                                // To add market and browsing plug-ins, leave the settings layer first and then display the store.
                                requestPluginStoreOpen({ returnScopeKey: "user", intent });
                                onBack?.();
                              }}
                            />
                          ) : activeSection === "migration" ? (
                            <MigrationSection
                              workspacePath={activeWorkspacePath}
                              workspaceIdentity={activeWorkspaceIdentity}
                              isDesktop={isDesktop}
                            />
                          ) : activeSection === "projects" ? (
                            <ProjectManagement />
                          ) : activeSection === "archives" ? (
                            <div className="min-w-0 space-y-6">
                              <TaskAutoArchiveSettings
                                taskAutoArchiveEnabled={taskAutoArchiveEnabled}
                                taskAutoArchiveOlderThanDays={taskAutoArchiveOlderThanDays}
                                onTaskAutoArchiveEnabledChange={handleTaskAutoArchiveEnabledChange}
                                onTaskAutoArchiveOlderThanDaysChange={
                                  handleTaskAutoArchiveOlderThanDaysChange
                                }
                              />
                              <ArchiveManagement />
                            </div>
                          ) : activeSection === "shares" ? (
                            <SettingsShareManagement
                              signedIn={Boolean(user)}
                              onLogin={onLogin}
                              onOpenTask={onOpenTask}
                            />
                          ) : activeSection === "usage" ? (
                            <UsageStatsSection
                              activeTab={usageActiveTab}
                              providerSourcesLoading={usageProviderSettingsLoading}
                              selectedCodingPlanSource={selectedUsageCodingPlanSource}
                              workspaceIdentity={activeWorkspaceIdentity}
                              workspacePath={activeWorkspacePath ?? undefined}
                            />
                          ) : activeSection === "subagents" ? (
                            <SubagentsSection
                              onManageModels={handleOpenModelProviderSettings}
                              workspacePath={activeWorkspacePath}
                              workspaceIdentity={activeWorkspaceIdentity}
                            />
                          ) : activeSection === "automations" ? (
                            <AutomationsSection
                              workspacePath={activeWorkspacePath}
                              workspaceIdentity={activeWorkspaceIdentity}
                            />
                          ) : activeSection === "commands" ? (
                            <PluginsSection
                              mode="command"
                              isWebRemoteControl={isWebRemoteControl}
                              workspacePath={activeWorkspacePath}
                              workspaceIdentity={activeWorkspaceIdentity}
                              onCreateTask={onCreateTask}
                              onOpenPluginStore={(_returnScopeKey, intent) => {
                                // To add market and browsing plug-ins, leave the settings layer first and then display the store.
                                requestPluginStoreOpen({ returnScopeKey: "user", intent });
                                onBack?.();
                              }}
                            />
                          ) : activeSection === "hooks" ? (
                            <HooksSection
                              key={`hooks:${settingsSectionNavigationVersion}`}
                              // Only the worktree audit intent has a fixed scope; other entries maintain their original default scope.
                              initialScopeKey={hookWorkspacePath ? pluginScopeKey : undefined}
                              reviewWorkspacePath={hookWorkspacePath}
                              workspacePath={activeWorkspacePath}
                              workspaceIdentity={activeWorkspaceIdentity}
                            />
                          ) : activeSection === "workspaceFileSearch" ? (
                            <WorkspaceFileSearchSection
                              workspacePath={activeWorkspacePath}
                              workspaceIdentity={activeWorkspaceIdentity}
                            />
                          ) : activeSection === "browser" ? (
                            <BrowserSettingsSection
                              isDesktop={Boolean(isDesktop)}
                              isWindowsDesktop={isWindowsDesktop}
                              workspacePath={activeWorkspacePath}
                              workspaceIdentity={activeWorkspaceIdentity}
                              embeddedBrowserAllowInsecureCertificates={
                                embeddedBrowserAllowInsecureCertificates
                              }
                              onEmbeddedBrowserAllowInsecureCertificatesChange={
                                handleEmbeddedBrowserAllowInsecureCertificatesChange
                              }
                            />
                          ) : activeSection === "computerUse" ? (
                            <ComputerUseSection
                              isDesktop={Boolean(isDesktop)}
                              isMacDesktop={Boolean(isMacDesktop)}
                              isWindowsDesktop={Boolean(isWindowsDesktop)}
                              workspacePath={activeWorkspacePath}
                              workspaceIdentity={activeWorkspaceIdentity}
                              remoteSessionId={activeWorkspaceTab?.remoteSessionId}
                              remoteTarget={activeWorkspaceTab?.remoteTarget}
                              localWorkspacePath={activeWorkspaceTab?.localWorkspacePath}
                            />
                          ) : null}
                        </div>
                      </div>
                    </main>
                  </>
                </div>
              </SettingsBreadcrumbProvider>
            </div>
          </section>
        </div>
      </DesktopWindowFrame>
    </SettingsSearchTargetContext.Provider>
  );
}
