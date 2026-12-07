import { useId, useMemo, useState } from "react";
import type { InteractiveQuiz } from "@pixcode/shared/gen-ui";
import { CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button.js";
import { cn } from "@/components/lib/utils.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { answeredQuestionCount, scoreQuiz, type QuizSelections } from "../domain/quiz.js";
import { InteractiveCardShell } from "./InteractiveCardShell.js";

type QuizQuestion = InteractiveQuiz["questions"][number];

function formatAnswer(question: QuizQuestion, optionIds: readonly string[]): string {
  const text = question.options
    .filter((option) => optionIds.includes(option.id))
    .map((option) => `${option.id}. ${option.text}`)
    .join(", ");
  return text || "—";
}

export function InteractiveQuizCard({ quiz }: { quiz: InteractiveQuiz }) {
  const { intl } = usePixCodeIntl();
  const radioGroup = useId();
  const [selections, setSelections] = useState<QuizSelections>({});
  const [submitted, setSubmitted] = useState(false);
  const answered = answeredQuestionCount(quiz, selections);
  const allAnswered = answered === quiz.questions.length;
  const score = useMemo(() => scoreQuiz(quiz, selections), [quiz, selections]);

  const updateOption = (questionIndex: number, question: QuizQuestion, optionId: string) => {
    setSelections((current) => {
      const selected = current[questionIndex] ?? [];
      if (question.type === "single") {
        return { ...current, [questionIndex]: [optionId] };
      }
      const next = selected.includes(optionId)
        ? selected.filter((value) => value !== optionId)
        : [...selected, optionId];
      return { ...current, [questionIndex]: next };
    });
  };

  const reset = () => {
    setSelections({});
    setSubmitted(false);
  };

  return (
    <InteractiveCardShell
      title={quiz.title ?? intl.formatMessage({ id: "quiz.title" })}
      description={intl.formatMessage({ id: "quiz.description" })}
      badge={intl.formatMessage({ id: "quiz.badge" })}
    >
      {submitted ? (
        <div className="space-y-3">
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-ui-base font-medium text-foreground"
          >
            {score.score === score.total ? (
              <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
            ) : (
              <XCircle className="size-4 shrink-0 text-destructive" aria-hidden />
            )}
            {intl.formatMessage(
              { id: "quiz.score" },
              { score: String(score.score), total: String(score.total) },
            )}
          </div>

          {quiz.questions.map((question, questionIndex) => {
            const selected = selections[questionIndex] ?? [];
            const correct = score.results[questionIndex] === true;
            return (
              <section
                key={questionIndex}
                className="space-y-2 border-t border-border pt-3 first:border-t-0 first:pt-0"
              >
                <div className="flex items-start gap-2">
                  {correct ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                  ) : (
                    <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-ui-sm text-foreground-subtle">
                        {intl.formatMessage(
                          { id: "quiz.question" },
                          { number: String(questionIndex + 1) },
                        )}
                      </span>
                      <span className="rounded-full bg-surface px-2 py-0.5 text-ui-sm text-foreground-subtle">
                        {intl.formatMessage({
                          id: question.type === "single" ? "quiz.single" : "quiz.multiple",
                        })}
                      </span>
                    </div>
                    <p className="mt-1 text-ui-base text-foreground">{question.prompt}</p>
                  </div>
                </div>

                <div className="grid gap-1.5">
                  {question.options.map((option) => {
                    const isCorrectOption = question.answers.includes(option.id);
                    const isSelected = selected.includes(option.id);
                    return (
                      <div
                        key={option.id}
                        className={cn(
                          "flex items-center gap-2 rounded-lg border px-3 py-2 text-ui-base",
                          isCorrectOption
                            ? "border-success bg-success/10 text-success"
                            : isSelected
                              ? "border-destructive/60 bg-destructive/10 text-destructive"
                              : "border-border bg-surface text-foreground",
                        )}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="tabular-nums">{option.id}.</span> {option.text}
                        </span>
                        {isCorrectOption || isSelected ? (
                          <span className="shrink-0 text-ui-sm">
                            {isCorrectOption
                              ? intl.formatMessage({ id: "quiz.correct" })
                              : intl.formatMessage({ id: "quiz.yourAnswerShort" })}
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>

                <p className="text-ui-sm text-foreground-subtle">
                  {intl.formatMessage(
                    { id: "quiz.correctAnswer" },
                    { answer: formatAnswer(question, question.answers) },
                  )}
                </p>
                <p className="text-ui-sm text-foreground-subtle">
                  {selected.length > 0
                    ? intl.formatMessage(
                        { id: "quiz.yourAnswer" },
                        { answer: formatAnswer(question, selected) },
                      )
                    : intl.formatMessage({ id: "quiz.noAnswer" })}
                </p>
                {question.explanation ? (
                  <div className="rounded-lg border border-border bg-surface px-3 py-2">
                    <p className="text-ui-sm font-medium text-foreground">
                      {intl.formatMessage({ id: "quiz.explanation" })}
                    </p>
                    <p className="mt-1 text-ui-base text-foreground-subtle">
                      {question.explanation}
                    </p>
                  </div>
                ) : null}
              </section>
            );
          })}

          <div className="flex justify-end pt-1">
            <Button type="button" variant="outline" onClick={reset}>
              {intl.formatMessage({ id: "quiz.tryAgain" })}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {quiz.questions.map((question, questionIndex) => {
            const selected = selections[questionIndex] ?? [];
            return (
              <fieldset
                key={questionIndex}
                className="space-y-2 border-t border-border pt-3 first:border-t-0 first:pt-0"
              >
                <legend className="flex w-full flex-wrap items-center gap-2 text-ui-base text-foreground">
                  <span className="text-ui-sm text-foreground-subtle">
                    {intl.formatMessage(
                      { id: "quiz.question" },
                      { number: String(questionIndex + 1) },
                    )}
                  </span>
                  <span className="rounded-full bg-surface px-2 py-0.5 text-ui-sm text-foreground-subtle">
                    {intl.formatMessage({
                      id: question.type === "single" ? "quiz.single" : "quiz.multiple",
                    })}
                  </span>
                  <span className="w-full font-normal">{question.prompt}</span>
                </legend>
                <div className="grid gap-1.5">
                  {question.options.map((option) => (
                    <label
                      key={option.id}
                      className="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-ui-base text-foreground transition-colors hover:border-border-hover has-[:checked]:border-icon-blue/60 has-[:checked]:bg-icon-blue/10 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50"
                    >
                      <input
                        type={question.type === "single" ? "radio" : "checkbox"}
                        name={`quiz-${radioGroup}-${questionIndex}`}
                        value={option.id}
                        checked={selected.includes(option.id)}
                        onChange={() => updateOption(questionIndex, question, option.id)}
                        // `primary` is the black/white action color and `brand` is also
                        // monochrome in the PixCode themes; selection uses the blue icon accent.
                        className="mt-0.5 size-4 shrink-0 accent-icon-blue"
                      />
                      <span className="min-w-0">
                        <span className="tabular-nums">{option.id}.</span> {option.text}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          })}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-ui-sm text-foreground-subtle" aria-live="polite">
              {intl.formatMessage(
                { id: "quiz.progress" },
                { answered: String(answered), total: String(quiz.questions.length) },
              )}
            </p>
            <Button type="button" disabled={!allAnswered} onClick={() => setSubmitted(true)}>
              {intl.formatMessage({ id: "quiz.submit" })}
            </Button>
          </div>
        </div>
      )}
    </InteractiveCardShell>
  );
}
