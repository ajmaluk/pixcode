import type { WorkspaceFileEntry } from "@pixcode/shared";

/**
 * Column encoding and decoding of workspace file entries (worker/cross-process transfer only, zero runtime dependencies).
 * Each line `type\trelativePath` - name is the last segment of relativePath, path consists of
 * The rootPath is spelled back without repeated transmission (370,000 measured 65.7MB → ~25MB).
 * Unix file names can contain \t, \n, and \\, which are escaped when packaging and restored when unpacking.
 *
 * Transmission form selection (performance constraints):
 * - RPC top-level returns bare string: take the framework's String fast path (length prefix + original bytes),
 *   Avoid the escaping overhead of Object's JSON.stringify/parse for large strings containing \t\n (actual measurement: 6-9s);
 * - A single message does not exceed WORKSPACE_FILE_ENTRIES_CHUNK_SIZE (~4MB): large messages are in the renderer
 *   The frame reorganization at the receiving end is a second-level main thread long task (actual measurement: 4.6-6.3s), with block pulling + inter-block yielding
 *   After the event loop, the main thread only processes a small block (~50ms) at any time, and the input never freezes.
 */
const FIELD_SEPARATOR = "\t";
const LINE_SEPARATOR = "\n";

/** Single block target size (number of characters); the caller pulls in blocks according to totalLength. */
export const WORKSPACE_FILE_ENTRIES_CHUNK_SIZE = 4_000_000;

function escapeField(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\t/g, "\\t").replace(/\n/g, "\\n");
}

// Regular escapes can be restored at once (several times faster than character-by-character looping, saving seconds of worker time for 370,000 lines).
const UNESCAPE_PATTERN = /\\(.)/g;

function unescapeField(value: string): string {
  return value.replace(UNESCAPE_PATTERN, (match, char: string) => {
    if (char === "t") {
      return "\t";
    }
    if (char === "n") {
      return "\n";
    }
    return char;
  });
}

export function packWorkspaceFileEntries(entries: WorkspaceFileEntry[]): string {
  const lines: string[] = [];
  for (const entry of entries) {
    lines.push(`${entry.type}${FIELD_SEPARATOR}${escapeField(entry.relativePath)}`);
  }
  return lines.join(LINE_SEPARATOR);
}

/**
 * Unpack and spell back the complete entries: name takes the last segment of relativePath, and path is spelled out by rootPath
 * (The rootPath is compatible whether it ends with a delimiter or not; use \ under Windows and / for the rest).
 */
export function unpackWorkspaceFileEntries(packed: string, rootPath: string): WorkspaceFileEntry[] {
  if (packed.length === 0) {
    return [];
  }
  const separator = rootPath.includes("\\") ? "\\" : "/";
  const prefix =
    rootPath.endsWith("/") || rootPath.endsWith("\\") ? rootPath : `${rootPath}${separator}`;
  const lines = packed.split(LINE_SEPARATOR);
  const entries: WorkspaceFileEntry[] = [];
  for (const line of lines) {
    if (!line) {
      continue;
    }
    const tabAt = line.indexOf(FIELD_SEPARATOR);
    if (tabAt === -1) {
      continue;
    }
    const relativePath = unescapeField(line.slice(tabAt + 1));
    const lastSlash = relativePath.lastIndexOf("/");
    // Under Windows root, the delimiter of posix relative path is also changed back to \, keeping it consistent with node:path.join.
    const pathPart = separator === "/" ? relativePath : relativePath.split("/").join("\\");
    entries.push({
      name: lastSlash === -1 ? relativePath : relativePath.slice(lastSlash + 1),
      path: `${prefix}${pathPart}`,
      relativePath,
      type: line.slice(0, tabAt) === "directory" ? "directory" : "file",
    });
  }
  return entries;
}
