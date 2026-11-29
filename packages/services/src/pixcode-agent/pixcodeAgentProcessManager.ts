import { createAgentStderrTail } from "#src/pixcode-agent/agentStderrCollector.js";
import { PIXCODE_PREINSTALLED_TOOLS_AVAILABLE_ENV } from "@pixcode/shared/preinstalled-tools";
import { spawnWindowsRuntimeHost } from "#src/windows-runtime-host/index.js";
import { localRuntimeNetworkCapture } from "#src/pixcode-agent/localRuntimeNetworkCapture.js";
import { resolvePixCodeAgentSpawnCwd } from "#src/pixcode-agent/pixcodeAgentSpawnCwd.js";
import type { PixCodeAgentStorageStartupSnapshot } from "#src/pixcode-agent/pixcodeAgent.js";
/* eslint-disable max-lines -- pixcodeAgentProcessManager centrally maintains agent sub-process startup, reuse, timeout recycling and runtime identity. Splitting will expand the process life cycle status synchronization area */
import { spawn } from "node:child_process";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { Emitter } from "@pixcode/rpc";
import { GEN_UI_OUTPUT_DIRECTORY, GEN_UI_OUTPUT_ROOT_ENV } from "@pixcode/shared/node";
import { getAppConfigDir, getPixCodeDataRootDir } from "#src/paths.js";
import {
  parsePixCodeProcessDiagnostic,
  PIXCODE_AGENT_LIFECYCLE_LOG_MARKER,
  PIXCODE_PROCESS_DIAGNOSTIC_NAME_MAX_CHARS,
  PIXCODE_PROCESS_DIAGNOSTIC_MESSAGE_MAX_CHARS,
  PIXCODE_PROCESS_DIAGNOSTIC_STACK_MAX_CHARS,
} from "@pixcode/shared/process-diagnostic";
import {
  classifyAgentProcessExitCause,
  redactAgentDiagnosticSecrets,
  type AgentProcessExitCause,
} from "@pixcode/shared/agent-crash-diagnostic";
import {
  PIXCODE_AGENT_RUNTIME,
  PIXCODE_AGENT_PROVIDER,
  PIXCODE_RUNTIME_ENV_KEY,
  resolveWorkspaceKey,
  resolvePixCodeRuntimeEnv,
  sanitizePixCodeRuntimeEnv,
} from "@pixcode/shared";
import {
  findPixCodeAgentRuntimeBinary,
  findPixCodeAgentRuntimeNodeBundle,
} from "../runtime-tools/providerRuntimeResolver.js";
import { isEffectiveDevelopmentNodeEnv } from "#src/runtime-tools/nodeEnv.js";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import { PixCodeProtocolClient } from "./pixcodeProtocolClient.js";
import { PixCodeStdioTransport } from "./pixcodeStdioTransport.js";
import { readPixCodeStdioTapDevState } from "./pixcodeStdioTapDevConfig.js";
import type { PixCodeAgentPresentationSurface } from "./pixcodeAgentPresentationSurface.js";
import { shouldSpawnInDetachedProcessGroup } from "../process/processTreeTerminator.js";
import type { RuntimeProcessLifecycleReporter } from "../process/runtimeProcessLifecycle.js";
import { buildAgentWorkspaceIdentityEnv } from "../runtime-tools/agentProxyEnv.js";

export interface PixCodeAgentCommand {
  /** Storage-specific Worker entry for local supporting CLI bundle; remote/custom commands do not infer capabilities. */
  storagePreparationEntry?: string;
  /** The Agent deployed this time supports startup notification before migration; the old custom commands maintain the original protocol. */
  supportsStorageStartup?: boolean;
  command: string;
  args?: string[];
  cwd?: string;
  env?: Record<string, string>;
}

export interface PixCodeAgentCommandResolverContext {
  presentationSurface?: PixCodeAgentPresentationSurface;
  workspacePath: string;
  workspaceIdentity?: string;
  workspaceKey: string;
}

export type PixCodeAgentCommandResolver = (
  context: PixCodeAgentCommandResolverContext,
) => Promise<PixCodeAgentCommand | null> | PixCodeAgentCommand | null;

type RuntimeWorkspace = { workspacePath: string; workspaceIdentity?: string };
const SHARED_TASK_RUNTIME_KEY = "shared-local-tasks";
interface RuntimeBinding {
  workspace: RuntimeWorkspace;
  processKey: string;
}

export interface PixCodeAgentProcessManagerOptions {
  /** The fact that the Host project determines the initial allocation; running bindings do not change when the project is moved. */
  useSharedTaskRuntime?: (workspace: RuntimeWorkspace) => Promise<boolean>;

  commandResolver?: PixCodeAgentCommandResolver;
  presentationSurface?: PixCodeAgentPresentationSurface;
  requestTimeoutMs?: number;
  processLifecycleReporter?: RuntimeProcessLifecycleReporter;
  /**
   * Process swim lane identifier. Different swim lanes in the same workspace have independent manager instances; lanes will write
   * runtimeIdentity and spawn/exit logs for easy troubleshooting.
   * The default is the chat main lane, without adding any tags.
   */
  lane?: string;
  /**
   * Idle recycling threshold: If there is no request flying on the connection for more than this time, the entire process tree will be actively recycled.
   * GetClient will be transparently restarted next time. Only for mcp-status "on-demand detection, MCP sub-process hanging in the process"
   * The control plane lane is used; chat / plugin is not recycled by default.
   */
  idleTimeoutMs?: number;
  /**
   * Only used if the default process cwd is equal to the target workspace and that directory is not available.
   * Business workspacePath/workspaceKey does not change with cwd.
   */
  spawnFallbackCwd?: string;
  /**
   * Additional environment variables that are parsed before each spawn agent child process (incorporated after process.env and before the workspace variable).
   * It is used to inject the proxy and other configurations of the settings page into the child process; it is read when spawn is pressed, and it will naturally "take effect next time it is started".
   *
   * context carries the workspace identification triplet (workspacePath/workspaceIdentity/workspaceKey) of this spawn.
   * Helper lifecycle will no longer recycle or restart existing Agents.
   */
  resolveSpawnEnv?: (context: {
    workspacePath: string;
    workspaceIdentity?: string;
    workspaceKey: string;
  }) => Promise<Record<string, string | undefined>> | Record<string, string | undefined>;
  /**
   * Optional external spawn admission hook. CUA default assembly no longer injects Helper recovery gate.
   * Avoid Helper lifecycle blocking or indirect Agent restart; keep this common hook for use by other product strategies.
   */
  waitForSpawnAdmission?: (context: {
    workspacePath: string;
    workspaceIdentity?: string;
    workspaceKey: string;
    signal?: AbortSignal;
  }) => Promise<void> | void;
}

interface ManagedPixCodeAgentProcess {
  client: PixCodeProtocolClient;
  child: ChildProcessWithoutNullStreams;
  runtimePid: number | undefined;
  cleanupPromise?: Promise<void>;
  exitDiagnosticsCompleted: Promise<void>;
  exited: boolean;
  firstCleanupReason?: AgentProcessCleanupReason;
  idleTimer?: ReturnType<typeof setTimeout>;
  readyAt?: number;
  readyReported: boolean;
  runtimeIdentity: PixCodeAgentRuntimeIdentity;
  runtimeInstanceId: string;
  spawned: boolean;
  startedAt: number;
  terminationIntent?: AgentProcessTerminationIntent;
  workspace: {
    workspacePath: string;
    workspaceIdentity?: string;
  };
}

type AgentProcessCleanupReason =
  | "idle-timeout"
  | "idle-timeout-retry"
  | "manager-dispose"
  | "manager-dispose-retry"
  | "protocol-close"
  | "request-timeout"
  | "workspace-dispose"
  | "workspace-dispose-retry";

interface AgentProcessTerminationIntent {
  kind: "expected" | "watchdog_recycle";
  reason: Exclude<AgentProcessCleanupReason, "protocol-close">;
  requestedAt: number;
}

const E2E_COVERAGE_PRELOAD_SOURCE = `
const { takeCoverage } = require("node:v8");
const { writeFileSync } = require("node:fs");
const { resolve } = require("node:path");
const coverageDirectory = process.env.NODE_V8_COVERAGE;
let coverageFlushStarted = false;
for (const signal of process.platform === "win32"
  ? ["SIGINT", "SIGTERM"]
  : ["SIGINT", "SIGTERM", "SIGHUP"]) {
  const flushCoverage = () => {
    if (coverageFlushStarted) return;
    coverageFlushStarted = true;
    if (coverageDirectory) {
      writeFileSync(
        resolve(coverageDirectory, \`coverage-signal-\${process.pid}.marker\`),
        signal,
      );
    }
    try {
      takeCoverage();
    } catch (error) {
      if (coverageDirectory) {
        writeFileSync(
          resolve(coverageDirectory, \`coverage-signal-error-\${process.pid}.txt\`),
          error instanceof Error ? error.stack || error.message : String(error),
        );
      }
    }
    if (process.listenerCount(signal) !== 1) return;
    setTimeout(() => {
      process.exit(signal === "SIGINT" ? 130 : signal === "SIGTERM" ? 143 : 129);
    }, 1000);
  };
  process.prependListener(signal, flushCoverage);
}
if (coverageDirectory) {
  writeFileSync(resolve(coverageDirectory, \`coverage-ready-\${process.pid}.marker\`), "");
}
`;

