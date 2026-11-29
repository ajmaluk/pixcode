import { ChevronRightIcon, Save } from "lucide-react";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PixCodePermissionRequest } from "@pixcode/shared";
import { CodeBlock } from "@/components/ai-elements/code-block.js";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible.js";
import { cn } from "@/components/lib/utils.js";
import { formatWorkflowArgValue } from "@/ToolCallBlocks/renderers/createWorkflowInput.js";
import {
  readSaveWorkflowInput,
  SaveWorkflowOverwriteBadge,
  type WorkflowArgDeclaration,
} from "@/ToolCallBlocks/renderers/save-workflow.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

const NO_VALUE_PLACEHOLDER = "—";
// Number of rows displayed when the argument table is collapsed: 8 rows In a laptop-height window it also keeps the script switch on the first screen.
const ARGS_PREVIEW_ROWS = 8;
// The same text button style as the confirmation window script switch: several "expand" switches look the same in the same window.
const DISCLOSURE_BUTTON_CLASS =
  "flex min-w-0 items-center gap-1 self-start rounded-md py-0.5 text-left text-ui-xs font-medium text-foreground-subtlest transition-colors hover:text-foreground-subtle";

/**
 * Long text written by the model: up to 4 lines when collapsed. The switch only appears if the text is **really** truncated - guess by word count or line breaks,
 * Once the window is wide, there will be an empty switch that can't produce anything, so measure the scrollHeight instead of guessing.
 */
function ClampedText({ text }: { text: string }) {
  const { intl } = usePixCodeIntl();
  const textRef = useRef<HTMLSpanElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);

  useLayoutEffect(() => {
    const element = textRef.current;
    // The expanded state does not determine whether it will be truncated when folded. The switch can stop at "folded" only by following the conclusion drawn when folded.
    if (!element || expanded) return;
    const measure = () => setClipped(element.scrollHeight > element.clientHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, expanded]);

  return (
    <span className="flex min-w-0 flex-col items-start gap-0.5">
      <span
        ref={textRef}
        className={cn(
          "min-w-0 max-w-full whitespace-pre-wrap break-words text-ui-sm text-foreground-subtle",
          !expanded && "line-clamp-4",
        )}
      >
        {text}
      </span>
      {clipped ? (
        <button
          type="button"
          aria-expanded={expanded}
          className={DISCLOSURE_BUTTON_CLASS}
          data-workflow-save-clamp-toggle="true"
          onClick={() => setExpanded((value) => !value)}
        >
          {intl.formatMessage({
            id: expanded
              ? "chat.permission.workflow.save.showLess"
              : "chat.permission.workflow.save.showMore",
          })}
        </button>
      ) : null}
    </span>
  );
}

function MetadataRow({
  label,
  value,
  mono,
  clamp,
}: {
  label: string;
  value: string;
  mono?: boolean;
  clamp?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-2">
      <span className="shrink-0 text-ui-sm text-foreground-subtlest">{label}</span>
      {clamp === true ? (
        <ClampedText text={value} />
      ) : (
        <span
          className={cn(
            "min-w-0 whitespace-pre-wrap break-words text-ui-sm text-foreground-subtle",
            mono === true && "font-mono [overflow-wrap:anywhere]",
          )}
        >
          {value}
        </span>
      )}
    </div>
  );
}

/**
 * args declaration table. Column is Name / Type / Required / Default value, indicating that a new row spans the columns - five columns in the width of the permission window
 * The description will be squeezed into a column of broken words, and DESIGN.md explicitly does not allow layouts that "live by compact truncation" and also requires
 * The layout can withstand the expansion of i18n. Use text instead of check marks for required fields: the meaning is not expressed by icons alone.
 *
 * Table header sticky: nailed to the top of the only scroll area of ​​the confirmation window, and the rows will scroll under it (the table itself will not scroll). Scroll area when the screen is high enough
 * With p-3, -top-3 offsets it: sticky positioning is based on the inner edge of the padding, top-0 will leave 12px above the table header to let the line show through; when the screen is short
 * What is scrolled is the entire window without padding, and top-0 just touches the top edge. border-separate
 * Let the lower border of the table header be nailed together with th - border-collapse The lower border belongs to the table and will roll away with it. Name and default value
 * Wrap rows anywhere, and the table will not be stretched horizontally by a long value; type columns are deliberately not folded - anywhere will reduce the minimum width of the column.
 * Down to one character, automatic table layout squeezes the "string" into two lines.
 */
