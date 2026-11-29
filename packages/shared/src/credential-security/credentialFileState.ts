import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";

/** On-disk state for credential directories: source markers, ciphertext prefixes, and container reads. Shared by key selection and auto-reset; contains no keys. */
export const SYSTEM_PREFIX = "enc:v2:";
export const OS_CIPHERTEXT_PREFIX = `${SYSTEM_PREFIX}os:`;
export const ENV_CIPHERTEXT_PREFIX = `${SYSTEM_PREFIX}env:`;
/** Source marker in the same directory as the credential file; contents may only be OS_SOURCE_MARKER and contain no keys. */
export const CREDENTIAL_SOURCE_FILE = "credential-source";
export const OS_SOURCE_MARKER = "os\n";

export async function readOptionalBytes(path: string): Promise<Buffer | null> {
  return await readFile(path).catch((error) => {
    if ((error as { code?: string }).code === "ENOENT") return null;
    throw error;
  });
}

/** All values in the credential container; treated as empty when missing or unparseable (corruption is handled by existing recovery). */
export function recordValues(raw: Buffer | null): string[] {
  let record: unknown;
  try {
    record = JSON.parse(raw?.toString("utf8") || "{}");
  } catch {
    return [];
  }
  if (!record || typeof record !== "object" || Array.isArray(record)) return [];
  return Object.values(record).filter((value): value is string => typeof value === "string");
}

/** Whether the credential directory source is pinned to os; missing marker counts as unpinned, while other read errors are rethrown. */
export async function isOsSourcePinned(filePath: string): Promise<boolean> {
  const marker = await readFile(join(dirname(filePath), CREDENTIAL_SOURCE_FILE), "utf8").catch(
    (error) => {
      if ((error as { code?: string }).code === "ENOENT") return null;
      throw error;
    },
  );
  return marker === OS_SOURCE_MARKER;
}
