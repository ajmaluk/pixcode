import { execFile } from "node:child_process";

/**
 * Linux closes the ability to detect resident trays (spec: docs/desktop/linux-close-to-tray.md).
 *
 * The capability signal is whether there is an owner of org.kde.StatusNotifierWatcher on session DBus:
 * KDE/XFCE provides it natively; GNOME removes the tray by default and requires users to install the AppIndicator class extension.
 * Electron's new Tray() is successfully created on GNOME without a host but does not render or report an error (fails silently).
 * Therefore, the resident switch cannot rely on whether the tray is successfully created and must explicitly detect the DBus name.
 */

export interface DesktopCloseToTrayCapability {
  /** Turn off whether the resident tray is available */
  supported: boolean;
  /** Whether it is a GNOME desktop and has no tray; it is only used to set the page gray text and add extension installation prompts */
  gnomeLikeWithoutTray: boolean;
}

export type TraySupportCommandExecutor = (
  command: string,
  args: string[],
  timeoutMs: number,
) => Promise<{ stdout: string }>;

const STATUS_NOTIFIER_WATCHER_NAME = "org.kde.StatusNotifierWatcher";

const defaultExecutor: TraySupportCommandExecutor = (command, args, timeoutMs) =>
  new Promise((resolve, reject) => {
    execFile(command, args, { timeout: timeoutMs, windowsHide: true }, (error, stdout) => {
      if (error) {
        reject(error);
        return;
      }
      resolve({ stdout });
    });
  });

/** Detection tools to try in sequence: gdbus (standard on GNOME systems) → busctl (standard on systemd systems) → qdbus (QT systems) */
const probeCommands: ReadonlyArray<{ command: string; args: string[] }> = [
  {
    command: "gdbus",
    args: [
      "call",
      "--session",
      "--dest",
      "org.freedesktop.DBus",
      "--object-path",
      "/org/freedesktop/DBus",
      "--method",
      "org.freedesktop.DBus.NameHasOwner",
      STATUS_NOTIFIER_WATCHER_NAME,
    ],
  },
  {
    command: "busctl",
    args: [
      "--user",
      "call",
      "org.freedesktop.DBus",
      "/org/freedesktop/DBus",
      "org.freedesktop.DBus",
      "NameHasOwner",
      "s",
      STATUS_NOTIFIER_WATCHER_NAME,
    ],
  },
  {
    command: "qdbus",
    args: [
      "org.freedesktop.DBus",
      "/org/freedesktop/DBus",
      "org.freedesktop.DBus.NameHasOwner",
      STATUS_NOTIFIER_WATCHER_NAME,
    ],
  },
];

/**
 * Parse the NameHasOwner output of the three tools:
 * gdbus `(true,)` / busctl `b "true"` / qdbus `true`. Unrecognized returns null.
 */
export function parseStatusNotifierOwnerOutput(stdout: string): boolean | null {
  const text = stdout.trim();
  // The boolean output of busctl is `b true` / `b false` without quotes (quotes are only used for string types);
  // Quoted variants are accepted, and fallback links must remain compatible with actual tool output (CR-01).
  if (/^\(true,?\)$/.test(text) || /^b\s+"?true"?$/.test(text) || text === "true") {
    return true;
  }
  if (/^\(false,?\)$/.test(text) || /^b\s+"?false"?$/.test(text) || text === "false") {
    return false;
  }
  return null;
}

/** XDG_CURRENT_DESKTOP including gnome (case-insensitive) is regarded as GNOME desktop */
export function isGnomeLikeDesktop(env: NodeJS.ProcessEnv): boolean {
  const desktop = env.XDG_CURRENT_DESKTOP ?? env.XDG_SESSION_DESKTOP ?? "";
  return desktop.toLowerCase().split(/[:;]/).includes("gnome");
}

export async function detectDesktopCloseToTrayCapability(options: {
  platform: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  execute?: TraySupportCommandExecutor;
  commandTimeoutMs?: number;
}): Promise<DesktopCloseToTrayCapability> {
  const execute = options.execute ?? defaultExecutor;
  const timeoutMs = options.commandTimeoutMs ?? 1500;
  const env = options.env ?? process.env;

  if (options.platform !== "linux") {
    // The Windows tray is always available; macOS does not use the tray (window closing semantics are taken care of by the system Dock model).
    return { supported: true, gnomeLikeWithoutTray: false };
  }

  // Any tool will return if it gives a clear result; all failures will be treated as "unavailable" (safe default, never lose connection).
  for (const probe of probeCommands) {
    try {
      const { stdout } = await execute(probe.command, probe.args, timeoutMs);
      const hasOwner = parseStatusNotifierOwnerOutput(stdout);
      if (hasOwner !== null) {
        return { supported: hasOwner, gnomeLikeWithoutTray: !hasOwner && isGnomeLikeDesktop(env) };
      }
    } catch {
      // Tool missing/execution failed/timed out: try next
    }
  }
  return { supported: false, gnomeLikeWithoutTray: isGnomeLikeDesktop(env) };
}

