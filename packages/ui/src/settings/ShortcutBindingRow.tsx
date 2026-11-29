import { Keyboard, Pencil, Trash2 } from "lucide-react";
import type { ShortcutCommandEntry, ShortcutCommandId } from "@pixcode/shared";
import { Button } from "@/components/ui/button.js";
import { Kbd, KbdGroup } from "@/components/ui/kbd.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { formatShortcutBindingLabelParts } from "@/shortcuts/label.js";

export interface RecordingState {
  commandId: ShortcutCommandId;
  /** Recording mode: replace = replace a certain binding (bindingIndex points to the existing one, null = the first one is not allocated); add = appends a binding to the command. */
  mode: "replace" | "add";
  /** Target subscript for replace mode; null for add mode. */
  bindingIndex: number | null;
  /** Live preview label during recording; null means there is no complete combination yet. */
  preview: string | null;
  /** Conflict/invalid prompt (post-i18n copywriting), displayed in red. */
  error: string | null;
  /** Pending confirmation of binding when occupied by other app commands; "Still binding" requires second confirmation to grab the binding (the system reserves the key and does not provide confirmation entry). */
  conflictBinding: string | null;
}

interface ShortcutBindingRowProps {
  entry: ShortcutCommandEntry;
  /** The command name after i18n (passed in after the main component is uniformly formatted). */
  commandLabel: string;
  bindings: readonly string[];
  /** Whether there is a user override entry for this command (when true, the keycaps are customized with brand colors). */
  isOverridden: boolean;
  saving?: boolean;
  isRecording: boolean;
  recording: RecordingState | null;
  /** Web side menu channel command: the recording entrance is grayed out (the default key is fixed consumption by root-level fallback monitoring). */
  menuChannelUnavailable: boolean;
  /** Replace a certain binding (index = effective list index; null = unallocated first entry). */
  onRecord: (bindingIndex: number | null) => void;
  onSteal: (binding: string) => void;
  /** Clear all bindings = unallocated (explicit empty array, no fallback to default). */
  onClearAll: () => void;
}

/**
 * The command line of the shortcut key setting page: the command name in the left column is vertically centered across all bindings, and the right column is the name of the command.
 * Binding list - one line for each item: key cap + pencil (click to replace the recording); the recording state is embedded in the corresponding
 * Entry location. Adding/deleting bindings (only replacement) is not currently supported, and the operation is listed as "Empty All" in the trash can.
 */
