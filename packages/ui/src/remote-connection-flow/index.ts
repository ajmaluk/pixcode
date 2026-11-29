import { toast } from "@/components/ui/toast.js";
import { RemoteConnectionSelection } from "@/remote-connection/RemoteConnectionSelection.js";
import type { RemoteConnectionOpenPreference } from "@/app-shell/types.js";
import { profileMatchesRemoteTarget } from "@/lib/remoteConnectionWizard.js";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import {
  createUuid,
  getSourceServerUpdateTarget,
  isSameSourceServerUpdateTarget,
  DEFAULT_REMOTE_ASSET_INSTALL_MODE,
  REMOTE_WORKSPACE_DIRECTORY_UNRESPONSIVE_ERROR_CODE,
  resolveWorkspaceKey,
  SOURCE_SERVER_UPDATE_IN_PROGRESS_ERROR_CODE,
  PIXCODE_VERSION,
  type ConnectionProfile,
  type SourceServerRunningTask,
  type RemoteTarget,
} from "@pixcode/shared";
import { useCancelPendingRemoteConnection } from "@/hooks/useCancelPendingRemoteConnection.js";
import { useConfirmDialogStore } from "@/store/confirmDialogStore.js";
import { useConfirmDialog } from "@/hooks/useConfirmDialog.js";
import { useRemoteConnectionForm } from "@/hooks/useRemoteConnectionForm.js";
import { useRemoteConnectionLogs } from "@/hooks/useRemoteConnectionLogs.js";
import { useSourceServerManagementSnapshot } from "@/hooks/useSourceServerManagementSnapshot.js";
import { useSourceServerOperationLogs } from "@/hooks/useSourceServerOperationLogs.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { getErrorMessage } from "@/lib/errorMessage.js";
import { formatTaskRelativeTime } from "@/lib/taskListItemPresentation.js";
import {
  buildRemoteTarget,
  buildRemoteTargetFromProfile,
  findPreferredSourceConnectionProfile,
  findSourceServerUpgradeProfileId,
  getRemoteWizardStepCopy,
  collectRemoteFormFieldErrors,
  formatRemoteDraftPreview,
  withDefaultRemoteResourcePackages,
} from "@/lib/remoteConnectionWizard.js";
import {
  getRemoteConnectionCompletionDialogState,
  getRemoteConnectionDirectoryFailureState,
  isRemoteConnectionFlowActive,
} from "@/lib/remoteConnectionDialogState.js";
import { logger } from "@/logger.js";
import {
  classifyRemoteConnectionError,
  formatRemoteConnectionError,
  getRemoteDevicePresentationInput,
  resolveRemoteConnectionPresentation,
} from "@/lib/remoteConnectionPresentation.js";
import {
  getSourceServerDowngradeConfirmation,
  getSourceServerReinstallConfirmation,
  resolveSourceServerReinstallAvailability,
  runSourceServerUpdate,
} from "@/lib/sourceServerUpdateAction.js";
import { startUserAction, type UserActionHandle } from "@/lib/userActionTelemetry.js";
import {
  useRemoteBoundaryAcknowledgement,
  RemoteConnectionConnectingStep,
  RemoteConnectionDirectoryStep,
  RemoteConnectionSettingsStep,
  formatDeviceCardMeta,
} from "@/RemoteConnectionDialogContent.js";
import { formatRemoteLinkRailTarget } from "@/remote-connection/RemoteLinkRail.js";
import {
  RemoteConnectionWizardHeader,
  type RemoteWizardStep,
} from "@/RemoteConnectionWizardChrome.js";
import { useRemoteWorkspaceSessionStore } from "@/store/remoteWorkspaceSessionStore.js";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { loadConnectionProfileCredentials } from "@/root/reconnectRemoteWorkspaceHistoryEntry.js";

import {
  normalizeRemoteConnectionOptions,
  type RemoteConnectionFlowOptions,
} from "@/remote-connection-flow/contract.js";
export type { RemoteConnectionFlowOptions } from "@/remote-connection-flow/contract.js";

interface RemoteConnectionCompletionIntent {
  preferredDirectoryPath?: string;
  options?: {
    directToDirectory?: boolean;
    localWorkspacePath?: string;
    announceReusedConnection?: boolean;
  };
}

