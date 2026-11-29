# Second confirmation of bullet windows.

## Objective

- Yes. `packages/ui` A secondary confirmation window is available for re-use across the board.
- Covers two high-risk operations first: delete the task, remove the project.

## Achieved

- `packages/ui/src/store/confirmDialogStore.ts` Confirm the request using Zustand admin, and call side by side through Promise to wait for results.
- `packages/ui/src/ConfirmDialog.tsx` Rendering windows, layout and button alignment. `z-work` to confirm the bullet window style.
- `packages/ui/src/Root.tsx` Mount at root `ConfirmDialogHost`, ensures that the same UI logic is followed by the desktop, web, local, remote.

## Access points

- `packages/ui/src/TaskList.tsx` Deletes the tag before you click the confirmation box.
- `packages/ui/src/WorkspaceSidebar.tsx` Removes the project before you click the confirmation box.

## Update confirmed narrow window layout (2026-11-19)

- Update Reboot Confirmation Statement `presentation: "update-confirmation"`, affects this request alone and does not change other confirmation windows.
- Independently update window width 512px, not available with View `sm` Breakpoint transforms the desktop operating area into a wide vertical button.
- Update confirmation title for `text-ui-base font-medium`, for description `text-ui-sm text-foreground-subtle`, the text is automatically changed.
- Buttons to the right side of content width, with natural line breaks when space is insufficient; Use shared Button `lg`(32px) Size, Hide Enter/Esc Tip text.
- Surface use `bg-popover`, without additional collage transparency; button to keep the existing main/subbutton theme token.
- Enter confirmation, Escape cancellation, active missions check and confirm update paths.
- Receiving and Inspection over 512 px, 390 px and wide windows, PixCode Light/Dark In Chinese and English; Checks that the default confirmation box is not affected at the same time.

Browser's Income Port: `node --test packages/ui/test/browser/manual-review/pending/update-confirmation.test.mjs`. Use Real `ConfirmDialogHost` 12 adopted by groups; Check buttons, 32px height, 16px side margin, text level, default confirmation box, and Enter/Escape Settlement. Screenshot in `packages/desktop/.e2e-artifacts/update-confirmation-browser/`. No real upgrade installation is called, and does not represent original windows or chain acceptances.

## Interactive constraints

- `Esc` Cancel it. `Enter` Confirmed.
- Closes the project by removing only sidebar items without affecting disk files.
