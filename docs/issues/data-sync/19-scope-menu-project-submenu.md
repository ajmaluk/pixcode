# 19: Scop menu items are included in the submenu for each device

Status: done

**Parent:** [Data Synchronization: Push the in-house configuration to remote devices](../../remote/data-sync.md)

**Revises:** [15: Spope Menu by Device](15-scope-menu-by-device.md) Menu Structure

**Problem:** The ticket No. 15 flattens the "user" of each device and all items in a list, with this machine grouping at the top. With more than 40 of its own (actually measured) items, the "user" of remote devices is placed behind dozens of items, and the switch is rolled out for a long time. The project name shows only the end of the directory, and the same long name cannot be distinguished from the same name after the cut.

**What to build:** The first tier lists only "user" and one "project" entry by device. The item is placed in the device ' s submenu.

```text
[This machine · User ▾]
 ┌──────────────────────┐
 │ This unit │
 │ ● User ✓ │
 │ ▸ Item 42 › │──┐ Submenu (independent floating layer, rounded-lg)
 │ ──────────────────── │  │ ┌──────────────────────────┐
 │ linux-amd64-dev │ └▶│ 🔍 Search project │ ← Only displays if there are more than 8 projects
 │ ○ User │ │ ○ z-code workspace │ ← The project with the same name displays the upper-level directory on the right
 │ ▸ Project 5 › │ │ ○ z-code worktrees │
 └──────────────────────┘    │ ○ ai-switcher            │
                             └──────────────────────────┘
When an item is selected, the "Item" row of the device displays "Project Name ✓", and the trigger displays "Equipment·Project Name".
```

- The length of the first layer is related only to the number of equipment. Cut to the "user" of a device: open the menu, click once.
- Select item: Open menu Suspend or click on the item of the device.
- The same structure is used for the page-level menus and the menus in the forms; The menu in the form still lists only the devices in which it is located.
- The prototype (one-time, unbanked) compares the two options: to break down two " scopes " of " equipment " (one additional control, two times for cross-equipment selection projects) and this option. Users selected the programme (2026-10-19).

## Acceptance criteria

- [x] (a) A heading for each device in the first tier, followed by the entry for " Users" (sometimes) and "Projects" (when the device has items); No more flattening items. Offline equipment is still not listed.
- [x] On the right side of the "Project" entrance, the number of items is shown. When an item of the device is selected, it is changed to show the project name and cross-reference.
- [x] The submenu lists all items of the device, which can be scrolled; Shows a search box at the top of a project for more than 8 times, filters by project name and path (without case-sensitive) and shows empty status when no match is made.
- [x] Items with the same name in the same device, with a top directory name shown on the right; Shows the full path for each item.
- [x] Trigger, default selection, fail-closed The rules for the 15th, offline, backside, etc. remain unchanged.
- [x] Desktop, Web use the same structure as the cell phone, without changing components by breakpoint (`DESIGN.md`「Responsive Behavior」); The position of the submenu is handled by the collision avoidance of the lower drop-down component. Web and cell phone remote devices do not have a "user" and only show the "project" entrance.
- [x] The submenu is a stand-alone float: the shell `rounded-lg`options `rounded-md`(`DESIGN.md`「Menus and selection overlays」).
- [x] Full English and Chinese; Readable on a shallow theme.
- [x] The test is completed and the code is changed.

## Verification

- Single measure (%1)`packages/ui/test/pluginScopeMenuDevices.test.ts`: first tier structure, number of items and selected items, sub-menu item list, search threshold and filter, empty status, parent directory of items with the same name, internal menu.
- E2E: all examples of using the Spope option are replaced by "item" submenu (shared helper) that opens the device first; DSYNC-15-01 The menu structure of the project is confirmed by a change in the promissory note.

## Comments

- 2026-10-19 Implementation: narrow window submenu on both sides `w-64`, the minimum width should not exceed the available width (continuation) `ModelConfigSelect` It's in writing. 480 px (the minimum width of the desktop) The current submenu is on the right, approximately 140 px wide; The current submenu, which is less than the smallest width of the desktop (which is possible only at Web), becomes narrow and the item name is identified by the full path of the suspension.
