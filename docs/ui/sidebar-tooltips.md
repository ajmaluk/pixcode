# Suspend hint for leftbar

## Behaviour

Left-hand items/task navigation, grouping and time lines, bottom accounts/sets/mobile remote control entrances, as well as tips on the upper left sidebar and task navigation tool areas, appear after the mouse has been stopped continuously **300 ms**.

```text
Move in trigger → Radix timer 300ms → show prompt
       └─ Move out early → Cancel
Toggle trigger → retime 300ms (no skip delay)
```

- Share by Sidebar Provider Configure Delays, `skipDelayDuration=0` And a strict delay strategy. (a) The use of an independent Radix timer for every hint within the strict limits to avoid the delay in sharing a fast open state in moving the subdirector; Do not add a hint to the sidebar Provider. Timing, moving cancellations and keyboards to use Radix without adding business timers.
- The normal tip shows only the indication that exiting the trigger is closed, that the suspension corridor that crosses the tip is not enabled, that the float does not stop the mouse event, and that the old tip does not block the new tip of the adjacent button; Interactive remote details are still used for the old HoverCard.
- Line "More / Show File Tree / New Job ", Partition and Grouping Operations, Task Operations and Status, Workflow Information, Bottom Entry, File Tree buttons in the Sidebar, and Git state all inherit the same policy. Grouping task lines cannot be separated without a zero delay Provider Cover it.
- The new project button for the project partition is supplemented by the new task button for the task partition, which reproduces the existing internationalization and accessibility names.
- Sidebar Original `title` Indications to share tooltips, including group names, draft names/catalogues, old project descriptions, home-only Workspace, file path in the sidebar, more/empty search of the file tree, account information and reasons for the menu. Retains the trigger size, drag, click and keyboard behavior.
- Remote project details. HoverCard has used 300 ms to continue; The closure delay will interact with the reproduction in the details.
- Normal task title has been suspended in 1 second and no title has been added; Click on the menu, Popover, Dialog to open at the same time. Use the old policy for tips outside the sidebar.
- The mouse over delay does not change the keyboard focus hint or touch screen click behaviour. Desktop and mobile phone sharing components, in English, Chinese, English PixCode Light / Dark applies.

## Authentication

- SBT01: Briefly crossed not present; (a) Be present after the stay; Each time the adjacent button waits again; Move out to cancel.
- SBT02: Three buttons for line lines, new buttons for project/task partition, search/screening and bottom entry file correct, click to continue the original operation.
- SBT03(2026-10-18 user confirmation): left grouping in rows/operations and remote details follows 300 ms; The file tree that has been moved to the right label uses a native title to validate the tip and more, refresh, empty the search operation, and does not require Radix to delay the hint.
- SBT04 Desktop/cell phone layout, Chinese English and deep-seated themes; Touch screen clicks do not have to wait for tooltip to keep keyboard availability.

Browser candidate to mount real production components and inject service data; Desktop candidate for full application portal. Candidatures maintained manual-review/pending, does not replace remote transmission or primary multiplatform validation with browser packages.

2026-10-18 SBT03 Details: More menus, file lines and clean buttons on the right keep original `title`; Refresh buttons to continue `ControlHintTooltip`, validates the hint content and refreshs the operation, and does not apply the left-side 300ms lower boundary.
