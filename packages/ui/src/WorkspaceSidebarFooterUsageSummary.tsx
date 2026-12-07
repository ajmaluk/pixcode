import { SidebarNativeTooltip } from "@/ControlHintTooltip.js";
import { useCodingPlanEntryGate } from "@/settings/CodingPlanEntryButton.js";
/* eslint-disable max-lines -- the footer package logo, upgrade entry and entitlement detection share the same file
   provider selection and family filter context. */
import { useEffect, useMemo } from "react";
import {
  isCodingPlanModelProviderId,
  isStartPlanModelProviderId,
  normalizeProviderFamilyDomain,
  resolveModelProviderFamilyIdByProviderId,
  type ProviderFamilyDomain,
} from "@pixcode/shared";
import { TID_SIDEBAR_CODING_PLAN_USAGE_BUTTON } from "@pixcode/shared/test-ids";
import { BarChart3Icon, RocketIcon } from "lucide-react";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu.js";
import {
  resolveCodingPlanUsageRemainingState,
  type CodingPlanUsageAvailableProvider,
} from "@/CodingPlanUsageRemainingPanel.js";
import { useProviderSettingsView } from "@/hooks/useProviderSettingsView.js";
import { useUsageEntitlement } from "@/hooks/useUsageEntitlement.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { useSettings } from "@/hooks/useSettingService.js";
import {
  resolveEntitledAccountProviderAccess,
  resolveEntitledAccountProviderAccessFingerprint,
} from "@/lib/accountProviderAccess.js";
import { buildUsageEntitlementCacheKey } from "@/lib/usageEntitlementCache.js";
import { isMaxCodingPlanSnapshot } from "@/lib/sidebarCodingPlanUpgrade.js";
import {
  createCodingPlanFunnelContext,
  resolveCodingPlanEntryPlanState,
  type CodingPlanFunnelContext,
} from "@/lib/codingPlanFunnelTelemetry.js";
import { type SidebarUsageCodingPlanProviderId } from "@/lib/sidebarUsageCodingPlanProviderPreference.js";
import { useEnterpriseCodingPlanProducts } from "@/settings/model-provider-section/useEnterpriseCodingPlanProducts.js";
import {
  buildCodingPlanUsageSources,
  resolveSidebarCurrentCodingPlanUsageSource,
} from "@/lib/codingPlanUsageSources.js";
import {
  selectWorkspacePixCodeState,
  usePixCodeSessionStore,
} from "@/store/pixcodeSessionStore.js";
import { parseCustomProviderIdFromSupplierKey } from "@/lib/modelConfigSync.js";
import { setPendingSettingsUsageIntent } from "@/lib/settingsNavigation.js";
import {
  resolveSidebarFooterPlanBadgeLabel,
  resolveSidebarFooterProfilePlanBadge,
} from "@/WorkspaceSidebarFooterPlanBadgeHelpers.js";

export {
  resolveSidebarFooterPlanBadgeLabel,
  resolveSidebarFooterProfilePlanBadge,
} from "@/WorkspaceSidebarFooterPlanBadgeHelpers.js";

const TID_SIDEBAR_CODING_PLAN_UPGRADE_BUTTON = "sidebar-coding-plan-upgrade-button";

export function WorkspaceSidebarFooterUsageSummary({
  enabled,
  onUsageClick,
  onUpgradeClick,
  workspaceIdentity,
  workspacePath,
}: {
  enabled: boolean;
  onUsageClick?: () => void;
  onUpgradeClick?: (
    providerId: SidebarUsageCodingPlanProviderId,
    funnelContext: CodingPlanFunnelContext,
  ) => void;
  workspaceIdentity?: string;
  workspacePath?: string;
}) {
  const state = useWorkspaceSidebarFooterUsageSummaryState({
    enabled,
    workspaceIdentity,
    workspacePath,
  });
  return (
    <WorkspaceSidebarFooterUsageSummaryContent
      state={state}
      onUsageClick={onUsageClick}
      onUpgradeClick={onUpgradeClick}
    />
  );
}

