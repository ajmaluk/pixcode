import { memo, useMemo } from "react";
import {
  MessageResponse,
  type MessageResponseProps,
} from "@/components/ai-elements/message.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { projectGenUiReferences } from "../domain/references.js";
import { GenUiCard } from "./GenUiCard.js";
import { InteractiveFlashcardsCard } from "./InteractiveFlashcardsCard.js";
import { InteractiveQuizCard } from "./InteractiveQuizCard.js";

/** Cards keep local selection/progress state; include content so an edited/regenerated row remounts. */
function contentFingerprint(value: unknown): string {
  const text = JSON.stringify(value);
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export const GenUiMessageResponse = memo(function GenUiMessageResponse({
  completed,
  messageKey,
  ...props
}: MessageResponseProps & { completed: boolean; messageKey: string }) {
  const { intl } = usePixCodeIntl();
  const parts = useMemo(
    () =>
      projectGenUiReferences(
        typeof props.children === "string" ? props.children : "",
        completed,
      ),
    [props.children, completed],
  );
  const targets = useMemo(
    () =>
      parts.map((part) =>
        part.kind === "ui" && props.workspacePath && props.sessionId
          ? {
              workspacePath: props.workspacePath,
              workspaceIdentity: props.workspaceIdentity,
              remoteSessionId: props.workspaceRemoteSessionId,
              sessionId: props.sessionId,
              path: part.reference.path,
              instanceKey: `${messageKey}:${part.offset}`,
            }
          : null,
      ),
    [
      parts,
      props.workspacePath,
      props.workspaceIdentity,
      props.workspaceRemoteSessionId,
      props.sessionId,
      messageKey,
    ],
  );
  return parts.map((part, index) =>
    part.kind === "text" ? (
      <MessageResponse {...props} key={`text:${index}`}>
        {part.text}
      </MessageResponse>
    ) : part.kind === "quiz" ? (
      <InteractiveQuizCard
        key={`quiz:${messageKey}:${part.offset}:${contentFingerprint(part.quiz)}`}
        quiz={part.quiz}
      />
    ) : part.kind === "flashcards" ? (
      <InteractiveFlashcardsCard
        key={`flashcards:${messageKey}:${part.offset}:${contentFingerprint(part.flashcards)}`}
        flashcards={part.flashcards}
      />
    ) : part.kind === "ui" && targets[index] ? (
      <GenUiCard
        key={`${messageKey}:${part.offset}`}
        reference={part.reference}
        target={targets[index]!}
      />
    ) : part.kind === "legacy" ? (
      <div
        key={`legacy:${index}`}
        className="my-3 rounded-xl border border-panel-border p-3 text-ui-sm text-foreground-subtle"
      >
        {intl.formatMessage({ id: "genUi.retiredLesson" })}
      </div>
    ) : (
      <div
        key={`status:${index}`}
        className="my-3 rounded-xl border border-panel-border p-3 text-ui-sm text-foreground-subtle"
      >
        {intl.formatMessage({
          id:
            part.kind === "pending"
              ? props.streaming
                ? "genUi.waiting"
                : "genUi.incomplete"
              : "genUi.invalid",
        })}
      </div>
    ),
  );
});
