import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, rmSync } from "node:fs";
import { access, cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { appendPluginSourceCleanupError, cleanupPluginSourceBestEffort } from "./helpers.js";

export interface ActivateDirectoryAtomicallyInput {
  authorityPath?: string;
  prepare?: (stagedPath: string) => Promise<void>;
  signal?: AbortSignal;
  sourcePath?: string;
  targetPath: string;
}

export interface ReplaceDirectoryAtomicallyInput extends ActivateDirectoryAtomicallyInput {
  sourcePath: string;
}

export interface AtomicDirectoryActivation {
  finalize: () => Promise<void>;
  rollback: () => Promise<void>;
  transactionId: string;
}

interface AtomicTransactionRecordV1 {
  stageName: string;
  version: 1;
}

interface AtomicTransactionRecordV2 {
  authorityPath?: string;
  hadTarget: boolean;
  mode: "coordinated" | "standalone";
  ownerId: string;
  ownerPid: number;
  stageName: string;
  transactionId: string;
  version: 2;
}

type AtomicTransactionRecord = AtomicTransactionRecordV1 | AtomicTransactionRecordV2;

const atomicProcessOwnerId = randomUUID();
const activeAtomicReservations = new Set<string>();
const activeAtomicTargets = new Map<
  string,
  Pick<AtomicTransactionRecordV2, "authorityPath" | "hadTarget" | "mode" | "transactionId">
>();

function getAtomicRecoveryPaths(targetPath: string): {
  backupPath: string;
  transactionPath: string;
} {
  const parent = dirname(targetPath);
  const name = basename(targetPath);
  return {
    backupPath: join(parent, `.${name}.backup`),
    transactionPath: join(parent, `.${name}.transaction.json`),
  };
}

/** Read a full generation of standalone atomic files; recovery cleanup is taken care of by existing write entries, and readers do not preempt transactions. */
export async function readStandaloneAtomicFile(targetPath: string): Promise<string> {
  const { backupPath, transactionPath } = getAtomicRecoveryPaths(targetPath);
  let preferBackup = false;
  try {
    const transaction = JSON.parse(
      await readFile(transactionPath, "utf8"),
    ) as Partial<AtomicTransactionRecordV2>;
    preferBackup =
      transaction.version === 2 &&
      transaction.mode === "standalone" &&
      typeof transaction.ownerId === "string" &&
      Number.isSafeInteger(transaction.ownerPid) &&
      (transaction.ownerPid ?? 0) > 0 &&
      isAtomicTransactionOwnerAlive(transaction as AtomicTransactionRecordV2);
  } catch {
    // When there is no transaction mark, the target is read first; the backup left by the crash can still be used as a missing fallback.
  }
  const first = preferBackup ? backupPath : targetPath;
  const second = preferBackup ? targetPath : backupPath;
  try {
    return await readFile(first, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    // The writer can promote/finalize after a selected path; only reads another complete file if missing.
    return await readFile(second, "utf8");
  }
}

type AtomicGeneration = Pick<
  AtomicTransactionRecordV2,
  "authorityPath" | "hadTarget" | "mode" | "transactionId"
>;

/** Disk facts collected by each of the two read portals. */
interface AtomicTargetFacts {
  /** Active transactions registered by this process, otherwise v2 transaction records on disk. */
  generation?: AtomicGeneration;
  /** The transaction is still held by this process or another surviving process. */
  live: boolean;
  /** The transactionId of the coordinated transaction has been written to the authoritative state. */
  committed: boolean;
  targetExists: boolean;
  backupExists: boolean;
}

interface AtomicTargetDecision {
  /** The current position of the committed generation. */
  read: "target" | "backup";
  /** The target is read, and there are no uncommitted transactions still in progress; only stable targets can be used as execution roots. */
  stable: boolean;
  /** The repair action when no one holds the transaction is only performed by the synchronization recovery entrance. */
  repair: "none" | "restore_backup" | "drop_backup" | "drop_target";
}

/**
 * Determination of atomic transactions: The synchronous recovery portal recoverAtomicTargetSync and the asynchronous read-only portal readAtomicTarget only collect facts before calling here.
 * Repair the first two entries to each write a set of branches. The generation or stability read in the same disk state is different (for example, the writer is still alive,
 * When the authoritative state has been submitted but the target is missing, the synchronous entry returns the target that does not exist, and the asynchronous entry returns backup).
 */
function decideAtomicState(facts: AtomicTargetFacts): AtomicTargetDecision {
  const { generation, live, committed, targetExists, backupExists } = facts;
  const repair = (action: AtomicTargetDecision["repair"]) => (live ? "none" : action);
  if (committed) {
    // The authoritative status has brought this transaction: the target is a new generation; when the target is missing abnormally, a complete backup will be returned.
    if (targetExists || !backupExists)
      return {
        read: "target",
        stable: true,
        repair: repair(backupExists ? "drop_backup" : "none"),
      };
    return { read: "backup", stable: false, repair: repair("restore_backup") };
  }
  if (live || generation?.mode === "coordinated") {
    // Uncommitted: backup is the previous generation; when there is no backup, the target that existed before the transaction started is still the previous generation.
    if (backupExists) return { read: "backup", stable: false, repair: repair("restore_backup") };
    if (generation?.hadTarget || !targetExists)
      return { read: "target", stable: !live, repair: "none" };
    // First installation not yet committed: target is not a committed generation.
    return { read: "backup", stable: false, repair: repair("drop_target") };
  }
  // There are no transactions, v1 records, or unheld standalone transactions: rename itself is the commit point.
  if (targetExists || !backupExists)
    return { read: "target", stable: true, repair: backupExists ? "drop_backup" : "none" };
  return { read: "backup", stable: false, repair: "restore_backup" };
}

/** Asynchronous discovery only selects committed generations; transaction cleanup remains under the install/restore owner. */
export async function readAtomicTarget(targetPath: string): Promise<{
  path: string;
  stable: boolean;
  files: string[];
}> {
  const { backupPath, transactionPath } = getAtomicRecoveryPaths(targetPath);
  const files = [transactionPath];
  const transaction = await readFile(transactionPath, "utf8")
    .then((text) => parseAtomicTransaction(JSON.parse(text)))
    .catch(() => undefined);
  const active = activeAtomicTargets.get(resolve(targetPath));
  const generation = active ?? (transaction?.version === 2 ? transaction : undefined);
  let committed = false;
  if (generation?.mode === "coordinated" && generation.authorityPath) {
    const authority = await readAtomicTarget(generation.authorityPath);
    files.push(generation.authorityPath, ...authority.files);
    committed = await readFile(authority.path, "utf8")
      .then((text) => containsTransaction(JSON.parse(text), generation.transactionId))
      .catch(() => false);
  }
  const decision = decideAtomicState({
    generation,
    live:
      Boolean(active) || (transaction?.version === 2 && isAtomicTransactionOwnerAlive(transaction)),
    committed,
    targetExists: await pathExists(targetPath),
    backupExists: await pathExists(backupPath),
  });
  // backup is a pre-commit read view only and cannot be the execution root in cwd, environment variables, or commands.
  return {
    path: decision.read === "backup" ? backupPath : targetPath,
    stable: decision.stable,
    files,
  };
}

export function recoverAtomicTargetSync(targetPath: string): string {
  const parent = dirname(targetPath);
  const name = basename(targetPath);
  const { backupPath, transactionPath } = getAtomicRecoveryPaths(targetPath);
  const active = activeAtomicTargets.get(resolve(targetPath));

  let transaction: AtomicTransactionRecord | undefined;
  try {
    transaction = parseAtomicTransaction(JSON.parse(readFileSync(transactionPath, "utf8")));
  } catch {
    transaction = undefined;
  }
  const generation = active ?? (transaction?.version === 2 ? transaction : undefined);
  // The marker only indicates that the transaction has started, but cannot prove that the writer has exited. General overview/discovery
  // Reading and restoring a transaction that is still active will take away the rollback backup and even delete the writer's staging.
  const live =
    Boolean(active) || (transaction?.version === 2 && isAtomicTransactionOwnerAlive(transaction));
  const decision = decideAtomicState({
    generation,
    live,
    committed:
      generation?.mode === "coordinated" &&
      typeof generation.authorityPath === "string" &&
      authorityContainsTransactionSync(generation.authorityPath, generation.transactionId),
    targetExists: existsSync(targetPath),
    backupExists: existsSync(backupPath),
  });
  if (live) return decision.read === "backup" ? backupPath : targetPath;

  if (decision.repair === "drop_backup") rmSync(backupPath, { force: true, recursive: true });
  if (decision.repair === "drop_target" || decision.repair === "restore_backup")
    rmSync(targetPath, { force: true, recursive: true });
  if (decision.repair === "restore_backup") renameSync(backupPath, targetPath);
  if (transaction?.stageName.startsWith(`.${name}.stage-`)) {
    rmSync(join(parent, transaction.stageName), { force: true, recursive: true });
  }
  rmSync(transactionPath, { force: true });
  return targetPath;
}

function isAtomicTransactionOwnerAlive(transaction: AtomicTransactionRecordV2): boolean {
  if (transaction.ownerPid === process.pid) {
    return transaction.ownerId === atomicProcessOwnerId;
  }
  try {
    process.kill(transaction.ownerPid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function authorityContainsTransactionSync(authorityPath: string, transactionId: string): boolean {
  const readableAuthorityPath = recoverAtomicTargetSync(authorityPath);
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(readableAuthorityPath, "utf8")) as unknown;
  } catch {
    return false;
  }
  return containsTransaction(value, transactionId);
}

function containsTransaction(value: unknown, transactionId: string): boolean {
  const pending: unknown[] = [value];
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current || typeof current !== "object") continue;
    if (!Array.isArray(current) && "cacheTransactionId" in current) {
      const record = current as { cacheTransactionId?: unknown };
      if (record.cacheTransactionId === transactionId) return true;
    }
    pending.push(...(Array.isArray(current) ? current : Object.values(current)));
  }
  return false;
}

async function writeAtomicTransaction(
  targetPath: string,
  stagePath: string,
  input: Pick<AtomicTransactionRecordV2, "authorityPath" | "hadTarget" | "mode" | "transactionId">,
): Promise<void> {
  const { transactionPath } = getAtomicRecoveryPaths(targetPath);
  const record: AtomicTransactionRecordV2 = {
    ...(input.authorityPath ? { authorityPath: resolve(input.authorityPath) } : {}),
    hadTarget: input.hadTarget,
    mode: input.mode,
    ownerId: atomicProcessOwnerId,
    ownerPid: process.pid,
    stageName: basename(stagePath),
    transactionId: input.transactionId,
    version: 2,
  };
  try {
    // in-process reservation Unable to overwrite CLI/Desktop Wait for multiple processes writer.
    // The marker must be created exclusively to prevent a second process from overwriting the owner and rollback snapshots of still-lived transactions.
    await writeFile(transactionPath, `${JSON.stringify(record)}\n`, {
      encoding: "utf8",
      flag: "wx",
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error(`Atomic directory activation is already active: ${targetPath}`, {
        cause: error,
      });
    }
    throw error;
  }
}

export async function replaceDirectoryAtomically(
  input: ReplaceDirectoryAtomicallyInput,
): Promise<void> {
  const activation = await activateDirectoryAtomically(input);
  await activation.finalize();
}

export async function activateDirectoryAtomically(
  input: ActivateDirectoryAtomicallyInput,
): Promise<AtomicDirectoryActivation> {
  throwIfAborted(input.signal);
  const parent = dirname(input.targetPath);
  const name = basename(input.targetPath);
  await mkdir(parent, { recursive: true });
  recoverAtomicTargetSync(input.targetPath);
  const stagingContainer = await mkdtemp(join(parent, `.${name}.stage-`));
  const stagedPath = join(stagingContainer, "content");
  const { backupPath, transactionPath } = getAtomicRecoveryPaths(input.targetPath);
  const targetKey = resolve(input.targetPath);
  const transactionId = randomUUID();
  let targetMoved = false;
  let committed = false;
  let transactionWritten = false;
  let ownershipActive = false;
  let reservationActive = false;

  try {
    // Fixed backup/marker only supporting single writer. Allow second activation
    // Overwrite the memory owner and delete the first transaction's marker on failed cleanup, eventually causing rollback to lose the snapshot.
    if (activeAtomicReservations.has(targetKey) || activeAtomicTargets.has(targetKey)) {
      throw new Error(`Atomic directory activation is already active: ${input.targetPath}`);
    }
    activeAtomicReservations.add(targetKey);
    reservationActive = true;
    // The URL/settings marketplace only has a standardized manifest and no copyable source tree;
    // It is still necessary to reuse the same set of authority generation and rollback, and cannot return to directly overwriting the active file.
    if (input.sourcePath) {
      await cp(input.sourcePath, stagedPath, { force: true, recursive: true });
    } else {
      await mkdir(stagedPath, { recursive: true });
    }
    await input.prepare?.(stagedPath);
    throwIfAborted(input.signal);

    // The old process first rm target and then cp. Failure or cancellation of copying after downloading will delete the last available cache.
    // Enter the submission point after staging is fully prepared; after the submission point, the rename/status placement is completed, and no cancellation will be responded to.
    const hadTarget = await pathExists(input.targetPath);
    activeAtomicTargets.set(targetKey, {
      ...(input.authorityPath ? { authorityPath: resolve(input.authorityPath) } : {}),
      hadTarget,
      mode: input.authorityPath ? "coordinated" : "standalone",
      transactionId,
    });
    ownershipActive = true;
    await writeAtomicTransaction(input.targetPath, stagingContainer, {
      ...(input.authorityPath ? { authorityPath: input.authorityPath } : {}),
      hadTarget,
      mode: input.authorityPath ? "coordinated" : "standalone",
      transactionId,
    });
    transactionWritten = true;
    if (hadTarget) {
      await rename(input.targetPath, backupPath);
      targetMoved = true;
    }
    try {
      await rename(stagedPath, input.targetPath);
      committed = true;
    } catch (error) {
      if (targetMoved && !(await pathExists(input.targetPath))) {
        try {
          await rename(backupPath, input.targetPath);
          targetMoved = false;
        } catch (rollbackError) {
          throw appendPluginSourceCleanupError(error, rollbackError);
        }
      }
      await cleanupPluginSourceBestEffort(async () => {
        await rm(transactionPath, { force: true });
      });
      transactionWritten = false;
      activeAtomicTargets.delete(targetKey);
      ownershipActive = false;
      throw error;
    }
    await cleanupPluginSourceBestEffort(async () => {
      await rm(stagingContainer, { force: true, recursive: true });
    });
    let settled = false;
    return {
      finalize: async () => {
        if (settled) return;
        settled = true;
        try {
          if (targetMoved) {
            // The authoritative state with the same transactionId will be deleted only after the backup is placed.
            await cleanupPluginSourceBestEffort(async () => {
              await rm(backupPath, { force: true, recursive: true });
            });
          }
          await cleanupPluginSourceBestEffort(async () => {
            await rm(transactionPath, { force: true });
          });
        } finally {
          activeAtomicTargets.delete(targetKey);
          activeAtomicReservations.delete(targetKey);
          ownershipActive = false;
          reservationActive = false;
        }
      },
      rollback: async () => {
        if (settled) return;
        try {
          // Undo the activated directory when subsequent plug-ins or installed state that depend on the closure fail to write.
          await rm(input.targetPath, { force: true, recursive: true });
          if (targetMoved) await rename(backupPath, input.targetPath);
          await cleanupPluginSourceBestEffort(async () => {
            await rm(transactionPath, { force: true });
          });
          settled = true;
        } finally {
          activeAtomicTargets.delete(targetKey);
          activeAtomicReservations.delete(targetKey);
          ownershipActive = false;
          reservationActive = false;
        }
      },
      transactionId,
    };
  } finally {
    if (!committed) {
      await cleanupPluginSourceBestEffort(async () => {
        await rm(stagingContainer, { force: true, recursive: true });
      });
      if (transactionWritten && !targetMoved) {
        await cleanupPluginSourceBestEffort(async () => {
          await rm(transactionPath, { force: true });
        });
      }
      if (ownershipActive) activeAtomicTargets.delete(targetKey);
      if (reservationActive) activeAtomicReservations.delete(targetKey);
    }
  }
}

export async function writeFileAtomically(path: string, data: string | Uint8Array): Promise<void> {
  const parent = dirname(path);
  const name = basename(path);
  await mkdir(parent, { recursive: true });
  recoverAtomicTargetSync(path);
  const temporaryPath = join(parent, `.${name}.stage-${randomUUID()}`);
  const { backupPath, transactionPath } = getAtomicRecoveryPaths(path);
  const transactionId = randomUUID();
  let targetMoved = false;
  let committed = false;
  try {
    await writeFile(temporaryPath, data);
    try {
      // POSIX can directly replace files in the same directory atomically without creating a target missing window.
      // Windows refuses to overwrite existing targets before entering a recoverable path with deterministic backup.
      await rename(temporaryPath, path);
      committed = true;
      return;
    } catch (replaceError) {
      if (!(await pathExists(path))) throw replaceError;
    }
    await writeAtomicTransaction(path, temporaryPath, {
      hadTarget: true,
      mode: "standalone",
      transactionId,
    });
    await rename(path, backupPath);
    targetMoved = true;
    try {
      await rename(temporaryPath, path);
      committed = true;
    } catch (error) {
      if (targetMoved && !(await pathExists(path))) {
        try {
          await rename(backupPath, path);
          targetMoved = false;
        } catch (rollbackError) {
          throw appendPluginSourceCleanupError(error, rollbackError);
        }
      }
      throw error;
    }
  } finally {
    await cleanupPluginSourceBestEffort(async () => {
      await rm(temporaryPath, { force: true });
    });
    if (committed && targetMoved) {
      await cleanupPluginSourceBestEffort(async () => {
        await rm(backupPath, { force: true });
      });
    }
    if (committed || !targetMoved) {
      await cleanupPluginSourceBestEffort(async () => {
        await rm(transactionPath, { force: true });
      });
    }
  }
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (!signal?.aborted) return;
  const error = new Error("Plugin operation cancelled");
  error.name = "AbortError";
  throw error;
}

function parseAtomicTransaction(value: unknown): AtomicTransactionRecord | undefined {
  const parsed = value as Partial<AtomicTransactionRecord>;
  if (typeof parsed !== "object" || parsed === null) return undefined;
  if (parsed.version === 1 && typeof parsed.stageName === "string") {
    return { stageName: parsed.stageName, version: 1 };
  } else if (
    parsed.version === 2 &&
    typeof parsed.stageName === "string" &&
    typeof parsed.transactionId === "string" &&
    typeof parsed.ownerId === "string" &&
    Number.isSafeInteger(parsed.ownerPid) &&
    (parsed.ownerPid ?? 0) > 0 &&
    typeof parsed.hadTarget === "boolean" &&
    (parsed.mode === "coordinated" || parsed.mode === "standalone") &&
    (parsed.authorityPath === undefined || typeof parsed.authorityPath === "string")
  ) {
    return parsed as AtomicTransactionRecordV2;
  }
  return undefined;
}

/**
 * Discovery reads full version; does not take over installation transactions that are still active.
 * The remnants of the dead transaction are restored to the target:discovery path before returning and will be held by the session for a long time.
 * If you return to backup directly, the recovery triggered by subsequent describe/installation will rename it to target, and the Skill/Hook path in the session will be ENOENT.
 */
export async function resolveAtomicReadPath(targetPath: string): Promise<string> {
  const { backupPath, transactionPath } = getAtomicRecoveryPaths(targetPath);
  let transaction: AtomicTransactionRecord | undefined;
  try {
    transaction = parseAtomicTransaction(JSON.parse(await readFile(transactionPath, "utf8")));
  } catch {
    transaction = undefined;
  }
  const live =
    activeAtomicTargets.get(resolve(targetPath)) ??
    (transaction?.version === 2 && isAtomicTransactionOwnerAlive(transaction)
      ? transaction
      : undefined);
  if (live) {
    let committed = false;
    if (live.mode === "coordinated" && live.authorityPath) {
      try {
        committed = containsTransaction(
          JSON.parse(await readStandaloneAtomicFile(live.authorityPath)),
          live.transactionId,
        );
      } catch {
        committed = false;
      }
    }
    if (committed) return targetPath;
    if (await pathExists(backupPath)) return backupPath;
    return live.hadTarget && (await pathExists(targetPath)) ? targetPath : backupPath;
  }
  // The normal state has no residue and does not enter recovery; only the crash residue will go through the same synchronous recovery as describe/activation.
  if (!transaction && !(await pathExists(backupPath))) return targetPath;
  // Active transactions will be checked again internally during recovery: writers started after the asynchronous check will not be taken away from backup.
  return recoverAtomicTargetSync(targetPath);
}
