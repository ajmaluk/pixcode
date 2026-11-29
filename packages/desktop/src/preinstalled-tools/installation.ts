import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";
import {
  preinstalledToolInstallationSchema,
  type PreinstalledToolManifest,
  type PreinstalledToolState,
  type PreinstalledToolError,
  type PreinstalledToolInstallation,
  type PreinstalledToolEntry,
} from "@pixcode/shared/preinstalled-tools";
import type { resolvePreinstalledToolPaths } from "@pixcode/shared/preinstalled-tools/node";
import type { createServiceLogger, HostApiNetworkTransport } from "@pixcode/services/node";
import {
  extractPreinstalledArchive,
  validatePreinstalledFiles,
} from "@desktop/preinstalled-tools/archive.js";
import { rewritePreinstalledFiles } from "@desktop/preinstalled-tools/rewrite.js";
import { renamePreinstalledPath } from "@desktop/preinstalled-tools/rename.js";
import {
  PreinstalledToolFailure,
  checkPreinstalledToolSpace,
  classifyPreinstalledToolFailure,
  downloadPreinstalledTool,
} from "@desktop/preinstalled-tools/download.js";
import {
  guardedRemoveDirectories,
  removePreinstalledDirectory,
  assertPreinstalledDirectoriesIdle,
  PreinstalledToolsInUse,
} from "@desktop/preinstalled-tools/removal.js";
import {
  writePreinstalledEntries,
  removePreinstalledEntries,
  expandPreinstalledValue,
  preinstalledEntryExecutable,
  preinstalledEntryFiles,
} from "@desktop/preinstalled-tools/entries.js";

type Paths = ReturnType<typeof resolvePreinstalledToolPaths>;
const RUNTIME_CHECK_MAX_BUFFER = 1024 * 1024;

/**
 * Runs a check; ends the entire process tree on timeout or cancellation, settles after stdio is closed, and the caller then cleans up the check directory.
 * Reason for fix: Timeout and cancellation of execFile only ends the direct child process. After POSIX entry exec becomes the target, the descendants derived by the target
 * (e.g. soffice.bin for Linux LibreOffice) will continue to run after the check returns and the check directory is deleted.
 * POSIX uses an independent process group instead and kills the entire group; Windows kills the shim and its job object kills the target and its descendants.
 */
function runPreinstalledRuntimeCheck(
  file: string,
  args: string[],
  options: { cwd: string; signal: AbortSignal; timeoutMs: number },
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      cwd: options.cwd,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
      detached: process.platform !== "win32",
    });
    const output = { stdout: [] as Buffer[], stderr: [] as Buffer[] };
    const outputBytes = { stdout: 0, stderr: 0 };
    let failure: { error: unknown } | undefined;
    const stop = (error: unknown) => {
      failure ??= { error };
      try {
        if (process.platform === "win32") child.kill();
        else if (child.pid) process.kill(-child.pid, "SIGKILL");
      } catch {
        // When the entire group has exited, kill will report ESRCH and no processing is required.
      }
      // Descendants may still hold the pipe; close will not arrive until it is actively closed.
      child.stdout.destroy();
      child.stderr.destroy();
    };
    const timer = setTimeout(
      () => stop(new Error(`Run check timeout: ${options.timeoutMs}ms`)),
      options.timeoutMs,
    );
    const abort = () => stop(options.signal.reason);
    if (options.signal.aborted) abort();
    else options.signal.addEventListener("abort", abort, { once: true });
    for (const name of ["stdout", "stderr"] as const)
      child[name].on("data", (chunk: Buffer) => {
        outputBytes[name] += chunk.length;
        if (outputBytes[name] > RUNTIME_CHECK_MAX_BUFFER)
          stop(new Error(`Run check ${name} exceeds limit`));
        else output[name].push(chunk);
      });
    child.once("error", stop);
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      options.signal.removeEventListener("abort", abort);
      const stdout = Buffer.concat(output.stdout).toString("utf8");
      const stderr = Buffer.concat(output.stderr).toString("utf8");
      if (failure) reject(failure.error);
      else if (code !== 0)
        reject(new Error(`Run check failed: ${file} exit code ${code ?? signal}\n${stderr}`));
      else resolve({ stdout, stderr });
    });
  });
}

