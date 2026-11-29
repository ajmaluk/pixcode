import type { Dispatch, SetStateAction } from "react";
import type {
  AppSettings,
  BindRemoteWorkspaceSessionContextResult,
  ConnectionProfile,
  IPlatformService,
  RemoteTargetSnapshot,
  RemoteWorkspaceSessionEntry,
} from "@pixcode/shared";
import {
  isCredentialDecryptError,
  REMOTE_WORKSPACE_DIRECTORY_UNAVAILABLE_ERROR_CODE,
  REMOTE_WORKSPACE_DIRECTORY_UNRESPONSIVE_ERROR_CODE,
  stripRemoteTargetSecrets,
} from "@pixcode/shared";
import type { IServiceAccessor } from "@pixcode/services";
import { toast } from "@/components/ui/toast.js";
import {
  buildRemoteWorkspaceSessionMutation,
  createRemoteTargetFromSnapshot,
  resolveRemoteWorkspaceSessionIdentity,
} from "@/lib/remoteWorkspaceHistory.js";
import { logger } from "@/logger.js";
import { shouldShowStandaloneRemoteErrorToast } from "@/lib/remoteConnectionPresentation.js";
import {
  bindRemoteWorkspaceIdentity,
  bindRemoteWorkspacePath,
} from "@/store/remoteWorkspaceSessionStore.js";

type ManualReconnectRemoteWorkspaceParams = {
  sessionEntry: RemoteWorkspaceSessionEntry;
  activateTabByPath: (workspacePath: string, options?: { workspaceIdentity?: string }) => boolean;
  setReconnectingRemoteWorkspaceKeys: Dispatch<SetStateAction<string[]>>;
  loadCredential: IServiceAccessor["credentialService"]["load"];
  getSettings?: IServiceAccessor["settingService"]["get"];
  connectRemoteWorkspaceTarget: (
    target: Parameters<IPlatformService["connectRemote"]>[0],
    requestId?: string,
    context?: Parameters<IPlatformService["connectRemote"]>[2],
  ) => Promise<string>;
  bindRemoteWorkspaceScope: (
    sessionId: string,
    workspacePath: string,
    workspaceIdentity?: string,
    workspacePurpose?: "project" | "conversation",
  ) => Promise<
    Pick<BindRemoteWorkspaceSessionContextResult, "workspacePath" | "workspaceIdentity">
  >;
  disposeRemoteWorkspaceSession: (sessionId: string) => Promise<void>;
  bindRemoteWorkspacePath: typeof bindRemoteWorkspacePath;
  bindRemoteWorkspaceIdentity: typeof bindRemoteWorkspaceIdentity;
  upsertWorkspaceTab: (
    workspacePath: string,
    options?: {
      remoteSessionId?: string;
      remoteTarget?: Parameters<IPlatformService["connectRemote"]>[0];
      workspaceIdentity?: string;
      previousWorkspaceIdentity?: string;
      localWorkspacePath?: string;
      workspacePurpose?: "project" | "conversation";
    },
  ) => void;
  commitRemoteWorkspaceSessionMutation: (
    mutation: ReturnType<typeof buildRemoteWorkspaceSessionMutation>,
  ) => Promise<RemoteWorkspaceSessionEntry>;
  getRemoteSessions: () => RemoteWorkspaceSessionEntry[];
  logger: Pick<typeof logger, "warn">;
  toast: typeof toast;
  shouldKeepReconnectedWorkspace?: (
    context: Pick<RemoteWorkspaceSessionEntry, "workspacePath" | "workspaceIdentity">,
  ) => boolean;
  /** The owner session that is still online on the current tab of the directory; returns undefined if there is none or has expired. */
  readLiveWorkspaceOwner?: (
    context: Pick<RemoteWorkspaceSessionEntry, "workspacePath" | "workspaceIdentity">,
  ) => string | undefined;
  onWorkspaceActivated?: (target: {
    workspacePath: string;
    workspaceIdentity: string;
    restoreSelection?: boolean;
  }) => void;
  formatError?: (error: unknown) => string;
  options?: ReconnectRemoteWorkspaceOptions;
};

