import { useEffect, useState, type KeyboardEvent } from "react";
import {
  BROWSER_VIEWPORT_LIMITS,
  BROWSER_VIEWPORT_PRESETS,
  type BrowserViewportSize,
} from "@pixcode/shared";
import {
  TID_BROWSER_RESPONSIVE_HEIGHT_INPUT,
  TID_BROWSER_RESPONSIVE_PRESET_OPTION,
  TID_BROWSER_RESPONSIVE_PRESET_SELECT,
  TID_BROWSER_RESPONSIVE_TOOLBAR,
  TID_BROWSER_RESPONSIVE_WIDTH_INPUT,
  TID_BROWSER_RESPONSIVE_ZOOM_OPTION,
  TID_BROWSER_RESPONSIVE_ZOOM_SELECT,
} from "@pixcode/shared/test-ids";
import {
  BROWSER_VIEWPORT_ZOOM_OPTIONS,
  type BrowserViewportZoom,
} from "@/browser-use/browserViewportZoom.js";
import { Input } from "@/components/ui/input.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.js";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

type ViewportDimension = "height" | "width";

function isValidViewportDimension(dimension: ViewportDimension, value: number): boolean {
  if (!Number.isInteger(value)) return false;
  if (dimension === "width") {
    return value >= BROWSER_VIEWPORT_LIMITS.minWidth && value <= BROWSER_VIEWPORT_LIMITS.maxWidth;
  }
  return value >= BROWSER_VIEWPORT_LIMITS.minHeight && value <= BROWSER_VIEWPORT_LIMITS.maxHeight;
}

function getViewportDimensionLimits(dimension: ViewportDimension): { max: number; min: number } {
  return dimension === "width"
    ? { max: BROWSER_VIEWPORT_LIMITS.maxWidth, min: BROWSER_VIEWPORT_LIMITS.minWidth }
    : { max: BROWSER_VIEWPORT_LIMITS.maxHeight, min: BROWSER_VIEWPORT_LIMITS.minHeight };
}

const CUSTOM_PRESET_VALUE = "custom";

function matchViewportPreset(viewportSize: BrowserViewportSize): string {
  return (
    BROWSER_VIEWPORT_PRESETS.find(
      (preset) => preset.width === viewportSize.width && preset.height === viewportSize.height,
    )?.id ?? CUSTOM_PRESET_VALUE
  );
}