export function useRemoteConnectionFlow(options: RemoteConnectionFlowOptions) {
  const {
    openIntentId,
    completion,
    onDeviceConnected,
    onCancelled,
    onConnect,
    onConnectionReady,
    onSelectProject,
    onCancelSession,
    localWorkspacePath,
    controlledOpen,
    onOpenChange,
    isWindowsDesktop,
    remoteWorkspaceSessions,
    onFlowActiveChange,
    onFlowRequestIdChange,
    onFlowTargetChange,
    preferredKind,
    preferredWslDistro,
    preferredSourceServerId,
    preferredProfileId,
    preferredDirectoryPath,
    preferredTarget,
    onProjectIntentCleared,
    initialFailure,
  } = normalizeRemoteConnectionOptions(options);
  const addingDevice =
    completion === "device-management" &&
    !preferredSourceServerId &&
    !preferredProfileId &&
    !preferredTarget;
  const { intl, locale } = usePixCodeIntl();
  const confirmDialog = useConfirmDialog();
  const acknowledgeBoundary = useRemoteBoundaryAcknowledgement();
  const cancelPendingRemoteConnection = useCancelPendingRemoteConnection();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const minimizedRef = useRef(false);
  const confirmationPending = useConfirmDialogStore((state) => Boolean(state.pendingRequest));
  const [discardPending, setDiscardPending] = useState(false);
  const [completionRunning, setCompletionRunning] = useState(false);
  const [blockedCompletion, setBlockedCompletion] = useState<(() => Promise<void>) | null>(null);
  useEffect(() => {
    if (confirmationPending || discardPending || !blockedCompletion) return;
    // Re-enter after closing the confirmed owner after processing the selection to avoid confirming the closing and completing the callback.
    setBlockedCompletion(null);
    const epoch = entryEpochRef.current;
    setCompletionRunning(true);
    void blockedCompletion()
      .catch((cause) => {
        if (entryEpochRef.current !== epoch) return;
        setError(getErrorMessage(cause));
        setCurrentStep("connecting");
        applyOpenState(true);
      })
      .finally(() => {
        if (entryEpochRef.current === epoch) setCompletionRunning(false);
      });
  }, [confirmationPending, discardPending, blockedCompletion]);
  const pendingBackgroundCompletion = useRef<(() => Promise<void>) | null>(null);
  const [backgroundReady, setBackgroundReady] = useState(false);
  const [aliasCredentialsPending, setAliasCredentialsPending] = useState(false);
  const activeRequestIdRef = useRef<string | null>(null);
  const entryEpochRef = useRef(0);
  const refreshingIntentRef = useRef<number | null>(null);
  const [refreshingIntent, setRefreshingIntent] = useState(false);
  const consumedOpenIntentIdRef = useRef<number | undefined>(undefined);
  const activeTraceRef = useRef<{ requestId: string; trace: UserActionHandle } | null>(null);
  const cancelActiveTrace = useCallback(() => {
    const active = activeTraceRef.current;
    activeTraceRef.current = null;
    active?.trace.cancel();
  }, []);
  useEffect(() => cancelActiveTrace, [cancelActiveTrace]);
  const [cancelled, setCancelled] = useState(false);
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState<string>();
  const [rawError, setRawError] = useState<string>();
  // 0 means it has not yet been submitted; each time the validation fails, the form displays an inline error and focuses on the first erroring field (RDUX-27).
  const [validationAttempt, setValidationAttempt] = useState(0);
  const [focusCredentials, setFocusCredentials] = useState(false);
  const [directoryPath, setDirectoryPath] = useState("");
  const consumedKindPreferenceRef = useRef<string | null>(null);
  const [step, setCurrentStep] = useState<RemoteWizardStep>("device");
  // Root is permanently mounted, and the first frame of the setup entry also directly displays the classification form, without waiting for the effect to hide the old selection screen.
  const currentStep = addingDevice && step === "device" ? "settings" : step;
  const ownsConnectedSessionRef = useRef(false);
  const [connectedSessionId, setConnectedSessionIdState] = useState<string | null>(null);
  const connectedSessionIdRef = useRef<string | null>(null);
  const setConnectedSessionId = useCallback((sessionId: string | null) => {
    connectedSessionIdRef.current = sessionId;
    setConnectedSessionIdState(sessionId);
  }, []);
  const [connectingRequestId, setConnectingRequestId] = useState<string | null>(null);
  const [pendingRemoteTarget, setPendingRemoteTarget] = useState<RemoteTarget | null>(null);
  const [pendingInstallConfirmation, setPendingInstallConfirmation] = useState<RemoteTarget | null>(
    null,
  );
  const [upgradeProfileId, setUpgradeProfileId] = useState<string | null>(null);
  // The line that can be explicitly switched when Desktop is older; mutually exclusive with upgradeProfileId, located by the same Host snapshot.
  // Reason for the bug: Reset points such as closing the wizard, changing lines, etc. only cleared the upgradeProfileId, and the project entry failed to upgrade.
  // There will be no relocation when opening another line, and the switch entrance and update log of the old line will be carried over. Both belong to the current connection
  // Intention, whenever upgradeProfileId is cleared, it must be cleared at the same time.
  const [downgradeProfileId, setDowngradeProfileId] = useState<string | null>(null);
  const [upgradeLoading, setUpgradeLoading] = useState(false);
  // The intent epoch to which this wizard initiates updates. Confirmation also shows that upgradeLoading is in progress, but it is only a connection,
  // It is not "updates held by the wizard"; whether closing is equivalent to closing is just here (except for RDUX-10).
  const ownedUpdateEpochRef = useRef<number | null>(null);
  const [pendingForceUpdate, setPendingForceUpdate] = useState<{
    tasks?: SourceServerRunningTask[];
  } | null>(null);
  const forceDecisionRef = useRef<((confirmed: boolean) => void) | null>(null);
  const settleForceUpdate = (confirmed: boolean) => {
    const resolve = forceDecisionRef.current;
    forceDecisionRef.current = null;
    setPendingForceUpdate(null);
    resolve?.(confirmed);
  };
  useEffect(
    () => () => {
      forceDecisionRef.current?.(false);
      forceDecisionRef.current = null;
    },
    [],
  );
  const [recognizedDeviceName, setRecognizedDeviceName] = useState<string | undefined>();
  const [recognizedSourceServerId, setRecognizedSourceServerId] = useState<string | undefined>();
  const [
    remoteConversationWorkspaceBySourceServerId,
    setRemoteConversationWorkspaceBySourceServerId,
  ] = useState<Record<string, { workspacePath: string; lastResolvedAt: number }>>({});
  /** The line name used for the current connection (SSH alias / line displayName); the unnamed line is returned by the consumer to user@host:port. */
  const [activeProfileName, setActiveProfileName] = useState<string | undefined>();
  const consumedPreferredSourceServerIdRef = useRef<string | null>(null);
  const consumedPreferredProfileIdRef = useRef<string | null>(null);
  const consumedPreferredTargetRef = useRef<RemoteTarget | null>(null);
  const pendingCompletionIntentRef = useRef<RemoteConnectionCompletionIntent>({});
  const [selectingDirectory, setSelectingDirectory] = useState(false);
  const selectingDirectoryRef = useRef(false);
  const { connectionLogs, resetConnectionLogs, appendConnectionLog } =
    useRemoteConnectionLogs(connectingRequestId);
  // The project directory to be opened after the connection is successful; if there is a value, there is an extra step on the connection screen to "open the project directory".
  const [workspaceStepPath, setWorkspaceStepPath] = useState<string>();
  const open = controlledOpen ?? uncontrolledOpen;
  const {
    kind,
    host,
    port,
    username,
    sshAuthMethod,
    assetInstallMode,
    password,
    privateKeyPath,
    privateKeyPassphrase,
    wslDistro,
    wslUser,
    dockerContainer,
    manualDockerContainer,
    serverUrl,
    serverName,
    serverToken,
    serverWorkspacePath,
    sshConfigAliases,
    sshConfigAliasesLoading,
    sshConfigAliasesError,
    selectedSshConfigAlias,
    dockerAvailable,
    wslDistros,
    dockerContainers,
    availableKinds,
    setKind,
    setHost,
    setPort,
    setUsername,
    setSshAuthMethod,
    setAssetInstallMode,
    setPassword,
    setPrivateKeyPath,
    setPrivateKeyPassphrase,
    setWslDistro,
    setWslUser,
    setDockerContainer,
    setManualDockerContainer,
    setServerUrl,
    setServerName,
    setServerToken,
    setServerWorkspacePath,
    refreshDockerContainers,
    applySshConfigAlias,
    clearSelectedSshConfigAlias,
    currentRuntimeOptionsLoading,
    currentRuntimeOptionsError,
    resetDraft,
    discoveryLoading,
    discoveryError,
  } = useRemoteConnectionForm({
    open,
    isWindowsDesktop,
    preferredKind,
    preferredWslDistro,
    preserveDraftOnOpen: true,
    discoverAll: !addingDevice,
  });
  const directoryBrowserServices = useRemoteWorkspaceSessionStore((state) =>
    connectedSessionId ? (state.sessionsById[connectedSessionId]?.services ?? null) : null,
  );
  const baseServices = useBaseWorkspaceServices();
  const sourceManagement = baseServices.sourceServerManagementService;
  // Contract layer: Management snapshots are unified through useSourceServerManagementSnapshot (dual event subscription + in-flight/queued queue + generation sequencing),
  // No more handwritten subscriptions (§8.1.4 All consumers converge into a unified hook).
  const { snapshot: sourceManagementSnapshot, applySnapshot: applySourceManagementSnapshot } =
    useSourceServerManagementSnapshot(sourceManagement, { enabled: open || minimizedRef.current });
  // RDRI-01: Reinstall locates lines by the same rules as "retry". The update log is only incorporated when the Host reports that the line is being updated,
  // There is no new wizard state that needs to be cleared at each reset point.
  const reinstallProfile = useMemo(() => {
    if (!pendingRemoteTarget || pendingRemoteTarget.kind === "server") return undefined;
    const profiles = (sourceManagementSnapshot?.profiles ?? []).filter(
      (profile) => profile.lifecycleState !== "retired",
    );
    return (
      profiles.find((profile) => profile.profileId === preferredProfileId) ??
      profiles.find((profile) => profileMatchesRemoteTarget(profile, pendingRemoteTarget))
    );
  }, [pendingRemoteTarget, preferredProfileId, sourceManagementSnapshot]);
  const reinstallUpdating = Boolean(
    reinstallProfile &&
    sourceManagementSnapshot?.states.some(
      (state) => state.profileId === reinstallProfile.profileId && state.state === "updating",
    ),
  );
  // Upgrading and switching the remote end are mutually exclusive. Both use the Host update chain. The wizard displays the operation log of the same line.
  const updateProfileId =
    upgradeProfileId ??
    downgradeProfileId ??
    (reinstallUpdating ? (reinstallProfile?.profileId ?? null) : null);
  const { logsByProfileId: sourceOperationLogs } = useSourceServerOperationLogs(
    sourceManagement,
    updateProfileId ? [updateProfileId] : [],
  );
  // R3 §6.3: Whether the update is in a cancelable native phase read-only Host snapshot, the Renderer does not infer on its own by log phase.
  const updateCancelable =
    upgradeLoading &&
    Boolean(
      updateProfileId &&
      sourceManagementSnapshot?.states.some(
        (state) => state.profileId === updateProfileId && state.updateCancelable === true,
      ),
    );
  useEffect(() => {
    if (
      !open &&
      currentStep === "device" &&
      !pendingRemoteTarget &&
      !connectedSessionId &&
      !loading
    ) {
      consumedKindPreferenceRef.current = null;
      consumedPreferredSourceServerIdRef.current = null;
      consumedPreferredProfileIdRef.current = null;
    }
  }, [open, currentStep, pendingRemoteTarget, connectedSessionId, loading]);
  useEffect(() => {
    if (!open) return;
    let disposed = false;
    void baseServices.settingService
      .get()
      .then((settings) => {
        if (!disposed) {
          setRemoteConversationWorkspaceBySourceServerId(
            settings.remoteConversationWorkspaceBySourceServerId ?? {},
          );
        }
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
    };
  }, [baseServices.settingService, open]);
  const flowSnapshot = useMemo(
    () => ({
      currentStep,
      loading,
      connectedSessionId,
    }),
    [connectedSessionId, currentStep, loading],
  );
  const flowActive =
    isRemoteConnectionFlowActive(flowSnapshot) ||
    upgradeLoading ||
    Boolean(blockedCompletion) ||
    completionRunning;
  const recognizedServer = useMemo(
    () =>
      recognizedSourceServerId
        ? (sourceManagementSnapshot?.servers.find(
            (server) => server.sourceServerId === recognizedSourceServerId,
          ) ?? null)
        : null,
    [recognizedSourceServerId, sourceManagementSnapshot],
  );
  const visibleConnectionLogs = useMemo(() => {
    const updateLogs = updateProfileId ? (sourceOperationLogs[updateProfileId] ?? []) : [];
    return [
      ...(connectingRequestId
        ? connectionLogs
        : rawError === initialFailure?.message
          ? (initialFailure?.logs ?? [])
          : []),
      ...updateLogs.map((entry, index) => ({
        id: `source-update-${entry.timestamp}-${entry.phase}-${index}`,
        level: entry.level,
        message: `[source-server:${entry.phase}] ${entry.message}${
          entry.progress === undefined || /^(?:upload|download) progress:/u.test(entry.message)
            ? ""
            : ` ${(entry.progress * 100).toFixed(1)}%`
        }`,
        timestamp: new Date(entry.timestamp).toLocaleTimeString(locale, {
          hour12: false,
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      })),
    ];
  }, [
    connectionLogs,
    connectingRequestId,
    initialFailure,
    rawError,
    locale,
    sourceOperationLogs,
    updateProfileId,
  ]);
  const quickOpenDirectoryData = useMemo(() => {
    if (!recognizedSourceServerId || !sourceManagementSnapshot) {
      return {
        paths: [] as Array<{ path: string; label?: string }>,
        entries: [] as Array<{ path: string; label?: string }>,
      };
    }
    const localEntries = sourceManagementSnapshot.workspaceHistory
      .filter(
        (entry) =>
          entry.sourceServerId === recognizedSourceServerId &&
          remoteConversationWorkspaceBySourceServerId[recognizedSourceServerId]?.workspacePath !==
            entry.workspacePath,
      )
      .sort((left, right) => right.lastOpenedAt - left.lastOpenedAt);
    const localKeys = new Set(localEntries.map((entry) => resolveWorkspaceKey(entry)));
    const server = sourceManagementSnapshot.servers.find(
      (candidate) => candidate.sourceServerId === recognizedSourceServerId,
    );
    return {
      paths: localEntries.slice(0, 3).map((entry) => ({
        path: entry.workspacePath,
        // Prototype q-time: The local record displays the relative time (yesterday/August 20), and the remote record displays "remote record".
        label: formatTaskRelativeTime(entry.lastOpenedAt, intl),
      })),
      entries: (server?.declaredWorkspaces ?? [])
        .filter((entry) => !localKeys.has(resolveWorkspaceKey(entry)))
        .map((entry) => ({
          path: entry.workspacePath,
          label: intl.formatMessage({ id: "remote.remoteRecord" }),
        })),
    };
  }, [
    intl,
    recognizedSourceServerId,
    remoteConversationWorkspaceBySourceServerId,
    sourceManagementSnapshot,
  ]);

  const backgroundActive = minimizedRef.current;
  useEffect(() => {
    // Even if loading/open does not change after the background consumption is completed, Root's access control must be released.
    onFlowActiveChange?.(flowActive || backgroundActive);
  }, [flowActive, backgroundActive, onFlowActiveChange]);

  const updateConnectingRequestId = useCallback(
    (requestId: string | null) => {
      activeRequestIdRef.current = requestId;
      setConnectingRequestId(requestId);
      onFlowRequestIdChange?.(requestId);
    },
    [onFlowRequestIdChange],
  );

  const updatePendingRemoteTarget = useCallback(
    (target: RemoteTarget | null) => {
      setPendingRemoteTarget(target);
      // Saved WSL lines were only updating the connection target, returning the configuration with a null value or the previous line's form.
      // Backfill two items in the same entry that accepts the target. Omitting parameters must also clear the old input.
      if (target?.kind === "wsl") {
        setWslDistro(target.distro ?? "");
        setWslUser(target.user ?? "");
      }
      // Notify the notification layer synchronously before onConnect; minimize without clearing the target, exit or change to use the same cleanup entry.
      onFlowTargetChange?.(target);
    },
    [onFlowTargetChange, setWslDistro, setWslUser],
  );
  useEffect(() => () => onFlowTargetChange?.(null), [onFlowTargetChange]);

  const applyOpenState = (nextOpen: boolean) => {
    onOpenChange?.(nextOpen);
    if (controlledOpen === undefined) {
      setUncontrolledOpen(nextOpen);
    }
  };

  /** After the connection is successful, the "open project directory" step is only available when the specified directory is opened by this flow; the device management and handing over to the caller are not completed. */
  const resolveWorkspaceStepPath = (path?: string) =>
    completion !== "device-management" && !onConnectionReady && path?.trim()
      ? path.trim()
      : undefined;

  const resetFeedback = () => {
    setCancelled(false);
    setError("");
    setErrorCode(undefined);
    setRawError(undefined);
    setValidationAttempt(0);
  };

  const resetDirectorySelectionState = useCallback(() => {
    selectingDirectoryRef.current = false;
    setSelectingDirectory(false);
  }, []);

  const handleCancelSession = useCallback(
    async (sessionId: string) => {
      try {
        await onCancelSession(sessionId);
      } catch (sessionError) {
        logger.warn("[SSHDialog] Failed to release unconfirmed remote session:", {
          sessionId,
          error: sessionError,
        });
      }
    },
    [onCancelSession],
  );

  const closeDialog = useCallback(
    (options?: { preserveSession?: boolean; keepOpen?: boolean }) => {
      settleForceUpdate(false);
      cancelActiveTrace();
      entryEpochRef.current += 1;
      setBlockedCompletion(null);
      setCompletionRunning(false);
      minimizedRef.current = false;
      pendingBackgroundCompletion.current = null;
      setBackgroundReady(false);
      refreshingIntentRef.current = null;
      setRefreshingIntent(false);
      resetDraft();
      setDirectoryPath("");
      consumedKindPreferenceRef.current = null;
      consumedPreferredSourceServerIdRef.current = null;
      consumedPreferredProfileIdRef.current = null;
      consumedPreferredTargetRef.current = null;
      setAliasCredentialsPending(false);
      setFocusCredentials(false);
      // The closing confirmation may be completed earlier than the connection. After the asynchronous confirmation, the current attachment must be released, and the old closure cannot be read.
      const sessionId = connectedSessionIdRef.current;
      if (!options?.preserveSession && sessionId && ownsConnectedSessionRef.current) {
        void handleCancelSession(sessionId);
      } else if (!options?.preserveSession && loading && currentStep === "connecting") {
        // Bugfix: When the sessionId has not been returned during the connection process, closing the pop-up window will only reset the UI; add explicit cancellation here to ensure that the background download stops synchronously.
        void cancelPendingRemoteConnection(connectingRequestId ?? undefined);
      }
      resetFeedback();
      setLoading(false);
      resetDirectorySelectionState();
      resetConnectionLogs();
      setCurrentStep(addingDevice ? "settings" : "device");
      setConnectedSessionId(null);
      ownsConnectedSessionRef.current = false;
      updatePendingRemoteTarget(null);
      setPendingInstallConfirmation(null);
      setUpgradeProfileId(null);
      setDowngradeProfileId(null);
      setUpgradeLoading(false);
      setRecognizedDeviceName(undefined);
      setRecognizedSourceServerId(undefined);
      setActiveProfileName(undefined);
      pendingCompletionIntentRef.current = {};
      // Reason for the bug: SSHDialog is a resident mount. If it is not cleared when closed, the next connection will use the previous "open project directory" step.
      setWorkspaceStepPath(undefined);
      updateConnectingRequestId(null);
      if (!options?.keepOpen) applyOpenState(false);
    },
    [
      addingDevice,
      cancelActiveTrace,
      cancelPendingRemoteConnection,
      connectedSessionId,
      connectingRequestId,
      currentStep,
      handleCancelSession,
      loading,
      resetDirectorySelectionState,
      updateConnectingRequestId,
      updatePendingRemoteTarget,
    ],
  );

  const confirmRemoteFlowDiscard = useCallback(async () => {
    if (currentStep === "connecting" && loading) {
      return confirmDialog({
        title: intl.formatMessage({ id: "remote.connectingConfirmTitle" }),
        description: intl.formatMessage({
          id: "remote.connectingConfirmDescription",
        }),
        confirmLabel: intl.formatMessage({ id: "remote.stopConnecting" }),
        cancelLabel: intl.formatMessage({ id: "common.cancel" }),
      });
    }
    if (!connectedSessionId) {
      return true;
    }
    return confirmDialog({
      title: intl.formatMessage({ id: "remote.connectedConfirmTitle" }),
      description: intl.formatMessage({
        id: "remote.connectedConfirmDescription",
      }),
      confirmLabel: intl.formatMessage({ id: "remote.leaveConnectedSession" }),
      cancelLabel: intl.formatMessage({ id: "common.cancel" }),
    });
  }, [confirmDialog, connectedSessionId, currentStep, intl, loading]);

  const withConfirmedDiscard = async (discard: () => void | Promise<void>) => {
    const epoch = entryEpochRef.current;
    setDiscardPending(true);
    try {
      const confirmed = await confirmRemoteFlowDiscard();
      if (confirmed && entryEpochRef.current === epoch) await discard();
    } finally {
      setDiscardPending(false);
    }
  };
  const handleCloseRequest = (beforeClose?: () => void) =>
    withConfirmedDiscard(() => {
      beforeClose?.();
      const background = minimizedRef.current;
      closeDialog();
      onCancelled?.(background);
    });
  // Bug reason (ZCT-2116085848489570304): Closing the wizard while the update is in progress only cancels the intention of this process, and the remote update proceeds as usual;
  // After the update is completed, you will neither reconnect nor open the original project. This machine cannot stop remote updates, so the dialog box is closed (title bar, Esc, mask,
  // Close the bottom) At this time, it is equivalent to retracting, retaining the original intention. After completion, press the background completion prompt to continue. "Cancel" of the background card still abandons the intention.
  // Reason for the bug (review of the same work order): Only upgradeLoading was seen here. Confirming the identity will also set it. Closing is treated as put away. After confirming the return
  // The connection continues in the background. The only exception is the update initiated by this wizard. Closing the identity confirmation still revokes the intention.
  const handleDismissRequest = () => {
    if (upgradeLoading && ownedUpdateEpochRef.current === entryEpochRef.current) {
      minimizedRef.current = true;
      applyOpenState(false);
      return;
    }
    void handleCloseRequest();
  };

  const updateRequiredServer = useCallback(
    async (
      profileId: string,
      target: Exclude<RemoteTarget, { kind: "server" }>,
      allowDowngrade = false,
    ): Promise<boolean> => {
      if (!sourceManagement || upgradeLoading) return false;
      const epoch = entryEpochRef.current;
      const isCurrent = () => entryEpochRef.current === epoch;
      ownedUpdateEpochRef.current = epoch;
      setUpgradeLoading(true);
      try {
        const next = await runSourceServerUpdate({
          management: sourceManagement,
          profileId,
          expectedTarget: getSourceServerUpdateTarget(target),
          allowDowngrade,
          confirmForce: async () => {
            if (!isCurrent()) return false;
            // The manifest is just additional information for confirmation, and read failures cannot bypass or replace the force=false guard.
            const snapshot = await sourceManagement.getSnapshot().catch(() => undefined);
            if (!isCurrent()) return false;
            if (snapshot) applySourceManagementSnapshot(snapshot);
            const tasks = snapshot?.states.find(
              (state) => state.profileId === profileId,
            )?.runningTasks;
            setPendingForceUpdate({ tasks });
            return await new Promise<boolean>((resolve) => {
              forceDecisionRef.current = resolve;
            });
          },
        });
        if (!isCurrent() || !next) return false;
        applySourceManagementSnapshot(next);
        setError("");
        setErrorCode(undefined);
        setRawError(undefined);
        return true;
      } catch (updateError) {
        if (!isCurrent()) return false;
        const failure = updateError as {
          code?: unknown;
          retryable?: unknown;
        };
        if (failure.code === "remote-target-changed") {
          setUpgradeProfileId(null);
          setDowngradeProfileId(null);
          setErrorCode(undefined);
          setRawError(undefined);
          setError(intl.formatMessage({ id: "project.connectionUnavailable" }));
          return false;
        }
        setErrorCode(typeof failure.code === "string" ? failure.code : undefined);
        setRawError(getErrorMessage(updateError));
        setError(
          formatRemoteConnectionError({
            fallback: getErrorMessage(updateError),
            reasonCode: typeof failure.code === "string" ? failure.code : undefined,
            retryable: typeof failure.retryable === "boolean" ? failure.retryable : undefined,
            formatMessage: intl.formatMessage,
          }),
        );
        return false;
      } finally {
        if (ownedUpdateEpochRef.current === epoch) ownedUpdateEpochRef.current = null;
        if (isCurrent()) setUpgradeLoading(false);
      }
    },
    [applySourceManagementSnapshot, confirmDialog, intl, sourceManagement, upgradeLoading],
  );

  const startRemoteConnection = async (
    target: RemoteTarget,
    confirmSourceServerInstall = false,
    preferredDirectoryPath?: string,
    options?: RemoteConnectionCompletionIntent["options"],
    automaticServerUpdateAttempted = false,
  ) => {
    const nextTarget = withDefaultRemoteResourcePackages(target);

    if (activeRequestIdRef.current) {
      // Bugfix: Before React has time to set the button to disabled, rapid repeated clicks will start multiple SSH host processes.
      // Here, concurrency protection is implemented again at the event entry to prevent the same dialog from generating multiple deployment flows and mixing the upload progress.
      return;
    }

    const operationEpoch = ++entryEpochRef.current;
    setDirectoryPath("");
    pendingCompletionIntentRef.current = {
      preferredDirectoryPath,
      options,
    };
    setWorkspaceStepPath(resolveWorkspaceStepPath(preferredDirectoryPath));

    updatePendingRemoteTarget(nextTarget);
    setLoading(true);
    const sessionsAtStart = new Set(
      Object.keys(useRemoteWorkspaceSessionStore.getState().sessionsById),
    );
    const requestId = createUuid();
    updateConnectingRequestId(requestId);
    resetFeedback();
    resetConnectionLogs();
    setUpgradeProfileId(null);
    setDowngradeProfileId(null);
    setCurrentStep("connecting");
    const trace = startUserAction({
      featureId: "workspace.remote.lifecycle",
      action: "connect",
      trigger: "button",
      workspaceKind: "remote",
      remoteKind: nextTarget.kind,
    });
    activeTraceRef.current = { requestId, trace };
    const finishTrace = (finish: (action: UserActionHandle) => void) => {
      if (activeTraceRef.current?.requestId !== requestId) return;
      activeTraceRef.current = null;
      finish(trace);
    };
    try {
      let sessionId: string;
      try {
        const context = confirmSourceServerInstall
          ? { confirmSourceServerInstall: true }
          : undefined;
        sessionId = options?.announceReusedConnection
          ? await onConnect(nextTarget, requestId, context, { announceReusedConnection: true })
          : await onConnect(nextTarget, requestId, context);
      } catch (error) {
        if (activeRequestIdRef.current !== requestId) return;
        const reasonCode =
          error && typeof error === "object" && "code" in error ? String(error.code) : "";
        if (reasonCode !== "source-server-install-required") throw error;
        if (!confirmSourceServerInstall) {
          // The installation confirmation is inline during the connection phase to avoid placing another confirmation pop-up window in the remote pop-up window and allows users to see the real target.
          const snapshot = await sourceManagement?.getSnapshot().catch(() => undefined);
          if (activeRequestIdRef.current !== requestId) return;
          if (snapshot) applySourceManagementSnapshot(snapshot);
          const failure = error as {
            resolvedWslTarget?: Required<Extract<RemoteTarget, { kind: "wsl" }>>;
          };
          const installTarget =
            nextTarget.kind === "wsl" ? (failure.resolvedWslTarget ?? nextTarget) : nextTarget;
          updatePendingRemoteTarget(installTarget);
          setPendingInstallConfirmation(installTarget);
          finishTrace((action) => action.cancel());
          return;
        }
        throw error;
      }
      // Cancel/close the request ownership first; late results only release the temporary session and cannot revive the old process.
      const discardStaleResult = () => {
        if (activeRequestIdRef.current === requestId) return false;
        if (!sessionsAtStart.has(sessionId)) void handleCancelSession(sessionId);
        return true;
      };
      if (discardStaleResult()) return;
      const connectedSourceServerId =
        useRemoteWorkspaceSessionStore.getState().sessionsById[sessionId]?.sourceServerId;
      // The identification moment is driven by the connection result: the session only carries the sourceServerId after the directory-record is completed.
      // At this time, "Identified as an existing device" is displayed and the snapshot is refreshed to ensure that the name and directory history of the newly recognized device are immediately available.
      if (connectedSourceServerId) {
        setRecognizedSourceServerId(connectedSourceServerId);
        try {
          const nextSnapshot = await sourceManagement?.getSnapshot();
          if (discardStaleResult()) return;
          if (nextSnapshot) {
            // It is written through the unified hook's generation order entry to prevent old snapshots from overwriting new content.
            applySourceManagementSnapshot(nextSnapshot);
            setRecognizedDeviceName(
              nextSnapshot.servers.find(
                (server) => server.sourceServerId === connectedSourceServerId,
              )?.displayName,
            );
          }
        } catch {
          // The device name is for display only; if the snapshot reading fails, the connection result is retained and the process is not interrupted.
        }
      }
      if (discardStaleResult()) return;
      // The background only retains the completion action of this intention; the old page cannot be restored when the network results arrive.
      // Device management only requires the Source identity to release this exclusive attachment immediately.
      ownsConnectedSessionRef.current =
        completion !== "device-management" && !sessionsAtStart.has(sessionId);
      if (completion === "device-management" && !sessionsAtStart.has(sessionId)) {
        await handleCancelSession(sessionId);
        if (discardStaleResult()) return;
      }
      setConnectedSessionId(completion === "device-management" ? null : sessionId);
      const finishConnection = async () => {
        const isCurrent = () => entryEpochRef.current === operationEpoch;
        if (!isCurrent()) return;
        if (minimizedRef.current) {
          deferCompletion();
          return;
        }
        // Read/save presentations also span collapse events; foreground permissions must be revalidated with epoch after await.
        const acknowledged =
          !connectedSourceServerId ||
          (await acknowledgeBoundary(
            () => isCurrent() && !minimizedRef.current,
            () => setBlockedCompletion(() => finishConnection),
          ));
        if (!isCurrent()) return;
        if (minimizedRef.current) {
          deferCompletion();
          return;
        }
        if (!acknowledged) return;
        if (completion === "device-management") {
          // Device management has no directory/project side effects; only the temporary attachment that is exclusive this time is recycled, and the physical connection is still maintained by the Source owner.
          // Membership verification still needs to be verified before the chat returns; it must wait for confirmation from the completion party. If it fails, the error and retry boundaries of this flow will be used.
          await onDeviceConnected?.(
            connectedSourceServerId,
            () => isCurrent() && !minimizedRef.current,
          );
          if (!isCurrent()) return;
          if (minimizedRef.current) {
            deferCompletion();
            return;
          }
          finishTrace((action) => action.complete({ resultSource: "platform_result" }));
          closeDialog({ preserveSession: true });
          return;
        }
        if (onConnectionReady) {
          await onConnectionReady(sessionId);
          if (entryEpochRef.current !== operationEpoch) return;
          finishTrace((action) => action.complete({ resultSource: "platform_result" }));
          return;
        }
        if (preferredDirectoryPath?.trim()) {
          // After the directory submission starts, the attachment is taken over by the project owner; the cancellation UI cannot recycle sessions that may have been submitted successfully.
          // Failure is still selected by the following catch to recycle or restore the directory, and the flow is responsible for cancellation of the waiting phase.
          setConnectedSessionId(null);
          // bind does not have a connection log; flow records the "open project directory" step, and the connection screen displays progress and failure accordingly.
          appendConnectionLog(
            "info",
            `[source-server:workspace] Preparing ${preferredDirectoryPath}`,
          );
          try {
            await onSelectProject(
              sessionId,
              preferredDirectoryPath,
              options?.localWorkspacePath ?? localWorkspacePath,
            );
            if (entryEpochRef.current !== operationEpoch) return;
            pendingCompletionIntentRef.current = {};
            minimizedRef.current = false;
            setDirectoryPath("");
            resetConnectionLogs();
            setCurrentStep("device");
            setConnectedSessionId(null);
            updatePendingRemoteTarget(null);
            setRecognizedDeviceName(undefined);
            updateConnectingRequestId(null);
            applyOpenState(false);
            finishTrace((action) => action.complete({ resultSource: "platform_result" }));
            return;
          } catch (selectionError) {
            if (entryEpochRef.current !== operationEpoch) {
              if (!sessionsAtStart.has(sessionId)) void handleCancelSession(sessionId);
              return;
            }
            if (
              selectionError &&
              typeof selectionError === "object" &&
              "code" in selectionError &&
              selectionError.code === "remote-connection-canceled"
            ) {
              // Member removal is an intentional cancellation, not an IO error that can change the directory; only the newly created attachment will be recycled.
              if (!sessionsAtStart.has(sessionId)) await handleCancelSession(sessionId);
              if (entryEpochRef.current !== operationEpoch) return;
              pendingCompletionIntentRef.current = {};
              onProjectIntentCleared?.();
              resetFeedback();
              setCancelled(true);
              finishTrace((action) => action.cancel());
              return;
            }
            const selectionCode =
              selectionError && typeof selectionError === "object" && "code" in selectionError
                ? String(selectionError.code)
                : undefined;
            if (selectionCode === REMOTE_WORKSPACE_DIRECTORY_UNRESPONSIVE_ERROR_CODE) {
              // Bug reason (R8): When the remote directory reading is stuck, the directory browser will also read the directory on the same machine. Returning to the browser will only
              // Move to another place and continue to get stuck. Stay in the connection screen, mark "Open Project Directory" as failed and provide retry; this time temporary
              // attachment is returned, retrying will reconnect and open the same directory again.
              appendConnectionLog(
                "error",
                `[source-server:workspace] ${getErrorMessage(selectionError)}`,
              );
              if (!sessionsAtStart.has(sessionId)) await handleCancelSession(sessionId);
              if (entryEpochRef.current !== operationEpoch) return;
              setErrorCode(selectionCode);
              setRawError(getErrorMessage(selectionError));
              setError(
                formatRemoteConnectionError({
                  fallback: getErrorMessage(selectionError),
                  reasonCode: selectionCode,
                  formatMessage: intl.formatMessage,
                }),
              );
              finishTrace((action) => action.fail({ failureStage: "remote_connect" }));
              return;
            }
            // The historical directory may have been deleted or the permissions have changed; retaining the connection and rolling back to the directory browser cannot turn the quick entry into a dead end.
            setError(getErrorMessage(selectionError));
          }
        }
        const completionState = getRemoteConnectionCompletionDialogState("success", {
          directToDirectory: true,
        });
        setConnectedSessionId(sessionId);
        setCurrentStep(completionState.step);
        minimizedRef.current = false;
        applyOpenState(completionState.open);
        finishTrace((action) => action.complete({ resultSource: "platform_result" }));
      };
      const deferCompletion = () => {
        setConnectedSessionId(completion === "device-management" ? null : sessionId);
        const continueConnection = async () => {
          if (connectedSourceServerId && sourceManagement) {
            const latest = await sourceManagement.getSnapshot();
            if (entryEpochRef.current !== operationEpoch) return;
            applySourceManagementSnapshot(latest);
            if (
              !latest.servers.some((server) => server.sourceServerId === connectedSourceServerId) ||
              !latest.states.some(
                (state) =>
                  state.sourceServerId === connectedSourceServerId && state.state === "online",
              )
            ) {
              if (completion !== "device-management" && !sessionsAtStart.has(sessionId))
                await handleCancelSession(sessionId);
              if (entryEpochRef.current !== operationEpoch) return;
              setConnectedSessionId(null);
              minimizedRef.current = true;
              setError(intl.formatMessage({ id: "project.connectionUnavailable" }));
              return;
            }
          }
          await finishConnection();
        };
        pendingBackgroundCompletion.current = continueConnection;
        setBackgroundReady(true);
        toast(intl.formatMessage({ id: "remote.background.ready" }), {
          variant: "info",
          dismissible: true,
          dismissLabel: intl.formatMessage({ id: "common.close" }),
          dedupeKey: `remote-connection:${openIntentId ?? 0}:${operationEpoch}`,
          actionLabel: intl.formatMessage({ id: "remote.background.continue" }),
          onAction: () => {
            if (
              entryEpochRef.current !== operationEpoch ||
              pendingBackgroundCompletion.current !== continueConnection
            )
              return;
            resumeBackground();
          },
        });
        finishTrace((action) => action.complete({ resultSource: "platform_result" }));
      };
      await finishConnection();
    } catch (connectError) {
      if (activeRequestIdRef.current !== requestId) return;
      if (
        connectError &&
        typeof connectError === "object" &&
        "code" in connectError &&
        connectError.code === "remote-connection-canceled"
      ) {
        resetFeedback();
        setCancelled(true);
        finishTrace((action) => action.cancel());
        return;
      }
      const completionState = getRemoteConnectionCompletionDialogState("error");
      const failure = connectError as {
        code?: unknown;
        retryable?: unknown;
        profileId?: unknown;
        resolvedWslTarget?: Required<Extract<RemoteTarget, { kind: "wsl" }>>;
      };
      const reasonCode = typeof failure.code === "string" ? failure.code : undefined;
      const errorMessage = formatRemoteConnectionError({
        fallback: getErrorMessage(connectError),
        reasonCode,
        retryable: typeof failure.retryable === "boolean" ? failure.retryable : undefined,
        formatMessage: intl.formatMessage,
      });
      setErrorCode(reasonCode);
      setRawError(getErrorMessage(connectError));
      setError(errorMessage);
      setCurrentStep(completionState.step);
      if (!minimizedRef.current) applyOpenState(completionState.open);
      finishTrace((action) => action.fail({ failureStage: "remote_connect" }));
      if (reasonCode === "source-server-upgrade-required" && nextTarget.kind !== "server") {
        const failedTarget =
          nextTarget.kind === "wsl" ? (failure.resolvedWslTarget ?? nextTarget) : nextTarget;
        updatePendingRemoteTarget(failedTarget);
        await resumeRequiredServerUpdate(
          failedTarget,
          { preferredDirectoryPath, options },
          operationEpoch,
          automaticServerUpdateAttempted,
          typeof failure.profileId === "string" ? failure.profileId : undefined,
        );
      }
    } finally {
      // All unattributed returns end bypass telemetry; explicit cancellations are resolved synchronously before the revocation request.
      finishTrace((action) => action.cancel());
      // Successfully restoring the original directory will first clear the requestId; if it is still the same process, busy must be ended, and if canceled/retried, the new epoch will take over.
      if (entryEpochRef.current === operationEpoch) {
        activeRequestIdRef.current = null;
        setLoading(false);
      }
    }
  };

  const resumeRequiredServerUpdate = async (
    target: Exclude<RemoteTarget, { kind: "server" }>,
    intent: RemoteConnectionCompletionIntent,
    epoch: number,
    automaticServerUpdateAttempted = false,
    failedProfileId?: string,
  ): Promise<void> => {
    if (!sourceManagement) return;
    const isCurrent = () => entryEpochRef.current === epoch;
    try {
      const snapshot = await sourceManagement.getSnapshot();
      if (!isCurrent()) return;
      applySourceManagementSnapshot(snapshot);
      // The Profile ID identifies an editable record and cannot overwrite the failed target before matching; WSL uses the actual identity of the failed response.
      if (target.kind === "wsl" && (!target.distro?.trim() || !target.user?.trim())) {
        throw new Error(intl.formatMessage({ id: "project.connectionUnavailable" }));
      }
      const failedProfile = failedProfileId
        ? snapshot.profiles.find(
            (profile) =>
              profile.profileId === failedProfileId && profile.lifecycleState !== "retired",
          )
        : undefined;
      if (
        failedProfileId &&
        (!failedProfile || !isSameSourceServerUpdateTarget(failedProfile.target, target))
      ) {
        throw new Error(intl.formatMessage({ id: "project.connectionUnavailable" }));
      }
      const profileId = findSourceServerUpgradeProfileId(snapshot, target, failedProfileId);
      setUpgradeProfileId(profileId);
      if (!profileId) {
        const controllerProfileId = findSourceServerUpgradeProfileId(
          snapshot,
          target,
          failedProfileId,
          "controller",
        );
        setDowngradeProfileId(controllerProfileId);
        if (controllerProfileId) return;
        throw new Error(intl.formatMessage({ id: "project.connectionUnavailable" }));
      }
      if (automaticServerUpdateAttempted) return;
      // When the remote end is explicitly switched back to an old version of Desktop, the automatic upgrade will directly overturn the other party's choice; instead, the user clicks "Update Remote" to confirm.
      if (snapshot.states.find((state) => state.profileId === profileId)?.downgradedFrom) return;
      // The original project handover only displayed initialFailure, bypassing the automatic update of ordinary connections. Both entrances share the same protected
      // Update chain and intent epoch: Old projects must not be restored after cancellation, and updated connections must not form an automatic update loop.
      if (!(await updateRequiredServer(profileId, target)) || !isCurrent()) return;
      updateConnectingRequestId(null);
      await startRemoteConnection(
        target,
        false,
        intent.preferredDirectoryPath,
        intent.options,
        true,
      );
    } catch (cause) {
      if (!isCurrent()) return;
      // Only clearing the Profile after the snapshot fails will leave an invalid "Update Remote" button; clear old upgrade errors,
      // Show real failure and continue to use explicit retries. After reconnection, the Host snapshot will confirm whether an update is needed.
      setUpgradeProfileId(null);
      setDowngradeProfileId(null);
      setErrorCode(undefined);
      setRawError(getErrorMessage(cause));
      setError(getErrorMessage(cause));
      logger.warn("[SSHDialog] Failed to read or verify upgrade target", cause);
    }
  };

  const formSnapshot = {
    kind,
    host,
    port,
    username,
    sshAuthMethod,
    assetInstallMode,
    password,
    privateKeyPath,
    privateKeyPassphrase,
    selectedSshConfigAlias,
    wslDistro,
    wslUser,
    dockerContainer,
    manualDockerContainer,
    serverUrl,
    serverName,
    serverToken,
    serverWorkspacePath,
  };

  const handleConnect = async () => {
    if (loading) {
      // Bugfix: Before React has time to set the button to disabled, rapid repeated clicks will start multiple SSH host processes.
      // Here, concurrency protection is implemented again at the event entry to prevent the same dialog from generating multiple deployment flows and mixing the upload progress.
      return;
    }

    const { target: nextTarget } = buildRemoteTarget(intl, formSnapshot);
    if (!nextTarget) {
      // Bugfix: Missing required fields belong to form validation and should not share the top error bar with real connection failures.
      // The error is instead displayed below the corresponding field (RDUX-27), where only one failed submission is recorded.
      setValidationAttempt((attempt) => attempt + 1);
      return;
    }

    resetFeedback();
    setAliasCredentialsPending(false);
    updatePendingRemoteTarget(nextTarget);
    setActiveProfileName(selectedSshConfigAlias?.trim() || undefined);
    // After the manual device connection is completed, the directory is selected uniformly; existing projects maintain the original clear directory intention.
    await startRemoteConnection(
      nextTarget,
      false,
      // External preferences are only initialized on entry; rereading props will cause "new connection" to resurrect the old device directory.
      pendingCompletionIntentRef.current.preferredDirectoryPath,
      {
        ...pendingCompletionIntentRef.current.options,
        directToDirectory: true,
      },
    );
  };

  const handleConfirmInstall = useCallback(() => {
    logger.lifecycle.info("[remote-connection] User confirms installation", {
      hasTarget: Boolean(pendingInstallConfirmation),
      activeRequestId: activeRequestIdRef.current,
      loading,
    });
    if (!pendingInstallConfirmation) return;
    const target = pendingInstallConfirmation;
    const intent = pendingCompletionIntentRef.current;
    setPendingInstallConfirmation(null);
    void startRemoteConnection(target, true, intent.preferredDirectoryPath, intent.options);
  }, [pendingInstallConfirmation, startRemoteConnection, loading]);

  const handleCancelInstall = useCallback(() => {
    if (completion === "device-management" && onCancelled) {
      const background = minimizedRef.current;
      closeDialog();
      onCancelled(background);
      return;
    }
    // The installation confirmation may have been queued in the event queue; cancellation must first revoke ownership, and the connection cannot be reinitiated for old confirmations.
    entryEpochRef.current += 1;
    setPendingInstallConfirmation(null);
    resetFeedback();
    setCancelled(true);
  }, [closeDialog, completion, onCancelled]);

  // The updates held by the wizard can be canceled in the local stage (R3 §6.3). Whether to cancel or not is subject to the Host's return; the Host does not cancel in the remote stage.
  // Must be called before canceling the epoch: the ownership is judged according to the current epoch, and updates initiated by other entries are not affected by the cancellation of the wizard.
  const cancelOwnedSourceUpdate = useCallback(async (): Promise<boolean> => {
    if (!sourceManagement || !updateProfileId) return false;
    if (ownedUpdateEpochRef.current !== entryEpochRef.current) return false;
    try {
      return (await sourceManagement.cancelSourceUpdate(updateProfileId)).canceled;
    } catch (error) {
      logger.warn("[remote-connection] Failed to cancel remote service update", error);
      return false;
    }
  }, [sourceManagement, updateProfileId]);

  const abandonConnection = useCallback(() => {
    if (completion === "device-management" && onCancelled) {
      const background = minimizedRef.current;
      closeDialog();
      onCancelled(background);
      return;
    }
    settleForceUpdate(false);
    cancelActiveTrace();
    const requestId = activeRequestIdRef.current;
    entryEpochRef.current += 1;
    setBlockedCompletion(null);
    setCompletionRunning(false);
    const sessionId = connectedSessionIdRef.current;
    if (sessionId && ownsConnectedSessionRef.current) void handleCancelSession(sessionId);
    setConnectedSessionId(null);
    updateConnectingRequestId(null);
    setLoading(false);
    // Cancel the epoch first, and the old updated finally no longer has the right to clean up the busy; it is closed synchronously at the cancellation entry of the owner.
    setUpgradeLoading(false);
    setPendingInstallConfirmation(null);
    setAliasCredentialsPending(false);
    resetFeedback();
    setCancelled(true);
    if (requestId) void cancelPendingRemoteConnection(requestId);
  }, [
    cancelActiveTrace,
    cancelPendingRemoteConnection,
    closeDialog,
    completion,
    onCancelled,
    updateConnectingRequestId,
  ]);

  const handleCancelConnection = useCallback(() => {
    if (!updateCancelable) {
      abandonConnection();
      return;
    }
    // The cancelable mark is removed synchronously when the Host enters the remote phase, and the snapshot arrives later. Subject to Host’s cancellation result: keep if not canceled
    // During the update, the original intention will continue as usual after the update is completed, and the button will be disabled with the next snapshot.
    const epoch = entryEpochRef.current;
    void cancelOwnedSourceUpdate().then((canceled) => {
      if (canceled && entryEpochRef.current === epoch) abandonConnection();
    });
  }, [abandonConnection, cancelOwnedSourceUpdate, updateCancelable]);

  const handleStartPendingRemoteConnection = useCallback(
    (automaticServerUpdateAttempted = false) => {
      if (!pendingRemoteTarget) {
        void handleConnect();
        return;
      }

      if (
        pendingRemoteTarget.kind === "ssh" &&
        !pendingRemoteTarget.password &&
        !pendingRemoteTarget.privateKeyPath
      ) {
        resetFeedback();
        setAliasCredentialsPending(true);
        return;
      }
      const intent = pendingCompletionIntentRef.current;
      void startRemoteConnection(
        pendingRemoteTarget,
        false,
        intent.preferredDirectoryPath,
        intent.options,
        automaticServerUpdateAttempted,
      );
    },
    [handleConnect, pendingRemoteTarget, startRemoteConnection],
  );

  const handleUpgradeRequiredServer = useCallback(async () => {
    if (!upgradeProfileId || !pendingRemoteTarget || pendingRemoteTarget.kind === "server") return;
    if (await updateRequiredServer(upgradeProfileId, pendingRemoteTarget)) {
      handleStartPendingRemoteConnection(true);
    }
  }, [
    handleStartPendingRemoteConnection,
    pendingRemoteTarget,
    upgradeProfileId,
    updateRequiredServer,
  ]);

  const handleDowngradeServer = useCallback(async () => {
    if (!downgradeProfileId || !pendingRemoteTarget || pendingRemoteTarget.kind === "server")
      return;
    const state = sourceManagementSnapshot?.states.find(
      (candidate) => candidate.profileId === downgradeProfileId,
    );
    if (!state) return;
    const epoch = entryEpochRef.current;
    const confirmed = await confirmDialog(
      getSourceServerDowngradeConfirmation(state, intl.formatMessage),
    );
    // The user may have canceled or changed the target while the confirmation box was open, and the old confirmation can no longer initiate a downgrade.
    if (!confirmed || entryEpochRef.current !== epoch) return;
    if (await updateRequiredServer(downgradeProfileId, pendingRemoteTarget, true)) {
      handleStartPendingRemoteConnection(true);
    }
  }, [
    confirmDialog,
    downgradeProfileId,
    handleStartPendingRemoteConnection,
    intl,
    pendingRemoteTarget,
    sourceManagementSnapshot,
    updateRequiredServer,
  ]);

  const reinstallServer = reinstallProfile?.sourceServerId
    ? sourceManagementSnapshot?.servers.find(
        (server) => server.sourceServerId === reinstallProfile.sourceServerId,
      )
    : undefined;
  // Bug reason (CR-01): DeviceBusy=false was fixed here and only visible was visible. Device stuck or another window is updating/restarting the same device,
  // The outdated failure page can still be sent to updateSource; the Host allows updates to coexist and will actually run the installation again.
  // Check whether the device is busy reading the Host management snapshot, which is the same projection as the device card (updating, restarting, and other entrance connections are all "Connecting");
  // Press RDRI-01, the failure page does not provide entry at this time. The entrance is only rendered in the failure panel, and the status is still judged as "Connection failed".
  const reinstallDeviceBusy =
    Boolean(reinstallProfile) &&
    resolveRemoteConnectionPresentation(
      reinstallProfile?.sourceServerId
        ? getRemoteDevicePresentationInput(
            sourceManagementSnapshot,
            reinstallProfile.sourceServerId,
          )
        : (sourceManagementSnapshot?.states.find(
            (state) => state.profileId === reinstallProfile?.profileId,
          ) ?? {}),
    ).status === "connecting";
  const reinstallAvailability = resolveSourceServerReinstallAvailability({
    status: "failed",
    deviceBusy: reinstallDeviceBusy,
    installState: reinstallServer?.installState,
    lastSeenVersion: reinstallServer?.lastSeenVersion,
    localVersion: PIXCODE_VERSION,
  });
  const reinstallAvailable =
    Boolean(reinstallProfile) && reinstallAvailability.visible && reinstallAvailability.enabled;

  const handleReinstallServer = useCallback(async () => {
    if (!reinstallProfile || !pendingRemoteTarget || pendingRemoteTarget.kind === "server") return;
    const epoch = entryEpochRef.current;
    const confirmed = await confirmDialog(
      getSourceServerReinstallConfirmation({
        source:
          recognizedDeviceName ??
          activeProfileName ??
          formatRemoteLinkRailTarget(pendingRemoteTarget),
        version: PIXCODE_VERSION,
        formatMessage: intl.formatMessage,
      }),
    );
    // The user may have canceled or changed the target selection while the confirmation box was open, and old confirmations cannot initiate reinstallation.
    if (!confirmed || entryEpochRef.current !== epoch) return;
    // Reuse update chain: running task guard and forced confirmation will inherit the update; after success, the original connection will be continued according to the updated rules, and automatic updates will no longer be triggered.
    if (await updateRequiredServer(reinstallProfile.profileId, pendingRemoteTarget)) {
      handleStartPendingRemoteConnection(true);
    }
  }, [
    activeProfileName,
    confirmDialog,
    handleStartPendingRemoteConnection,
    intl,
    pendingRemoteTarget,
    recognizedDeviceName,
    reinstallProfile,
    updateRequiredServer,
  ]);

  const handleBackToConnection = useCallback(async () => {
    if (!connectedSessionId) {
      return;
    }

    resetFeedback();
    try {
      await onCancelSession(connectedSessionId);
      setConnectedSessionId(null);
      updateConnectingRequestId(null);
      resetConnectionLogs();
      setCurrentStep("settings");
    } catch (sessionError) {
      setError(getErrorMessage(sessionError));
    }
  }, [connectedSessionId, onCancelSession, updateConnectingRequestId]);

  const handleSelectDirectory = useCallback(
    async (path: string) => {
      if (!connectedSessionId || selectingDirectoryRef.current) {
        return;
      }

      // Bugfix: After selecting the remote directory, realpath, provider synchronization, session persistence and task list refresh must be performed.
      // These asynchronous steps did not have an independent submission state before, and the user will see that the button is unresponsive; here, the state is set at the entrance and ref is used to prevent repeated submissions.
      const epoch = entryEpochRef.current;
      selectingDirectoryRef.current = true;
      setSelectingDirectory(true);
      resetFeedback();
      try {
        await onSelectProject(connectedSessionId, path, localWorkspacePath);
        if (entryEpochRef.current !== epoch) return;
        pendingCompletionIntentRef.current = {};
        minimizedRef.current = false;
        setDirectoryPath("");
        resetConnectionLogs();
        setCurrentStep("device");
        setConnectedSessionId(null);
        updatePendingRemoteTarget(null);
        updateConnectingRequestId(null);
        applyOpenState(false);
      } catch (selectionError) {
        if (entryEpochRef.current !== epoch) return;
        const failureState = getRemoteConnectionDirectoryFailureState({
          connectedSessionId,
          // The event processor only reads the latest snapshot once upon failure to avoid adding duplicate Zustand subscriptions for callback judgment.
          sessionStillRegistered: Boolean(
            useRemoteWorkspaceSessionStore.getState().sessionsById[connectedSessionId],
          ),
        });
        if (!failureState.connectedSessionId) {
          setConnectedSessionId(null);
          setCurrentStep(failureState.step);
          updateConnectingRequestId(null);
        }
        setError(getErrorMessage(selectionError));
      } finally {
        if (entryEpochRef.current === epoch) resetDirectorySelectionState();
      }
    },
    [
      connectedSessionId,
      localWorkspacePath,
      onSelectProject,
      resetDirectorySelectionState,
      updateConnectingRequestId,
      updatePendingRemoteTarget,
    ],
  );

  const acceptInitialFailure = (
    target: RemoteTarget,
    initialFailure?: RemoteConnectionOpenPreference["initialFailure"],
  ) => {
    if (!initialFailure) return false;
    if (initialFailure.code === "source-server-upgrade-required" && initialFailure.failedTarget) {
      target = { ...target, ...initialFailure.failedTarget };
    }
    if (
      (initialFailure.code === "source-server-install-required" ||
        initialFailure.code === "source-server-upgrade-required") &&
      target.kind === "wsl"
    ) {
      target = initialFailure.resolvedWslTarget ?? target;
    }
    updatePendingRemoteTarget(target);
    setKind(target.kind);
    if (target.kind === "ssh") {
      setHost(target.host);
      setPort(String(target.port ?? 22));
      setUsername(target.username);
      setPassword(target.password ?? "");
      setPrivateKeyPath(target.privateKeyPath ?? "");
      setPrivateKeyPassphrase(target.privateKeyPassphrase ?? "");
      setSshAuthMethod(target.privateKeyPath ? "privateKey" : "password");
      setAssetInstallMode(target.assetInstallMode ?? DEFAULT_REMOTE_ASSET_INSTALL_MODE);
    } else if (target.kind === "wsl") {
      setWslDistro(target.distro ?? "");
      setWslUser(target.user ?? "");
    } else if (target.kind === "docker") {
      setDockerContainer(target.container);
      setManualDockerContainer(target.container);
    } else {
      setServerUrl(target.url);
      setServerName(target.name ?? "");
      setServerToken(target.token ?? "");
    }
    setCurrentStep("connecting");
    setWorkspaceStepPath(
      resolveWorkspaceStepPath(
        pendingCompletionIntentRef.current.preferredDirectoryPath ?? preferredDirectoryPath,
      ),
    );
    setErrorCode(initialFailure.code);
    setRawError(initialFailure.message);
    setError(
      formatRemoteConnectionError({
        fallback: initialFailure.message,
        reasonCode: initialFailure.code,
        formatMessage: intl.formatMessage,
      }),
    );
    if (initialFailure.code === "source-server-install-required")
      setPendingInstallConfirmation(target);
    if (initialFailure.code === "source-server-upgrade-required" && target.kind !== "server") {
      void resumeRequiredServerUpdate(
        target,
        pendingCompletionIntentRef.current,
        entryEpochRef.current,
        false,
        initialFailure.profileId,
      );
    }
    return true;
  };

  const handleSelectProfile = (
    profile: ConnectionProfile,
    preferredDirectoryPath?: string,
    selectOptions?: {
      initialFailure?: RemoteConnectionOpenPreference["initialFailure"];
      directToDirectory?: boolean;
      localWorkspacePath?: string;
    },
  ) => {
    const entryEpoch = ++entryEpochRef.current;
    resetFeedback();
    setPendingInstallConfirmation(null);
    setUpgradeProfileId(null);
    setDowngradeProfileId(null);
    // Directory intent is retained even when credentials are missing, and cannot be recorded until the actual dialing is made.
    pendingCompletionIntentRef.current = { preferredDirectoryPath, options: selectOptions };
    // Reason for the bug: Before dialing, the connection screen is entered (reading or supplementing credentials). The number of stages must be calculated based on the purpose of this directory at the same time.
    setWorkspaceStepPath(resolveWorkspaceStepPath(preferredDirectoryPath));
    setDirectoryPath("");
    setActiveProfileName(profile.displayName);
    setRecognizedSourceServerId(profile.sourceServerId);
    setRecognizedDeviceName(
      sourceManagementSnapshot?.servers.find(
        (server) => server.sourceServerId === profile.sourceServerId,
      )?.displayName,
    );
    // Bug reason: In the past, the external connection entry directly executed connectProfile on the original interface, resulting in toast, silent connection and
    // Three sets of pop-up progress feedback coexist. Accurate Profile intent enters the connection screen before loading credentials, subsequent installation/upgrade/
    // Failures/retries are all handled by the same connection step.
    setCurrentStep("connecting");
    void (async () => {
      try {
        const target = buildRemoteTargetFromProfile(profile);
        const failure = selectOptions?.initialFailure;
        if (
          failure?.code === "source-server-upgrade-required" &&
          failure.failedTarget &&
          !isSameSourceServerUpdateTarget(target, failure.failedTarget)
        ) {
          // The credentials of the new profile cannot be mixed with the old failed target; hand back the original identity first and let the recovery verification provide an explicit retry.
          acceptInitialFailure(failure.failedTarget, failure);
          return;
        }
        setKind(target.kind);
        // Reason for the bug: Before the first screen of the device, only the non-sensitive metadata of Profile is passed to the Host.
        // Host manager.connect does not parse credential refs for the UI, so password lines must fail authentication.
        const credentials = await loadConnectionProfileCredentials({
          profile,
          loadCredential: baseServices.credentialService.load,
        });
        if (entryEpochRef.current !== entryEpoch) return;
        if (target.kind === "ssh") {
          const hasPasswordAuth = Boolean(credentials?.password);
          const expectsPrivateKeyPassphrase =
            profile.target.kind === "ssh" &&
            Boolean(profile.target.privateKeyPassphraseCredentialKey);
          const hasPrivateKeyAuth = Boolean(
            target.privateKeyPath &&
            (!expectsPrivateKeyPassphrase || credentials?.privateKeyPassphrase),
          );
          if (!hasPasswordAuth && !hasPrivateKeyAuth) {
            // Reason for the bug: When Profile ref exists but value is missing, the old path still uses an empty authentication target to initiate SSH.
            // Misreporting "Interactive Credentials Required" as server-side authentication failure. Incomplete authentication chain must fail closed before network call.
            updatePendingRemoteTarget(target);
            // The original line configuration is retained when filling in credentials, and the return settings cannot be left blank for a new connection.
            setKind("ssh");
            // The automatic target change cannot mix the credentials of the previous device in the resident form. If the credentials are missing, you can only re-enter them.
            setPassword("");
            setPrivateKeyPassphrase("");
            setServerToken("");
            setHost(target.host);
            setPort(String(target.port ?? 22));
            setUsername(target.username);
            setPrivateKeyPath(target.privateKeyPath ?? "");
            setSshAuthMethod(target.privateKeyPath ? "privateKey" : "password");
            setAssetInstallMode(target.assetInstallMode ?? DEFAULT_REMOTE_ASSET_INSTALL_MODE);
            setErrorCode("credentials-required");
            setError(intl.formatMessage({ id: "remote.error.credentialsRequired" }));
            return;
          }
        }
        const targetWithCredentials =
          target.kind === "ssh" && credentials
            ? {
                ...target,
                ...(credentials.password ? { password: credentials.password } : {}),
                ...(credentials.privateKeyPassphrase
                  ? {
                      privateKeyPassphrase: credentials.privateKeyPassphrase,
                    }
                  : {}),
              }
            : target;
        // A saved line may go directly to the connection screen; when you go back to modify the username/key you must edit this line, not the old form draft.
        if (targetWithCredentials.kind === "ssh") {
          setHost(targetWithCredentials.host);
          setPort(String(targetWithCredentials.port ?? 22));
          setUsername(targetWithCredentials.username);
          setPrivateKeyPath(targetWithCredentials.privateKeyPath ?? "");
          setSshAuthMethod(targetWithCredentials.privateKeyPath ? "privateKey" : "password");
          setPassword(targetWithCredentials.password ?? "");
          setPrivateKeyPassphrase(targetWithCredentials.privateKeyPassphrase ?? "");
          setAssetInstallMode(
            targetWithCredentials.assetInstallMode ?? DEFAULT_REMOTE_ASSET_INSTALL_MODE,
          );
        }
        updatePendingRemoteTarget(targetWithCredentials);
        if (acceptInitialFailure(targetWithCredentials, selectOptions?.initialFailure)) return;
        await startRemoteConnection(
          targetWithCredentials,
          false,
          preferredDirectoryPath,
          selectOptions,
        );
      } catch (cause) {
        if (entryEpochRef.current !== entryEpoch) return;
        setError(getErrorMessage(cause));
        setCurrentStep("connecting");
      }
    })();
  };
  const acceptOpenIntent = useEffectEvent(() => {
    // The new entrance first cancels the old epoch/waiting point, and then consumes it by the following preference effect; the recovery card does not go here.
    const wasBackground = minimizedRef.current;
    closeDialog({ keepOpen: true });
    if (wasBackground && sourceManagement) {
      const epoch = entryEpochRef.current;
      refreshingIntentRef.current = epoch;
      setRefreshingIntent(true);
      // The background subscription remains alive, new entries must still read the latest Profile first, and cannot consume edited lines of old snapshots.
      void sourceManagement
        .getSnapshot()
        .then((snapshot) => {
          if (entryEpochRef.current === epoch) applySourceManagementSnapshot(snapshot);
        })
        .catch((cause) => {
          if (entryEpochRef.current === epoch) setError(getErrorMessage(cause));
        })
        .finally(() => {
          if (refreshingIntentRef.current !== epoch) return;
          refreshingIntentRef.current = null;
          setRefreshingIntent(false);
        });
    }
  });
  useEffect(() => {
    if (!open || openIntentId === undefined || consumedOpenIntentIdRef.current === openIntentId)
      return;
    consumedOpenIntentIdRef.current = openIntentId;
    // Root uses flowActive to reject new intents; explicitly replacing the existing openIntentId still requires canceling the pending completion action.
    if (isRemoteConnectionFlowActive(flowSnapshot) || upgradeLoading) return;
    acceptOpenIntent();
  }, [open, openIntentId, flowActive]);

  const applyKindPreference = useEffectEvent(() => {
    if (!preferredKind || !availableKinds.includes(preferredKind)) return;
    // External WSL/UNC intents are consumed only once on a new portal; restoring a collapsed form cannot overwrite user drafts.
    resetDraft();
    setKind(preferredKind);
    if (preferredKind === "wsl") setWslDistro(preferredWslDistro ?? "");
    setCurrentStep("settings");
  });
  useEffect(() => {
    if (!open || !preferredKind || preferredTarget || preferredProfileId || preferredSourceServerId)
      return;
    const key = `${preferredKind}:${preferredWslDistro ?? ""}`;
    if (consumedKindPreferenceRef.current === key) return;
    consumedKindPreferenceRef.current = key;
    applyKindPreference();
  }, [
    open,
    preferredKind,
    preferredWslDistro,
    preferredTarget,
    preferredProfileId,
    preferredSourceServerId,
    openIntentId,
  ]);

  const applyPreferredTarget = useEffectEvent((target: RemoteTarget) => {
    entryEpochRef.current += 1;
    setFocusCredentials(false);
    // Replacing only the address will bring the previous target's password/token into the new request; cleanup occurs when changing targets, not when collapsing.
    setPassword("");
    setPrivateKeyPassphrase("");
    setServerToken("");
    setKind(target.kind);
    updatePendingRemoteTarget(target);
    pendingCompletionIntentRef.current = {
      preferredDirectoryPath,
      options: { directToDirectory: true },
    };
    if (target.kind === "ssh") {
      setHost(target.host);
      setPort(String(target.port ?? 22));
      setUsername(target.username);
      setPrivateKeyPath(target.privateKeyPath ?? "");
      setSshAuthMethod(target.privateKeyPath ? "privateKey" : "password");
      // Existing lines must use the saved download side and cannot be overwritten by the default value of the new form.
      setAssetInstallMode(target.assetInstallMode ?? DEFAULT_REMOTE_ASSET_INSTALL_MODE);
    } else if (target.kind === "wsl") {
      setWslDistro(target.distro ?? "");
      setWslUser(target.user ?? "");
    } else if (target.kind === "docker") {
      setManualDockerContainer(target.container);
      setDockerContainer(target.container);
    } else {
      setServerUrl(target.url);
      setServerName(target.name ?? "");
    }
    if (!acceptInitialFailure(target, initialFailure)) setCurrentStep("settings");
  });
  useEffect(() => {
    if (
      !open &&
      currentStep === "device" &&
      !pendingRemoteTarget &&
      !connectedSessionId &&
      !loading
    )
      consumedPreferredTargetRef.current = null;
    if (
      !open ||
      !preferredTarget ||
      preferredProfileId ||
      loading ||
      connectedSessionId ||
      consumedPreferredTargetRef.current === preferredTarget
    )
      return;
    consumedPreferredTargetRef.current = preferredTarget;
    applyPreferredTarget(preferredTarget);
  }, [
    open,
    preferredTarget,
    preferredProfileId,
    loading,
    connectedSessionId,
    currentStep,
    pendingRemoteTarget,
    openIntentId,
  ]);

  const openPreferredSourceDirectory = useEffectEvent((profile: ConnectionProfile) => {
    handleSelectProfile(profile, undefined, { directToDirectory: true });
  });
  const openPreferredProfile = useEffectEvent((profile: ConnectionProfile) => {
    handleSelectProfile(profile, preferredDirectoryPath, {
      directToDirectory: true,
      initialFailure,
    });
  });

  useEffect(() => {
    if (
      !open ||
      !preferredProfileId ||
      refreshingIntentRef.current !== null ||
      loading ||
      connectedSessionId ||
      consumedPreferredProfileIdRef.current === preferredProfileId ||
      !sourceManagementSnapshot
    ) {
      return;
    }
    const profile = sourceManagementSnapshot.profiles.find(
      (candidate) =>
        candidate.profileId === preferredProfileId && candidate.lifecycleState !== "retired",
    );
    if (!profile) return;

    consumedPreferredProfileIdRef.current = preferredProfileId;
    openPreferredProfile(profile);
  }, [
    connectedSessionId,
    loading,
    open,
    openIntentId,
    preferredProfileId,
    refreshingIntent,
    sourceManagementSnapshot,
  ]);

  useEffect(() => {
    if (
      !open ||
      !preferredSourceServerId ||
      refreshingIntentRef.current !== null ||
      loading ||
      connectedSessionId ||
      consumedPreferredSourceServerIdRef.current === preferredSourceServerId ||
      !sourceManagementSnapshot
    ) {
      return;
    }
    const profile = findPreferredSourceConnectionProfile(
      sourceManagementSnapshot,
      preferredSourceServerId,
    );
    if (!profile) return;

    // Reason for the bug: Although the sourceServerId of the sidebar device group is known, the pop-up window entrance only accepted connection types in the past.
    // After opening, it can only be reset to the home screen of the device. Here the device intent is consumed once and the existing direct directory link from the device card is reused.
    consumedPreferredSourceServerIdRef.current = preferredSourceServerId;
    openPreferredSourceDirectory(profile);
  }, [
    connectedSessionId,
    loading,
    open,
    openIntentId,
    preferredSourceServerId,
    refreshingIntent,
    sourceManagementSnapshot,
  ]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      minimizedRef.current = false;
      applyOpenState(true);
      return;
    }

    handleDismissRequest();
  };

  // Bug reason (ZCT-2116085848489570304 review): When the update is initiated by other entrances, the Host refuses the connection
  // (source-server-update-in-progress, R3 §6.3). It is a waiting point, but the subtitle and background card only check whether error is empty.
  // It displays "Connection failed". Wait until "Updating Remote Service" is clicked to display, and the card is clicked "Waiting for Processing", which is consistent with the status of the connection screen.
  const waitingForSourceUpdate = errorCode === SOURCE_SERVER_UPDATE_IN_PROGRESS_ERROR_CODE;
  const stepCopy = getRemoteWizardStepCopy(intl, currentStep, kind, {
    lineName:
      activeProfileName ??
      (pendingRemoteTarget ? formatRemoteLinkRailTarget(pendingRemoteTarget) : undefined),
    deviceName: recognizedDeviceName,
    connectionReady: Boolean(connectedSessionId) && !error,
    hasError: Boolean(error),
    updating: upgradeLoading || waitingForSourceUpdate,
    cancelled,
  });

  const credentialCategory = classifyRemoteConnectionError({
    errorCode,
    error: rawError ?? error,
  }).category;
  const needsCredentials =
    aliasCredentialsPending ||
    credentialCategory === "credentials" ||
    credentialCategory === "authentication";
  const passphraseRequired =
    pendingRemoteTarget?.kind === "ssh" && Boolean(pendingRemoteTarget.privateKeyPath);
  const currentConnectionState = sourceManagementSnapshot?.states.find(
    (state) =>
      state.profileId === upgradeProfileId ||
      sourceManagementSnapshot.profiles.some(
        (profile) =>
          profile.profileId === state.profileId &&
          pendingRemoteTarget &&
          pendingRemoteTarget.kind !== "server" &&
          profileMatchesRemoteTarget(profile, pendingRemoteTarget),
      ),
  );
  const resumeBackground = () => {
    const finish = pendingBackgroundCompletion.current;
    if (!finish) {
      handleOpenChange(true);
      return;
    }
    const operationEpoch = entryEpochRef.current;
    // Consume first and then run, repeat button and old toast cannot be restored repeatedly.
    pendingBackgroundCompletion.current = null;
    minimizedRef.current = false;
    // The notification continuation has skipped the foreground notification, and the original draft can still be sent during the qualification query; the original owner first restores the ban, and then waits for IO.
    applyOpenState(true);
    setBackgroundReady(false);
    setCompletionRunning(true);
    void finish()
      .catch((cause) => {
        // Snapshot reading may also fail with delay; the pop-up window cannot be reopened with the old error after canceling or changing the entry.
        if (entryEpochRef.current !== operationEpoch) return;
        setError(getErrorMessage(cause));
        setCurrentStep("connecting");
        // Explicit continuation will also wait for qualified IO; after the user closes it again, late errors can only update the original background operation.
        if (!minimizedRef.current) applyOpenState(true);
      })
      .finally(() => {
        if (entryEpochRef.current === operationEpoch) setCompletionRunning(false);
      });
  };
  const resumeOpenedBackground = useEffectEvent(() => {
    // The ordinary entry only updates the controlled open, and once bypassed the background recovery, causing the completed results to hang on the connection page without a continuation entry.
    // Reuse the same recovery action: cancel the background mark in transit, consume the result once when completed, and retain cancellation and intergenerational protection.
    if (minimizedRef.current) resumeBackground();
  });
  useEffect(() => {
    if (open) resumeOpenedBackground();
  }, [open]);
  const displayTarget = useMemo(
    () =>
      pendingRemoteTarget?.kind === "ssh"
        ? {
            kind: "ssh" as const,
            host: pendingRemoteTarget.host,
            username: pendingRemoteTarget.username,
            port: pendingRemoteTarget.port,
          }
        : pendingRemoteTarget?.kind === "server"
          ? {
              kind: "server" as const,
              url: pendingRemoteTarget.url,
              name: pendingRemoteTarget.name,
            }
          : pendingRemoteTarget,
    [pendingRemoteTarget],
  );
  const directoryEpoch = entryEpochRef.current;
  return {
    open,
    currentStep,
    error,
    handleOpenChange,
    header: {
      currentStep,
      deviceManagement: completion === "device-management",
      hideHeading: currentStep === "connecting" && !cancelled,
      title: stepCopy.title,
      description: stepCopy.description,
      // The real-time target preview in the header of the form screen is isomorphic to the "Type + Equal Width Target" in the header of the link page (RDUX-27).
      settingsPreview:
        currentStep === "settings"
          ? { kind, target: formatRemoteDraftPreview(formSnapshot) }
          : undefined,
      onMinimize: () => {
        // Bug reason: The fold button was accessed by loading/connectedSessionId in the past, and the configuration and connection failed.
        // Waiting for the idle step will look like the functionality was removed. Collapse always only changes visibility; status cleanup is handled by close.
        minimizedRef.current = true;
        applyOpenState(false);
      },
      onClose: () => {
        // Bugfix: The semantics of closing and collapsing are different. Confirmation and cancellation logic are still used when closing to avoid leakage of sessions that are connected but no directory is selected.
        // Update in progress exception, see handleDismissRequest.
        handleDismissRequest();
      },
    } satisfies ComponentProps<typeof RemoteConnectionWizardHeader>,
    minimizedProgress:
      !open && minimizedRef.current
        ? {
            operationId: `${openIntentId ?? 0}:${directoryEpoch}`,
            view: currentStep,
            cancelled,
            target: displayTarget,
            name: recognizedDeviceName ?? activeProfileName,
            logs: visibleConnectionLogs,
            ...(workspaceStepPath ? { workspacePath: workspaceStepPath } : {}),
            // Bug reason (ZCT-2116085848489570304): The update is in progress. The error is still an upgrade error that triggers the update.
            // The card accordingly displays "Connection failed". The connection screen is overridden by upgradeLoading and the card is displayed as in progress.
            error:
              upgradeLoading || waitingForSourceUpdate || errorCode === "credentials-required"
                ? ""
                : error,
            reason:
              error && !upgradeLoading
                ? intl.formatMessage({
                    id: classifyRemoteConnectionError({
                      errorCode,
                      target: pendingRemoteTarget ?? undefined,
                    }).reasonId,
                  })
                : "",
            waiting:
              aliasCredentialsPending ||
              Boolean(pendingInstallConfirmation) ||
              Boolean(pendingForceUpdate) ||
              waitingForSourceUpdate ||
              errorCode === "credentials-required",
            ready: backgroundReady,
            sourceServerId: recognizedSourceServerId ?? preferredSourceServerId,
            profileId:
              preferredProfileId ??
              sourceManagementSnapshot?.profiles.find(
                (profile) =>
                  pendingRemoteTarget &&
                  pendingRemoteTarget.kind !== "server" &&
                  profileMatchesRemoteTarget(profile, pendingRemoteTarget),
              )?.profileId,
            onCancel: () => {
              // The update in the local phase is canceled only after the abandonment is confirmed; the remote phase only abandons the original intention (R3 §6.3).
              if (entryEpochRef.current === directoryEpoch)
                void handleCloseRequest(() => void cancelOwnedSourceUpdate());
            },
            onResume: () => {
              if (
                entryEpochRef.current !== directoryEpoch ||
                (backgroundReady && !pendingBackgroundCompletion.current)
              )
                return;
              resumeBackground();
            },
          }
        : null,
    aliasCredentials: aliasCredentialsPending
      ? {
          password,
          onPasswordChange: setPassword,
          onSubmit: () => {
            void handleConnect();
          },
        }
      : null,
    selectionStep: {
      snapshot: sourceManagementSnapshot,
      aliases: sshConfigAliases,
      distros: wslDistros,
      containers: dockerContainers,
      availableKinds,
      dockerAvailable,
      loading: discoveryLoading,
      discoveryError,
      remoteConversationWorkspaceBySourceServerId,
      onSelectProfile: (profile, path) => {
        onProjectIntentCleared?.();
        handleSelectProfile(profile, path, { directToDirectory: true });
      },
      onNewConnection: (nextKind) => {
        entryEpochRef.current += 1;
        pendingCompletionIntentRef.current = { options: { announceReusedConnection: true } };
        updatePendingRemoteTarget(null);
        resetDraft();
        setDirectoryPath("");
        setRecognizedDeviceName(undefined);
        setRecognizedSourceServerId(undefined);
        setKind(nextKind);
        setActiveProfileName(undefined);
        setAliasCredentialsPending(false);
        setFocusCredentials(false);
        onProjectIntentCleared?.();
        resetFeedback();
        setCurrentStep("settings");
      },
      onSelectTarget: (target) => {
        resetDraft();
        setDirectoryPath("");
        setRecognizedDeviceName(undefined);
        setRecognizedSourceServerId(undefined);
        setKind(target.kind);
        if (target.kind === "wsl") setWslDistro(target.distro ?? "");
        if (target.kind === "docker") setDockerContainer(target.container);
        setActiveProfileName(undefined);
        onProjectIntentCleared?.();
        void startRemoteConnection(target);
      },
      onSelectAlias: (alias) => {
        resetDraft();
        setDirectoryPath("");
        setRecognizedDeviceName(undefined);
        setRecognizedSourceServerId(undefined);
        setKind("ssh");
        applySshConfigAlias(alias);
        setActiveProfileName(alias.alias);
        pendingCompletionIntentRef.current = {};
        onProjectIntentCleared?.();
        resetFeedback();
        const target: RemoteTarget = {
          kind: "ssh",
          host: alias.host?.trim() || alias.alias,
          username: alias.username?.trim() ?? "",
          port: alias.port,
          sshConfigAlias: alias.alias,
          privateKeyPath: alias.privateKeyPath,
          assetInstallMode: DEFAULT_REMOTE_ASSET_INSTALL_MODE,
        };
        updatePendingRemoteTarget(target);
        if (!target.username) {
          setCurrentStep("settings");
          return;
        }
        if (!target.privateKeyPath) {
          setAliasCredentialsPending(true);
          setCurrentStep("connecting");
          return;
        }
        void startRemoteConnection(target);
      },
    } satisfies ComponentProps<typeof RemoteConnectionSelection>,
    settingsStep: {
      availableKinds: addingDevice ? availableKinds : undefined,
      onKindChange: addingDevice
        ? (nextKind: RemoteTarget["kind"]) => {
            if (nextKind === kind) return;
            entryEpochRef.current += 1;
            resetDraft();
            setKind(nextKind);
            updatePendingRemoteTarget(null);
            setActiveProfileName(undefined);
            setRecognizedSourceServerId(undefined);
            setRecognizedDeviceName(undefined);
            resetFeedback();
          }
        : undefined,
      connectLabel:
        completion === "device-management"
          ? intl.formatMessage({ id: "remote.addAndConnect" })
          : undefined,
      kind: kind,
      host: host,
      port: port,
      username: username,
      sshAuthMethod: sshAuthMethod,
      assetInstallMode: assetInstallMode,
      password: password,
      privateKeyPath: privateKeyPath,
      privateKeyPassphrase: privateKeyPassphrase,
      wslDistro: wslDistro,
      wslUser: wslUser,
      wslDistros: wslDistros,
      dockerContainer: dockerContainer,
      manualDockerContainer: manualDockerContainer,
      serverUrl: serverUrl,
      serverName: serverName,
      serverToken: serverToken,
      serverWorkspacePath: serverWorkspacePath,
      dockerContainers: dockerContainers,
      dockerAvailable: dockerAvailable,
      sshConfigAliases: sshConfigAliases,
      sshConfigAliasesLoading: sshConfigAliasesLoading,
      sshConfigAliasesError: sshConfigAliasesError,
      selectedSshConfigAlias: selectedSshConfigAlias,
      currentRuntimeOptionsLoading: currentRuntimeOptionsLoading,
      currentRuntimeOptionsError: currentRuntimeOptionsError,
      remoteWorkspaceSessions: remoteWorkspaceSessions,
      // Errors are calculated in real time from the current field value, and disappear when the field is changed to valid; the only source of rules is collectRemoteFormFieldErrors.
      fieldErrors: validationAttempt > 0 ? collectRemoteFormFieldErrors(intl, formSnapshot) : [],
      validationAttempt,
      focusCredentials: focusCredentials,
      loading: loading,
      onBack: () => {
        if (addingDevice) {
          void handleCloseRequest();
          return;
        }
        resetFeedback();
        setCurrentStep("device");
      },
      onHostChange: setHost,
      onPortChange: setPort,
      onUsernameChange: setUsername,
      onSshAuthMethodChange: setSshAuthMethod,
      onAssetInstallModeChange: setAssetInstallMode,
      onPasswordChange: setPassword,
      onPrivateKeyPathChange: setPrivateKeyPath,
      onPrivateKeyPassphraseChange: setPrivateKeyPassphrase,
      onWslDistroChange: setWslDistro,
      onWslUserChange: setWslUser,
      onDockerContainerChange: setDockerContainer,
      onManualDockerContainerChange: setManualDockerContainer,
      onServerUrlChange: setServerUrl,
      onServerNameChange: setServerName,
      onServerTokenChange: setServerToken,
      onServerWorkspacePathChange: setServerWorkspacePath,
      onDockerContainersRefresh: refreshDockerContainers,
      onApplySshConfigAlias: applySshConfigAlias,
      onClearSelectedSshConfigAlias: clearSelectedSshConfigAlias,
      onConnect: () => {
        void handleConnect();
      },
    } satisfies ComponentProps<typeof RemoteConnectionSettingsStep>,
    connectingStep: {
      backToDevicesLabel: addingDevice
        ? intl.formatMessage({ id: "settings.source.newConnection" })
        : undefined,
      onClose: handleDismissRequest,
      onBackToDevices: () => {
        closeDialog({ keepOpen: true });
        // Returning the list does not reopen the same external entry, and preferences still in props cannot be immediately consumed again.
        consumedKindPreferenceRef.current = preferredKind
          ? `${preferredKind}:${preferredWslDistro ?? ""}`
          : null;
        consumedPreferredSourceServerIdRef.current = preferredSourceServerId ?? null;
        consumedPreferredProfileIdRef.current = preferredProfileId ?? null;
        consumedPreferredTargetRef.current = preferredTarget ?? null;
        onProjectIntentCleared?.();
      },
      forceUpdate: pendingForceUpdate
        ? {
            ...pendingForceUpdate,
            onConfirm: () => settleForceUpdate(true),
            onCancel: handleCancelConnection,
          }
        : undefined,
      credentials: needsCredentials
        ? {
            passphrase: passphraseRequired,
            value: passphraseRequired ? privateKeyPassphrase : password,
            onChange: passphraseRequired ? setPrivateKeyPassphrase : setPassword,
            onSubmit: () => {
              if (pendingRemoteTarget?.kind !== "ssh") return;
              const value = passphraseRequired ? privateKeyPassphrase : password;
              if (!value) return;
              const target = {
                ...pendingRemoteTarget,
                ...(passphraseRequired ? { privateKeyPassphrase: value } : { password: value }),
              };
              const intent = pendingCompletionIntentRef.current;
              setAliasCredentialsPending(false);
              void startRemoteConnection(
                target,
                false,
                intent.preferredDirectoryPath,
                intent.options,
              );
            },
          }
        : undefined,
      onMinimize: () => {
        minimizedRef.current = true;
        applyOpenState(false);
      },
      kind: kind,
      logs: visibleConnectionLogs,
      errorMessage: error,
      errorCode: errorCode,
      rawError: rawError,
      upgradeTarget: sourceManagementSnapshot?.states.find(
        (state) =>
          state.profileId === upgradeProfileId ||
          sourceManagementSnapshot.profiles.some(
            (profile) =>
              profile.profileId === state.profileId &&
              pendingRemoteTarget &&
              pendingRemoteTarget.kind !== "server" &&
              profileMatchesRemoteTarget(profile, pendingRemoteTarget),
          ),
      )?.upgradeTarget,
      cancelled: cancelled,
      onCancelConnection: handleCancelConnection,
      loading: loading || upgradeLoading,
      upgradeRequired: Boolean(upgradeProfileId),
      upgradeLoading: upgradeLoading && !pendingForceUpdate,
      updateCancelable: updateCancelable && !pendingForceUpdate,
      onUpgrade: () => {
        void handleUpgradeRequiredServer();
      },
      downgradedFrom: sourceManagementSnapshot?.states.find(
        (state) => state.profileId === upgradeProfileId,
      )?.downgradedFrom,
      downgradeVersion: sourceManagementSnapshot?.states.find(
        (state) => state.profileId === downgradeProfileId,
      )?.currentVersion,
      onDowngrade: downgradeProfileId
        ? () => {
            void handleDowngradeServer();
          }
        : undefined,
      onReinstall: reinstallAvailable
        ? () => {
            void handleReinstallServer();
          }
        : undefined,
      // When a project directory is included, the device connection is not considered complete; after successfully opening the directory, the wizard is directly closed and the connection screen will not show that it is completely completed.
      connectionReady: Boolean(connectedSessionId) && !error && !workspaceStepPath,
      workspacePath: workspaceStepPath,
      onContinueToDirectory: () => setCurrentStep("directory"),
      target: pendingRemoteTarget,
      recognizedDeviceName: recognizedDeviceName,
      profileName: activeProfileName,
      recognizedDeviceMeta: recognizedServer ? formatDeviceCardMeta(recognizedServer) : undefined,
      localVersion: PIXCODE_VERSION,
      onUseRemoteDownload:
        pendingRemoteTarget?.kind === "ssh"
          ? () => {
              const target = {
                ...pendingRemoteTarget,
                assetInstallMode: "remote-download" as const,
              };
              const intent = pendingCompletionIntentRef.current;
              updatePendingRemoteTarget(target);
              void startRemoteConnection(
                target,
                false,
                intent.preferredDirectoryPath,
                intent.options,
              );
            }
          : undefined,
      installConfirmation: pendingInstallConfirmation
        ? {
            target: pendingInstallConfirmation,
            preview: currentConnectionState?.installPreview,
            onConfirm: () => {
              if (entryEpochRef.current !== directoryEpoch) return;
              handleConfirmInstall();
            },
            onCancel: handleCancelInstall,
          }
        : undefined,
      onBack: () => {
        void withConfirmedDiscard(async () => {
          cancelActiveTrace();
          const epoch = ++entryEpochRef.current;
          setBlockedCompletion(null);
          setCompletionRunning(false);
          const sessionId = connectedSessionIdRef.current;
          if (sessionId && ownsConnectedSessionRef.current) void handleCancelSession(sessionId);
          setConnectedSessionId(null);
          activeRequestIdRef.current = null;
          if (loading) {
            await cancelPendingRemoteConnection(connectingRequestId ?? undefined);
            if (entryEpochRef.current !== epoch) return;
            setLoading(false);
          }
          setFocusCredentials(errorCode === "credentials-required");
          setPendingInstallConfirmation(null);
          resetFeedback();
          updateConnectingRequestId(null);
          setCurrentStep("settings");
        });
      },
      onRetry: () => {
        if (errorCode !== "source-server-identity-change-pending") {
          handleStartPendingRemoteConnection();
          return;
        }
        const profileId =
          preferredProfileId ??
          sourceManagementSnapshot?.profiles.find(
            (profile) =>
              pendingRemoteTarget &&
              pendingRemoteTarget.kind !== "server" &&
              profileMatchesRemoteTarget(profile, pendingRemoteTarget),
          )?.profileId;
        if (!profileId || !sourceManagement) return;
        const epoch = entryEpochRef.current;
        void (async () => {
          if (entryEpochRef.current !== epoch) return;
          setUpgradeLoading(true);
          try {
            const snapshot = await sourceManagement.confirmIdentityChange(profileId);
            if (entryEpochRef.current !== epoch) return;
            applySourceManagementSnapshot(snapshot);
            setUpgradeLoading(false);
            handleStartPendingRemoteConnection();
          } catch (cause) {
            if (entryEpochRef.current === epoch) setError(getErrorMessage(cause));
          } finally {
            if (entryEpochRef.current === epoch) setUpgradeLoading(false);
          }
        })();
      },
    } satisfies ComponentProps<typeof RemoteConnectionConnectingStep>,
    directoryStep: {
      directoryPath,
      onDirectoryPathChange: (path) => {
        if (entryEpochRef.current === directoryEpoch) setDirectoryPath(path);
      },
      services: directoryBrowserServices,
      remoteTarget: pendingRemoteTarget,
      sourceServerId: recognizedSourceServerId,
      localWorkspacePath: localWorkspacePath,
      selecting: selectingDirectory,
      onSelect: (path) => {
        void handleSelectDirectory(path);
      },
      onBack: () => {
        void withConfirmedDiscard(handleBackToConnection);
      },
      onCancel: () => {
        void handleCloseRequest();
      },
      onChooseLater: () => {
        // Only temporary attachments to unbound items are released; the Host's device connection is retained independently.
        if (!selectingDirectoryRef.current) closeDialog();
      },
      deviceName: recognizedDeviceName,
      profileName: activeProfileName,
      deviceVersion: recognizedServer?.lastSeenVersion,
      onRenameDevice:
        recognizedSourceServerId && sourceManagement
          ? async (name) => {
              const snapshot = await sourceManagement.renameSource(recognizedSourceServerId, name);
              if (entryEpochRef.current !== directoryEpoch) return;
              applySourceManagementSnapshot(snapshot);
              setRecognizedDeviceName(name);
            }
          : undefined,
      quickOpenPaths: quickOpenDirectoryData.paths,
      quickOpenEntries: quickOpenDirectoryData.entries,
    } satisfies ComponentProps<typeof RemoteConnectionDirectoryStep>,
  };
}
