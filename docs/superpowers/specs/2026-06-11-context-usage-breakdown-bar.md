# Context Usage Breakdown Bar

## Background

Context usage bullet windows are currently showing only the total used / size and CAC. Agent It's already there. `context_usage_snapshot` The debugging logs provide the number of context characters by source, but the UI link does not receive the source data and the user is unable to view directly after each round of requests to what is the main content of the context.

## Objective

- Repeats the constext used progress bar in the counter usage bullet window, dividing the used portion by source.
- Proportion of use of sources `chars` Calculates that only the percentage is displayed, and no specific characters or token numbers are shown.
- Source at least covers: Messages, Systems program, Others, Skills, Tool program, Systems tools, MCP tools; Of which either corresponds to anent's internal `meta_user_context`, avoid exposing the incomprehensible concept of "meta user" in UI.
- Fields must be optional. The old agent, old snapshot or no breakdown request continues to display only the current total and CLA.
- Desktopend `desktop-continuous` & With Cellular `web-remote-replayable` Only the same usage payload, do not change snapshot, sstream, queue, own or restore semantics.

## Data stream

1. Agent Runtime generates contact usage snapshot based on actual requests before the main model request.
2. From snapshot `categories` Middle `{ source, chars }`, filter illegal or 0 values as `contextUsageBreakdown` Put it in `ModelComplete` payload.
3. App/service Compatible laminates. `contextUsageBreakdown` Map to the old name name `usage_update.breakdown`.
4. UI store, runtime snapshot and replay protection keeps the option field.
5. `ChatContextUsage` Use it. `breakdown[].chars / sum(chars)` Calculates the width of the segment and the percentage of legend and allocates colours in percentage reduction order: the higher the percentage, the deeper the colour.
6. Final or restored snapshot if only `used/size/cache` # And there's no breakdown # `used/size` Consistent with current live usage, UI must keep live `usage_update.breakdown`, avoid snapshot alignment after tab_complete and erase the scale bar.

## UI Rules

- The use of the use of law in Header has been severed in part directly into the source segment, and no additional second-scale bars have been drawn in body.
- Sub-sub-sections use the contact breakdown-specific blue steps token, close to the reference UI low-saturated blues, and do not revert to the global usage cart; Colours are distributed according to current order, with the largest percentage being the deepest.
- Legend uses a tight line layout to support Chinese English and mobile Web width, without display char/token Original quantity.
- When there is no breakdown or total number of characters 0, the header progress bar retreats back to the normal monochrome used fill, without prejudice to compression buttons and cache hits.
- Cache hit rate maintains the current display logic.

## Non-target

- Do not modify the token source and calculation for contact window used / size.
- Do not expose all details of tools/skills in debugging logs to UI.
- Adds no sorting semantics for desktop business Queue or mobile phone.

## Relation to Context

Sub-paragraph `{source, chars}` Yes. [Context Composition](../../../apps/pixcode-cli/docs/design/v2/model/context-composition.md) A rough projection of the subcategory, both of which are derived from the same breakdown.

- 7 in line format `source` The value remains unchanged. The subcategories (alarm, page tool, delayed loading tool, compressed summary) appear only in the result of a query made up of Context, projecting the seven values by the table in §3.1 of that text.
- After the omission is corrected, the alarm (environment, mode, sub-agent list, etc.) is included in " Other " (other)`meta_user_context`) The delayed loading tool is counted only by name and description. The number of subparagraphs would be more accurate and the legend and colour rules would remain unchanged.
