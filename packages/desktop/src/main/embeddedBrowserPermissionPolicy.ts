import type { Session, Streams } from "electron";
import type { EmbeddedBrowserPermissionDeviceOption } from "@pixcode/shared";
import { readDeviceOptions } from "./embeddedBrowserDeviceOptions.js";
import {
  getEmbeddedBrowserSitePermission,
  initEmbeddedBrowserSitePermissions,
  writeEmbeddedBrowserSitePermission,
} from "./embeddedBrowserSitePermissions.js";

/**
 * The permission gate of the built-in browser partition (CNVD "Unauthorized access to the built-in browser" is fixed, see the spec
 * docs/browser-use/2026-10-08-embedded-browser-permission-governance-spec.md).
 *
 * Electron sessions that do not set a permission handler will automatically approve all permission requests, and malicious pages can be silenced.
 * Get the camera/microphone/clipboard/geolocation; the device class API will still authorize silently when it does not listen to select-* events.
 * The first matching device. This module registers the request/check/device/displayMedia that is rejected by default for this partition.
 * handler: Whitelist of harmless permissions is allowed, sensitive permissions are decided by the user through product-level pop-ups, and the rest are fail-closed.
 *
 * Step-by-step implementation: Sensitive permissions will be denied when the prompt is not injected (safety closed loop first); after the pop-up layer is accessed, it will be selected by the user.
 * Write back memory sessionAllow or persistent store.
 */

export const EMBEDDED_BROWSER_SILENT_ALLOW_PERMISSIONS: ReadonlySet<string> = new Set([
  // Writing to the clipboard corresponds to the "copy" button on the web page, fullscreen/pointerLock corresponds to video full screen and interaction,
  // mediaKeySystem corresponds to DRM video playback: refusal will cause large-scale functional failures without leaking user data.
  "clipboard-sanitized-write",
  "fullscreen",
  "pointerLock",
  "mediaKeySystem",
]);

const PROMPT_PERMISSIONS: ReadonlySet<string> = new Set([
  "media",
  "clipboard-read",
  "geolocation",
  "notifications",
  "midi",
  "midiSysex",
  "idle-detection",
  "speaker-selection",
  "window-management",
  "storage-access",
  "top-level-storage-access",
  "keyboardLock",
  "fileSystem",
]);

/** Device class permissions in check handler enumeration: released to select-* chooser (see check handler comment). */
const DEVICE_CHECK_PERMISSIONS: ReadonlySet<string> = new Set(["usb", "hid", "serial"]);

export type EmbeddedBrowserPermissionPromptAction =
  | "allow-always"
  | "allow-session"
  | "block-always"
  | "dismiss";

export interface EmbeddedBrowserPermissionPromptRequest {
  origin: string;
  permission: string;
  mediaTypes?: readonly string[];
  /** The host renderer webContents id of the guest that triggered the request, and the pop-up window will be routed to the correct window accordingly. */
  hostWebContentsId?: number;
  /** The guest's own webContents id that initiated the request, based on which the renderer only renders in the home tab. */
  guestWebContentsId?: number;
}

export interface EmbeddedBrowserSitePermissionRecord {
  [origin: string]: { [permission: string]: "allow" | "deny" };
}

export interface EmbeddedBrowserSitePermissionStore {
  load(): Promise<EmbeddedBrowserSitePermissionRecord>;
  persist(record: EmbeddedBrowserSitePermissionRecord): Promise<void>;
}

export interface EmbeddedBrowserPermissionLogger {
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
}

export type EmbeddedBrowserPermissionSession = Session;

export interface EmbeddedBrowserDevicePickerSession {
  result: Promise<{ deviceId: string } | null>;
  updateDevices(devices: EmbeddedBrowserPermissionDeviceOption[]): void;
}

