# Settings Usage Stats

Set page to add `Usage` Partition, to display local session snapshots of rough usage statistics.

## Data sources

- add a host side `usage-stats` RPC Service, unified scan `~/.pixcode/v2/sessions/**` Take a picture.
- UI, don't read disks directly, just pass. `useUsageStats()` Reassigned services
- Read side back when old historical data does not have usage field `message.content + thought` Number of characters, and `task.meta.model`

## Estimated calibration

- Estimated token Unanimously Press `Number of characters ÷ 3`, number in. `ESTIMATED_TOKEN_CHAR_DIVISOR`
- The new message will be added to the long term:
  - `message.model`
  - `message.characterCount`
- The original number of characters is saved instead of the direct token to recalculate the historical data when adjusting the division

## Current Presentation

- Regional round corners: use of overview indicator cards, daily Token trends, model distribution, Coding Plan The size card and shared empty state are used in a uniform manner `rounded-xl`, maintain visual alignment of key statistical modules
- Token activities: Independent provision of three ranges per day, week, cumulative; Daily displays, weekly aggregates, cumulatively, as token as of the week. Toggle the use of Hooks toggle the same pill tabs, size-to-number task tabs (outside) `h-7`, trigger `h-6`,`text-ui-sm`); Grid fixed display of the latest 52 natural weeks, first line fixed on Sunday, 52 columns used `minmax(0, 1fr)` Equal packaging without horizontal scrolling, cross-bars with sub-spaces `gap-0.5`; The base month anchor is set at the week of 1 day of the month, showing only the last 12 valid months at most, with the additional start-up period remaining grided but text empty, so the current annual cycle is shown as last September to August, followed by a natural year; Highlighted whole column, tooltip anchor column, weekly and cumulative hover at all times; Tooltip uses two-line structure, first line shows date/week range, second line shows number of Tokens and message wheels, container uses `rounded-xl`
- Daily Token trend map: the default display is close to 7 days, toggle approximately 30 days; (a) Displays the estimated token fold after continuously filling the blank date; (a) X-axis date scales are crossed by recharts at all platforms and widths over the overlapping scales by the actual drawing width, keeping the first and end dates in place of fixed steps in days or switch rules by platform or breakpoint; Y-axis caps are calculated on the basis of the actual demonstration of the model folding single point peak, not using all model aggregates on the same date, and not counting unshowed models to avoid the compression of the non-cackling folding lines in the total range; Top Total and Each Model The values are used locally in compact Token units (in Chinese/billions of dollars, English) K/M/B, and with `tokens`) avoid the model detail showing long, naked numbers without a scalding frame; The Tooltip numbers are aligned in broad fonts, such as fonts. `tokens` / `tokens/s` Units using UI Sans and weakened text colours cannot inherit `font-mono`; Tabs below time range uses the pill style to align sizes with task tabs (outside) `h-7`, trigger `h-6`,`text-ui-sm`)
- Coding Plan System Health: Fixed display of the average Decode speed of the Max & Pro / Lite peak period of nearly 7 days, no time-scale screening, no request for or release of 30 days of health data; On the right side of the title, mark "nearly 7 days" with a read-only file.
- Coding Plan (a) Volume trends: use of columnized maps in a uniform manner for nearly 7 / 30 days and model / tool dimensions; Both old and new data show specifics. Model / Tool tick list, select a maximum of 3 items at the same time and keep at least 1 item. Token for Models at top Total, Model Check options, Tooltip Total and Tooltip should be included in all entries `tokens` Units; The score mode is the localized "sum / credits" unit in the above-mentioned four-part zone; Numbers are kept in equal width fonts, using UI Sans in units. Tools call times do not add Token or points. The old version uses column charts for data containing only Token / call times, and does not revert to the reverse line; Scores / Switching with a volume indicator only when the score data is available. The circuit chart is used only for fixing the system health below for a period of approximately 7 days.
- Model volume maps: estimation of token by model aggregation, showing the share in pie maps; When more than 6 partitions are merged into " Other Models ", with coloured trend maps `--color-usage-chart-*` token; Cellular end maintains 224px graphic height and vertically organized, with desktop graphic area half equal to the fine section, graphic heights up to 256px, maximum width 288px, and centered vertically relative to the right side of the fine whole body, making the ring map more fully available and without unlimited enlargement with the wide screen
- Summary indicators: token, number of sessions, active days, most commonly used models, longest sessions, number of consecutive active days
