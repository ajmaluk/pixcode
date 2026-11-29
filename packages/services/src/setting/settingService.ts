import { readFile, mkdir, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import type {
  AppSettings,
  ProviderFamilyDomain,
  ProviderFamilyConnectionSelectionSettings,
} from "@pixcode/shared";
import {
  appSettingsPatchSchema,
  appSettingsSchema,
  formatLogPrefix,
  formatZodError,
  hasLegacyIncompatiblePersistedLocale,
  toPersistedSettingsLocaleFields,
  USER_INSTRUCTIONS_MAX_BYTES,
  USER_INSTRUCTIONS_TOO_LARGE_ERROR_CODE,
} from "@pixcode/shared";
import { atomicWritePrivateTextFile } from "@pixcode/shared/node";
import type { ISettingService, WorkspaceSettingsProjection } from "./setting.js";
import { normalizeSettingsPatch } from "#src/setting/normalizeSettingsPatch.js";
import {
  copyDataDirectory,
  getAgentUserInstructionsFilePath,
  getDataBaseDir,
  validateDataBaseDirTarget,
} from "../paths.js";
import { isEffectiveDevelopmentNodeEnv } from "../runtime-tools/nodeEnv.js";
import { maybeThrowInjectedFsFault } from "../fs/fsFaultInjection.js";
import { atomicWriteText, withAtomicFileLock } from "../fs/atomicFileUtils.js";
import { withSettingsWriteQueueTimeout } from "./settingsWriteQueue.js";
import {
  migrateLegacyAccountConnectionSettings,
  needsLegacyAccountConnectionMigration,
  readLegacyAccountConnectionSettingsFile,
  readIncompleteLegacyTeamConnections,
  retainLegacyAccountConnectionFields,
  type LegacyTeamConnection,
} from "#src/setting/legacyAccountConnectionSettings.js";
const MAX_RECENT_PROJECTS = 10;
const SETTINGS_PARSE_RETRY_DELAY_MS = 300;
const SETTINGS_PARSE_RETRY_COUNT = 3;

const log = (...args: unknown[]) =>
  console.log(formatLogPrefix("settingService", process.pid), ...args);
const debugLog = (...args: unknown[]) => {
  // NODE_ENV will mislead the service layer debug switch when coming from the user shell; use PIXCODE_RUNTIME_ENV uniformly.
  if (!isEffectiveDevelopmentNodeEnv()) {
    return;
  }
  console.debug(formatLogPrefix("settingService", process.pid), ...args);
};

function resolveUserHomeDir() {
  // The independent desktop Dev instance has set its own home, and the service settings still reflect the real HOME.
  // Causes startup migrations and appearance operations to pollute other instances. Consistent with Electron's explicit home override.
  const envHome =
    process.env.PIXCODE_DESKTOP_HOME_DIR?.trim() ||
    process.env.HOME?.trim() ||
    process.env.USERPROFILE?.trim();
  return envHome && envHome.length > 0 ? envHome : homedir();
}

function defaultSettings(): AppSettings {
  return appSettingsSchema.parse({});
}

function buildCorruptSettingsBackupPath(settingsFile: string): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  return `${settingsFile}.corrupt-${timestamp}`;
}

