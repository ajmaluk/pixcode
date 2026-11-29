/* eslint-disable max-lines -- Server lifecycle, initial install, migration, and uninstall commands share the same CLI parsing and safety boundaries. */
import { fork } from "node:child_process";
import { access, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, isAbsolute, join, resolve } from "node:path";
import type { Readable, Writable } from "node:stream";
import { isPublicPixCodeErrorCode, PIXCODE_VERSION } from "@pixcode/shared";
import { prepareServerCredentialFile } from "@pixcode/shared/credential-security";
import { SourceServerWorkspaceAliasRepo } from "@pixcode/services/node";
import {
  CORE_KILL_TIMEOUT_MS,
  CORE_READY_TIMEOUT_MS,
  CORE_STOP_GRACE_TIMEOUT_MS,
  SERVER_READY_WAIT_TIMEOUT_MS,
  SERVER_CREDENTIAL_FORMAT,
  SERVER_CREDENTIAL_FORMAT_ENV,
  controlRequestSchema,
  createStoppedServerStatus,
  serverStatusSchema,
  type ServerStatus,
} from "./contracts.js";
import { requestControl } from "./ipc/controlClient.js";
import type { ServiceDescriptor } from "./platform/serviceManager.js";
import {
  resolveCanonicalServerLayout,
  resolveServerLayout,
  validateUninstallTarget,
} from "./runtime/paths.js";
import { validateServerInstallOwnership } from "./runtime/installationOwnership.js";
import { createReleaseAgentWiring, type BundledAgentWiring } from "./runtime/agentWiring.js";
import { writeStableLauncher } from "./runtime/stableLauncher.js";
import {
  runLocalArchiveUpdateCommand,
  runUpdateCommand,
  type UpdateDaemonHandoff,
} from "./runtime/updateCommand.js";
import { DataRootLock } from "./runtime/lock.js";
import { ReleaseManager } from "./runtime/releaseManager.js";
import { createUpdateDaemonHandoff } from "./runtime/updateHandoff.js";
import {
  acquireUninstallLock,
  describeLockInspection,
  removeRunContentsExceptLock,
} from "./runtime/uninstallGuard.js";
import { readPersistedStatus, readPersistedStatusDetailed } from "./runtime/statusSnapshot.js";
import {
  isStoppedServerStatus,
  readStatusForStopWithoutControl,
  stopSupervisorAndWait,
  waitForServerStopped,
} from "./runtime/shutdownWait.js";
export { readPersistedStatus } from "./runtime/statusSnapshot.js";
import {
  hasLegacyServiceRegistration,
  unregisterInstalledService,
  unregisterLegacyServiceForRoot,
} from "./runtime/serviceInstallation.js";
import { ProxyStdioError, runProxyStdio } from "./server-core/proxyStdio.js";

export interface CliIO {
  stdout?: { write(value: string): void };
  stderr?: { write(value: string): void };
  confirm?: (prompt: string) => Promise<string>;
  legacyDelegate?: (argv: readonly string[]) => Promise<number>;
}

export interface ServerCliRuntimeOptions {
  bundledAgentWiring?: BundledAgentWiring | null;
  proxyStdioStreams?: { input: Readable; output: Writable };
  workspaceAliasRepo?: Pick<SourceServerWorkspaceAliasRepo, "retryFailedWorkspace">;
  /** process/service manager is the external boundary of the update coordinator; tests can inject a controlled implementation. */
  updateDaemonHandoff?: UpdateDaemonHandoff;
}

const stdout = (io: CliIO, value: unknown): void =>
  io.stdout?.write(`${typeof value === "string" ? value : JSON.stringify(value)}\n`);
const stderr = (io: CliIO, value: unknown): void =>
  io.stderr?.write(`${value instanceof Error ? value.message : String(value)}\n`);

async function acquireLifecycleCommandLock(
  layout: ReturnType<typeof resolveServerLayout>,
  conflictMessage: string,
): Promise<DataRootLock> {
  const lock = new DataRootLock(layout.updateLockFile);
  try {
    await lock.acquire();
    return lock;
  } catch (error) {
    if (error instanceof Error && error.message.includes("already running")) {
      throw new Error(conflictMessage, { cause: error });
    }
    throw error;
  }
}

export function serviceRegistrationEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.PIXCODE_SERVER_SKIP_SERVICE_REGISTRATION !== "1";
}

export function daemonStartupMode(env: NodeJS.ProcessEnv = process.env): "service" | "fallback" {
  return serviceRegistrationEnabled(env) ? "service" : "fallback";
}

export function isRegisteredServiceEntry(args: readonly string[]): boolean {
  return args.includes("--service-entry");
}

export const SERVER_SERVICE_ARGS = ["serve", "--supervisor"] as const;

export function shouldRegisterService(
  daemonRequested: boolean,
  supervisorProcess: boolean,
): boolean {
  return daemonRequested && !supervisorProcess;
}

