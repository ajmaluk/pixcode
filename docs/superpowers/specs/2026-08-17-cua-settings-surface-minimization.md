# CUA Set face-down (helper state and experimental switch downline)

- Date: 2026-08-17
- Status: Achieved (MR) z-code#2068 Match #
- Scope: Only CUA Relevant aspects; No touch. CUA Setup with other functions

## Background

2026-08-15 Helper Example Separatism Design (pixcode-cua `docs/refactor-port-specs/CUA-HELPER-INSTANCE-ISOLATION-PLAN.md` Step 7 (controller status/take over/ stop exposing to permission services and render two UIs on the desktop:

1. Sets the Input controlr line of the page "Computer Control" partition (owner badge) + Take control/Stop buttons;
2. Workspace Title Bar `CuaControllerStatusControl` Permanent status capsule.

In addition, the settings page introduced three Helper-start switches (in thousands of years)Agent pointer feedback / Picture-in-Picture / Background mode). Product evaluation concluded that these aspects are redundant -

- Helper's state of operation has no operational value to the user (authorities guide the self-contained line, failure self-healing re-entry chain);
- Controller case is a secure arbitration mechanism on the side of Helper, which is self-executing and does not require manual action by the user take/stop;
- Agent Pointer feedback and painting will be ready by default, and there is no need for users to turn off their product scenes;
- Background mode(AX-only, no focus) does not correspond to the current interactive model and is no longer available.

## Targeted behaviour

### Set Page(s)macOS / Windows Unanimously Consistency)

The computer control section is reserved only for:

1. Total Switches pixcode-cua Plugin inablement, link MCP + skill);
2. macOS Accessibility / Screen Recoding Two Permission Lines (with Helper restart at Grant Guide, Stale) + Restart PixCode Bottom - Follow the current chain of recovery, not affected by the change).

If not authorized, the order of operation on the right of the permission line is fixed as `[Open… button] [status badge]`; Buttons belong to the same control area and no longer place the Open button in the detail area below the line. /Salé's Helper/PixCode Restarting the restoration operation is still in the detail area, but does not repeat the Open button. This wide constrol layout is used only for the Command Use permission line: the wide screen uses 280px operating column, the button and the state are not changed; The narrow screen is changed to a single column, and the entire control section moves to the bottom of the description. Other `SettingsRow` Continues to use the 192px operating column. Open operation reuse MCP "Open the authorization" button visual: `link` Size, Blue Link State, ExternalLink icon, small screens only keep icons but continue through `aria-label` / `title` Exposure complete operational name.

Removed rows: Helper run-state lines (version/path/ Running badge/ restart icon), Input controll line, Agent I'm sorry, I'm sorry. Picture-in-Picture All right, Background Mode line.

### Title Bar

Remove `CuaControllerStatusControl` ♪ And the rest of it ♪ `WorkspaceHeader` / `WorkspaceHeaderActionSection` It's... `showCuaControllerStatus` Connect. No more title bar CUA Status.

### Run-time default (no longer fit)

| Capacity                            | Before                               | Now.                                                   |
| ----------------------------------- | ------------------------------------ | ------------------------------------------------------ |
| Agent pointer overlay(ghost cursor) | `cuaGhostCursorEnabled` Default Open | Regular program fixture true                           |
| Picture-in-Picture Floating Windows | `cuaPipMode` Default Open            | Regular program fixture true                           |
| Background Mode (no focus)          | `cuaBackgroundMode` Default level    | Remove (host no longer transfers this start parameter) |

### Settings Storage

`AppSettings.cuaGhostCursorEnabled` / `cuaPipMode` / `cuaBackgroundMode` Three Keys From `packages/shared/src/protocol.ts` and `validationAppSettings.ts`(full + Patch schema) delete. The old key in the inventory user configuration is automatically ignored by the zod strip syntax and does not migrate.

## Border (unequivocal)

- **controller base **pixcode-cua The user-level case arbitration on the side of Helper (multi-exemplary coexistence, downer only with side effects and overlay) is a security mechanism, and this time only the manual UI of the bottom desktop.
- ** desktop comproller facade retired**: producer 0.5.7 has been `ICuaPermissionService` Delete `takeController/stopController/getHelperStatus`, z-code Sync to delete zero call realization. raw broker controller protocol, lease/admission With Helper's internal visible takeover safety machinery is not affected.
- Permissions to lead (onboarding, authorized return recovery, stale authentication, restart) PixCode (b) Be consistent with behaviour; `restartHelper` / `getStatus` Service level remains the same.

## List of impacts

- UI:`packages/ui/src/CuaControllerStatusControl.tsx`(deleted), `WorkspaceHeader*.tsx/shared.ts` Get on the line. `settings/ComputerUseSection.tsx`(Deleting + Deleting helper heartbeat quiz), i18n `settings.computerUse.controller*/pipMode*/backgroundMode*/ ghostCursor*/helper{Label,Running,NotRunning}` Keys zh/en Synchronising deletes.
- Protocol/check: `AppSettings` Three key deletes.
- Servicers: producer program fix cursor/PiP=true,`node.ts` No more perjury dynamics. Delete dsktop consulter/ command facade, and keep raw breaker limiter secure borders.
- Test: Delete `cuaControllerStatusControl.test.ts`; Rewrite `computerUseWindowsSettings.test.ts`(Accusations of a retreat) `computerUseNoAutoPermissionModal.test.ts`,`workspaceHeader.test.ts`, `appSettings.test.ts`;`cuaGhostCursorSettingsWiring.test.ts` We're going to lock on the "Runway" connection.

## Authentication

- `pnpm vitest run`(ui/shared/services It's... CUA Related Packages)
- `pnpm typecheck`,`pnpm lint`
- Three Integrity Doors (TIP)skill-sync / version-coherence) Keep green on the merged base