async function quarantineCorruptSettingsFile(settingsFile: string, error: unknown): Promise<void> {
  const backupPath = buildCorruptSettingsBackupPath(settingsFile);
  try {
    // Manual editing by users or remote disk abnormalities may write setting.json as non-JSON (for example, ":wq").
    // If you only return the default value and do not isolate bad files, parsing will fail repeatedly every time you start it. Keep the backup here and let subsequent updates rebuild the legal configuration.
    maybeThrowInjectedFsFault({ operation: "rename", path: settingsFile });
    await rename(settingsFile, backupPath);
    log("invalid settings json backed up:", backupPath, "error:", error);
  } catch (renameError) {
    if (
      renameError &&
      typeof renameError === "object" &&
      "code" in renameError &&
      (renameError as { code?: string }).code === "ENOENT"
    ) {
      // Multiple services may read the same bad setting.json at the same time during startup.
      // After the first read has completed isolation, subsequent reads will encounter ENOENT when renamed; this is an expected result under concurrency, and the error log should not be flushed based on backup failure.
      log("invalid settings json already quarantined by another reader, returning defaults");
      return;
    }
    log("invalid settings json backup failed, returning defaults. error:", renameError);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function shouldPersistSettingsMigrations(rawValue: unknown): boolean {
  if (!rawValue || typeof rawValue !== "object" || Array.isArray(rawValue)) return false;
  const raw = rawValue as Record<string, unknown>;
  return (
    // Reason: Only in-memory migration will still leave 3 on disk for the rollback client; existing write locks must be removed to disk.
    raw.remoteBoundaryOnboardingVersion === 3 ||
    // Reason: During the development of this feature, the internal version wrote ja-JP, etc. into the old field locale/localePreference;
    // Reading the old version will reset the entire setting, so immediately place the order in the new format (old field downgrade + uiLocale new field) after reading.
    hasLegacyIncompatiblePersistedLocale(raw) ||
    (needsLegacyAccountConnectionMigration(rawValue) &&
      readIncompleteLegacyTeamConnections(rawValue).length === 0) ||
    raw.closeToTrayOnWindowsMigrationInitialized !== true ||
    raw.messageStreamShowReasoningMigrationInitialized !== true ||
    raw.taskAutoArchiveResetVersion !== 1
  );
}

interface ReadSettingsResult {
  settings: AppSettings;
  needsMigrationPersist: boolean;
}

async function readSettingsWithMetaAt(settingsFile: string): Promise<ReadSettingsResult> {
  try {
    // settingService.get() will be called frequently by UI and remote sessions.
    // In the past, the complete configuration was written to the production log every time it was read, causing the log to explode and expose path/configuration details; normal reads only retained development debug.
    debugLog("reading settings from:", settingsFile);
    const raw = await readFile(settingsFile, "utf-8");
    let rawValue: unknown;
    try {
      rawValue = JSON.parse(raw);
    } catch (parseError) {
      let lastParseError: unknown = parseError;
      // setting.json may be being overwritten by another update, and readers will briefly read half of the JSON.
      // Perform short retries first, and isolate bad files only after continuous failures to avoid accidentally clearing normal session configurations to default values.
      for (let retryAttempt = 1; retryAttempt <= SETTINGS_PARSE_RETRY_COUNT; retryAttempt += 1) {
        await delay(SETTINGS_PARSE_RETRY_DELAY_MS);
        try {
          rawValue = JSON.parse(await readFile(settingsFile, "utf-8"));
          break;
        } catch (retryParseError) {
          lastParseError = retryParseError;
        }
      }
      if (rawValue === undefined) {
        await quarantineCorruptSettingsFile(settingsFile, lastParseError);
        return {
          settings: defaultSettings(),
          needsMigrationPersist: false,
        };
      }
    }
    const result = appSettingsSchema.safeParse(migrateLegacyAccountConnectionSettings(rawValue));
    if (!result.success) {
      log(
        "read failed schema validation, returning defaults. error:",
        formatZodError(result.error),
      );
      return {
        settings: defaultSettings(),
        needsMigrationPersist: false,
      };
    }
    return {
      settings: result.data,
      needsMigrationPersist: shouldPersistSettingsMigrations(rawValue),
    };
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: string }).code === "ENOENT"
    ) {
      debugLog("settings file missing, using defaults");
      return {
        settings: defaultSettings(),
        needsMigrationPersist: false,
      };
    }

    // File parsing failure and other exceptions will return to the default value.
    log("read failed, returning defaults. error:", err);
    return {
      settings: defaultSettings(),
      needsMigrationPersist: false,
    };
  }
}

