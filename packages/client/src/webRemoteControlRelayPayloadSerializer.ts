import {
  WEB_REMOTE_CONTROL_RPC_TRANSPORT_LIMITS,
  type WebRemoteControlAppPayload,
} from "@pixcode/shared";
import { type WebRemoteControlRelayV2OutgoingData } from "@pixcode/shared/web-remote-relay";

export type WebRemoteControlPayloadSendResult =
  | { kind: "sent"; bytes: number }
  | { kind: "unavailable" }
  | { kind: "oversize"; bytes: number; maxBytes: number };

export interface SerializedWebRemoteControlRelayPayload {
  readonly message: Omit<WebRemoteControlRelayV2OutgoingData, "payload"> & {
    payload: WebRemoteControlAppPayload;
  };
  readonly json: string;
  readonly bytes: number;
}

/**
 * Fixes a single final relay JSON per immutable app payload.
 *
 * Bugfix: the old path called Date.now()/JSON.stringify separately for metering and sending,
 * so replay accounting did not match the actual bytes written to the WebSocket. WeakMap ties
 * cache lifetime to the frame held by the adapter; once cumulative ACK releases the frame,
 * it is garbage-collected without creating a second replay owner.
 */
export class WebRemoteControlRelayPayloadSerializer {
  private readonly cache = new WeakMap<object, SerializedWebRemoteControlRelayPayload>();

  prepare(
    payload: WebRemoteControlAppPayload,
    clientTimestamp = Math.floor(Date.now() / 1000),
  ): SerializedWebRemoteControlRelayPayload {
    const cached = this.cache.get(payload);
    if (cached) return cached;
    const message: Omit<WebRemoteControlRelayV2OutgoingData, "payload"> & {
      payload: WebRemoteControlAppPayload;
    } = {
      type: "data",
      payload,
      client_ts: clientTimestamp,
    };
    const json = JSON.stringify(message);
    const prepared = Object.freeze({
      message,
      json,
      bytes: new TextEncoder().encode(json).byteLength,
    });
    this.cache.set(payload, prepared);
    return prepared;
  }

  isOversize(prepared: SerializedWebRemoteControlRelayPayload): boolean {
    return prepared.bytes > WEB_REMOTE_CONTROL_RPC_TRANSPORT_LIMITS.maxPhysicalFrameBytes;
  }
}
