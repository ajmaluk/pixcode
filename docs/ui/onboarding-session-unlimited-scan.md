# Onboarding Session Unlimited Scan

## Background

Sets the Data Migration Wizard in the Page 'Guidance ' to scan the original Claude Code session. The previous session stage was provided only `30`,`50`,`100` Three returns of quantity options; The bottom scan service is already offline. `limit` , and then return all candidates.

## Behaviour

- Onboarding session step returns down to show:
  - `30`
  - `50`
  - `100`
  - `no limit`
- Selection `no limit` When, UI disapprove `scanImportableClaudeSessions` Import `limit`.
- Service level continues to scan, filter and press according to current logic `updatedAt` (a) Rewinding order; Only positive numbers. `limit` The results will be cut off only at the time.

## Boundary

- This change only affects the session scanning options for the onboarding data migration wizard.
- The current maximum 500 interaction is maintained for the digital input of the migration page, which is set independently.
- Do not change import logic, workspace filter, time horizon filter or desktop/web Support for borders.