export function useWorkspaceSidebarFooterUsageSummaryState({
  enabled,
  workspaceIdentity,
  workspacePath,
}: {
  enabled: boolean;
  workspaceIdentity?: string;
  workspacePath?: string;
}) {
  const { settings: sharedSettings } = useSettings();
  const providerFamilyDomain = normalizeProviderFamilyDomain(sharedSettings?.providerFamilyDomain);
  const providerSettingsRead = useProviderSettingsView();
  const providerSettingsView =
    providerSettingsRead.state.status === "ready" ? providerSettingsRead.state.view : null;
  // A first-time read failure cannot be interpreted as "already loaded and has no package"; only Ready can consume Provider facts.
  const providerSourcesLoading = providerSettingsRead.state.status !== "ready";
  const selectedSupplierKey = usePixCodeSessionStore((state) =>
    workspacePath
      ? selectWorkspacePixCodeState(state, workspacePath, workspaceIdentity).selectedSupplierKey
      : "",
  );
  const entitledCodingPlanProviders = useMemo(
    () =>
      (providerSettingsView?.providers ?? []).flatMap((provider) => {
        if (
          !isCodingPlanModelProviderId(provider.providerId) ||
          isStartPlanModelProviderId(provider.providerId)
        ) {
          return [];
        }
        const access = resolveEntitledAccountProviderAccess(
          providerSettingsView,
          provider.providerId,
        );
        return access ? [access] : [];
      }),
    [providerSettingsView],
  );
  const availableCodingPlanProviders = useMemo(
    () =>
      entitledCodingPlanProviders
        .filter((access) => access.access.mode === "individual-coding-plan")
        .map(
          (access): CodingPlanUsageAvailableProvider => ({
            providerId: access.providerId,
            accountAccess: access.access,
            label: access.label || "Coding Plan",
          }),
        ),
    [entitledCodingPlanProviders],
  );
  const individualProvider = availableCodingPlanProviders[0];
  const individualProviderFingerprint = individualProvider
    ? resolveEntitledAccountProviderAccessFingerprint(
        providerSettingsView,
        individualProvider.providerId,
      )
    : "";
  const teamProviders = entitledCodingPlanProviders.filter(
    (access) => access.access.mode === "team-coding-plan",
  );
  const selectedProviderIdFromSupplierKey =
    parseCustomProviderIdFromSupplierKey(selectedSupplierKey);
  const selectedProviderFamilyId = selectedProviderIdFromSupplierKey
    ? resolveModelProviderFamilyIdByProviderId(selectedProviderIdFromSupplierKey)
    : null;
  const scopedSelectedProviderId =
    selectedProviderFamilyId &&
    providerFamilyDomain &&
    selectedProviderFamilyId !== providerFamilyDomain
      ? null
      : selectedProviderIdFromSupplierKey;
  const enterpriseProducts = useEnterpriseCodingPlanProducts({
    enabled: enabled && !providerSourcesLoading && teamProviders.length > 0,
    authenticated: true,
    family: providerFamilyDomain ?? undefined,
  });
  const subscribedTeamProducts = useMemo(
    () =>
      enterpriseProducts.snapshot?.productList.filter((product) => product.subscribed === true) ??
      [],
    [enterpriseProducts.snapshot?.productList],
  );
  const teamSources = useMemo(
    () =>
      buildCodingPlanUsageSources({
        accountAccesses: Object.fromEntries(
          teamProviders.map((access) => [access.access.accountType, access.access]),
        ) as Partial<Record<ProviderFamilyDomain, (typeof teamProviders)[number]["access"]>>,
        subscribedTeamProducts,
      }),
    [subscribedTeamProducts, teamProviders],
  );
  const currentUsageSource = useMemo(
    () =>
      resolveSidebarCurrentCodingPlanUsageSource({
        selections: sharedSettings?.providerFamilyConnectionSelections,
        selectedProviderId: scopedSelectedProviderId,
        accountAccesses: Object.fromEntries(
          entitledCodingPlanProviders
            .filter((access) => access.access.mode === "individual-coding-plan")
            .map((access) => [access.access.accountType, access.access]),
        ) as Partial<
          Record<ProviderFamilyDomain, (typeof entitledCodingPlanProviders)[number]["access"]>
        >,
        teamSources,
      }),
    [
      scopedSelectedProviderId,
      entitledCodingPlanProviders,
      sharedSettings?.providerFamilyConnectionSelections,
      teamSources,
    ],
  );
  const selectedProviderId = currentUsageSource?.sourceId;

  const individualEntitlement = useUsageEntitlement({
    enabled: enabled && !providerSourcesLoading && Boolean(individualProvider),
    includeSubscription: true,
    preferredProviderId: individualProvider?.providerId,
    accountAccess: individualProvider?.accountAccess,
    allowDisabledPreferredProvider: true,
    requirePreferredProvider: true,
    allowEnvApiKey: false,
    cacheKey: buildUsageEntitlementCacheKey({
      providerId: individualProvider?.providerId ?? "",
      providerFingerprint: individualProviderFingerprint,
    }),
    refreshOnMount: false,
  });
  const teamEntitlement = useUsageEntitlement({
    enabled: enabled && !providerSourcesLoading && currentUsageSource?.audience === "team",
    includeSubscription: true,
    preferredProviderId: currentUsageSource?.providerId ?? individualProvider?.providerId ?? "",
    accountAccess: currentUsageSource?.teamSource?.accountAccess,
    allowDisabledPreferredProvider: true,
    requirePreferredProvider: true,
    allowEnvApiKey: false,
    cacheKey: currentUsageSource?.teamSource?.id,
    refreshOnMount: false,
  });
  useEffect(() => {
    for (const refresh of [individualEntitlement.refresh, teamEntitlement.refresh]) {
      void refresh({ silent: true, reason: "access" });
    }
  }, [individualEntitlement.refresh, teamEntitlement.refresh]);
  const profilePlanBadge = resolveSidebarFooterProfilePlanBadge({
    individualEntitlements: individualProvider
      ? [
          {
            providerId: individualProvider.providerId,
            snapshot: individualEntitlement.snapshot,
            loading: individualEntitlement.loading,
          },
        ]
      : [],
    hasTeamPlanEntitlement: teamProviders.length > 0,
  });
  const providerEntitlements = [
    ...(currentUsageSource?.audience === "individual"
      ? [
          {
            sourceId: currentUsageSource.providerId,
            providerId: currentUsageSource.providerId,
            accountAccess: currentUsageSource.accountAccess,
            ...individualEntitlement,
          },
        ]
      : []),
    ...(currentUsageSource?.audience === "team" && currentUsageSource.teamSource
      ? [
          {
            sourceId: currentUsageSource.teamSource.id,
            providerId: currentUsageSource.teamSource.providerId,
            accountAccess: currentUsageSource.teamSource.accountAccess,
            label: currentUsageSource.teamSource.label,
            ...teamEntitlement,
          },
        ]
      : []),
  ];
  const usageState = resolveCodingPlanUsageRemainingState({
    availableProviders: availableCodingPlanProviders,
    entitlements: providerEntitlements,
    modelProvidersLoading: providerSourcesLoading,
    selectedProviderId,
  });
  const visibleUsageState = usageState?.hasAnyActiveCodingPlan ? usageState : null;
  const selectedUpgradeProviderId: SidebarUsageCodingPlanProviderId | undefined =
    selectedProviderId && isCodingPlanModelProviderId(selectedProviderId)
      ? selectedProviderId
      : undefined;
  // Do not fall back to a provider-family id: that id is not a coding-plan provider and the
  // upgrade dialog would render nothing. The entry stays hidden until a real provider exists.
  const upgradeTargetProviderId: SidebarUsageCodingPlanProviderId | undefined =
    selectedUpgradeProviderId ??
    currentUsageSource?.providerId ??
    availableCodingPlanProviders[0]?.providerId;
  return {
    audience: currentUsageSource?.audience,
    availableCodingPlanProviders,
    providerSourcesLoading,
    providerEntitlements,
    profilePlanBadge,
    selectedProviderId,
    upgradeTargetProviderId,
    usageState: visibleUsageState,
  };
}

