import {
  SettingsScopeDeviceProvider,
  SettingsScopeBlockedNotice,
  resolveSettingsScopeBlock,
  useSettingsScope,
  useSettingsScopeForm,
} from "@/settings-scope/index.js";
/* eslint-disable max-lines -- Hooks page aggregation scope, plug-in projection, search and configuration writing process. */
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import type {
  Hook,
  HookConfig,
  PixCodeInstalledPluginSummary,
  PixCodePluginInfo,
} from "@pixcode/shared";
import type { IHooksService } from "@pixcode/services";
import { Button } from "@/components/ui/button.js";
import { toast } from "@/components/ui/toast.js";
import { useConfirmDialog } from "@/hooks/useConfirmDialog.js";
import { useConfigWorkspaceServicesResolution as useWorkspaceServicesResolution } from "@/workspace-config-catalog/index.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { invalidateDeferredDraftSessionForRuntimeChange } from "@/lib/pixcodeDraftSkillInvalidation.js";
import { getHooksCacheKey, useHooksStore } from "@/store/hooksStore.js";
import { usePluginManagementStore } from "@/store/pluginManagementStore.js";
import { HookForm } from "./HookForm.js";
import { SettingsBreadcrumbReporter } from "@/settings/SettingsHeaderBreadcrumb.js";
import { SettingsSearchInput } from "@/settings/SettingsSearchInput.js";
import { SettingsResourceHeaderActions } from "@/settings/SettingsResourceHeaderActions.js";
import { getWorkspaceKey } from "@/lib/workspaceKey.js";
import { HooksList, type HookScope, type PluginHookRow } from "./HooksList.js";
import { useWorkspaceHookInlineTrust } from "./useWorkspaceHookInlineTrust.js";
import { useWorkspaceHookReviewStore } from "@/store/workspaceHookReviewStore.js";
import { PluginScopeMenu } from "@/settings/PluginScopeMenu.js";
import { PluginLoadingState, PluginSearchEmptyState } from "@/settings/PluginInstallEmptyState.js";
import {
  resolvePluginDisplayName,
  resolveUniquePluginListingByName,
} from "@/settings/pluginStoreListing.js";
import {
  shouldShowWorkspaceHookTrustNotice,
  WorkspaceHookTrustNotice,
} from "@/settings/WorkspaceHookTrustNotice.js";

interface HooksSectionProps {
  workspacePath?: string | null;
  workspaceIdentity?: string;
  /** The scope specified by the navigation intent (project page scope key). */
  initialScopeKey?: string;
  /** Session cwd when "going to review" from a managed worktree task; only applies to items corresponding to initialScopeKey. */
  reviewWorkspacePath?: string;
}

function isEditableHook(hook: Hook): boolean {
  // workspace-hook-trust: Discovery will issue the editable flag at runtime (the workspace Hook is in
  // The configuration cannot be changed directly on the runtime side), priority is respected; when the local Settings finds that the path does not have this flag, it will fall back to the old rules.
  return hook.editable ?? (!hook.location || hook.location.source === "pixcode");
}

// workspace-hook-trust: The line with editable=false and source=pixcode is "upstream/ancestor pixcode.json
// Read-only workspace Hook" in the. They are not external format compatible import sources, plugging into Legacy will make the Import button
// It will inevitably fail (importHook rejects source=pixcode), and also violates the "read-only but trustable" agreement.
// Such rows should stay in the Installed group, gated by the trust state Switch, and go through the inner Trust process.
export function isReadOnlyPixCodeHook(hook: Hook): boolean {
  return hook.editable === false && (hook.location?.source ?? "pixcode") === "pixcode";
}

function isInCompatibilitySection(hook: Hook): boolean {
  return !isEditableHook(hook) && !isReadOnlyPixCodeHook(hook);
}

