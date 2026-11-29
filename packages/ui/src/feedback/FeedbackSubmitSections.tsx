import { TID_FEEDBACK_LOGS_OPT_IN } from "@pixcode/shared/test-ids";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import { Switch } from "@/components/ui/switch.js";
import { Textarea } from "@/components/ui/textarea.js";
import { cn } from "@/components/lib/utils.js";
import { SubmitProgressView } from "@/feedback/FeedbackSubmitProgressView.js";
import { RequiredMarker } from "@/feedback/feedbackBadges.js";
import { rememberFeedbackContactInput } from "@/feedback/feedbackContactPreference.js";
import type { FeedbackSubmissionProgressState } from "@/feedback/feedbackSubmissionJob.js";
import { InboxIcon } from "lucide-react";

export function DescriptionSection({
  value,
  max,
  onChange,
  formatMessage,
}: {
  value: string;
  max: number;
  onChange: (value: string) => void;
  formatMessage: (id: string) => string;
}) {
  return (
    <Section
      title={
        <>
          <RequiredMarker />
          {formatMessage("feedback.submit.simple.descriptionTitle")}
        </>
      }
      right={<Counter value={value.length} max={max} />}
    >
      <Field>
        <Textarea
          autoFocus
          required
          aria-required="true"
          aria-label={formatMessage("feedback.submit.simple.descriptionTitle")}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          rows={5}
          maxLength={max}
          placeholder={formatMessage("feedback.submit.simple.descriptionPlaceholder")}
          // Textarea's default field-sizing-content will make long text without line breaks expand the width of the input box.
          // The width of the feedback pop-up window is fixed. Here it is cut to a fixed size and allows long words to wrap to prevent the entire window from overflowing horizontally.
          className="field-sizing-fixed h-[136px] max-h-[136px] min-w-0 max-w-full resize-none overflow-y-auto rounded-xl border-input-border bg-input text-ui-base leading-6 whitespace-pre-wrap break-words text-foreground placeholder:text-foreground-subtlest hover:border-input-border-hover focus-visible:border-input-border-focused focus-visible:bg-input-focused"
        />
      </Field>
    </Section>
  );
}

export function ContactSection({
  value,
  max,
  onChange,
  formatMessage,
}: {
  value: string;
  max: number;
  onChange: (value: string) => void;
  formatMessage: (id: string) => string;
}) {
  return (
    <Section title={formatMessage("feedback.submit.simple.contactTitle")}>
      <Field>
        <Input
          type="text"
          inputMode="email"
          autoComplete="email"
          value={value}
          onChange={(event) => {
            // Contact information is optional, but once users fill it out they expect it to be automatically brought out next time.
            // Here, the input is persisted in real time and no longer relies on successful submission to avoid memory loss caused by network failure or the user closing the pop-up window.
            onChange(rememberFeedbackContactInput(event.target.value));
          }}
          maxLength={max}
          placeholder={formatMessage("feedback.submit.contact.placeholder")}
          className="h-10 rounded-xl border-input-border bg-input px-3 text-ui-base text-foreground placeholder:text-foreground-subtlest hover:border-input-border-hover focus-visible:border-input-border-focused focus-visible:bg-input-focused"
        />
      </Field>
    </Section>
  );
}

export function LogUploadToggle({
  checked,
  onCheckedChange,
  label,
  hint,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  hint: string;
}) {
  return (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 text-ui-base font-medium text-foreground">{label}</span>
        <Switch
          data-testid={TID_FEEDBACK_LOGS_OPT_IN}
          aria-label={label}
          size="sm"
          checked={checked}
          onCheckedChange={onCheckedChange}
          className="shrink-0"
        />
      </div>
      <span className="block text-ui-sm leading-5 text-foreground-subtle">{hint}</span>
    </div>
  );
}

export function SubmitFooter({
  submitting,
  submitProgress,
  submitDisabled,
  onCancel,
  onViewTickets,
  onSubmit,
  formatMessage,
}: {
  submitting: boolean;
  submitProgress: FeedbackSubmissionProgressState | null;
  submitDisabled: boolean;
  onCancel: () => void;
  onViewTickets: () => void;
  onSubmit: () => void;
  formatMessage: (id: string) => string;
}) {
  return (
    <div className="shrink-0 px-6 pb-6 pt-2">
      {submitting && submitProgress ? (
        <SubmitProgressView
          progress={submitProgress}
          processingLabel={formatMessage("feedback.submit.processing")}
        />
      ) : null}
      <div
        className={cn(
          "flex items-center justify-between gap-3",
          submitting && submitProgress ? "mt-2.5" : "",
        )}
      >
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={onViewTickets}
          disabled={submitting}
          // Bugfix: The basic Button style comes with shrink-0. When only min-w-0 is written, the button will not shrink. Under Japanese equal-length copywriting
          // The minimum width of the three buttons (501px) exceeds the width of the pop-up window (446px) in the 480px window. The entire row overflows and the submit button is cropped.
          // After focusing, the pop-up window is scrolled horizontally, causing the left side to be cut off. This explicitly allows this secondary entry to shrink and truncate text,
          // Use title to retain the complete copy; the main operation on the right remains unshrunk. See docs/ui/feedback-dialog-narrow-window-layout.md.
          title={formatMessage("feedback.center.ticketsTitle")}
          className="min-w-0 shrink justify-start rounded-lg text-foreground-subtle hover:text-foreground"
        >
          <InboxIcon className="size-4 shrink-0" />
          <span className="truncate">{formatMessage("feedback.center.ticketsTitle")}</span>
        </Button>
        <div className="flex shrink-0 justify-end gap-2">
          <Button variant="ghost" size="lg" onClick={onCancel}>
            {formatMessage("common.cancel")}
          </Button>
          <Button
            size="lg"
            onClick={() => void onSubmit()}
            disabled={submitDisabled}
            className="rounded-lg"
          >
            {submitting ? (
              <>
                <span className="size-3.5 animate-spin rounded-full border border-current border-t-transparent" />
                {formatMessage("feedback.submit.submitting")}
              </>
            ) : (
              formatMessage("feedback.submit.submit")
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function Section({
  title,
  right,
  children,
}: {
  title: ReactNode;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-ui-base font-semibold text-foreground">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

function Field({ right, children }: { right?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      {right ? <div className="flex items-center justify-end gap-2">{right}</div> : null}
      {children}
    </div>
  );
}

function Counter({ value, max }: { value: number; max: number }) {
  return (
    <span
      className={cn(
        "text-ui-xs tabular-nums",
        value > max ? "text-destructive" : "text-foreground-subtle",
      )}
    >
      {value}/{max}
    </span>
  );
}
