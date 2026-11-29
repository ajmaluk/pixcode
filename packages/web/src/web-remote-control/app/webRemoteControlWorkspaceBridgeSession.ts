import type {
  WebRemoteControlExternalWorkspaceBridge,
  WebRemoteControlWorkspaceBridge,
} from "@pixcode/shared";
import {
  connectViaProtocol,
  type AcknowledgedWebRemoteControlRelayProtocolAdapter,
} from "@pixcode/client";
import {
  bindRemoteWorkspaceIdentity,
  bindRemoteWorkspacePath,
  getRemoteWorkspaceSession,
  registerRemoteWorkspaceSession,
  unregisterRemoteWorkspaceSession,
  type RemoteWorkspaceSession,
} from "@pixcode/ui/remote-workspace-session-store";

type WebRemoteControlBridgeWithRemoteSession =
  | WebRemoteControlExternalWorkspaceBridge
  | WebRemoteControlWorkspaceBridge;

export interface WebRemoteControlWorkspaceBridgeServiceRegistration {
  dispose: () => void;
}

export function replayWebRemoteControlWorkspaceBridgeFrames(params: {
  activeRelayProtocol?: AcknowledgedWebRemoteControlRelayProtocolAdapter;
  pendingRelayProtocol?: AcknowledgedWebRemoteControlRelayProtocolAdapter;
}): void {
  // While capability verification is incomplete, the new bridge is still pending; replaying only active would leave dropped-frame requests waiting until degradation.
  // Recover pending first so a degraded old active does not block the new bridge; each adapter still deduplicates and enforces deadlines on replay.
  params.pendingRelayProtocol?.replayUnacknowledged();
  if (params.activeRelayProtocol?.isDegraded()) return;
  // same-socket matched may also have only lost the last batch of data/ACK; replay using original sequence deduplication and 45s deadline.
  params.activeRelayProtocol?.replayUnacknowledged();
}

/** Connect the receive path of the pending bridge first; the caller publishes services only after capabilities are verified. */
export async function connectWebRemoteControlWorkspaceBridgeServices(params: {
  relayProtocol: AcknowledgedWebRemoteControlRelayProtocolAdapter;
  windowProjectDirectory: boolean;
  activateTransport(): () => void;
  isCurrent(): boolean;
  signal?: AbortSignal;
}) {
  const superseded = () => new Error("Workspace bridge request was superseded.");
  if (params.signal?.aborted || !params.isCurrent()) {
    params.relayProtocol.dispose();
    throw superseded();
  }
  const releaseTransport = params.activateTransport();
  let interrupt!: (error: Error) => void;
  const interrupted = new Promise<never>((_, reject) => {
    interrupt = reject;
  });
  const onAbort = () => interrupt(superseded());
  params.signal?.addEventListener("abort", onAbort, { once: true });
  const degraded = params.relayProtocol.onDegraded(() =>
    interrupt(new Error("Workspace bridge degraded before directory readiness.")),
  );
  try {
    const services = connectViaProtocol(params.relayProtocol.protocol, {
      windowProjectDirectory: params.windowProjectDirectory,
      signal: params.relayProtocol.signal,
    });
    // Event listeners have no ready ack. Waiting for RPC before connecting frame reception would route replies to the old bridge and hang forever.
    // New navigation or connection termination cancels the wait so late replies cannot revive old services or fall back to the Source directory.
    const capability = services.windowProjectDirectory
      ? services.windowProjectDirectory.changesService.getCapabilities().then((result) => {
          if (result?.version !== 1) throw new Error("window-project-directory.unsupported");
        })
      : Promise.resolve();
    await Promise.race([capability, interrupted]);
    if (!params.isCurrent() || params.signal?.aborted) throw superseded();
    return services;
  } catch (error) {
    releaseTransport();
    params.relayProtocol.dispose();
    throw error;
  } finally {
    params.signal?.removeEventListener("abort", onAbort);
    degraded.dispose();
  }
}

export function registerWebRemoteControlWorkspaceBridgeServices(params: {
  bridge: WebRemoteControlBridgeWithRemoteSession;
  services: RemoteWorkspaceSession["services"];
}): WebRemoteControlWorkspaceBridgeServiceRegistration {
  const { bridge, services } = params;
  if (bridge.kind !== "remote") {
    return { dispose: () => {} };
  }

  // Bugfix: mobile web relay's remote bridge is connected to host, but was not registered in the remote session store.
  // This caused hooks to fail to resolve the session by workspaceIdentity, falling back to the disconnected proxy and throwing PIXCODE_REMOTE_WORKSPACE_DISCONNECTED.
  registerRemoteWorkspaceSession({
    sessionId: bridge.remoteSessionId,
    services,
  });
  bindRemoteWorkspaceIdentity(bridge.workspaceIdentity, bridge.remoteSessionId);
  bindRemoteWorkspacePath(bridge.workspacePath, bridge.remoteSessionId);

  return {
    dispose: () => {
      // Bugfix: mobile hard recovery recreates the bridge for the same SSH session, possibly with the same remoteSessionId.
      // When the old bridge's dispose runs after the new bridge registers, do not clean up by sessionId alone, or it would delete the new services
      // and identity/path mappings, causing hooks to falsely report PIXCODE_REMOTE_WORKSPACE_DISCONNECTED.
      if (getRemoteWorkspaceSession(bridge.remoteSessionId)?.services !== services) {
        return;
      }
      unregisterRemoteWorkspaceSession(bridge.remoteSessionId);
    },
  };
}
