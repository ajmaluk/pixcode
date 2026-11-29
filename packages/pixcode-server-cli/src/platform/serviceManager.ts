import { access } from "node:fs/promises";
import { basename, join } from "node:path";
import { stablePathId, type ServerLayout } from "../runtime/paths.js";

export type ServicePlatform = "darwin" | "linux" | "win32";

export interface ServiceDescriptor {
  kind: "launchd" | "systemd" | "task-scheduler";
  name: string;
  content: string;
}

export interface ServiceCommandExecutor {
  run(command: string, args: readonly string[]): Promise<void>;
  runResult?: (
    command: string,
    args: readonly string[],
    options?: { timeoutMs?: number },
  ) => Promise<ServiceCommandResult>;
}

export interface ServiceCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export function createDaemonServiceDescriptor(options: {
  platform: ServicePlatform;
  layout: ServerLayout;
}): ServiceDescriptor {
  return createServiceDescriptor({
    platform: options.platform,
    command: join(
      options.layout.stableBinDir,
      options.platform === "win32" ? "pixcode.cmd" : "pixcode",
    ),
    args: ["serve", "--supervisor", "--service-entry", "--server-root", options.layout.serverRoot],
    name: `in.uthakkan.pixcode.server.${stablePathId(options.layout.serverRoot)}`,
  });
}

export function serviceDescriptorPath(layout: ServerLayout, descriptor: ServiceDescriptor): string {
  const extension =
    descriptor.kind === "launchd" ? "plist" : descriptor.kind === "systemd" ? "service" : "json";
  return join(layout.serviceDir, `${descriptor.name}.${extension}`);
}

export function createServiceDescriptor(options: {
  platform: ServicePlatform;
  command: string;
  args?: string[];
  name?: string;
}): ServiceDescriptor {
  const name = options.name ?? "in.uthakkan.pixcode.server";
  const args = options.args ?? ["serve", "--daemon"];
  if (options.platform === "darwin") {
    return {
      kind: "launchd",
      name,
      // Normal stop makes Supervisor exit 0; restart only on abnormal exit so launchd's unconditional KeepAlive
      // does not immediately respawn a user-stopped daemon. Supervisor itself still handles Core crash backoff.
      content: `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>Label</key><string>${name}</string><key>ProgramArguments</key><array>${[options.command, ...args].map((value) => `<string>${escapeXml(value)}</string>`).join("")}</array><key>RunAtLoad</key><true/><key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict></dict></plist>`,
    };
  }
  if (options.platform === "linux") {
    return {
      kind: "systemd",
      name,
      content: `[Unit]\nDescription=PixCode Server\n[Service]\nExecStart=${shellQuote(options.command)} ${args.map(shellQuote).join(" ")}\nRestart=on-failure\n[Install]\nWantedBy=default.target\n`,
    };
  }
  return {
    kind: "task-scheduler",
    name,
    content: JSON.stringify({
      taskName: name,
      command: options.command,
      args,
      trigger: "logon",
      runLevel: "leastPrivilege",
    }),
  };
}