/**
 * The window closing branch is a synchronous callback and cannot be awaited for detection; the main process uses this monitor to maintain the synchronization cache.
 * Refresh timing: first detection after the app is ready, IPC query on the settings page (re-detection if stale).
 */
export function createCloseToTrayCapabilityMonitor(options: {
  platform: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  execute?: TraySupportCommandExecutor;
  commandTimeoutMs?: number;
  staleMs?: number;
  now?: () => number;
}) {
  const staleMs = options.staleMs ?? 10_000;
  const now = options.now ?? Date.now;
  let cached: DesktopCloseToTrayCapability | null = null;
  let cachedAt = 0;
  let pending: Promise<DesktopCloseToTrayCapability> | null = null;

  const detect = () =>
    detectDesktopCloseToTrayCapability({
      platform: options.platform,
      env: options.env,
      execute: options.execute,
      commandTimeoutMs: options.commandTimeoutMs,
    });

  return {
    /** Synchronous cache; it is null before the first detection is completed after startup (the caller presses "unavailable" safe default processing) */
    getSync(): DesktopCloseToTrayCapability | null {
      return cached;
    },
    refresh(force = false): Promise<DesktopCloseToTrayCapability> {
      if (!force && cached && now() - cachedAt < staleMs) {
        return Promise.resolve(cached);
      }
      pending ??= detect()
        .then((result) => {
          cached = result;
          cachedAt = now();
          return result;
        })
        .finally(() => {
          pending = null;
        });
      return pending;
    },
  };
}

export type CloseToTrayCapabilityMonitor = ReturnType<typeof createCloseToTrayCapabilityMonitor>;

/**
 * Final verdict on the ability to hide the window when closing the window (CR-01): The existence of DBus watcher only proves that "the desktop may have a tray host",
 * There is no proof that the Electron Tray instance was created successfully (missing icons, not-ready sessions, etc. will cause new Tray() to throw an error).
 * Before hiding the window, you must verify that the end user entrance actually exists, otherwise it will violate the spec's promise of "not losing contact after hiding".
 * - Windows: The tray instance is created successfully (no DBus concept)
 * - Linux: The tray instance is created successfully ∧ The DBus capability detection is passed (the prerequisite for creation is that the detection is passed, and the two conditions are guaranteed)
 *   Extreme scenario where watcher goes offline midway)
 * - Other platforms: cannot be hidden (darwin uses the system default and does not enter this branch)
 */
export function resolveCloseToTraySupported(input: {
  platform: NodeJS.Platform;
  desktopTrayReady: boolean;
  capabilitySupported: boolean | undefined;
}): boolean {
  if (input.platform === "win32") {
    return input.desktopTrayReady;
  }
  if (input.platform === "linux") {
    return input.desktopTrayReady && input.capabilitySupported === true;
  }
  return false;
}

/**
 * Linux default value return (spec: Settings section).
 * shared's migrateCloseToTrayOnWindowsDefault has no platform concept, and existing Linux users have been reset to true;
 * However, Linux has not set an entrance before, and the stock true cannot be an explicit choice by the user. It is forced to return to the default off at first startup.
 */
export function resolveCloseToTrayBootstrapValue(input: {
  platform: NodeJS.Platform;
  stored: boolean | undefined;
  linuxMigrationInitialized: boolean | undefined;
}): { value: boolean; needsLinuxMigration: boolean } {
  if (input.platform !== "linux") {
    return { value: input.stored ?? true, needsLinuxMigration: false };
  }
  if (input.linuxMigrationInitialized !== true) {
    return { value: false, needsLinuxMigration: true };
  }
  return { value: input.stored ?? false, needsLinuxMigration: false };
}

/**
 * Runtime value ruling after migration persistence failure (CR-02): When the persistence layer is not writable (disk full/read-only, etc.),
 * The memory value falls back to the current value of the persistent file, maintaining "file is the only source of trust" - otherwise main presses false
 * The processing and setting page reads true in the file and re-forms the dual data source. Migration will be retried next time;
 * During the failure, Linux users maintain the old behavior (migration is not completed), which is acceptable.
 */
export function resolveCloseToTrayRuntimeValue(input: {
  platform: NodeJS.Platform;
  stored: boolean | undefined;
  linuxMigrationInitialized: boolean | undefined;
  migrationPersisted: boolean;
}): boolean {
  const bootstrap = resolveCloseToTrayBootstrapValue(input);
  if (bootstrap.needsLinuxMigration && !input.migrationPersisted) {
    return input.stored ?? true;
  }
  return bootstrap.value;
}
