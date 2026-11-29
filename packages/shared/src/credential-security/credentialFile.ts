import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { withFileLock } from "../node/privateFilePersistence.js";
import {
  prepareCredentialSecretLocked,
  prepareServerCredentialStorage,
} from "./systemCredentialCipher.js";

/**
 * Process injection: Source Server Core writes the absolute path of its own credential file here when using
 * an isolated store, inherited by Agents spawned by Core. Not user configuration; Desktop never sets it.
 */
export const PIXCODE_CREDENTIALS_FILE_ENV = "PIXCODE_CREDENTIALS_FILE";

const OS_SYSTEM_PREFIX = "enc:v2:os:";
const ENV_SYSTEM_PREFIX = "enc:v2:env:";

/** Reads the process-injected credential file; empty is treated as unset, non-absolute paths fail without resolving against cwd. */
export function readAssignedCredentialsFile(
  env: Readonly<Record<string, string | undefined>>,
): string | undefined {
  const value = env[PIXCODE_CREDENTIALS_FILE_ENV]?.trim();
  if (!value) return undefined;
  if (!isAbsolute(value)) {
    throw new Error(`${PIXCODE_CREDENTIALS_FILE_ENV} must be an absolute file path`);
  }
  return value;
}

interface ServerCredentialFileOptions {
  /** Shared with local Desktop on the same machine: `<dataBaseDir>/.pixcode/v2/credentials.json`. */
  sharedFilePath: string;
  /** Server-owned credential file; existence of its directory means it has switched to its own store and its key is ready. */
  serverFilePath: string;
}

/**
 * Bug reason (review): previously swallowed all stat errors, so an isolated Server hitting `EACCES`/`EIO`
 * or a regular file at that path was treated as "not isolated", causing Core to silently fall back to the
 * shared store and access Desktop's system store entry or throw a misleading credential error. Only `ENOENT`
 * means absent; other errors and non-directories throw to prevent silently switching credential stores.
 */
async function isDirectory(path: string): Promise<boolean> {
  const metadata = await stat(path).catch((error) => {
    if ((error as { code?: string }).code === "ENOENT") return null;
    throw error;
  });
  if (!metadata) return false;
  if (!metadata.isDirectory()) {
    throw Object.assign(new Error(`Server credential path is not a directory: ${path}`), {
      code: "ENOTDIR",
    });
  }
  return true;
}

async function readOptionalText(path: string): Promise<string | null> {
  return await readFile(path, "utf8").catch((error) => {
    if ((error as { code?: string }).code === "ENOENT") return null;
    throw error;
  });
}

/**
 * Core startup read-only check determining which credential file Server uses without creating directories
 * or keys; preparation is handled by the launch command.
 */
export async function resolveServerCredentialFile(
  options: ServerCredentialFileOptions,
): Promise<string> {
  const serverFilePath = resolve(options.serverFilePath);
  return (await isDirectory(dirname(serverFilePath)))
    ? serverFilePath
    : resolve(options.sharedFilePath);
}

/**
 * Bug reason (review): previously created the owned directory, released locks, and then published the key.
 * If interrupted or failing between those steps, a Core started by `serve --daemon` (without prepare args)
 * would pick the keyless owned store, create an OS key and pin the source if the OS store was available, and
 * subsequent prepares would not create a file key. Fix: publish `credential-secret` inside a sibling private
 * temp directory and atomically rename to the owned directory so directory existence and key readiness are atomic.
 * Caller must hold the shared store's `credential file lock -> keyring lock`.
 */
async function publishServerCredentialDir(serverDir: string): Promise<void> {
  const staging = `${serverDir}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  await mkdir(dirname(serverDir), { recursive: true });
  await mkdir(staging, { mode: 0o700 });
  try {
    // Only this process knows the temp directory, so no lock on its credential file is needed.
    await prepareCredentialSecretLocked(join(staging, "credentials.json"));
    await rename(staging, serverDir);
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
}

/**
 * Desktop-initiated prepare command: decides which credential file Server uses, prepares its key, and returns it.
 *
 * Bug reason (ZCT-2120452663971209216): Source Server shares `~/.pixcode/v2/credentials.json` with Desktop
 * on the same machine. Once Desktop pins it to `os`, Server cannot access Desktop's system key: candidate Cores
 * under the legacy Supervisor reject v2 per compatibility rules so online updates fail and roll back, while Cores
 * under the new Supervisor cannot access Desktop's system entry over SSH/background processes.
 * Fix: when the shared store is pinned to `os`, Server switches to its own directory's credential file and
 * `credential-secret` without reading or writing the shared store. Determination and key preparation happen
 * under the same shared locks so Desktop cannot pin the source in between; once created, the owned directory
 * is the single source of truth and never reverts based on later Desktop state.
 */
export async function prepareServerCredentialFile(
  options: ServerCredentialFileOptions & {
    env?: Readonly<Record<string, string | undefined>>;
  },
): Promise<string> {
  const env = options.env ?? process.env;
  const sharedFilePath = resolve(options.sharedFilePath);
  const serverFilePath = resolve(options.serverFilePath);
  const serverDir = dirname(serverFilePath);
  if (!(await isDirectory(serverDir))) {
    const managedSecret = Boolean(
      env.PIXCODE_CREDENTIAL_SECRET || env.PIXCODE_CREDENTIAL_SECRET_FILE,
    );
    // Lock order matches `prepareServerCredentialStorage`: credential file lock -> keyring lock.
    const useServerFile = await withFileLock(sharedFilePath, () =>
      withFileLock(`${sharedFilePath}.keyring`, async () => {
        // When concurrent prepares both see "absent" outside the lock, later arrivals reuse the already-published dir inside the lock.
        if (await isDirectory(serverDir)) return true;
        const pinnedSource = await readOptionalText(
          join(dirname(sharedFilePath), "credential-source"),
        );
        const raw = (await readOptionalText(sharedFilePath)) ?? "";
        // Bug reason (review): explicit keys take precedence over the OS marker, so Server can read `v2:env`
        // entries it wrote in the shared store; switching to an empty owned store would invalidate non-allowlist
        // credentials. Existing v2 in the shared store proves the host runs >=3.18 owner with no legacy candidate v2 rejection, so keep the shared store.
        const readableByManagedSecret = managedSecret && raw.includes(ENV_SYSTEM_PREFIX);
        if (
          (pinnedSource === "os\n" || raw.includes(OS_SYSTEM_PREFIX)) &&
          !readableByManagedSecret
        ) {
          await publishServerCredentialDir(serverDir);
          return true;
        }
        if (!managedSecret) await prepareCredentialSecretLocked(sharedFilePath);
        return false;
      }),
    );
    return useServerFile ? serverFilePath : sharedFilePath;
  }
  await prepareServerCredentialStorage({ filePath: serverFilePath, env });
  return serverFilePath;
}
