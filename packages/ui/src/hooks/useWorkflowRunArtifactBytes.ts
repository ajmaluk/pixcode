import { useEffect, useMemo, useRef, useState } from "react";
import { PROTOCOL_V4_LIMITS } from "@pixcode/shared/pixcode-protocol-v4";
import { logger } from "@/logger.js";
import { useV4Conversation } from "@/v4/V4ConversationContext.js";

/**
 * Bytes reading of content product (`file` / `markdown`).
 *
 * The chunking idiom of `attachmentRead` is taken verbatim: a block is ≤ 512 KiB, and `nextOffset` is null to finish reading.
 * The upper bound of the full amount of memory is `ARTIFACT_CAPS.maxFileBytes` (= 20 MiB, the same level as attachments),
 * Disposable blobs of this magnitude are much simpler than having each viewer do their own range reads - the viewers are all existing leaf components,
 * They want a Blob/ArrayBuffer, not a cursor.
 *
 * ```
 * offset 0 ──read──▶ {dataBase64, mediaType, totalBytes, nextOffset}
 *        ◀────────── Decode it into Uint8Array and stuff it into chunks[]
 *   nextOffset ──read──▶ … until null
 *        ▼
 *   Create a Uint8Array ─▶ Blob ─▶ objectUrl (revoke when uninstalling/changing versions)
 * ```
 */

/** The number of bytes in a block. Use the same constant as the attachment, no other casting - the upper bound on the gateway side is it. */
const CHUNK_BYTES = PROTOCOL_V4_LIMITS.attachmentChunkMaxBytes;

/**
 * How many blocks can be read at most for a product? 20 MiB / 512 KiB = 40 blocks, leaving double the margin when the infinite loop brakes:
 * An implementation that refuses to converge `nextOffset` to null should not lock up the rendering thread.
 */
const MAX_CHUNKS = 96;

interface WorkflowRunArtifactBytesState {
  bytes: Uint8Array<ArrayBuffer> | null;
  blob: Blob | null;
  /** The object URL of the Blob; `<img src>` / used by PdfViewer. Automatically revoke when uninstalling and changing versions. */
  objectUrl: string | null;
  /** The contentType on the journal record (not the one re-sniffed by the store) - the exact match contract dispatched by the renderer. */
  mediaType: string | null;
  totalBytes: number | null;
  loading: boolean;
  error: string | null;
  /**
   * Which version does `bytes` belong to. After changing the version, there is a frame before the effect clears the old state. `version` is the new value and `bytes`
   * It's still an old version; it doesn't matter if the viewer flashes for one frame, but the copy of "Open as file" is only written once, and if you get the wrong byte, it will be wrong forever——
   * Such consumers must check it instead of trusting the "currently rendered version".
   */
  bytesVersion: number | null;
}

function emptyState(): WorkflowRunArtifactBytesState {
  return {
    bytes: null,
    blob: null,
    objectUrl: null,
    mediaType: null,
    totalBytes: null,
    loading: false,
    error: null,
    bytesVersion: null,
  };
}

/** base64 → bytes. `atob` is always present in renderer (Both Electron and browsers are Chromium). */
function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/**
 * bytes → base64. The office viewer only eats `FileBinaryPreview.dataBase64`, so this round trip is necessary.
 *
 * segment (8 KiB) instead of `String.fromCharCode(...bytes)`: the latter would end up at 20 MiB
 * "Maximum call stack size exceeded" blows up - expanded to 20 million arguments.
 */
export function encodeBytesToBase64(bytes: Uint8Array<ArrayBuffer>): string {
  const step = 0x2000;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += step) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + step));
  }
  return btoa(binary);
}

export function useWorkflowRunArtifactBytes(options: {
  sessionId: string;
  runId: string;
  artifactId: string;
  version: number;
  /** When turned off, it will not be read and no object URL will be left (it saves the entire link in the preset billboard and folded state). */
  enabled?: boolean;
}): WorkflowRunArtifactBytesState {
  const { workflowRunArtifactRead } = useV4Conversation();
  const [state, setState] = useState<WorkflowRunArtifactBytesState>(emptyState);
  // Issued object URL: revoke is required when uninstalling and changing versions, otherwise 20 MiB will be missed each time the version is turned over.
  const objectUrlRef = useRef<string | null>(null);

  const { artifactId, runId, sessionId, version } = options;
  const enabled =
    options.enabled !== false &&
    sessionId.length > 0 &&
    runId.length > 0 &&
    artifactId.length > 0 &&
    version > 0;

  useEffect(() => {
    const revokePrevious = () => {
      if (objectUrlRef.current !== null) {
        if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
          URL.revokeObjectURL(objectUrlRef.current);
        }
        objectUrlRef.current = null;
      }
    };
    revokePrevious();
    setState(emptyState());
    if (!enabled) return;

    let alive = true;
    setState((current) => ({ ...current, loading: true }));
    void (async () => {
      try {
        const chunks: Uint8Array<ArrayBuffer>[] = [];
        let offset = 0;
        let mediaType = "application/octet-stream";
        let totalBytes = 0;
        for (let index = 0; index < MAX_CHUNKS; index += 1) {
          const result = await workflowRunArtifactRead({
            sessionId,
            runId,
            artifactId,
            version,
            offset,
            limit: CHUNK_BYTES,
          });
          if (!alive) return;
          mediaType = result.mediaType;
          totalBytes = result.totalBytes;
          chunks.push(decodeBase64(result.dataBase64));
          if (result.nextOffset === null) break;
          offset = result.nextOffset;
        }
        if (!alive) return;
        const size = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
        const bytes = new Uint8Array(size);
        let cursor = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, cursor);
          cursor += chunk.length;
        }
        const blob = new Blob([bytes], { type: mediaType });
        // There is no createObjectURL in jsdom: not being able to get the URL is not an error, it’s just that `<img>` cannot be taken.
        // The two paths Blob / bytes are still open (PdfViewer and office viewers read them).
        const objectUrl =
          typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
            ? URL.createObjectURL(blob)
            : null;
        objectUrlRef.current = objectUrl;
        setState({
          bytes,
          blob,
          objectUrl,
          mediaType,
          totalBytes,
          loading: false,
          error: null,
          bytesVersion: version,
        });
      } catch (caught) {
        if (!alive) return;
        const message = caught instanceof Error ? caught.message : String(caught);
        logger.warn("[workflow-artifacts] Failed to read artifact bytes", {
          artifactId,
          error: message,
          runId,
          sessionId,
          version,
        });
        setState({ ...emptyState(), error: message });
      }
    })();

    return () => {
      alive = false;
      revokePrevious();
    };
  }, [artifactId, enabled, runId, sessionId, version, workflowRunArtifactRead]);

  return useMemo(() => state, [state]);
}