function WorkflowArgsTable({ args }: { args: readonly WorkflowArgDeclaration[] }) {
  const { intl } = usePixCodeIntl();

  const headers = [
    intl.formatMessage({ id: "chat.permission.workflow.save.args.name" }),
    intl.formatMessage({ id: "chat.permission.workflow.save.args.type" }),
    intl.formatMessage({ id: "chat.permission.workflow.save.args.required" }),
    intl.formatMessage({ id: "chat.permission.workflow.save.args.default" }),
  ];
  const requiredLabel = intl.formatMessage({
    id: "chat.permission.workflow.save.args.requiredYes",
  });
  const optionalLabel = intl.formatMessage({
    id: "chat.permission.workflow.save.args.requiredNo",
  });

  return (
    <table
      className="w-full border-separate border-spacing-0 text-left"
      data-workflow-save-args="true"
    >
      <thead>
        <tr>
          {headers.map((header) => (
            <th
              key={header}
              scope="col"
              className="sticky top-0 border-b border-border bg-popover pb-1 pr-3 text-ui-xs font-medium text-foreground-subtlest [@media(min-height:36rem)]:-top-3"
            >
              {header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {args.map((arg) => (
          <Fragment key={arg.name}>
            <tr data-workflow-save-arg={arg.name}>
              <td className="pr-3 pt-1.5 align-top font-mono text-ui-sm text-foreground-subtle [overflow-wrap:anywhere]">
                {arg.name}
              </td>
              <td className="pr-3 pt-1.5 align-top font-mono text-ui-sm text-foreground-subtlest">
                {arg.type ?? NO_VALUE_PLACEHOLDER}
              </td>
              <td className="pr-3 pt-1.5 align-top text-ui-sm text-foreground-subtlest">
                {arg.required ? requiredLabel : optionalLabel}
              </td>
              <td className="pt-1.5 align-top font-mono text-ui-sm text-foreground-subtlest [overflow-wrap:anywhere]">
                {arg.hasDefault ? formatWorkflowArgValue(arg.defaultValue) : NO_VALUE_PLACEHOLDER}
              </td>
            </tr>
            {arg.description === undefined ? null : (
              <tr>
                <td
                  colSpan={headers.length}
                  className="whitespace-pre-wrap break-words pb-1 pt-0.5 text-ui-sm text-foreground-subtlest"
                >
                  {arg.description}
                </td>
              </tr>
            )}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}

/**
 * SaveWorkflow's save confirmation block.
 *
 * This gate **does not have a display payload** (spec explicitly v1 does not add `save_workflow` display kind): the input parameter is
 * All contents, so every item in the block is read from the normalized input parameter. Script folding follows the same idiom and the same set of copywriting as the run confirmation window
 * ——The same script must have the same name in both windows.
 *
 * Deliberately **not** connect to Refine: The semantics of Refine is "reject this run and tell the model how to change the workflow".
 * While saving is a one-time write to the disk, the modification method is to re-call the model with a new set of metadata, so the third option is not needed.
 *
 * Long content (docs/dynamic-workflow/launch.md "`SaveWorkflow`" step 4): Description, actual parameters, and scripts are all written by the model.
 * There is no upper limit on length. The entire block is placed in the only scroll area of ​​PermissionDialog, and there is no longer any scroll container inside the block.
 * Bugfix: In the previous version, the metadata box, actual parameter table, and script each had scrolling height limits, and a layer of scrolling segments was added outside. A scroll wheel gesture would be blocked first.
 * The inner frame under the pointer is eaten up and handed over to the outer layer after reaching the bottom. The inner frame is still higher than the outer visible area, making it a mess to read. Now the long part is folded
 * Shortened (4 lines of description, 8 lines of actual parameters, and the script is collapsed by default), expansion only makes the same scroll area longer.
 */
export function SaveWorkflowPermissionBlock({ request }: { request: PixCodePermissionRequest }) {
  const { intl } = usePixCodeIntl();

  const input = readSaveWorkflowInput(request.raw);
  const [scriptOpen, setScriptOpen] = useState(false);
  const [allArgsShown, setAllArgsShown] = useState(false);

  // PermissionDialog reuses component instances across requests. It must return to the default folded state after changing requests.
  // Otherwise the last expansion will be leaked to the next save confirmation. The folded state of two long pieces of text is in ClampedText,
  // Reset together with key and requestId.
  useEffect(() => {
    setScriptOpen(false);
    setAllArgsShown(false);
  }, [request.requestId]);

  // Overwrite and create are two **different questions**, not the same sentence with a mark: the user should know it when reading the first line
  // Will this operation replace anything that already exists?
  const title = intl.formatMessage({
    id: input.overwrite
      ? "chat.permission.workflow.save.overwriteTitle"
      : "chat.permission.workflow.save.title",
  });
  const fallbackName = intl.formatMessage({ id: "chat.toolCall.workflow.fallbackName" });
  const overwriteLabel = intl.formatMessage({ id: "chat.toolCall.workflow.save.overwrite" });
  const overwriteHint = intl.formatMessage({ id: "chat.permission.workflow.save.overwriteHint" });
  const scriptToggleLabel = intl.formatMessage({
    id: scriptOpen ? "chat.permission.workflow.hideScript" : "chat.permission.workflow.showScript",
  });

  return (
    <div className="space-y-3" data-save-workflow-permission-block="true">
      <p className="text-ui-base font-medium leading-5 text-foreground">{title}</p>

      <div className="flex min-w-0 items-center gap-2">
        <Save className="size-4 shrink-0 text-foreground-subtle" />
        <span className="min-w-0 truncate font-mono text-ui-base text-foreground-subtle">
          {input.name ?? fallbackName}
        </span>
        {input.overwrite ? <SaveWorkflowOverwriteBadge label={overwriteLabel} /> : null}
      </div>

      {input.overwrite ? (
        <p
          className="rounded-lg border border-warning/40 bg-warning/10 px-2.5 py-2 text-ui-sm text-foreground-subtle"
          data-workflow-overwrite-hint="true"
        >
          {overwriteHint}
        </p>
      ) : null}

      <div className="space-y-1.5 rounded-lg border border-border bg-surface px-2.5 py-2">
        {input.path === undefined ? null : (
          <MetadataRow
            label={intl.formatMessage({ id: "chat.permission.workflow.save.path" })}
            value={input.path}
            mono
          />
        )}
        {input.description === undefined ? null : (
          <MetadataRow
            key={`${request.requestId}:description`}
            label={intl.formatMessage({ id: "chat.permission.workflow.save.description" })}
            value={input.description}
            clamp
          />
        )}
        {input.whenToUse === undefined ? null : (
          <MetadataRow
            key={`${request.requestId}:whenToUse`}
            label={intl.formatMessage({ id: "chat.permission.workflow.save.whenToUse" })}
            value={input.whenToUse}
            clamp
          />
        )}
      </div>

      {input.args.length === 0 ? null : (
        <div className="flex flex-col gap-1.5">
          <p className="text-ui-sm font-medium text-foreground-subtle">
            {intl.formatMessage({ id: "chat.permission.workflow.save.args" })}
          </p>
          <WorkflowArgsTable
            args={allArgsShown ? input.args : input.args.slice(0, ARGS_PREVIEW_ROWS)}
          />
          {input.args.length > ARGS_PREVIEW_ROWS ? (
            <button
              type="button"
              aria-expanded={allArgsShown}
              className={DISCLOSURE_BUTTON_CLASS}
              data-workflow-save-args-toggle="true"
              onClick={() => setAllArgsShown((value) => !value)}
            >
              {allArgsShown
                ? intl.formatMessage({ id: "chat.permission.workflow.save.args.showFewer" })
                : intl.formatMessage(
                    { id: "chat.permission.workflow.save.args.showAll" },
                    { count: input.args.length },
                  )}
            </button>
          ) : null}
        </div>
      )}

      {input.script === undefined ? null : (
        <Collapsible open={scriptOpen} onOpenChange={setScriptOpen}>
          <CollapsibleTrigger className="flex min-w-0 items-center gap-1 rounded-md py-0.5 text-left text-ui-xs font-medium text-foreground-subtlest transition-colors hover:text-foreground-subtle">
            <ChevronRightIcon
              className={cn("size-3.5 shrink-0 transition-transform", scriptOpen && "rotate-90")}
            />
            <span className="min-w-0 truncate">{scriptToggleLabel}</span>
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-1.5">
            <CodeBlock
              code={input.script}
              language="typescript"
              renderMermaid={false}
              showLineNumbers
            />
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}
