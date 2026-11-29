import type {
  WebRemoteControlTerminalTransportState,
  WebRemoteControlTerminalTransportDiagnostic,
  WebRemoteControlTerminalTransportDiagnosticInput,
  WebRemoteControlTerminalTransportOptions,
} from "#src/web-remote-control/contracts/transport.js";
import {
  webSocketDataByteLength,
  parseRelayMessage,
  createFailure,
  isRawTransportCandidate,
  summarizeRelayMessageForTrace,
} from "#src/web-remote-control/adapters/relayMessage.js";
import {
  WebRemoteControlRelayPayloadSerializer,
  type WebRemoteControlPayloadSendResult,
} from "@pixcode/client";
import {
  WEB_REMOTE_CONTROL_RPC_TRANSPORT_LIMITS,
  parseWebRemoteControlAppPayload,
  type WebRemoteControlAppPayload,
  type WebRemoteControlFailure,
} from "@pixcode/shared";
import {
  WEB_REMOTE_CONTROL_V2_HEARTBEAT_ACK_TIMEOUT_MS,
  WebRemoteControlV2ConnectionError,
  WebRemoteControlV2Heartbeat,
  WebRemoteControlV2RetryPolicy,
  WEB_REMOTE_CONTROL_V2_RECONNECT_SPREAD_MS,
  webRemoteControlV2PairState,
  type WebRemoteControlRelayV2OutgoingMessage,
} from "@pixcode/shared/web-remote-relay";

export class WebRemoteControlTerminalTransport {
  private readonly WebSocketCtor: typeof globalThis.WebSocket;
  private socket?: WebSocket;
  private state: WebRemoteControlTerminalTransportState = "idle";
  private intentionallyClosed = false;
  private wasPaired = false;
  private hadPairedSession = false;
  // Spread window shared with desktop, bounded by desktop's 3s mobile disconnect grace; see WebRemoteControlV2RetryPolicy.nextDelay.
  private readonly retry = new WebRemoteControlV2RetryPolicy(Math.random, {
    initialMs: 500,
    maxMs: 10_000,
    jitter: 0.2,
    spreadMs: WEB_REMOTE_CONTROL_V2_RECONNECT_SPREAD_MS,
  });
  private tokenController?: AbortController;
  private handshakeTimer?: ReturnType<typeof setTimeout>;
  private authenticated = false;
  // The most recent socket where matched occurred and not yet revoked by waiting/INTERNAL/close; suspend does not revoke this connection fact.
  private pairedSocket?: WebSocket;
  private readonly heartbeat: WebRemoteControlV2Heartbeat;
  private socketGeneration = 0;
  private lastPairedSocketGeneration = 0;
  private lastPairStatusAckAt = 0;
  private hiddenStartedAt?: number;
  private lastPairStatusDiagnostic?: string;
  private pairedWaiters = new Set<{
    resolve: () => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }>();
  private waitingTimer?: ReturnType<typeof setTimeout>;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private desktopOfflineFailureTimer?: ReturnType<typeof setTimeout>;
  private readonly traceRelayMessages = import.meta.env.DEV;
  private readonly payloadSerializer = new WebRemoteControlRelayPayloadSerializer();

  constructor(private readonly options: WebRemoteControlTerminalTransportOptions) {
    this.WebSocketCtor = options.WebSocketCtor ?? globalThis.WebSocket;
    this.heartbeat = new WebRemoteControlV2Heartbeat(
      () => this.sendPairStatusQuery(),
      () => this.reconnectAfterHeartbeatTimeout(this.retry.nextDelay()),
      {
        intervalMs: options.heartbeatIntervalMs,
        jitterMs: options.heartbeatJitterMs,
        ackTimeoutMs: options.heartbeatAckTimeoutMs,
      },
    );
  }

  start(): void {
    this.intentionallyClosed = false;
    this.wasPaired = false;
    this.hadPairedSession = false;
    this.retry.reset();
    this.lastPairedSocketGeneration = 0;
    this.lastPairStatusAckAt = Date.now();
    this.setState("connecting");
    this.connect();
  }