async function writeSettingsAt(
  settingsFile: string,
  settings: AppSettings,
  shouldCommit: () => boolean = () => true,
  enterCommitPhase: () => void = () => undefined,
  commitAccountSelection = false,
): Promise<void> {
  const settingsDir = dirname(settingsFile);
  log("writing settings to:", settingsFile, JSON.stringify(settings));
  maybeThrowInjectedFsFault({ operation: "mkdir", path: settingsDir });
  await mkdir(settingsDir, { recursive: true });
  if (!shouldCommit()) return;
  maybeThrowInjectedFsFault({ operation: "writeFile", path: settingsFile });
  const raw = await readLegacyAccountConnectionSettingsFile(settingsFile);
  const rollbackFields = retainLegacyAccountConnectionFields(raw);
  // Interface language unification via toPersistedSettingsLocaleFields placement: the old field locale/localePreference only writes Chinese and English.
  // Really choose to write uiLocale/uiLocalePreference to avoid resetting the entire settings when the old version reads new values ​​such as ja-JP.
  const persisted = {
    ...rollbackFields,
    ...settings,
    ...toPersistedSettingsLocaleFields(settings),
  };
  // When the old Team is yet to be reorganized by OAuth, the default {} for the schema is not the new choice for users.
  // Ordinary preference saves must leave new fields absent; old imports will only end if the migration is submitted or the user explicitly chooses to connect.
  if (!commitAccountSelection && readIncompleteLegacyTeamConnections(raw).length > 0) {
    delete persisted.providerFamilyConnectionSelections;
  }
  await atomicWriteText(settingsFile, JSON.stringify(persisted, null, 2), {
    useFileLock: false,
    beforeRename: () => {
      if (!shouldCommit()) {
        // Old writes that time out before committing can only clean up temporary files and cannot be renamed late to overwrite the new language preference.
        throw new Error("stale settings write skipped before atomic rename");
      }
      enterCommitPhase();
    },
  });
  log("write done");
}

export function createSettingService(): ISettingService {
  return createSettingServiceWithMigrations().service;
}

export interface SettingServiceDependencies {
  /**
   * Desktop Host injection: After the data directory is copied, Main is requested to register the system key to the target data root.
   * In case of failure, the switch is aborted and the path remains unchanged. Server/Web does not inject: Managed keys are path independent or copied with the directory.
   */
  shareCredentialKeyWithDataRoot?: (targetBaseDir: string) => Promise<void>;
}

