import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import type {
  MicrophoneAccessResetResult,
  MicrophoneAccessResult,
  MicrophoneSettingsTarget,
} from "@pixcode/shared";
import { PlatformChannels } from "@pixcode/shared";
import { app, ipcMain, shell, systemPreferences } from "electron";

const execFileAsync = promisify(execFile);
const SAFE_BUNDLE_ID = /^[A-Za-z0-9.-]+$/;

// Only the fixed addresses listed here are allowed to be opened. The renderer can only select target and cannot pass any URL.
// The Linux desktop environment does not have a unified setting page address and does not provide jump (docs/chat/composer-voice-input.md).
const MICROPHONE_SETTINGS_URLS: Partial<
  Record<NodeJS.Platform, Record<MicrophoneSettingsTarget, string>>
> = {
  darwin: {
    privacy: "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone",
    sound: "x-apple.systempreferences:com.apple.preference.sound?input",
  },
  win32: {
    privacy: "ms-settings:privacy-microphone",
    sound: "ms-settings:sound",
  },
};

export async function ensureMicrophoneAccess(
  platform: NodeJS.Platform = process.platform,
): Promise<MicrophoneAccessResult> {
  if (platform !== "darwin" && platform !== "win32") return "unsupported";
  const status = systemPreferences.getMediaAccessStatus("microphone");
  if (status === "granted") return "granted";
  if (platform === "darwin" && status === "not-determined") {
    return (await systemPreferences.askForMediaAccess("microphone")) ? "granted" : "denied";
  }
  // Windows "unknown" / "not-determined" cannot be proven to be rejected, giving the true result of getUserMedia.
  return status === "denied" || status === "restricted" ? "denied" : "unsupported";
}

/** The bundle id of the current App, read from the Info.plist of the running .app (TCC records authorization according to it) */
async function readOwnBundleId(): Promise<string> {
  // process.execPath = <App>.app/Contents/MacOS/<executable file>
  const plist = join(dirname(dirname(process.execPath)), "Info.plist");
  const { stdout } = await execFileAsync("/usr/libexec/PlistBuddy", [
    "-c",
    "Print :CFBundleIdentifier",
    plist,
  ]);
  const bundleId = stdout.trim();
  if (!SAFE_BUNDLE_ID.test(bundleId)) throw new Error(`invalid bundle id: ${bundleId}`);
  return bundleId;
}

/**
 * macOS "Reauthorization" (docs/chat/composer-voice-input.md "Permissions Guide Overlay").
 * Reason: There is no "+" in the macOS microphone list. After the user has rejected it or the system has silently rejected it, the askForMediaAccess box no longer pops up.
 * PixCode may also not be found in the settings page. It only resets PixCode's own records and allows the system to pop up the box again. The user still needs to click "Allow".
 * Whether a restart is required is determined by the status after reset, and no timing judgment is made.
 */
export async function resetMicrophoneAccess(logger: {
  warn: (...args: unknown[]) => void;
}): Promise<MicrophoneAccessResetResult> {
  if (process.platform !== "darwin") return "failed";
  const before = systemPreferences.getMediaAccessStatus("microphone");
  // Do not reset when it has been allowed (for example, the user has just opened it in the system settings) to avoid deleting valid authorizations.
  if (before === "granted") return "granted";
  // MDM restrictions cannot be lifted by the user and there is no point in resetting them.
  if (before === "restricted") return "failed";
  // The development version is com.github.Electron shared by all Electrons that have not been renamed. TCC records by path, and reset by bundle id has no effect.
  // And it will affect other projects, so tccutil is only executed in the packaged version.
  if (app.isPackaged) {
    try {
      await execFileAsync("/usr/bin/tccutil", ["reset", "Microphone", await readOwnBundleId()]);
    } catch (error) {
      logger.warn(
        `[voice-input] reset microphone access failed error=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return "failed";
    }
  }
  const status = systemPreferences.getMediaAccessStatus("microphone");
  if (status === "granted") return "granted";
  if (status === "not-determined") {
    return (await systemPreferences.askForMediaAccess("microphone")) ? "granted" : "denied";
  }
  // After reset, the current process still reads the old results: the box will pop up again after restarting.
  return "restart-required";
}

export function registerDesktopMicrophoneIpcHandlers(logger: {
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
}) {
  ipcMain.handle(PlatformChannels.MicrophoneAccess, async (): Promise<MicrophoneAccessResult> => {
    const result = await ensureMicrophoneAccess();
    logger.info(`[voice-input] microphone access platform=${process.platform} result=${result}`);
    return result;
  });
  // Reset the serialization in the main process: multiple input boxes share the same result when clicking "Reauthorize" at the same time.
  // tccutil and system authorization requests are not executed concurrently.
  let pendingReset: Promise<MicrophoneAccessResetResult> | null = null;
  ipcMain.handle(PlatformChannels.ResetMicrophoneAccess, () => {
    pendingReset ??= resetMicrophoneAccess(logger)
      .catch((error: unknown): MicrophoneAccessResetResult => {
        logger.warn(
          `[voice-input] reset microphone access error=${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        return "failed";
      })
      .then((result) => {
        logger.info(
          `[voice-input] reset microphone access result=${result} packaged=${app.isPackaged}`,
        );
        return result;
      })
      .finally(() => {
        pendingReset = null;
      });
    return pendingReset;
  });
  ipcMain.handle(
    PlatformChannels.OpenMicrophoneSettings,
    async (_event, target: unknown): Promise<boolean> => {
      if (target !== "privacy" && target !== "sound") return false;
      const url = MICROPHONE_SETTINGS_URLS[process.platform]?.[target];
      if (!url) return false;
      try {
        await shell.openExternal(url);
        return true;
      } catch (error) {
        logger.warn(
          `[voice-input] open microphone settings failed target=${target} error=${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        return false;
      }
    },
  );
}