export async function runServerCli(
  argv: readonly string[],
  io: CliIO = {},
  runtimeOptions: ServerCliRuntimeOptions = {},
): Promise<number> {
  const json = argv.includes("--json");
  try {
    const parsed = parseServerCliArguments(argv);
    const command = parsed.argv[0];
    if (command === "version" || command === "--version") {
      // Bug reason: `Server --version` previously fell through to the legacy delegate, so the actual output depended on the sibling Agent
      // `pixcode.cjs` and Desktop probe could not reliably determine Server compatibility.
      stdout(io, json ? { product: "pixcode-server", version: PIXCODE_VERSION } : PIXCODE_VERSION);
      return 0;
    }
    const proxyStdioRequested =
      command === "proxy-stdio" || (command === "server" && parsed.argv[1] === "proxy-stdio");
    const migrateRetryRequested = command === "migrate" && parsed.argv[1] === "retry";
    if (!command) {
      return await (io.legacyDelegate?.(parsed.argv) ?? delegateLegacyCli(parsed.argv, io));
    }
    // Symlink aliases of the same physical data-root derive different control endpoints and OS service
    // identities. Lifecycle commands converge the root before I/O so a second Supervisor does not bypass probing and register twice.
    const layout =
      ["serve", "status", "stop", "restart", "update", "uninstall"].includes(command) ||
      proxyStdioRequested ||
      migrateRetryRequested
        ? await resolveCanonicalServerLayout(parsed.layout.serverRoot)
        : parsed.layout;
    if (["serve", "update"].includes(command) && parsed.argv.includes("--prepare-credentials")) {
      // Desktop's online update runs before ensureDaemon; the candidate Core also needs the same persistent key prepared before startup.
      // When the shared store is already pinned to the system keyring by Desktop on the same machine, fall back to Server's own store (ZCT-2120452663971209216);
      // Core startup selects the credential file using the same fact.
      await prepareServerCredentialFile({
        sharedFilePath: layout.sharedCredentialsFile,
        serverFilePath: layout.serverCredentialsFile,
      });
    }
    if (proxyStdioRequested) {
      try {
        await runProxyStdio({
          layout,
          input: runtimeOptions.proxyStdioStreams?.input ?? process.stdin,
          output: runtimeOptions.proxyStdioStreams?.output ?? process.stdout,
        });
        return 0;
      } catch (error) {
        const code = error instanceof ProxyStdioError ? error.code : "proxy-stdio-failed";
        io.stderr?.write(
          `${JSON.stringify({ ok: false, code, error: error instanceof Error ? error.message : String(error) })}\n`,
        );
        return 1;
      }
    }
    if (migrateRetryRequested) {
      const pathIndex = parsed.argv.indexOf("--path");
      const workspacePath = pathIndex >= 0 ? parsed.argv[pathIndex + 1] : undefined;
      if (!workspacePath) throw new Error("migrate retry requires --path");
      if (!isAbsolute(workspacePath)) throw new Error("migrate retry --path must be absolute");
      const result = await (
        runtimeOptions.workspaceAliasRepo ?? new SourceServerWorkspaceAliasRepo()
      ).retryFailedWorkspace(workspacePath);
      stdout(io, json ? { ok: true, ...result } : `Migration recovered: ${result.canonicalKey}`);
      return 0;
    }
    switch (command) {
      case "serve":
        return await runServe(parsed.argv.slice(1), io, json, layout, runtimeOptions);
      case "stop":
        // Bug reason: runControl does not accept argv, so `stop --wait` was treated as an ack-style stop and returned immediately,
        // causing Desktop to report "stopped" while the remote still held the lock. `--wait` must go through unified stop waiting.
        if (parsed.argv.includes("--wait")) return await runStopAndWait(io, layout);
        return await runControl(command, io, json, {}, layout);
      case "restart": {
        // Shares the same lifecycle command lock as update / uninstall: when multiple clients or terminals run concurrently,
        // restart must not stop a service currently owned by an update or uninstall. Fail immediately without waiting or stopping when the lock is held, reusing uninstall's conflict output.
        const restartLock = await acquireLifecycleCommandLock(
          layout,
          "A PixCode Server update is already running",
        );
        try {
          return await runRestart(io, json, layout, runtimeOptions);
        } finally {
          await restartLock.release();
        }
      }
      case "status":
      case "running-tasks":
        return await runControl(command, io, json, {}, layout);
      case "update": {
        const updateLock = await acquireLifecycleCommandLock(
          layout,
          "Another PixCode Server update is already running",
        );
        const updateDaemonHandoff =
          runtimeOptions.updateDaemonHandoff ?? createUpdateDaemonHandoff();
        try {
          if (parsed.argv.includes("--from-archive")) {
            return await runLocalArchiveUpdateCommand(
              parsed.argv,
              io,
              json,
              layout,
              () => requestApplyUpdate(layout, parsed.argv.includes("--force")),
              updateDaemonHandoff,
            );
          }
          return await runUpdateCommand(
            parsed.argv,
            io,
            json,
            layout,
            () => requestApplyUpdate(layout, parsed.argv.includes("--force")),
            updateDaemonHandoff,
          );
        } finally {
          await updateLock.release();
        }
      }
      case "uninstall": {
        const uninstallLock = await acquireLifecycleCommandLock(
          layout,
          "A PixCode Server update is already running",
        );
        try {
          return await runUninstall(io, json, layout);
        } finally {
          await uninstallLock.release();
        }
      }
      default:
        return await (io.legacyDelegate?.(parsed.argv) ?? delegateLegacyCli(parsed.argv, io));
    }
  } catch (error: unknown) {
    if (json) {
      const structured =
        error && typeof error === "object"
          ? (error as { code?: unknown; retryable?: unknown })
          : null;
      const publicCode = isPublicPixCodeErrorCode(structured?.code) ? structured.code : undefined;
      stdout(io, {
        ok: false,
        ...(publicCode ? { code: publicCode } : {}),
        ...(publicCode && typeof structured?.retryable === "boolean"
          ? { retryable: structured.retryable }
          : {}),
        error: error instanceof Error ? error.message : String(error),
      });
    } else stderr(io, error);
    return 1;
  }
}