export function ShortcutBindingRow({
  entry,
  commandLabel,
  bindings,
  isOverridden,
  saving = false,
  isRecording,
  recording,
  menuChannelUnavailable,
  onRecord,
  onSteal,
  onClearAll,
}: ShortcutBindingRowProps) {
  const { intl } = usePixCodeIntl();
  const conflictBinding = isRecording ? recording?.conflictBinding : null;

  // Record inline block: Appears at the position of the replaced item/appended item (preview kbd seizes focus)
  function renderRecorder() {
    return (
      <span className="flex min-w-0 max-w-full flex-col gap-1 break-words">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <Keyboard className="size-4 text-foreground-subtle" />
          <kbd
            ref={(el) => {
              // Seize focus as soon as recording starts: pull the focus out of editable elements (such as the search box above),
              // Otherwise, the Chinese IME will swallow Shift+letters into a combined input, and the recorder will only receive
              // isComposing/229 noise event, it seems that "Shift combination cannot be recognized".
              el?.focus();
            }}
            tabIndex={-1}
            className="max-w-full rounded-md bg-surface px-2 py-1 font-mono text-ui-sm outline-none"
          >
            {recording?.preview ?? intl.formatMessage({ id: "settings.shortcuts.recording" })}
          </kbd>
        </span>
        {recording?.error ? (
          <span
            className="text-ui-sm text-destructive"
            data-testid={`settings-shortcut-error-${entry.id}`}
          >
            {recording.error}
          </span>
        ) : (
          <span className="text-ui-xs text-foreground-subtlest">
            {intl.formatMessage({ id: "settings.shortcuts.recordingHint" })}
          </span>
        )}
        {conflictBinding ? (
          <Button
            disabled={saving}
            variant="outline"
            size="xs"
            className="w-fit"
            data-testid={`settings-shortcut-steal-${entry.id}`}
            onClick={() => onSteal(conflictBinding)}
          >
            {intl.formatMessage({ id: "settings.shortcuts.stealConfirm" })}
          </Button>
        ) : null}
      </span>
    );
  }

  /**
   * Single binding line: key-by-key keycap (reuse shared shortcut key logo, h-4/min-w-4 centered, symbol and letter size consistent) +
   * Pencil (click the keycap or pencil to replace the bar). The keycap only covers the text color (custom = brand color) and does not pass bg:
   * bg-inherit will cover the shared logo background color, and the ancestor chain will be fully transparent.
   * The background color of the chip will disappear.
   */
  function renderBinding(binding: string, index: number) {
    return (
      <span key={binding} className="flex min-w-0 max-w-full items-center gap-1.5">
        <button
          type="button"
          disabled={saving || menuChannelUnavailable}
          className="min-w-0 rounded-lg px-0 py-1 text-left focus-visible:outline-2 focus-visible:outline-offset-4 disabled:cursor-not-allowed disabled:opacity-60"
          aria-label={intl.formatMessage(
            { id: "settings.shortcuts.rebindAria" },
            { command: commandLabel },
          )}
          data-testid={`settings-shortcut-bind-${entry.id}-${index}`}
          onClick={() => onRecord(index)}
        >
          <KbdGroup className="flex-wrap">
            {formatShortcutBindingLabelParts(binding).map((part, partIndex) => (
              <Kbd key={`${part}-${partIndex}`} className={isOverridden ? "text-brand" : undefined}>
                {part}
              </Kbd>
            ))}
          </KbdGroup>
        </button>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={saving || menuChannelUnavailable}
          aria-label={intl.formatMessage(
            { id: "settings.shortcuts.rebindAria" },
            { command: commandLabel },
          )}
          data-testid={`settings-shortcut-edit-${entry.id}-${index}`}
          onClick={() => onRecord(index)}
        >
          <Pencil className="size-3.5" />
        </Button>
      </span>
    );
  }

  return (
    <div
      // Reason: Fixed four columns for squeezing key positions and cropping operations in narrow screens; narrow screens are divided into two rows, and keycaps and prompts are allowed to wrap.
      className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t border-border px-4 py-3 text-ui-base first:border-t-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_80px_40px] sm:gap-x-0"
      data-testid={`settings-shortcut-row-${entry.id}`}
    >
      <span className="order-1 flex min-w-0 items-center">
        <span className="break-words">{commandLabel}</span>
      </span>
      <span className="order-3 flex min-w-0 flex-col items-start gap-1.5 sm:order-2">
        {bindings.map((binding, index) =>
          isRecording && recording?.mode === "replace" && recording.bindingIndex === index
            ? renderRecorder()
            : renderBinding(binding, index),
        )}
        {/* The first item in the unallocated command record: when bindings is empty, the recording state occupies the key cell. */}
        {isRecording && recording?.mode === "replace" && recording?.bindingIndex === null
          ? renderRecorder()
          : null}
        {bindings.length === 0 && !isRecording ? (
          <button
            type="button"
            disabled={saving || menuChannelUnavailable}
            className="min-w-0 rounded-lg px-0 py-1 text-left focus-visible:outline-2 focus-visible:outline-offset-4 disabled:cursor-not-allowed disabled:opacity-60"
            aria-label={intl.formatMessage(
              { id: "settings.shortcuts.rebindAria" },
              { command: commandLabel },
            )}
            data-testid={`settings-shortcut-bind-${entry.id}-unassigned`}
            onClick={() => onRecord(null)}
          >
            <Kbd>{intl.formatMessage({ id: "settings.shortcuts.notSet" })}</Kbd>
          </button>
        ) : null}
      </span>
      {/* Scope is separated into columns: global = takes effect globally; composer = takes effect only in the chat input box */}
      <span
        className="order-2 text-ui-sm text-foreground-subtle sm:order-3"
        data-testid={`settings-shortcut-scope-${entry.id}`}
      >
        {entry.scope === "composer"
          ? intl.formatMessage({ id: "settings.shortcuts.scopeComposer" })
          : intl.formatMessage({ id: "settings.shortcuts.scopeGlobal" })}
      </span>
      <Button
        className="order-4 justify-self-end sm:justify-self-start"
        variant="ghost"
        size="icon-sm"
        aria-label={intl.formatMessage(
          { id: "settings.shortcuts.clearAria" },
          { command: commandLabel },
        )}
        // The menu channel command on the web side is grayed out along with the recording entrance: its default key is fixed for consumption by root-level fallback monitoring.
        // Clearing it to unallocated will not really invalidate it, and releasing it will produce a split state of "showing unallocated but still triggering"
        disabled={saving || menuChannelUnavailable || bindings.length === 0}
        onClick={onClearAll}
        data-testid={`settings-shortcut-clear-${entry.id}`}
      >
        <Trash2 className="size-3.5" />
      </Button>
    </div>
  );
}