export interface EmbeddedBrowserPermissionPolicyOptions {
  logger: EmbeddedBrowserPermissionLogger;
  /** Pop-up layer (Step 2) injection; sensitive permissions are denied by default. */
  prompt?: (
    request: EmbeddedBrowserPermissionPromptRequest,
  ) => Promise<EmbeddedBrowserPermissionPromptAction>;
  /** Persistent site consent record (Step 2/3); by default, decision-making relies only on memory. */
  store?: EmbeddedBrowserSitePermissionStore;
  /**
   * Device selector (Step 2) injection; return session handle: result settles the selected deviceId
   * (null cancels), updateDevices hot updates the device list while the selector is open (Bluetooth scan/
   * USB enumeration will fire select-* continuously, and only one selector can be opened with the same permission).
   * By default, select-* is all disabled (blocking Electron's default behavior of silently authorizing the first device).
   */
  devicePicker?: (input: {
    origin: string;
    permission: string;
    devices: EmbeddedBrowserPermissionDeviceOption[];
    hostWebContentsId?: number;
    guestWebContentsId?: number;
  }) => EmbeddedBrowserDevicePickerSession;
  /**
   * Screen sharing source selection (Step 2) injection; source list and callback semantics require desktopCapturer
   * The context is forwarded to the bridge as a whole, and the policy only keeps logs and rejects by default.
   */
  onDisplayMediaRequest?: (input: { origin: string }, callback: (result: unknown) => void) => void;
}

export const EMBEDDED_BROWSER_PERMISSION_LOG_TAG = "[embedded-browser-permission]";
const LOG_TAG = EMBEDDED_BROWSER_PERMISSION_LOG_TAG;
const UNKNOWN_ORIGIN = "unknown";

export function originFromUrl(url: string | undefined): string {
  try {
    return new URL(url ?? "").origin;
  } catch {
    return UNKNOWN_ORIGIN;
  }
}