function parseServerCliArguments(argv: readonly string[]): {
  argv: readonly string[];
  layout: ReturnType<typeof resolveServerLayout>;
} {
  const rootOptionIndexes = argv.flatMap((value, index) =>
    value === "--server-root" ? [index] : [],
  );
  if (rootOptionIndexes.length > 1) throw new Error("--server-root may only be specified once");
  const rootOptionIndex = rootOptionIndexes[0];
  if (rootOptionIndex === undefined) return { argv, layout: resolveServerLayout() };
  const serverRoot = argv[rootOptionIndex + 1];
  if (!serverRoot) throw new Error("--server-root requires an absolute path");
  if (!isAbsolute(serverRoot)) throw new Error("--server-root must be an absolute path");
  return {
    argv: argv.filter(
      (_value, index) => index !== rootOptionIndex && index !== rootOptionIndex + 1,
    ),
    layout: resolveServerLayout(serverRoot),
  };
}

async function runServe(
  args: readonly string[],
  io: CliIO,
  json: boolean,
  layout: ReturnType<typeof resolveServerLayout>,
  runtimeOptions: ServerCliRuntimeOptions,
): Promise<number> {
  const daemonRequested = args.includes("--daemon");
  const supervisorProcess = args.includes("--supervisor");
  if (shouldRegisterService(daemonRequested, supervisorProcess)) {
    // Only adopt Supervisor failure records written after this startup began (R2 §7.1).
    const startupStartedAt = Date.now();
    let startupMode = daemonStartupMode();
    const platform =
      process.platform === "darwin" || process.platform === "linux" ? process.platform : "win32";
    if (startupMode === "service") {
      const { isServiceManagerAvailable } = await import("./platform/serviceManager.js");
      if (!(await isServiceManagerAvailable(platform))) {
        // Bug reason: SSH previously equated transport type with "must have systemd --user/launchd".
        // Containers, minimal systems, and non-interactive sessions without a user bus therefore always failed to connect after install.
        startupMode = "fallback";
      }
    }
    const legacyIdentityMigration =
      startupMode === "service" && (await hasLegacyServiceRegistration(layout));
    const existing = await readControlStatus(layout, 500);
    if (existing && (existing.state === "ready" || existing.state === "starting")) {
      // Bug reason: fallback can now be the normal result of a systemd load failure. Old logic stopped an idle fallback
      // when the service manager was available and re-registered, only to fail registration again on reconnect and restart;
      // when tasks were running it errored out and blocked connection. Always reuse a live daemon; only legacy identity services on the same root still need migration.
      if (!legacyIdentityMigration) {
        // Bug reason: reusing a starting Supervisor used to exit 0 immediately with port:null, while Desktop only accepts
        // a success result with a port, reporting "did not report a valid ingress port" while the daemon still became ready.
        const reused = existing.state === "ready" ? existing : await waitForControlReady(layout);
        if (json) stdout(io, reused);
        else
          stdout(io, `PixCode Server ${reused.state} at ${reused.host ?? ""}:${reused.port ?? ""}`);
        return 0;
      }
      if (existing.runningTaskCount > 0) {
        throw new Error(
          `Cannot replace legacy service daemon while ${existing.runningTaskCount} task(s) are running; stop the server first`,
        );
      }
      // A legacy-identity daemon holds the data-root lock; registering and starting a new identity directly would only
      // spawn a Supervisor that immediately hits a lock conflict. Drain the old daemon when idle before registering the new identity.
      await stopSupervisorAndWait(layout, "legacy service migration");
    } else if (existing?.state === "stop-failed" && existing.pid === null) {
      // Bug reason: a stop-failed Supervisor still holds the lock and control socket after observing a late Core terminal state;
      // starting directly causes a lock conflict and the device cannot recover without manual stop. When no Core is alive,
      // let the original owner close out via the stop contract; if pid still exists, do not send stop and let the lock fail closed.
      await stopSupervisorAndWait(layout, "stop-failed restart");
    }
    // An existing Supervisor that was neither reused nor stopped (e.g. crash-loop-stopped) is still running and holding the lock;
    // surface its live state from control if waiting fails.
    const unreusedSupervisor =
      existing &&
      existing.state !== "ready" &&
      existing.state !== "starting" &&
      !(existing.state === "stop-failed" && existing.pid === null)
        ? existing
        : undefined;
    const baselineUpdatedAt = (await readPersistedStatus(layout))?.updatedAt ?? 0;
    let serviceStarted = false;
    let serviceFallbackReason: string | undefined;
    let childEarlyExit: { code: number | null; signal: NodeJS.Signals | null } | undefined;
    let reapForkedSupervisor: (() => Promise<void>) | undefined;
    let registeredServiceDescriptor: ServiceDescriptor | undefined;
    if (startupMode === "service") {
      const {
        createDaemonServiceDescriptor,
        isServiceLoadFailure,
        registerService,
        serviceDescriptorPath,
      } = await import("./platform/serviceManager.js");
      await writeStableLauncher(layout, platform, {
        command: process.execPath,
        entry: process.argv[1] ?? fileURLToPath(import.meta.url),
      });
      const descriptor = createDaemonServiceDescriptor({ platform, layout });
      await mkdir(layout.serviceDir, { recursive: true, mode: 0o700 });
      const descriptorPath = serviceDescriptorPath(layout, descriptor);
      await writeFile(descriptorPath, descriptor.content, "utf8");
      await unregisterLegacyServiceForRoot(layout);
      try {
        await registerService(descriptor, descriptorPath);
        serviceStarted = true;
        registeredServiceDescriptor = descriptor;
      } catch (error) {
        // Bug reason: capability probing only proves the user manager's bus is reachable. `enable` reads the unit using the manager's
        // own group list and mount view; groups added after manager startup or the manager's private /tmp can prevent it from seeing server root.
        // The old rule returned this failure directly so every SSH reconnect failed, while detached fallback on the same root works fine.
        // On load-stage failure no unit was started, so fall back and surface the reason; on start-stage failure the unit is already enabled,
        // and unstaged errors (launchd / Task Scheduler) cannot confirm state, so rethrow them as-is.
        if (!isServiceLoadFailure(error)) throw error;
        serviceFallbackReason = (error as Error).message.trim();
        if (!json)
          stderr(io, `Starting PixCode Server in detached fallback mode: ${serviceFallbackReason}`);
      }
    }
    if (!serviceStarted) {
      // Bug reason: when archive bootstrap coordinates an update, import.meta.url points to the temporary extract directory,
      // which is cleaned up after handoff. Fallback must reuse the real argv entrypoint of the target release.
      const supervisorEntry = process.argv[1] ?? fileURLToPath(import.meta.url);
      const child = fork(
        supervisorEntry,
        [...SERVER_SERVICE_ARGS, "--server-root", layout.serverRoot],
        {
          detached: true,
          stdio: "ignore",
          env: {
            ...process.env,
            PIXCODE_DATA_BASE_DIR: layout.dataBaseDir,
            PIXCODE_SERVER_ROOT: layout.serverRoot,
          },
        },
      );
      child.unref();
      // Supervisor is a standalone daemon and does not need to keep the CLI<->Supervisor IPC channel open;
      // close it so the one-shot `serve --daemon` CLI actually exits after returning ready.
      child.disconnect();
      // The child Supervisor starts detached with stdio ignored, so startup failures like lock conflicts exit silently;
      // record early-exit info so the wait loop reports the real cause immediately.
      const childExited = new Promise<void>((resolve) => {
        child.once("exit", (code, signal) => {
          childEarlyExit = { code, signal };
          resolve();
        });
      });
      reapForkedSupervisor = async () => {
        // An unref'd child no longer keeps the event loop alive; without re-ref'ing, CLI would exit silently before `exit` arrives.
        child.ref();
        child.kill("SIGKILL");
        await childExited;
      };
    }
    // Bug reason (ZCT-2117253090228297728 / ZCT-2117275161536565248): when no status was written during this startup, the error only had the generic first sentence,
    // while the real causes were remote: existing Supervisor stuck in crash-loop-stopped, new Supervisor failed before writing status (fallback output
    // discarded by stdio:ignore, OS service only in journal), or unit failed to exec/killed. Enrich wait failures with all facts known to CLI.
    const readStartupFailureFacts = async (): Promise<string[]> => {
      const facts: string[] = [];
      if (unreusedSupervisor) {
        facts.push(
          `running supervisor: state=${unreusedSupervisor.state}${unreusedSupervisor.lastExitReason ? `, last exit: ${unreusedSupervisor.lastExitReason}` : ""}`,
        );
      }
      const supervisorFailure = await readSupervisorStartupFailure(layout, startupStartedAt);
      if (supervisorFailure) facts.push(`supervisor: ${supervisorFailure}`);
      if (registeredServiceDescriptor) {
        const { describeServiceState } = await import("./platform/serviceManager.js");
        const serviceState = await describeServiceState(registeredServiceDescriptor);
        if (serviceState) facts.push(`service: ${serviceState}`);
      }
      return facts;
    };
    let started: ServerStatus;
    try {
      started = await waitForPersistedStatus(
        layout,
        "ready",
        baselineUpdatedAt,
        () =>
          childEarlyExit
            ? `PixCode Server daemon exited before ready (code=${childEarlyExit.code ?? "null"} signal=${childEarlyExit.signal ?? "none"})`
            : undefined,
        serviceStarted,
        readStartupFailureFacts,
      );
    } catch (error) {
      // Bug reason: after CLI gives up waiting, a slow cold-starting fallback Supervisor would still acquire the lock and become ready,
      // contradicting the caller's failure, and an update rollback's stop might miss it before control listens and then contend on the lock.
      // Because the fallback Supervisor was forked by this CLI, CLI is its sole owner: SIGKILL it and wait for exit before reporting failure
      // (Core closes on IPC disconnect and any stale lock is taken over by the next owner). OS services are owned by the service manager; do not overreach.
      await reapForkedSupervisor?.();
      throw error;
    }
    // Fallback reason belongs only to this startup result and is not written to status.json.
    if (json) stdout(io, serviceFallbackReason ? { ...started, serviceFallbackReason } : started);
    else
      stdout(io, `PixCode Server ${started.state} at ${started.host ?? ""}:${started.port ?? ""}`);
    process.stdin.pause();
    process.stdin.destroy();
    return 0;
  }
  const daemon = supervisorProcess;
  const { Supervisor } = await import("./supervisor/supervisor.js");
  const serviceRegistered = supervisorProcess && isRegisteredServiceEntry(args);
  // Record diagnostics for failures before writing the first status (reading current, install ownership, acquiring data-root lock)
  // so the `serve --daemon` CLI can include them in error details; foreground serve reports directly to the user and needs no record.
  const recordStartupFailure = async (error: unknown): Promise<never> => {
    if (supervisorProcess) await recordSupervisorStartupFailure(layout, error);
    throw error;
  };
  const executingRelease = await new ReleaseManager(layout)
    .readCurrent()
    .catch(recordStartupFailure);
  const executingEntry = process.argv[1] ?? fileURLToPath(import.meta.url);
  const executingReleaseDir = dirname(dirname(resolve(executingEntry)));
  const supervisorReleaseId =
    executingRelease?.releaseId &&
    resolve(executingRelease.releaseDir) === resolve(executingReleaseDir)
      ? executingRelease.releaseId
      : undefined;
  let foregroundStopped: (() => void) | undefined;
  const supervisor = new Supervisor({
    layout,
    launcher: {
      launch: (generation, release) => {
        const runtimeRoot = release?.releaseDir ? join(release.releaseDir, "runtime") : null;
        const corePath = runtimeRoot
          ? join(runtimeRoot, "server-core.js")
          : fileURLToPath(new URL("./server-core.js", import.meta.url));
        const runtimeNode = runtimeRoot
          ? join(runtimeRoot, process.platform === "win32" ? "node.exe" : "node")
          : process.execPath;
        const inheritedEnv = {
          ...process.env,
          PIXCODE_DATA_BASE_DIR: layout.dataBaseDir,
          PIXCODE_SERVER_ROOT: layout.serverRoot,
        };
        const releaseWiring = runtimeRoot
          ? createReleaseAgentWiring(runtimeRoot, runtimeNode, inheritedEnv)
          : runtimeOptions.bundledAgentWiring;
        return fork(corePath, [String(generation)], {
          execPath: runtimeNode,
          env: {
            ...inheritedEnv,
            [SERVER_CREDENTIAL_FORMAT_ENV]: String(SERVER_CREDENTIAL_FORMAT),
            ...releaseWiring,
            ...(runtimeRoot ? { PIXCODE_SERVER_RUNTIME_ROOT: runtimeRoot } : {}),
            ...(release?.releaseId ? { PIXCODE_SERVER_RELEASE_ID: release.releaseId } : {}),
          },
          stdio: ["ignore", "ignore", "ignore", "ipc"],
        });
      },
    },
    version: PIXCODE_VERSION,
    ...(supervisorReleaseId ? { supervisorReleaseId } : {}),
    serviceRegistered,
    onStopped: () => {
      process.stdin.pause();
      foregroundStopped?.();
      if (supervisorProcess) process.disconnect?.();
    },
    // After losing server root, the control server is still listening so `return` will not exit; closing it would delete the new owner's socket by path.
    // A missing lock file is an abnormal exit: the OS service restarts the real owner via Restart=on-failure / KeepAlive.
    // Bug reason: also exiting 1 when the lock was taken by another owner caused two hosts sharing home to treat each other's live lock as stale,
    // making both service managers restart in turn and kill Core every round. The new owner is already running, so exit 0 to prevent service manager restarts.
    onServerRootLost: (loss) => process.exit(loss === "missing" ? 1 : 0),
  });
  await supervisor.start().catch(recordStartupFailure);
  let status: ServerStatus;
  try {
    status = await waitForSupervisorReady(supervisor);
  } catch (error) {
    // When Core enters crash-loop, do not throw directly to the CLI top level: the control socket still keeps the event loop alive
    // so the foreground process hangs; after Ctrl+C (signal handlers are not registered yet, so default SIGKILL/SIGINT applies),
    // lock files and sockets remain and subsequent serves always fail with "already running".
    // Stop Supervisor first to close out the lock and socket before rethrowing.
    await supervisor.stop("startup-failed").catch(() => undefined);
    throw error;
  }
  if (json) stdout(io, status);
  else stdout(io, `PixCode Server ${status.state} at ${status.host ?? ""}:${status.port ?? ""}`);
  await new Promise<void>((resolve) => {
    foregroundStopped = resolve;
    if (!daemon) {
      const finish = () => {
        void supervisor.stop("signal").then(() => resolve());
      };
      process.once("SIGINT", finish);
      process.once("SIGTERM", finish);
    }
  });
  return 0;
}

