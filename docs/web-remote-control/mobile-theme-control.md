# Cellular Remote Control Theme Control

The mobile phone was used in two separate sections:

1. 2D connection is not added `theme` query parameters to avoid continuing the desktop theme with the mobile phone end entering the link for the first time.
2. Cellular Port `/remote` When it was first opened, if this machine was not available, `localStorage["pixcode-theme"]`, Default will be used `pixcode-dark` As an initial theme; This post is part of our special coverage Global Voices 2011.

This ensures that the next two ends do not affect each other: the end-to-end theme of the mobile phone is changed to the local memory of the mobile browser and the desktop-to-end theme is changed to the local storage of the desktop renderer.

A cell phone end job with a desktop sidebar, with the theme entry at the bottom of the sidebar setting the theme submenu; Chat Top Bar Right Rendering `WebRemoteControlThemeMenu`. Both use the same set of options: exposure only `system`,`pixcode-dark`,`pixcode-light`, where `pixcode-dark` / `pixcode-light` Shows the difference between Dark Theme / Light Theme.

## Browser Surface Sync

The mobile phone is running remotely on a normal browser page, and the theme switch cannot change the React subtree alone. Web portal must synchronize the same type of browser surface with the following:

- `html`,`body` and `#root` Use the current theme `--color-background`, cannot inherit the transparent roots required for Electron vibrancy.
- `color-scheme` Declares the bright and dark colours used on the current page to allow the original control and browser default colours to be used in the same scheme.
- `meta[name="theme-color"]` Use the page background colour of the current theme to support the standard browser colouring its own interface.

This sync is the browser capacity boundary, not by Safari, Chrome, Firefox or a specific system version branch. First Load by `index.html` (a) Be done on the basis of local preferences for mobile phones before the business bookle is implemented; Run-time switch and sum `system` The system theme change of the mode continues to be shared `applyTheme()` Use the same list theye to update. Disktop Electron does not declare browser surface opt-in, keep the transparent roots and original window vibrancy.

```text
localStorage / system preference
              |
              v
       resolved light/dark
              |
      +-------+-------------------+
      |                           |
      v                           v
React theme classes       browser theme surface (Web only)
dark / theme-zai-*        root background + color-scheme + theme-color
```
