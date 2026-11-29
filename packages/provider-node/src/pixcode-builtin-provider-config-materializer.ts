import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { atomicWritePrivateTextFile, withFileLock } from "@pixcode/shared/node";
import {
  decodePixCodeBuiltinRelease,
  serializePixCodeBuiltinRelease,
} from "./pixcode-builtin-release.js";

export interface MaterializePixCodeBuiltinProviderConfigOptions {
  readonly environmentConfigRoot: string;
  readonly content: string;
}

/**
 * Materializes the single bundled baseline in the environment directory; upgrades assume old processes exit,
 * so historical hash copies are not retained. Kept separate from downloaded config and shares unified locking
 * and atomic writes so concurrent startups never read half-written JSON.
 */
export async function materializePixCodeBuiltinProviderConfig(
  options: MaterializePixCodeBuiltinProviderConfigOptions,
): Promise<string> {
  const content = `${serializePixCodeBuiltinRelease(
    decodePixCodeBuiltinRelease(JSON.parse(options.content)),
  )}\n`;
  const filePath = join(
    options.environmentConfigRoot,
    "runtime",
    "provider",
    "bundled",
    "pixcode-builtin.json",
  );
  await withFileLock(filePath, async () => {
    if ((await readOptionalFile(filePath)) !== content) {
      await atomicWritePrivateTextFile(filePath, content);
    }
  });
  return filePath;
}

async function readOptionalFile(filePath: string): Promise<string | null> {
  try {
    return await readFile(filePath, "utf8");
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") return null;
    throw error;
  }
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
