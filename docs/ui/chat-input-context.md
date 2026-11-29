# Chat Input Context

> ** Current status**: This document has been calibrated on V4 connection. Context from V4 conversion snapshot, no longer read runtime/store.

## Objective

Change the context of the chat input bar from static text to AI Statements `Context` compound component.

## Current Achieved

- `packages/ui/src/v4/composer/V4ComposerToolbar.tsx`
  - Put the snapshot. `usage.contextWindow.usedTokens` / `maxTokens` / Cache / breakdown to the input bar display model
  - Reuse `packages/ui/src/chat-input-toolbar/contextUsage.tsx` It's... `ChatContextUsage`
  - Repeat loaded account files Plan entitlement, do not repeat Quota requests in the context menu
  - Coding Plan `Usage Remaining` Repeated paid coding Plan It's... entitlement/state Parsing tool, but display entry only on input boxes context and Usage pages
  - Footer Badge and input boxConding Plan Use the same set of instructions provider/apiKey Fingerprint cache and alignment of paid plan query parameters to avoid the split of the same amount into two caches
  - Use `ContextTrigger` As Context Entry
  - Use `ContextContentBody` Show context window occupancy, breakdown, carche hit rate, and Coding Plan `Usage Remaining`
  - cache hit rate only when the cumulative hit rate of the main wheel is more than 78%; Values below 78% are not shown in the compact constext panel
  - Enter the coding in the frame Plan Rendering with a Quantity, no repeat sidebar menu panel UI
- `packages/ui/src/components/ai-elements/context.tsx`
  - Increase of 0 ceiling protection to avoid invalid percentage of progress
  - Change to following current locale format percentage, compact number and currency
