import { conversationShareTtlChoices, type ConversationShareTtlOptions } from "@pixcode/shared";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.js";
import { usePixCodeIntl, type IntlInstance } from "@/i18n/IntlProvider.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** The validity period will be displayed first by the whole day, otherwise it will be displayed by the hour; the default value on the server may not be in the default, but it must be readable. */
export function formatConversationShareTtl(
  intl: Pick<IntlInstance, "formatMessage">,
  ttlMs: number,
) {
  if (ttlMs % DAY_MS === 0) {
    const count = ttlMs / DAY_MS;
    return intl.formatMessage(
      { id: count === 1 ? "conversationShare.ttl.day" : "conversationShare.ttl.days" },
      { count },
    );
  }
  const count = Math.max(1, Math.round(ttlMs / HOUR_MS));
  return intl.formatMessage(
    { id: count === 1 ? "conversationShare.ttl.hour" : "conversationShare.ttl.hours" },
    { count },
  );
}

/**
 * The validity period of the actual submission when publishing: the draft value must still be within the current server options before sending, otherwise it will be given to the server default value.
 * The draft may retain the values ​​before the account was switched or the server configuration was changed; the selector display and publication shall be based on this to avoid inconsistency between display and submission.
 */
export function resolveConversationSharePublishTtlMs(
  ttlMs: number | null,
  options: ConversationShareTtlOptions | undefined,
): number | undefined {
  if (ttlMs === null || !options) return undefined;
  return conversationShareTtlChoices(options).includes(ttlMs) ? ttlMs : undefined;
}

export function ConversationShareExpiryPicker({
  options,
  ttlMs,
  onChange,
  disabled = false,
}: {
  options: ConversationShareTtlOptions;
  /** null means the server default value will be used. */
  ttlMs: number | null;
  onChange: (ttlMs: number) => void;
  disabled?: boolean;
}) {
  const { intl } = usePixCodeIntl();
  const choices = conversationShareTtlChoices(options);
  const selected = resolveConversationSharePublishTtlMs(ttlMs, options) ?? options.defaultMs;
  const label = intl.formatMessage({ id: "conversationShare.ttlLabel" });
  return (
    <div className="grid gap-1" data-testid="conversation-share-expiry-picker">
      <span className="text-ui-base text-foreground-subtle">{label}</span>
      <Select
        value={String(selected)}
        onValueChange={(value) => onChange(Number(value))}
        disabled={disabled}
      >
        <SelectTrigger size="lg" className="w-full" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent data-conversation-share-keep-open="expiry">
          {choices.map((value) => (
            <SelectItem key={value} value={String(value)} data-conversation-share-ttl={value}>
              {formatConversationShareTtl(intl, value)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
