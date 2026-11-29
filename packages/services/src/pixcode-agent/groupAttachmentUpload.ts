import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { PixCodePromptAttachment } from "@pixcode/shared";
import { PROTOCOL_V4_LIMITS, type AttachmentRef } from "@pixcode/shared/pixcode-protocol-v4";
import type {
  IPixCodeAgentService,
  PixCodeAgentSessionTarget,
} from "#src/pixcode-agent/pixcodeAgent.js";

const CHUNK_BYTES = 384 * 1024;
type UploadAgent = Pick<
  IPixCodeAgentService,
  "attachmentBeginV4" | "attachmentChunkV4" | "attachmentCommitV4" | "attachmentAbortV4"
>;

/** The content is stored in the target CLI, and the group queue only saves references; the remote end cannot directly use the desktop temporary path. */
export async function uploadBotGroupAttachments(
  agent: UploadAgent,
  target: PixCodeAgentSessionTarget,
  attachments: readonly PixCodePromptAttachment[],
  signal?: AbortSignal,
): Promise<AttachmentRef[]> {
  const refs: AttachmentRef[] = [];
  for (const attachment of attachments) {
    signal?.throwIfAborted();
    const data =
      attachment.dataBase64 !== undefined
        ? Buffer.from(attachment.dataBase64, "base64")
        : attachment.localPath
          ? await readFile(attachment.localPath, { signal })
          : attachment.kind === "file" && attachment.textContent !== undefined
            ? Buffer.from(attachment.textContent)
            : null;
    if (!data) throw new Error("Attachment content is unavailable");
    if (data.length > PROTOCOL_V4_LIMITS.attachmentMaxBytes)
      throw new Error("Attachment exceeds protocol size limit");
    const common = { ...target, uploadId: randomUUID() };
    const totalChunks = Math.ceil(data.length / CHUNK_BYTES);
    const toRef = (ref: string): AttachmentRef => ({
      ref,
      fileName: attachment.filename,
      mime: attachment.mimeType,
      bytes: data.length,
      ...(attachment.kind === "file" && attachment.sourceKind
        ? { sourceKind: attachment.sourceKind, messageCount: attachment.messageCount }
        : {}),
    });
    try {
      // The confirmation of begin may also be lost; it is cleared by uploadId from the time it is sent, and is marked without waiting for confirmation.
      const begin = await agent.attachmentBeginV4({
        ...common,
        fileName: attachment.filename,
        mime: attachment.mimeType,
        totalBytes: data.length,
        totalChunks,
        checksum: `sha256:${createHash("sha256").update(data).digest("hex")}`,
      });
      signal?.throwIfAborted();
      if (begin.state === "committed") {
        refs.push(toRef(begin.ref));
        continue;
      }
      if (begin.nextChunkIndex > totalChunks) throw new Error("Invalid attachment upload progress");
      for (let index = begin.nextChunkIndex; index < totalChunks; index++) {
        signal?.throwIfAborted();
        const chunk = await agent.attachmentChunkV4({
          ...common,
          chunkIndex: index,
          dataBase64: data
            .subarray(index * CHUNK_BYTES, (index + 1) * CHUNK_BYTES)
            .toString("base64"),
        });
        if (chunk.nextChunkIndex !== index + 1)
          throw new Error("Invalid attachment upload progress");
      }
      // Cancellation may occur during the last chunk; check again before committing to avoid delivering canceled resources.
      signal?.throwIfAborted();
      const committed = await agent.attachmentCommitV4(common);
      signal?.throwIfAborted();
      refs.push(toRef(committed.ref));
    } catch (error) {
      await agent.attachmentAbortV4(common).catch(() => undefined);
      throw error;
    }
  }
  return refs;
}
