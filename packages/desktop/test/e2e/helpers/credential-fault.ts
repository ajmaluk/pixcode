import { readFile } from "node:fs/promises";
import { atomicWritePrivateTextFile, withFileLock } from "@pixcode/shared/node";

/** The connection process also saves credentials during a failure; these new values ​​cannot be overwritten with a full-file snapshot taken before the test started. */
export async function withCredentialFault<T>(
  file: string,
  key: string,
  invalidValue: string,
  operation: () => Promise<T>,
): Promise<T> {
  const previous = await withFileLock(file, async () => {
    const current: Record<string, string> = JSON.parse(await readFile(file, "utf8"));
    const previous = current[key];
    current[key] = invalidValue;
    await atomicWritePrivateTextFile(file, JSON.stringify(current));
    return previous;
  });
  try {
    return await operation();
  } finally {
    await withFileLock(file, async () => {
      const current: Record<string, string> = JSON.parse(await readFile(file, "utf8"));
      if (previous === undefined) delete current[key];
      else current[key] = previous;
      await atomicWritePrivateTextFile(file, JSON.stringify(current));
    });
  }
}
