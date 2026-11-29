import type { Event, IDisposable } from "@pixcode/rpc";
import type { PixCodeProtocolMessage } from "@pixcode/shared";

export type PixCodeProtocolTransportKind = "stdio" | "websocket" | "memory";

export interface PixCodeProtocolTransportClosedEvent {
  code?: number | null;
  signal?: NodeJS.Signals | null;
  reason?: string;
}

export interface PixCodeProtocolTransport extends IDisposable {
  readonly kind: PixCodeProtocolTransportKind;
  readonly onMessage: Event<PixCodeProtocolMessage>;
  readonly onClose: Event<PixCodeProtocolTransportClosedEvent>;
  send(message: PixCodeProtocolMessage): Promise<void>;
  disposeAndWait?(options?: { deadlineAtMs?: number }): Promise<void>;
}
