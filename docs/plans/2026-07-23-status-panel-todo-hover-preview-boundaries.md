# Status Panel Todo Hover Preview Boundaries

## Feature Summary

| Field                 | Value                                                                                          |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| Change                | Change Todo hidden grouping from panel clicks to a leftHoverCard preview                       |
| User-visible surfaces | V4 Status Panel "N completed / pending n" entry                                                |
| Existing reference    | Goal iteration Todo hover preview:`028be830cd` to `ff372381e1`                                 |
| State owner           | renderer-local HoverCard open state; Todo snapshot is still provided by plan model authorities |
| Out of scope          | Todo sorting, three focus windows, protocols, session/store Enduring                           |

## Clarification Log

| Round | Question                                             | User answer                  | Boundary fixed                                                                                                            |
| ----- | ---------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 1     | Whether to continue clicking and expand in the panel | No, show on left after hover | No more details coming in, Stus. Panel Document Stream                                                                    |
| 2     | Visual and interactive reference                     | Goal its cover card          | Re-use the HoverCard delay, direction, spacing, size and rolling contract                                                 |
| 3     | Completion                                           | Finish with Goal             | Specification, realization, testing, running-time evidence and submission are incorporated into acceptance and inspection |

## Boundary Decisions

| Boundary        | Decision                                                                                                                                                                            | Includes                            | Excludes                                                    |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------- |
| Desktop Pointer | Over / Focus Open, close after leaving triggers and cards                                                                                                                           | The entrance to the card will pass. | Insert Details in Panel                                     |
| No over input   | Click entry to open the same HoverCard                                                                                                                                              | Web, touch screen, keyboard         | New Mobile-Pilot UI                                         |
| Placement       | `left + start + 4px`, give it to Radix Collision if it's not available.                                                                                                             | Goal Card Same Location             | Fixed Screen Coordinates                                    |
| Contents        | (a) A pre/back-position drum with a single row of up to two lines for the original display window; Use "completed/to be processed" only in barrel purity and "front/back" in mixing | Scroll inside the card              | Model Interrupted, reordered or misstated by position drums |
| snapshot        | id / Contact / status close old cards and recalculate groups after changes                                                                                                          | Render key                          | Endurance Open Status                                       |

## State And Event Flow

```text
plan snapshot
    |
    +--> getStatusPanelTodoFocusWindow()
            |
            +--> focusItems ----------> Status Panel fixed three items
            |
            +--> completed/waiting ---> HoverCard trigger
                                            |
                           hover/focus/click
                                            v
                                      Preview card on left
                                      (independent scrolling)

snapshot signature changes
    --> PlanStatusItems remount
    --> HoverCard open state reset
```

## Accepted Cases

| Case ID | Setup                                                                     | Action                       | Assertions                                                                                                          | Evidence                     |
| ------- | ------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| THP01   | Only hidden items in front of windows                                     | Over / focus upper entrance  | Show complete grouping completed on the left side, with no change in panel height and three windows                 | component + CDP              |
| THP02   | Hide items behind windows only                                            | Over / focus lower entrance  | Show full-to-process group on the left, with scrollable content                                                     | component + CDP              |
| THP03   | There are hidden items around and any position drums contain mixed status | Over two entrances in a row. | At the same time, a maximum of one corresponding preview and no clustering; Mixed drums using neutral position case | component + CDP              |
| THP04   | No over input                                                             | Click entry and external     | Click to open the same preview, not in the panel; Close after loss of focus                                         | component + mobile follow-up |
| THP05   | Preview opened                                                            | Todo snapshot update         | Old preview closed, entry and content rerun with a new snapshot                                                     | component key + CDP          |

## Pruning

- `desktop-continuous` and `web-remote-replayable` Only share the renderer projection, without expanding the protocol status group.
- They / locale is guaranteed by HoverCard, semantic colour and the existing i18n text, and is not listed in full.
- Workspace education, provider, runtime state does not affect pure renderer-derived previews.