// The worst-case server-side path for apply-update includes old Core stop, new Core ready wait, new Core rollback stop,
// old Core ready wait, and another stop after old Core ready timeout — three stop budgets plus two ready budgets,
// plus margin for current/pending file operations and IPC scheduling. Client timeout must cover the full rollback path,
// otherwise CLI falsely reports timeout while update is still running in the background (R2-CLI-08).
export const APPLY_UPDATE_TIMEOUT_MS =
  3 * (CORE_STOP_GRACE_TIMEOUT_MS + CORE_KILL_TIMEOUT_MS) + 2 * CORE_READY_TIMEOUT_MS + 30_000;

async function requestApplyUpdate(
  layout: ReturnType<typeof resolveServerLayout>,
  force: boolean,
): Promise<unknown> {
  return await requestControl(
    layout.controlEndpoint,
    { command: "apply-update", ...(force ? { force: true } : {}) },
    APPLY_UPDATE_TIMEOUT_MS,
  );
}

async function runControl(
  command: string,
  io: CliIO,
  json: boolean,
  extra: Record<string, unknown> = {},
  layout = resolveServerLayout(),
): Promise<number> {
  const request = controlRequestSchema.parse({ id: "cli", command, ...extra });
  let result: unknown;
  try {
    result = await requestControl(
      layout.controlEndpoint,
      request,
      command === "apply-update" ? APPLY_UPDATE_TIMEOUT_MS : undefined,
    );
  } catch (error: unknown) {
    if (command === "status") {
      const persisted = await readPersistedStatusDetailed(layout);
      result = persisted.status ?? createStoppedServerStatus(PIXCODE_VERSION);
    } else if (command === "stop") {
      // Missing snapshot means the daemon never wrote status; report as stopped.
      result =
        (await readStatusForStopWithoutControl(layout, error)) ??
        createStoppedServerStatus(PIXCODE_VERSION);
    } else {
      throw error;
    }
  }
  if (json) stdout(io, result);
  else stdout(io, result ?? "ok");
  return 0;
}