export function buildE2EAgentCoverageEnv(
  env: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  const artifactDir = env.PIXCODE_E2E_ARTIFACT_DIR?.trim();
  if (env.PIXCODE_E2E_COVERAGE !== "1" || !artifactDir) {
    return {};
  }
  const directory = resolve(artifactDir, "coverage", "raw", "cli");
  mkdirSync(directory, { recursive: true });
  const preloadPath = resolve(directory, "pixcode-e2e-coverage-preload.cjs");
  // When the CLI bundle is not compressed, the parsing time may exceed the E2E early exit window. Normal shutdown
  // The handler received SIGTERM before it was registered. Use NODE_OPTIONS preload to take over the download before parsing the bundle.
  writeFileSync(preloadPath, E2E_COVERAGE_PRELOAD_SOURCE, "utf8");
  const requireOption = `--require=${JSON.stringify(preloadPath)}`;
  return {
    NODE_OPTIONS: [env.NODE_OPTIONS?.trim(), requireOption].filter(Boolean).join(" "),
    NODE_V8_COVERAGE: directory,
  };
}

/**
 * (CLI reconnect and redefine boundaries): The agent process of the same workspace is rebuilt (after timeout/crash
 * The first getClient is pulled up again). v4 subscription (sessions-index/workspace-config/conversation)
 * All live in the CLI process memory, and will become invalid when the process is replaced - the subscriber must resend the subscribe after receiving this event.
 */
export interface PixCodeAgentRuntimeRestartedEvent {
  workspaceKey: string;
  runtimeIdentity: PixCodeAgentRuntimeIdentity;
}

export interface PixCodeAgentRuntimeLifecycleEvent {
  workspacePath: string;
  workspaceIdentity?: string;
  workspaceKey: string;
  runtimeIdentity: PixCodeAgentRuntimeIdentity;
  state: "available" | "unavailable";
}

/**
 * The current runtime process exited unexpectedly (not recycled, replaced, or shut down). Posted after stderr has been collected and the exit code is available,
 * Therefore, it is later than unavailable of the same process; the interface explains the reason accordingly, and the status closing is still based on the CLI projection.
 */
export interface PixCodeAgentRuntimeExitedEvent {
  workspacePath: string;
  workspaceIdentity?: string;
  workspaceKey: string;
  runtimeIdentity: PixCodeAgentRuntimeIdentity;
  exitCode: number | null;
  signal: string | null;
  /** The reason why the exit code can be determined; currently only Windows 0xE0000008 (system commitable memory exhausted). */
  cause?: AgentProcessExitCause;
  exitedAt: number;
}

export interface PixCodeAgentRuntimeIdentity {
  generation: number;
  identity: string;
  processId?: number;
  workspaceKey: string;
  /** Process swim lane identifier; chat main swim lane is empty by default. */
  lane?: string;
}

interface PixCodeAgentSpawnPreflight {
  command: string;
  args: string[];
  requestedCwd: string;
  cwd: string;
  cwdSource: "command" | "workspace" | "workspace-fallback";
  commandPathKind: "absolute" | "path-search";
  commandExists: boolean | null;
  cwdExists: boolean;
}

const serviceLog = createServiceLogger("pixcode-agent");

const log = (...args: unknown[]) => serviceLog.info(undefined, ...args);
const warnLog = (...args: unknown[]) => serviceLog.warn(undefined, ...args);
const errorLog = (...args: unknown[]) => serviceLog.error(undefined, ...args);

// Naked keys and credentials must be masked before cross-process diagnostics and production logging. The rules are shared with desktop main before reporting:
// I used to bring my own set here, first do the assignment replacement, and replace the `Bearer` of `Authorization: Bearer <token>`,
// main can no longer recognize the token, and the token is reported to ARMS along with the errorStack.
function redactAgentDiagnostic(value: string): string {
  return redactAgentDiagnosticSecrets(value);
}

const debugLog = (...args: unknown[]) => {
  if (!isEffectiveDevelopmentNodeEnv()) {
    return;
  }
  serviceLog.debug(undefined, ...args);
};

function parseArgsJson(raw: string | undefined): string[] | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return undefined;
  }
  const parsed = JSON.parse(trimmed) as unknown;
  if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== "string")) {
    throw new Error("PIXCODE_AGENT_SERVER_ARGS_JSON must be a JSON string array");
  }
  return parsed;
}

