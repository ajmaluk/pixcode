# 12 — Sidebar, Session Head and Menu

Status: done

** Father specification:** [Remote connection interaction and visual experience optimization](./01-remote-connection-ux-optimization.md)

** Blocked in:** [03 — Remote connection demonstration models, 5 states and terms](./03-presentation-model-states-and-glossary.md),[06 - Interactive prototypes and reviews](./06-interaction-prototype-review.md)

** Conduct to be delivered:**

- ** Project line**:
  - Change to a single-line layout: a status icon bit, project name, device name.
  - Status icons in four forms: individual circles, broken clouds, clouds `!` Yunka. `✕`.
  - (a) The name of the device is in a minor text colour and limits the width; When the device is not online, this position is changed to display a short status text.
  - Remove the i icon, the repeat circle and the permanent reconnection button; End-of-line operations only occur when suspension or keyboard focus occurs.
- **Detail card**:
  - Click on the device label to pop up immediately; Suspended about 400 ms after eject.
  - Displays the device, connection, path, status and cause.
  - The operation provided: connect or disconnect, edit the connection, manage it in settings (jump to settings page and locate the card on this device).
- ** "Project +" menu**: "Open remote items" to list devices. Direct access of online devices to selected directories; Offline devices are connected before choosing a directory. The last item of the menu is "New remote connection..."
- ** Head of session**: Permanent display device name and status icon.
- **Other location**:
  - Enter the item toggle menu in the box to display the device name.
  - The device label on the task line, which is consistent with the styles in all views.

This is the section on the head of the sidebar, the details card, and the corresponding parent's specification.

Scope:

- **Detailed card layout amendments**:
  - The partition line is full of card width.
  - Status label right aligned.
  - Do not block in-line operations and timebars.
  - Type labels are in normal case.
- **Other rehabilitation**:
  - The project menu does not remain after it is closed.
  - The name and path in the head-suspending hint of the session are the same as the sidebar.
  - Only online devices connected to the device, which have not yet opened the project, also appear in the list of "open remote items".

** Prototype evaluation findings**[\* The present report is being issued without formal editing.](./06-interaction-prototype-review.md#comments)): The interface is implemented according to the prototype adopted by the review, and the following points are based on 06.

- The details card anchors the whole line, pops up from the right side of the sidebar and does not block the end of the line.
- The device status label is written as the " state ", the " cause phrase ", for example, " connecting. auto-recovering 2/3 ", which no longer collages directly.
- The project line uses the short restoration file "Auto-recovered 2/3" and the full sentence is only given in detail in Kari.
- Connection description using normal case, e.g. `Docker · …` No more output `DOCKER`.

Acceptance and acceptance criteria:

- [x] When the sidebar defaults 264 px, the project name is significantly more visible than the frame, which is confirmed by cross-references.
- [x] 5 Project rows in each state are identical to the prototype: the component test asserted icons and short-state text are derived from the presentation model and are accompanied by a screenshot.
- [x] The details card is tested for late ejection, operations, jump and position to the settings page; "Managing in settings" for E2E Overwrite.
- [x] The "Opening a Remote Project" menu lists the devices, and online devices that are connected but not open are included.
- [x] Both the header of the session and the project switch menu display the device name, and the items with the same name on the different devices can be separated.
- [x] The style of the task line label is the same in all task views.
- [x] The screenshot covers light and dark themes, Chinese and English, and 900px wide windows.
- [x] Update navigation specifications and synchronize them E2E Use example directories.
- [x] `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`\* The present document was not edited before being sent to the United Nations translation services. E2E After all is adopted, be submitted locally.

## Validation records (2026-09-29)

- (a) The project line uses a single status icon, a limited width device name/model short; The details are shared in a 400 ms hover/click float, editing, equipment disconnection, original directory connection and setting card positioning are used to re-establish the existing access. The session and remote draft header, the project switch menu and the task tag are synchronized.
- The two-axis normative/demand review was adopted. The multiple-line preferences identified by the review, the draft head gap, positioning intent to duplicate consumption and focus take-over timers have been repaired and returned. Real. E2E Revert and repair the problem of the Radix automatic anchor covering virtual anchor points to ensure that the right side of the line remains after returning to the project page.
- Five-state real components and start HEAD Line components are compared in rows: 264 px Chinese project names online 101 ##105 px, restored 64 ##125 px, offline 126 -3154 px, need to be processed 116 ##144 px, failed 12 ##144 px; The screenshot covers the Chinese, English, Deep, 1400/9000px, 8 copies of which are located in `packages/desktop/.e2e-artifacts/rdux12-visual`. Temporary visual entrance cleared, not submitted.
- Real. SSH E2E `conversation-session-remote-sidebar-menus` Pass, run. `desktop-e2e-20260928191550395-p40953-3f34da887a24cf8d`. Covers the projectless online device entry directory, header device name, editing connection, managing location, disconnection and re-connection of the original directory, menus closed without tooltip; A total of 16 online/offline screenshots of CE/Since 1400/9000px have been applied, with the assertion that the details are on the right side of the line. New examples to maintain pending, fixture validation; Sync catalog, coverage matrix, server execution queue.
- Final UI directed regression 66 passes; Twenty-one items were adopted following amendments to the two old acceptances (registers of remote spec queues, draft head static assertions). Cell phones are used only for single-scale regression and do not perform real-time visual verification; Queue full of Linux.
- `pnpm typecheck`Desktop E2E Type check,`pnpm lint`(64 stock warnings, 0 errors), `pnpm architecture:check --changed`(0 violations) Passed.
- Full measurement completed (%)`PIXCODE_TEST_POOL=forks`, 2 workers: 2,034 files / 18,741 adopted, 2 documents / 14 skipped under the established conditions; Two failures were the above-mentioned remote inventory registration and the old draft source code assertion, which were repaired and validated by 21 targeted regressions. There were no eventual failures. This machine is high and has triggered memory pressure and interrupted, and ultimately completes the full amount using the warehouse-supported isolated mode of operation.
