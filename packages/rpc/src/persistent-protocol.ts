/**
 * PersistentProtocol — reliability layer (split from protocol.ts to keep file size within limits).
 *
 * Layered on top of SocketProtocol:
 * - Message ACK mechanism
 * - Heartbeat keep-alive (keepAlive)
 * - Unacknowledged message replay on reconnect (bounded by byte limit + time grace window)
 * - Congestion signals: unacknowledgedBytes watermark + onSaturated/onDrained
 *   (the only frame-level addition to the event layer; the event layer pauses drain accordingly,
 *   while drops/downgrades always happen at the channel layer before entering rpc — accepted
 *   send() frames are never dropped)
 *
 * Key: the Channel RPC layer is completely unaware of PersistentProtocol;
 * it only sees the IMessagePassingProtocol interface.
 */

import { VSBuffer } from "./buffer.js";
import { Emitter, DisposableStore } from "./foundation.js";
import {
  ChunkStream,
  HEADER_SIZE,
  ProtocolMessage,
  ProtocolMessageType,
  writeProtocolMessage,
  type ConnectionFlowControl,
  type IMessagePassingProtocol,
  type ISocket,
} from "./protocol.js";

/** Tunable options for PersistentProtocol (v4 channel-layer patch). */
export interface PersistentProtocolOptions {
  /** Unacknowledged byte high watermark: crossing it triggers onSaturated (upper layer pauses drain so coalesce absorbs bursts). */
  saturationHighWaterMarkBytes?: number;
  /** Unacknowledged byte low watermark: dropping back here after saturation triggers onDrained (upper layer resumes drain). */
  saturationLowWaterMarkBytes?: number;
  /** Replay buffer byte cap: exceeding it abandons the protocol session (onClose), and the client falls back to subscribe(base). */
  replayBufferMaxBytes?: number;
  /** Replay buffer time grace window (ms): if the oldest unacknowledged message exceeds this age, abandon the session. */
  replayBufferGraceMs?: number;
}

interface UnackEntry {
  msg: ProtocolMessage;
  queuedAt: number;
}

export class PersistentProtocol implements IMessagePassingProtocol, ConnectionFlowControl {
  private readonly _onMessage = new Emitter<VSBuffer>();
  readonly onMessage = this._onMessage.event;

  private readonly _onClose = new Emitter<void>();
  readonly onClose = this._onClose.event;

  private readonly _onSocketClose = new Emitter<void>();
  readonly onSocketClose = this._onSocketClose.event;

  // Congestion signals: crossing high watermark -> onSaturated; dropping to low watermark -> onDrained.
  private readonly _onSaturated = new Emitter<void>();
  readonly onSaturated = this._onSaturated.event;

  private readonly _onDrained = new Emitter<void>();
  readonly onDrained = this._onDrained.event;

  private socket: ISocket;
  private chunkStream = new ChunkStream();
  private disposables = new DisposableStore();

  // ACK mechanism (bounded queue; entries carry enqueue timestamps for grace-window checks)
  private outgoingMsgId = 0;
  private outgoingUnackMsg: UnackEntry[] = [];
  private incomingAckId = 0;
  private unackBytes = 0;
  private saturated = false;
  private overflowed = false;

  // Heartbeat
  private keepAliveTimer: ReturnType<typeof setInterval> | null = null;
  private readonly KEEP_ALIVE_INTERVAL = 5000; // 5s

  // ACK timeout
  private ackCheckTimer: ReturnType<typeof setInterval> | null = null;
  private readonly ACK_TIMEOUT = 20000; // Disconnect if no ACK for 20s
  private lastAckTime = Date.now();

  // Default watermarks/caps: high watermark 1MiB (~ v4 single-frame cap), low watermark 1/4 of high;
  // replay buffer 8MiB / 45s — abandon session when peer screen-locks or stops ACKing instead of growing heap unboundedly.
  private readonly saturationHighWaterMarkBytes: number;
  private readonly saturationLowWaterMarkBytes: number;
  private readonly replayBufferMaxBytes: number;
  private readonly replayBufferGraceMs: number;

  constructor(socket: ISocket, options: PersistentProtocolOptions = {}) {
    this.saturationHighWaterMarkBytes = options.saturationHighWaterMarkBytes ?? 1024 * 1024;
    this.saturationLowWaterMarkBytes =
      options.saturationLowWaterMarkBytes ?? Math.floor(this.saturationHighWaterMarkBytes / 4);
    this.replayBufferMaxBytes = options.replayBufferMaxBytes ?? 8 * 1024 * 1024;
    this.replayBufferGraceMs = options.replayBufferGraceMs ?? 45_000;
    this.socket = socket;
    this.bindSocket();
    this.startKeepAlive();
    this.startAckCheck();
  }

  /** Current payload bytes unacknowledged by the peer (read-only congestion observation point). */
  get unacknowledgedBytes(): number {
    return this.unackBytes;
  }

  private bindSocket(): void {
    this.disposables.add(
      this.socket.onData((data) => {
        this.chunkStream.acceptChunk(data);
        this.readMessages();
      }),
    );

    this.disposables.add(
      this.socket.onClose(() => {
        this._onSocketClose.fire();
      }),
    );
  }

