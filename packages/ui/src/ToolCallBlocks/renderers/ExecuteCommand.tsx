import { useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";

export function ExecuteCommand({ command }: { command: string | undefined }) {
  const { intl } = usePixCodeIntl();
  const id = useId();
  const content = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);

  useLayoutEffect(() => {
    const element = content.current;
    if (!element || expanded) return;
    // The original command area is only limited in height and truncated, and there is no entrance to read the complete content; it is measured according to actual line breaks and is compatible with narrow screens and font size changes.
    const measure = () => setOverflowing(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [command, expanded]);

  return (
    <div className="min-w-0 flex-1 grid grid-cols-[1ch_minmax(0,1fr)] gap-x-2 gap-y-1 font-mono">
      <div
        id={id}
        ref={content}
        data-testid="execute-command"
        tabIndex={expanded ? 0 : undefined}
        // The original scroll bar is limited by the 16px padding on the right side of the card; extend it 12px to the right and fill in the text margin so that the scroll bar is 4px away from the inner edge.
        className={`col-span-2 -mr-3 pr-3 min-w-0 leading-5 ${expanded ? "max-h-[10lh] overflow-y-auto" : "max-h-[3lh] overflow-hidden"}`}
      >
        {/* The start tag was previously outside the scroll container and is still displayed in the middle of the scroll command; it shares the viewport with the text and maintains the first line semantics. */}
        <div className="flex items-start gap-2">
          <span data-testid="execute-command-prompt" className="shrink-0 text-foreground-subtle">
            $
          </span>
          <pre className="min-w-0 flex-1 whitespace-pre-wrap break-words">{command}</pre>
        </div>
      </div>
      {overflowing || expanded ? (
        <Button
          data-command-preview-toggle
          type="button"
          variant="link"
          size="default"
          // Remove the horizontal padding and border occupancy of the basic button, so that the text can be directly aligned with the command text.
          className="col-start-2 justify-self-start border-0 px-0 font-sans text-ui-sm font-normal text-foreground-subtle focus-visible:underline"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => {
            if (content.current) content.current.scrollTop = 0;
            setExpanded(!expanded);
            logger.debug("Execute command preview toggled", { expanded: !expanded });
          }}
        >
          {intl.formatMessage({
            id: expanded
              ? "chat.toolCall.execute.collapseCommand"
              : "chat.toolCall.execute.expandCommand",
          })}
          <ChevronDownIcon
            aria-hidden="true"
            className={`size-3 ${expanded ? "rotate-180" : ""}`}
          />
        </Button>
      ) : null}
    </div>
  );
}