/**
 * `stop --wait`: emits final ServerStatus only after the data-root lock is released and status is a stopped snapshot newer than baseline (R2 §8.1).
 * Succeeds immediately when the daemon is not running (missing or stale lock); stop-failed and control timeouts fail with public error codes.
 */
async function runStopAndWait(
  io: CliIO,
  layout: ReturnType<typeof resolveServerLayout>,
): Promise<number> {
  await stopSupervisorAndWait(layout, "stop");
  const persisted = await readPersistedStatusDetailed(layout);
  const status = persisted.status;
  // If Supervisor died, the snapshot may still show its pre-death ready state; output only the final "stopped" fact.
  stdout(
    io,
    isStoppedServerStatus(status)
      ? status
      : createStoppedServerStatus(PIXCODE_VERSION, {
          serviceRegistered: status?.serviceRegistered ?? false,
        }),
  );
  return 0;
}

/**
 * Full process-tree restart (R2 §8.1), coordinated by the invoking CLI rather than self-bootstrapping inside the lock-holding Supervisor.
 *
 * Bug reason: the old `restart` only told Supervisor over control to swap Core in-process, leaving Supervisor and crash budget unchanged;
 * when daemon was not running or Supervisor had died leaving a stale socket, it errored directly and `crash-loop-stopped` could not recover.
 * Now we first close out any existing Supervisor with unified stop-wait (missing or stale lock means not running, so skip stop;
 * a new `stop-failed` fails with a public code without starting a new instance), then start via `serve --daemon` and wait for ready.
 * This process runs from the current release via the stable launcher, reusing the same environment detection (OS service / detached fallback).
 */
