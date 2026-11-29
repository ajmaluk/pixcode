import { useState } from "react";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

/**
 * Engine appended text in user messages.
 *
 * Each ask received by the dwf subagent = the command text written by the script + the endnote appended by the driver (result standard, `submit_result`
 * JSON Schema), the entire nudge wheel is engine text. The reader opens the subagent transcript and wants to see "The script lets it do it."
 * What", the endnote is technical boilerplate repeated verbatim - so fold in a disclosure that is closed by default, but **not erased**: you must be able to check it during debugging
 * What exactly was the subagent told? The boundary is marked by the engine on the `epilogueStart` of the line, where only splitting and folding are done.
 */

/** Split the lines into text and endnotes. Out of bounds or absent → No endnotes: Would rather show more than eat up the text. */
export function splitUserInputEpilogue(
  text: string,
  epilogueStart: number | undefined,
): { body: string; epilogue?: string } {
  if (epilogueStart === undefined || epilogueStart < 0 || epilogueStart > text.length) {
    return { body: text };
  }
  return { body: text.slice(0, epilogueStart), epilogue: text.slice(epilogueStart) };
}

/**
 * Remove the blank line and `---` separator line at the beginning of the endnote: that horizontal bar in the original text is a sign of "the text ends here", and the disclosure itself
 * This boundary has been expressed, and drawing another one is noise. The second `---` between paragraphs (between the quality endnote and the schema endnote) is retained.
 */
function trimEpilogueLead(text: string): string {
  return text.replace(/^\s*(?:---[ \t]*\n)?/u, "").trimEnd();
}

export function ConversationUserInputEpilogue({ text }: { text: string }) {
  const { intl } = usePixCodeIntl();
  const [open, setOpen] = useState(false);
  const label = intl.formatMessage({ id: "chat.userInput.epilogue.label" });
  return (
    <div data-v4-user-input-epilogue="true" className="flex min-w-0 flex-col gap-1">
      <button
        aria-expanded={open}
        className="flex items-center gap-1 self-start rounded-md text-ui-xs text-foreground-subtlest transition-colors hover:text-foreground"
        onClick={() => setOpen((current) => !current)}
        type="button"
      >
        {open ? (
          <ChevronDownIcon aria-hidden="true" className="size-3 shrink-0" />
        ) : (
          <ChevronRightIcon aria-hidden="true" className="size-3 shrink-0" />
        )}
        {label}
      </button>
      {open ? (
        // There is an indented JSON Schema in the endnote, arranged in a fixed-width pre-formatted format; secondary color - it is reference material, not the message body.
        <pre
          className="max-h-60 overflow-auto whitespace-pre-wrap break-words font-mono text-ui-sm text-foreground-subtle"
          data-v4-user-input-epilogue-body="true"
        >
          {trimEpilogueLead(text)}
        </pre>
      ) : null}
    </div>
  );
}