  private async connect(): Promise<void> {
    if (this.intentionallyClosed || this.state === "suspended") return;
    const generation = ++this.socketGeneration;
    this.tokenController?.abort();
    const controller = new AbortController();
    this.tokenController = controller;
    this.authenticated = false;
    try {
      const token = await this.options.getToken(controller.signal);
      if (controller.signal.aborted || generation !== this.socketGeneration) return;
      const url = new URL(this.options.relayWsUrl);
      url.searchParams.set("token", token);
      if (this.options.deviceMid?.trim()) {
        url.searchParams.set("mid", this.options.deviceMid);
      }
      const socket = new this.WebSocketCtor(url.toString());
      this.socket = socket;
      clearTimeout(this.handshakeTimer);
      this.handshakeTimer = setTimeout(
        () => this.scheduleReconnect(),
        WEB_REMOTE_CONTROL_V2_HEARTBEAT_ACK_TIMEOUT_MS,
      );

      socket.addEventListener("open", () => {
        if (socket !== this.socket) {
          return;
        }
        const negotiatedExtensions = typeof socket.extensions === "string" ? socket.extensions : "";
        // Bugfix: mobile runs under the browser WebSocket API and cannot actively pass perMessageDeflate config.
        // We can only check the standard extensions field to confirm whether the relay negotiated compression, avoiding the assumption that business code can force it.
        this.emitDiagnostic({
          type: "socket-extensions",
          state: this.state,
          perMessageDeflate: negotiatedExtensions.includes("permessage-deflate"),
          ...(negotiatedExtensions ? { extensions: negotiatedExtensions } : {}),
        });
        this.setState("authenticating");
        this.send({
          type: "auth_init",
          device_sid: this.options.deviceSid,
          meta: {
            platform: "web",
            version: this.options.appVersion ?? "web",
            name: "mobile-browser",
          },
          client_ts: Math.floor(Date.now() / 1000),
        });
      });

      socket.addEventListener("message", (event) => {
        if (socket !== this.socket) {
          return;
        }
        void this.handleMessage(event.data, socket);
      });

      socket.addEventListener("error", () => {
        if (socket !== this.socket) {
          return;
        }
        const error = new Error("External relay terminal socket error");
        this.emitDiagnostic({ type: "socket-error", state: this.state });
        this.options.onError(error);
      });

      socket.addEventListener("close", (event) => {
        if (socket !== this.socket) {
          return;
        }
        this.emitDiagnostic({
          type: "socket-close",
          code: event.code,
          reason: event.reason,
          wasClean: event.wasClean,
          wasPaired: this.wasPaired,
          state: this.state,
        });
        this.stopHeartbeat();
        this.clearWaitingTimer();
        if (this.intentionallyClosed) {
          return;
        }
        if (this.state === "suspended") {
          return;
        }
        if (this.hadPairedSession) {
          // Bugfix: mobile browser background resume, network switches, or brief relay jitter close the paired socket.
          // The old logic reloaded the entire page, losing the user's current workspace/task view; reconnect in place instead
          // so upper layers can restore by mobile view state once paired again.
          this.scheduleReconnect();
          return;
        }
        this.scheduleReconnect();
      });
    } catch (error) {
      if (controller.signal.aborted || generation !== this.socketGeneration) return;
      if (error instanceof WebRemoteControlV2ConnectionError && !error.retryable) {
        this.enterTerminalFailure(createFailure(error.reason));
      } else this.scheduleReconnect();
    }
  }

  sendPayload(payload: WebRemoteControlAppPayload): boolean {
    return this.sendPayloadResult(payload).kind === "sent";
  }

  measurePayloadBytes(payload: WebRemoteControlAppPayload): number {
    return this.payloadSerializer.prepare(payload, Math.floor(Date.now() / 1000)).bytes;
  }