function findUpward(relativePath: string): string | null {
  let current = process.cwd();
  while (true) {
    const candidate = join(current, relativePath);
    if (existsSync(candidate)) {
      return candidate;
    }
    const parent = dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

async function buildPixCodeAgentSpawnPreflight(
  command: PixCodeAgentCommand,
  workspacePath: string,
  spawnFallbackCwd?: string,
): Promise<PixCodeAgentSpawnPreflight> {
  const commandPathKind = isAbsolute(command.command) ? "absolute" : "path-search";
  const requestedCwd = command.cwd ?? workspacePath;
  const {
    cwd,
    usedFallback: shouldUseWorkspaceFallback,
    cwdExists,
  } = await resolvePixCodeAgentSpawnCwd({ requestedCwd, workspacePath, spawnFallbackCwd });
  return {
    command: command.command,
    args: command.args ?? [],
    requestedCwd,
    cwd,
    cwdSource: shouldUseWorkspaceFallback
      ? "workspace-fallback"
      : command.cwd === undefined
        ? "workspace"
        : "command",
    commandPathKind,
    // The ENOENT of Node spawn may come from missing command or missing cwd.
    // The production log records the visibility of both before spawning to avoid misjudgment of workspace path loss as automatic update binary loss.
    commandExists: commandPathKind === "absolute" ? existsSync(command.command) : null,
    cwdExists,
  };
}

function resolveBundledWorkspacePixCodeAgentCommand(
  context: PixCodeAgentCommandResolverContext,
): PixCodeAgentCommand | null {
  const distEntrypoint = findUpward("apps/pixcode-cli/packages/cli/dist/pixcode.cjs");
  if (distEntrypoint) {
    const useBytecode =
      process.versions.electron && process.env.PIXCODE_DESKTOP_AGENT_BYTECODE === "1";
    const entrypoint = useBytecode
      ? join(dirname(distEntrypoint), "pixcode.bytecode.cjs")
      : distEntrypoint;
    // This sync command resolver inherits the existing existsSync contract; explicit testing cannot silently fall back to JS.
    if (useBytecode && !existsSync(entrypoint)) {
      throw new Error(
        "Desktop agent bytecode entry is missing. Run pnpm build:desktop-agent:bytecode first.",
      );
    }
    return {
      command: process.execPath,
      args: [entrypoint, "app-server", "--stdio"],
      // The V8 snapshots of Worker and Electron Node child processes can be different; the temporary storage is ready to continue using JS.
      storagePreparationEntry: distEntrypoint,
      cwd: context.workspacePath,
      // The desktop host runs in the Electron utility process, and process.execPath points to the Electron Helper.
      // The Node running mode is explicitly enabled here to prevent the built-in pixcode-agent from being started as an Electron/Chromium child process and getting stuck in GPU initialization.
      env: { ELECTRON_RUN_AS_NODE: "1" },
    };
  }

  const sourceEntrypoint = findUpward("apps/pixcode-cli/packages/cli/src/main.ts");
  const tsxEntrypoint = findUpward("node_modules/.bin/tsx");
  if (!sourceEntrypoint || !tsxEntrypoint) {
    return null;
  }
  return {
    command: tsxEntrypoint,
    args: [sourceEntrypoint, "app-server", "--stdio"],
    cwd: context.workspacePath,
  };
}

function resolveDeployedPixCodeAgentBinaryCommand(
  context: PixCodeAgentCommandResolverContext,
): PixCodeAgentCommand | null {
  // The old resolver only recognized PIXCODE_AGENT_SERVER_COMMAND env and monorepo source trees.
  // SSH Distal handle pixcode-server.cjs Single file deployed to ~/.pixcode/server/, of the host process cwd Not in the warehouse,
  // env Nor will it be ssh exec inheritance, even pixcode-agent Already deployed to ~/.pixcode/server/agents/glm/,
  // The resolver cannot be found. The first time getClient throws "PixCode agent server command is not configured".
  // The candidate chain of findPixCodeAgentRuntimeBinary is reused here (including GLM_BINARY_PATH env,
  // packagedResourcesPath,~/.pixcode/server/agents/glm,bundled-agents wait),
  // Treat the deployed native binary as the final fallback, and the remote/desktop packaging format can be hit.
  const binaryPath = findPixCodeAgentRuntimeBinary();
  if (!binaryPath) {
    return null;
  }
  return {
    command: binaryPath,
    args: PIXCODE_AGENT_RUNTIME.spawnArgs,
    cwd: context.workspacePath,
  };
}

function resolveElectronRuntimePixCodeAgentCommand(
  context: PixCodeAgentCommandResolverContext,
): PixCodeAgentCommand | null {
  // Desktop packaging state: host runs in Electron utility process, process.execPath points to Electron Helper,
  // Its built-in Node runtime is consistent with the pixcode-cli target version (Electron 41 = Node 24.x).
  // Here we directly use the Electron Node that comes with the app to execute pixcode.cjs written in resources/glm.
  // There is no longer a separate Node binary built into the package (the size is reduced from ~180MB to ~16MB, and the same JS is used across platforms).
  // Use process.versions.electron as a gate: the remote SSH/WSL host is run by the system Node and does not have electron.
  // I will skip this and continue to use the native binary. The desktop/remote links do not affect each other.
  if (!process.versions.electron) {
    return null;
  }
  const bundlePath = findPixCodeAgentRuntimeNodeBundle();
  if (!bundlePath) {
    return null;
  }
  return {
    command: process.execPath,
    args: [bundlePath, ...PIXCODE_AGENT_RUNTIME.spawnArgs],
    storagePreparationEntry: bundlePath,
    cwd: context.workspacePath,
    // Key: It must be started in pure Node mode, otherwise the child process will be stuck in GPU initialization as an Electron/Chromium child process.
    env: { ELECTRON_RUN_AS_NODE: "1" },
  };
}

export function resolveDefaultPixCodeAgentCommand(
  context: PixCodeAgentCommandResolverContext,
): PixCodeAgentCommand | null {
  const command = process.env.PIXCODE_AGENT_SERVER_COMMAND?.trim();
  if (command) {
    return applyPresentationSurfaceToCommand(
      {
        command,
        args: parseArgsJson(process.env.PIXCODE_AGENT_SERVER_ARGS_JSON) ?? [
          "app-server",
          "--stdio",
        ],
        cwd: process.env.PIXCODE_AGENT_SERVER_CWD?.trim() || context.workspacePath,
      },
      context.presentationSurface,
    );
  }

  // Sequence: env explicit coverage → monorepo dev source code/dist (dev changes to the source code take effect immediately and will not be installed by the remote history native binary
  // Preemptive matching) → Desktop packaged Electron Node runtime runs pixcode.cjs → native binary has been deployed (remote SSH).
  const bundled =
    resolveBundledWorkspacePixCodeAgentCommand(context) ??
    resolveElectronRuntimePixCodeAgentCommand(context);
  return applyPresentationSurfaceToCommand(
    bundled
      ? { ...bundled, supportsStorageStartup: true }
      : resolveDeployedPixCodeAgentBinaryCommand(context),
    context.presentationSurface,
  );
}

function applyPresentationSurfaceToCommand(
  command: PixCodeAgentCommand | null,
  presentationSurface: PixCodeAgentCommandResolverContext["presentationSurface"],
): PixCodeAgentCommand | null {
  if (!command || presentationSurface !== "desktop") {
    return command;
  }

  const commandArgs = command.args ?? [];
  const args: string[] = [];
  for (let index = 0; index < commandArgs.length; index += 1) {
    const arg = commandArgs[index]!;
    if (arg === "--surface") {
      const nextArg = commandArgs[index + 1];
      // Reason for the bug: The old logic consumes the next token unconditionally, and the isolated --surface will cause subsequent
      // --stdio and other options are swallowed together, causing the custom Agent command to lose the protocol startup parameters.
      // Only clear non-option values ​​belong to --surface; other options continue to follow the original parameter link.
      if (nextArg !== undefined && !nextArg.startsWith("-")) {
        index += 1;
      }
      continue;
    }
    if (arg.startsWith("--surface=")) {
      continue;
    }
    args.push(arg);
  }

  return {
    ...command,
    args: [...args, "--surface", "desktop"],
  };
}

export function wrapPixCodeAgentCommandWithStdioTapDevProxy(
  command: PixCodeAgentCommand,
  workspaceKey: string,
): PixCodeAgentCommand {
  const tapState = readPixCodeStdioTapDevState();
  if (!tapState.enabled) {
    return command;
  }

  const tapScript = findUpward("scripts/dev/pixcode-stdio-tap.mjs");
  if (!tapScript) {
    debugLog("PixCode stdio tap proxy enabled but script not found");
    return command;
  }

  // The data volume of the raw stdio frame in the development state is at the same level as the message flow, and cannot be entered into the ordinary info log.
  // Here, the bypass proxy is only used to write to the disk when the explicit switch is turned on. The production build and default development path are not affected.
  return {
    supportsStorageStartup: command.supportsStorageStartup,
    command: process.execPath,
    args: [
      tapScript,
      "--workspace-key",
      workspaceKey,
      "--log-dir",
      tapState.logDir,
      "--",
      command.command,
      ...(command.args ?? []),
    ],
    cwd: command.cwd,
    env: {
      ...command.env,
      ELECTRON_RUN_AS_NODE: "1",
    },
  };
}

export class PixCodeAgentProcessManager {
  private readonly bindings = new Map<string, RuntimeBinding>();
  private readonly bindingFlights = new Map<string, Promise<RuntimeBinding>>();
  private readonly closing = new Map<string, Promise<void>>();
  private readonly useSharedTaskRuntime: PixCodeAgentProcessManagerOptions["useSharedTaskRuntime"];
  private readonly processesByWorkspaceKey = new Map<string, ManagedPixCodeAgentProcess>();
  private readonly ownedProcesses = new Set<ManagedPixCodeAgentProcess>();
  private readonly startingByWorkspaceKey = new Map<string, Promise<PixCodeProtocolClient>>();
  private readonly restartGenerationByWorkspaceKey = new Map<string, number>();
  private readonly runtimeGenerationByWorkspaceKey = new Map<string, number>();
  private readonly availableRuntimeIdentityByWorkspaceKey = new Map<string, string>();
  private readonly startAdmissionAbortControllersByWorkspaceKey = new Map<
    string,
    Set<AbortController>
  >();
  private readonly storageStartupEmitter = new Emitter<{
    workspaceKey: string;
    snapshot: PixCodeAgentStorageStartupSnapshot;
  }>();
  readonly onStorageStartupChanged = this.storageStartupEmitter.event;

  getStorageStartupState(params: {
    workspacePath: string;
    workspaceIdentity?: string;
  }): PixCodeAgentStorageStartupSnapshot | null {
    const managed = this.processesByWorkspaceKey.get(this.processKey(params));
    return managed
      ? {
          generation: managed.runtimeIdentity.generation,
          state: managed.client.storageStartup.snapshot ?? null,
        }
      : null;
  }

  private readonly commandResolver: PixCodeAgentCommandResolver;
  private readonly presentationSurface: PixCodeAgentProcessManagerOptions["presentationSurface"];
  private readonly requestTimeoutMs: number | undefined;
  private readonly processLifecycleReporter: RuntimeProcessLifecycleReporter | undefined;
  private readonly resolveSpawnEnv: PixCodeAgentProcessManagerOptions["resolveSpawnEnv"];
  private readonly waitForSpawnAdmission: PixCodeAgentProcessManagerOptions["waitForSpawnAdmission"];
  private readonly spawnFallbackCwd: string | undefined;
  private readonly lane: string | undefined;
  private readonly idleTimeoutMs: number | undefined;
  private readonly runtimeRestartedEmitter = new Emitter<PixCodeAgentRuntimeRestartedEvent>();
  private readonly runtimeLifecycleEmitter = new Emitter<PixCodeAgentRuntimeLifecycleEvent>();
  private readonly runtimeExitedEmitter = new Emitter<PixCodeAgentRuntimeExitedEvent>();
  private disposeAllInFlight: Promise<void> | undefined;
  private disposed = false;

  /** Process generation notification (triggered when generation>1); v4 subscribers resubscribe accordingly, see PixCodeAgentRuntimeRestartedEvent. */
  readonly onRuntimeRestarted = this.runtimeRestartedEmitter.event;
  /** Available after the process is actually spawned, and unavailable after the current protocol client is closed. */
  readonly onRuntimeLifecycle = this.runtimeLifecycleEmitter.event;
  /** Main swimlane runtime exits unexpectedly; only released when terminationKind=unexpected. */
  readonly onRuntimeExited = this.runtimeExitedEmitter.event;

  constructor(options?: PixCodeAgentProcessManagerOptions) {
    this.useSharedTaskRuntime = options?.useSharedTaskRuntime;
    this.commandResolver = options?.commandResolver ?? resolveDefaultPixCodeAgentCommand;
    this.presentationSurface = options?.presentationSurface;
    this.requestTimeoutMs = options?.requestTimeoutMs;
    this.processLifecycleReporter = options?.processLifecycleReporter;
    this.resolveSpawnEnv = options?.resolveSpawnEnv;
    this.waitForSpawnAdmission = options?.waitForSpawnAdmission;
    this.spawnFallbackCwd = options?.spawnFallbackCwd;
    this.lane = options?.lane?.trim() || undefined;
    this.idleTimeoutMs =
      options?.idleTimeoutMs && options.idleTimeoutMs > 0 ? options.idleTimeoutMs : undefined;
  }

  private processKey(params: RuntimeWorkspace): string {
    return (
      this.bindings.get(resolveWorkspaceKey(params))?.processKey ?? resolveWorkspaceKey(params)
    );
  }

  private async bind(params: RuntimeWorkspace): Promise<RuntimeBinding> {
    const key = resolveWorkspaceKey(params);
    const existing = this.bindings.get(key);
    if (existing) {
      const closing = this.recoverRetiredProcess(existing.processKey);
      if (closing) {
        await closing;
        return this.bind(params);
      }
      return existing;
    }
    const pending = this.bindingFlights.get(key);
    if (pending) return pending;
    const flight = Promise.resolve().then(async () => {
      const shared = await (!params.workspaceIdentity
        ? this.useSharedTaskRuntime?.(params)
        : false);
      if (this.disposed) throw new Error("PixCode agent process manager is disposed.");
      if (this.bindingFlights.get(key) !== flight)
        throw new Error("PixCode agent workspace allocation was cancelled.");
      const binding = {
        workspace: {
          workspacePath: params.workspacePath,
          ...(params.workspaceIdentity ? { workspaceIdentity: params.workspaceIdentity } : {}),
        },
        processKey: shared ? SHARED_TASK_RUNTIME_KEY : key,
      };
      // The old process tree must be freed before the project facts can be read and allocated again.
      const closing = this.recoverRetiredProcess(binding.processKey);
      if (closing) {
        await closing;
        return binding;
      }
      this.bindings.set(key, binding);
      return binding;
    });
    this.bindingFlights.set(key, flight);
    let binding: RuntimeBinding;
    try {
      binding = await flight;
    } finally {
      if (this.bindingFlights.get(key) === flight) this.bindingFlights.delete(key);
    }
    return this.bindings.has(key) ? binding : this.bind(params);
  }

  isSharedRuntime(params: RuntimeWorkspace): boolean {
    return this.processKey(params) === SHARED_TASK_RUNTIME_KEY;
  }

  getRuntimeWorkspaces(params: RuntimeWorkspace): RuntimeWorkspace[] {
    const key = this.processKey(params);
    return [...this.bindings.values()]
      .filter((entry) => entry.processKey === key)
      .map((entry) => entry.workspace);
  }

  private publishAvailable(managed: ManagedPixCodeAgentProcess, binding: RuntimeBinding): void {
    if (!managed.spawned || managed.exited || managed.client.isDisposed) return;
    const workspaceKey = resolveWorkspaceKey(binding.workspace);
    if (
      this.availableRuntimeIdentityByWorkspaceKey.get(workspaceKey) ===
      managed.runtimeIdentity.identity
    )
      return;
    this.availableRuntimeIdentityByWorkspaceKey.set(workspaceKey, managed.runtimeIdentity.identity);
    const runtimeIdentity = { ...managed.runtimeIdentity, workspaceKey };
    // Workspaces newly added to the shared process must also receive available for passive index subscription connections.
    this.runtimeLifecycleEmitter.fire({
      ...binding.workspace,
      workspaceKey,
      runtimeIdentity,
      state: "available",
    });
    if (runtimeIdentity.generation > 1)
      this.runtimeRestartedEmitter.fire({ workspaceKey, runtimeIdentity });
  }

  private reportProcessLifecycle(
    callback: (reporter: RuntimeProcessLifecycleReporter) => void,
  ): void {
    const reporter = this.processLifecycleReporter;
    if (!reporter) {
      return;
    }

    try {
      callback(reporter);
    } catch (error) {
      // Process life cycle reporting is a side-channel observation, and temporary failures must not prevent agent startup or recycling.
      warnLog("PixCode agent process lifecycle reporter failed", error);
    }
  }

  private clearIdleTimer(managed: ManagedPixCodeAgentProcess): void {
    if (managed.idleTimer) {
      clearTimeout(managed.idleTimer);
      delete managed.idleTimer;
    }
  }

  /**
   * Idle recycling: reset the timer every time the in-flight request reaches zero; if there are still no requests in flight and the process is still the current active instance,
   * Actively recycle the entire process tree (including the MCP child processes hanging below it). Attribution to expected/idle-timeout,
   * Will not be monitored as a crash. If there is a new request in flight when the point is reached, do nothing and wait for the next reset to zero to restart the timer.
   */
  private scheduleIdleReclaim(workspaceKey: string, managed: ManagedPixCodeAgentProcess): void {
    if (!this.idleTimeoutMs || this.disposed || managed.exited) {
      return;
    }
    this.clearIdleTimer(managed);
    const timer = setTimeout(() => {
      delete managed.idleTimer;
      if (this.disposed || managed.exited) {
        return;
      }
      if (this.processesByWorkspaceKey.get(workspaceKey) !== managed) {
        return;
      }
      // The old startup request of the custom Agent may be settled before database preparation can continue; no in-flight RPC does not mean that the migration is idle.
      if (
        managed.client.pendingOperationRequestCount > 0 ||
        managed.client.storageStartup.isWaiting
      ) {
        return;
      }
      log("PixCode agent process idle timeout; reclaiming", {
        workspaceKey,
        pid: managed.runtimePid,
        runtimeIdentity: managed.runtimeIdentity.identity,
        idleTimeoutMs: this.idleTimeoutMs,
      });
      this.processesByWorkspaceKey.delete(workspaceKey);
      this.reportRuntimeUnavailable(managed);
      void this.cleanupManagedProcessWithRetry(
        managed,
        "idle-timeout",
        "idle-timeout-retry",
        "idle timeout",
      ).catch(() => undefined);
    }, this.idleTimeoutMs);
    // The idle timer cannot lock the host process into the event loop.
    timer.unref?.();
    managed.idleTimer = timer;
  }

  private recordTerminationIntent(
    managed: ManagedPixCodeAgentProcess,
    reason: AgentProcessCleanupReason,
  ): void {
    if (managed.firstCleanupReason) {
      return;
    }
    managed.firstCleanupReason = reason;
    if (reason === "protocol-close") {
      return;
    }
    // Protocol close may be the result of Agent crash, only recycling initiated by Host
    // To establish exit intention. The reason for the first cleanup is the root cause fact, and subsequent idempotent recycling such as app quit cannot
    // Rewrite the exception protocol close that has occurred to expected.
    managed.terminationIntent = {
      kind: reason === "request-timeout" ? "watchdog_recycle" : "expected",
      reason,
      requestedAt: Date.now(),
    };
  }

  private reportRuntimeUnavailable(managed: ManagedPixCodeAgentProcess): void {
    for (const binding of this.bindings.values()) {
      if (binding.processKey !== managed.runtimeIdentity.workspaceKey) continue;
      const workspaceKey = resolveWorkspaceKey(binding.workspace);
      if (
        this.availableRuntimeIdentityByWorkspaceKey.get(workspaceKey) !==
        managed.runtimeIdentity.identity
      )
        continue;
      this.availableRuntimeIdentityByWorkspaceKey.delete(workspaceKey);
      this.runtimeLifecycleEmitter.fire({
        ...binding.workspace,
        workspaceKey,
        runtimeIdentity: { ...managed.runtimeIdentity, workspaceKey },
        state: "unavailable",
      });
    }
  }

  private reportRuntimeExited(
    managed: ManagedPixCodeAgentProcess,
    exit: { code: number | null; signal: string | null; endedAt: number },
  ): void {
    const cause = classifyAgentProcessExitCause(exit.code);
    for (const binding of this.bindings.values()) {
      if (binding.processKey !== managed.runtimeIdentity.workspaceKey) continue;
      const workspaceKey = resolveWorkspaceKey(binding.workspace);
      this.runtimeExitedEmitter.fire({
        ...binding.workspace,
        workspaceKey,
        runtimeIdentity: { ...managed.runtimeIdentity, workspaceKey },
        exitCode: exit.code,
        signal: exit.signal,
        ...(cause ? { cause } : {}),
        exitedAt: exit.endedAt,
      });
    }
  }

  private reportRuntimeReady(managed: ManagedPixCodeAgentProcess): void {
    if (
      !managed.spawned ||
      managed.exited ||
      managed.readyReported ||
      managed.readyAt == null ||
      typeof managed.runtimePid !== "number"
    ) {
      return;
    }
    managed.readyReported = true;
    this.reportProcessLifecycle((reporter) =>
      reporter.onReady?.({
        pid: managed.runtimePid!,
        provider: PIXCODE_AGENT_PROVIDER,
        ...(this.lane ? { lane: this.lane } : {}),
        workspacePath: managed.workspace.workspacePath,
        readyAt: managed.readyAt!,
        startupDurationMs: Math.max(0, managed.readyAt! - managed.startedAt),
        runtimeGeneration: managed.runtimeIdentity.generation,
        runtimeInstanceId: managed.runtimeInstanceId,
      }),
    );
  }

  private cleanupManagedProcess(
    managed: ManagedPixCodeAgentProcess,
    reason: AgentProcessCleanupReason,
    options: { reportError?: boolean; deadlineAtMs?: number } = {},
  ): Promise<void> {
    this.recordTerminationIntent(managed, reason);
    this.clearIdleTimer(managed);
    if (managed.cleanupPromise) {
      return managed.cleanupPromise;
    }

    // protocol close will only make the client no longer reusable, but it does not mean that its corresponding
    // The OS process has exited. Bind the recycling Promise to the managed process, timeout, restart and
    // app quit can share the same idempotent recycling, and the Host will not lose ownership of the retired process.
    let cleanupCompleted = false;
    const cleanupPromise = managed.client
      .disposeAndWait({ deadlineAtMs: options.deadlineAtMs })
      .then(async () => {
        // Process tree recycling may occur before the asynchronous exit listener returns; must wait for the stderr/exit event to complete,
        // Otherwise, the Host will release ownership early, and the caller will not be able to see the last diagnosis when closing.
        // OS queries may precede Node exit callbacks; diagnostics must also obey the same shutdown budget,
        // You cannot wait indefinitely after the tree cleanup is completed. Ownership is retained over time and can be re-verified on the next request.
        let exitDeadlineTimer: ReturnType<typeof setTimeout> | undefined;
        try {
          await (options.deadlineAtMs === undefined
            ? managed.exitDiagnosticsCompleted
            : Promise.race([
                managed.exitDiagnosticsCompleted,
                new Promise<never>((_, reject) => {
                  exitDeadlineTimer = setTimeout(
                    () => reject(new Error("runtime process exit diagnostics incomplete")),
                    Math.max(options.deadlineAtMs! - Date.now(), 0),
                  );
                }),
              ]));
        } finally {
          if (exitDeadlineTimer) clearTimeout(exitDeadlineTimer);
        }
        cleanupCompleted = true;
        log("PixCode agent process cleanup completed", {
          workspaceKey: managed.runtimeIdentity.workspaceKey,
          pid: managed.runtimePid,
          runtimeIdentity: managed.runtimeIdentity.identity,
          reason,
        });
      })
      .finally(() => {
        if (managed.cleanupPromise === cleanupPromise) {
          delete managed.cleanupPromise;
        }
        if (cleanupCompleted) {
          this.ownedProcesses.delete(managed);
        }
      });
    managed.cleanupPromise = cleanupPromise;
    // Bug reason: When dispose competes with retry arrangement, rejection may be judged as await before the caller.
    // unhandledRejection (vitest counts as a run-level failure, production equivalent to unhandled rejection). catch must be in
    // When the creation point is unconditionally attached: reportError:false (retry path), it will be swallowed silently and reported uniformly.
    // The await/catch of cleanupManagedProcessWithRetry is completed, and the alarm semantics remain unchanged.
    void cleanupPromise.catch((error) => {
      if (options.reportError === false) {
        return;
      }
      errorLog("PixCode agent process cleanup failed", {
        workspaceKey: managed.runtimeIdentity.workspaceKey,
        pid: managed.runtimePid,
        runtimeIdentity: managed.runtimeIdentity.identity,
        reason,
        error,
      });
    });
    return cleanupPromise;
  }

  private async cleanupManagedProcessForShutdown(
    managed: ManagedPixCodeAgentProcess,
  ): Promise<void> {
    await this.cleanupManagedProcessWithRetry(
      managed,
      "manager-dispose",
      "manager-dispose-retry",
      "manager dispose",
    );
  }

  private cleanupManagedProcessWithRetry(
    managed: ManagedPixCodeAgentProcess,
    reason: AgentProcessCleanupReason,
    retryReason: AgentProcessCleanupReason,
    retryScope: string,
  ): Promise<void> {
    const processKey = managed.runtimeIdentity.workspaceKey;
    const existing = this.closing.get(processKey);
    if (existing) return existing;
    // Register the barrier before terminating a synchronous close callback to avoid repeated recycling or concurrent start of a second process tree.
    const flight = Promise.resolve()
      .then(() =>
        this.performCleanupManagedProcessWithRetry(managed, reason, retryReason, retryScope),
      )
      .then(() => {
        if (this.closing.get(processKey) !== flight) return;
        for (const [key, binding] of this.bindings) {
          if (binding.processKey === processKey) this.bindings.delete(key);
        }
      })
      .finally(() => {
        // Promises that fail to clean up cannot permanently block ordinary reconnection. The old tree is owned by ownedProcesses
        // Reserved; next time you actively request re-verification, release the binding and start the new tree after confirming that the cleanup is completed.
        if (this.closing.get(processKey) === flight) this.closing.delete(processKey);
      });
    this.closing.set(processKey, flight);
    return flight;
  }

  private recoverRetiredProcess(processKey: string): Promise<void> | undefined {
    const closing = this.closing.get(processKey);
    if (closing) return closing;
    const active = this.processesByWorkspaceKey.get(processKey);
    const retired = [...this.ownedProcesses].find(
      (managed) =>
        managed.runtimeIdentity.workspaceKey === processKey &&
        (managed !== active || managed.client.isDisposed || managed.exited),
    );
    return retired
      ? this.cleanupManagedProcessWithRetry(
          retired,
          "protocol-close",
          "protocol-close",
          "connection recovery",
        )
      : undefined;
  }

  private async performCleanupManagedProcessWithRetry(
    managed: ManagedPixCodeAgentProcess,
    reason: AgentProcessCleanupReason,
    retryReason: AgentProcessCleanupReason,
    retryScope: string,
  ): Promise<void> {
    // The same shutdown and retry share the same budget; only new requests for ordinary reconnection get a new budget.
    const deadlineAtMs = process.platform === "win32" ? Date.now() + 3_250 : undefined;
    try {
      // The process tree/exit observation of the first cleanup may only be in the intermediate state; when the retry succeeds,
      // The first rejection should not be escalated to a production error alert early. The final failure is still reported once by this method.
      await this.cleanupManagedProcess(managed, reason, { reportError: false, deadlineAtMs });
    } catch (firstError) {
      // Windows process table query/exit events may lag behind temporarily, and the first cleanup will falsely report root
      // Residue. Try again within the same budget, keep old membership and recheck; true residual or
      // If it cannot be verified, an error will still be thrown. The ownership will be retained and handed over to the next active request for reprocessing.
      const cleanupError = firstError as NodeJS.ErrnoException;
      warnLog(`PixCode agent process cleanup retrying during ${retryScope}`, {
        workspaceKey: managed.runtimeIdentity.workspaceKey,
        pid: managed.runtimePid,
        runtimeIdentity: managed.runtimeIdentity.identity,
        cleanupStage: reason,
        errorName: firstError instanceof Error ? firstError.name || "Error" : "UnknownError",
        ...(typeof cleanupError.code === "string" ? { errorCode: cleanupError.code } : {}),
        error: firstError,
      });
      try {
        await this.cleanupManagedProcess(managed, retryReason, {
          reportError: false,
          deadlineAtMs,
        });
      } catch (finalError) {
        errorLog("PixCode agent process cleanup failed", {
          workspaceKey: managed.runtimeIdentity.workspaceKey,
          pid: managed.runtimePid,
          runtimeIdentity: managed.runtimeIdentity.identity,
          reason: retryReason,
          retryScope,
          error: finalError,
        });
        throw finalError;
      }
    }
  }

  async getClient(params: {
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<PixCodeProtocolClient> {
    if (this.disposed) {
      throw new Error("PixCode agent process manager is disposed.");
    }
    const binding = await this.bind(params);
    const workspaceKey = binding.processKey;
    const closing = this.recoverRetiredProcess(workspaceKey);
    if (closing) {
      await closing;
      return this.getClient(params);
    }
    if (this.bindings.get(resolveWorkspaceKey(params)) !== binding) return this.getClient(params);
    const existing = this.processesByWorkspaceKey.get(workspaceKey);
    if (existing && !existing.child.killed && !existing.client.isDisposed) {
      this.publishAvailable(existing, binding);
      return existing.client;
    }

    const starting = this.startingByWorkspaceKey.get(workspaceKey);
    if (starting) {
      const waitStartedAt = Date.now();
      log("PixCode agent process start already in progress", {
        workspaceKey,
      });
      const client = await starting;
      log("PixCode agent process start wait completed", {
        workspaceKey,
        durationMs: Date.now() - waitStartedAt,
      });
      const managed = this.processesByWorkspaceKey.get(workspaceKey);
      if (managed) this.publishAvailable(managed, binding);
      return client;
    }

    // After the agent starts the frontend, host warmup and UI readWorkspacePresentation/sendPrompt for the first time
    // May enter getClient at the same time. Here, the promises in startup are converged according to the workspaceKey to avoid repeated spawning in the same workspace.
    const startGeneration = this.restartGenerationByWorkspaceKey.get(workspaceKey) ?? 0;
    const admissionAbortController = new AbortController();
    let controllers = this.startAdmissionAbortControllersByWorkspaceKey.get(workspaceKey);
    if (!controllers) {
      controllers = new Set<AbortController>();
      this.startAdmissionAbortControllersByWorkspaceKey.set(workspaceKey, controllers);
    }
    controllers.add(admissionAbortController);
    const startPromise = this.startClient(
      workspaceKey === SHARED_TASK_RUNTIME_KEY
        ? { workspacePath: getPixCodeDataRootDir() }
        : params,
      workspaceKey,
      startGeneration,
      admissionAbortController.signal,
    );
    this.startingByWorkspaceKey.set(workspaceKey, startPromise);
    try {
      return await startPromise;
    } catch (error) {
      if (
        !this.processesByWorkspaceKey.has(workspaceKey) &&
        ![...this.ownedProcesses].some(
          (managed) => managed.runtimeIdentity.workspaceKey === workspaceKey,
        )
      ) {
        for (const [key, route] of this.bindings)
          if (route.processKey === workspaceKey) this.bindings.delete(key);
      }
      throw error;
    } finally {
      controllers.delete(admissionAbortController);
      if (controllers.size === 0) {
        this.startAdmissionAbortControllersByWorkspaceKey.delete(workspaceKey);
      }
      if (this.startingByWorkspaceKey.get(workspaceKey) === startPromise) {
        this.startingByWorkspaceKey.delete(workspaceKey);
      }
    }
  }

  /**
   * Only the registered runtime client is read; passive observer uses this entry to avoid the implicit spawn of getClient.
   */
  getExistingClient(params: {
    workspacePath: string;
    workspaceIdentity?: string;
  }): PixCodeProtocolClient | undefined {
    const managed = this.processesByWorkspaceKey.get(this.processKey(params));
    return managed && !managed.child.killed && !managed.client.isDisposed
      ? managed.client
      : undefined;
  }

  /** Resource manager: currently alive managed runtime (pid + workspace + client) */
  listManagedProcesses(): Array<{
    pid: number;
    workspacePath: string;
    workspaceIdentity?: string;
    lane?: string;
    client: PixCodeProtocolClient;
  }> {
    const result: Array<{
      pid: number;
      workspacePath: string;
      workspaceIdentity?: string;
      lane?: string;
      client: PixCodeProtocolClient;
    }> = [];
    for (const managed of this.processesByWorkspaceKey.values()) {
      if (managed.exited || managed.child.killed || typeof managed.runtimePid !== "number")
        continue;
      result.push({
        pid: managed.runtimePid,
        workspacePath: managed.workspace.workspacePath,
        ...(managed.workspace.workspaceIdentity
          ? { workspaceIdentity: managed.workspace.workspaceIdentity }
          : {}),
        ...(this.lane ? { lane: this.lane } : {}),
        client: managed.client,
      });
    }
    return result;
  }

  /** Agent service is called after passing provider/model access control for the first time; the same runtime is only reported once. */
  markReady(
    params: { workspacePath: string; workspaceIdentity?: string },
    client: PixCodeProtocolClient,
  ): void {
    const managed = this.processesByWorkspaceKey.get(this.processKey(params));
    if (!managed || managed.client !== client || managed.readyAt != null || managed.exited) {
      return;
    }
    managed.readyAt = Date.now();
    // getClient may return earlier than the asynchronous spawn event of ChildProcess, or during await
    // Replaced by new runtime. Only the process that returns this entry is marked ready, and the spawn callback guarantees the start → ready sequence.
    this.reportRuntimeReady(managed);
  }

  private async startClient(
    params: {
      workspacePath: string;
      workspaceIdentity?: string;
    },
    workspaceKey: string,
    startGeneration: number,
    admissionSignal: AbortSignal,
  ): Promise<PixCodeProtocolClient> {
    const startStartedAt = Date.now();
    const resolveCommandStartedAt = Date.now();
    const command = await this.commandResolver({
      ...params,
      ...(this.presentationSurface ? { presentationSurface: this.presentationSurface } : {}),
      workspaceKey,
    });
    const resolveCommandDurationMs = Date.now() - resolveCommandStartedAt;
    if (!command) {
      throw new Error(
        "PixCode agent server command is not configured. Set PIXCODE_AGENT_SERVER_COMMAND before integration.",
      );
    }
    if (admissionSignal.aborted) {
      throw admissionSignal.reason ?? new Error("PixCode agent process start was cancelled.");
    }
    const effectiveCommand = wrapPixCodeAgentCommandWithStdioTapDevProxy(command, workspaceKey);
    log("PixCode agent command resolved", {
      workspaceKey,
      command: command.command,
      effectiveCommand: effectiveCommand.command,
      resolveCommandDurationMs,
    });

    // Helper recovery may start during command resolve; wait once first to ensure env resolution is used
    // Broker credentials after recovery instead of bringing old state to spawn boundary.
    await this.waitForSpawnAdmission?.({ ...params, workspaceKey, signal: admissionSignal });

    // Set the page agent and other runtime env to be merged after process.env (overwriting the inherited shell variable of the same name),
    // But still keep command.env (deployment specific) at the highest priority.
    const spawnEnv = (await this.resolveSpawnEnv?.({ ...params, workspaceKey })) ?? {};
    if (this.disposed) {
      // While the app is shutting down, the booting warmup may have just finished command/env resolve.
      // At this time, continuing to spawn will bypass the snapshot of disposeAllAndWait and recreate an unmanaged agent process.
      throw new Error("PixCode agent process manager is disposed.");
    }
    if ((this.restartGenerationByWorkspaceKey.get(workspaceKey) ?? 0) !== startGeneration) {
      // Changing the model will restart a single workspace. If the old startup request is restored after a reboot,
      // You cannot continue spawning and writing back to the process pool, otherwise the new configuration will be overwritten by the old agent.
      throw new Error("PixCode agent process start was cancelled.");
    }
    // The cwd probe also leaves the event loop and must be placed before final admission and destruction/generation checks.
    const spawnPreflight = await buildPixCodeAgentSpawnPreflight(
      effectiveCommand,
      params.workspacePath,
      this.spawnFallbackCwd,
    );
    admissionSignal.throwIfAborted();
    // env resolve itself is asynchronous, and the recovery barrier may be closed again during this period; it must be before spawn
    // Wait and recheck the generation, don't just rely on the first admission.
    await this.waitForSpawnAdmission?.({ ...params, workspaceKey, signal: admissionSignal });
    if (this.disposed) {
      throw new Error("PixCode agent process manager is disposed.");
    }
    if ((this.restartGenerationByWorkspaceKey.get(workspaceKey) ?? 0) !== startGeneration) {
      throw new Error("PixCode agent process start was cancelled.");
    }
    // When the app is started in local development mode, let the agent sub-process also bring PIXCODE_RUNTIME_ENV=development;
    // NODE_ENV is no longer passed to prevent user shell/runtime variables from affecting the PixCode running mode or leaking to the Bash tool.
    const runtimeEnv = resolvePixCodeRuntimeEnv(process.env);
    log("PixCode agent spawn preflight", {
      workspaceKey,
      spawnPreflight,
    });
    const spawnRequestedAt = Date.now();
    const childEnv = {
      ...sanitizePixCodeRuntimeEnv(process.env),
      [PIXCODE_RUNTIME_ENV_KEY]: runtimeEnv,
      ...spawnEnv,
      ...effectiveCommand.env,
      // The management entrance is determined by the execution host, and the desktop prompt in the shell or deployment command cannot be inherited to the remote end.
      [PIXCODE_PREINSTALLED_TOOLS_AVAILABLE_ENV]:
        spawnEnv[PIXCODE_PREINSTALLED_TOOLS_AVAILABLE_ENV],
      ...(spawnEnv[PIXCODE_PREINSTALLED_TOOLS_AVAILABLE_ENV] ? { PATH: spawnEnv.PATH } : {}),
      // The root directory of the generated file is uniquely determined by the execution host, ensuring that the Agent's write authorization is consistent with the Host's read authorization.
      [GEN_UI_OUTPUT_ROOT_ENV]: join(getAppConfigDir(), GEN_UI_OUTPUT_DIRECTORY),
      // Identity/isolation semantics use workspaceIdentity; cwd continues to use workspacePath.
      ...buildAgentWorkspaceIdentityEnv(params.workspaceIdentity),
      ...buildE2EAgentCoverageEnv(),
    };
    const windowsRuntime =
      process.platform === "win32"
        ? await spawnWindowsRuntimeHost({
            command: effectiveCommand.command,
            args: spawnPreflight.args,
            cwd: spawnPreflight.cwd,
            env: childEnv,
            signal: admissionSignal,
          })
        : undefined;
    const child =
      windowsRuntime?.child ??
      spawn(effectiveCommand.command, spawnPreflight.args, {
        cwd: spawnPreflight.cwd,
        detached: shouldSpawnInDetachedProcessGroup(),
        env: childEnv,
        stdio: ["pipe", "pipe", "pipe"],
      });
    let runtimePid = windowsRuntime ? undefined : child.pid;
    const startedAt = Date.now();
    const stderrTail = createAgentStderrTail();
    const transport = new PixCodeStdioTransport(child, {
      windowsRuntime,
      onStderrLine: (line) => {
        const nativeMarker = "[windows-runtime-host:exit] ";
        if (windowsRuntime && line.startsWith(nativeMarker) && line.length <= 1024) {
          try {
            const value: unknown = JSON.parse(line.slice(nativeMarker.length));
            if (value && typeof value === "object" && !Array.isArray(value)) {
              const fields = value as Record<string, unknown>;
              const numeric = ["hostPid", "helperPid", "runtimePid", "win32Error"];
              const boolean = ["running", "rootExited", "forced", "jobEmpty"];
              if (
                numeric.every(
                  (key) =>
                    typeof fields[key] === "number" &&
                    Number.isInteger(fields[key]) &&
                    fields[key] >= 0 &&
                    fields[key] <= 0xffffffff,
                ) &&
                boolean.every((key) => typeof fields[key] === "boolean") &&
                [
                  "none",
                  "control_lost",
                  "parent_exited",
                  "root_exited",
                  "start_cancelled",
                  "start_timeout",
                  "close_grace_elapsed",
                ].includes(fields.reason as string) &&
                [
                  "none",
                  "arguments",
                  "parent_handle",
                  "control_pipe",
                  "control_owner",
                  "create_job",
                  "configure_job",
                  "stdio_handles",
                  "handle_list",
                  "inherit_list",
                  "job_attribute",
                  "create_cli",
                  "verify_job",
                  "resume_cli",
                  "root_exit_status",
                  "terminate_job",
                  "query_job",
                  "control_write",
                  "control_peek",
                  "control_read",
                  "control_frame",
                  "open_previous_job",
                  "previous_job_membership",
                ].includes(fields.stage as string)
              ) {
                // Reason: Helper and CLI share stderr and cannot transparently transmit JSON text; the identity only takes the runtime when created to avoid late events and uninitialized generation fields.
                serviceLog.info(undefined, "Windows runtime host native exit", {
                  hostPid: process.pid,
                  helperPid: child.pid,
                  runtimePid: windowsRuntime.runtimePid,
                  nativeHostPid: fields.hostPid,
                  nativeHelperPid: fields.helperPid,
                  nativeRuntimePid: fields.runtimePid,
                  reason: fields.reason,
                  stage: fields.stage,
                  win32Error: fields.win32Error,
                  running: fields.running,
                  rootExited: fields.rootExited,
                  forced: fields.forced,
                  jobEmpty: fields.jobEmpty,
                });
              }
            }
          } catch {
            // Diagnostic parsing or logging failures must not interrupt the original stderr/tail path.
          }
        }
        const diagnostic = parsePixCodeProcessDiagnostic(line);
        if (diagnostic && typeof runtimePid === "number") {
          // Root cause: Saving only the exit tail will miss exceptions that survive the runtime; this bypass does not rely on the debug switch.
          // The child when the identity binding is created cannot check the current workspace to avoid late event string processes after restarting.
          this.reportProcessLifecycle((reporter) =>
            reporter.onException?.({
              pid: runtimePid!,
              provider: PIXCODE_AGENT_PROVIDER,
              ...(this.lane ? { lane: this.lane } : {}),
              workspacePath: params.workspacePath,
              runtimeGeneration,
              runtimeInstanceId,
              diagnostic: {
                ...diagnostic,
                // The desensitized placeholder may be longer than the original text and must be limited again to avoid legal exceptions rejected by the IPC schema.
                name: redactAgentDiagnostic(diagnostic.name).slice(
                  0,
                  PIXCODE_PROCESS_DIAGNOSTIC_NAME_MAX_CHARS,
                ),
                message: redactAgentDiagnostic(diagnostic.message).slice(
                  0,
                  PIXCODE_PROCESS_DIAGNOSTIC_MESSAGE_MAX_CHARS,
                ),
                ...(diagnostic.stack !== undefined
                  ? {
                      stack: redactAgentDiagnostic(diagnostic.stack).slice(
                        0,
                        PIXCODE_PROCESS_DIAGNOSTIC_STACK_MAX_CHARS,
                      ),
                    }
                  : {}),
              },
            }),
          );
          return;
        }
        stderrTail.append(line);
        debugLog(line);
      },
      ownedProcessStartedAtMs: spawnRequestedAt,
      // Under POSIX, the child is started by this manager with detached=true, and the pid is also the Host.
      // Owned independent PGID; cleanup can still recycle descendants of the same group by group after an abnormal root exit.
      ...(process.platform !== "win32" && runtimePid ? { ownedProcessGroupId: runtimePid } : {}),
    });
    const client = new PixCodeProtocolClient(transport, {
      requireStorageStartup: effectiveCommand.supportsStorageStartup,
      requestTimeoutMs: this.requestTimeoutMs,
    });
    const registerNetworkCapture = () => {
      if (runtimePid) {
        const unregister = localRuntimeNetworkCapture.register(client, runtimePid);
        child.once("close", unregister);
      }
    };
    if (!windowsRuntime) registerNetworkCapture();
    // After the Agent process is restarted, the Host still needs runtime identity to distinguish old and new subscriptions and run commands.
    // The Provider Registry is rebuilt by the new Worker from the Config of the Environment to which it belongs, and is no longer re-issued by the UI.
    const runtimeGeneration = (this.runtimeGenerationByWorkspaceKey.get(workspaceKey) ?? 0) + 1;
    this.runtimeGenerationByWorkspaceKey.set(workspaceKey, runtimeGeneration);
    // Lifecycle event association only requires the opaque identity of this runtime and cannot reuse the protocol identity containing workspaceKey.
    const runtimeInstanceId = `agent-${randomUUID()}`;
    const runtimeIdentity: PixCodeAgentRuntimeIdentity = {
      generation: runtimeGeneration,
      identity: this.lane
        ? `${workspaceKey}:${runtimeGeneration}:${runtimePid ?? "unknown"}:${this.lane}`
        : `${workspaceKey}:${runtimeGeneration}:${runtimePid ?? "unknown"}`,
      ...(typeof runtimePid === "number" ? { processId: runtimePid } : {}),
      ...(this.lane ? { lane: this.lane } : {}),
      workspaceKey,
    };
    const exitDiagnostics = Promise.withResolvers<void>();
    const managed: ManagedPixCodeAgentProcess = {
      child,
      runtimePid,
      client,
      exited: false,
      exitDiagnosticsCompleted: exitDiagnostics.promise,
      readyReported: false,
      runtimeIdentity,
      runtimeInstanceId,
      spawned: false,
      startedAt,
      workspace: {
        workspacePath: params.workspacePath,
        ...(params.workspaceIdentity ? { workspaceIdentity: params.workspaceIdentity } : {}),
      },
    };
    this.processesByWorkspaceKey.set(workspaceKey, managed);
    this.ownedProcesses.add(managed);
    const publishStorage = () => {
      if (this.processesByWorkspaceKey.get(workspaceKey) !== managed) return;
      if (client.storageStartup.isWaiting) this.clearIdleTimer(managed);
      else if (
        client.storageStartup.snapshot?.phase === "ready" &&
        client.pendingOperationRequestCount === 0
      ) {
        this.scheduleIdleReclaim(workspaceKey, managed);
      }
      for (const binding of this.bindings.values()) {
        if (binding.processKey !== workspaceKey) continue;
        this.storageStartupEmitter.fire({
          workspaceKey: resolveWorkspaceKey(binding.workspace),
          snapshot: {
            generation: runtimeGeneration,
            state: client.storageStartup.snapshot ?? null,
          },
        });
      }
    };
    client.storageStartup.onDidChange(publishStorage);
    publishStorage();
    if (this.idleTimeoutMs) {
      client.onPendingRequestsDrained(() => this.scheduleIdleReclaim(workspaceKey, managed));
    }
    const onSpawn = () => {
      if (managed.exited) return;
      managed.spawned = true;
      // Node spawn() will first return ChildProcess and then report cwd/command ENOENT asynchronously.
      // The old code issued runtimeRestarted before confirming that spawn was successful, and the subscriber immediately reconnected and triggered again
      // Start, eventually forming a self-excited storm of failed startup -> false restart -> reconnection. Only spawn events represent
      // The new CLI runtime is real and can safely notify v4 subscribers to resubscribe.
      if (this.processesByWorkspaceKey.get(workspaceKey) === managed) {
        for (const binding of this.bindings.values()) {
          if (binding.processKey === workspaceKey) this.publishAvailable(managed, binding);
        }
      }
      if (typeof runtimePid === "number") {
        this.reportProcessLifecycle((reporter) =>
          reporter.onSpawn({
            pid: runtimePid!,
            provider: PIXCODE_AGENT_PROVIDER,
            ...(this.lane ? { lane: this.lane } : {}),
            workspacePath: params.workspacePath,
            command: effectiveCommand.command,
            args: effectiveCommand.args ?? [],
            startedAt,
            runtimeGeneration,
            runtimeInstanceId,
          }),
        );
      }
      this.reportRuntimeReady(managed);
      log("PixCode agent process started", {
        workspaceKey,
        command: effectiveCommand.command,
        cwd: spawnPreflight.cwd,
        pid: runtimePid,
        runtimeHostPid: windowsRuntime?.child.pid,
        durationMs: Date.now() - startStartedAt,
      });
    };
    if (!windowsRuntime) child.once("spawn", onSpawn);
    child.once("error", (error) => {
      errorLog(
        `PixCode agent process error${this.processLifecycleReporter?.onError ? ` ${PIXCODE_AGENT_LIFECYCLE_LOG_MARKER}` : ""}`,
        {
          workspaceKey,
          pid: runtimePid,
          runtimeHostPid: windowsRuntime?.child.pid,
          runtimeIdentity: runtimeIdentity.identity,
          errorName: error.name,
          errorMessage: error.message,
          errorStack: error.stack,
          spawnPreflight,
        },
      );
      const errno = error as NodeJS.ErrnoException;
      this.reportProcessLifecycle((reporter) =>
        reporter.onError?.({
          pid: typeof runtimePid === "number" ? runtimePid : null,
          provider: PIXCODE_AGENT_PROVIDER,
          ...(this.lane ? { lane: this.lane } : {}),
          workspacePath: params.workspacePath,
          command: effectiveCommand.command,
          args: effectiveCommand.args ?? [],
          errorName: error.name || "Error",
          ...(typeof errno.code === "string" ? { errorCode: errno.code } : {}),
          errorMessage: error.message,
          ...(error.stack ? { errorStack: error.stack } : {}),
          runtimeGeneration,
          runtimeInstanceId,
          occurredAt: Date.now(),
        }),
      );
      if (child.pid == null) {
        exitDiagnostics.resolve();
        this.ownedProcesses.delete(managed);
      }
    });
    const onExit = async (code: number | null, signal: NodeJS.Signals | null) => {
      try {
        managed.exited = true;
        this.clearIdleTimer(managed);
        const endedAt = Date.now();
        const terminationKind = managed.terminationIntent?.kind ?? "unexpected";
        // Protocol parsing/stream failure will first trigger protocol-close, and then the Host will use SIGTERM
        // Recycle still alive processes. If only the active termination intent is transparently transmitted, the desktop can only see the final signal.
        // Unable to distinguish protocol failure from controlled exit; retain first cleanup reason as structured root cause.
        const terminationReason = managed.terminationIntent?.reason ?? managed.firstCleanupReason;
        // The protocol has expired immediately, but exit preceded stderr EOF; retaining old runtime closure identity for final diagnostics.
        await transport.waitForStderrDrain();
        const stderr = stderrTail.snapshot();
        const exitContext = {
          workspaceKey,
          pid: runtimePid,
          runtimeHostPid: windowsRuntime?.child.pid,
          runtimeIdentity: runtimeIdentity.identity,
          code,
          signal,
          terminationKind,
          terminationReason,
        };
        // The previous log only had the new "process started" and lacked the exit trace of the old pid.
        // After agent native crashes, the UI will only see protocol close/Session is not active, and cannot determine whether it crashed or actively restarted.
        log("PixCode agent process exited", exitContext);
        if (terminationKind === "unexpected") {
          // Agent's top-level exception only writes stderr and exits with non-zero code; stderr used to only enter the development state
          // debug, the production log only has code=1, and the exception cannot be restored. You cannot judge only by non-zero code: signal crash
          // The same as the long-running Agent's self-exit 0, which is an unexpected exit.
          // There are already independent life cycle events, and the wrapper log is explicitly marked to prevent Electron from counting it as a JS exception.
          errorLog(
            `PixCode agent process exited unexpectedly${this.processLifecycleReporter ? ` ${PIXCODE_AGENT_LIFECYCLE_LOG_MARKER}` : ""}`,
            {
              ...exitContext,
              stderr,
            },
          );
        }
        if (terminationKind === "unexpected" && !this.lane) {
          this.reportRuntimeExited(managed, { code, signal, endedAt });
        }
        if (typeof runtimePid === "number") {
          this.reportProcessLifecycle((reporter) =>
            reporter.onExit({
              pid: runtimePid!,
              provider: PIXCODE_AGENT_PROVIDER,
              ...(this.lane ? { lane: this.lane } : {}),
              workspacePath: params.workspacePath,
              exitCode: code,
              signal,
              endedAt,
              terminationKind,
              runtimeReady: managed.readyAt != null,
              ...(terminationReason ? { terminationReason } : {}),
              runtimeGeneration,
              runtimeInstanceId,
              uptimeMs: Math.max(0, endedAt - startedAt),
              stderrLineCount: stderr.lineCount,
              ...(terminationKind === "unexpected" && stderr.tail.length > 0
                ? { stderrTail: stderr.tail }
                : {}),
            }),
          );
        }
      } finally {
        exitDiagnostics.resolve();
      }
    };
    if (windowsRuntime) windowsRuntime.onRootExit(onExit);
    else child.once("exit", onExit);
    client.onRequestTimeout((event) => {
      if (this.processesByWorkspaceKey.get(workspaceKey) !== managed) {
        return;
      }
      if (event.method === "workspace/cancelGenerateText") {
        warnLog(
          "PixCode agent cancel notification timed out; keeping client (best-effort control plane)",
          {
            workspaceKey,
            method: event.method,
            requestId: event.requestId,
            timeoutMs: event.timeoutMs,
            pid: runtimePid,
          },
        );
        return;
      }
      warnLog("PixCode agent request timed out; disposing stale protocol client", {
        workspaceKey,
        method: event.method,
        requestId: event.requestId,
        timeoutMs: event.timeoutMs,
        pid: runtimePid,
      });
      this.processesByWorkspaceKey.delete(workspaceKey);
      this.reportRuntimeUnavailable(managed);
      // timeout indicates that the protocol request/response link is no longer trustworthy. The old implementation only rejects the current request,
      // However, the child has not yet exited, and the subsequent workspace will continue to reuse the bad client and time out repeatedly.
      // Here we actively recycle the process tree, allowing getClient to pull up a clean app-server again next time.
      void this.cleanupManagedProcessWithRetry(
        managed,
        "request-timeout",
        "request-timeout",
        "request timeout",
      ).catch(() => undefined);
    });
    client.onClose(() => {
      const wasActiveClient = this.processesByWorkspaceKey.get(workspaceKey) === managed;
      log("PixCode agent protocol client closed", {
        workspaceKey,
        pid: runtimePid,
        runtimeIdentity: runtimeIdentity.identity,
        wasActiveClient,
      });
      if (wasActiveClient) {
        this.processesByWorkspaceKey.delete(workspaceKey);
      }
      this.reportRuntimeUnavailable(managed);
      if (this.ownedProcesses.has(managed)) {
        // The root child's exit does not mean that the same set of MCP descendants have exited. Even if protocol close
        // When the root process exits, the Host ownership must be released only after idempotent recycling is completed according to the original process group.
        void this.cleanupManagedProcessWithRetry(
          managed,
          "protocol-close",
          "protocol-close",
          "protocol close",
        ).catch(() => undefined);
      }
    });
    if (windowsRuntime) {
      const assertAdmission = () => {
        admissionSignal.throwIfAborted();
        if (
          this.disposed ||
          (this.restartGenerationByWorkspaceKey.get(workspaceKey) ?? 0) !== startGeneration
        ) {
          throw new Error("PixCode agent process start was cancelled.");
        }
      };
      try {
        // ready is an asynchronous boundary. Recheck the original admission before restoring the CLI. The old startup cannot be revived across generations.
        assertAdmission();
        runtimePid = await windowsRuntime.ready();
        managed.runtimePid = runtimePid;
        runtimeIdentity.processId = runtimePid;
        runtimeIdentity.identity = this.lane
          ? `${workspaceKey}:${runtimeGeneration}:${runtimePid}:${this.lane}`
          : `${workspaceKey}:${runtimeGeneration}:${runtimePid}`;
        assertAdmission();
        registerNetworkCapture();
        await windowsRuntime.start();
        onSpawn();
      } catch (error) {
        if (this.processesByWorkspaceKey.get(workspaceKey) === managed)
          this.processesByWorkspaceKey.delete(workspaceKey);
        await this.cleanupManagedProcessWithRetry(
          managed,
          "protocol-close",
          "protocol-close",
          "start cancellation",
        ).catch(() => undefined);
        throw error;
      }
    }
    return client;
  }

  async getRuntimeIdentity(params: {
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<PixCodeAgentRuntimeIdentity> {
    const workspaceKey = this.processKey(params);
    const managed = this.processesByWorkspaceKey.get(workspaceKey);
    // runtime identity is the query interface, but the old implementation reuses the startup getClient.
    // Causes passive probes such as provider saving to implicitly spawn the Agent CLI by the number of workspaces.
    if (!managed || managed.exited || managed.child.killed) {
      throw new Error("PixCode agent runtime identity is unavailable.");
    }
    return { ...managed.runtimeIdentity, workspaceKey: resolveWorkspaceKey(params) };
  }

  async canStart(params: {
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<{ available: boolean; workspaceKey: string; reason?: string }> {
    const workspaceKey = resolveWorkspaceKey(params);
    try {
      const command = await this.commandResolver({
        ...params,
        ...(this.presentationSurface ? { presentationSurface: this.presentationSurface } : {}),
        workspaceKey,
      });
      return command
        ? { available: true, workspaceKey }
        : {
            available: false,
            workspaceKey,
            reason: "PIXCODE_AGENT_SERVER_COMMAND is not configured",
          };
    } catch (error) {
      return {
        available: false,
        workspaceKey,
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async disposeWorkspace(params: {
    workspacePath: string;
    workspaceIdentity?: string;
  }): Promise<void> {
    this.bindingFlights.delete(resolveWorkspaceKey(params));
    const workspaceKey = this.processKey(params);
    const closing = this.closing.get(workspaceKey);
    if (closing) {
      await closing;
      return;
    }
    this.restartGenerationByWorkspaceKey.set(
      workspaceKey,
      (this.restartGenerationByWorkspaceKey.get(workspaceKey) ?? 0) + 1,
    );
    this.abortPendingStarts(workspaceKey);
    const managed =
      this.processesByWorkspaceKey.get(workspaceKey) ??
      [...this.ownedProcesses].find(
        (candidate) => candidate.runtimeIdentity.workspaceKey === workspaceKey,
      );
    this.processesByWorkspaceKey.delete(workspaceKey);
    // dispose cannot delete an unfinished start promise from the tracking table. Deletion will make
    // The next time getClient in recovery/UI opens another spawn, the old promise may then go out of sync.
    // resolve writes back to the process pool, forming a spawn/dispose storm in the same workspace. Generational check will make old
    // The promise fails before the actual spawn, and finally the map is cleaned up according to the promise identity.
    if (managed) {
      // restartWorkspaceProcess recycles the physical process bound to the workspace, including all shared workspaces.
      // DisposeAll cannot be reused, otherwise the entire manager will be marked as closed, and subsequent launches/preheating cannot be restarted.
      this.reportRuntimeUnavailable(managed);
      await this.cleanupManagedProcessWithRetry(
        managed,
        "workspace-dispose",
        "workspace-dispose-retry",
        "workspace dispose",
      );
    }
  }

  private abortPendingStarts(
    workspaceKey: string,
    reason = new Error("PixCode agent process start was cancelled."),
  ): void {
    const controllers = this.startAdmissionAbortControllersByWorkspaceKey.get(workspaceKey);
    if (!controllers) {
      return;
    }
    for (const controller of controllers) {
      controller.abort(reason);
    }
  }

  private abortAllPendingStarts(
    reason = new Error("PixCode agent process manager is disposed."),
  ): void {
    for (const workspaceKey of this.startAdmissionAbortControllersByWorkspaceKey.keys()) {
      this.abortPendingStarts(workspaceKey, reason);
    }
  }

  disposeAll(): void {
    this.disposed = true;
    this.storageStartupEmitter.dispose();
    this.abortAllPendingStarts();
    for (const managed of this.ownedProcesses) {
      this.recordTerminationIntent(managed, "manager-dispose");
      this.reportRuntimeUnavailable(managed);
      managed.client.dispose();
    }
    this.processesByWorkspaceKey.clear();
    this.startingByWorkspaceKey.clear();
  }

  async disposeAllAndWait(): Promise<void> {
    if (this.disposeAllInFlight) {
      return this.disposeAllInFlight;
    }
    this.disposed = true;
    this.storageStartupEmitter.dispose();
    this.abortAllPendingStarts();

    const managedProcesses = [...this.ownedProcesses];
    for (const managed of managedProcesses) {
      this.reportRuntimeUnavailable(managed);
    }
    this.processesByWorkspaceKey.clear();
    this.startingByWorkspaceKey.clear();

    // When app/host exits, the old logic only synchronizes the dispose client, and the SIGKILL of the underlying process tree is covered.
    // Relying on the unref timer, the timer will no longer be executed after the host exits, and pixcode-cli will remain as an orphan process.
    // This allows the host to wait for the agent process tree of each workspace to complete graceful + force cleanup.
    this.disposeAllInFlight = Promise.all(
      managedProcesses.map((managed) => this.cleanupManagedProcessForShutdown(managed)),
    ).then(() => undefined);
    try {
      await this.disposeAllInFlight;
    } finally {
      this.disposeAllInFlight = undefined;
    }
  }
}
