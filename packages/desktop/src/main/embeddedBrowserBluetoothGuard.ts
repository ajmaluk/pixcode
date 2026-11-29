import type { WebContents } from "electron";
import type { EmbeddedBrowserPermissionDeviceOption } from "@pixcode/shared";
import {
  EMBEDDED_BROWSER_PERMISSION_LOG_TAG as LOG_TAG,
  originFromUrl,
  type EmbeddedBrowserDevicePickerSession,
} from "./embeddedBrowserPermissionPolicy.js";
import { readDeviceOptions } from "./embeddedBrowserDeviceOptions.js";

/**
 * The Bluetooth device selection event is hung on the guest's WebContents instead of the Session (Electron 41 API distribution),
 * Need to be installed one by one in the browser guest branch of did-attach-webview; an empty string cancels the request.
 * The log parameter receives the log function available to the host (windowChrome’s logger only has warn, so use warn to follow this track).
 * After options.devicePicker is injected, the device selection pop-up window appears; the request is canceled by default (blocking Electron's default silent authorization).
 */
export function installEmbeddedBrowserBluetoothDeviceGuard(
  guestWebContents: Pick<WebContents, "getURL" | "id" | "on">,
  log: (...args: unknown[]) => void = console.info,
  options: {
    devicePicker?: (input: {
      origin: string;
      permission: string;
      devices: EmbeddedBrowserPermissionDeviceOption[];
      hostWebContentsId?: number;
      guestWebContentsId?: number;
    }) => EmbeddedBrowserDevicePickerSession;
    hostWebContentsId?: number;
  } = {},
): void {
  // During Bluetooth scanning, Chromium will fire select-bluetooth-device (progressive discovery of devices) multiple times in succession.
  // The same request only opens a pop-up window before the callback is settled, and subsequent fire hot updates the device list.
  let session: EmbeddedBrowserDevicePickerSession | null = null;
  guestWebContents.on(
    "select-bluetooth-device",
    (event: unknown, devices: unknown, callback: (deviceId: string) => void) => {
      // Consistent with hid/usb/serial: prevent default cancellation, wait for user selection (Chromium default behavior
      // The page request is terminated with "not selected" immediately after the event fire).
      (event as { preventDefault?: () => void }).preventDefault?.();
      if (!options.devicePicker) {
        log(`${LOG_TAG} decision=denied`, {
          permission: "select-bluetooth-device",
          source: "device-picker",
        });
        callback("");
        return;
      }
      // event.sender cannot get a reliable URL on the webview guest (tested origin=unknown), so it uses the guest itself instead.
      const origin = originFromUrl(guestWebContents.getURL());
      const deviceOptions = readDeviceOptions(devices);
      if (session) {
        log(`${LOG_TAG} device list updated`, {
          permission: "select-bluetooth-device",
          origin,
          deviceCount: deviceOptions.length,
        });
        session.updateDevices(deviceOptions);
        return;
      }
      try {
        session = options.devicePicker({
          origin,
          permission: "select-bluetooth-device",
          devices: deviceOptions,
          ...(options.hostWebContentsId !== undefined
            ? { hostWebContentsId: options.hostWebContentsId }
            : {}),
          guestWebContentsId: guestWebContents.id,
        });
      } catch (error) {
        log(`${LOG_TAG} decision=denied`, {
          permission: "select-bluetooth-device",
          origin,
          source: "device-picker",
          error: String(error),
        });
        callback("");
        return;
      }
      log(`${LOG_TAG} device picker opened`, {
        permission: "select-bluetooth-device",
        origin,
        deviceCount: deviceOptions.length,
      });
      void session.result.then(
        (picked) => {
          session = null;
          log(`${LOG_TAG} decision=${picked ? "granted" : "denied"}`, {
            permission: "select-bluetooth-device",
            origin,
            source: "device-picker",
          });
          callback(picked?.deviceId ?? "");
        },
        (error: unknown) => {
          session = null;
          log(`${LOG_TAG} decision=denied`, {
            permission: "select-bluetooth-device",
            origin,
            source: "device-picker",
            error: String(error),
          });
          callback("");
        },
      );
    },
  );
}