  sendPayloadResult(payload: WebRemoteControlAppPayload): WebRemoteControlPayloadSendResult {
    const prepared = this.payloadSerializer.prepare(payload, Math.floor(Date.now() / 1000));
    if (this.payloadSerializer.isOversize(prepared)) {
      return {
        kind: "oversize",
        bytes: prepared.bytes,
        maxBytes: WEB_REMOTE_CONTROL_RPC_TRANSPORT_LIMITS.maxPhysicalFrameBytes,
      };
    }
    // While suspended, only acknowledge received reliable frames to avoid peer 45s deadline misjudgment; new business sends still wait for paired.
    const retainedAck = payload.pixcode_type === "rpc-frame-ack" && this.canContinueRetainedRpc();
    if (this.state !== "paired" && !retainedAck) {
      return { kind: "unavailable" };
    }
    return this.sendSerialized(prepared.message, prepared.json)
      ? { kind: "sent", bytes: prepared.bytes }
      : { kind: "unavailable" };
  }

  suspend(): void {
    if (
      this.state !== "paired" &&
      this.state !== "connecting" &&
      this.state !== "reconnecting" &&
      this.state !== "authenticating" &&
      this.state !== "waiting"
    ) {
      return;
    }
    // Unauthenticated connections have no reusable session; revoke on suspend so late open/ACK cannot start bootstrap in the background.
    if (!this.authenticated) this.closeSocket();
    this.hiddenStartedAt = Date.now();
    this.tokenController?.abort();
    clearTimeout(this.handshakeTimer);
    this.clearReconnectTimer();
    this.stopHeartbeat();
    this.clearWaitingTimer();
    this.setState("suspended");
  }

  async recoverConnection(timeoutMs = 15_000): Promise<void> {
    if (this.intentionallyClosed) throw new Error("Web remote control transport stopped.");
    this.emitDiagnostic({ type: "recover-start", state: this.state });
    this.clearReconnectTimer();
    this.stopHeartbeat();
    this.clearWaitingTimer();
    if (
      this.state === "suspended" &&
      this.wasPaired &&
      this.socket?.readyState === this.WebSocketCtor.OPEN
    ) {
      // Bugfix: hidden/pagehide only means the mobile page was paused, not necessarily that the WebSocket is broken.
      // Probe with a pair_status on the original socket first to avoid forcing disconnect/reconnect on brief backgrounding.
      this.setState("reconnecting");
      if (this.sendPairStatusQuery()) {
        try {
          await this.waitForPaired(this.options.healthCheckTimeoutMs ?? 3_000);
          return;
        } catch {
          // Rebuild the socket after probe timeout; do not fail directly here so slow resume is not misread as desktop disconnect.
        }
      }
    }
    this.retry.reset();
    this.reconnectNow();
    await this.waitForPaired(timeoutMs);
  }

  recoverInBackground(): void {
    if (this.intentionallyClosed || this.state === "paired" || this.state === "kicked") {
      return;
    }
    // Bugfix: resuming mobile after a long time in background may exceed recoverConnection's single wait window.
    // Continue reconnecting in place without switching the current page to an error screen so the user's in-progress draft is not unmounted.
    this.clearReconnectTimer();
    this.clearWaitingTimer();
    this.clearDesktopOfflineFailureTimer();
    this.stopHeartbeat();
    this.reconnectNow();
  }

  dispose(): void {
    this.intentionallyClosed = true;
    this.stopHeartbeat();
    this.clearWaitingTimer();
    this.clearDesktopOfflineFailureTimer();
    this.clearReconnectTimer();
    this.rejectPairedWaiters(new Error("Web remote control transport disposed."));
    this.closeSocket();
    this.setState("idle");
  }