  send(buffer: VSBuffer): void {
    const msg = new ProtocolMessage(
      ProtocolMessageType.Regular,
      ++this.outgoingMsgId,
      this.incomingAckId,
      buffer,
    );
    this.outgoingUnackMsg.push({ msg, queuedAt: Date.now() });
    this.unackBytes += buffer.byteLength;
    this.writeMessage(msg);
    // Replay buffer byte limit exceeded -> abandon session immediately (synchronous check, no timer wait).
    if (this.unackBytes > this.replayBufferMaxBytes) {
      this.abandonSession();
      return;
    }
    // Crossed high watermark into saturated state (edge-triggered, no duplicate notifications).
    if (!this.saturated && this.unackBytes > this.saturationHighWaterMarkBytes) {
      this.saturated = true;
      this._onSaturated.fire();
    }
  }

  /**
   * Replace the underlying socket on reconnect and replay all unacknowledged messages.
   * This ensures no messages are lost after a Remote-mode disconnect and recovery.
   */
  replaceSocket(newSocket: ISocket): void {
    this.disposables.dispose();
    this.disposables = new DisposableStore();
    this.chunkStream = new ChunkStream();
    this.socket = newSocket;
    this.bindSocket();

    // Replay unacknowledged messages
    for (const entry of this.outgoingUnackMsg) {
      this.writeMessage(entry.msg);
    }
  }

  private writeMessage(msg: ProtocolMessage): void {
    this.socket.write(writeProtocolMessage(msg));
  }

  private readMessages(): void {
    while (true) {
      if (this.chunkStream.byteLength < HEADER_SIZE) {
        break;
      }

      const header = this.chunkStream.peek(HEADER_SIZE);
      if (!header) {
        break;
      }

      const type = header.readUInt8(0) as ProtocolMessageType;
      const id = header.readUInt32BE(1);
      const ack = header.readUInt32BE(5);
      const length = header.readUInt32BE(9);

      const totalFrameLength = HEADER_SIZE + length;
      if (this.chunkStream.byteLength < totalFrameLength) {
        // Both PersistentProtocol and SocketProtocol run on stream transports;
        // wait until the full frame arrives before consuming the header to avoid losing it across fragments.
        break;
      }

      this.chunkStream.skip(HEADER_SIZE);

      let body = VSBuffer.alloc(0);
      if (length > 0) {
        const readBody = this.chunkStream.read(length);
        if (!readBody) {
          throw new Error(
            "PersistentProtocol frame body must not be empty after reading the full frame length",
          );
        }
        body = readBody;
      }

      // Process peer ACK: clear acknowledged entries from the send queue
      this.processAck(ack);

      switch (type) {
        case ProtocolMessageType.Regular:
          this.incomingAckId = id;
          this._onMessage.fire(body);
          break;
        case ProtocolMessageType.Ack:
          // Pure ACK message; only updates acknowledgment number
          break;
        case ProtocolMessageType.KeepAlive:
          // Heartbeat; only updates last active timestamp
          break;
        case ProtocolMessageType.Disconnect:
          this._onClose.fire();
          break;
      }

      this.lastAckTime = Date.now();
    }
  }

  /** Clear acknowledged messages up to the peer's ACK number */
  private processAck(ack: number): void {
    while (this.outgoingUnackMsg.length > 0 && this.outgoingUnackMsg[0].msg.id <= ack) {
      const entry = this.outgoingUnackMsg.shift()!;
      this.unackBytes -= entry.msg.data.byteLength;
    }
    // Dropped back to low watermark after saturation -> onDrained (edge-triggered).
    if (this.saturated && this.unackBytes <= this.saturationLowWaterMarkBytes) {
      this.saturated = false;
      this._onDrained.fire();
    }
  }

  /**
   * Replay buffer exceeded (bytes or grace window): lossless resume is no longer possible
   * for this protocol session; actively disconnect via onClose so the client recovers via subscribe(base).
   */
  private abandonSession(): void {
    if (this.overflowed) {
      return;
    }
    this.overflowed = true;
    this.writeMessage(
      new ProtocolMessage(ProtocolMessageType.Disconnect, 0, this.incomingAckId, VSBuffer.alloc(0)),
    );
    this._onClose.fire();
  }

  private startKeepAlive(): void {
    this.keepAliveTimer = setInterval(() => {
      this.writeMessage(
        new ProtocolMessage(
          ProtocolMessageType.KeepAlive,
          0,
          this.incomingAckId,
          VSBuffer.alloc(0),
        ),
      );
    }, this.KEEP_ALIVE_INTERVAL);
  }

  private startAckCheck(): void {
    this.ackCheckTimer = setInterval(() => {
      if (this.outgoingUnackMsg.length > 0 && Date.now() - this.lastAckTime > this.ACK_TIMEOUT) {
        this._onSocketClose.fire();
      }
      // Oldest unacknowledged message exceeded grace window (peer locked/backgrounded) -> abandon session.
      const oldest = this.outgoingUnackMsg[0];
      if (oldest && Date.now() - oldest.queuedAt > this.replayBufferGraceMs) {
        this.abandonSession();
      }
    }, this.ACK_TIMEOUT);
  }

  async drain(): Promise<void> {
    return this.socket.drain();
  }

  dispose(): void {
    if (this.keepAliveTimer) {
      clearInterval(this.keepAliveTimer);
    }
    if (this.ackCheckTimer) {
      clearInterval(this.ackCheckTimer);
    }
    this.disposables.dispose();
    this._onMessage.dispose();
    this._onClose.dispose();
    this._onSocketClose.dispose();
    this._onSaturated.dispose();
    this._onDrained.dispose();
    this.socket.dispose();
  }
}
