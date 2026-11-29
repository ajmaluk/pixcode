import { cn } from "@/components/lib/utils.js";

/**
 * Comment number bubble. The text mark, composer comment list and editing floating layer are shared to ensure that the same comment in three places looks the same:
 * - comment: If there is a comment, please fill it in
 * - quote: original text only, empty
 * - sent: has been sent with the message, the same form is replaced by neutral gray
 * - pending: adding, not saved yet, dotted line pre-emption number
 */
export type AnnotationNumberVariant =
  | "comment"
  | "quote"
  | "sent-comment"
  | "sent-quote"
  | "pending";

export function annotationVariant(
  comment: string | undefined,
  sent = false,
): Exclude<AnnotationNumberVariant, "pending"> {
  const hasComment = Boolean(comment?.trim());
  if (sent) return hasComment ? "sent-comment" : "sent-quote";
  return hasComment ? "comment" : "quote";
}

export function AnnotationNumber({
  value,
  variant,
  highlighted = false,
  size = "default",
  className,
}: {
  value: number;
  variant: AnnotationNumberVariant;
  highlighted?: boolean;
  /** mark: The corner mark in the text is one size larger than the number in the list and card. The lower left corner points to the end of the selection. */
  size?: "default" | "mark";
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-annotation-number-variant={variant}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold leading-none tabular-nums transition-shadow",
        size === "mark" ? "size-4.5 rounded-bl-sm text-ui-sm" : "size-4 text-[10px]",
        variant === "comment" && "bg-icon-blue text-white",
        variant === "quote" && "border border-icon-blue bg-background text-icon-blue",
        variant === "sent-comment" && "bg-foreground-subtlest text-background",
        variant === "sent-quote" &&
          "border border-foreground-subtlest bg-background text-foreground-subtle",
        variant === "pending" &&
          "border border-dashed border-icon-blue bg-background text-icon-blue",
        highlighted && "ring-2 ring-icon-blue/35",
        className,
      )}
    >
      {value}
    </span>
  );
}
