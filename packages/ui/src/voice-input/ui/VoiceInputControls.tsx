import { memo, useEffect, useState } from "react";
import { MicIcon } from "lucide-react";
import {
  TID_V4_COMPOSER_VOICE_INPUT,
  TID_V4_COMPOSER_VOICE_PERMISSION_GUIDE,
  TID_V4_COMPOSER_VOICE_PERMISSION_OPEN_SETTINGS,
  TID_V4_COMPOSER_VOICE_PERMISSION_REAUTHORIZE,
  TID_V4_COMPOSER_VOICE_PERMISSION_RELAUNCH,
  TID_V4_COMPOSER_VOICE_WAVEFORM,
} from "@pixcode/shared/test-ids";
import { Button } from "@/components/ui/button.js";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
} from "@/components/ui/popover.js";
import { Spinner } from "@/components/ui/spinner.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type {
  ComposerVoiceInput,
  MicrophonePermissionGuide,
  VoiceInputState,
} from "@/voice-input/contract.js";

const TITLE_IDS: Record<VoiceInputState, string> = {
  idle: "voiceInput.button.start",
  requesting: "voiceInput.button.connecting",
  recording: "voiceInput.button.stop",
  finishing: "voiceInput.button.recognizing",
};

// 10 3px vertical bars, 4px spacing, about 82px plus left and right padding, no more than 3 times the button (28px).
const DOT_COUNT = 10;
const SILENT_LEVELS: readonly number[] = Array.from({ length: DOT_COUNT }, () => 0);

/** Peak level → 0..1: 0 below -50 dBFS, 1 above -10 dBFS. */
function levelOf(peak: number): number {
  if (peak <= 0) return 0;
  return Math.min(1, Math.max(0, (20 * Math.log10(peak) + 50) / 40));
}

/**
 * Volume waveform: Each vertical bar is the peak of a 100ms audio block, with new data coming in from the right; when muted, it is a 3px dot.
 * The color is taken from the Voice Input Recording token (sky color system) of DESIGN.md, and the two themes are adapted accordingly.
 * Only update the state within this component, Composer does not re-render with the volume.
 */
const VoiceInputWaveform = memo(function VoiceInputWaveform(props: {
  active: boolean;
  subscribeLevel: ComposerVoiceInput["subscribeLevel"];
}) {
  const { active, subscribeLevel } = props;
  const [levels, setLevels] = useState(SILENT_LEVELS);
  useEffect(() => {
    if (!active) return;
    const unsubscribe = subscribeLevel((peak) =>
      setLevels((previous) => [...previous.slice(1), levelOf(peak)]),
    );
    return () => {
      unsubscribe();
      setLevels(SILENT_LEVELS);
    };
  }, [active, subscribeLevel]);
  return (
    <span
      aria-hidden
      data-testid={TID_V4_COMPOSER_VOICE_WAVEFORM}
      data-voice-active-dots={levels.filter((level) => level > 0).length}
      className="flex h-3.5 items-center gap-1 pr-1 pl-3"
    >
      {levels.map((level, index) => (
        <span
          key={index}
          className="w-0.75 rounded-full bg-voice-input-wave transition-[height] duration-100 ease-out motion-reduce:transition-none"
          style={{ height: `${3 + 11 * level}px` }}
        />
      ))}
    </span>
  );
});

/**
 * Microphone permission guides the floating layer content (docs/chat/composer-voice-input.md "Permission guides the floating layer").
 * mac: Open system settings + re-authorize; only restart PixCode if restart is required after reset. Windows: Only open system settings.
 */
