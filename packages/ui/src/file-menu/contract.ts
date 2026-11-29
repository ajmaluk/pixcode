import type { FileStat } from "@pixcode/shared";

/** The read port of the Host to which the file belongs. The path maintains the semantics of this Host and is not converted to native paths. */
export interface FileCopySource {
  stat(params: { path: string }): Promise<Pick<FileStat, "type" | "size" | "mtimeMs">>;
  readFileRange(params: { path: string; offset: number; length: number }): Promise<Uint8Array>;
}
