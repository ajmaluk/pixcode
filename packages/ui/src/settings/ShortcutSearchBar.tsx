import type { ReactNode } from "react";
import { Keyboard } from "lucide-react";
import { Button } from "@/components/ui/button.js";
import { SettingsSearchInput } from "@/settings/SettingsSearchInput.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { formatShortcutBindingLabel } from "@/shortcuts/label.js";
import type { ShortcutKeySearch } from "@/settings/useShortcutKeySearch.js";

interface ShortcutSearchBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  keySearch: ShortcutKeySearch;
  /** Armed state and in-line recording are mutually exclusive: cancel ongoing in-line recording before activating key search. */
  onArmKeySearch: () => void;
  /** Operation area on the right side of the search bar ("Restore all to default" button). */
  actions?: ReactNode;
}

/** Search bar on the shortcut key setting page: text search box + VSCode-style "search by key combination" button. */
export function ShortcutSearchBar({
  query,
  onQueryChange,
  keySearch,
  onArmKeySearch,
  actions,
}: ShortcutSearchBarProps) {
  const { intl } = usePixCodeIntl();
  // Same display as VSCode: The captured key combination is displayed from the left as the input box text (replacement text search term,
  // Text filters are still in effect internally, × returns to plain text search after clearing).
  const keyLabel =
    keySearch.binding !== null ? formatShortcutBindingLabel(keySearch.binding) : null;

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-3">
      {actions}
      <SettingsSearchInput
        containerClassName="w-full min-w-0 sm:ml-auto sm:w-64"
        className={keyLabel !== null ? "font-mono text-brand" : undefined}
        placeholder={intl.formatMessage({
          id: keySearch.armed
            ? "settings.shortcuts.keySearchPlaceholder"
            : "settings.shortcuts.searchPlaceholder",
        })}
        aria-label={intl.formatMessage({ id: "settings.shortcuts.searchPlaceholder" })}
        value={keyLabel ?? query}
        onChange={(e) => onQueryChange(e.target.value)}
        // Key filtering continues to be ANDed with the original text condition; it remains read-only when displaying key combinations to avoid changing search semantics.
        readOnly={keySearch.armed || keyLabel !== null}
        data-testid="settings-shortcut-search-input"
        clearLabel={intl.formatMessage({
          id: keyLabel !== null ? "settings.shortcuts.keySearchClearAria" : "settings.search.clear",
        })}
        clearTestId={
          keyLabel !== null
            ? "settings-shortcut-key-search-clear"
            : "settings-shortcut-search-clear"
        }
        onClear={
          keySearch.armed
            ? undefined
            : keyLabel !== null
              ? keySearch.clear
              : () => onQueryChange("")
        }
        trailingAction={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={intl.formatMessage({ id: "settings.shortcuts.keySearchAria" })}
            aria-pressed={keySearch.armed}
            data-testid="settings-shortcut-key-search"
            className={`rounded-full ${keySearch.armed ? "text-brand" : "text-foreground-subtle"}`}
            onClick={() => {
              if (!keySearch.armed) onArmKeySearch();
              keySearch.toggle();
            }}
          >
            <Keyboard className="size-4" aria-hidden="true" />
          </Button>
        }
      />
    </div>
  );
}
