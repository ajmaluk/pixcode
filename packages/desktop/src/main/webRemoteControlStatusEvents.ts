import { PlatformChannels, type WebRemoteControlStatus } from "@pixcode/shared";

interface WebRemoteControlStatusEventTarget {
  isDestroyed(): boolean;
  webContents: {
    isDestroyed(): boolean;
    send(channel: string, status: WebRemoteControlStatus): void;
  };
}

export function sendWebRemoteControlStatusChangedToWindow(
  targetWindow: WebRemoteControlStatusEventTarget | null | undefined,
  status: WebRemoteControlStatus,
): void {
  if (!targetWindow || targetWindow.isDestroyed() || targetWindow.webContents.isDestroyed()) {
    return;
  }

  // Bugfix: Web remote control status changes are pushed asynchronously, and the BrowserWindow may still exist during the window closing process.
  // But webContents is destroyed. Verify both layers of objects at the same time before sending to avoid IPC send errors when exiting/refreshing.
  targetWindow.webContents.send(PlatformChannels.WebRemoteControlStatusChanged, status);
}