/**
 * workspace-hook-trust: parse the scope switching target corresponding to the "latest review binding".
 * Pure function (for use by HooksSection and single test):
 * - Press request.createdAt to get the latest binding (the generation increment of the same runtime flow will also
 *   Refresh createdAt, the semantics is "the latest audit");
 * - The identity will first match the scope key of the tab exactly; only the old local binding without identity will be pressed.
 *   workspacePath fallback (consistent with the downgrade rules of matchesWorkspaceBinding);
 * - The corresponding tab cannot be found (the workspace is closed/unknown) and returns null - the caller cannot switch to it.
 */
export function resolveLatestReviewScopeTarget(
  bindings: Record<
    string,
    {
      request: { interactionId: string; createdAt: number; workspaceIdentity?: string };
      workspacePath: string;
    }
  >,
  workspaceTabs: readonly { workspacePath: string; workspaceIdentity?: string }[],
): { interactionId: string; scopeKey: string } | null {
  let latest: {
    interactionId: string;
    createdAt: number;
    workspaceIdentity?: string;
    workspacePath: string;
  } | null = null;
  for (const binding of Object.values(bindings)) {
    if (!latest || binding.request.createdAt > latest.createdAt) {
      latest = {
        interactionId: binding.request.interactionId,
        createdAt: binding.request.createdAt,
        workspaceIdentity: binding.request.workspaceIdentity,
        workspacePath: binding.workspacePath,
      };
    }
  }
  if (!latest) return null;
  // The key rules are consistent with getPluginWorkspaceKey (identity takes precedence, fallback to workspacePath),
  // This is inlined rather than reused to avoid the helper relying on the complete type of WorkspaceTabState and to facilitate single testing.
  const scopeKeyOf = (tab: { workspacePath: string; workspaceIdentity?: string }) =>
    tab.workspaceIdentity?.trim() || tab.workspacePath;
  const identity = latest.workspaceIdentity?.trim();
  const tab = identity
    ? workspaceTabs.find((candidate) => scopeKeyOf(candidate) === identity)
    : workspaceTabs.find((candidate) => candidate.workspacePath === latest!.workspacePath);
  return tab ? { interactionId: latest.interactionId, scopeKey: scopeKeyOf(tab) } : null;
}

/**
 * Hook read and write targets are only determined by the selected Scope entry.
 * Bug root cause: When selecting a local project (without identity), `??` was used to fall back to the identity of the active chat workspace.
 * When the active workspace is remote, the local path is matched with the remote identity and sent to the Source Server, and the remote `mkdir '/Users'` reports EACCES.
 * User Scope Use the Scope menu to select the "user" anchor point of the device (local project/device home) and no longer follow the current workspace.
 */
export function resolveHookScopeTarget(
  selectedWorkspace: { workspacePath: string; workspaceIdentity?: string } | undefined,
  userTarget: { workspacePath: string } | null | undefined,
): { workspacePath: string | null | undefined; workspaceIdentity: string | undefined } {
  return selectedWorkspace
    ? {
        workspacePath: selectedWorkspace.workspacePath,
        workspaceIdentity: selectedWorkspace.workspaceIdentity,
      }
    : { workspacePath: userTarget?.workspacePath, workspaceIdentity: undefined };
}

export function buildPluginHookRows(
  plugins: readonly Pick<PixCodePluginInfo, "enabled" | "hookDetails" | "id" | "name">[],
  installedPlugins: readonly Pick<PixCodeInstalledPluginSummary, "id" | "scope">[],
  scopeMetadataKnown: boolean,
): PluginHookRow[] {
  const scopeByPluginId = new Map(
    installedPlugins.map((plugin) => [plugin.id, plugin.scope] as const),
  );
  return plugins.flatMap((plugin) =>
    (plugin.hookDetails ?? []).map((detail) => ({
      detail,
      pluginEnabled: plugin.enabled,
      pluginId: plugin.id,
      pluginName: plugin.name,
      // When overview is downgraded, installedPlugins=[] means that the scope is unknown and cannot be forged as User.
      pluginScope: scopeMetadataKnown ? scopeByPluginId.get(plugin.id) : undefined,
    })),
  );
}