export interface SshReconnectCredentials {
  password: string | null;
  privateKeyPassphrase: string | null;
}

export interface ReconnectRemoteWorkspaceOptions {
  /** When the user reconnects in place, the existing credentials are checked first, and the handover wizard is missing; Host admission is automatically restored and retained. */
  requireStoredCredentials?: boolean;
  activateWorkspaceAfterReconnect?: boolean;
  showErrorToast?: boolean;
  requestId?: string;
  throwOnFailure?: boolean;
  recoveryMode?: "automatic" | "manual";
  /** After the shared Host is ready, sibling reuses the initiator credentials to attach and prohibits reading the respective historical credentials again. */
  sshCredentialsOverride?: SshReconnectCredentials;
  /** logical connect has returned, indicating that the shared SSH Host is ready; workspace initialization may still continue or fail. */
  onSshHostReady?: (credentials: SshReconnectCredentials) => void;
}

/**
 * Read the Profile secret; the machine cannot decrypt it and is equivalent to missing, consistent with the rules of Host `SourceServerDirectory`.
 * Bug reason: ~/.pixcode The saved password cannot be decrypted after changing machines/users. Renderer reads the credentials directly and throws decryption errors along the way.
 * Clicking on the project or settings page connection only displays a generic "Connection failed" and cannot reach the existing supplementary credentials branch. Other read errors are thrown as usual.
 */
async function loadUsableProfileCredential(
  loadCredential: IServiceAccessor["credentialService"]["load"],
  key: string,
): Promise<string | null> {
  try {
    return await loadCredential(key);
  } catch (error) {
    if (!isCredentialDecryptError(error)) throw error;
    logger.warn(
      "[RemoteWorkspace] Profile credentials cannot be decrypted on this machine and are treated as missing.",
    );
    return null;
  }
}

export async function loadConnectionProfileCredentials(params: {
  profile: ConnectionProfile;
  loadCredential: IServiceAccessor["credentialService"]["load"];
}): Promise<SshReconnectCredentials | null> {
  if (params.profile.target.kind !== "ssh") return null;
  const target = params.profile.target;
  if (!target.passwordCredentialKey && !target.privateKeyPassphraseCredentialKey) {
    return { password: null, privateKeyPassphrase: null };
  }
  return {
    password: target.passwordCredentialKey
      ? await loadUsableProfileCredential(params.loadCredential, target.passwordCredentialKey)
      : null,
    privateKeyPassphrase: target.privateKeyPassphraseCredentialKey
      ? await loadUsableProfileCredential(
          params.loadCredential,
          target.privateKeyPassphraseCredentialKey,
        )
      : null,
  };
}

function resolveSshReconnectSnapshot(params: {
  sessionEntry: RemoteWorkspaceSessionEntry;
  settings?: Pick<AppSettings, "connectionProfiles" | "sourceServerWorkspaceHistory">;
}): RemoteTargetSnapshot {
  const previous = params.sessionEntry.target;
  if (previous.kind !== "ssh") return previous;
  const history = params.settings?.sourceServerWorkspaceHistory?.find(
    (entry) =>
      entry.workspacePath === params.sessionEntry.workspacePath &&
      entry.workspaceIdentity === params.sessionEntry.workspaceIdentity,
  );
  if (!history) return previous;
  const profile = params.settings?.connectionProfiles?.find(
    (candidate) => candidate.profileId === history.profileId && candidate.target.kind === "ssh",
  );
  if (!profile || profile.target.kind !== "ssh") return previous;
  const target = profile.target;
  // Old history may only have session credentials referenced; only compatible if the same authentication configuration and Profile has no new reference.
  // After changing the private key, the old password/password cannot be brought to the new key, nor can the old password reference be misjudged as still requiring credentials.
  if (
    !target.passwordCredentialKey &&
    !target.privateKeyPassphraseCredentialKey &&
    target.privateKeyPath === previous.privateKeyPath
  ) {
    return {
      ...target,
      passwordCredentialKey: previous.passwordCredentialKey,
      privateKeyPassphraseCredentialKey: previous.privateKeyPassphraseCredentialKey,
    };
  }
  return target;
}