export function BrowserViewportToolbar({
  embedded = false,
  isVisible,
  onViewportSizeChange,
  onZoomChange,
  viewportSize,
  zoom,
}: {
  /** When entering the same row of the design toolbar, only the control group will be rendered, and the border, height and overflow of the row will be left to the design toolbar. */
  embedded?: boolean;
  isVisible: boolean;
  onViewportSizeChange: (viewportSize: BrowserViewportSize) => void;
  onZoomChange: (zoom: BrowserViewportZoom) => void;
  viewportSize: BrowserViewportSize;
  zoom: BrowserViewportZoom;
}): React.JSX.Element {
  const { intl } = usePixCodeIntl();
  const [widthDraft, setWidthDraft] = useState(String(viewportSize.width));
  const [heightDraft, setHeightDraft] = useState(String(viewportSize.height));
  const [invalidDrafts, setInvalidDrafts] = useState<Record<ViewportDimension, boolean>>({
    height: false,
    width: false,
  });

  useEffect(() => {
    setWidthDraft(String(viewportSize.width));
  }, [viewportSize.width]);

  useEffect(() => {
    setHeightDraft(String(viewportSize.height));
  }, [viewportSize.height]);

  const setDraftInvalid = (dimension: ViewportDimension, invalid: boolean) => {
    setInvalidDrafts((previous) =>
      previous[dimension] === invalid ? previous : { ...previous, [dimension]: invalid },
    );
  };

  const resetDraft = (dimension: ViewportDimension) => {
    setDraftInvalid(dimension, false);
    if (dimension === "width") {
      setWidthDraft(String(viewportSize.width));
      return;
    }
    setHeightDraft(String(viewportSize.height));
  };

  const commitDraft = (dimension: ViewportDimension) => {
    const draft = dimension === "width" ? widthDraft : heightDraft;
    const value = Number(draft.trim());
    if (!isValidViewportDimension(dimension, value)) {
      // Directly restoring the old value when the limit is exceeded will make it impossible for the user to determine whether it is Fit writeback or input exceeding the limit.
      // Keep the original draft and present the shared protocol scope so that the UI is consistent with the failure semantics of the Agent viewport schema.
      setDraftInvalid(dimension, true);
      return;
    }
    setDraftInvalid(dimension, false);
    if (viewportSize[dimension] === value) {
      resetDraft(dimension);
      return;
    }
    onViewportSizeChange({ ...viewportSize, [dimension]: value });
  };

  const handleDraftChange = (dimension: ViewportDimension, value: string) => {
    if (dimension === "width") {
      setWidthDraft(value);
    } else {
      setHeightDraft(value);
    }
    if (invalidDrafts[dimension]) {
      setDraftInvalid(dimension, !isValidViewportDimension(dimension, Number(value.trim())));
    }
  };

  const getRangeError = (dimension: ViewportDimension) => {
    const limits = getViewportDimensionLimits(dimension);
    return intl.formatMessage(
      { id: "browser.responsive.dimensionRangeError" },
      { max: String(limits.max), min: String(limits.min) },
    );
  };

  // The default is just a shortcut for width and height input: the same callback is submitted as Enter, and the human display preference is also written; the zoom level is not changed.
  // Select does not trigger onValueChange when the selected preset is selected again, and no additional deduplication is required.
  const selectPreset = (value: string) => {
    const preset = BROWSER_VIEWPORT_PRESETS.find((candidate) => candidate.id === value);
    if (!preset) return;
    setDraftInvalid("width", false);
    setDraftInvalid("height", false);
    onViewportSizeChange({ width: preset.width, height: preset.height });
  };

  const handleDimensionKeyDown = (
    dimension: ViewportDimension,
    event: KeyboardEvent<HTMLInputElement>,
  ) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitDraft(dimension);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      resetDraft(dimension);
      event.currentTarget.blur();
    }
  };

  return (
    <div
      className={
        embedded
          ? "flex min-w-0 flex-wrap items-center justify-center gap-1"
          : "flex h-8 shrink-0 items-center justify-center-safe gap-1 overflow-x-auto border-y border-border bg-background px-2"
      }
      data-testid={TID_BROWSER_RESPONSIVE_TOOLBAR}
    >
      <Select value={matchViewportPreset(viewportSize)} onValueChange={selectPreset}>
        <SelectTrigger
          aria-label={intl.formatMessage({ id: "browser.responsive.preset" })}
          className="min-w-20 shrink-0 font-medium"
          data-testid={TID_BROWSER_RESPONSIVE_PRESET_SELECT}
          size="default"
          variant="ghost"
        >
          <SelectValue />
        </SelectTrigger>
        {/* Same as the "More" menu: close the exit animation without playing, and click the drop-down button immediately after selecting the preset to open it (EmbeddedBrowserPaneParts). */}
        <SelectContent align="start" className="data-closed:animate-none!">
          {BROWSER_VIEWPORT_PRESETS.map((preset) => (
            <SelectItem
              data-testid={`${TID_BROWSER_RESPONSIVE_PRESET_OPTION}-${preset.id}`}
              key={preset.id}
              value={preset.id}
            >
              {intl.formatMessage({ id: `browser.responsive.preset.${preset.id}` })}
            </SelectItem>
          ))}
          {/* "Custom" is only used to display the current width and height, does not match any preset, and is not selectable. */}
          <SelectItem className="hidden" disabled value={CUSTOM_PRESET_VALUE}>
            {intl.formatMessage({ id: "browser.responsive.preset.custom" })}
          </SelectItem>
        </SelectContent>
      </Select>
      {/* TooltipContent is attached to the body through Portal; the trigger of the invisible tab is display:none,
          Leaving it open will cause the overlay to get the 0×0 anchor point and leak to the upper left corner of the window. Only displayed when the current view is visible. */}
      <Tooltip open={isVisible && invalidDrafts.width}>
        <TooltipTrigger asChild>
          <Input
            aria-invalid={invalidDrafts.width || undefined}
            aria-label={intl.formatMessage({ id: "browser.responsive.width" })}
            className="h-7 w-14 shrink-0 border-transparent bg-transparent px-1 text-center font-sans text-ui-base font-medium tabular-nums hover:border-transparent hover:bg-hover focus-visible:border-input-border-focused focus-visible:bg-input-focused aria-invalid:hover:border-destructive aria-invalid:focus-visible:border-destructive"
            data-testid={TID_BROWSER_RESPONSIVE_WIDTH_INPUT}
            inputMode="numeric"
            max={BROWSER_VIEWPORT_LIMITS.maxWidth}
            min={BROWSER_VIEWPORT_LIMITS.minWidth}
            onBlur={() => commitDraft("width")}
            onChange={(event) => handleDraftChange("width", event.target.value)}
            onKeyDown={(event) => handleDimensionKeyDown("width", event)}
            size="sm"
            spellCheck={false}
            value={widthDraft}
          />
        </TooltipTrigger>
        <TooltipContent
          align="center"
          className="border-destructive bg-popover text-destructive"
          side="bottom"
          sideOffset={4}
        >
          {getRangeError("width")}
        </TooltipContent>
      </Tooltip>
      {invalidDrafts.width ? (
        <span className="sr-only" role="alert">
          {getRangeError("width")}
        </span>
      ) : null}
      <span aria-hidden="true" className="shrink-0 text-ui-base text-foreground-subtle">
        ×
      </span>
      <Tooltip open={isVisible && invalidDrafts.height}>
        <TooltipTrigger asChild>
          <Input
            aria-invalid={invalidDrafts.height || undefined}
            aria-label={intl.formatMessage({ id: "browser.responsive.height" })}
            className="h-7 w-14 shrink-0 border-transparent bg-transparent px-1 text-center font-sans text-ui-base font-medium tabular-nums hover:border-transparent hover:bg-hover focus-visible:border-input-border-focused focus-visible:bg-input-focused aria-invalid:hover:border-destructive aria-invalid:focus-visible:border-destructive"
            data-testid={TID_BROWSER_RESPONSIVE_HEIGHT_INPUT}
            inputMode="numeric"
            max={BROWSER_VIEWPORT_LIMITS.maxHeight}
            min={BROWSER_VIEWPORT_LIMITS.minHeight}
            onBlur={() => commitDraft("height")}
            onChange={(event) => handleDraftChange("height", event.target.value)}
            onKeyDown={(event) => handleDimensionKeyDown("height", event)}
            size="sm"
            spellCheck={false}
            value={heightDraft}
          />
        </TooltipTrigger>
        <TooltipContent
          align="center"
          className="border-destructive bg-popover text-destructive"
          side="bottom"
          sideOffset={4}
        >
          {getRangeError("height")}
        </TooltipContent>
      </Tooltip>
      {invalidDrafts.height ? (
        <span className="sr-only" role="alert">
          {getRangeError("height")}
        </span>
      ) : null}
      <Select value={zoom} onValueChange={(value) => onZoomChange(value as BrowserViewportZoom)}>
        <SelectTrigger
          aria-label={intl.formatMessage({ id: "browser.responsive.zoom" })}
          className="min-w-24 shrink-0 font-medium tabular-nums"
          data-testid={TID_BROWSER_RESPONSIVE_ZOOM_SELECT}
          size="default"
          variant="ghost"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end">
          {BROWSER_VIEWPORT_ZOOM_OPTIONS.map((option) => (
            <SelectItem
              data-testid={`${TID_BROWSER_RESPONSIVE_ZOOM_OPTION}-${option}`}
              key={option}
              value={option}
            >
              {option === "fit"
                ? intl.formatMessage({ id: "browser.responsive.fitToWindow" })
                : `${option}%`}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
