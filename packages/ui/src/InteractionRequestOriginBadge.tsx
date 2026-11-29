import type { PixCodeInteractionRequestOrigin } from "@pixcode/shared";
import { cn } from "@/components/lib/utils.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

export function InteractionRequestOriginBadge({
  className,
  origin,
}: {
  className?: string;
  origin?: PixCodeInteractionRequestOrigin;
}) {
  const { intl } = usePixCodeIntl();
  if (origin?.kind !== "subagent") {
    return null;
  }

  // description Which subagent is asking the roll call (the dynamic workflow subagent is `<name> (<siteId>@<ordinal>)`,
  // docs/dynamic-workflow/launch.md "Permissions inside a run"); the source description is displayed in a new line.
  const description = origin.description?.trim();
  const label = description
    ? intl.formatMessage({ id: "chat.interactionOrigin.subagent.named" }, { description })
    : intl.formatMessage({ id: "chat.interactionOrigin.subagent" });
  const title = !origin.agentType
    ? label
    : description
      ? intl.formatMessage(
          { id: "chat.interactionOrigin.subagent.titleNamed" },
          { agentType: origin.agentType, description },
        )
      : intl.formatMessage(
          { id: "chat.interactionOrigin.subagent.title" },
          { agentType: origin.agentType },
        );

  return (
    <span
      title={title}
      data-interaction-origin-badge="subagent"
      className={cn(
        "block w-full min-w-0 basis-full whitespace-normal [overflow-wrap:anywhere] text-ui-base font-normal text-foreground-subtle",
        className,
      )}
    >
      {/* Complete line wrapping prevents long names from being cropped, and continuous instance identifiers cannot fit into narrow-screen containers. */}
      {label}
    </span>
  );
}