export async function reconnectRemoteWorkspaceHistoryEntry({
  sessionEntry,
  activateTabByPath,
  setReconnectingRemoteWorkspaceKeys,
  loadCredential,
  getSettings,
  connectRemoteWorkspaceTarget,
  bindRemoteWorkspaceScope,
  disposeRemoteWorkspaceSession,
  bindRemoteWorkspacePath,
  bindRemoteWorkspaceIdentity,
  upsertWorkspaceTab,
  commitRemoteWorkspaceSessionMutation,
  getRemoteSessions,
  logger,
  toast,
  shouldKeepReconnectedWorkspace,
  readLiveWorkspaceOwner,
  onWorkspaceActivated,
  formatError,
  options,
}: ManualReconnectRemoteWorkspaceParams): Promise<void> {
  const activateWorkspaceAfterReconnect = options?.activateWorkspaceAfterReconnect ?? true;
  const showErrorToast = options?.showErrorToast ?? true;
  const fallbackWorkspaceIdentity = resolveRemoteWorkspaceSessionIdentity(sessionEntry);
  const reconnectWorkspaceKey = fallbackWorkspaceIdentity?.trim() || sessionEntry.workspacePath;

  setReconnectingRemoteWorkspaceKeys((currentKeys) =>
    currentKeys.includes(reconnectWorkspaceKey)
      ? currentKeys
      : [...currentKeys, reconnectWorkspaceKey],
  );

  let reconnectTarget = createRemoteTargetFromSnapshot(sessionEntry.target, {
    password: null,
    privateKeyPassphrase: null,
    token: null,
  });
  let resolvedWorkspacePath = sessionEntry.workspacePath;
  let resolvedWorkspaceIdentity = fallbackWorkspaceIdentity;
  try {
    const settings = getSettings ? await getSettings() : undefined;
    // Root cause: The original project reconnected only to obtain the new credentials of the Profile, but continued to use the old address of the session.
    // After editing the line, it will be connected back to the old port and registered as the second Profile by the Host. The target and credentials must come from the same configuration.
    const targetSnapshot = resolveSshReconnectSnapshot({ sessionEntry, settings });
    const sshCredentials = options?.sshCredentialsOverride ?? {
      password:
        targetSnapshot.kind === "ssh" && targetSnapshot.passwordCredentialKey
          ? await loadUsableProfileCredential(loadCredential, targetSnapshot.passwordCredentialKey)
          : null,
      privateKeyPassphrase:
        targetSnapshot.kind === "ssh" && targetSnapshot.privateKeyPassphraseCredentialKey
          ? await loadUsableProfileCredential(
              loadCredential,
              targetSnapshot.privateKeyPassphraseCredentialKey,
            )
          : null,
    };
    const token =
      sessionEntry.target.kind === "server" && sessionEntry.target.tokenCredentialKey
        ? await loadCredential(sessionEntry.target.tokenCredentialKey)
        : null;
    reconnectTarget = createRemoteTargetFromSnapshot(targetSnapshot, {
      ...sshCredentials,
      token,
    });
    if (options?.requireStoredCredentials && reconnectTarget.kind === "ssh") {
      const expectsPassphrase =
        targetSnapshot.kind === "ssh" && targetSnapshot.privateKeyPassphraseCredentialKey;
      if (
        !sshCredentials.password &&
        (!reconnectTarget.privateKeyPath ||
          (expectsPassphrase && !sshCredentials.privateKeyPassphrase))
      ) {
        throw Object.assign(new Error("credentials-required"), { code: "credentials-required" });
      }
    }
    let sessionId: string;
    try {
      sessionId = await connectRemoteWorkspaceTarget(reconnectTarget, options?.requestId, {
        workspacePath: sessionEntry.workspacePath,
        workspaceIdentity: fallbackWorkspaceIdentity,
        connectTrigger: "reconnect",
      });
    } catch (error) {
      // These two structured errors are only issued by the Host's directory admission after the Source has come online. The initiated project was deleted
      // It does not mean that the SSH credentials failed; siblings who reuse the same credentials are released first, and then the failure of the project is recorded according to the original path.
      // Reason for the bug: There was no response (unresponsive) when reading the directory for 30 seconds. It was not released in the past. The SSH group reconnected, so it was determined that the Host
      // Not ready, none of the other items on the same device will be reconnected.
      if (
        reconnectTarget.kind === "ssh" &&
        error &&
        typeof error === "object" &&
        "code" in error &&
        (error.code === REMOTE_WORKSPACE_DIRECTORY_UNAVAILABLE_ERROR_CODE ||
          error.code === REMOTE_WORKSPACE_DIRECTORY_UNRESPONSIVE_ERROR_CODE)
      ) {
        options?.onSshHostReady?.(sshCredentials);
      }
      throw error;
    }
    if (reconnectTarget.kind === "ssh") {
      // Workspace initialization such as Host ready and provider/task must be notified in stages.
      // Sibling can reuse the initiator credential to create attachments from now on, without waiting or re-reading the credential.
      options?.onSshHostReady?.(sshCredentials);
    }
    // Bug reason (3.17.1 user feedback "The device is connected, but the session cannot be opened"): In the past, realpath was first used for the persistence path.
    // When the project root directory is symlink (for example /home/dev/projects/app → /data/projects/app), bind to the target path and you will get
    // Another identity, the following verification cannot find the corresponding tab, and the newly connected session is treated as "removed" and silently recycled.
    // This is true for both automatic hang-back and manual reconnection after the device goes online. The bound workspace takes the path of the first bind as its identity.
    // Reconnection will use the persistent path, which is consistent with the project entry; the bound path will no longer be used as a realpath.
    // Reason for the bug: Renderer used to use the transport target to derive the identity locally, and the remote:server:* bound to the Host
    // Authority identity split. This is consistent with the first connection: first complete the Host bind, and then only consume the returned authoritative scope.
    // This time bind is also the prerequisite for the mobile phone remote control bridge to pass: the bridge compares the main descriptor with the path/identity ternary of the tab.
    // Missing bind or bind lagging behind tab backfill will be rejected by REMOTE_WORKSPACE_IDENTITY_MISMATCH (3.12.0 was unable to connect to the remote project because of this).
    // bind must be located below to preserve the verification: there can be no more await between the verification and upsertWorkspaceTab, otherwise the user is waiting
    // After the tab is removed during ready ACK, the expired verification results will add the workspace back.
    const boundScope = await bindRemoteWorkspaceScope(
      sessionId,
      resolvedWorkspacePath,
      undefined,
      sessionEntry.workspacePurpose ?? "project",
    );
    resolvedWorkspacePath = boundScope.workspacePath;
    resolvedWorkspaceIdentity = boundScope.workspaceIdentity;
    // Bugfix: During manual reconnection, the user may click Reconnect and then immediately remove the remote tab.
    // If the retention verification is not performed again before the database is successfully dropped, the workspace just removed by the user will be added back.
    if (
      shouldKeepReconnectedWorkspace &&
      !shouldKeepReconnectedWorkspace({
        workspacePath: resolvedWorkspacePath,
        workspaceIdentity: resolvedWorkspaceIdentity,
      })
    ) {
      logger.warn(
        "[Root] The remote workspace has been removed during the reconnection process, skip recovery and recycle the session",
        {
          workspacePath: resolvedWorkspacePath,
        },
      );
      await disposeRemoteWorkspaceSession(sessionId);
      return;
    }
    // Bug reason: The portal only checks whether the tab already has an owner before launching; while waiting for connection and Provisioning, the sidebar navigation may have been
    // Write another session to the same directory, where the tab is directly overwritten, and the replaced session will not be recycled. Review according to the same rules before writing:
    // When there is an online owner, the connection is given up and recycled, which is consistent with the reuse rules of the project's open path.
    const liveOwner = readLiveWorkspaceOwner?.({
      workspacePath: resolvedWorkspacePath,
      workspaceIdentity: resolvedWorkspaceIdentity,
    });
    if (liveOwner && liveOwner !== sessionId) {
      logger.warn(
        "[Root] The remote workspace has an online owner during the reconnection process, so give up and recycle the session.",
        {
          workspacePath: resolvedWorkspacePath,
          sessionId,
          liveOwner,
        },
      );
      await disposeRemoteWorkspaceSession(sessionId);
      return;
    }
    bindRemoteWorkspacePath(resolvedWorkspacePath, sessionId);
    bindRemoteWorkspaceIdentity(resolvedWorkspaceIdentity, sessionId);
    upsertWorkspaceTab(resolvedWorkspacePath, {
      remoteSessionId: sessionId,
      remoteTarget: stripRemoteTargetSecrets(reconnectTarget),
      workspaceIdentity: resolvedWorkspaceIdentity,
      ...(fallbackWorkspaceIdentity !== resolvedWorkspaceIdentity
        ? { previousWorkspaceIdentity: fallbackWorkspaceIdentity }
        : {}),
      localWorkspacePath: sessionEntry.localWorkspacePath,
      workspacePurpose: sessionEntry.workspacePurpose,
    });
    if (activateWorkspaceAfterReconnect) {
      // In the past, sidebar reconnection would first activate the disconnected tab with only identity and no remoteSessionId.
      // The conversation provider returned null due to remote-waiting, resulting in a black screen on the right side during the connection.
      // You must first bind services and silently backfill the tab's session metadata, and then activate the tab and draft at once.
      const activated = activateTabByPath(resolvedWorkspacePath, {
        workspaceIdentity: resolvedWorkspaceIdentity,
      });
      if (activated) {
        onWorkspaceActivated?.({
          workspacePath: resolvedWorkspacePath,
          workspaceIdentity: resolvedWorkspaceIdentity,
          restoreSelection: true,
        });
      }
    }
    await commitRemoteWorkspaceSessionMutation(
      buildRemoteWorkspaceSessionMutation({
        remoteSessions: getRemoteSessions(),
        workspacePath: resolvedWorkspacePath,
        localWorkspacePath: sessionEntry.localWorkspacePath,
        workspaceIdentity: resolvedWorkspaceIdentity,
        target: reconnectTarget,
        workspacePurpose: sessionEntry.workspacePurpose,
        lastConnectionStatus: "connected",
        touchOpenedAt: true,
      }),
    );
  } catch (error) {
    const message =
      formatError?.(error) ?? (error instanceof Error ? error.message : String(error));
    logger.warn("[Root] Manual reconnection to remote workspace failed", {
      workspacePath: resolvedWorkspacePath,
      error: message,
    });
    const reasonCode =
      error &&
      typeof error === "object" &&
      "code" in error &&
      typeof error.code === "string" &&
      error.code.trim()
        ? error.code
        : "remote-connection-unknown";
    // Bug reason: In the past, only localized copy was saved in the failure record. The waiting point (requires installation, etc.) is also written as failure. The original project handover cannot distinguish between the two categories.
    // Old tabs whose lines are not recognized can only be reconnected. After normal failure, every click will silently redial and the wizard cannot be opened. The error code is placed with the copy.
    // CR-01: The new exception may not have a valid code; write a general failure code to avoid being regarded as an old record without a code and dialing repeatedly.
    await commitRemoteWorkspaceSessionMutation(
      buildRemoteWorkspaceSessionMutation({
        remoteSessions: getRemoteSessions(),
        workspacePath: resolvedWorkspacePath,
        workspaceIdentity: resolvedWorkspaceIdentity,
        target: reconnectTarget,
        lastConnectionStatus: "failed",
        lastConnectionError: message,
        lastConnectionErrorCode: reasonCode,
        touchOpenedAt: false,
      }),
    );
    // The failure fact is only written back here; the manual portal decides whether to hand over the unique wizard after receiving the structured exception.
    if (showErrorToast && shouldShowStandaloneRemoteErrorToast(reasonCode)) {
      toast(message);
    }
    if (options?.throwOnFailure) {
      // The reconnect button on the desktop needs to swallow exceptions and provide feedback through toast/status drop.
      // However, web remote control on the mobile phone uses RPC semantics, and the failure must be clearly returned to the mobile phone.
      throw error;
    }
  } finally {
    setReconnectingRemoteWorkspaceKeys((currentKeys) =>
      currentKeys.filter((key) => key !== reconnectWorkspaceKey),
    );
  }
}
