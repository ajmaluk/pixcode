import { execInRemoteContainer } from "#e2e/helpers/remote-docker-target";

const SESSION_DB_DIR = '"$HOME/.pixcode/cli/db"';
const SESSION_DB_FILES = "db.sqlite db.sqlite-wal db.sqlite-shm";

/**
 * Change the CLI session library to a non-SQLite file. The remote resolveWorkspace throws an SQLite error when reading it for the first time after opening it.
 * The same "device online, project read failure" link is used for WAL cross-process lock failure (locking protocol) on WSL1.
 * Only the name of the original file is changed but not the content: the running Agent holds the original inode and is changed back to the original inode during recovery.
 */
export async function breakSessionDatabase(container: string): Promise<void> {
  // Only destroy existing and backupable libraries to avoid leaving unrecoverable faulty files when the original library is missing.
  await execInRemoteContainer(container, [
    "bash",
    "-lc",
    `set -e; cd ${SESSION_DB_DIR}; test -f db.sqlite; for f in ${SESSION_DB_FILES}; do if [ -e "$f" ]; then mv "$f" "$f.e2e-bak"; fi; done; printf 'E2E not a sqlite database' > db.sqlite`,
  ]);
}

export async function restoreSessionDatabase(container: string): Promise<void> {
  // Recovery and after cleanup within the use case will be called repeatedly; only the backup is moved back, and the original library that has been restored or has not been injected cannot be deleted in advance.
  await execInRemoteContainer(container, [
    "bash",
    "-lc",
    `set -e; cd ${SESSION_DB_DIR} 2>/dev/null || exit 0; for f in ${SESSION_DB_FILES}; do if [ -e "$f.e2e-bak" ]; then mv "$f.e2e-bak" "$f"; fi; done`,
  ]);
}
