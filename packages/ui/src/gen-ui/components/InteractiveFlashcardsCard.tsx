import { useState } from "react";
import type { InteractiveFlashcards } from "@pixcode/shared/gen-ui";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { InteractiveCardShell } from "./InteractiveCardShell.js";

export function InteractiveFlashcardsCard({ flashcards }: { flashcards: InteractiveFlashcards }) {
  const { intl } = usePixCodeIntl();
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState<ReadonlySet<number>>(() => new Set());
  const [finished, setFinished] = useState(false);
  const total = flashcards.cards.length;
  const current = flashcards.cards[index]!;
  const isLast = index === total - 1;
  const knownCount = known.size;
  const reviewCount = total - knownCount;
  const isKnown = known.has(index);

  const goTo = (nextIndex: number) => {
    setIndex(nextIndex);
    setFlipped(false);
  };

  const restart = () => {
    setIndex(0);
    setFlipped(false);
    setKnown(new Set());
    setFinished(false);
  };

  const toggleKnown = () => {
    setKnown((currentKnown) => {
      const next = new Set(currentKnown);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  return (
    <InteractiveCardShell
      title={flashcards.title ?? intl.formatMessage({ id: "flashcards.title" })}
      description={intl.formatMessage({ id: "flashcards.description" })}
      badge={intl.formatMessage({ id: "flashcards.badge" })}
    >
      {finished ? (
        <div className="space-y-3">
          <div
            role="status"
            aria-live="polite"
            className="rounded-lg border border-border bg-surface px-3 py-2 text-ui-base text-foreground"
          >
            <p className="font-medium">
              {total === 1
                ? intl.formatMessage({ id: "flashcards.summaryOne" })
                : intl.formatMessage({ id: "flashcards.summary" }, { total: String(total) })}
            </p>
            <p className="mt-1 text-foreground-subtle">
              {intl.formatMessage(
                { id: "flashcards.summaryBreakdown" },
                { known: String(knownCount), review: String(reviewCount) },
              )}
            </p>
          </div>
          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={restart}>
              {intl.formatMessage({ id: "flashcards.restart" })}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-ui-sm text-foreground-subtle">
            <span>
              {intl.formatMessage(
                { id: "flashcards.progress" },
                { current: String(index + 1), total: String(total) },
              )}
            </span>
            <span>
              {intl.formatMessage({ id: "flashcards.knownCount" }, { count: String(knownCount) })}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setFlipped((value) => !value)}
            aria-pressed={flipped}
            className="flex min-h-40 w-full flex-col items-stretch rounded-lg border border-border bg-surface p-4 text-left transition-colors hover:border-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex items-center justify-between gap-2 text-ui-sm text-foreground-subtle">
              <span>
                {intl.formatMessage({
                  id: flipped ? "flashcards.answer" : "flashcards.question",
                })}
              </span>
              {isKnown ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-success">
                  <CheckCircle2 className="size-3.5" aria-hidden />
                  {intl.formatMessage({ id: "flashcards.known" })}
                </span>
              ) : null}
            </span>
            <span aria-live="polite" className="mt-3 block text-ui-base text-foreground">
              {flipped ? current.back : current.front}
            </span>
            {!flipped && current.hint ? (
              <span className="mt-3 block text-ui-sm text-foreground-subtle">
                {intl.formatMessage({ id: "flashcards.hint" }, { hint: current.hint })}
              </span>
            ) : null}
            <span className="mt-auto pt-3 text-ui-sm text-foreground-subtle">
              {intl.formatMessage({
                id: flipped ? "flashcards.flipBackHint" : "flashcards.flipHint",
              })}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={index === 0}
              onClick={() => goTo(index - 1)}
            >
              {intl.formatMessage({ id: "flashcards.previous" })}
            </Button>
            <Button
              type="button"
              variant="outline"
              aria-pressed={flipped}
              onClick={() => setFlipped((value) => !value)}
            >
              {intl.formatMessage({
                id: flipped ? "flashcards.showQuestion" : "flashcards.revealAnswer",
              })}
            </Button>
            <Button type="button" variant="outline" aria-pressed={isKnown} onClick={toggleKnown}>
              {intl.formatMessage({ id: isKnown ? "flashcards.known" : "flashcards.iKnow" })}
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (isLast) setFinished(true);
                else goTo(index + 1);
              }}
            >
              {intl.formatMessage({ id: isLast ? "flashcards.finish" : "flashcards.next" })}
            </Button>
          </div>
        </div>
      )}
    </InteractiveCardShell>
  );
}
