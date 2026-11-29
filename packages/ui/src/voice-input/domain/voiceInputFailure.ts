import type { VoiceInputErrorCode } from "@pixcode/services";

/**
 * Voice input failure classification and prompts (docs/chat/composer-voice-input.md "Failure"). Pure function, does not do IO.
 */
export type VoiceInputOs = "mac" | "windows" | "linux";

export type VoiceInputFailure =
  | "permission_denied"
  | "no_device"
  | "device_busy"
  | "device_ended"
  | "silent"
  | "too_quiet"
  | "no_speech"
  | VoiceInputErrorCode;

export interface VoiceInputFailureNotice {
  /** i18n id; undefined means no prompt (401 is handled by the global login failure pop-up window) */
  messageId?: string;
  /** The page opened with the "Open System Settings" button */
  settingsTarget?: "privacy" | "sound";
  /** macOS/Windows Permission Denied: No need to toast, display permission guidance overlay */
  permissionGuide?: true;
}

export function resolveVoiceInputOs(userAgent: string): VoiceInputOs {
  if (/Windows/i.test(userAgent)) return "windows";
  if (/Macintosh|Mac OS X/.test(userAgent)) return "mac";
  return "linux";
}

/** DOMException.name of getUserMedia → Failure classification */
export function classifyGetUserMediaError(name: string): VoiceInputFailure {
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "permission_denied";
    case "NotFoundError":
    case "OverconstrainedError":
      return "no_device";
    default:
      // NotReadableError/AbortError/Other: Device exists but cannot be opened
      return "device_busy";
  }
}

// -50 dBFS ≈ 0.00316 (1.0 full scale)
const TOO_QUIET_PEAK = 10 ** (-50 / 20);
const MIN_SPEECH_MS = 300;

/** When ending the recording, judge whether no sound was recorded according to the collection statistics; return null to indicate that the sound is normal. */
export function classifyCapturedAudio(stats: {
  peak: number;
  durationMs: number;
}): VoiceInputFailure | null {
  if (stats.peak === 0) return "silent";
  if (stats.peak < TOO_QUIET_PEAK) return "too_quiet";
  if (stats.durationMs < MIN_SPEECH_MS) return "audio_too_short";
  return null;
}

export function resolveVoiceInputFailureNotice(
  failure: VoiceInputFailure,
  os: VoiceInputOs,
): VoiceInputFailureNotice {
  // The Linux desktop environment does not have a unified setting page address and only prompts text.
  const withSettings = (
    messageId: string,
    settingsTarget: "privacy" | "sound",
  ): VoiceInputFailureNotice =>
    os === "linux" ? { messageId: `${messageId}.linux` } : { messageId, settingsTarget };
  switch (failure) {
    case "permission_denied":
      // Mac/Windows uses a boot overlay (docs/chat/composer-voice-input.md "Permission Boot Overlay"); Linux does not have a setting page, only text prompts.
      return os === "linux"
        ? { messageId: "voiceInput.error.permissionDenied.linux" }
        : { permissionGuide: true };
    case "silent":
      return withSettings("voiceInput.error.silent", "privacy");
    case "no_device":
      return withSettings("voiceInput.error.noDevice", "sound");
    case "device_busy":
      return withSettings("voiceInput.error.deviceBusy", "sound");
    case "unauthorized":
      return {};
    default:
      return { messageId: `voiceInput.error.${failure}` };
  }
}
