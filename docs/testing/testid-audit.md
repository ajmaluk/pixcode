# UI component testid audit report

> ** Status: 2026-03-31 Historical Audit Scatter. ** Table `ChatView`,`ChatMessage`,`ChatInputToolbar` The components have been replaced by V4 conversion UI; This paper no longer represents the current list of gaps. Current E2E The location must be made. `packages/shared/src/test-ids.ts` V4 components and current E2E Yes.

> Audit time: 2026-03-31
> Audit scope: `packages/ui/src/**/*.tsx`, Exclude `components/ui/`
> testid single source: `packages/shared/src/test-ids.ts`

## Normative note

- Each React level component (for a user visible functional area) should have a root container
- Dynamic List Item Use `testId(BASE, suffix)` Collapse, like `testId(TID_TASK_ITEM, taskId)`
- testid constants are unified in `test-ids.ts` Declaration, uncoding string in component
- E2E Test and DOM We're all clear. `data-testid` Properties Find

---

## Audit findings

### Missing testid component

| Component File           | Missing testid             | Annotations                                                                                                  |
| ------------------------ | -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `SettingsPage.tsx`       | `TID_SETTINGS_BACK_BUTTON` | `test-ids.ts` Defined, but component does not add a return button                                            |
| `PermissionDialog.tsx`   | Container                  | The permission confirmation dialogue has no testid as a whole. E2E Unable to locate                          |
| `ChatPlan.tsx`           | Container                  | There's no panel on schedule.                                                                                |
| `ChatErrorBanner.tsx`    | Container                  | Error pointer no testid                                                                                      |
| `ChatInputToolbar.tsx`   | Container                  | Bottom Configure Toolbar ()model/mode/thought ) no testid                                                    |
| `DebugInfoBar.tsx`       | Container                  | Debug Infobar without testid                                                                                 |
| `NewTaskButtonGroup.tsx` | Dropdown trigger button    | Toggle the downward arrow button for provider without testid, only the main button has `TID_TASK_NEW_BUTTON` |
| `WorkspaceSidebar.tsx`   | Empty state testid         | Empty status alert div no testid                                                                             |

### defined but actually unused tesid

| Constant Name             | Problem                                                                                      |
| ------------------------- | -------------------------------------------------------------------------------------------- |
| `TID_PREVIEW_PREV_BUTTON` | `PreviewPane` Automatic scroll load, no visible "Purple" button, testid definition redundant |
| `TID_PREVIEW_NEXT_BUTTON` | Ibid.                                                                                        |
| `TID_WORKSPACE_PATH`      | Not used in any component                                                                    |
| `TID_LOCALE_TOGGLE`       | `LocaleSwitcher.tsx` This testid is not used                                                 |

---

## Components with good coverage (for information)

| Component                 | testid coverage                                                                                                  |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `WelcomeScreen.tsx`       | Complete: form, username, password, button, error                                                                |
| `Terminal.tsx`            | Complete: Container, off button                                                                                  |
| `SSHDialog.tsx`           | Complete: Trigger buttons, window containers, all input boxes, confirmation/cancellation                         |
| `FileTree.tsx`            | Complete: Root packaging, each item (dynamic suffix)                                                             |
| `EmbeddedBrowserPane.tsx` | Complete: packagings, address bar, forward/back/upload/debug, webview                                            |
| `PreviewPane.tsx`         | Part: Containers and off buttons, but defined PREV/NEXT But it didn't happen.                                    |
| `TaskList.tsx`            | Complete: packaging, every item, delete button, empty state, set button                                          |
| `NewTaskButtonGroup.tsx`  | Part: Main buttons have testid, pull down, trigger no                                                            |
| `ChatView.tsx`            | Complete: packagings, message lists, empty status, input boxes, attachment buttons, dispatch/stop, loating       |
| `ChatMessage.tsx`         | Component: Only the "See the code" button in the tool call, and the message bubble itself does not have a testid |
| `App.tsx`                 | Complete: header, sidebar, tabs, workspace header, PixCode Status badge                                          |
| `WorkspaceSidebar.tsx`    | Part: Main packaging, list of work areas/item/close, turn on the button, but empty is missing                    |
| `SettingsPage.tsx`        | Part: Page packagings available, return buttons missing                                                          |

---

## Priority recommendations for rehabilitation

**P0(E2E (Accessful process-dependent)**

- `PermissionDialog` Packaging test - permission process not automated
- `ChatErrorBanner` Container testid - error scene cannot be asserted or mechanically executed "Access case default is not allowed" `ChatViewErrorBanner`...

**P1 (functional area positioning)**

- `ChatInputToolbar` — Overwrite Model/Model Selector
- `ChatPlan` — Plan steps panel
- `DebugInfoBar` — Debug Info Bar
- `NewTaskButtonGroup` dropdown trigger

**P2 (clean-up redundancy)**

- Delete `TID_PREVIEW_PREV_BUTTON`,`TID_PREVIEW_NEXT_BUTTON`(or real page flip buttons)
- Delete `TID_WORKSPACE_PATH`(no corresponding UI)
- Yes. `LocaleSwitcher.tsx` Add `TID_LOCALE_TOGGLE` or from `test-ids.ts` Delete

---

## template for the restoration step

1. Yes. `test-ids.ts` Add a new constant (with a comment in Chinese):

   ```ts
   /** PermissionDialog permission confirmation container */
   export const TID_PERMISSION_DIALOG = "permission-dialog";
   ```

2. In the root element of the component plus `data-testid`:

   ```tsx
   import { TID_PERMISSION_DIALOG } from "@pixcode/shared/test-ids";

   <Confirmation data-testid={TID_PERMISSION_DIALOG} ...>
   ```

3. If the component does not support `data-testid` Prop (e.g.) ai-elements Component), one floor `<div>`:
   ```tsx
   <div data-testid={TID_CHAT_PLAN}>
     <Plan ...>
   ```
