# Session-Side Cron Interval Tasks (`intervalUnit` / `interval`)

## Goals

When a chat session uses `CronCreate` or `CronUpdate` to create or modify an "every N minutes / hours / days / weeks / months / years" task, it keeps the same scheduling semantics as the scheduled-task UI's "custom repeat":

- Units support `minute`, `hourly`, `daily`, `weekly`, `monthly`, and `yearly`.
- `interval` must be an **integer from 1–200**; `0`, negative numbers, decimals, and values greater than `200` must be rejected at the contract, protocol, and service boundaries.
- Real repeat semantics are governed by the persisted `scheduleRule`; `cronExpr` is retained only as a legal compatibility expression and cannot change the real frequency because of cron field step limits.
- The return values of `CronList`, `CronCreate`, and `CronUpdate` must carry back `scheduleRule`, so the session card can display the real frequency rather than misreading the compatibility cron as "hourly".

The UI custom repeat's input range and semantics are the source of truth for this feature: `docs/ui/scheduled-tasks-main-view.md`.

## Root Cause

Standard five-field cron has step limits per field: 59 for minutes, 24 for hours, 31 for days, and 12 for months. Therefore the following expressions are invalid:

- Every 61 minutes: `*/61 * * * *`
- Every 31 hours: `49 */31 * * *`
- Every 32 days: `0 9 */32 * *`
- Every 13 months: `0 9 15 */13 *`

If an over-limit interval is written directly into cron, the service layer rejects the task during `isValidCronExpr` validation; if it is silently changed to a per-minute/per-hour cron, the task frequency is wrongly changed.

## Controlled Input Model

The Cron tool retains `cron` and adds a pair of optional fields:

```ts
intervalUnit: "minute" | "hourly" | "daily" | "weekly" | "monthly" | "yearly";
interval: 1..200;
```

`intervalUnit + interval` expresses the UI's "custom repeat" semantics; the model must not submit the internal `scheduleRule` directly.

### Usage Rules

1. When the user expresses "every N units", the tool must submit **both** interval fields, even if `N` happens to be expressible by cron (for example every 20 hours). This is so that, like the UI custom repeat, it advances by `scheduleRule.anchorAt` rather than degrading to wall-clock cron.
2. `cron` is still required, used to specify the time, weekday, day of month, or month in the compatibility expression; it must be a legal five-field cron and serves only as the display/compatibility carrier for `scheduleRule`.
3. The carrier cannot be used together with the one-time relative delays `delayMinutes` / `relativeDelayMinutes`.
4. The carrier may be combined with the existing `recurring` / `maxRuns`; it only defines "how the next run is computed", and finite run counts remain controlled by the existing lifecycle rules.
5. Ordinary cron without a carrier keeps the old semantics, avoiding changes to existing absolute-date, weekday, or calendar-type tasks.

### Legal Compatibility Cron

The server executes the real interval from `scheduleRule`; the caller only needs to provide a legal cron without out-of-range steps:

| Real semantics                     | carrier         | Legal compatibility cron example |
| ---------------------------------- | --------------- | -------------------------------- |
| Every 200 minutes                  | `minute`, `200` | `* * * * *`                      |
| Minute 49 of every 31 hours        | `hourly`, `31`  | `49 * * * *`                     |
| 09:00 every 40 days                | `daily`, `40`   | `0 9 * * *`                      |
| 09:00 on Mon/Wed/Fri every 8 weeks | `weekly`, `8`   | `0 9 * * 1,3,5`                  |
| 09:00 on the 15th every 13 months  | `monthly`, `13` | `0 9 15 * *`                     |
| 09:00 on June 15 every 2 years     | `yearly`, `2`   | `0 9 15 6 *`                     |

## Data Flow

```text
CronCreate / CronUpdate
  { cron, intervalUnit, interval }
             |
             v
contract + protocol
  pair + 1..200 + recurrence invariant validation
             |
             v
Host AutomationService
  buildIntervalScheduleRule(intervalUnit, interval, cronExpr, Date.now())
             |
             +--> scheduleRule       (authoritative real schedule)
             +--> cronExpr           (legal compatibility/display)
             |
             v
computeScheduleRuleNextRunAt(scheduleRule)
             |
             v
Persist / return scheduleRule
             |
             v
Session card describeAutomationCardSchedule
  Prefer scheduleRule, display the real "every N units"
```

## Multi-End and Old Host Boundaries

This feature only extends the existing app ↔ agent automation protocol; the session message paths for desktop continuous and mobile remote replayable do not change. Remote workspaces still handle requests through their existing host attachment.

When an old Host's strict schema does not recognize the new fields, it must not degrade to creating the task as ordinary cron, because that would wrongly write real frequencies such as 31 hours or 40 days as hourly/daily. Such requests must fail with an explicit prompt that the Host does not support the interval carrier; old CronCreate/CronUpdate calls without a carrier remain compatible.

## Verification Requirements

1. Contract / protocol: `1` and `200` are legal; `0`, `201`, decimals, a missing paired field, and mixing with a relative delay are all illegal; finite-run tasks may carry a carrier.
2. Both Create and Update must cover the complete contract → port → protocol → Host → service pass-through path.
3. Cover at least `61/200` minutes, `25/200` hours, `32/200` days, `13/200` months, and `2/200` years; all compatibility crons must pass cron validation, and the next execution time must be computed from the real `scheduleRule`.
4. Create / Update / List outputs can all return `scheduleRule`, and the session creation success card displays the real frequency.
5. Regress the UI custom repeat's `1–200` constraint and the compatibility cron when cron field limits are exceeded.
