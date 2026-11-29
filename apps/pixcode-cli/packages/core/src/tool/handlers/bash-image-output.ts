import { readFile, stat } from "node:fs/promises";
import {
  READ_IMAGE_MAX_DIMENSION,
  detectImageMediaType,
  parseImageDataUrl,
  type TraceContext,
} from "@pixcode/contracts";
import type { ToolExecutionContext } from "../types.js";
import { stripClaudeCodeHintLines } from "./bash-semantics.js";

const MAX_IMAGE_FILE_BYTES = 20 * 1024 * 1024;
// RIFF header: 4 bytes "RIFF" + 4 bytes little endian length. The length field records the total length of the file minus these 8 bytes.
const RIFF_SIZE_OFFSET = 4;
const RIFF_HEADER_BYTES = 8;

export interface BashImageSource {
  artifactPath?: string;
  artifactSize?: number;
  inline: string;
}

export async function prepareBashImageOutput(
  stdout: BashImageSource,
  context: ToolExecutionContext,
): Promise<{ stdout: string } | undefined> {
  const source = stripClaudeCodeHintLines(await readBashImageSource(stdout));
  const parsed = parseImageDataUrl(source);
  // The declared type must first be consistent with magic bytes for two reasons: the resize adapter transparently transmits WebP as it is without decoding;
  // For other formats, decode by content, but return the original bytes according to the declared type. Without checking, any byte is declared as image/webp,
  // Or images with the wrong type (such as PNG marked as JPEG) will be sent to the provider with the wrong type.
  if (!parsed || detectImageMediaType(parsed.data) !== parsed.mediaType) return undefined;
  // WebP does not decode, and the truncated WebP header can pass the previous step intact; truncation can only be found using the total file length declared in the RIFF header.
  if (parsed.mediaType === "image/webp" && isTruncatedRiff(parsed.data)) return undefined;
  if (!context.imageProcessorPort) return { stdout: parsed.dataUrl };

  try {
    const resized = await context.imageProcessorPort.resizeToFit(
      {
        data: parsed.data,
        maxDimension: READ_IMAGE_MAX_DIMENSION,
        mediaType: parsed.mediaType,
        trace: createToolTrace(context),
      },
      { signal: context.abortSignal },
    );
    return {
      stdout: `data:${resized.mediaType};base64,${Buffer.from(resized.data).toString("base64")}`,
    };
  } catch (error) {
    if (context.abortSignal.aborted) throw error;
    // Any resize failure reverts to text. It turns out that after decoding failure, only magic bytes are used to release: truncated or damaged pictures.
    // If the header is intact, it will be sent as an image block. After the provider rejects it, the bad image will be replayed along with the session history, and all subsequent requests will fail.
    return undefined;
  }
}

async function readBashImageSource(stdout: BashImageSource): Promise<string> {
  if (!stdout.artifactPath) return stdout.inline;

  try {
    const size = stdout.artifactSize ?? (await stat(stdout.artifactPath)).size;
    if (size > MAX_IMAGE_FILE_BYTES) return stdout.inline;
    return await readFile(stdout.artifactPath, "utf8");
  } catch {
    // Image recognition is a provider-visible enhancement; fallback to inline output when artifact temporary file is missing, retaining Bash original results.
    return stdout.inline;
  }
}

// Before calling, magic bytes has been confirmed to be WebP, the data is at least 12 bytes, and the length field can be read safely.
function isTruncatedRiff(data: Uint8Array): boolean {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return data.byteLength < view.getUint32(RIFF_SIZE_OFFSET, true) + RIFF_HEADER_BYTES;
}

function createToolTrace(context: ToolExecutionContext): TraceContext {
  return {
    traceId: context.traceId,
    spanId: context.spanId,
    parentSpanId: context.parentSpanId,
    sessionId: context.sessionId,
    turnId: context.turnId,
    attributes: {
      toolCallId: context.toolCallId,
      toolName: "Bash",
    },
  } as unknown as TraceContext;
}