  private async handleMessage(data: unknown, socket: WebSocket): Promise<void> {
    if (
      webSocketDataByteLength(data) > WEB_REMOTE_CONTROL_RPC_TRANSPORT_LIMITS.maxPhysicalFrameBytes
    ) {
      this.options.onRawTransportFault?.("remote.rpcFrame.envelopeTooLarge");
      return;
    }
    const message = await parseRelayMessage(data);
    if (!message || socket !== this.socket || this.intentionallyClosed) {
      return;
    }
    this.logRelayTrace("recv", summarizeRelayMessageForTrace(message));

    switch (message.type) {
      case "auth_ack":
        if (this.state !== "authenticating" || message.device_sid !== this.options.deviceSid)
          return;
        this.authenticated = true;
        clearTimeout(this.handshakeTimer);
        this.retry.acknowledged();
        this.applyPairStatus(message.pair_status);
        break;
      case "pair_status_ack":
        if (!this.authenticated) return;
        if (this.state === "suspended") {
          // Background waiting only revokes raw frame permission; late matched does not revive the page or heartbeat — foreground resume will re-confirm via probe.
          if (message.pair_status === "waiting") this.pairedSocket = undefined;
          return;
        }
        this.applyPairStatus(message.pair_status);
        break;
      case "data":
        if (!this.authenticated) return;
        if (this.state === "paired") {
          this.handleDataPayload(message.payload);
        } else if (this.canContinueRetainedRpc() && isRawTransportCandidate(message.payload)) {
          // Bugfix: dropping rpc-frames on the same valid socket during suspend/original-socket probe caused a sequence gap on the next frame after foreground resume,
          // triggering physicalGap and bridge rebuild. Hand raw frames to the existing adapter to validate identity and order; unaccepted frames do not fall back to app payload.
          this.options.onRawTransportPayload?.(message.payload);
        }
        break;
      case "error":
        this.handleRelayError(message.code, message.message);
        break;
    }
  }

  /** During suspend or original-socket probe, whether the current socket is still the same authenticated, open connection; by default also requires raw frame permission not revoked. */
  private canContinueRetainedRpc(requirePermit = true): boolean {
    return (
      (this.state === "suspended" || this.state === "reconnecting") &&
      this.authenticated &&
      (!requirePermit || this.socket === this.pairedSocket) &&
      this.socket?.readyState === this.WebSocketCtor.OPEN
    );
  }

  private applyPairStatus(status: "waiting" | "matched"): void {
    this.pairedSocket = status === "matched" ? this.socket : undefined;
    this.lastPairStatusAckAt = Date.now();
    this.emitDiagnostic({ type: "pair-status", pairStatus: status, state: this.state });
    if (webRemoteControlV2PairState(status) === "waiting_terminal") {
      if (this.wasPaired) {
        // Bugfix: waiting in pixcode-remote-hub is a valid pairing state indicating the current device is not in the hub,
        // not a terminal WS corruption signal. When downgraded to waiting after pairing, keep the same mobile WS
        // and continue lightweight polling so brief desktop reconnects are not amplified into repeated mobile kicks of old connections.
        this.clearReconnectTimer();
        this.clearWaitingTimer();
        this.clearDesktopOfflineFailureTimer();
        this.setState("waiting");
        this.startHeartbeat();
        return;
      }
      this.setState("waiting");
      this.startHeartbeat();
      this.startWaitingTimer();
      return;
    }
    if (status === "matched") {
      const previousPairedGeneration = this.lastPairedSocketGeneration;
      const sendReadyKind =
        previousPairedGeneration === 0
          ? null
          : previousPairedGeneration === this.socketGeneration
            ? "same-socket"
            : "reconnected-socket";
      this.retry.acknowledged();
      this.clearDesktopOfflineFailureTimer();
      this.clearReconnectTimer();
      this.clearWaitingTimer();
      this.setState("paired");
      this.wasPaired = true;
      this.hadPairedSession = true;
      this.lastPairedSocketGeneration = this.socketGeneration;
      this.startHeartbeat();
      if (sendReadyKind) this.options.onSendReady?.({ kind: sendReadyKind });
      return;
    }
  }

