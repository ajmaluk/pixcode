# Coding Plan Usage Layout

## Background

Usage Set Pages Coding Plan Panel will show 5 hours, week and week. MCP Three card scale cards. The main card item shows the percentage of the remaining amount and the replacement time, not the total amount, so the title and the name of the card need to clearly express the semantic meaning of the "residual" or line type.

The same page will show you. Model Time series for Usage and Tool Usage. `today / 7d / 30d` Impacting trends in these two groups of uses only, should not be visualized `Quota Remaining` Otherwise, the user would have mistakenly assumed that the transition time frame would also filter the remaining amount.

## Specifications

- Model Provider 5 hours, weekly, tool call and PixCode MCP Subheading lines are used uniformly `min-h-6`(Minimum 24px, with large fonts rising with content), with text, reset entry and the information info icons in vertical centres; Desktops and mobile phones share this height.
- Coding Plan Show the main title of the "residual amount" above the quota card group with a quantum panel and show the current Coding in the same title line Plan provider.
- The title book must be internationalized and not directly coded into components.
- `Quota Remaining` and `Usage Trends` Use ratio Model A stronger title level for Usage / Tool Usage.
- The name of the quota card indicates the residual amount period or type of amount: 5 hours, weekly, tool call.
- The quota card continues to display the remaining percentages and replacement time by maintaining the same data source and calculation logic.
- Model Usage and Tool Usage are classified as one. `Usage Trends` Area.
- `today / 7d / 30d` And refresh buttons `Usage Trends` Title row, which indicates that they control trend data.
- The top no longer presents the supplier area separately; Provider name or more provider toggle entry to `Quota Remaining` heading row.
- `Quota Remaining` Prefer to entitlement quota snapshot, not dependent `Usage Trends` Range snapshot.
- Open `Settings -> Usage -> Coding Plan` , the page needs to proactively correct the current situation quota of the program; The same page trend data continue to be requested when the page is mounted.
- `Usage Trends` Refresh button for title line needs to also update trend data and current profileQuta to avoid next chart updating `Quota Remaining` Photo by Flickr user @Abdama.org
- Same provider Switch `today / 7d / 30d` , and avoid flashing pages.
- The desktop end can continue to be displayed in multiple columns; The narrow screen needs to be automatically reduced to a single column to avoid three cards being crowded on the Web side of the phone.

## Receiving and Inspection

- If you have any quota cards to display, the remaining main title and current provider are shown above the card group.
- Without the quota cards, the entire quota area is still unsold.
- Model display above Usage and Tool Usage `Usage Trends` Main title.
- Switch `today / 7d / 30d` The control is located in `Usage Trends` Title line, not top page provider row.
- Switch `today / 7d / 30d` I won't. `Quota Remaining` Area clears or blinks.
- Entering Plan After the Usage page, `Quota Remaining` It's going around the sharing. TTL One correction; After clicking on the refreshing button, `Quota Remaining` Updates with trend maps.
- The English and Chinese interfaces show the corresponding order of magnitude, and the food package is monthly. MCP Tool-level uniform display as " Tool Call / Tool Calls ", no longer used MCP Amount / MCP quota"; Independent official Server MCP The number of days continues to be displayed."PixCode MCP".
- Usage stats and Model Provider From the menu card. `PixCode MCP` displays the information icon after the title; Reuse when hovering or keyboard focus `ControlHintTooltip` and `sidebar.usage.plan.pixcodeMcpDescription` to ensure that the amount description of the input box is consistent.
