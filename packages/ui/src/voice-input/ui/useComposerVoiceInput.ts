/**
 * Composer voice input (docs/chat/composer-voice-input.md).
 *
 * The only owner of the state is the attempt of this hook:
 *
 * ```text
 *                        result: replace voice text
 * idle ─toggle─▶ requesting ─started─▶ recording ─toggle─▶ finishing ─completed─▶ idle (final text)
 *                    ├── Escape ─────────────┴──────────────────────┴──▶ idle (delete voice text)
 *                    └── Failure / User input / Send / Switch session / Input box is unavailable ─▶ idle (retain voice text)
 * ```
 *
 * - Record one attemptId each time; Host events and asynchronous callbacks only take effect when attemptId is still the current value.
 * - No client timeout: server start/idle/finish timeout will end the session with an error.
 * - The recognition result is directly written into the "voice text" of the editor; the voice text is held by the editor handle (setVoiceText / endVoiceText),
 *   As soon as the user modifies the input box, the voice input stops to prevent both parties from modifying the editor at the same time.
 * - Log routing logger.lifecycle: Normal renderer logs under production builds are no-op, and the cause of failure must be traced to disk for troubleshooting;
 *   There are only a few recordings at a time and do not grow with the audio block.
 */
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { LexicalChatInputHandle } from "@/LexicalChatInput.js";
import { logger } from "@/logger.js";
import { usePixCodeStore } from "@/store/StoreProvider.js";
import { toast } from "@/components/ui/toast.js";
import type {
  ComposerVoiceInput,
  VoiceInputState,
  VoiceInputStopReason,
} from "@/voice-input/contract.js";
import { startPcmCapture, type PcmCapture } from "@/voice-input/adapters/pcmCapture.js";
import { useMicrophonePermissionGuide } from "@/voice-input/ui/useMicrophonePermissionGuide.js";
import {
  classifyCapturedAudio,
  classifyGetUserMediaError,
  resolveVoiceInputFailureNotice,
  resolveVoiceInputOs,
  type VoiceInputFailure,
} from "@/voice-input/domain/voiceInputFailure.js";

interface Attempt {
  id: string;
  capture: PcmCapture | null;
  started: boolean;
  finishing: boolean;
  /** The user has typed in the input box: temporary results are no longer written, and the user cursor is not moved when the final results are written. */
  userTookOver: boolean;
  /** resolve when attempt ends (completed, failed, canceled); wait for it to get the final text before sending */
  done: Promise<void>;
  resolveDone: () => void;
}