async function runRestart(
  io: CliIO,
  json: boolean,
  layout: ReturnType<typeof resolveServerLayout>,
  runtimeOptions: ServerCliRuntimeOptions,
): Promise<number> {
  await stopSupervisorAndWait(layout, "restart");
  return await runServe(["--daemon"], io, json, layout, runtimeOptions);
}

async function runUninstall(
  io: CliIO,
  json: boolean,
  layout: ReturnType<typeof resolveServerLayout>,
): Promise<number> {
  const first = await (io.confirm?.("Type DELETE to uninstall PixCode Server: ") ??
    Promise.resolve(""));
  if (first !== "DELETE") throw new Error("Uninstall cancelled");
  const second = await (io.confirm?.("Type DELETE again to confirm: ") ?? Promise.resolve(""));
  if (second !== "DELETE") throw new Error("Uninstall cancelled");
  // Never use the same --server-root as both the allowlist root and the deletion target: containment
  // always holds, so any absolute directory could be recursively deleted. Validate install ownership before stopping the service.
  const ownership = await validateServerInstallOwnership(layout);
  try {
    await runControl("confirm-uninstall", io, json, { confirmation: "DELETE" }, layout);
  } catch (error: unknown) {
    const persisted = await readPersistedStatusDetailed(layout);
    if (isStoppedServerStatus(persisted.status))
      return await finishUninstall(io, json, layout, ownership);
    const lockInspection = await new DataRootLock(layout.lockFile).inspect();
    if (lockInspection.state === "active") {
      throw new Error(`Cannot uninstall while Server lock is held by pid ${lockInspection.pid}`, {
        cause: error,
      });
    }
    if (lockInspection.state === "invalid" || lockInspection.state === "unreadable") {
      throw new Error(
        `Cannot verify Server shutdown before uninstall (${describeLockInspection(lockInspection)})`,
        { cause: error },
      );
    }
  }
  await waitForServerStopped(layout);
  return await finishUninstall(io, json, layout, ownership);
}

