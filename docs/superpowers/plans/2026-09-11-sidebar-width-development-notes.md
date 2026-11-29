# Sidebar "Show More" flashing repair record

Corresponding spec: `docs/superpowers/specs/2026-09-11-project-sidebar-width-stability.md`.

## Facts that do not match expectations

- Added `grid gap-3` when restoring old partitions, but did not constrain the minimum width of implicit columns. The normal block layout of the old code does not have this behavior. The scrolling copy of TaskTitleOverflowText therefore affects the width of the parent column, forming a layout feedback of "overflow → add copy → stretch → no overflow → delete copy".
- Native renderer In the comparison with 0 mouse movements, the container width is always 586px, but the button width alternates between 637.695px and 1237.492px, and the number of title copies changes between 0/2. After temporarily applying a single column constraint, the button stabilizes at 570px; it reappears after restoring it to its original state. There are no task row collections or database changes involved here.
- The original UI return covers empty projects and a small number of tasks, without using long titles to trigger Grid intrinsic sizing; this time, the 25+25 long and short titles isolated from HOME are returned with real Electron paging. The synthetic task index only serves layout, does not create real CLI history, and does not trigger provider requests.
- After opening DevTools during operation, agent-browser will select a new DevTools target each time it passes `--cdp`; subsequent empty sidebar results are invalid. Instead, fix the CDP page by the PixCode title and localhost URL and then compare it. The target switch is not misjudged as product uninstallation.

## verify

Before fix pending E2E failed in partition width assertion: overflow 686.015625px (tolerance 1px). The implementation only adds `grid-cols-1` and Chinese reason comments, and does not modify the title measurement, paging status or data layer.

Rebuild after fix running: `desktop-e2e-20260911045425289-p13513-f9e2908aae9f6465` passed. There are four groups of two themes × normal/240px partitions, each group has 146 samples. There is no horizontal overflow, the button width jumps to 0, and the maximum centering error is 0.00390625px; both partitions are successfully paginated from 20→25. 12 related single tests, root typecheck, typecheck:e2e, fixture check, lint (48 items with warning / 0 error) passed; architecture baseline/new/violations are all 0. The mobile phone uses the same container CSS. This round only verifies the narrow container layout and does not claim end-to-end process coverage of the mobile phone relay.

The code includes E2E, with 151 new lines added and 1 line deleted, resulting in a net increase of 150 lines; production changes only include a single column of constraints and reason comments. The project/task data owner, sync link or database has not been changed.
