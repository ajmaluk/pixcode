/** A small tool shared by all categories of data synchronization (implemented for internal use on the Node side and not exported through a public entrance). */

/** Errors are converted into description text that can be written to the import result. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Key-sorted JSON serialization as canonical input for content hashing of JSON class entries (MCP, hooks). */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}