export function useComposerVoiceInput(options: {
  inputApiRef: MutableRefObject<LexicalChatInputHandle | null>;
  /** Cancel when switching sessions */
  sessionId: string | null | undefined;
  enabled: boolean;
  /**
   * The input box is unavailable (disabled by Composer or hidden by approval/Q&A cards). When true, toggle does not respond.
   * Recordings in progress are immediately canceled and the spoken text is retained (consistent with switching sessions).
   */
  blocked: boolean;
}): ComposerVoiceInput {
  const { inputApiRef, sessionId, blocked } = options;
  // toggle is a stable callback. It reads the latest blocked through ref to avoid pouring it into toggle's dependency.
  const blockedRef = useRef(blocked);
  blockedRef.current = blocked;
  const platform = useOptionalPlatform();
  const microphone = platform?.microphone;
  const { voiceInputService } = useBaseWorkspaceServices();
  const isLoggedIn = usePixCodeStore((state) => state.user !== null);
  const { intl, locale } = usePixCodeIntl();
  const available = Boolean(options.enabled && microphone && voiceInputService && isLoggedIn);
  const permissionGuide = useMicrophonePermissionGuide();
  const showPermissionGuide = permissionGuide.show;

  const [state, setState] = useState<VoiceInputState>("idle");
  const attemptRef = useRef<Attempt | null>(null);
  // The volume is only pushed to subscribers (volume matrix) and does not enter the state of this hook to avoid Composer re-rendering every 100ms.
  const levelListenersRef = useRef(new Set<(peak: number) => void>());
  const subscribeLevel = useCallback((listener: (peak: number) => void) => {
    levelListenersRef.current.add(listener);
    return () => {
      levelListenersRef.current.delete(listener);
    };
  }, []);

  const reset = useCallback(
    (attempt: Attempt, options?: { removeVoiceText?: boolean }) => {
      if (attemptRef.current !== attempt) return;
      attemptRef.current = null;
      attempt.capture?.abort();
      inputApiRef.current?.endVoiceText({ remove: options?.removeVoiceText === true });
      setState("idle");
      attempt.resolveDone();
    },
    [inputApiRef],
  );

  const notify = useCallback(
    (failure: VoiceInputFailure) => {
      const notice = resolveVoiceInputFailureNotice(
        failure,
        resolveVoiceInputOs(typeof navigator === "undefined" ? "" : navigator.userAgent),
      );
      if (notice.permissionGuide) {
        showPermissionGuide();
        return;
      }
      if (!notice.messageId) return;
      const target = notice.settingsTarget;
      toast(intl.formatMessage({ id: notice.messageId }), {
        variant: "warning",
        durationMs: target ? 8000 : undefined,
        dedupeKey: "voice-input-failure",
        ...(target && microphone
          ? {
              actionLabel: intl.formatMessage({
                id:
                  target === "privacy"
                    ? "voiceInput.action.openPrivacySettings"
                    : "voiceInput.action.openSoundSettings",
              }),
              onAction: () => void microphone.openSettings(target),
            }
          : {}),
      });
    },
    [intl, microphone, showPermissionGuide],
  );

  const fail = useCallback(
    (attempt: Attempt, failure: VoiceInputFailure, detail?: Record<string, unknown>) => {
      if (attemptRef.current !== attempt) return;
      logger.lifecycle.warn("[voice-input] failed", { attemptId: attempt.id, failure, ...detail });
      // Host ignores cancel for unknown or ended attempts, which are sent unconditionally here.
      void voiceInputService?.cancel({ attemptId: attempt.id });
      reset(attempt);
      notify(failure);
    },
    [notify, reset, voiceInputService],
  );

  /** End voice input immediately: notify the Host to cancel, and the results arriving afterward will be discarded. Only Escape deletes spoken text. */
  const stopAttempt = useCallback(
    (reason: "escape" | "session-change" | "blocked") => {
      const attempt = attemptRef.current;
      if (!attempt) return;
      logger.lifecycle.info("[voice-input] stopped", { attemptId: attempt.id, reason });
      void voiceInputService?.cancel({ attemptId: attempt.id });
      reset(attempt, { removeVoiceText: reason === "escape" });
    },
    [reset, voiceInputService],
  );

  const finish = useCallback(
    async (attempt: Attempt) => {
      const capture = attempt.capture;
      if (!capture || !voiceInputService) {
        // Click again before the microphone is turned on: it is considered a cancellation.
        void voiceInputService?.cancel({ attemptId: attempt.id });
        reset(attempt);
        return;
      }
      attempt.finishing = true;
      setState("finishing");
      const stats = await capture.stop();
      if (attemptRef.current !== attempt) return;
      const failure = classifyCapturedAudio(stats);
      logger.lifecycle.info("[voice-input] capture stopped", {
        attemptId: attempt.id,
        peak: Number(stats.peak.toFixed(5)),
        durationMs: Math.round(stats.durationMs),
        bytes: stats.bytes,
        failure,
      });
      if (failure) {
        fail(attempt, failure, { stage: "capture-stats" });
        return;
      }
      // When stop() returns, the tail block has been sent with sendAudio; the same RPC channel is delivered in the calling order, and finish must be ranked after the tail block.
      void voiceInputService.finish({ attemptId: attempt.id });
    },
    [fail, reset, voiceInputService],
  );

  // Host event: only handle the current attempt.
  useEffect(() => {
    if (!voiceInputService) return;
    const subscription = voiceInputService.onEvent((event) => {
      const attempt = attemptRef.current;
      if (!attempt || attempt.id !== event.attemptId) return;
      switch (event.type) {
        case "started":
          attempt.started = true;
          if (!attempt.finishing) setState("recording");
          return;
        case "result":
          // After the user takes over, temporary results will no longer be written to avoid competing with user input for the editor; the final results will be written when completed.
          if (attempt.userTookOver) return;
          // Rejection of writing means that the user has changed the voice text (submitted at the same time as the writing merge, and onUserInputStart cannot recognize it):
          // Press the user to take over the processing, end the recording just like clicking Stop and wait for the final result.
          if (!inputApiRef.current?.setVoiceText(event.text)) {
            attempt.userTookOver = true;
            if (!attempt.finishing) void finish(attempt);
          }
          return;
        case "completed": {
          const text = event.text.trim();
          logger.lifecycle.info("[voice-input] completed", {
            attemptId: attempt.id,
            length: text.length,
          });
          // The final text simply replaces the spoken text itself: the text the user appends after it is retained, and the cursor is not moved when the user takes over.
          // When the final text is empty, the voice text is deleted; when the voice text is modified by the user, writing is refused and the user version is retained.
          inputApiRef.current?.setVoiceText(text, { preserveSelection: attempt.userTookOver });
          reset(attempt);
          if (!text) notify("no_speech");
          return;
        }
        case "error":
          fail(attempt, event.code, { source: "host" });
          return;
      }
    });
    return () => subscription.dispose();
  }, [fail, finish, inputApiRef, notify, reset, voiceInputService]);

  const begin = useCallback(async () => {
    if (!microphone || !voiceInputService) return;
    let resolveDone = () => {};
    const done = new Promise<void>((resolve) => {
      resolveDone = resolve;
    });
    const attempt: Attempt = {
      id: crypto.randomUUID(),
      capture: null,
      started: false,
      finishing: false,
      userTookOver: false,
      done,
      resolveDone,
    };
    attemptRef.current = attempt;
    setState("requesting");
    inputApiRef.current?.beginVoiceText();

    const access = await microphone.ensureAccess().catch(() => "unsupported" as const);
    if (attemptRef.current !== attempt) return;
    logger.lifecycle.info("[voice-input] start", { attemptId: attempt.id, access });
    if (access === "denied") {
      fail(attempt, "permission_denied", { stage: "system-permission" });
      return;
    }
    // Establish a Host session first and then start collecting: the audio before started is cached by the Host in order.
    await voiceInputService.start({
      attemptId: attempt.id,
      language: locale.startsWith("zh") ? "zh-CN" : "en-US",
    });
    try {
      const capture = await startPcmCapture({
        onChunk: (chunk, peak) => {
          // Reason for fix: audio was discarded after finishing, but the flush of capture.stop() was sent just after this
          // A tail block of less than 100ms results in the last syllable being truncated. finishing is only used to prevent repeated clicks;
          // The current attempt will forward audio before stop() returns, and canceled or replaced attempts will still be discarded immediately.
          if (attemptRef.current !== attempt) return;
          void voiceInputService.sendAudio({ attemptId: attempt.id, chunk });
          for (const listener of levelListenersRef.current) listener(peak);
        },
        onEnded: () => fail(attempt, "device_ended", { stage: "capture" }),
      });
      if (attemptRef.current !== attempt) {
        capture.abort();
        return;
      }
      attempt.capture = capture;
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "UnknownError";
      fail(attempt, classifyGetUserMediaError(name), {
        stage: "getUserMedia",
        errorName: name,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }, [fail, inputApiRef, locale, microphone, voiceInputService]);

  const toggle = useCallback(() => {
    if (blockedRef.current) return;
    const attempt = attemptRef.current;
    if (!attempt) {
      void begin();
      return;
    }
    if (attempt.finishing) return;
    void finish(attempt);
  }, [begin, finish]);

  // Reason for repair: Sending or user typing was canceled directly, only temporary results were retained, and the final optimized text from the server was not available.
  // Inconsistent with click stop. Now both go finish: wait for completed, replace the spoken text with the final text.
  const settle = useCallback(
    (reason: VoiceInputStopReason): Promise<void> | undefined => {
      const attempt = attemptRef.current;
      if (!attempt) return undefined;
      if (reason === "user-input" && !attempt.userTookOver) {
        attempt.userTookOver = true;
        logger.lifecycle.info("[voice-input] user took over", { attemptId: attempt.id });
      }
      if (!attempt.finishing) {
        logger.lifecycle.info("[voice-input] settling", { attemptId: attempt.id, reason });
        void finish(attempt);
      }
      return attempt.done;
    },
    [finish],
  );

  // Session switching, logging out, and component uninstallation will stop the current recognition, and the voice text will be retained with the draft.
  useEffect(() => () => stopAttempt("session-change"), [stopAttempt, sessionId, available]);

  // Reason for repair: When the approval/Q&A card appeared, Composer was simply hidden by display:none, and the recording continued without the user seeing any prompt;
  // When the input box is disabled, the user cannot type, but can still write in it using voice. If the input box becomes unavailable, it will be canceled immediately, and the voice text will be retained with the draft.
  useEffect(() => {
    if (blocked) stopAttempt("blocked");
  }, [blocked, stopAttempt]);

  // Pressing Escape during recording or recognition only cancels voice input and does not trigger other Escape behaviors such as stopping generation.
  useEffect(() => {
    if (state === "idle") return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      stopAttempt("escape");
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [stopAttempt, state]);

  return { available, state, toggle, settle, subscribeLevel, permissionGuide };
}
