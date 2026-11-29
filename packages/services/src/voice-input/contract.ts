import { ServiceChannels } from "@pixcode/shared";
import type { Event } from "@pixcode/rpc";
import { createServiceDescriptor } from "../descriptors.js";

/**
 * Reason for voice input failure (docs/chat/composer-voice-input.md "Server-side failure").
 * The UI only gives prompts according to the classification here and does not perceive the original error code of pixcode-server.
 */
export type VoiceInputErrorCode =
  | "network"
  /** When passing through HTTP proxy, WS is shut down abnormally before started: the error / close frame of the server does not reach the client */
  | "proxy"
  | "unauthorized"
  | "rate_limited"
  | "unavailable"
  | "upstream_timeout"
  | "audio_limit_exceeded"
  | "audio_too_short"
  | "failed";

export type VoiceInputEvent =
  | { attemptId: string; type: "started" }
  /** text is the complete snapshot of this recognition, replace the previous one and do not append it. */
  | { attemptId: string; type: "result"; text: string }
  | { attemptId: string; type: "completed"; text: string }
  | { attemptId: string; type: "error"; code: VoiceInputErrorCode };

/**
 * Desktop native Host's voice input service: apply for an ASR ticket and forward PCM16 audio through WebSocket.
 * There can be only one session at a time; a new start cancels the previous one. Only the desktop base connection is registered to the renderer.
 */
export interface IVoiceInputService {
  readonly onEvent: Event<VoiceInputEvent>;
  /** Return immediately; the connection result is notified through started / error of onEvent */
  start(params: { attemptId: string; language: "zh-CN" | "en-US" }): Promise<void>;
  /** 16kHz mono PCM16LE; audio arriving before started is buffered in sequence */
  sendAudio(params: { attemptId: string; chunk: Uint8Array }): Promise<void>;
  /** End recording and wait for completed */
  finish(params: { attemptId: string }): Promise<void>;
  /** Cancel recognition and no longer emit events for this attempt */
  cancel(params: { attemptId: string }): Promise<void>;
}

export const IVoiceInputService = createServiceDescriptor<IVoiceInputService>(
  ServiceChannels.VoiceInput,
);