async function finishUninstall(
  io: CliIO,
  json: boolean,
  layout: ReturnType<typeof resolveServerLayout>,
  ownership: Awaited<ReturnType<typeof validateServerInstallOwnership>>,
): Promise<number> {
  await unregisterInstalledService(layout);
  const uninstallLock = await acquireUninstallLock(layout);
  // Root cause: deleting install.json generates a new device identity while data remains, causing the App to archive the old connection and split out a new device.
  // Official uninstall only removes runtime assets; identity is preserved with user data, and uninstalled state remains guarded by uninstalled.json.
  const uninstallEntries = [
    "releases",
    "run",
    "cache",
    "bin",
    "service",
    "current.json",
    "pending.json",
    "downgrade.json",
    "uninstalled.json",
    "update-transaction.json",
    "node",
    "pixcode-server.cjs",
    "agents",
    "build",
    "tools",
  ] as const;
  try {
    for (const entry of uninstallEntries) {
      const target = validateUninstallTarget(
        ownership.canonicalServerRoot,
        join(ownership.canonicalServerRoot, entry),
      );
      if (!target.ok || !target.canonicalPath) {
        throw new Error(`Unsafe uninstall target: ${target.reason ?? "unknown"}`);
      }
      if (entry === "run") {
        await removeRunContentsExceptLock(layout);
      } else {
        await rm(target.canonicalPath, { recursive: true, force: true });
      }
    }
    const preservedPaths = (await readdir(ownership.canonicalServerRoot))
      .filter((entry) => entry !== "run")
      .sort();
    // server root may be explicitly specified by the user, so we cannot recursively delete unknown contents. Uninstall only cleans
    // the PixCode allowlist above and records preserved entries in the result for user auditing. Write the marker before releasing the lock
    // so a concurrent Supervisor also fails closed during the final window when removing the run directory.
    await writeFile(
      layout.uninstalledFile,
      `${JSON.stringify({ uninstalled: true, uninstalledAt: Date.now(), version: PIXCODE_VERSION, preservedPaths }, null, 2)}\n`,
      { encoding: "utf8", mode: 0o600 },
    );
    await uninstallLock.release();
    await rm(layout.runDir, { recursive: true, force: true });
    if (json) stdout(io, { uninstalled: true, preservedPaths });
    else stdout(io, "uninstalled");
    return 0;
  } catch (error: unknown) {
    await uninstallLock.release().catch(() => undefined);
    throw error;
  }
}

// Bug reason: when Core failed to start, Supervisor already wrote the reason to status, yet CLI wait failures only reported
// "Timed out waiting for Server ready", so 3.16.2 remote timeout tickets could not tell why Core failed to start.
// On failure, append state and lastExitReason written by this startup; stale pre-startup snapshots must not masquerade as this run's cause.
function describeStartupStatus(status: ServerStatus | null, minUpdatedAt: number): string {
  if (!status || status.updatedAt <= minUpdatedAt) return "";
  return ` (state=${status.state}${status.lastExitReason ? `, last exit: ${status.lastExitReason}` : ""})`;
}

// Appended Core reasons may contain permission denied, ECONNREFUSED, timeout, etc.; Desktop guessing category from text
// would change the UI title. Explicitly attach the error code matching the original first sentence (consistent with Desktop's prior classification); details are display-only.
function startupWaitError(
  message: string,
  code: "remote-connection-timeout" | "remote-connection-unknown",
): Error {
  return Object.assign(new Error(message), { code });
}