export type WorkspaceSidebarFooterUsageSummaryState = ReturnType<
  typeof useWorkspaceSidebarFooterUsageSummaryState
>;

export function WorkspaceSidebarFooterUsageSummaryContent({
  state,
  onUsageClick,
  onUpgradeClick,
}: {
  state: WorkspaceSidebarFooterUsageSummaryState;
  onUsageClick?: () => void;
  onUpgradeClick?: (
    providerId: SidebarUsageCodingPlanProviderId,
    funnelContext: CodingPlanFunnelContext,
  ) => void;
}) {
  const { intl } = usePixCodeIntl();
  const entryGate = useCodingPlanEntryGate();
  const { providerEntitlements, upgradeTargetProviderId } = state;
  // Only a real account coding-plan provider can open the purchase dialog. The PixCode provider
  // does not exist yet, so this is undefined today and the entry is not rendered.
  const upgradeProviderId =
    upgradeTargetProviderId && isCodingPlanModelProviderId(upgradeTargetProviderId)
      ? upgradeTargetProviderId
      : undefined;
  const upgradeProviderSnapshot =
    providerEntitlements.find((item) => item.providerId === upgradeProviderId)?.snapshot ?? null;
  const upgradeActionLabelId = isMaxCodingPlanSnapshot(upgradeProviderSnapshot)
    ? "sidebar.usage.plan.renew"
    : "sidebar.usage.plan.upgrade";

  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        data-testid={TID_SIDEBAR_CODING_PLAN_USAGE_BUTTON}
        onSelect={() => {
          setPendingSettingsUsageIntent();
          onUsageClick?.();
        }}
      >
        <BarChart3Icon className="size-4" />
        {intl.formatMessage({ id: "sidebar.usage.plan.openStats" })}
      </DropdownMenuItem>
      {/* The upgrade entry requires a real coding-plan provider. PixCode does not ship one yet,
          so it stays hidden instead of offering a menu item that cannot open a dialog. */}
      {upgradeProviderId ? (
        <DropdownMenuItem
          data-testid={TID_SIDEBAR_CODING_PLAN_UPGRADE_BUTTON}
          disabled={entryGate.status === "loading"}
          aria-busy={entryGate.status === "loading"}
          onSelect={() => {
            if (entryGate.status !== "ready") {
              entryGate.retry?.();
              return;
            }
            onUpgradeClick?.(
              upgradeProviderId,
              createCodingPlanFunnelContext({
                providerId: upgradeProviderId,
                upgradeSource: "profile_menu",
                eventRegion: "app.profile",
                eventText: intl.formatMessage({ id: upgradeActionLabelId }),
                entryPlanState: resolveCodingPlanEntryPlanState({
                  snapshot: upgradeProviderSnapshot,
                }),
              }),
            );
          }}
        >
          <RocketIcon className="size-4" />
          {entryGate.label ?? intl.formatMessage({ id: upgradeActionLabelId })}
        </DropdownMenuItem>
      ) : null}
    </>
  );
}

export function WorkspaceSidebarFooterPlanBadge({
  state,
}: {
  state: WorkspaceSidebarFooterUsageSummaryState;
}) {
  const { intl } = usePixCodeIntl();
  const label =
    state.profilePlanBadge?.audience === "team"
      ? intl.formatMessage({ id: "sidebar.usage.plan.audienceTeam" })
      : resolveSidebarFooterPlanBadgeLabel(state.profilePlanBadge?.snapshot ?? null);
  if (!label) {
    return null;
  }

  return (
    <SidebarNativeTooltip>
      <span
        className="min-w-0 max-w-20 shrink truncate rounded-full border border-border bg-surface px-1 py-px text-ui-xs font-medium leading-normal text-foreground-subtle"
        title={label}
      >
        {label}
      </span>
    </SidebarNativeTooltip>
  );
}
