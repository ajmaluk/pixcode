# Chat Context Usage Refresh Action

## Scope

The operation slot on the right side of the Coding Plan remaining quota header in the Composer context hover panel is used to enter usage details.

## Behavior

- When a remote quota refresh is in progress, the operation slot hides the "More/Details" button and displays a loading icon.
- When refresh ends from loading with no error, the operation slot displays a green success check for 1 second.
- After the success check automatically disappears, the "More/Details" button is restored.
- Quota details can still continue to be displayed when a cached snapshot exists; this change only affects the header operation slot.
- When there is cached quota and an update fails, it does not occupy the content area: the cached quota bar is retained, and only a warning-colored info icon is displayed next to "More", with a tooltip indicating the failure reason.
- When there is no displayable quota, an info notice is used: information icon on the left, user copy in the middle, and a refresh icon button on the right.
- Failure prompts do not display provider/raw error (for example, timeout code), avoiding directly exposing background refresh details in the hover panel.

## Implementation Notes

- State is encapsulated in `CodingPlanUsageHeaderAction`, avoiding continuing to pile refresh completion feedback logic into the context panel aggregation file.
- Cached error prompts are carried by `CodingPlanUsageHeaderAction`; the no-cache/unavailable empty state is encapsulated in `CodingPlanUsageNotice`.
- A `silent` access refresh keeps `entitlement.loading=false` when a cached snapshot already exists, avoiding cached content flashing back to checking; therefore the refresh icon triggered by hover is tracked by `ChatContextUsage` through the `onAccess` promise and then passed in through `refreshing`.