async function waitForPersistedStatus(
  layout: ReturnType<typeof resolveServerLayout>,
  expectedState: "ready" | "stopped",
  minUpdatedAt = 0,
  /** Non-empty return value indicates the waited target failed, containing the error prefix; status details are appended by this function. */
  readEarlyFailure?: () => string | undefined,
  expectedServiceRegistered?: boolean,
  /** When no status was written during this startup, use these facts for failure details (R2 §7.1); only called on failure. */
  readFailureFacts?: () => Promise<string[]>,
): Promise<ServerStatus> {
  const describeFailureFacts = async (): Promise<string> => {
    const facts = (await readFailureFacts?.().catch(() => [])) ?? [];
    return facts.length > 0 ? ` (${facts.join("; ")})` : "";
  };
  const deadline = Date.now() + SERVER_READY_WAIT_TIMEOUT_MS;
  let lastStatus: ServerStatus | null = null;
  while (Date.now() < deadline) {
    const status = await readPersistedStatus(layout);
    if (
      status?.state === expectedState &&
      status.updatedAt > minUpdatedAt &&
      (expectedServiceRegistered === undefined ||
        status.serviceRegistered === expectedServiceRegistered)
    )
      return status;
    lastStatus = status ?? lastStatus;
    const earlyFailure = readEarlyFailure?.();
    if (earlyFailure) {
      // The final status written by Supervisor before exiting may arrive after this poll; read once more before reporting.
      const detail =
        describeStartupStatus((await readPersistedStatus(layout)) ?? lastStatus, minUpdatedAt) ||
        (await describeFailureFacts());
      throw startupWaitError(
        `${earlyFailure}${detail || `; check ${layout.statusFile} for details`}`,
        "remote-connection-unknown",
      );
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
  }
  const detail = describeStartupStatus(lastStatus, minUpdatedAt) || (await describeFailureFacts());
  throw startupWaitError(
    `Timed out waiting for Server ${expectedState}${detail}`,
    "remote-connection-timeout",
  );
}

// Diagnostic record when Supervisor fails before writing its first status (R2 §7.1). A failed instance holds no lock and must not write status.json;
// this record is only for `serve --daemon` CLI error details, no state logic reads it, and write failures do not mask the original error.
async function recordSupervisorStartupFailure(
  layout: ReturnType<typeof resolveServerLayout>,
  error: unknown,
): Promise<void> {
  const message = (error instanceof Error ? error.message : String(error)).trim().slice(0, 300);
  const temporary = `${layout.supervisorStartupFailureFile}.${process.pid}.tmp`;
  try {
    await mkdir(layout.runDir, { recursive: true, mode: 0o700 });
    await writeFile(
      temporary,
      `${JSON.stringify({ pid: process.pid, version: PIXCODE_VERSION, at: Date.now(), message })}\n`,
      { encoding: "utf8", mode: 0o600 },
    );
    await rename(temporary, layout.supervisorStartupFailureFile);
  } catch {
    await rm(temporary, { force: true }).catch(() => undefined);
  }
}

/** Reads failure records with `at` not earlier than `since`; records left from before this startup must not masquerade as this run's cause. */
async function readSupervisorStartupFailure(
  layout: ReturnType<typeof resolveServerLayout>,
  since: number,
): Promise<string | undefined> {
  try {
    const record = JSON.parse(await readFile(layout.supervisorStartupFailureFile, "utf8")) as {
      at?: unknown;
      message?: unknown;
    };
    if (typeof record.at !== "number" || record.at < since) return undefined;
    return typeof record.message === "string" && record.message.trim()
      ? record.message.trim()
      : undefined;
  } catch {
    return undefined;
  }
}

// The reused Supervisor is already running, so control reflects its live state; status.json may be a stale ready snapshot
// from an old Supervisor (with a dead port) and cannot be used as readiness proof when reusing.
async function waitForControlReady(
  layout: ReturnType<typeof resolveServerLayout>,
): Promise<ServerStatus> {
  const deadline = Date.now() + SERVER_READY_WAIT_TIMEOUT_MS;
  let lastStatus: ServerStatus | null = null;
  while (Date.now() < deadline) {
    const status = await readControlStatus(layout, 500);
    if (status?.state === "ready") return status;
    lastStatus = status ?? lastStatus;
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
  }
  // Reusing a running Supervisor, so control returns its current state; no startup baseline filtering needed.
  throw startupWaitError(
    `Timed out waiting for Server ready${describeStartupStatus(lastStatus, 0)}`,
    "remote-connection-timeout",
  );
}

async function waitForSupervisorReady(supervisor: {
  status: () => ServerStatus;
}): Promise<ServerStatus> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const status = supervisor.status();
    if (status.state === "ready") return status;
    if (status.state === "crash-loop-stopped")
      throw new Error("Server Core entered crash-loop-stopped");
    await new Promise<void>((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("Timed out waiting for Server Core ready");
}

async function readControlStatus(
  layout: ReturnType<typeof resolveServerLayout>,
  timeoutMs: number,
): Promise<ServerStatus | null> {
  try {
    const result = await requestControl(layout.controlEndpoint, { command: "status" }, timeoutMs);
    return serverStatusSchema.parse(result);
  } catch {
    return null;
  }
}

async function delegateLegacyCli(argv: readonly string[], io: CliIO): Promise<number> {
  const candidate =
    process.env.PIXCODE_LEGACY_CLI_ENTRY?.trim() ||
    join(dirname(fileURLToPath(import.meta.url)), "pixcode.cjs");
  try {
    await access(candidate);
  } catch {
    stdout(io, argv.length ? `Unknown command: ${argv[0]}` : "PixCode TUI");
    return argv.length ? 1 : 0;
  }
  const child = fork(candidate, [...argv], { stdio: "inherit" });
  return await new Promise<number>((resolve) => child.once("exit", (code) => resolve(code ?? 1)));
}
