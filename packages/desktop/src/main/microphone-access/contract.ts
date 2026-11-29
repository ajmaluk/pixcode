/**
 * desktop-microphone-access External contract: Microphone system permissions and system settings jump of the Main process.
 * Renderer is only called through the two IPC channels of preload, see docs/chat/composer-voice-input.md "Microphone Permissions".
 */
import type { MicrophoneAccessResetResult, MicrophoneAccessResult } from "@pixcode/shared";

export interface DesktopMicrophoneAccessContract {
  /** Register MicrophoneAccess / OpenMicrophoneSettings for both IPC handlers; only called once */
  registerDesktopMicrophoneIpcHandlers(logger: {
    info: (...args: unknown[]) => void;
    warn: (...args: unknown[]) => void;
  }): void;
  /** System authorization pops up when macOS does not ask; Linux returns unsupported when it cannot be determined. */
  ensureMicrophoneAccess(platform?: NodeJS.Platform): Promise<MicrophoneAccessResult>;
  /** macOS: Reset the microphone authorization record of this App and request it again; the development version skips tccutil; other systems return failed */
  resetMicrophoneAccess(logger: {
    warn: (...args: unknown[]) => void;
  }): Promise<MicrophoneAccessResetResult>;
}
