// ============================================================
// Tool Artifact Store Port - large tool result storage boundary
// ============================================================

import type { SessionId, ToolCallId, TurnId } from "./shared.js";
import type { TraceContext } from "../tracing/tracer.js";

export type ToolArtifactRetention = "session" | "project" | "temporary";

export interface ToolArtifactWriteRequest {
  sessionId: SessionId;
  turnId?: TurnId;
  toolCallId: ToolCallId | string;
  toolName: string;
  content: string;
  contentType?: string;
  retention?: ToolArtifactRetention;
  trace?: TraceContext;
}

export interface ToolBinaryArtifactWriteRequest {
  sessionId: SessionId;
  turnId?: TurnId;
  toolCallId: ToolCallId | string;
  toolName: string;
  content: Uint8Array;
  contentType: string;
  extension?: string;
  retention?: ToolArtifactRetention;
  trace?: TraceContext;
}

export interface ToolArtifactWriteResult {
  id: string;
  uri: string;
  path?: string;
  bytes: number;
  contentType: string;
  createdAt: Date;
}

export interface ToolArtifactReadRequest {
  uri: string;
  trace?: TraceContext;
}

export interface ToolArtifactReadResult {
  uri: string;
  content: string;
  contentType: string;
  bytes: number;
  path?: string;
}

/**
 * Binary readback: **raw bytes**, without any text/base64 encoding.
 *
 * {@link ToolArtifactStorePort.readToolResultArtifact}
 * Think of "Push contentType again by file name → the text will be utf8, and the rest will be base64" as the inverse operation of writing the encoding, and
 * The inference table only recognizes txt/md/png/jpg/gif/webp/pdf/bin, `.xlsx` / `.docx` / `.pptx` falls to the default
 * `application/json` is decoded as utf8 - office files are corrupted and unrecoverable when read back. consumer of bytes
 * (v4 chunked query, viewer) requires the bytes themselves, and the encoding is for the model text; the two things are separated into two methods.
 * `contentType` is still inferred from the file name, and is only for callers who lack a better source (the one recorded by dwf in the journal).
 */
export interface ToolBinaryArtifactReadResult {
  uri: string;
  bytes: Uint8Array;
  contentType: string;
  path?: string;
}

export interface ToolArtifactStatRequest {
  uri: string;
  trace?: TraceContext;
}

export interface ToolArtifactStatResult {
  uri: string;
  /** The number of bytes on disk of the artifact file. */
  bytes: number;
  contentType: string;
  path?: string;
  mtimeMs?: number;
  /**
   * When the content is `data:<mime>;base64,<payload>` text, the number of bytes after decoding the payload; other contents are omitted.
   * Upload attachments according to the data URL text. `bytes` is the length of the text (approximately 4/3 of the original file), not the number of bytes in the attachment.
   */
  dataUrlPayloadBytes?: number;
}

export interface ImageAttachmentPathPrimeRequest {
  uri: string;
  bytes: Uint8Array;
  mediaType: string;
}

export interface MediaAttachmentPathPrimeRequest {
  uri: string;
  bytes: Uint8Array;
  mediaType: string;
}

export interface MediaAttachmentPathEnsureRequest {
  uri: string;
  mediaType: string;
}

export type MediaAttachmentPathResult =
  | { status: "ready"; path: string }
  | { status: "unsupported" };

export interface ToolArtifactStorePort {
  writeToolResultArtifact(
    request: ToolArtifactWriteRequest,
    options?: { signal?: AbortSignal },
  ): Promise<ToolArtifactWriteResult>;
  writeToolResultBinaryArtifact?(
    request: ToolBinaryArtifactWriteRequest,
    options?: { signal?: AbortSignal },
  ): Promise<ToolArtifactWriteResult>;
  readToolResultArtifact(
    request: ToolArtifactReadRequest,
    options?: { signal?: AbortSignal },
  ): Promise<ToolArtifactReadResult>;
  /**
   * Raw bytes read back (see {@link ToolBinaryArtifactReadResult}). Optional: with
   * {@link writeToolResultBinaryArtifact} Same as the rule, store implementation without binary capability does not need to be run with;
   * Consumer side `typeof` detection, absence means "this store cannot provide bytes" - the text must not be returned for reading and decoding.
   */
  readToolResultBinaryArtifact?(
    request: ToolArtifactReadRequest,
    options?: { signal?: AbortSignal },
  ): Promise<ToolBinaryArtifactReadResult>;
  statToolResultArtifact?(
    request: ToolArtifactStatRequest,
    options?: { signal?: AbortSignal },
  ): Promise<ToolArtifactStatResult>;
  primeImageAttachmentPath?(
    request: ImageAttachmentPathPrimeRequest,
  ): Promise<MediaAttachmentPathResult>;
  primeMediaAttachmentPath?(
    request: MediaAttachmentPathPrimeRequest,
  ): Promise<MediaAttachmentPathResult>;
  ensureMediaAttachmentPath?(
    request: MediaAttachmentPathEnsureRequest,
  ): Promise<MediaAttachmentPathResult>;
}
