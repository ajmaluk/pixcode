# Settings Page Narrow-Screen Web Layout

## Background

Mobile remote control (`/remote`) and mobile browsers are about 375–430px wide. The settings page layout was originally designed for desktop:

- Below `max-lg`, the left navigation collapses into a 68px icon rail, permanently occupying content width.
- The `SettingsRow` default layout is fixed as "text column + 192px control column", leaving the text column only about 60px, so titles and descriptions are squeezed to 2–3 characters per line.
- The model settings provider title row is fixed at `h-8`, and after the connection-method dropdown wraps it covers the card below (the same happens in narrow desktop windows); the page-header action group is pushed by the description into misaligned wrapping.
- The usage statistics trend chart forces every date tick to display, so 7 dates overlap at mobile widths and in narrow desktop windows.

## Effective Scope: `compact-web`

Narrow-screen styles are uniformly attached to the `compact-web` variant in `packages/ui/src/styles.css`, with both conditions satisfied:

1. Viewport width `< 40rem` (640px).
2. The root node has none of `platform-mac-desktop` / `platform-windows-desktop` / `platform-linux-desktop` (set by the desktop renderer at startup).

The desktop minimum window width is 480px, and using `max-sm` alone would change the narrow desktop window layout, so the platform condition is required. Desktop at any width and wide-screen Web (≥ 640px) layouts are unchanged (except the "all-platform fixes" below).

`compact-web` is used only in CSS; do not copy its criteria into JS. JS layout parameters that need to vary with width should instead be adapted by components based on their actual size.

## Behavior (only `compact-web`)

| Area                                                                | Behavior                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Settings navigation (`SettingsPage`)                                | The page becomes two stacked rows: the top is a horizontally scrolling navigation bar with a back button on the left followed by "icon + text" section buttons, groups separated by vertical dividers; the content below fills the width. When switching sections, if the navigation bar overflows horizontally, scroll the current section into the visible area |
| Settings row (`SettingsRow` default layout)                         | A wrapping flex: the text column is at least 10rem and preferentially fills the remaining space; switches and short buttons sit on the right of the same row when they fit, while dropdowns and long buttons wrap below the text, right-aligned, with width not exceeding the card. The `wide` layout keeps the original `sm` single-column stacking              |
| Resource page-header action group (`SettingsResourceHeaderActions`) | Stays on one line without being compressed, with the description text wrapping on the left                                                                                                                                                                                                                                                                        |

Only presentation is adjusted; controls, order, and interactions do not change.

## All-Platform Fixes

The following two places also break in narrow desktop windows (about 480–600px) for platform-independent reasons, so they are not attached to `compact-web` and take effect uniformly on all platforms and widths:

| Area                                                       | Behavior                                                                                                                                                                                                |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model settings provider title row (`ProviderFamilyHeader`) | Minimum height 32px; when content wraps it expands to fit the content, and the connection-method dropdown does not cover the card below; without wrapping it remains 32px                               |
| Usage statistics trend chart X axis                        | Recharts skips overlapping ticks based on the actual plot width, keeping the first and last dates (see [Usage stats spec](ui/settings-usage-stats.md)); the wide-screen 30-day view can show more ticks |

## Acceptance

- Open the settings page in Web at a 390px viewport: the top navigation scrolls horizontally; the titles and descriptions of "General", "Appearance", and "Browser Control" wrap at normal line width; the model settings connection method does not overlap the card below; trend chart dates do not overlap.
- At a 480px viewport with `platform-mac-desktop` added to the root node (simulating the desktop minimum window): still the left 68px icon rail and "text column + 192px control column"; the model settings connection method does not overlap the card below; trend chart dates do not overlap.
- Wide-screen Web at 1280px: except for the tick count in the trend chart 30-day view, the layout is identical to before the change.
- Check both dark and light themes.
