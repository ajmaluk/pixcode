# Windows CUA prompt bar continues to be on top implementation plan

## Target

Fixed the problem that the top prompt bar of Windows CUA loses system-level top and is blocked by the ordinary window in the foreground when it is hidden and reused once, while maintaining focus, mouse penetration, and screenshot exclusion.

## Implementation scope

- `packages/desktop/test/windowsCuaOperationIndicator.test.ts`
- `packages/desktop/src/main/windowsCuaOperationIndicator.ts`
- Does not modify the CUA lifecycle protocol, Host tracker, Renderer or `pixcode-cua` helper.

## Implementation steps

1. Add `setAlwaysOnTop` and `moveTop` to the window test avatar, and assert that the first display and reuse after hiding are strictly executed `showInactive -> setAlwaysOnTop(true, "screen-saver") -> moveTop`.
2. First run the Windows CUA indicator single test to confirm that the new assertion fails because the existing implementation does not call the pinned API.
3. Extract the unified display function, re-declare the `screen-saver` hierarchy and call `moveTop()` after each `showInactive()`; use Chinese comments to record the root cause of the original topmost state being lost when Windows hides transparent windows.
4. Rerun the target single test to confirm that the first display, reuse display, and existing display/abnormal paths all pass.
5. Execute `pnpm typecheck`, `pnpm lint` and `git diff --check` to submit the implementation.
6. Set `PIXCODE_CUA_DEV_ROOT=C:\Users\dev\pixcode-cua`, restart desktop dev, and let the user verify the real front window occlusion.

## Verification key points

- The foreground application maintains focus and the tooltip does not receive mouse events.
- The second CUA turn still restores the highest application level when reusing the same BrowserWindow.
- Ordinary windows, taskbars and common full-screen windows cannot cover the prompt bar.
- UAC secure desktop, lock screen and exclusive full screen still respect Windows system restrictions.