- `packages/ui/src/CodingPlanUsageRemainingPanel.tsx`
  - Load the remaining number row display for Usage/Input box resetContext toggle with provider
  - Export entitlement/state Parsing tool for input boxes context reuse data syntax
  - Entering Coding in the box context menu Plan Three-scale progress bars using blue, green, purple in order, i.e. `--color-usage-chart-1` / `--color-usage-chart-2` / `--color-usage-chart-3`
  - Entering Coding in the box context menu Plan Line progress with Settings Page Plan Tighten height, use `h-1.5`
  - Entering Coding in the box context menu Plan Progress bar text up and down: subtle label, `percent · reset`, of which a percentage is used on a mono, time is used on a replacement `text-ui-xs` Do not use mono
  - Entering Coding in the box context menu Plan (a) The amount of the amount used to adapt to the number of columns according to the actual amount shown: 1 shows 1 column, 2 shows 2 columns and 3 shows 3 columns; Maintain a compact structure at the top and bottom of the table of progress in a single internal bar
  - Entering Coding in the box context menu Plan Block follows body inner margins, no longer using the fouter outer extension and upper border partition
  - Entering Coding in the box context menu Plan Reuse Title `Context window` A compact title style, no longer using an independent header partition
  - Enter the status of the box context Plan `Today's balance` Rendering independently, not using settings page `StartPlanBalanceCard` or Coding Plan Panel components; Layout Reference Plan Tight title, meter and separative rhythm
  - Enter the status of the box context Plan `Today's balance` Only the current model belongs to the Star Plan Presentation on provider, title-right `Upgrade` Buttons corresponded straight to stat Plan Upgrade the package portal for provider
  - Enter the status of the box context Plan `Upgrade` Button Reference Settings Page Plan Upgrade button: use gradient round capsule styles for activity discounts and display discounts
  - Enter the status of the box context Plan `Today's balance` Shows the remaining percentage, renew time and progress bar, where the renew time priority comes from `subscription.details[0].renewTime` Use the balance item in the back. `nextResetTime`; Show only the time today in the format of `99% · 23:02`, not display date and time today, formatted as `99% · Jun 15 23:02`; Do not display used, surplus or volume files, progress bar high `h-1.5` Keep the progress bar on track. `success` Green
  - Enter the status of the box context Plan The balance corresponds to the number of models actually displayed from the column: 1 shows 1 column, 2 shows 2 columns and 3 shows 3 columns; Maintains a compact structure of models within a single bar, label, remaining percentages, top-down progress bar
  - `Context windows` and `Coding Plan` Two section titles used uniformly `text-ui-base`
  - `Context windows` Used / total for locally compact token units in the right-hand summary of the title; Upper case in English `K` / `M` / `B` In Chinese `Ten thousand` / `100 million`
  - `Context windows` Progress Color Scale Plan Blue `--color-usage-chart-1` Thread down as a baseline in proportional order
  - Entering Coding in the box context menu Plan Details entry as link style `More` Text with right arrow
  - Entering Coding in the box context menu Plan `More` Closes the context panel when entering, then opens the details of the usage, avoiding the remaining floats after jumping
  - Entering Coding in the box context menu Plan Only the front is shown. `Context windows` Show the upper dividing line and top spacing only when using a quantum block
  - Coding Plan When available replacement opportunities arise, re-use the subtext trigger item `ControlHintTooltip` and its default asfset, and enable the envelope `standalone` Provider Borders in support of independence SSR/Test rendering; Tooltip immediately and permanently displays the gift icons with `{count} reset amount`; This window closes its first alarm after the user hash, Focus or tab opens the context panel; Operations only controls presentation and content, not directly combining bottom
  - At the earliest possible end of the same opportunity, in the last 3 minutes, Tooltip will be permanently present again to display the alarm icon and real time countdown `Reset credit expiration {time}`; If the first reminder has not been collected, switch to the last reminder
  - The gift icon uses the theme semantic success colour, and the closing alarm clock uses the theme semantic warning colour; Countdown in the interim case `{time}` Use Fixed `h-3.5`(14px),`text-ui-xs px-1.5`, Light Warning Background, Warning Text and `tabular-nums` , and then click on the pill style; The alarm clock continues to swing around and around. `prefers-reduced-motion` (b) Depression; The same opportunity will not be repeated after the last reminder has been examined and will be withdrawn as soon as the opportunity has lapsed, the amount has expired or expired
  - Context round trigger buttons are independent expressions of the current state of opportunity: there is a valid opportunity and only the future for a period of more than 3 minutes is used for the next 3 minutes, with no increase in the state background, to switch to a light warning background and warning foreground; User closes the tooltip without clearing the button state color, the opportunity is disabled or the default color is restored after expiry
  - Context triggers Tooltip also displays only one state, with priority given to "replacement/replacement" > > < < last chance > > >; Tooltip only warns that the replacement is still done in the context panel
  - Round-off buttons are available on the right side of the first and last chance tooltip; Close only to mark the current stage read, without opening the contact panel, without affecting the opportunity itself; Readed state shared by the current renderer window, therefore toggle the remounting of a session or session component, same `sourceKey + earliestExpiresAt` The same stage of opportunity will not be repeated; The state is open and the window is closed, and the new expiry date is still reminded by the new opportunity; Button Reuse Sharing `Button` It's... `icon-xs` Size and Overwrite to `rounded-full`, no negative margin, use `Close reminder` / `Dismiss reminder` Accessibility labels
  - Keep the alarm and the file in the interim alarm. `gap-1.5`, the countdown file team and the off button is used `gap-0`, avoid an extra gap on the right
  - Take the opportunity to remind content to follow the Tooltip `text-ui-sm` (a) The symbol; Because the circle closed button fixed to `20px`, Call Tooltip `bg-background py-0.5 pr-0.5`, align the whole size with the model Tooltip and use the background colour of the page
- `packages/ui/src/i18n/locales/en-US.ts`
- `packages/ui/src/i18n/locales/zh-CN.ts`
  - Adds notes from the overcard.

## Result

- Keep a simple constext entry at the bottom of the input bar
- The user can see a more complete context explanation and the current Coding Plan Remaining amount
- Component form and `elements.ai-sdk` Context documents are consistent
