import { completeNewModelSelection } from "@pixcode/provider";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  useBaseWorkspaceServices,
  useWorkspaceServicesResolution,
} from "@/hooks/useWorkspaceServices.js";
import { useSettings } from "@/hooks/useSettingService.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { persistProviderFamilyConnection } from "@/lib/providerFamilyConnectionTransition.js";
import {
  chooseConnectionModel,
  composerConnectionKey,
  type ComposerConnection,
} from "@/lib/composerPlanGroups.js";
import { buildRegistryModelSelectGroups } from "@/lib/modelSelectionGroups.js";
import { decodeCustomModelValue } from "@/lib/pixcodeCustomModelValue.js";
import { logger } from "@/logger.js";
import type { ModelSelectionView, ProviderSettingsView } from "@pixcode/services";
import {
  parseRemoteWorkspaceIdentity,
  resolveModelProviderFamilySpecByProviderId,
  type ProviderFamilyConnectionSelection,
  type PixCodeProvider,
} from "@pixcode/shared";

export function useComposerConnectionSwitch({
  workspacePath,
  workspaceIdentity,
  agentProvider,
  normalizedValue,
  currentReasoningLevel,
  onSelectModel,
  onPendingChange,
  scopeId,
  waitForPresentation = false,
  presentationStatus = "ready",
  presentationRevision,
  presentationErrorRevision,
  refreshPresentation,
}: {
  workspacePath: string;
  workspaceIdentity?: string;
  agentProvider: PixCodeProvider;
  normalizedValue: string;
  currentReasoningLevel?: string;
  onSelectModel: (value: string, reasoningLevel?: string) => void | Promise<void>;
  onPendingChange?: (pending: boolean) => void;
  scopeId?: string;
  waitForPresentation?: boolean;
  presentationStatus?: "ready" | "loading" | "error" | "unavailable";
  presentationRevision?: number;
  presentationErrorRevision?: number;
  refreshPresentation?: () => Promise<unknown>;
}) {
  const base = useBaseWorkspaceServices();
  const { services: target, rpcReady } = useWorkspaceServicesResolution(
    workspacePath,
    undefined,
    workspaceIdentity,
  );
  const { update, refresh: refreshSettings } = useSettings({ services: base });
  const { intl } = usePixCodeIntl();
  const workspaceKey = workspaceIdentity?.trim() || workspacePath;
  const token = useMemo(() => ({}), [target, base, workspaceKey, scopeId]);
  const owner = useRef({ token, mounted: true });
  owner.current = { token, mounted: true };
  const inFlight = useRef(false);
  const [state, setState] = useState<{
    pending: boolean;
    error: string | null;
    previousKey?: string;
    expectedValue?: string;
    expectedRevision?: number;
  }>({
    pending: false,
    error: null,
  });
  // Root cause: The connection refresh is completed before the mode selection. The old implementation only locks the menu, and the old provider can still be frozen when sending.
  // Synchronize the notification to submit the access control; the completion is still based on the owner's display receipt, and no additional timer is set.
  useLayoutEffect(() => {
    onPendingChange?.(state.pending);
  }, [state.pending, onPendingChange]);
  useLayoutEffect(() => () => onPendingChange?.(false), [onPendingChange]);
  useEffect(() => {
    setState({ pending: false, error: null });
    inFlight.current = false;
    return () => {
      owner.current.mounted = false;
    };
  }, [target, base, workspaceKey, scopeId]);
  useEffect(() => {
    if (!state.expectedValue) return;
    if (
      presentationStatus === "error" ||
      presentationStatus === "unavailable" ||
      // Reason: The old ready can retain the directory, but the target refresh failure must be the final state of this switch.
      (presentationErrorRevision !== undefined &&
        state.expectedRevision !== undefined &&
        presentationErrorRevision >= state.expectedRevision)
    ) {
      inFlight.current = false;
      setState({
        pending: false,
        error: intl.formatMessage({ id: "chat.toolbar.connection.switchFailed" }),
      });
    } else if (presentationStatus === "ready") {
      // Reason: Select owner to keep the old ready when rereading; only when the target directory version arrives is the receipt for this display.
      if (
        presentationRevision !== undefined &&
        state.expectedRevision !== undefined &&
        presentationRevision < state.expectedRevision
      )
        return;
      // Reason: RPC completes selection reparsing earlier than Renderer; ending loading early exposes mixed old and new directory frames.
      inFlight.current = false;
      // Reason: Valid selections may be filtered or overwritten by another draft; if ready does not match, the wait must be terminated, and the toolbar cannot be permanently locked.
      const matched = normalizedValue === state.expectedValue;
      if (!matched)
        logger.lifecycle.warn("[composer-connection] Impression selection does not match target", {
          expectedValue: state.expectedValue,
          normalizedValue,
        });
      setState({
        pending: false,
        error: matched ? null : intl.formatMessage({ id: "chat.toolbar.connection.switchFailed" }),
      });
    }
  }, [
    state.expectedValue,
    state.expectedRevision,
    presentationStatus,
    presentationRevision,
    presentationErrorRevision,
    normalizedValue,
    intl,
  ]);
  const select = useCallback(
    async (connection: ComposerConnection, previousKey?: string) => {
      if (inFlight.current || !rpcReady || connection.disabled) return;
      const currentOwner = owner.current;
      const stillCurrent = () =>
        owner.current.mounted && owner.current.token === currentOwner.token;
      inFlight.current = true;
      onPendingChange?.(true);
      setState({ pending: true, error: null, previousKey });
      let awaitingPresentation = false;
      try {
        const connectionKeyOf = (view: ProviderSettingsView) =>
          view.providers.find((p) => p.providerId === connection.providerId)?.accountState
            ?.connectionKey;
        const hasModels = (view: ModelSelectionView) =>
          Boolean(
            buildRegistryModelSelectGroups(agentProvider, view).find(
              (g) => g.key === `registry-provider:${connection.providerId}`,
            )?.items.length,
          );
        const readModels = async (restoring = false) => {
          if (!restoring && !stillCurrent()) throw new Error("Composer connection owner changed");
          // Configuration writing is managed by the root host; execution candidates always read from the target host and do not fake local directories to the remote end.
          const baseView = await base.providerSettingsService.refresh("composer-connection");
          if (target !== base && stillCurrent()) {
            // Root cause (ZCT-2121942668678008832): Save the settings and only let the root Host asynchronously notify Main to deliver; target refresh
            // Only the current file at the remote end is read, and it will not wait for delivery that is still on the way (it is still queued in the trailing wheel when the lane is busy). If the remote end is read first, it will be misjudged.
            // "Not synchronized" and rolled back, the user keeps losing even if he tries again. Instead, wait for the actual execution result of lane first: the trigger is earlier than the request passed by the same
            // When the Host→Main channel arrives, waitForIdle will wait until the trailing round including this one ends. Keep the original behavior when there is no lane service/device.
            const sourceServerId = parseRemoteWorkspaceIdentity(
              workspaceIdentity ?? "",
            )?.sourceServerId;
            const provisioning = base.providerProvisioningStatusService;
            if (!restoring && sourceServerId && provisioning) {
              const lane = await provisioning.getStatus({ sourceServerId, waitForIdle: true });
              if (lane.lane === "present" && lane.lastResult?.outcome === "failed")
                throw new Error(`Provider provisioning failed: ${lane.lastResult.errorCode}`);
            }
            const targetView = await target.providerSettingsService.refresh("composer-connection");
            // Remote configuration delivery is managed by the existing provisioning owner; the old team may also have a model with the same name,
            // The account connection identity must be checked, and a non-empty directory cannot be misjudged to mean that the new team has been synchronized.
            const expected = connectionKeyOf(baseView);
            if (!restoring && (!expected || connectionKeyOf(targetView) !== expected))
              throw new Error("Target connection has not synchronized");
          }
          const view = await (stillCurrent() ? target : base).modelSelectionService.getView();
          if (!restoring && !hasModels(view))
            throw new Error("Selected connection has no available models");
          return view;
        };
        // Root cause (ZCT-2118278184274395136): Ordinary API does not write package settings, and the connection is still valid when switching back to the original package;
        // The old implementation is still unconditionally saved (the same value is also incremented), so the remote workspace pushes another round of Provisioning.
        // The target refresh still has to wait for it to be written, and each time it switches back to 1.5 to 8 seconds. When the setup identity, target identity, and available models are all in place
        // Do not save and wait for remote synchronization; if any item is not satisfied, go to the bottom to save → synchronize → check. If the remote end is not synchronized, it will be pushed again from this save.
        const readEffectiveModels = async (selection: ProviderFamilyConnectionSelection) => {
          const family = connection.family;
          if (!family) return undefined;
          const settings = await base.settingService.get();
          const saved = settings.providerFamilyConnectionSelections?.[family];
          if (
            settings.providerFamilyDomain !== family ||
            !saved ||
            composerConnectionKey(family, saved) !== composerConnectionKey(family, selection)
          )
            return undefined;
          // Root cause (CR-01): The root Host account snapshot is not necessarily parsed according to the current settings - it is refreshed asynchronously after being written in the same window.
          // When another window writes, the host of this window will not receive notification and will not be refreshed. There are only two caches compared to the root/target, and both are parked at the same location.
          // The old team will also be deemed to have taken effect, and the old team directory will be used to select models without reporting an error. The root Host refreshes first to get the current identity;
          // The target host is still cached read-only, not waiting for remote provisioning (that's the slow part).
          const baseView = await base.providerSettingsService.refresh("composer-connection");
          if (target !== base) {
            const expected = connectionKeyOf(baseView);
            const targetView = await target.providerSettingsService.getView();
            if (!expected || connectionKeyOf(targetView) !== expected) return undefined;
          }
          const view = await target.modelSelectionService.getView();
          if (!hasModels(view)) return undefined;
          // The original process relies on updating the Renderer shared settings snapshot when saving; the fast path is not saved, and another window writes
          // It's still the old team, and the Composer checkbox and connect tab will stop at the old team.
          await refreshSettings();
          return view;
        };
        const effectiveView = connection.selection
          ? await readEffectiveModels(connection.selection)
          : undefined;
        if (!stillCurrent()) return;
        const view =
          effectiveView ??
          (connection.selection && connection.family
            ? await persistProviderFamilyConnection({
                family: connection.family,
                selection: connection.selection,
                read: () => base.settingService.get(),
                update,
                synchronize: readModels,
              })
            : await target.modelSelectionService.getView());
        if (!stillCurrent()) return;
        const group = buildRegistryModelSelectGroups(agentProvider, view).find(
          (g) => g.key === `registry-provider:${connection.providerId}`,
        );
        const model = chooseConnectionModel(
          group?.items ?? [],
          decodeCustomModelValue(normalizedValue)?.modelName,
        );
        if (!model) throw new Error("Selected connection has no available models");
        logger.debug("[composer-connection] Connection synchronization completed", {
          providerId: connection.providerId,
          connectionKey: connection.key,
          workspaceKey,
        });
        const source = decodeCustomModelValue(normalizedValue);
        const family = resolveModelProviderFamilySpecByProviderId(source?.providerId ?? "");
        const sameAccountModel =
          connection.selection &&
          connection.family &&
          family?.id === connection.family &&
          (source?.providerId === family.individualCodingPlanProviderId ||
            source?.providerId === family.teamCodingPlanProviderId) &&
          source?.modelName === model.name;
        // The account model with the same name must also be submitted to the Session while retaining the original gear to avoid connection switching from resetting user selections.
        const selection = completeNewModelSelection(view, {
          providerId: connection.providerId,
          modelId: model.name,
        });
        await onSelectModel(
          model.value,
          sameAccountModel ? currentReasoningLevel : selection?.options?.reasoningLevel,
        );
        if (waitForPresentation) {
          // Reason: There may be no directory events when reselecting the same connection; each time the current display owner is explicitly read, the old failure receipt is not consumed.
          await refreshPresentation?.();
          if (!stillCurrent()) return;
          awaitingPresentation = true;
          setState({
            pending: true,
            error: null,
            previousKey,
            expectedValue: model.value,
            expectedRevision: view.revision,
          });
        }
      } catch (error) {
        // Connection switching failure is a low-frequency life cycle diagnosis, and production playback also needs to retain the clear reason for the failure.
        logger.lifecycle.warn("[composer-connection] Failed to switch connection", {
          providerId: connection.providerId,
          workspaceKey,
          error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
          causes:
            error instanceof AggregateError
              ? error.errors.map((cause) => String(cause))
              : undefined,
        });
        if (stillCurrent())
          setState({
            pending: false,
            error: intl.formatMessage({ id: "chat.toolbar.connection.switchFailed" }),
          });
      } finally {
        if (stillCurrent() && !awaitingPresentation) {
          inFlight.current = false;
          setState((previous) => ({ ...previous, pending: false }));
        }
      }
    },
    [
      agentProvider,
      base,
      intl,
      normalizedValue,
      currentReasoningLevel,
      onSelectModel,
      onPendingChange,
      refreshSettings,
      rpcReady,
      target,
      update,
      workspaceIdentity,
      workspaceKey,
      waitForPresentation,
      refreshPresentation,
    ],
  );
  return { ...state, select };
}
