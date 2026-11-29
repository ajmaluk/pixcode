import type { IFileService } from "@pixcode/services";
import { WORKSPACE_FILE_ENTRIES_CHUNK_SIZE } from "@pixcode/shared/workspaceFileEntriesCodec";

/**
 * Pull columnar packed strings of workspace file indexes in chunks.
 * The frame reorganization of a single RPC large message (65MB) at the renderer receiving end is a long main thread task of 4.6-6.3s.
 * Input will freeze; chunked (~4MB/chunk) + setTimeout(0) between chunks After giving up the event loop, the main thread will
 * Only a small chunk (~50ms) is processed, and typing events can always jump the queue. The overall time consumption remains the same, but the UI never freezes.
 */
export async function fetchWorkspaceFileEntriesPacked(
  fileService: Pick<IFileService, "listWorkspaceFilesLength" | "listWorkspaceFilesRange">,
  rootPath: string,
): Promise<string> {
  const totalLength = await fileService.listWorkspaceFilesLength({ rootPath });
  let packed = "";
  for (let offset = 0; offset < totalLength; offset += WORKSPACE_FILE_ENTRIES_CHUNK_SIZE) {
    const chunk = await fileService.listWorkspaceFilesRange({
      rootPath,
      offset,
      length: WORKSPACE_FILE_ENTRIES_CHUNK_SIZE,
    });
    packed += chunk;
    // Yield between blocks: Release queued input/rendering tasks before processing the next block.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return packed;
}
