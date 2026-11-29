# PixCode Themes

## Objective

Add `pixcode-light` and `pixcode-dark` Two brand themes that take over the user-visible Light Theme / Dark Theme. Default `light` / `dark` CSS The variable remains as the bottom fallback, but the theme menu no longer exposes the original light / dark entrance.

## Achieved

- `Theme` Keep the list of items. `light` / `dark` As an old preference compatible value, actual permanence and application will be standardized to `pixcode-light` / `pixcode-dark`.
- `resolveTheme()` Will `pixcode-light` In the light branch, will `pixcode-dark` In the dark mode boundary of the headbar, code preview and moving end remote control, continue to be used.
- `system` It'll be applied to the system's bright and dark preferences. `pixcode-light` or `pixcode-dark`, does not return to default CSS Theme.
- `styles.css` Medium `.theme-pixcode-light` / `.theme-pixcode-dark` Use PixCode Semantic token map to existing project `--color-*` Semantic variable, the component layer does not depend directly on the Primitive colour grade.
- Desktop, Web Screen Bootstream, process monitoring page and remote theme menu for mobile phones PixCode Themes portal, avoiding header retreat or non-optional entrances.

## Token Map

- `bg/page` -> `--color-background`
- `bg/bg` -> `--color-card`,`--color-popover`,`--color-input`,`--color-input-focused`
- `bg/surface` -> `--color-panel`
- `bg/overlay` -> `--color-background-win-alt` and is derived from 60% transparency `--color-background-alt`
- `text/primary` -> `--color-foreground`
- `text/secondary` -> `--color-foreground-subtle`
- `text/tertiary` -> `--color-foreground-subtlest`
- `border/default` -> `--color-border`
- `interactive/bg/primary/default` -> `--color-brand`,`--color-primary`
- `border/strong` -> `--color-input-border-focused`
- `accent/blue/default` - > Blue emphasis type support variable.

PixCode dark application root foreground color used in the current shell reference class `#ffffff`, instead of continuing to export token near white `#f8f8f8`.
