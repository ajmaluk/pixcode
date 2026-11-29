# 15: Spope Menu by Device

Status: done

> Menu Structure Already By [19: Scop menu items are included in the submenu for each device](19-scope-menu-project-submenu.md) Revision: First floor no longer flattens the project. The lower draft is kept as the current structure of the promissory note.

**Parent:** [Data Synchronization: Push the in-house configuration to remote devices](../../remote/data-sync.md)

**What to build:** All configuration settings (plugins, etc.) using shared Spope menus MCP, skills, sub-intellectual bodies, commands, hooks) were grouped by equipment:

- This is a "user" and "homeline" project, which are listed below. Each of the on-line remote devices is named under the heading of the device, and the items of the device are listed below.
- The trigger displays "Equipment #User" or "Equip # Project" and is also named (e.g. "House # User") and the user always knows which device it is changing.
- If you do not open a remote item, you can also edit the user-level configuration of the remote device directly.
- When you open settings, the user of the current workspace device is selected by default.

This also eliminates the problem of inconsistencies between the current pages of User scope: sub-intelligence fixer, commands, hooks, skills, MCP Follow the current workspace.

The page on memory visits is outside the scope of this ballot and remains unchanged for the current period.

**Blocked by:** [14: The old sync entry is unified with the old bullet window](14-route-legacy-sync-entries.md)

```text
[Ubuntu Server · User ▾]
 ┌──────────────────────┐
 │ This unit │
 │ ○ User │
 │  ○ z-code             │
 │ ──────────────────── │
 │ Ubuntu Server         │
 │  ● user   ← remote ~/.pixcode,through source-settings attachment
 │  ○ api-service        │
 │ ──────────────────── │
 │ Ubuntu 24.04 (WSL) │
 │ ○ User │
 └──────────────────────┘
Offline devices are not listed
```

## Acceptance criteria

- [x] The menu structure follows the draft design: the device title, the paved "user" and the line of separation between the project and the device; This post is part of our special coverage Syria Protests 2011. Offline equipment is not listed.
- [x] Data from the configuration directory table of contents, press hostId Grouping; The name of the device is taken from the record of the source source equipment. Do not add directory fact sources.
- [x] The "user" of the remote device passed through the device. source-settings Attachment reading and writing, does not require opening items; The remote-end project follows the existing configuration of dedicated services.
- [x] Default selection rule: Local tab is "Home to User" and remote tab is "The Device to User". This rule is applied uniformly on all pages, eliminating the special treatment of the sub-smart page "User Fixed-Booker".
- [x] The trigger displays "Equipment user" or "Equipment item" and the name of the device is in front; This machine displays "Homeline User" or "Homeline Project". Separator Use `DESIGN.md` .
- [x] Memory viewing page unchanged: the memory catalogue that is still only on-line is not grouped by device.
- [x] After the selected device has been offline, the reading and writing of the page has failed and is prompted. fail-closed) does not return to the machine or display a written old snapshot; The results of the late arrival fall only to the original target.
- [x] Skills, MCP, the synchronous button for the plugin settings page is changed to: the "user" of an online remote device is selected to show the click on the data synchronizing window of the device and position it to the corresponding classification.
- [x] Cell phones and Web can't ask for this. source-settings Attachment, keep the existing platform door closed.
- [x] Revision SSH A table of attribution for the set-up page in the remote state authoritative boundary document, the User scope rule for the specification of the sub-intellectual set-up page, and the description of "others using their respective scope" in R3 master specification § 8.2.
- [x] Full English and Chinese; Readable on a shallow theme.
- [x] The test is completed and the code is changed.

## Verification

- Single measure: Group structure, offline device filtering, default selection rules, trigger file sequence (including "%1 user "), remote "user" source-settings Service, offline fail-closed, the conditions for displaying the sync button.
- Seam 3: Open sub-intelligence settings at remote tab with the default "The Device User" selection; New sub-intellectual body with the assertion to write to a remote end; After cutting to "this machine, the user" to claim to be written on it, Select the "user" of the remote device from the local tab and edit the command to assert that it is written to the remote.
