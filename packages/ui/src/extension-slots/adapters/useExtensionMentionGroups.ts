import { useMemo } from "react";
import { PIXCODE_PLUGIN_MENTION_ERROR_CODES } from "@pixcode/shared";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { resolveLocalizedText } from "@/extension-slots/domain/slotSelectors.js";
import { useComposerMentionSlot } from "@/extension-slots/adapters/useComposerMentionSlot.js";
import type { ComposerMentionSlotProps } from "@/extension-slots/contract.js";
import type { MentionResultGroup } from "@/mentions/mentionSearch.js";
import type { MentionItem } from "@/mentions/mentionTypes.js";

/**
 * The `@` panel's plugin grouping (docs/plugins/extension-host.md §16.6) makes mentions/MentionPlugin a candidate source:
 * One set per composer.mention entry,
 * After built-in groups, the group name is always displayed. Candidates are provided by the plug-in by query and are not filtered here;
 * After selection, the mention block of the extensions category is inserted and serialized into the insertText original text (CLI receives ordinary text).
 */
export function useExtensionMentionGroups(
  props: ComposerMentionSlotProps,
): MentionResultGroup<MentionItem>[] {
  const { intl, locale } = usePixCodeIntl();
  const groups = useComposerMentionSlot(props);
  return useMemo(
    () =>
      groups.map((group) => {
        const seen = new Set<string>();
        return {
          id: `extension:${group.itemId}`,
          title: resolveLocalizedText(group.title, locale) || group.pluginName,
          showHeader: true,
          // Candidate item ids are only meaningful within the plug-in: only the first item is left for duplicate ids in the same group, and the panel locates rows by id.
          items: group.items.flatMap((item): MentionItem[] => {
            if (seen.has(item.id)) return [];
            seen.add(item.id);
            return [
              {
                id: `ext:${group.itemId}:${item.id}`,
                category: "extensions",
                label: item.label,
                description: item.description ?? "",
                value: item.id,
                markdown: item.insertText,
                ...(item.icon ? { data: { icon: item.icon } } : {}),
              },
            ];
          }),
          loading: group.state === "loading",
          errorText: null,
          // If it fails, only a weak prompt will be displayed in the group, without the red background of the error line (DESIGN.md "Extension slots").
          noticeText:
            group.state === "stopped"
              ? intl.formatMessage({ id: "extensions.launcher.stopped" })
              : group.state === "error"
                ? intl.formatMessage({
                    id:
                      group.errorCode === PIXCODE_PLUGIN_MENTION_ERROR_CODES.toolDenied
                        ? "extensions.mention.denied"
                        : "extensions.mention.failed",
                  })
                : null,
          emptyText: "",
        };
      }),
    [groups, intl, locale],
  );
}
