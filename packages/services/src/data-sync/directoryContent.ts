import { createHash } from "node:crypto";
import { lstat, readFile, readdir, readlink } from "node:fs/promises";
import { dirname, isAbsolute, join, posix, relative, sep } from "node:path";
import type { DataSyncItemSignature } from "@pixcode/shared";

export interface DirectoryContentScan extends DataSyncItemSignature {
  /** There is a soft link inside the directory (not followed). */
  containsSymlink: boolean;
}

interface DirectoryContentEntry {
  relativePath: string;
  kind: "file" | "directory" | "symlink";
  absolutePath: string;
  size: number;
}

export interface DirectoryContentOptions {
  /** Excluded top-level entry names (e.g. `data/` for inline plugins), signatures, hashes and exports remain the same caliber. */
  excludeTopLevel?: readonly string[];
}

/** `path` is strictly within `root` (excluding root itself). */
export function isPathWithin(root: string, path: string): boolean {
  const relativePath = relative(root, path);
  return (
    relativePath !== "" &&
    relativePath !== ".." &&
    !relativePath.startsWith(`..${sep}`) &&
    !isAbsolute(relativePath)
  );
}

/** `path` itself or one of its superior directories within `root` is a soft link. */
export async function hasSymlinkWithin(root: string, path: string): Promise<boolean> {
  let current = path;
  while (isPathWithin(root, current)) {
    if ((await lstat(current)).isSymbolicLink()) return true;
    current = dirname(current);
  }
  return false;
}

/**
 * Press lstat to list directory contents recursively, without following internal soft links. The top-level directory itself is retrieved by the caller from realpath first.
 * The results are sorted by relative paths for signatures and hashes to share, ensuring that the traversal order is consistent at both ends.
 */
async function listDirectoryContent(
  rootPath: string,
  options: DirectoryContentOptions = {},
): Promise<DirectoryContentEntry[]> {
  const excluded = new Set(options.excludeTopLevel ?? []);
  const entries: DirectoryContentEntry[] = [];
  const stack: Array<{ absolutePath: string; relativePath: string }> = [
    { absolutePath: rootPath, relativePath: "" },
  ];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;
    const children = await readdir(current.absolutePath, { withFileTypes: true });
    for (const child of children) {
      if (!current.relativePath && excluded.has(child.name)) continue;
      const absolutePath = join(current.absolutePath, child.name);
      const relativePath = current.relativePath
        ? posix.join(current.relativePath, child.name)
        : child.name;
      if (child.isSymbolicLink()) {
        entries.push({ relativePath, kind: "symlink", absolutePath, size: 0 });
      } else if (child.isDirectory()) {
        entries.push({ relativePath, kind: "directory", absolutePath, size: 0 });
        stack.push({ absolutePath, relativePath });
      } else if (child.isFile()) {
        const stat = await lstat(absolutePath);
        entries.push({ relativePath, kind: "file", absolutePath, size: stat.size });
      }
    }
  }
  return entries.sort((left, right) =>
    left.relativePath < right.relativePath ? -1 : left.relativePath > right.relativePath ? 1 : 0,
  );
}

/** Lightweight signature: number of files + total bytes, while reporting internal soft links. */
export async function scanDirectoryContent(
  rootPath: string,
  options?: DirectoryContentOptions,
): Promise<DirectoryContentScan> {
  const entries = await listDirectoryContent(rootPath, options);
  let fileCount = 0;
  let totalBytes = 0;
  let containsSymlink = false;
  for (const entry of entries) {
    if (entry.kind === "file") {
      fileCount += 1;
      totalBytes += entry.size;
    } else if (entry.kind === "symlink") {
      containsSymlink = true;
    }
  }
  return { fileCount, totalBytes, containsSymlink };
}

/**
 * Directory content hash: recursively calculated based on "relative path + bytes", regardless of mtime and permissions.
 * Both ends perform calculations on their own end, and only the hash string is transmitted over the network.
 */
export async function hashDirectoryContent(
  rootPath: string,
  options?: DirectoryContentOptions,
): Promise<string> {
  const hash = createHash("sha256");
  for (const entry of await listDirectoryContent(rootPath, options)) {
    hash.update(`${entry.kind}\0${entry.relativePath}\0`);
    if (entry.kind === "file") {
      const content = await readFile(entry.absolutePath);
      hash.update(`${content.length}\0`);
      hash.update(content);
    } else if (entry.kind === "symlink") {
      hash.update(await readlink(entry.absolutePath));
    }
    hash.update("\0");
  }
  return hash.digest("hex");
}
