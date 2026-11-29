import type { FileCopySource } from "@/file-menu/contract.js";

/** The existing fileService satisfies the read contract, and there is no need to add another file status. */
export function fileCopySourceExample(source: FileCopySource): FileCopySource {
  return source;
}