  private handleRelayError(
    code: "AUTH_FAILED" | "DEVICE_OFFLINE" | "KICKED" | "WRONG_PARAM" | "INTERNAL",
    message?: string,
  ): void {
    if (code === "KICKED") {
      const delay = this.retry.kickedDelay();
      if (delay === null) this.enterTerminalFailure(createFailure("session-conflict"));
      else this.scheduleReconnect({ delayMs: delay });
      return;
    }
    if (code === "DEVICE_OFFLINE") {
      // Bugfix: when desktop opens remote control or the relay briefly reconnects, mobile may receive DEVICE_OFFLINE once first.
      // The old logic immediately rendered the "Desktop offline" terminal page even though desktop became paired 1-2s later.
      // Enter a recoverable reconnect window first, and only consider desktop truly offline after the grace period expires without pairing.
      this.recoverFromDeviceOffline(message || code);
      return;
    }
    if (code === "AUTH_FAILED" || code === "WRONG_PARAM") {
      this.enterTerminalFailure(
        createFailure(code === "AUTH_FAILED" ? "device-not-owned" : "invalid-mobile-connection"),
      );
      return;
    }
    if (code === "INTERNAL") {
      if (this.wasPaired && this.canContinueRetainedRpc(false)) {
        // Bugfix: when sending ACK during suspend, if the hub cannot find desktop it only returns INTERNAL. Treating it as an unpaired reconnect would close the socket
        // and clear wasPaired, skipping original-socket probe on foreground resume and hitting the failure page in 30s if desktop is not back. Only revoke permission here.
        // Multiple in-flight ACKs can return consecutive INTERNALs; the first already revoked permission, so do not require permission here or subsequent ones would fall into the unpaired branch.
        this.pairedSocket = undefined;
        this.options.onError(new Error(message || code));
        return;
      }
      if (this.state === "paired" || (this.hadPairedSession && this.state === "waiting")) {
        this.enterWaitingForDeviceAfterRelayError(message || code);
        return;
      }
      // Bugfix: relay may briefly return INTERNAL during rapid desktop/mobile reconnect switching.
      // Most of these errors are recoverable; throwing the failure page directly forces the user to reopen remote control manually — reconnect in place instead.
      this.recoverFromRelayInternal(message || code);
      return;
    }
    this.enterTerminalFailure(createFailure("relay-unavailable", message || code));
  }

  private handleDataPayload(payload: unknown): void {
    if (isRawTransportCandidate(payload) && this.options.onRawTransportPayload?.(payload)) {
      return;
    }
    const parsed = parseWebRemoteControlAppPayload(payload);
    if (!parsed) {
      return;
    }
    this.options.onPayload(parsed);
  }

  private startHeartbeat(): void {
    this.heartbeat.acknowledged();
  }

  private sendPairStatusQuery(): boolean {
    return this.send({
      type: "pair_status_query",
      client_ts: Math.floor(Date.now() / 1000),
    });
  }

  private stopHeartbeat(): void {
    this.heartbeat.stop();
  }

  private startWaitingTimer(): void {
    if (this.waitingTimer) return;
    this.waitingTimer = setTimeout(() => {
      if (this.state !== "waiting") {
        return;
      }
      this.enterTerminalFailure(
        createFailure(
          "desktop-disconnected",
          "Desktop did not match this mobile connection before the waiting timeout.",
        ),
      );
    }, this.options.waitingTimeoutMs ?? 30_000);
  }

  private clearWaitingTimer(): void {
    if (!this.waitingTimer) {
      return;
    }
    clearTimeout(this.waitingTimer);
    this.waitingTimer = undefined;
  }

