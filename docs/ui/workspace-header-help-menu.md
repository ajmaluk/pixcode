# Workspace Header Help Menu

Workspace The header action area provides a light help menu on the left side of the terminal button as a fixed entry point for users to obtain support, feedback and documentation in the main working area.

## Layout

- Complete existing task Workspace In Header, the help button is on the left side of Terminal toggle, and the editor switch, Terminal, Sidepane belongs to the same header action group.
- New Task Draft is incomplete Workspace Header, but the top right corner still provides the same help button.
- Buttons with icon button styles, keep `icon-md` Dimensions and `ghost` Visual, avoid crowding in the workspace title.
- Remote cell phone narrowscreen reuse `simplifyForNarrowRemote`, hide help buttons and Terminal buttons, and avoid overcrowding of the remote control title bar.
- The new task draft at the Windows / Linux desktop end has a self-drawn window control button at the top right corner, and the help button must avoid minimizing, maximizing and closing the area through the right security space.

## Menu Item

The menu is divided into two groups, without group headings being shown, and only the desktop end is separated by a line between the two groups.

Group I, from top to bottom:

1. Product document: Open `https://pixcode.uthakkan.in/docs`.
2. User community: Let's go `IPlatformService.openCommunity()`.
3. Problem report: Open internal feedback form, maintain `type=bug`,`module=other`,`includeLogs=true` And screenshot behavior.
4. Demand for products: open independent demand bullet windows, maintain `type=feature`,`includeLogs=false`.

Group 2 is shown only at the desktop end, from top to bottom: export logs, copying devices MID, Resource Manager, Check Updates, PixCode. Copy Devices MID Read `IPlatformService.getDeviceId()` Current device identification and standard clipboard API Writing text; Shows localized hints for success or failure. Check that updates only show that dynamic files are kept and disabled; Preview hides. About always being the last one.

Export Log Reuse `titleBar.menu.help.exportLogs` Documentation and `createHelpMenuActionHandlers().exportLogs`♪ By the way ♪ `IPlatformService.exportLogs()` The same main process export function that is used to call the system menu. Follows the behaviour of the exported toast, failure hint and, upon completion, locate the log package in the system file browser, and does not add export realization. Web (with remote control of mobile phones) does not have local export capability, and only group 1 is retained without rendering the log or redundant separation line.

"Reproduction equipment MID"Shows only on the desktop end. It re-enforces the stability of the renderer. MID, do not read the telemetry file, do not add IPC And it doesn't make any difference. macOS, Windows and Linux's path to realization.

```text
Question mark menu → Share export action / toast → IPlatformService.exportLogs() → IPC ─┐
System Menu → DesktopCommandIds.ExportLogs ─────────────────────────────┤
                                                                  ↓
                                                    main exportLogs → log package / system location
```

Updates the state link: Main updater (only owner) Platform snapshot/ status event menu presentation; Click on the existing desktop command main updater. Real-time events take precedence over earlier snapshots and no response is applied after unmounting.

Receiving and Inspection: A shared question mark menu for desktop task pages, drafts and settings can open windows, and in Chinese and English, show " About PixCode" / "About PixCode"; Web doesn't show up at the wrong entrance.

Export acceptance: the component sheet covers desktop entry, shared action and Web hide; `help-menu-about.test.ts` ...................................................................................... ZIP The system is also requested to locate, close the export instructions upon completion, and continue to verify the menu order and access. System positioning calls in quarantine. E2E This was intercepted and the actual archives are still in effect.

Copy acceptance: component sheet coverage successfully, clipboard failure and Web hide; Desktop E2E Actual click English "Copy data" MID, read and check current renderer injections from the Electron system clipboard MID.

2026-10-09 Validation: macOS arm64 Preview E2E 4/4 Adopted in English PixCode Light, Chinese PixCode The Dark screenshot has been checked; Helps to configure the order of use of the local folder, waiting for the order to be asserted after the dynamic entry is loaded. Relevant single measurements 34/34, typecheck, E2E typecheck, lint, structure and format checks passed; Lint has 68 warnings for non-current changes. Not Run Windows/Linux Liver, mobile browser and project identity E2E. Run records:`packages/desktop/.e2e-artifacts/desktop-e2e-20261009043852849-p29715-f22a05c87493b116/summary.json`.

All visible files must go i18n; menu entry uses the lucide icon and does not encode Chinese into the component.

## Blast windows for the product.

- No returns on generic issues are used to avoid bug semantic interference with users, such as screenshots, logs, problem descriptions, etc.
- The bullet window contains a guide book, a mandatory "demand description" and "expected solutions", and optional contact details.
- Red to fill title `*` Retaliation using the same marking component as the problem, used `aria-hidden`, avoid reading screens to read decoration symbols into the title.
- Two required input frames passed `required`,`aria-required` and localize the syntax of the name expression field, without relying on the reading of an asterisk.
- FB-REQ-A11Y-01:`feedback-upload-privacy.test.ts` The true help menu covers the medium English, narrow windows, deep and shallow themes, checking that two asterisks are visible and hidden from assistive technologies, and that empty forms are prohibited from being submitted; Do not submit a real demand worksheet.
- "Replace content" at the bottom, to the left; The word "cancellation" and the word "submission requirement" are on the right side of the bottom.
- Both mandatory fields are covered before submission is permitted.
- Organize two fields into a structured Markdown profile and create them by feedbackback service `feature` Type of work list.
