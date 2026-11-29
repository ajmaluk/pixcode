# Side Pane Tab Overview Entry Position

## Background

The Side pane tab already has an overview entry to search for the current open tab and the recently closed tab. The entrance was originally in the right-hand tool area of the tab, with the icons for the search class icon and the visual level of the " Add Tab " button not close enough to the tab navigation itself.

## Objective

- Moves the tab overview entrance to the left of side pare tabs, making it the front entrance to the tab navigation.
- Replace the entry icon with the `ChevronsDownIcon`, which indicates the semantic " Expand/See the label list ".
- Keep the original search, switch, close, and resume the recent closure of tab.
- Tabs displays gradients on the lateral spills only on the side where the current scroll position continues.

## Non-target

- Do not change the data structure for side pare tab.
- Do not change the location and options for the new tab menu.
- Do not change the semantic of the moving side pane.

## Authentication

- Type check passed by TypeScript.
- It's through.
- The entrance is still in use. `sidePane.tabOverview` / `sidePane.searchTabs` I'll be back in a few days.
