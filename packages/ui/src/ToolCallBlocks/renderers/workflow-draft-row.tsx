import { useMemo, type ReactNode } from "react";
import type { ToolCallCreateWorkflowDisplay } from "@pixcode/shared/pixcode-protocol-v4";
import { CodeBlock, CodeBlockHeader } from "@/components/ai-elements/code-block.js";
import { cn } from "@/components/lib/utils.js";
import { DRAFT_FEEDBACK_DOT } from "@/components/workflow-graph/run-status-presentation.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { WorkflowDraftPosition } from "@/ToolCallBlocks/shared.js";
import {
  formatWorkflowFeedbackTooltip,
  workflowDiagnosticLines,
} from "@/ToolCallBlocks/renderers/createWorkflowDisplay.js";
import {
  WorkflowDiagnosticsSection,
  workflowFeedbackLedeMessageId,
} from "@/ToolCallBlocks/renderers/workflow-diagnostics.js";

/**
 * What the compile feedback lines say in each slot of ToolLayout.
 * Unpacked from `create-workflow.tsx` (oxlint max-lines 400 gate, same as `createWorkflowInput.ts` precedent).
 *
 * Only use existing slots - category words, names, details, status - and don't add new elements to the dialogue: the last round of notification redesigns failed on real devices
 * "Flower" is precisely because it introduces a new visual grammar.
 */
interface WorkflowDraftRowSlots {
  /** Detail slot: "Draft n". */
  secondaryText: ReactNode | undefined;
  /** The status word "n places to be corrected and not running" is only available when the program cannot be compiled. */
  statusLabel: ReactNode | undefined;
  /** The empty ring light in front of the status word is only used when the code cannot be edited. */
  statusIndicator: ReactNode | undefined;
  /**Hover prompt: That sentence + item-by-item diagnosis; only available if you can’t edit it. */
  statusTooltip: string | undefined;
  /** The draft number text written in the detail position of the in-transit line (card header under verification) starting from the second draft. */
  inFlightOrdinalText: string | undefined;
}

interface WorkflowDraftRowInput {
  draft: WorkflowDraftPosition | undefined;
  compileErrors: boolean;
  /** On the way (compiled, to be confirmed): The second draft will be numbered starting from the first draft, and there will be a second draft without notice. */
  inFlight: boolean;
  errorCount: number;
  diagnostics: readonly { line: number; column: number; message: string }[];
  saved: boolean;
}

export function useWorkflowDraftRowSlots({
  draft,
  compileErrors,
  inFlight,
  errorCount,
  diagnostics,
  saved,
}: WorkflowDraftRowInput): WorkflowDraftRowSlots {
  const { intl } = usePixCodeIntl();
  const ordinal = workflowDraftOrdinalShown(draft, { compileErrors, inFlight });
  const inFlightOrdinal = workflowDraftOrdinalShown(draft, { compileErrors: false, inFlight });
  const inFlightOrdinalText =
    inFlightOrdinal === undefined
      ? undefined
      : intl.formatMessage(
          { id: "chat.toolCall.workflow.draftOrdinal" },
          { ordinal: String(inFlightOrdinal) },
        );
  const superseded = draft?.superseded === true;
  const lede = intl.formatMessage({ id: workflowFeedbackLedeMessageId(saved) });
  const words = compileErrors
    ? intl.formatMessage({ id: "chat.toolCall.workflow.toFix" }, { count: errorCount })
    : undefined;
  const notRun = intl.formatMessage({ id: "chat.toolCall.workflow.notRun" });

  // ToolLayout is a memo component: the nodes handed to it must be remembered by value, otherwise the entire row will be re-rendered every time the parent renders.
  const secondaryText = useMemo(
    () => (ordinal === undefined ? undefined : <WorkflowDraftOrdinal ordinal={ordinal} />),
    [ordinal],
  );
  const statusLabel = useMemo(
    () =>
      words === undefined ? undefined : (
        <span data-testid="workflow-draft-status" className="inline-flex items-center gap-2">
          <span>{words}</span>
          <span>{notRun}</span>
        </span>
      ),
    [words, notRun],
  );
  const statusIndicator = useMemo(
    () => (compileErrors ? <WorkflowDraftLamp superseded={superseded} /> : undefined),
    [compileErrors, superseded],
  );
  const statusTooltip = useMemo(
    () => (compileErrors ? formatWorkflowFeedbackTooltip(lede, diagnostics) : undefined),
    [compileErrors, diagnostics, lede],
  );
  return { secondaryText, statusLabel, statusIndicator, statusTooltip, inFlightOrdinalText };
}

