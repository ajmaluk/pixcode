// Symbolic link write protection: Check the parent directory step by step before writing a draft, and refuse to write outside the workspace via symbolic links (ZP-20261110-04).
// Detach from index.ts so that the adapter main file only grows the minimum number of lines for this fix.

import { lstat } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";

export class SymlinkWriteRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SymlinkWriteRefusedError";
  }
}

/**
 * lstat is run level by level from `base` (exclusive) to `target`. If any level is a symbolic link, it will be rejected.
 *
 * Why only `target` is seen: `atomicWrite` only checks the last level, and the parent directory link will be followed outside the project by rename
 * (ZP-20261110-04: The draft directory is linked to the user configuration directory, and the SessionStart command Hook in it is executed immediately after overwriting).
 * There is no need to check below the non-existing level - subsequent mkdir will only create the real directory, and ENOENT / ENOTDIR will return.
 * `base` itself does not verify: the project root accessed via the link is legal.
 */
export async function assertNoSymlinkBetween(base: string, target: string): Promise<void> {
  const rel = relative(base, target);
  if (rel === "" || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new SymlinkWriteRefusedError(`Refusing to write outside symlink-free base: ${target}`);
  }

  let current = base;
  for (const segment of rel.split(sep)) {
    current = join(current, segment);
    let info;
    try {
      info = await lstat(current);
    } catch (error) {
      const code = getNodeErrorCode(error);
      if (code === "ENOENT" || code === "ENOTDIR") return;
      throw error;
    }
    if (info.isSymbolicLink()) {
      throw new SymlinkWriteRefusedError(
        `Refusing to write through symlink: ${current} (under ${base})`,
      );
    }
  }
}

export function getNodeErrorCode(error: unknown): unknown {
  return typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
}
