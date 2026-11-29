# Coding Plan Plan Card Renew Time

## Background

Model Settings Coding Plan The purchaser plan card will show 5h, 1w, MCP Three of the remaining cards, but not each barrel. renew/reset Time. Sidebar's "residual level" panel has passed. `UsageQuotaLimit.nextResetTime` The display of the same type of time resulted in the same amount of information not being consistent at the two entry calibres.

## Objective

- Coding Plan 5h, 1w, MCP The remaining card needs to be displayed for a new time.
- Renew time is displayed on the right side of the remaining percentage and in the same line as the percentage, avoiding adding an additional line of information below the progress bar.
- Time-source use correspondence `UsageQuotaLimit.nextResetTime`, does not extrapolate from the time of renewal or expiry of the subscription.
- Format to reuse the balance of sidebar:
  - 5h Usage dateTime, only the time is shown today, otherwise the date and time of the month is shown.
  - 1w use date.
  - MCP Use date.
- Not returned `nextResetTime` Or when the time is illegal, do not show the renew time to take the place.

## Non-target

- Do not change the field structure of the navigation side status card.
- Do Not Change Plan Model balance card.
- Do not add a service end or protocol field.

## Receiving and Inspection

- Purchased Plan For more details, 5h, 1w, MCP There's three of them. `nextResetTime` Shows the corresponding renew time.
- Renew time is on the right side of the percentage; A small screen or a long language environment allows a break within the same flex line, without the cards being untried.
- The presentation format corresponds to the remaining amount of sidebar.
- `pnpm typecheck` and `pnpm lint` Pass.
