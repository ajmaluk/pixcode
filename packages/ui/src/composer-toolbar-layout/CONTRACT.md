# Composer toolbar layout

Register the layout responsibilities of existing `useComposerToolbarFit` and `fitComposerToolbar`, retaining the original entry and implementation.

- Only reads toolbar DOM dimensions and updates compact display properties; does not hold model selection, permissions, or session state.
- React hook manages size and content observers uniformly and cleans them up when uninstalled; measuring copies does not change the actual control interaction.
- The normal entrance and merged model entrance follow their respective shrinking orders; desktop and narrow screen share the same layout function.
- Press `data-composer-collapse-priority` to collapse the gears, which are `extension`, `0`, `1`, `2`, `3`: the expansion slot `composer.status` (`extension`) is first collapsed to leave only the icon, followed by the text Computer, mode, Plan and think (docs/plugins/extension-host.md §6).
- `iconOnly` (single-line input box, Side Pane full view floating window): the toolbar width changes with the content, there is no measurable available width; no measurement, no cloning, the last level is received directly in the same shrinking order. After closing, return to normal measurement and restore to actual width.
- The original layout and contract single test has been retired. The public layout entrance and each stall must be covered by browser or desktop acceptance, and the old single test cannot be used as current evidence.