function MicrophonePermissionGuideContent(props: { guide: MicrophonePermissionGuide }) {
  const { guide } = props;
  const { intl } = usePixCodeIntl();
  const restart = guide.phase === "restart-required";
  const mac = guide.os === "mac";
  return (
    <PopoverContent
      side="top"
      align="end"
      className="w-80 gap-3"
      data-testid={TID_V4_COMPOSER_VOICE_PERMISSION_GUIDE}
      data-voice-permission-phase={guide.phase ?? undefined}
      // Opening and closing does not move the focus: the focus and cursor remain in the input box, consistent with the microphone button not grabbing focus.
      onOpenAutoFocus={(event) => event.preventDefault()}
      onCloseAutoFocus={(event) => event.preventDefault()}
    >
      <PopoverHeader>
        <PopoverTitle>
          {intl.formatMessage({
            id: restart ? "voiceInput.permission.restartTitle" : "voiceInput.permission.title",
          })}
        </PopoverTitle>
        <PopoverDescription className="text-ui-sm">
          {intl.formatMessage({
            id: restart
              ? "voiceInput.permission.restartDescription"
              : `voiceInput.permission.description.${guide.os}`,
          })}
        </PopoverDescription>
      </PopoverHeader>
      <div className="flex flex-wrap justify-end gap-2">
        {restart ? (
          <Button
            type="button"
            size="sm"
            data-testid={TID_V4_COMPOSER_VOICE_PERMISSION_RELAUNCH}
            onClick={guide.relaunch}
          >
            {intl.formatMessage({ id: "voiceInput.permission.relaunch" })}
          </Button>
        ) : (
          <>
            <Button
              type="button"
              size="sm"
              variant={mac ? "outline" : "default"}
              data-testid={TID_V4_COMPOSER_VOICE_PERMISSION_OPEN_SETTINGS}
              onClick={guide.openSettings}
            >
              {intl.formatMessage({ id: "voiceInput.action.openPrivacySettings" })}
            </Button>
            {mac ? (
              <Button
                type="button"
                size="sm"
                disabled={guide.busy}
                data-testid={TID_V4_COMPOSER_VOICE_PERMISSION_REAUTHORIZE}
                onClick={guide.reauthorize}
              >
                {guide.busy ? <Spinner className="size-3.5" /> : null}
                {intl.formatMessage({ id: "voiceInput.permission.reauthorize" })}
              </Button>
            ) : null}
          </>
        )}
      </div>
    </PopoverContent>
  );
}

/**
 * The voice input entrance in the toolbar on the right side of Composer is located to the left of the send/stop button.
 * It is the microphone button when idle; it expands into a light blue capsule during recording: a blue waveform on the left and a blue stop square (sky color token) on the right.
 * The outer container is always rendered, the button will not be remounted due to state switching, and the keyboard focus remains on the button.
 * Expansion animation: The outer layer of the waveform is a single-column grid, the column width transitions from 0fr to 1fr, and the capsule expands from the button to the left.
 * At the same time, the background color and transparency fade in (200ms ease-out). The model selection on the left moves smoothly to the left with the width without jumping.
 */
export const VoiceInputButton = memo(function VoiceInputButton(props: {
  state: VoiceInputState;
  onToggle: () => void;
  subscribeLevel: ComposerVoiceInput["subscribeLevel"];
  permissionGuide: MicrophonePermissionGuide;
  /** The currently effective shortcut key label; when not assigned, it is an empty string and will not be displayed. */
  shortcut: string;
  /** Disable when the input box is not available (docs/chat/composer-voice-input.md "scope") */
  disabled: boolean;
}) {
  const { intl } = usePixCodeIntl();
  const title = intl.formatMessage({ id: TITLE_IDS[props.state] });
  const active = props.state !== "idle";
  const guide = props.permissionGuide;
  return (
    <Popover
      open={guide.available && guide.phase !== null}
      onOpenChange={(open) => {
        if (!open) guide.close();
      }}
    >
      <PopoverAnchor asChild>
        <span
          className={
            "flex shrink-0 items-center rounded-full transition-colors duration-200 ease-out motion-reduce:transition-none " +
            (active ? "bg-voice-input-surface" : "")
          }
        >
          <span
            data-voice-pill-expanded={active}
            className={
              "grid transition-[grid-template-columns,opacity] duration-200 ease-out motion-reduce:transition-none " +
              (active ? "grid-cols-[1fr] opacity-100" : "grid-cols-[0fr] opacity-0")
            }
          >
            <span className="min-w-0 overflow-hidden">
              {active ? (
                <VoiceInputWaveform
                  active={props.state === "recording"}
                  subscribeLevel={props.subscribeLevel}
                />
              ) : null}
            </span>
          </span>
          <ControlHintTooltip title={title} shortcut={props.shortcut || undefined}>
            <Button
              type="button"
              variant="ghost"
              size="icon-md"
              data-testid={TID_V4_COMPOSER_VOICE_INPUT}
              data-voice-state={props.state}
              aria-label={title}
              aria-pressed={active}
              disabled={props.disabled}
              // Waiting for server results during recognition and does not respond to clicks; use aria-disabled to retain hover prompts.
              aria-disabled={props.state === "finishing" || undefined}
              // Pressing the button does not take away the focus of the input box: the voice text is written at the original cursor, and the user can also directly continue typing to stop voice input.
              onMouseDown={(event) => event.preventDefault()}
              onClick={props.state === "finishing" ? undefined : props.onToggle}
              className="shrink-0 rounded-full"
            >
              {props.state === "idle" ? (
                <MicIcon className="size-4" />
              ) : props.state === "recording" ? (
                <span className="size-2.5 rounded-[3px] bg-voice-input-wave" />
              ) : (
                <Spinner className="size-4" />
              )}
              <span className="sr-only">{title}</span>
            </Button>
          </ControlHintTooltip>
        </span>
      </PopoverAnchor>
      <MicrophonePermissionGuideContent guide={guide} />
    </Popover>
  );
});