/** Host private migration entry, does not add Setting RPC; ordinary get/update never waits for OAuth query. */
export function createSettingServiceWithMigrations(dependencies: SettingServiceDependencies = {}): {
  service: ISettingService;
  setWorkspaceProjection: (
    reader: (settings: AppSettings) => Promise<WorkspaceSettingsProjection>,
  ) => void;
  prepareLegacyAccountConnections: (
    resolveOrganization: (connection: LegacyTeamConnection) => Promise<string | null>,
  ) => Promise<readonly ProviderFamilyDomain[]>;
} {
  // Reason: Each IO dynamic read of HOME will cause the old asynchronous projection to be written into the directory of the later instance.
  // The value is obtained when the instance is created, which not only supports test/Host injection, but also allows reading, file locking and replacement to always come from the same source.
  const settingsFile = join(resolveUserHomeDir(), ".pixcode", "v2", "setting.json");
  // The personalized instruction file is the same as settingsFile: the value is obtained when the instance is created, and reading and writing always come from the same source.
  const userInstructionsFile = getAgentUserInstructionsFilePath();
  // Reason for repair (review CR-01): atomicWriteText only guarantees the completeness of a single replacement, and does not guarantee the submission order of multiple saves;
  // Under slow IO, the rename of the old write may be implemented later than the new write, overwriting the new saved content with the old content. personalized instructions
  // Writing must be queued in-process FIFO (components are queued in the order of new and old drafts, and the end of the queue is the latest content). Cross-instance writing is performed by
  // File locking takes another layer; the queue is emptied first when reading to avoid re-opening and reading old content immediately after saving.
  let userInstructionsWriteQueue: Promise<unknown> = Promise.resolve();
  const enqueueUserInstructionsWrite = <T>(write: () => Promise<T>): Promise<T> => {
    const queued = userInstructionsWriteQueue.then(write, write);
    userInstructionsWriteQueue = queued.catch(() => {});
    return queued;
  };
  const getSettingsFile = () => settingsFile;
  const getSettingsDir = () => dirname(settingsFile);
  const readSettingsWithMeta = () => readSettingsWithMetaAt(settingsFile);
  const readSettings = async () => (await readSettingsWithMeta()).settings;
  const writeSettings = (
    settings: AppSettings,
    shouldCommit?: () => boolean,
    enterCommitPhase?: () => void,
    commitAccountSelection?: boolean,
  ) =>
    writeSettingsAt(settingsFile, settings, shouldCommit, enterCommitPhase, commitAccountSelection);
  let updateQueue = Promise.resolve();
  let writeQueueGeneration = 0;
  let workspaceProjection:
    | ((settings: AppSettings) => Promise<WorkspaceSettingsProjection>)
    | undefined;
  const projectSettings = async (settings: AppSettings): Promise<AppSettings> =>
    workspaceProjection
      ? appSettingsSchema.parse({ ...settings, ...(await workspaceProjection(settings)) })
      : settings;

  const enqueueSettingsWrite = async (
    runUpdate: (shouldCommit: () => boolean, enterCommitPhase: () => void) => Promise<void>,
  ) => {
    const runCurrentUpdate = async () => {
      const currentGeneration = ++writeQueueGeneration;
      const shouldCommit = () => currentGeneration === writeQueueGeneration;
      await mkdir(getSettingsDir(), { recursive: true });
      // The window size of Main and the remote directory of Host will save the same file concurrently. Only locking rename will make the later writer
      // Overwrite the other party's fields with the old snapshot read outside the lock; the transaction must be re-read, merged, and committed within the lock.
      return withAtomicFileLock(getSettingsFile(), () =>
        withSettingsWriteQueueTimeout(
          (enterCommitPhase) => runUpdate(shouldCommit, enterCommitPhase),
          () => {
            if (writeQueueGeneration === currentGeneration) {
              writeQueueGeneration += 1;
            }
          },
        ),
      );
    };
    const queued = updateQueue.then(
      () => runCurrentUpdate(),
      () => runCurrentUpdate(),
    );
    updateQueue = queued.catch(() => {});
    await queued;
  };

  const service: ISettingService = {
    async get(): Promise<AppSettings> {
      // Session may be created or cold restored immediately after setting switching; if the read exceeds the queued write,
      // The runtime will fix the old switch value. Wait for the existing write queue first to ensure that the startup preference reads the submitted selection.
      await updateQueue;
      const result = await readSettingsWithMeta();
      const projected = await projectSettings(result.settings);
      if (
        !result.needsMigrationPersist &&
        JSON.stringify(projected) === JSON.stringify(result.settings)
      ) {
        return projected;
      }

      await enqueueSettingsWrite(async (shouldCommit, enterCommitPhase) => {
        const latest = await readSettingsWithMeta();
        const projected = await projectSettings(latest.settings);
        if (
          !latest.needsMigrationPersist &&
          JSON.stringify(projected) === JSON.stringify(latest.settings)
        ) {
          return;
        }

        // Reason for initialization: The old version settings may have placed default values ​​that cannot distinguish the source; after the upgrade, they will be migrated uniformly according to the schema.
        // Migrating disks must enter the updateQueue and reread the latest files in the queue to avoid overwriting other settings saved concurrently.
        await writeSettings(projected, shouldCommit, enterCommitPhase);
      });

      return readSettings();
    },

    async update(patch: Partial<AppSettings>, expectedAccountSettings): Promise<void> {
      const runUpdate = async (shouldCommit: () => boolean, enterCommitPhase: () => void) => {
        const validatedPatch = appSettingsPatchSchema.parse(normalizeSettingsPatch(patch));
        const current = await readSettings();
        // Reason: The full connection map is from a read-write snapshot; any unversioned writer can bypass the CAS of other windows.
        const writesConnections = Object.hasOwn(patch, "providerFamilyConnectionSelections");
        if (
          writesConnections &&
          expectedAccountSettings?.providerFamilyDomainUpdatedAt === undefined
        ) {
          throw new Error("Account connection CAS required");
        }
        if (expectedAccountSettings) {
          // The user may have manually switched during account query. Verification must be in the same write queue and cannot rely on the caller to read first and then write.
          const expected = appSettingsPatchSchema.parse(expectedAccountSettings);
          if (
            current.providerFamilyDomain !== expected.providerFamilyDomain ||
            // Reason: The mapping value does not change when the same identity is reselected in another window; the old rollback must still be rejected according to the operation version.
            (expected.providerFamilyDomainUpdatedAt !== undefined &&
              (current.providerFamilyDomainUpdatedAt ?? 0) !==
                expected.providerFamilyDomainUpdatedAt) ||
            JSON.stringify(current.providerFamilyConnectionSelections ?? {}) !==
              JSON.stringify(expected.providerFamilyConnectionSelections ?? {})
          ) {
            throw new Error("Account connection settings changed");
          }
        }
        const merged = appSettingsSchema.parse({
          ...current,
          ...validatedPatch,
        });

        if (writesConnections) {
          // Even if the selection value is the same, it represents a new operation, and the version is guaranteed to increase monotonically by the same write lock.
          merged.providerFamilyDomainUpdatedAt = Math.max(
            validatedPatch.providerFamilyDomainUpdatedAt ?? Date.now(),
            (current.providerFamilyDomainUpdatedAt ?? 0) + 1,
          );
        }

        // After opening the workspace, recentProjects and lastWorkspaceSession will be written almost simultaneously.
        // The previous two updates directly overwrote and wrote back based on the old settings they read respectively.
        // The patch written later will completely erase the previous field, causing the session to be unable to be restored the next time it is started.
        // Here, the writes are serialized, so that each patch continues to be merged based on the latest state after the last real placement.
        if (merged.recentProjects) {
          merged.recentProjects = [...new Set(merged.recentProjects)].slice(0, MAX_RECENT_PROJECTS);
        }

        await writeSettings(
          await projectSettings(merged),
          shouldCommit,
          enterCommitPhase,
          Object.hasOwn(patch, "providerFamilyConnectionSelections"),
        );
      };

      await enqueueSettingsWrite(runUpdate);
    },

    async updateDataBaseDir(newDir: string | undefined): Promise<void> {
      const currentBaseDir = getDataBaseDir();
      const targetBaseDir = newDir?.trim() || homedir();
      const validation = validateDataBaseDirTarget(targetBaseDir);
      if (!validation.ok) {
        // The Windows installation directory is managed by the installer/automatic updates. Putting .pixcode/v2 in it may be overwritten during upgrades.
        // Intercept at the service layer before migration to prevent UI entry changes or RPC calls from bypassing front-end judgment.
        const error = new Error(`${validation.code}: ${validation.forbiddenDir}`);
        (error as Error & { code: string }).code = validation.code;
        throw error;
      }

      if (currentBaseDir !== targetBaseDir) {
        log("copying data directory from", currentBaseDir, "to", targetBaseDir);
        await copyDataDirectory(currentBaseDir, targetBaseDir);
        // Reason for repair (ZCT-2120723935487688704): Starting from 3.18.0, the credential key is stored in the system library and divided into entries according to the credential file path.
        // When you only copy credentials.json, there is no corresponding entry for the new root. After restarting, you will be logged in and unable to log in again.
        // Must be registered before saving the new path; if it fails, it will be thrown directly and the path will remain unchanged.
        await dependencies.shareCredentialKeyWithDataRoot?.(targetBaseDir);
        log("data directory copy done");
      }

      await this.update({ dataBaseDir: newDir });
    },

    async getUserInstructions(): Promise<{ content: string; filePath: string }> {
      // Reads wait for admitted writes to be drained: old content cannot be used as a baseline when reopening a partition immediately after saving.
      await userInstructionsWriteQueue;
      try {
        const content = await readFile(userInstructionsFile, "utf8");
        return { content, filePath: userInstructionsFile };
      } catch (error) {
        if (
          error &&
          typeof error === "object" &&
          "code" in error &&
          (error as { code?: string }).code === "ENOENT"
        ) {
          // The absence of the file is equivalent to not configuring the personalized instructions and is not an error.
          return { content: "", filePath: userInstructionsFile };
        }
        throw error;
      }
    },

    async saveUserInstructions(content: string): Promise<{ filePath: string }> {
      // The final check uses shared constants that are consistent with CLI reading to prevent other RPC callers from bypassing the UI and writing excessive content.
      // (Agent can only read the first 100KB, and saving beyond the limit will make the user mistakenly think that everything is effective).
      if (Buffer.byteLength(content, "utf8") > USER_INSTRUCTIONS_MAX_BYTES) {
        const error = new Error(`user instructions exceed ${USER_INSTRUCTIONS_MAX_BYTES} bytes`);
        (error as Error & { code: string }).code = USER_INSTRUCTIONS_TOO_LARGE_ERROR_CODE;
        throw error;
      }
      await enqueueUserInstructionsWrite(async () => {
        // Reason for fix (regression in review CR-01): acquireFileLock with mkdir(lockFile) without recursive
        // Create a lock file. ENOENT will be thrown when the parent directory ~/.pixcode does not exist - directory creation must occur before lock acquisition.
        // Otherwise the first save (the directory does not exist yet) fails forever.
        maybeThrowInjectedFsFault({ operation: "mkdir", path: dirname(userInstructionsFile) });
        await mkdir(dirname(userInstructionsFile), { recursive: true });
        await withAtomicFileLock(userInstructionsFile, async () => {
          maybeThrowInjectedFsFault({ operation: "writeFile", path: userInstructionsFile });
          // Reason for repair (review CR-01 permission): The temporary file of atomicWriteText does not have mode, rename to inode
          // Later, the existing 0600 files will be relaxed to the umask default (common 0644), which can be read by other accounts on the same machine.
          // Private writing is fixed at 0600 and will only tighten but not relax permissions.
          await atomicWritePrivateTextFile(userInstructionsFile, content);
        });
      });
      return { filePath: userInstructionsFile };
    },
  };

  let inFlight: Promise<readonly ProviderFamilyDomain[]> | null = null;
  let migrationComplete = false;
  return {
    service,
    setWorkspaceProjection(reader) {
      if (workspaceProjection) throw new Error("settings.workspace-projection-already-bound");
      workspaceProjection = reader;
    },
    prepareLegacyAccountConnections(resolveOrganization) {
      // After the import is completed, the migration file will not be read repeatedly for each authentication request. Restoring old backups requires restarting the Host.
      if (migrationComplete) return Promise.resolve([]);
      if (inFlight) return inFlight;
      const run = async (): Promise<readonly ProviderFamilyDomain[]> => {
        await service.get();
        const original = await readLegacyAccountConnectionSettingsFile(getSettingsFile());
        const incomplete = readIncompleteLegacyTeamConnections(original);
        if (incomplete.length === 0) return [];
        // The network is outside the write queue: proxy setting reading and user operations can continue without forming a get -> HTTP -> get loop.
        const resolved = await Promise.all(
          incomplete.map(async (connection) => ({
            ...connection,
            organizationId: await resolveOrganization(connection).catch(() => null),
          })),
        );
        await enqueueSettingsWrite(async (shouldCommit, enterCommitPhase) => {
          const latest = await readLegacyAccountConnectionSettingsFile(getSettingsFile());
          // Only the migration input is checked, legitimate results are not lost due to changes in common language/window settings, and the user's new account intention is not overridden.
          if (
            Object.hasOwn(latest, "providerFamilyConnectionSelections") ||
            latest.providerFamilyDomain !== original.providerFamilyDomain ||
            JSON.stringify(retainLegacyAccountConnectionFields(latest)) !==
              JSON.stringify(retainLegacyAccountConnectionFields(original))
          )
            return;
          if (resolved.some((entry) => !entry.organizationId?.trim())) return;
          const migrated = appSettingsSchema.parse(migrateLegacyAccountConnectionSettings(latest));
          const selections: ProviderFamilyConnectionSelectionSettings = {
            ...migrated.providerFamilyConnectionSelections,
          };
          for (const { family, productId, projectId, organizationId } of resolved) {
            selections[family] = {
              kind: "team-coding-plan",
              productId,
              projectId,
              organizationId: organizationId!.trim(),
            };
          }
          await writeSettings(
            await projectSettings({ ...migrated, providerFamilyConnectionSelections: selections }),
            shouldCommit,
            enterCommitPhase,
            true,
          );
        });
        return readIncompleteLegacyTeamConnections(
          await readLegacyAccountConnectionSettingsFile(getSettingsFile()),
        ).map((entry) => entry.family);
      };
      const pending = run();
      inFlight = pending;
      void pending.then(
        (unresolved) => {
          migrationComplete = unresolved.length === 0;
          if (inFlight === pending) inFlight = null;
        },
        () => {
          if (inFlight === pending) inFlight = null;
        },
      );
      return pending;
    },
  };
}
