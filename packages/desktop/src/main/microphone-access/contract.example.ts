/**
 * desktop-microphone-access standard call example: Register the IPC handler once when Main starts.
 */
import type { DesktopMicrophoneAccessContract } from "./contract.js";

export function exampleDesktopMicrophoneAccess(contract: DesktopMicrophoneAccessContract): void {
  contract.registerDesktopMicrophoneIpcHandlers({ info: () => {}, warn: () => {} });
}
