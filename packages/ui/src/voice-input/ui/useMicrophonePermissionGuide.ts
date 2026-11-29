/**
 * The status of the microphone permission guidance floating layer (docs/chat/composer-voice-input.md "Permission guidance floating layer").
 *
 * ```text
 * closed ─show()─▶ denied ─Reauthorization─┬─ granted ───────────▶ closed (toast is turned on)
 *                    ▲              ├─ denied ───────────▶ denied
 *                    │ ├─ restart-required ─▶ restart-required ─Restart PixCode─▶ Application restart
 *                    │ └─ failed ───────────▶ denied (open system settings)
 *                    └─ Window focus: ensureAccess is granted ─▶ closed (toast is turned on)
 * ```
 *
 * - The floating layer can only be opened on macOS / Windows; Linux does not have a system settings page, so toast is still used.
 * - Permissions are checked once when the window regains focus, the event is triggered, and no polling is performed.
 * - Re-authorization is in progress (the window will lose focus and then regain focus when the system pop-up box is opened), skipping the focus check,
 *   Avoid calling askForMediaAccess at the same time; the result is based on the return value of reauthorization.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DesktopCommandIds } from "@pixcode/shared";
import { toast } from "@/components/ui/toast.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import type {
  MicrophonePermissionGuide,
  MicrophonePermissionGuidePhase,
} from "@/voice-input/contract.js";
import { resolveVoiceInputOs } from "@/voice-input/domain/voiceInputFailure.js";

export function useMicrophonePermissionGuide(): MicrophonePermissionGuide {
  const platform = useOptionalPlatform();
  const microphone = platform?.microphone;
  const { intl } = usePixCodeIntl();
  const os = resolveVoiceInputOs(typeof navigator === "undefined" ? "" : navigator.userAgent);
  const [phase, setPhase] = useState<MicrophonePermissionGuidePhase | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const close = useCallback(() => setPhase(null), []);

  const closeGranted = useCallback(() => {
    setPhase(null);
    toast(intl.formatMessage({ id: "voiceInput.permission.granted" }), {
      variant: "success",
      dedupeKey: "voice-input-permission-granted",
    });
  }, [intl]);

  const show = useCallback(() => setPhase("denied"), []);

  const openSettings = useCallback(() => {
    void microphone?.openSettings("privacy");
  }, [microphone]);

  const reauthorize = useCallback(async () => {
    if (!microphone || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const result = await microphone.resetAccess().catch(() => "failed" as const);
    busyRef.current = false;
    setBusy(false);
    logger.lifecycle.info("[voice-input] reauthorize", { result });
    switch (result) {
      case "granted":
        closeGranted();
        return;
      case "restart-required":
        setPhase((current) => (current ? "restart-required" : current));
        return;
      case "failed":
        void microphone.openSettings("privacy");
        return;
      case "denied":
        return;
    }
  }, [closeGranted, microphone]);

  const relaunch = useCallback(() => {
    if (typeof platform?.executeDesktopCommand !== "function") return;
    logger.lifecycle.info("[voice-input] relaunch for microphone permission");
    platform.executeDesktopCommand(DesktopCommandIds.RelaunchApp).catch((error: unknown) => {
      logger.lifecycle.warn("[voice-input] relaunch failed", {
        message: error instanceof Error ? error.message : String(error),
      });
    });
  }, [platform]);

  // The user returns to PixCode after turning on the switch in the system settings: check once and close the floating layer if allowed.
  const open = phase !== null;
  useEffect(() => {
    if (!open || !microphone) return;
    const onFocus = () => {
      if (busyRef.current) return;
      void microphone
        .ensureAccess()
        .catch(() => "unsupported" as const)
        .then((access) => {
          if (access === "granted" && !busyRef.current) closeGranted();
        });
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [closeGranted, microphone, open]);

  // The reference changes with state, and the VoiceInputButton (memo) does not redraw with other renderings of Composer.
  return useMemo(
    () => ({
      phase,
      os: os === "windows" ? ("windows" as const) : ("mac" as const),
      available: os !== "linux",
      busy,
      show,
      close,
      openSettings,
      reauthorize,
      relaunch,
    }),
    [busy, close, openSettings, os, phase, reauthorize, relaunch, show],
  );
}