export async function applyEmbeddedBrowserPermissionPolicy(
  targetSession: EmbeddedBrowserPermissionSession,
  options: EmbeddedBrowserPermissionPolicyOptions,
): Promise<void> {
  const { logger } = options;

  // The site agrees to record the resident memory (the check handler needs to read it synchronously), and the independent manager is responsible for loading and downloading.
  // The settings page "Website Permissions" and "Clear Browser Data" also go through the same manager to ensure consistent decision-making caliber.
  await initEmbeddedBrowserSitePermissions({
    ...(options.store ? { store: options.store } : {}),
    logger,
  });

  const sessionAllow = new Map<string, Set<string>>();
  const inflight = new Map<string, Promise<EmbeddedBrowserPermissionPromptAction>>();

  const logDecision = (
    decision: "granted" | "denied",
    meta: Record<string, unknown>,
    warn = false,
  ): void => {
    const message = `${LOG_TAG} decision=${decision}`;
    if (warn) logger.warn(message, meta);
    else logger.info(message, meta);
  };

  targetSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    // details is Electron's four-type PermissionRequest union (media with mediaTypes, fileSystem
    // With filePaths, etc.), read is asserted on demand without making structural assumptions.
    const requestingUrl = (details as { requestingUrl?: string }).requestingUrl;
    const mediaTypes = (details as { mediaTypes?: string[] }).mediaTypes;
    const origin = originFromUrl(requestingUrl);
    // The guest's host renderer is the window where the pop-up window should be displayed; non-webview scenes fall back to the guest itself by default.
    const hostWebContentsId = webContents.hostWebContents?.id ?? webContents.id;
    const guestWebContentsId = webContents.id;

    if (EMBEDDED_BROWSER_SILENT_ALLOW_PERMISSIONS.has(permission)) {
      logDecision("granted", { permission, origin, source: "allowlist" });
      callback(true);
      return;
    }

    if (PROMPT_PERMISSIONS.has(permission)) {
      const persisted = getEmbeddedBrowserSitePermission(origin, permission);
      if (persisted === "allow" || persisted === "deny") {
        logDecision(persisted === "allow" ? "granted" : "denied", {
          permission,
          origin,
          source: "site-setting",
        });
        callback(persisted === "allow");
        return;
      }
      if (sessionAllow.get(origin)?.has(permission)) {
        logDecision("granted", { permission, origin, source: "session-allow" });
        callback(true);
        return;
      }
      if (!options.prompt) {
        logDecision("denied", { permission, origin, source: "default-deny" });
        callback(false);
        return;
      }
      // Share a pop-up window with origin+permission concurrent requests (pluginSandbox permissionGate is the same as inflight mode).
      const key = `${origin}|${permission}`;
      let flight = inflight.get(key);
      if (!flight) {
        flight = options
          .prompt({
            origin,
            permission,
            hostWebContentsId,
            guestWebContentsId,
            ...(mediaTypes ? { mediaTypes } : {}),
          })
          .finally(() => {
            inflight.delete(key);
          });
        inflight.set(key, flight);
      }
      void flight.then(
        (action) => {
          const granted = action === "allow-always" || action === "allow-session";
          logDecision(granted ? "granted" : "denied", {
            permission,
            origin,
            source: "user-prompt",
            action,
          });
          if (action === "allow-always") {
            void writeEmbeddedBrowserSitePermission(origin, permission, "allow");
          } else if (action === "allow-session") {
            const grantedSet = sessionAllow.get(origin) ?? new Set<string>();
            grantedSet.add(permission);
            sessionAllow.set(origin, grantedSet);
          } else if (action === "block-always") {
            void writeEmbeddedBrowserSitePermission(origin, permission, "deny");
          }
          callback(granted);
        },
        (error: unknown) => {
          logger.warn(`${LOG_TAG} permission prompt failed: ${String(error)}`);
          callback(false);
        },
      );
      return;
    }

    // openExternal is responsible for the existing window routing of the built-in browser; unrecognized permissions fail-closed, preventing Electron
    // Subsequent versions will add enumeration bypass whitelist.
    logDecision("denied", { permission, origin, source: "default-deny" }, true);
    callback(false);
  });

  targetSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    if (EMBEDDED_BROWSER_SILENT_ALLOW_PERMISSIONS.has(permission)) return true;
    // Device class permission check: actual measurement returns false and requestDevice/requestPort will be in
    // The check layer directly blocks it (zero select-* logs and pages get NotAllowedError), and the chooser does not work at all.
    // Not triggered - the documentation for select-serial-port states that serial permissions are managed by the check handler.
    // Same as setDevicePermissionHandler constant true, release to chooser; device authorization is
    // select-* monitors for exclusive control (no authorization if not selected). Bluetooth is not in the check enumeration and is not affected.
    if (DEVICE_CHECK_PERMISSIONS.has(permission)) return true;
    if (!PROMPT_PERMISSIONS.has(permission)) return false;
    // Electron check may be passed a URL with a trailing slash or path; must use the same origin key as request.
    const origin = originFromUrl(requestingOrigin);
    if (getEmbeddedBrowserSitePermission(origin, permission) === "allow") return true;
    return sessionAllow.get(origin)?.has(permission) === true;
  });

  // Actual semantic correction: if setDevicePermissionHandler returns false, requestDevice will be directly blocked.
  // (NotAllowedError), select-* chooser does not trigger at all (USB/HID/Serial of permission.site
  // Therefore, the request has no pop-up window and no select log). The real security gate is the select-* listening below:
  // Electron will silently authorize the first device when it is not listening; we apply constant registration monitoring (single test assertion),
  // Therefore, handler constant true only means "release to chooser" and does not constitute authorization.
  targetSession.setDevicePermissionHandler(() => true);

  targetSession.setDisplayMediaRequestHandler((request, callback) => {
    const frameUrl = (request as { frame?: { url?: string } }).frame?.url;
    const origin = originFromUrl(frameUrl);
    if (options.onDisplayMediaRequest) {
      // Source selection requires desktopCapturer context and Electron-specific callback semantics, which are forwarded to the bridge as a whole.
      logDecision("granted", { permission: "display-capture", origin, source: "source-picker" });
      options.onDisplayMediaRequest({ origin }, (result) => callback(result as Streams));
      return;
    }
    logDecision("denied", { permission: "display-capture", origin, source: "default-deny" });
    callback({});
  });

  // When Electron is not listening to select-* events, it will silently authorize the first matching device; registering to listen will block this path.
  // Cancellation semantics: hid/usb does not pass parameters, serial is an empty string. After the device selector is injected, the deviceId is called back according to user selection.
  const cancelArgFor = (permission: string): string | undefined =>
    permission === "select-hid-device" || permission === "select-usb-device" ? undefined : "";

  // Only one device selector with the same permissions can be opened globally: select-* events will fire continuously during the device discovery process.
  // (The same applies to Bluetooth scanning and USB enumeration). Subsequent fire only hot updates the list; Chromium semantics are
  // "Repeat the same fire request before the callback is settled", so the subsequent callback carried by fire will no longer be called.
  const devicePickerSessions = new Map<string, EmbeddedBrowserDevicePickerSession>();

  const settleDeviceSelection = (
    permission: string,
    input: {
      origin: string;
      devices: EmbeddedBrowserPermissionDeviceOption[];
      hostWebContentsId?: number;
      guestWebContentsId?: number;
    },
    callback: (value?: string) => void,
  ): void => {
    const cancel = cancelArgFor(permission);
    if (!options.devicePicker) {
      logDecision("denied", { permission, origin: input.origin, source: "device-picker" });
      callback(cancel);
      return;
    }
    const existing = devicePickerSessions.get(permission);
    if (existing) {
      // Diagnose Bluetooth/USB progressive enumeration: record the number of visible devices during hot update (an empty list can be used to locate TCC permission issues)
      logger.info(`${LOG_TAG} device list updated`, {
        permission,
        origin: input.origin,
        deviceCount: input.devices.length,
      });
      existing.updateDevices(input.devices);
      return;
    }
    let session: EmbeddedBrowserDevicePickerSession;
    try {
      session = options.devicePicker({ ...input, permission });
    } catch (error) {
      logger.warn(`${LOG_TAG} device picker failed: ${String(error)}`);
      callback(cancel);
      return;
    }
    devicePickerSessions.set(permission, session);
    logger.info(`${LOG_TAG} device picker opened`, {
      permission,
      origin: input.origin,
      deviceCount: input.devices.length,
    });
    void session.result.then(
      (picked) => {
        devicePickerSessions.delete(permission);
        if (!picked) {
          logDecision("denied", { permission, origin: input.origin, source: "device-picker" });
          callback(cancel);
          return;
        }
        logDecision("granted", { permission, origin: input.origin, source: "device-picker" });
        callback(picked.deviceId);
      },
      (error: unknown) => {
        devicePickerSessions.delete(permission);
        logger.warn(`${LOG_TAG} device picker failed: ${String(error)}`);
        callback(cancel);
      },
    );
  };

  // hid/usb: (event, details { deviceList, frame }, callback)
  const handleFramedDeviceSelection = (permission: string) => {
    return (event: unknown, details: unknown, callback: (value?: string) => void) => {
      // Default behavior must be prevented otherwise Chromium will cancel with "No device selected" immediately after event fire
      // Page request, asynchronous callback cannot take effect (control experiment: after adding preventDefault, the asynchronous selection is normal 4s).
      (event as { preventDefault?: () => void }).preventDefault?.();
      const frameUrl = (details as { frame?: { url?: string } | null })?.frame?.url;
      const deviceList = (details as { deviceList?: unknown })?.deviceList;
      settleDeviceSelection(
        permission,
        {
          origin: originFromUrl(frameUrl),
          devices: readDeviceOptions(deviceList),
        },
        callback,
      );
    };
  };
  targetSession.on("select-hid-device", handleFramedDeviceSelection("select-hid-device"));
  targetSession.on("select-usb-device", handleFramedDeviceSelection("select-usb-device"));

  // serial: (event, portList, webContents, callback(portId: string)); empty string cancels
  targetSession.on(
    "select-serial-port",
    (
      event: unknown,
      portList: unknown,
      webContents: unknown,
      callback: (portId: string) => void,
    ) => {
      // Same as hid/usb: prevent default cancellation and wait for user selection.
      (event as { preventDefault?: () => void }).preventDefault?.();
      const contents = webContents as {
        hostWebContents?: { id?: number };
        id?: number;
        getURL?: () => string;
      } | null;
      const hostWebContentsId = contents?.hostWebContents?.id ?? contents?.id;
      settleDeviceSelection(
        "select-serial-port",
        {
          origin: originFromUrl(contents?.getURL?.()),
          devices: readDeviceOptions(portList),
          ...(hostWebContentsId !== undefined ? { hostWebContentsId } : {}),
        },
        (value) => callback(value ?? ""),
      );
    },
  );
}
