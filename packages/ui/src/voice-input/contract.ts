/**
 * voice-input (UI) external contract: Composer only relies on the types here and hooks/components exported by index.ts.
 */
export type VoiceInputState = "idle" | "requesting" | "recording" | "finishing";

/** The end reason triggered by Composer: sending a message or the user modifying the input box. Both are consistent with hitting a stop and waiting for final results. */
export type VoiceInputStopReason = "submit" | "user-input";

/** Permission guidance floating layer stage: denied provides re-authorization/open settings; restart-required prompts to restart PixCode */
export type MicrophonePermissionGuidePhase = "denied" | "restart-required";

/** Microphone permission guidance floating layer (docs/chat/composer-voice-input.md "Permission guidance floating layer") */
export interface MicrophonePermissionGuide {
  /** null means the floating layer is closed */
  phase: MicrophonePermissionGuidePhase | null;
  /** Decide on copywriting and whether to provide "reauthorization" (mac only) */
  os: "mac" | "windows";
  /**Linux does not use floating layer */
  available: boolean;
  /**Reauthorization in progress */
  busy: boolean;
  show: () => void;
  close: () => void;
  openSettings: () => void;
  reauthorize: () => void;
  relaunch: () => void;
}

export interface ComposerVoiceInput {
  /** The current environment is available (desktop, logged in, Host provides services) */
  available: boolean;
  state: VoiceInputState;
  toggle: () => void;
  /**
   * End current recognition consistent with click stop: send tail block and finish, wait for the final result to replace the speech text.
   * The returned Promise resolves when this recognition ends (completion, failure, or cancellation); it returns undefined when idle, and the caller does not need to wait.
   * The wait may span session switches: after resumption the caller must verify itself that the target is still valid.
   */
  settle: (reason: VoiceInputStopReason) => Promise<void> | undefined;
  /** The guidance floating layer when system permission is denied, rendered by VoiceInputButton */
  permissionGuide: MicrophonePermissionGuide;
  /** Subscribe to the peak level (full scale 1) of each 100ms audio block in the recording; return the unsubscribe function. Reference stable */
  subscribeLevel: (listener: (peak: number) => void) => () => void;
}