export function filterPluginHooksByScope(
  pluginHooks: readonly PluginHookRow[],
  scope: HookScope,
): PluginHookRow[] {
  const expectedScope = scope === "project" ? "workspace" : "user";
  // Unknown scope is retained in both Tabs and marked by a list to avoid hiding the real plug-in Hook when downgrading.
  return pluginHooks.filter(
    (hook) => hook.pluginScope === undefined || hook.pluginScope === expectedScope,
  );
}

export function HooksSection({
  workspacePath,
  workspaceIdentity,
  initialScopeKey,
  reviewWorkspacePath,
}: HooksSectionProps) {
  const { intl, locale } = usePixCodeIntl();
  const confirmDialog = useConfirmDialog();
  const hooksState = useHooksStore();
  const plugins = usePluginManagementStore((state) => state.plugins);
  const availablePlugins = usePluginManagementStore((state) => state.availablePlugins);
  const installedPlugins = usePluginManagementStore((state) => state.installedPlugins);
  const marketplaceAvailabilityKnown = usePluginManagementStore(
    (state) => state.marketplaceAvailabilityKnown,
  );
  const pluginsLoading = usePluginManagementStore((state) => state.loading);
  const pluginsError = usePluginManagementStore((state) => state.error);
  const initializePlugins = usePluginManagementStore((state) => state.initialize);
  const [query, setQuery] = useState("");
  // Scope status is the only owner: the "user" of the device where the current workspace is located is selected by default; the remote "user" is via source-settings.
  const scope = useSettingsScope({ workspacePath, workspaceIdentity, initialScopeKey });
  // The form belongs to the device that opened it (the hook is null to create a new one). For the root cause and fix, see useSettingsScopeForm.
  const { form, openForm, closeForm } = useSettingsScopeForm<{ hook: Hook | null }>(scope);
  const editingHook = form?.hook ?? null;
  const selectedScopeKey = scope.selectedScopeKey;
  const setSelectedScopeKey = scope.setSelectedScopeKey;
  // ZP-20261110-06: The Hook statement of the worktree task comes from the session cwd. Settings was only found by the project directory.
  // After "going to review", what I see is the statement of the source warehouse (trusted), and the one to be reviewed in the worktree cannot be trusted.
  // Only the cwd brought by this navigation is saved here; if the user manually switches the scope, it will be discarded and returned to the project directory for discovery.
  const [worktreeReview, setWorktreeReview] = useState(() =>
    initialScopeKey && reviewWorkspacePath
      ? { scopeKey: initialScopeKey, workspacePath: reviewWorkspacePath }
      : null,
  );
  const handleScopeKeyChange = useCallback(
    (scopeKey: string) => {
      setWorktreeReview(null);
      setSelectedScopeKey(scopeKey);
    },
    [setSelectedScopeKey],
  );
  const workspaceTabs = scope.deviceTargets;
  // Audit automatic switching can point to online projects on any device (the project key is the same on the page as on the device).
  const allWorkspaceTargets = useMemo(
    () =>
      scope.groups.flatMap((group) =>
        group.options.flatMap((option) => (option.target ? [option.target] : [])),
      ),
    [scope.groups],
  );
  const deferredQuery = useDeferredValue(query);
  const selectedWorkspace =
    scope.resolution.status === "ready" && scope.resolution.kind === "workspace"
      ? scope.resolution.target
      : undefined;
  const userScope = scope.user.status === "ready" ? scope.user : null;
  const scopeBlocked = resolveSettingsScopeBlock(scope, !selectedWorkspace);
  const activeScope: HookScope = selectedWorkspace ? "project" : "user";
  const { workspacePath: targetWorkspacePath, workspaceIdentity: targetWorkspaceIdentity } =
    resolveHookScopeTarget(selectedWorkspace, userScope?.target);
  const targetWorkspaceKey = targetWorkspacePath
    ? getWorkspaceKey(targetWorkspacePath, targetWorkspaceIdentity)
    : null;
  // When discovered by worktree, the identity is fixed as the project key: the admission, review request and Settings lines of Runtime
  // They all use the project key (D23), and the Trust identity is normalized from the service layer to the source warehouse through the resolver according to the discovery path.
  const worktreeDiscoveryPath =
    selectedWorkspace && targetWorkspaceKey && worktreeReview?.scopeKey === selectedScopeKey
      ? worktreeReview.workspacePath
      : undefined;
  // CR-01: The store has a shared discovery path for reading and writing. Configuration writing in audit mode will fall into the config.json of the worktree.
  // The audit mode only allows trust; to change the configuration, you must manually switch the scope and return to reading and writing according to the project directory.
  const reviewOnly = Boolean(worktreeDiscoveryPath);
  const hooksTarget = worktreeDiscoveryPath
    ? { workspacePath: worktreeDiscoveryPath, workspaceIdentity: targetWorkspaceKey ?? undefined }
    : { workspacePath: targetWorkspacePath, workspaceIdentity: targetWorkspaceIdentity };
  const cacheAuthorityKey = selectedWorkspace ? undefined : userScope?.cacheAuthorityKey;
  const resolvedTargetServices = useWorkspaceServicesResolution(
    targetWorkspacePath,
    selectedWorkspace?.remoteSessionId,
    targetWorkspaceIdentity,
    selectedWorkspace?.remoteTarget,
    {
      unscopedServices: selectedWorkspace ? undefined : userScope?.unscopedServices,
      forceUnscoped: !selectedWorkspace,
    },
  );
  // When the device is offline or the remote attachment is not ready, all RPCs are suspended (fail-closed) and the services of other hosts are not borrowed.
  const targetServiceResolution = scopeBlocked
    ? { ...resolvedTargetServices, rpcReady: false }
    : resolvedTargetServices;
  // After Scope switches to another remote workspace, the path has been switched but the hooks/plugin service still comes from
  // Currently active workspace. Here, the service host and target have the same identity, and no out-of-bounds RPC is sent while waiting for connection.
  const { hooksService: targetHooksService, pluginManagementService } =
    targetServiceResolution.services;
  const hooksService = useMemo<IHooksService>(() => {
    if (activeScope !== "user") return targetHooksService;
    // Bug reason: User scope requires a path as the RPC anchor point (local project or device home), but the path is not project.
    // Enforce user-only contracts to avoid mistaking anchors for workspaces and overwriting their .pixcode/config.json.
    return {
      loadHooks: (params) => targetHooksService.loadHooks({ ...params, scope: "user" }),
      saveHooks: (params) => targetHooksService.saveHooks({ ...params, scope: "user" }),
      ...(targetHooksService.grantWorkspaceHookTrust
        ? {
            grantWorkspaceHookTrust:
              targetHooksService.grantWorkspaceHookTrust.bind(targetHooksService),
          }
        : {}),
    };
  }, [activeScope, targetHooksService]);
  // workspace-hook-trust: The trust operation is bound to the currently selected workspace (multiple workspace scope scenarios
  // The next review binding may belong to other workspaces. In this case, switch the scope menu to the corresponding workspace).
  // hooksService must pass the target parsing result: when the scope selects the remote workspace, the context service points to
  // If the host of the tab is activated, out-of-bounds RPC will hit the wrong host.
  const { trustActionAvailable, trustingHookId, trustHook } = useWorkspaceHookInlineTrust({
    workspacePath: targetWorkspacePath,
    workspaceIdentity: targetWorkspaceIdentity,
    authorityKey: cacheAuthorityKey,
    hooksService: targetServiceResolution.rpcReady ? hooksService : undefined,
    rpcReady: targetServiceResolution.rpcReady,
    ...(worktreeDiscoveryPath
      ? {
          hooksTarget: {
            workspacePath: worktreeDiscoveryPath,
            workspaceIdentity: hooksTarget.workspaceIdentity,
          },
        }
      : {}),
  });
  const reviewBindings = useWorkspaceHookReviewStore((state) => state.bindings);

  const editableHooks = useMemo(
    () =>
      hooksState.hooks
        .filter(
          (hook) =>
            (isEditableHook(hook) || isReadOnlyPixCodeHook(hook)) &&
            (hook.location?.scope ?? "user") === activeScope,
        )
        .map((hook) => (reviewOnly ? { ...hook, editable: false } : hook)),
    [activeScope, hooksState.hooks, reviewOnly],
  );
  const compatibilityHooks = useMemo(
    () =>
      // Compatible lines do not participate in Trust audit, and their "import" is also configuration writing and is not displayed in audit mode.
      reviewOnly
        ? []
        : hooksState.hooks.filter(
            (hook) =>
              isInCompatibilitySection(hook) && (hook.location?.scope ?? "user") === activeScope,
          ),
    [activeScope, hooksState.hooks, reviewOnly],
  );
  const pluginHooks = useMemo(
    () => buildPluginHookRows(plugins, installedPlugins, marketplaceAvailabilityKnown),
    [installedPlugins, marketplaceAvailabilityKnown, plugins],
  );
  const pluginListingById = useMemo(
    () => new Map(availablePlugins.map((plugin) => [plugin.id, plugin.listing])),
    [availablePlugins],
  );
  const scopedPluginHooks = useMemo(
    () =>
      filterPluginHooksByScope(pluginHooks, activeScope).map((hook) => ({
        ...hook,
        pluginIconItem: {
          name: hook.pluginName,
          listing: pluginListingById.get(hook.pluginId),
        },
      })),
    [activeScope, pluginHooks, pluginListingById],
  );
  const normalizedQuery = deferredQuery.trim().toLowerCase();
  const filteredEditableHooks = useMemo(
    () => editableHooks.filter((hook) => hookMatchesQuery(hook, normalizedQuery)),
    [editableHooks, normalizedQuery],
  );
  const filteredCompatibilityHooks = useMemo(
    () => compatibilityHooks.filter((hook) => hookMatchesQuery(hook, normalizedQuery)),
    [compatibilityHooks, normalizedQuery],
  );
  const filteredPluginHooks = useMemo(
    () =>
      scopedPluginHooks.filter((hook) =>
        [
          hook.pluginName,
          hook.detail.event,
          hook.detail.type,
          hook.detail.matcher,
          hook.detail.command,
          hook.detail.sourcePath,
        ].some((value) => value?.toLowerCase().includes(normalizedQuery)),
      ),
    [normalizedQuery, scopedPluginHooks],
  );

  useEffect(() => {
    if (!targetServiceResolution.rpcReady) return;
    void hooksState.initialize(
      hooksTarget.workspacePath ?? undefined,
      hooksTarget.workspaceIdentity,
      hooksService,
      cacheAuthorityKey,
    );
  }, [
    hooksService,
    cacheAuthorityKey,
    hooksState.initialize,
    hooksTarget.workspaceIdentity,
    hooksTarget.workspacePath,
    targetServiceResolution.rpcReady,
  ]);

  useEffect(() => {
    if (!targetWorkspacePath || !targetServiceResolution.rpcReady) return;
    void initializePlugins({
      workspacePath: targetWorkspacePath,
      workspaceIdentity: targetWorkspaceIdentity,
      authorityKey: cacheAuthorityKey,
      pluginService: pluginManagementService,
    });
  }, [
    initializePlugins,
    cacheAuthorityKey,
    pluginManagementService,
    targetServiceResolution.rpcReady,
    targetWorkspaceIdentity,
    targetWorkspacePath,
  ]);

  const handleRefresh = useCallback(async () => {
    if (!targetServiceResolution.rpcReady) return;
    await Promise.all([
      hooksState.initialize(
        hooksTarget.workspacePath ?? undefined,
        hooksTarget.workspaceIdentity,
        hooksService,
        cacheAuthorityKey,
      ),
      targetWorkspacePath
        ? initializePlugins({
            workspacePath: targetWorkspacePath,
            workspaceIdentity: targetWorkspaceIdentity,
            authorityKey: cacheAuthorityKey,
            pluginService: pluginManagementService,
          })
        : Promise.resolve(),
    ]);
  }, [
    hooksService,
    cacheAuthorityKey,
    hooksState.initialize,
    hooksTarget.workspaceIdentity,
    hooksTarget.workspacePath,
    initializePlugins,
    pluginManagementService,
    targetServiceResolution.rpcReady,
    targetWorkspaceIdentity,
    targetWorkspacePath,
  ]);

  // workspace-hook-trust (fix): When the session area initiates an audit of workspace B, the scope menu
  // Automatically cut to B once. Two hard constraints:
  // 1. Only switch when "new interaction appears" - the user manually switches when B's review is still pending
  //    A/User is an active selection and cannot be continuously retrieved (otherwise the setting page will be locked at B during the pending period).
  // 2. The target workspace must still exist in workspaceTabs - the binding points to the closed/disconnected
  //    When switching to the workspace, it will only stop at Connecting, and it will also interact with the "invalid scope reset user" above.
  //    The effect forms a ping-pong loop.
  const latestReviewScopeTarget = useMemo(
    () => resolveLatestReviewScopeTarget(reviewBindings, allWorkspaceTargets),
    [reviewBindings, allWorkspaceTargets],
  );
  const handledReviewInteractionRef = useRef<string | null>(null);
  useEffect(() => {
    // CR-02: After the settings page is remounted according to the navigation, the ref is reset to zero, and the old bindings of other projects will be regarded as new audits and take away the scope.
    // The cwd audited by worktree becomes invalid. Explicit worktree is not automatically switched during auditing.
    // The interaction must also be registered when skipping: manual switching will clear the worktreeReview and rerun the effect.
    // Unregistered audits will be treated as new audits, and the range just selected by the user will be pulled back (CR second round).
    if (!latestReviewScopeTarget) return;
    if (handledReviewInteractionRef.current === latestReviewScopeTarget.interactionId) return;
    handledReviewInteractionRef.current = latestReviewScopeTarget.interactionId;
    if (worktreeReview) return;
    if (latestReviewScopeTarget.scopeKey !== selectedScopeKey) {
      setSelectedScopeKey(latestReviewScopeTarget.scopeKey);
    }
  }, [latestReviewScopeTarget, selectedScopeKey, worktreeReview]);

  const invalidateDraft = useCallback(
    async (reason: string) => {
      await invalidateDeferredDraftSessionForRuntimeChange({
        logScope: "hooks",
        reason,
        workspaceIdentity: targetWorkspaceIdentity,
        workspacePath: targetWorkspacePath,
      });
    },
    [targetWorkspaceIdentity, targetWorkspacePath],
  );

  const handleSaveHook = useCallback(
    async (config: HookConfig) => {
      try {
        if (editingHook) {
          await hooksState.updateHook(editingHook.id, config, hooksService);
          await invalidateDraft("hook-updated");
        } else {
          await hooksState.addHook(config, hooksService);
          await invalidateDraft("hook-added");
        }
        closeForm();
      } catch (error) {
        toast(error instanceof Error ? error.message : String(error));
      }
    },
    [
      closeForm,
      editingHook,
      hooksService,
      hooksState.addHook,
      hooksState.updateHook,
      invalidateDraft,
    ],
  );
  const handleCreateHook = useCallback(() => {
    openForm({ hook: null });
  }, [openForm]);

  const handleDelete = useCallback(
    async (hook: Hook) => {
      const confirmed = await confirmDialog({
        confirmVariant: "destructive",
        title: intl.formatMessage({ id: "settings.hooks.delete" }),
        description: intl.formatMessage(
          { id: "settings.hooks.deleteDescription" },
          { event: hook.event },
        ),
        confirmLabel: intl.formatMessage({ id: "common.delete" }),
      });
      if (!confirmed) return;
      try {
        await hooksState.deleteHook(hook.id, hooksService);
        await invalidateDraft("hook-deleted");
        closeForm();
      } catch (error) {
        toast(error instanceof Error ? error.message : String(error));
      }
    },
    [closeForm, confirmDialog, hooksService, hooksState.deleteHook, intl, invalidateDraft],
  );

  const handleToggle = useCallback(
    async (hook: Hook, enabled: boolean) => {
      try {
        await hooksState.toggleHook(hook.id, enabled, hooksService);
        await invalidateDraft(enabled ? "hook-enabled" : "hook-disabled");
      } catch (error) {
        toast(error instanceof Error ? error.message : String(error));
      }
    },
    [hooksService, hooksState.toggleHook, invalidateDraft],
  );

  const handleImport = useCallback(
    async (hook: Hook) => {
      try {
        await hooksState.importHook(hook.id, hooksService);
        await invalidateDraft("hook-imported");
        toast(intl.formatMessage({ id: "settings.hooks.imported" }));
      } catch (error) {
        toast(error instanceof Error ? error.message : String(error));
      }
    },
    [hooksService, hooksState.importHook, intl, invalidateDraft],
  );

  if (form && targetServiceResolution.rpcReady) {
    return (
      <>
        <SettingsBreadcrumbReporter
          items={[
            {
              label: editingHook?.event ?? intl.formatMessage({ id: "settings.hooks.add" }),
            },
          ]}
          onSectionSelect={closeForm}
        />
        <SettingsScopeDeviceProvider
          device={scope.device}
          userAvailable={scope.user.status !== "unavailable"}
        >
          <HookForm
            hook={editingHook ?? undefined}
            workspaceAvailable={Boolean(targetWorkspacePath)}
            defaultStorageLevel={activeScope}
            selectedScopeKey={scope.toLocalScopeKey(selectedScopeKey)}
            workspaceTabs={workspaceTabs}
            onScopeKeyChange={(localKey) => handleScopeKeyChange(scope.toPageScopeKey(localKey))}
            onSave={handleSaveHook}
            onDelete={editingHook ? handleDelete : undefined}
            onCancel={closeForm}
            isEditing={Boolean(editingHook)}
          />
        </SettingsScopeDeviceProvider>
      </>
    );
  }

  const loading = hooksState.loading || pluginsLoading;
  const error = hooksState.error || pluginsError;
  const visibleCount =
    filteredEditableHooks.length + filteredCompatibilityHooks.length + filteredPluginHooks.length;
  const totalCount = editableHooks.length + compatibilityHooks.length + scopedPluginHooks.length;
  const hasSearchResultEmpty = Boolean(normalizedQuery) && visibleCount === 0;
  const showWorkspaceHookTrustNotice = shouldShowWorkspaceHookTrustNotice({
    hooks: editableHooks,
    loadedWorkspaceKey: hooksState.loadedWorkspaceKey,
    rpcReady: targetServiceResolution.rpcReady,
    // The same key rule as hooksStore: when discovered by worktree, the key contains the discovery path.
    targetWorkspaceKey: hooksTarget.workspacePath
      ? getHooksCacheKey(
          hooksTarget.workspacePath,
          hooksTarget.workspaceIdentity,
          cacheAuthorityKey,
        )
      : null,
  });
  return (
    <div className="space-y-6" data-testid="hooks-settings-section">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <PluginScopeMenu
            align="start"
            groups={scope.groups}
            selectedScopeKey={selectedScopeKey}
            selectedDevice={scope.device}
            onScopeKeyChange={handleScopeKeyChange}
          />
          <div className="hidden h-4 w-px bg-border sm:block" aria-hidden="true" />
          <div
            data-independent-capability-count="true"
            className="flex h-7 items-center gap-1 px-3 text-ui-base font-medium text-foreground"
          >
            <span>{intl.formatMessage({ id: "settings.hooks.title" })}</span>
            <span className="text-ui-sm text-foreground-subtle">{visibleCount}</span>
          </div>
        </div>
        <SettingsSearchInput
          containerClassName="w-full sm:ml-auto sm:w-64"
          clearLabel={intl.formatMessage({ id: "settings.search.clear" })}
          value={query}
          onClear={() => setQuery("")}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={intl.formatMessage({
            id: "settings.hooks.searchPlaceholder",
          })}
        />
      </div>

      {showWorkspaceHookTrustNotice ? (
        <WorkspaceHookTrustNotice
          hooks={editableHooks}
          worktreeSourcePath={
            worktreeDiscoveryPath ? (targetWorkspacePath ?? undefined) : undefined
          }
        />
      ) : null}

      {targetServiceResolution.rpcReady && error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-ui-base text-destructive">
          {error}
        </div>
      ) : null}

      {scopeBlocked ? (
        <SettingsScopeBlockedNotice state={scopeBlocked} device={scope.device} />
      ) : !targetServiceResolution.rpcReady ? (
        <PluginLoadingState label={intl.formatMessage({ id: "common.connecting" })} />
      ) : loading && totalCount === 0 ? (
        <PluginLoadingState label={intl.formatMessage({ id: "common.loading" })} />
      ) : hasSearchResultEmpty ? (
        <PluginSearchEmptyState label={intl.formatMessage({ id: "settings.hooks.searchEmpty" })} />
      ) : (
        <HooksList
          compatibilityHooks={filteredCompatibilityHooks}
          editableHooks={filteredEditableHooks}
          operatingHookId={hooksState.operatingHookId}
          pluginHooks={filteredPluginHooks}
          showInstalledSection={!normalizedQuery}
          installedEmptyTitle={intl.formatMessage({
            id: "settings.plugin.hooks.emptyInstalledTitle",
          })}
          installedEmptyDescription={intl.formatMessage({
            id: "settings.plugin.hooks.emptyInstalledDescription",
          })}
          installedEmptyActions={
            reviewOnly ? null : (
              <Button type="button" variant="default" size="lg" onClick={handleCreateHook}>
                <Plus data-icon="inline-start" aria-hidden="true" />
                {intl.formatMessage({ id: "settings.hooks.add" })}
              </Button>
            )
          }
          installedAction={
            <SettingsResourceHeaderActions
              onRefresh={() => void handleRefresh()}
              onNew={reviewOnly ? undefined : handleCreateHook}
              newActionId="settings.hooks.add"
            />
          }
          formatPluginName={(name, pluginId) =>
            resolvePluginDisplayName(
              {
                name,
                listing:
                  (pluginId ? pluginListingById.get(pluginId) : undefined) ??
                  resolveUniquePluginListingByName(availablePlugins, name),
              },
              locale,
            )
          }
          onEdit={(target) => openForm({ hook: target })}
          onImport={handleImport}
          onTrust={trustHook}
          trustActionAvailable={trustActionAvailable}
          trustingHookId={trustingHookId}
          onToggle={handleToggle}
        />
      )}
    </div>
  );
}

function hookMatchesQuery(hook: Hook, normalizedQuery: string): boolean {
  if (!normalizedQuery) {
    return true;
  }
  return [
    hook.event,
    hook.type,
    hook.matcher,
    hook.command,
    ...(hook.args ?? []),
    hook.location?.directoryPath,
  ].some((value) => value?.toLowerCase().includes(normalizedQuery));
}