/**
 * The content after the feedback line is expanded: script (with line number, the line number named by the diagnosis is in warning color), compilation feedback card; returned when there is no display
 * Plain text output. The same block is reused for lines to be confirmed (no diagnostics then, just scripts).
 */
export function WorkflowFeedbackContent({
  display,
  fallbackOutputText,
  saved,
  scriptText,
}: {
  display: ToolCallCreateWorkflowDisplay | null;
  fallbackOutputText: string | null;
  saved: boolean;
  scriptText: string | undefined;
}) {
  // Memory by content: The display remains the same array, and the injection style of the code block will not be reconstructed accordingly.
  const flaggedLines = useMemo(
    () => (display?.ok === false ? workflowDiagnosticLines(display.diagnostics) : undefined),
    [display],
  );
  return (
    <div className="mb-2 space-y-3">
      {scriptText ? (
        <div data-testid="workflow-script-codeblock">
          <CodeBlock
            className="border border-border bg-card"
            contentClassName="max-h-80 overflow-auto"
            code={scriptText}
            language="typescript"
            showLineNumbers
            {...(flaggedLines === undefined ? {} : { markedLines: flaggedLines })}
          >
            <CodeBlockHeader className="pl-3 pr-2 pt-2" language="typescript" />
          </CodeBlock>
        </div>
      ) : null}
      {display && display.diagnostics.length > 0 ? (
        <WorkflowDiagnosticsSection
          count={display.errorCount}
          diagnostics={display.diagnostics}
          saved={saved}
          truncated={display.truncated}
        />
      ) : null}
      {!display && fallbackOutputText ? (
        <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-border bg-panel px-3 py-2 font-mono text-ui-base text-foreground-subtle">
          {fallbackOutputText}
        </pre>
      ) : null}
    </div>
  );
}

/**
 * Do you need to write the manuscript number in the details slot: lines that cannot be edited are always written (when the host gives the position); lines in progress are written from the second draft.
 * The run card, startup summary and confirmation window will not go here, and will never include a manuscript number.
 */
export function workflowDraftOrdinalShown(
  draft: WorkflowDraftPosition | undefined,
  phase: { compileErrors: boolean; inFlight: boolean },
): number | undefined {
  if (draft === undefined) return undefined;
  if (phase.compileErrors) return draft.ordinal;
  return phase.inFlight && draft.ordinal >= 2 ? draft.ordinal : undefined;
}

export function WorkflowDraftOrdinal({ ordinal }: { ordinal: number }) {
  const { intl } = usePixCodeIntl();
  return (
    <span className="shrink-0 whitespace-nowrap tabular-nums" data-testid="workflow-draft-ordinal">
      {intl.formatMessage(
        { id: "chat.toolCall.workflow.draftOrdinal" },
        { ordinal: String(ordinal) },
      )}
    </span>
  );
}

/**
 * Empty ring light: The shape says "nothing is running away", and the color says whether the attention is still suspended (the latest draft is a warning color, and it fades to neutral after an updated draft).
 * `wf-lamp` makes color changes happen in transitions, rather than in one jump.
 */
export function WorkflowDraftLamp({ superseded }: { superseded: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "wf-lamp size-2 shrink-0 rounded-full",
        superseded ? DRAFT_FEEDBACK_DOT.settled : DRAFT_FEEDBACK_DOT.open,
      )}
      data-draft-lamp={superseded ? "settled" : "open"}
      data-testid="workflow-draft-lamp"
    />
  );
}
