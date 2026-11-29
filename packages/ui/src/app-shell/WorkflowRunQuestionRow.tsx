import { MessageCircleQuestionIcon } from "lucide-react";
import type { WorkflowRunPendingQuestion } from "@pixcode/shared/pixcode-protocol-v4";
import { cn } from "@/components/lib/utils.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { workflowRunQuestionWaitedLabel } from "@/app-shell/workflowRunQuestions.js";

/**
 * An escalation question: hang below the questioner's line.
 *
 * **Read only, no answer box in v1**: The responder is the master agent, not the user - it can pass AskUserQuestion if it is unsure of the timetable
 * Refer user. qid is the token used by the main agent when answering; the user cannot answer by himself, but by displaying it, he can point
 * Let the main agent answer a certain question - this is the only point in the read-only page that can be conveyed.
 */
export function WorkflowRunQuestionRow({
  className,
  now,
  question,
  showAsker = false,
}: {
  /** The positioning is given by the caller (the ridge hangs below the questioner and then retreats 26px; the orphan block at the end has its own indentation). */
  className?: string;
  /** "Now" fed in by the list's timer, so that the wait time is elapsed even when there is no event flow. */
  now: number;
  question: WorkflowRunPendingQuestion;
  /** Questions that do not match the questioner (hanging at the end of the stage) must be named by yourself; questions hanging at the bottom of the line do not need to be repeated. */
  showAsker?: boolean;
}) {
  const { intl } = usePixCodeIntl();
  const waited = workflowRunQuestionWaitedLabel(question.askedAt, now, (descriptor, values) =>
    intl.formatMessage(descriptor, values),
  );

  return (
    <div
      className={cn(
        "mt-1 flex min-w-0 items-start gap-2 rounded-lg bg-[var(--color-interaction-confirmation-surface)] px-2 py-1.5 text-ui-sm text-[var(--color-interaction-confirmation-foreground)]",
        className,
      )}
      data-qid={question.qid}
      data-testid="workflow-run-question"
    >
      <MessageCircleQuestionIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      <div className="min-w-0 flex-1">
        {showAsker ? (
          <span className="mr-2 font-mono text-ui-xs font-medium">
            {question.actorName ??
              (question.actorSiteId === undefined
                ? intl.formatMessage({ id: "chat.toolCall.workflow.graph.lane.anonymous" })
                : `${question.actorSiteId}@${question.actorOrdinal}`)}
          </span>
        ) : null}
        {/* The text of the question is human words, not technical values, so it is typed according to the text; pre-wrap preserves the line breaks that may be included in the model. */}
        <span className="whitespace-pre-wrap break-words">{question.question}</span>
        {question.context === undefined ? null : (
          <p
            className="mt-0.5 whitespace-pre-wrap break-words text-ui-xs opacity-80"
            data-testid="workflow-run-question-context"
          >
            {question.context}
          </p>
        )}
      </div>
      <span className="flex shrink-0 items-baseline gap-2 font-mono text-ui-xs">
        {/* How long have you been waiting? Deliberately not using warning coloring: long waiting is a normal state within the design, not an alarm. askedAt
            In the absence (old journal replay), the entire paragraph will not be rendered, and will never be compiled as "just now". */}
        {waited === undefined ? null : (
          <span data-testid="workflow-run-question-waited">{waited}</span>
        )}
        <span className="opacity-70">{question.qid}</span>
      </span>
    </div>
  );
}