/** The only operation owner of a tool; prepared execution opportunities come from the coordinator's serial queue. */
export class PreinstalledToolOwner {
  private state: Omit<PreinstalledToolState, "installed" | "agentEnabled">;
  // Only entry definitions seen by this process are saved for undo; the entry content is still derived only from the current installation record.
  private readonly knownEntries = new Map<string, PreinstalledToolEntry>();
  private record?: PreinstalledToolInstallation;
  private flight?: {
    id: string;
    controller: AbortController;
    promise: Promise<void>;
    publishing: boolean;
  };
  private deletion?: Promise<void>;
  private entryWrite?: Promise<void>;
  private disposed = false;
  private initialized = false;
  private storageLoaded = false;
  private initialization?: Promise<boolean>;
  constructor(
    private readonly options: {
      paths: Paths;
      toolId: string;
      displayName: string;
      manifest: PreinstalledToolManifest | null;
      appStartup: boolean;
      schedule(operation: () => Promise<void>, signal: AbortSignal): Promise<void>;
      createNetwork(): HostApiNetworkTransport;
      agentEnabled(): boolean;
      publish(): void;
      log: ReturnType<typeof createServiceLogger>;
      /** The absolute path of the Windows entry shim, resolved by Main; not available on other platforms. */
      windowsEntryShim?: string;
    },
  ) {
    const { toolId, displayName, manifest } = options;
    for (const entry of manifest?.entries ?? []) this.knownEntries.set(entry.name, entry);
    this.state = {
      entryOutOfSync: false,
      toolId,
      displayName,
      status: "not-installed",
      target: manifest
        ? {
            resourceId: manifest.resourceId,
            version: manifest.version,
            archiveSizeBytes: manifest.archive.sizeBytes,
            installedSizeBytes: manifest.installedSizeBytes,
          }
        : null,
    };
  }
  snapshot(): PreinstalledToolState {
    return {
      ...this.state,
      agentEnabled: this.options.agentEnabled(),
      installed: this.record
        ? {
            resourceId: this.record.resourceId,
            version: this.record.version,
            installedSizeBytes: this.record.installedSizeBytes,
          }
        : null,
    };
  }
  ownsEntryFile(name: string): boolean {
    return [...this.knownEntries.keys()].some((entry) =>
      preinstalledEntryFiles(entry).includes(name),
    );
  }
  async syncEntries(): Promise<void> {
    await this.changeEntries(async () => {
      await this.reconcileEntries();
    });
  }
  /** Only called in the entry queue of this tool; delete the first withdrawal entry, and the remaining calls are aligned according to the saved facts. */
  private async reconcileEntries(revoke = false): Promise<boolean> {
    const { paths, toolId, log } = this.options;
    // The old implementation waits for the entry IO to be successful before updating the switch cache. After failure, the announcement will resurrect the closed entry; directly read the saved preferences.
    const record = !revoke && this.options.agentEnabled() ? this.record : undefined;
    let direction = "remove";
    try {
      await removePreinstalledEntries(
        paths.binDir,
        [...this.knownEntries.values()].filter(
          (entry) => !record?.entries.some((current) => current.name === entry.name),
        ),
      );
      if (record) {
        direction = "write";
        await writePreinstalledEntries(paths.binDir, record, {
          windowsEntryShim: this.options.windowsEntryShim,
        });
      }
      this.update({ entryOutOfSync: false });
      return true;
    } catch (error) {
      this.update({ entryOutOfSync: true });
      log.warn(undefined, "Tool portal not yet synchronized with saved facts", {
        toolId,
        direction,
        error: String(error),
      });
      return false;
    }
  }
  private async changeEntries(operation: () => Promise<void>): Promise<void> {
    // Downloads do not occupy this queue; the entry operations of publishing, deleting and switching must be serial to prevent old writes from resurrecting closed entries.
    const write = (this.entryWrite ?? Promise.resolve()).catch(() => undefined).then(operation);
    this.entryWrite = write;
    try {
      await write;
    } finally {
      if (this.entryWrite === write) this.entryWrite = undefined;
    }
  }
  canAutoPrepare(): boolean {
    return this.initialized && !!this.options.manifest && this.state.status !== "ready";
  }
  private update(patch: Partial<Omit<PreinstalledToolState, "installed" | "agentEnabled">>) {
    this.state = { ...this.state, ...patch };
    this.options.publish();
  }
  failInitialization(error: unknown): void {
    this.options.log.error(undefined, "Initialization failed, you can try again manually", {
      toolId: this.options.toolId,
      error: String(error),
    });
    this.update({ status: "failed", error: classifyPreinstalledToolFailure(error, "runtime") });
  }
  initialize(): Promise<boolean> {
    if (this.initialized) return Promise.resolve(true);
    if (this.initialization) return this.initialization;
    const task = this.initializeStorage()
      .then(
        () => {
          this.initialized = true;
          return true;
        },
        (error: unknown) => {
          this.failInitialization(error);
          return false;
        },
      )
      .finally(() => {
        if (this.initialization === task) this.initialization = undefined;
      });
    this.initialization = task;
    return task;
  }
  /** Read the entry attributes of all tools first so that the coordinator can safely clean up unowned files; versions will not be recycled at this stage. */
  async loadInstallation(): Promise<void> {
    if (this.storageLoaded) return;
    const { paths, toolId } = this.options;
    await mkdir(paths.stagingDir, { recursive: true });
    // staging never releases the program; the old worker exits and residual archives and temporary files are cleaned up directly.
    for (const name of await readdir(paths.stagingDir))
      await rm(join(paths.stagingDir, name), { recursive: true, force: true });
    await mkdir(paths.versionsDir, { recursive: true });
    this.record = undefined;
    try {
      const record = preinstalledToolInstallationSchema.parse(
        JSON.parse(await readFile(paths.recordPath, "utf8")),
      );
      if (
        record.toolId !== toolId ||
        record.platform !== process.platform ||
        record.arch !== process.arch ||
        resolve(record.installationDir) !== resolve(paths.versionsDir, record.resourceId)
      )
        throw new Error("The installation record identity or directory does not match");
      for (const entry of record.entries) this.knownEntries.set(entry.name, entry);
      await validatePreinstalledFiles(record.installationDir, record);
      this.record = record;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        this.options.log.warn(undefined, "The installation record failed the startup check", {
          toolId,
          error: String(error),
        });
      await rm(paths.recordPath, { force: true });
    }
    this.storageLoaded = true;
  }
  private async initializeStorage(): Promise<void> {
    await this.loadInstallation();
    const { paths, manifest, toolId } = this.options;
    await this.changeEntries(async () => {
      // Deleting the shared bin as a whole will turn a single tool IO failure into a preparation failure for all tools; first undo it by ownership, and retain the version in case of failure.
      if (!(await this.reconcileEntries(true))) return;
      if (this.options.appStartup) {
        // The installation record is only switched after release; the old version is retained during this run and will not be recycled according to occupation until the next time the app is started.
        for (const name of await readdir(paths.versionsDir)) {
          if (name === this.record?.resourceId) continue;
          try {
            await guardedRemoveDirectories([join(paths.versionsDir, name)]);
          } catch (error) {
            this.options.log.warn(
              undefined,
              "Keep older versions that are still in use or cannot be confirmed to be free",
              {
                toolId,
                resourceId: name,
                error: String(error),
              },
            );
          }
        }
      }
      await this.reconcileEntries();
    });
    this.update({
      status:
        this.record && (!manifest || this.record.resourceId === manifest.resourceId)
          ? "ready"
          : "not-installed",
      error: undefined,
    });
  }
  delete(): Promise<void> {
    if (this.deletion) return this.deletion;
    if (this.disposed) return Promise.resolve();
    const flight = this.flight?.promise;
    const { paths, log, toolId } = this.options;
    const task = Promise.resolve()
      .then(async () => {
        // Delete the preparation that first obtains ownership of this tool and then waits for acceptance; the new prepare must be scheduled after deletion.
        await flight;
        if (!(await this.initialize())) return;
        await this.changeEntries(async () => {
          if (!this.record) return;
          this.update({ deletionBlocked: false });
          if (!(await this.reconcileEntries(true))) return;
          try {
            await assertPreinstalledDirectoriesIdle([paths.versionsDir]);
            await rm(paths.recordPath, { force: true });
            this.record = undefined;
            this.update({ status: "not-installed", deletionBlocked: false, error: undefined });
            await rm(paths.versionsDir, { recursive: true, force: true });
            await mkdir(paths.versionsDir, { recursive: true });
            log.info(undefined, "Tool resource has been deleted", { toolId });
          } catch (error) {
            if (this.record) {
              await this.reconcileEntries();
              if (error instanceof PreinstalledToolsInUse) this.update({ deletionBlocked: true });
            }
            log.warn(undefined, "Tool deletion not completed", { toolId, error: String(error) });
            if (!(error instanceof PreinstalledToolsInUse)) throw error;
          }
        });
      })
      .finally(() => {
        if (this.deletion === task) this.deletion = undefined;
      });
    this.deletion = task;
    return task;
  }
  prepare(): Promise<void> {
    if (this.deletion) return this.deletion.then(() => this.prepare());
    if (!this.initialized && !this.disposed)
      return this.initialize().then((ready) => (ready ? this.prepare() : undefined));
    if (this.disposed || !this.options.manifest || this.state.status === "ready")
      return Promise.resolve();
    if (this.flight)
      return this.flight.controller.signal.aborted
        ? this.flight.promise.then(() => this.prepare())
        : this.flight.promise;
    const controller = new AbortController();
    const id = randomUUID();
    let outcome: Partial<PreinstalledToolState> = {
      status: "not-installed",
      phase: undefined,
      downloadedBytes: undefined,
      error: undefined,
    };
    const finish = () => {
      if (this.flight?.id !== id) return;
      // The ownership will be released and pushed after cleaning and queue removal are completed, and the retry immediately will not include the canceled old operations.
      this.flight = undefined;
      this.update(outcome);
    };
    const promise = Promise.resolve()
      .then(() =>
        this.options.schedule(async () => {
          outcome = await this.install(id, controller.signal);
        }, controller.signal),
      )
      .then(finish, (error: unknown) => {
        this.options.log.error(undefined, "Preparation for closure failed", {
          toolId: this.options.toolId,
          operationId: id,
          error: String(error),
        });
        outcome = {
          status: "failed",
          phase: undefined,
          downloadedBytes: undefined,
          error: classifyPreinstalledToolFailure(error, "runtime"),
        };
        finish();
      });
    this.flight = { id, controller, promise, publishing: false };
    this.update({
      status: "preparing",
      phase: "queued",
      downloadedBytes: 0,
      error: undefined,
      deletionBlocked: false,
    });
    return promise;
  }
  async cancel(): Promise<void> {
    const flight = this.flight;
    if (!flight) return;
    if (!flight.publishing) flight.controller.abort();
    await flight.promise;
  }
  async dispose(): Promise<void> {
    this.disposed = true;
    await this.cancel();
    await this.deletion;
    await this.initialization;
    await this.entryWrite;
  }
  private async checkRuntime(
    record: PreinstalledToolInstallation,
    manifest: PreinstalledToolManifest,
    staging: string,
    signal: AbortSignal,
  ): Promise<void> {
    for (const check of manifest.runtimeChecks) {
      const directory = await mkdtemp(join(staging, "check-"));
      try {
        // The check entry is only placed in the private temporary directory; the public bin must wait until the installation record is released before you can see the new version.
        await writePreinstalledEntries(directory, record, {
          checkTempDir: directory,
          windowsEntryShim: this.options.windowsEntryShim,
        });
        const args = check.args.map((value) =>
          expandPreinstalledValue(value, record.installationDir, directory),
        );
        const result = await runPreinstalledRuntimeCheck(
          join(directory, preinstalledEntryExecutable(check.entry)),
          args,
          { cwd: record.installationDir, signal, timeoutMs: check.timeoutMs },
        );
        if (!`${result.stdout}\n${result.stderr}`.includes(check.expectedOutput))
          throw new Error("Run check output does not match");
      } finally {
        await removePreinstalledDirectory(directory);
      }
    }
  }
  private async install(id: string, signal: AbortSignal): Promise<Partial<PreinstalledToolState>> {
    const { manifest, paths, log, toolId } = this.options;
    if (!manifest) return { status: "not-installed" };
    const staging = join(paths.stagingDir, id);
    const payload = join(staging, "payload");
    const archive = join(staging, "resource.tar.gz");
    const installationDir = join(paths.versionsDir, manifest.resourceId);
    let moved = false;
    let published = false;
    let outcome: Partial<PreinstalledToolState> = {
      status: "not-installed",
      phase: undefined,
      downloadedBytes: undefined,
      error: undefined,
    };
    let errorKind: PreinstalledToolError = "runtime";
    const phase = (value: NonNullable<PreinstalledToolState["phase"]>) => {
      signal.throwIfAborted();
      if (this.flight?.id !== id) throw new Error("The preparation operation has failed");
      this.update({ status: "preparing", phase: value, error: undefined });
      log.info(undefined, "preparation stage", {
        toolId,
        operationId: id,
        resourceId: manifest.resourceId,
        phase: value,
      });
    };
    const logRenameRetry = (detail: { code: string; attempt: number; waitedMs: number }) =>
      log.warn(undefined, "The name change is occupied and waiting to be retried.", {
        toolId,
        operationId: id,
        resourceId: manifest.resourceId,
        ...detail,
      });
    try {
      if (
        !manifest.platforms.some(
          (target) => target.platform === process.platform && target.arch === process.arch,
        )
      )
        throw new PreinstalledToolFailure("unsupported", "Target platform does not match");
      await mkdir(payload, { recursive: true });
      await checkPreinstalledToolSpace(paths.stagingDir, manifest);
      await downloadPreinstalledTool({
        manifest,
        archive,
        signal,
        createNetwork: this.options.createNetwork,
        progress: (downloadedBytes) => {
          if (this.flight?.id === id && !signal.aborted) this.update({ downloadedBytes });
        },
        phase,
        operationId: id,
        log,
      });
      errorKind = "extract";
      phase("extracting");
      await extractPreinstalledArchive(archive, payload, manifest, signal);
      errorKind = "checksum";
      await validatePreinstalledFiles(payload, manifest);
      signal.throwIfAborted();
      errorKind = "extract";
      await rewritePreinstalledFiles({
        directory: payload,
        installationDir,
        manifest,
        signal,
        log,
      });
      // Move to the final directory first, and then perform the check through the same entrance. The installation path placeholder will be exactly the same as after release.
      errorKind = "runtime";
      await guardedRemoveDirectories([installationDir]);
      await renamePreinstalledPath(payload, installationDir, { signal, onRetry: logRenameRetry });
      moved = true;
      const record = preinstalledToolInstallationSchema.parse({
        schemaVersion: 1,
        toolId,
        resourceId: manifest.resourceId,
        version: manifest.version,
        platform: process.platform,
        arch: process.arch,
        installationDir,
        installedSizeBytes: manifest.installedSizeBytes,
        requiredFiles: manifest.requiredFiles,
        entries: manifest.entries,
        installedAt: new Date().toISOString(),
      });
      phase("checking");
      await this.checkRuntime(record, manifest, staging, signal);
      const temporaryRecord = join(staging, "installation.json");
      await writeFile(temporaryRecord, JSON.stringify(record));
      signal.throwIfAborted();
      // There is no await in the final cancellation check and submission admission; the atomic release that has been admitted must be settled first, and the successful record cannot be withdrawn.
      if (this.flight?.id !== id) throw new Error("The preparation operation has failed");
      this.flight.publishing = true;
      // Admitted publications do not respond to cancellation, and retry does not send a signal.
      await renamePreinstalledPath(temporaryRecord, paths.recordPath, { onRetry: logRenameRetry });
      published = true;
      for (const entry of record.entries) this.knownEntries.set(entry.name, entry);
      this.record = record;
      outcome = { status: "ready", phase: undefined, downloadedBytes: undefined, error: undefined };
      await this.syncEntries();
      log.info(undefined, "Installation and release completed", {
        toolId,
        operationId: id,
        resourceId: manifest.resourceId,
      });
    } catch (error) {
      if (!published)
        outcome = {
          status: signal.aborted ? "not-installed" : "failed",
          phase: undefined,
          downloadedBytes: undefined,
          error: signal.aborted ? undefined : classifyPreinstalledToolFailure(error, errorKind),
        };
      log.warn(undefined, signal.aborted ? "Preparation canceled" : "prepare to fail", {
        toolId,
        operationId: id,
        resourceId: manifest.resourceId,
        // If the operation fails, the simulation support status cannot be inferred; at the same time, the resources and host architecture are reserved for export log positioning.
        binaryArch: manifest.binaryArch,
        hostArch: process.arch,
        errorKind: classifyPreinstalledToolFailure(error, errorKind),
        error: String(error),
      });
    } finally {
      try {
        if (moved && !published) await guardedRemoveDirectories([installationDir]);
        await removePreinstalledDirectory(staging);
      } catch (error) {
        if (!published)
          outcome = {
            status: "failed",
            phase: undefined,
            downloadedBytes: undefined,
            // Cleanup errors cannot override causes identified during the installation phase; new ENOSPCs are still prioritized by the classifier.
            error: classifyPreinstalledToolFailure(error, outcome.error ?? "runtime"),
          };
        log.warn(undefined, "Preparing for temporary directory cleanup failed", {
          toolId,
          operationId: id,
          error: String(error),
        });
      }
    }
    return outcome;
  }
}