  private reconnectAfterHeartbeatTimeout(reconnectDelayMs: number): void {
    this.stopHeartbeat();
    this.clearWaitingTimer();
    this.clearReconnectTimer();
    // Bugfix: a paired phone may receive auth_ack: waiting first during recovery.
    // Do not clear wasPaired here, or the next waiting state would be treated as an initial unmatched connection and enter the failure page;
    // preserve the paired semantics so the state machine keeps retrying as a recoverable brief disconnect until matched.
    if (reconnectDelayMs > 0) {
      this.closeSocket();
      this.setState("reconnecting");
      this.lastPairStatusAckAt = Date.now();
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = undefined;
        if (this.intentionallyClosed || this.state === "suspended") {
          return;
        }
        this.connect();
      }, reconnectDelayMs);
      return;
    }
    this.reconnectNow();
  }

  private reconnectNow(): void {
    this.closeSocket();
    this.setState("reconnecting");
    this.lastPairStatusAckAt = Date.now();
    this.connect();
  }

  private scheduleReconnect(options?: { delayMs?: number }): void {
    if (this.intentionallyClosed || this.state === "suspended" || this.reconnectTimer) return;
    // Bugfix: previously INTERNAL/DEVICE_OFFLINE reconnected at 0ms and heartbeat timeout at 0-1s, causing multiple phones to request tokens
    // simultaneously when relay emitted batch errors. Unify on retry.nextDelay() so the first reconnect after connection establishment is randomized within the spread window.
    const delayMs = options?.delayMs ?? this.retry.nextDelay();
    this.closeSocket();
    this.setState("reconnecting");
    this.emitDiagnostic({ type: "recover-scheduled", state: this.state });
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      if (this.intentionallyClosed || this.state === "suspended") {
        return;
      }
      this.wasPaired = false;
      this.closeSocket();
      this.connect();
    }, delayMs);
  }

  private recoverFromRelayInternal(message: string): void {
    this.options.onError(new Error(message));
    this.stopHeartbeat();
    this.clearWaitingTimer();
    this.wasPaired = false;
    this.closeSocket();
    this.scheduleReconnect();
  }

  private recoverFromDeviceOffline(message: string): void {
    this.options.onError(new Error(message));
    this.stopHeartbeat();
    this.clearWaitingTimer();
    this.wasPaired = false;
    if (!this.desktopOfflineFailureTimer) {
      this.desktopOfflineFailureTimer = setTimeout(() => {
        this.desktopOfflineFailureTimer = undefined;
        this.enterTerminalFailure(createFailure("desktop-disconnected", message));
      }, this.options.desktopOfflineGraceMs ?? 15_000);
    }
    this.closeSocket();
    this.scheduleReconnect();
  }

  private enterWaitingForDeviceAfterRelayError(message: string): void {
    this.pairedSocket = undefined;
    // Bugfix: when pixcode-remote-hub forwards data on an authenticated connection and cannot find the device, it only returns INTERNAL
    // without closing the current terminal WS. Keep the mobile WS, downgrade to waiting, and continue polling pair status
    // to avoid amplifying "desktop temporarily absent" into repeated mobile reconnects.
    this.options.onError(new Error(message));
    this.clearWaitingTimer();
    this.clearDesktopOfflineFailureTimer();
    this.clearReconnectTimer();
    this.setState("waiting");
    this.startHeartbeat();
  }

  private clearDesktopOfflineFailureTimer(): void {
    if (!this.desktopOfflineFailureTimer) {
      return;
    }
    clearTimeout(this.desktopOfflineFailureTimer);
    this.desktopOfflineFailureTimer = undefined;
  }

  private clearReconnectTimer(): void {
    if (!this.reconnectTimer) {
      return;
    }
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
  }

  private waitForPaired(timeoutMs = 15_000): Promise<void> {
    if (this.state === "paired") {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const waiter = {
        resolve,
        reject,
        timer: setTimeout(() => {
          this.pairedWaiters.delete(waiter);
          reject(new Error("Web remote control relay did not recover before timeout."));
        }, timeoutMs),
      };
      this.pairedWaiters.add(waiter);
    });
  }

  private resolvePairedWaiters(): void {
    for (const waiter of this.pairedWaiters) {
      clearTimeout(waiter.timer);
      waiter.resolve();
    }
    this.pairedWaiters.clear();
  }

  private rejectPairedWaiters(error: Error): void {
    for (const waiter of this.pairedWaiters) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
    this.pairedWaiters.clear();
  }

  private enterTerminalFailure(failure: WebRemoteControlFailure): void {
    this.intentionallyClosed = true;
    this.stopHeartbeat();
    this.clearWaitingTimer();
    this.clearDesktopOfflineFailureTimer();
    this.clearReconnectTimer();
    this.setState(failure.reason === "session-conflict" ? "kicked" : "error");
    this.rejectPairedWaiters(new Error(failure.message ?? failure.reason));
    this.options.onFailure(failure);
    this.closeSocket();
  }

  private closeSocket(): void {
    this.pairedSocket = undefined;
    // The waiting timer belongs to the old socket; KICKED backoff must not leave a stale timer reference that blocks the new generation from timing.
    this.clearWaitingTimer();
    ++this.socketGeneration;
    this.tokenController?.abort();
    this.tokenController = undefined;
    this.authenticated = false;
    clearTimeout(this.handshakeTimer);
    this.stopHeartbeat();
    const socket = this.socket;
    this.socket = undefined;
    socket?.close();
  }

  private setState(state: WebRemoteControlTerminalTransportState): void {
    if (this.state === state) {
      return;
    }
    const previousState = this.state;
    this.state = state;
    this.emitDiagnostic({
      type: "state-transition",
      previousState,
      state,
    });
    this.options.onStateChange(state);
    if (state === "paired") {
      this.resolvePairedWaiters();
    }
    if (state === "error" || state === "kicked") {
      this.rejectPairedWaiters(new Error(`Web remote control transport entered ${state}.`));
    }
  }

  private send(message: WebRemoteControlRelayV2OutgoingMessage): boolean {
    if (this.socket?.readyState !== this.WebSocketCtor.OPEN) {
      return false;
    }
    const serialized = JSON.stringify(message);
    if (
      new TextEncoder().encode(serialized).byteLength >
      WEB_REMOTE_CONTROL_RPC_TRANSPORT_LIMITS.maxPhysicalFrameBytes
    ) {
      return false;
    }
    return this.sendSerialized(message, serialized);
  }

  private sendSerialized(
    message: WebRemoteControlRelayV2OutgoingMessage | { type: "data"; payload: unknown },
    serialized: string,
  ): boolean {
    if (this.socket?.readyState !== this.WebSocketCtor.OPEN) {
      return false;
    }
    this.logRelayTrace("send", summarizeRelayMessageForTrace(message));
    this.socket.send(serialized);
    return true;
  }

  private logRelayTrace(direction: "send" | "recv", fields: Record<string, unknown>): void {
    if (!this.traceRelayMessages) {
      return;
    }
    // Bugfix: remote control relay message volume is high; printing full payloads in production rapidly inflates logs and exposes sensitive content.
    // Output summary fields only in dev mode, which is sufficient for tracing without polluting production logs.
    console.info("[web-remote-control][relay-message]", {
      direction,
      ...fields,
    });
  }

  private emitDiagnostic(diagnostic: WebRemoteControlTerminalTransportDiagnosticInput): void {
    if (diagnostic.type === "pair-status") {
      const nextPairStatusDiagnostic = `${diagnostic.state}:${diagnostic.pairStatus ?? "unknown"}`;
      if (this.lastPairStatusDiagnostic === nextPairStatusDiagnostic) {
        return;
      }
      this.lastPairStatusDiagnostic = nextPairStatusDiagnostic;
    }
    const visibilityState = typeof document === "undefined" ? "unknown" : document.visibilityState;
    const hiddenDurationMs =
      this.hiddenStartedAt && visibilityState !== "hidden"
        ? Date.now() - this.hiddenStartedAt
        : undefined;
    if (hiddenDurationMs !== undefined) {
      this.hiddenStartedAt = undefined;
    }
    this.options.onDiagnostic?.({
      ...diagnostic,
      timestamp: Date.now(),
      visibilityState,
      online: typeof navigator === "undefined" ? true : navigator.onLine,
      ...(hiddenDurationMs !== undefined ? { hiddenDurationMs } : {}),
    } as WebRemoteControlTerminalTransportDiagnostic);
  }
}
