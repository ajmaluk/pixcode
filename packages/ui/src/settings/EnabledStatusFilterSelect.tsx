import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

export type EnabledStatusFilter = "all" | "enabled" | "disabled";

export function matchesEnabledStatusFilter(enabled: boolean, filter: EnabledStatusFilter): boolean {
  if (filter === "all") {
    return true;
  }
  return filter === "enabled" ? enabled : !enabled;
}

// The activation status filter drop-down is consistent with the sub-agent panel: placed on the right side of the search box, with three levels: All/Enabled/Disabled.
export function EnabledStatusFilterSelect({
  value,
  onValueChange,
  ariaLabel,
}: {
  value: EnabledStatusFilter;
  onValueChange: (value: EnabledStatusFilter) => void;
  ariaLabel?: string;
}) {
  const { intl } = usePixCodeIntl();
  return (
    <Select value={value} onValueChange={(next) => onValueChange(next as EnabledStatusFilter)}>
      <SelectTrigger
        size="lg"
        className="h-9 w-full justify-between rounded-xl md:w-36"
        aria-label={ariaLabel ?? intl.formatMessage({ id: "settings.resourceFilter.label" })}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="start">
        <SelectItem value="all">
          {intl.formatMessage({ id: "settings.resourceFilter.all" })}
        </SelectItem>
        <SelectItem value="enabled">
          {intl.formatMessage({ id: "settings.resourceFilter.enabled" })}
        </SelectItem>
        <SelectItem value="disabled">
          {intl.formatMessage({ id: "settings.resourceFilter.disabled" })}
        </SelectItem>
      </SelectContent>
    </Select>
  );
}