async function defaultExecutorResult(
  command: string,
  args: readonly string[],
  options?: { timeoutMs?: number },
): Promise<ServiceCommandResult> {
  const { spawn } = await import("node:child_process");
  const env = await resolveServiceManagerEnvironment(command);
  return await new Promise<ServiceCommandResult>((resolve, reject) => {
    const child = spawn(command, [...args], {
      stdio: ["ignore", "pipe", "pipe"],
      ...(env ? { env } : {}),
      ...(options?.timeoutMs ? { timeout: options.timeoutMs, killSignal: "SIGKILL" as const } : {}),
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr?.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.once("error", reject);
    child.once("exit", (_code, signal) => {
      // Bug reason: timeout only kills the command itself while descendants holding pipes keep `close` waiting, blocking detached startup.
      // Close our end of the pipes on signal termination; on normal exit still wait for `close` to collect the full response and avoid losing the Version property.
      if (signal !== null) {
        child.stdout?.destroy();
        child.stderr?.destroy();
      }
    });
    child.once("close", (code) => resolve({ exitCode: code ?? -1, stdout, stderr }));
  });
}

async function defaultExecutor(command: string, args: readonly string[]): Promise<void> {
  const result = await defaultExecutorResult(command, args);
  if (result.exitCode !== 0) {
    const error = new Error(
      `${command} ${args.join(" ")} failed (${result.exitCode}): ${result.stderr}`,
    ) as Error & { exitCode?: number };
    error.exitCode = result.exitCode;
    throw error;
  }
}

const defaultServiceCommandExecutor: ServiceCommandExecutor = {
  run: defaultExecutor,
  runResult: defaultExecutorResult,
};

async function resolveServiceManagerEnvironment(
  command: string,
): Promise<NodeJS.ProcessEnv | undefined> {
  if (command !== "systemctl" || typeof process.getuid !== "function") return undefined;
  const runtimeDir = process.env.XDG_RUNTIME_DIR?.trim() || `/run/user/${process.getuid()}`;
  const busPath = join(runtimeDir, "bus");
  if (
    !(await access(busPath).then(
      () => true,
      () => false,
    ))
  )
    return undefined;
  const dbusAddress = process.env.DBUS_SESSION_BUS_ADDRESS?.trim() || `unix:path=${busPath}`;
  if (
    process.env.XDG_RUNTIME_DIR === runtimeDir &&
    process.env.DBUS_SESSION_BUS_ADDRESS === dbusAddress
  ) {
    return undefined;
  }
  return {
    ...process.env,
    XDG_RUNTIME_DIR: runtimeDir,
    DBUS_SESSION_BUS_ADDRESS: dbusAddress,
  };
}

export async function isServiceManagerAvailable(
  platform: ServicePlatform,
  executor: ServiceCommandExecutor = defaultServiceCommandExecutor,
): Promise<boolean> {
  if (!executor.runResult) return true;
  try {
    // Bug reason: non-interactive SSH may inherit a stale D-Bus address, causing systemctl/launchctl probes to
    // exhaust the connection budget. Capability probing must be bounded; real register/start still preserves full errors without this short timeout.
    if (platform === "linux") {
      // Bug reason: chroot/offline skips systemctl probes and returns 0, leading to accidental registration without a user bus.
      // Require a non-empty property response from the manager to confirm availability without relying on localized messages or overriding offline settings.
      const result = await executor.runResult(
        "systemctl",
        ["--user", "show", "--property=Version"],
        { timeoutMs: 2_000 },
      );
      return result.exitCode === 0 && /^Version=\S.*$/mu.test(result.stdout);
    }
    if (platform === "darwin") {
      if (typeof process.getuid !== "function") return false;
      return (
        (
          await executor.runResult("launchctl", ["print", `user/${process.getuid()}`], {
            timeoutMs: 2_000,
          })
        ).exitCode === 0
      );
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * systemd registration failure stage: `load` for daemon-reload / enable (no unit started);
 * `start` for start after the unit is enabled. launchd and Task Scheduler registration errors carry no stage.
 */
type ServiceRegistrationStage = "load" | "start";

export function isServiceLoadFailure(error: unknown): boolean {
  return error instanceof Error && (error as { stage?: unknown }).stage === "load";
}

export async function registerService(
  descriptor: ServiceDescriptor,
  descriptorPath: string,
  executor: ServiceCommandExecutor = defaultServiceCommandExecutor,
): Promise<void> {
  let stage: ServiceRegistrationStage | undefined;
  try {
    if (descriptor.kind === "launchd") {
      // Label is stable but plist contents may change; unload the old job first so a failed load does not let start wake old args.
      try {
        await executor.run("launchctl", ["unload", "-w", descriptorPath]);
      } catch (error: unknown) {
        if (!isServiceMissingError(error)) throw error;
      }
      await executor.run("launchctl", ["load", "-w", descriptorPath]);
      await executor.run("launchctl", ["start", descriptor.name]);
    } else if (descriptor.kind === "systemd") {
      // Bug reason: `enable --now` combines load and start into one call, making it impossible to know whether the unit started on failure,
      // forcing callers to always error. Splitting by stage lets us safely fall back when load fails because no unit was started.
      stage = "load";
      await executor.run("systemctl", ["--user", "daemon-reload"]);
      await executor.run("systemctl", ["--user", "enable", descriptorPath]);
      stage = "start";
      // `enable` creates the unit by filename; start with the full filename rather than relying on systemd suffix completion.
      await executor.run("systemctl", ["--user", "start", basename(descriptorPath)]);
    } else {
      const parsed = JSON.parse(descriptor.content) as {
        taskName: string;
        command: string;
        args: string[];
      };
      await executor.run("schtasks", [
        "/Create",
        "/TN",
        parsed.taskName,
        "/TR",
        [parsed.command, ...parsed.args]
          .map((value) => `"${value.replaceAll('"', '\\"')}"`)
          .join(" "),
        "/SC",
        "ONLOGON",
        "/F",
      ]);
      await executor.run("schtasks", ["/Run", "/TN", parsed.taskName]);
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw Object.assign(
      new Error(`Failed to register service ${descriptor.name} (${descriptorPath}): ${message}`, {
        cause: error,
      }),
      stage ? { stage } : {},
    );
  }
}

const SYSTEMD_STATE_PROPERTIES = [
  "ActiveState",
  "SubState",
  "Result",
  "ExecMainStatus",
  "NRestarts",
] as const;

/**
 * Reads a one-line summary of the current OS service state, used only for error details when `serve --daemon` wait fails (R2 §7.1);
 * query is bounded and returns undefined on failure.
 *
 * Bug reason (ZCT-2117253090228297728): in OS service mode, CLI only waited for ready via status.json. When the unit failed to exec,
 * was killed by signal or OOM, exhausted restart limits, or stayed alive without writing status, the error was always
 * "Timed out waiting for Server ready", leaving the cause inside the service manager and indistinguishable in tickets.
 */
export async function describeServiceState(
  descriptor: ServiceDescriptor,
  executor: ServiceCommandExecutor = defaultServiceCommandExecutor,
): Promise<string | undefined> {
  if (!executor.runResult) return undefined;
  try {
    if (descriptor.kind === "systemd") {
      const result = await executor.runResult(
        "systemctl",
        [
          "--user",
          "show",
          `${descriptor.name}.service`,
          `--property=${SYSTEMD_STATE_PROPERTIES.join(",")}`,
        ],
        { timeoutMs: 2_000 },
      );
      if (result.exitCode !== 0) return undefined;
      const values = new Map(
        result.stdout
          .split("\n")
          .map((line) => line.trim())
          .filter((line) => line.includes("="))
          .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
      );
      const parts = SYSTEMD_STATE_PROPERTIES.flatMap((key) =>
        values.get(key) ? [`${key}=${values.get(key)}`] : [],
      );
      return parts.length > 0 ? parts.join(" ") : undefined;
    }
    if (descriptor.kind === "launchd") {
      const result = await executor.runResult("launchctl", ["list", descriptor.name], {
        timeoutMs: 2_000,
      });
      if (result.exitCode !== 0) return undefined;
      const pid = /"PID"\s*=\s*(\d+);/u.exec(result.stdout)?.[1];
      const lastExitStatus = /"LastExitStatus"\s*=\s*(-?\d+);/u.exec(result.stdout)?.[1];
      const parts = [
        ...(pid ? [`PID=${pid}`] : []),
        ...(lastExitStatus ? [`LastExitStatus=${lastExitStatus}`] : []),
      ];
      return parts.length > 0 ? parts.join(" ") : undefined;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export async function unregisterService(
  descriptor: ServiceDescriptor,
  descriptorPath: string,
  executor: ServiceCommandExecutor = defaultServiceCommandExecutor,
): Promise<void> {
  try {
    if (descriptor.kind === "launchd")
      await executor.run("launchctl", ["unload", "-w", descriptorPath]);
    else if (descriptor.kind === "systemd")
      await executor.run("systemctl", ["--user", "disable", "--now", descriptorPath]);
    else {
      if (await isMissingWindowsTask(descriptor, executor)) return;
      await executor.run("schtasks", ["/Delete", "/TN", descriptor.name, "/F"]);
    }
  } catch (error) {
    // Registration may fail after writing the descriptor, so no corresponding service exists in the OS at uninstall time.
    // Only tolerate "not registered / does not exist"; real failures like permission or execution errors must still block deleting runtime data.
    if (!isServiceMissingError(error, descriptor.kind === "task-scheduler")) throw error;
  }
}

function isServiceMissingError(error: unknown, allowWindowsFileNotFound = false): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const exitCode =
    typeof error === "object" &&
    error !== null &&
    "exitCode" in error &&
    typeof error.exitCode === "number"
      ? error.exitCode
      : undefined;
  const commonMissingMessage =
    /could not find specified service|not loaded|does not exist|specified (?:service|task).*not (?:exist|found)|unit .* not found/iu.test(
      message,
    );
  const windowsMissingMessage = /cannot find the file specified/iu.test(message);
  return (
    commonMissingMessage || (allowWindowsFileNotFound && (exitCode === 2 || windowsMissingMessage))
  );
}

async function isMissingWindowsTask(
  descriptor: ServiceDescriptor,
  executor: ServiceCommandExecutor,
): Promise<boolean> {
  if (!executor.runResult) return false;
  const result = await executor.runResult("schtasks", [
    "/Query",
    "/TN",
    descriptor.name,
    "/HResult",
  ]);
  if (result.exitCode === 0) return false;
  // schtasks /Query /HResult returns HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND) for a
  // missing task. Keep permission/service failures fatal instead of treating every non-zero
  // probe result as an idempotent absence.
  if (result.exitCode === 2 || result.exitCode === 0x80070002 || result.exitCode === -2147024894)
    return true;
  const error = new Error(
    `schtasks /Query /TN ${descriptor.name} failed (${result.exitCode}): ${result.stderr}`,
  ) as Error & { exitCode?: number };
  error.exitCode = result.exitCode;
  throw error;
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
