# packages/ui lucide Uniquewidth

`packages/ui` Directly from `lucide-react` Import icons and use the official root in application `LucideProvider` Harmonizes the default line width.

Current default:

- `DEFAULT_LUCIDE_STROKE_WIDTH = 1.5`

Have agreed:

- `packages/ui/src/Root.tsx` It's for use. `LucideProvider` Injecting the default value, keeping the whole UI line coarsely aligned.
- Individual icons can continue to be visible if they have special visual needs `strokeWidth` Overwrites the default value.
- When adding an icon, start directly from `lucide-react` Imports, no longer maintaining the icons in the item for forwarding envelopes.
- Custom window icon in `components/icons/windowIcons.ts` It's official. `createLucideIcon` Create, inherit `currentColor` and global line width; Maximize/restate the supply of graphics SVG path, does not contain a white base plate.
- Window icons use 24x24 viewBox, the graphics are collected within 5-19 coordinates; Revert the front level of the icon to `(5, 9)` 10x10 rounded rectangle of the starting point. Button sizes do not adjust to the graphic path.
