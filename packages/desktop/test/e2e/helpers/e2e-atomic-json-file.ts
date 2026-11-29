import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

interface E2EFileReplaceOperations {
  rename(from: string, to: string): Promise<void> | void;
  wait(delayMs: number): Promise<void>;
}

interface E2EAtomicJsonFileOperations extends E2EFileReplaceOperations {
  mkdir(path: string): Promise<void> | void;
  remove(path: string, options: { force: true }): Promise<void> | void;
  write(path: string, content: string): Promise<void> | void;
}

const nodeFileOperations: E2EAtomicJsonFileOperations = {
  mkdir: async (path) => {
    await mkdir(path, { recursive: true });
  },
  remove: async (path, options) => {
    await rm(path, options);
  },
  rename,
  wait: (delayMs) => new Promise((resolveWait) => setTimeout(resolveWait, delayMs)),
  write: async (path, content) => {
    await writeFile(path, content, "utf-8");
  },
};

const FILE_REPLACE_RETRY_ATTEMPTS = 20;
const FILE_REPLACE_RETRY_DELAY_MS = 25;
const FILE_REPLACE_ERROR_CODES = new Set(["EBUSY", "EACCES", "EPERM"]);

export async function writeE2EJsonFileAtomically(
  path: string,
  value: unknown,
  operations: E2EAtomicJsonFileOperations = nodeFileOperations,
): Promise<void> {
  await operations.mkdir(dirname(path));
  const temporaryPath = `${path}.${process.pid}.${randomUUID()}.tmp`;

  try {
    // Bug root cause: When the capture server directly truncates and then rewrites JSON, another WDIO worker
    // You may have read half of it. Write the temporary file completely first and then rename it. The reader will only see the complete version.
    await operations.write(temporaryPath, JSON.stringify(value, null, 2));
    // Bug root cause: Windows does not allow rename to overwrite a read handle that is still temporarily held by another worker.
    // capture.json. A failure to synchronize rename will interrupt the replay handler and let the provider socket
    // Permanent pending; here only bounded asynchronous retries are made for Windows file occupation errors to avoid blocking the event loop.
    await replaceE2EFileWithRetry(temporaryPath, path, operations);
  } catch (error) {
    await operations.remove(temporaryPath, { force: true });
    throw error;
  }
}

export async function replaceE2EFileWithRetry(
  temporaryPath: string,
  path: string,
  operations: E2EFileReplaceOperations = nodeFileOperations,
): Promise<void> {
  for (let attempt = 1; attempt <= FILE_REPLACE_RETRY_ATTEMPTS; attempt += 1) {
    try {
      await operations.rename(temporaryPath, path);
      return;
    } catch (error) {
      if (!isE2EFileReplaceConflict(error) || attempt === FILE_REPLACE_RETRY_ATTEMPTS) {
        throw error;
      }
      await operations.wait(FILE_REPLACE_RETRY_DELAY_MS);
    }
  }
}

/** Replacement conflicts caused by Windows file occupancy (EBUSY / EACCES / EPERM). */
export function isE2EFileReplaceConflict(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    FILE_REPLACE_ERROR_CODES.has(error.code)
  );
}
