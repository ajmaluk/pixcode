# Use system multi-director selection for local projects

## Conduct and attribution

Desktop creates local items, edits the "Add Folder" of local items, uses the operating system raw directory selection box, and allows multiple directories. Use the platform interface's native dialog capability to add options `IPlatformService.selectDirectories(): Promise<string[]>`; Use Electron Main `openDirectory`,`createDirectory`,`multiSelections`, return all paths, cancel the return of empty arrays. Old `selectDirectory` The individual contract remains unchanged.

ProjectEditor remains the only draft of name, roots, and Primary own; Multiple results are added and weighed in the order in which you return. The original roots are the first directory to become the home directory when it is empty, otherwise the existing home directory is maintained. Choose that the operation does not create the item, does not open the workspace or start it Agent, only visible saving calls the original `saveProject`.

```text
Desktop + local Host → platform selectDirectories → preload IPC → main native multiple selection
                                                         ↓ All paths / []
                                                ProjectEditor Draft
                                                         ↓ Explicit save
                                                   Host saveProject
Remote / Web / Mobile → original projectService.readDirectory(hostId) → same draft
```

## Borders and Failed Semantics

- Only `hostId` Not specified or As `local` and the platform provides `selectDirectories` , using the system selector; Finds not to rely on the current tab/cwd. The remote project continues to view host, Web/The mobile phone does not provide this capability and cannot select the directory of the browser ' s device as Host root.
- (a) The original choice is to disable editing, saving, deleting and closing while in transit, avoiding the staggering of hiking back to the draft; Select to merge after completion. The result after the component is unmounted cannot trigger a protracted or re-open the editor.
- Cancel the draft without changing it; Call failed to display the original error area, to keep the draft and to allow a retry, without automatically switching to another option.
- Directory selection does not change host organizational style, workspaceIdentity, owner/lease, desktop continuous or mobile replayable syntax; No database/CLI Agreement to relocate.
- (a) The dark theme follows the original editor and the system bullet window is rendered out of the operating system; macOS, Windows, Linux Common Electron Original Directory Options.

## Acceptance example (accepted / pending)

| Example | Operation and assertion                                                                                                                                                                                                                                         |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| NDP01   | Desktop local click to add and select two real directories at a time; Numerical parameters contain multiple selections and do not appear in the application directory browser; Two directories remain after saving and redacting                                |
| NDP02   | Adds multiple results containing existing directories, adding only new directories and retaining the home directory; Unselect not to change directories; Unedit not save                                                                                        |
| NDP03   | (a) The original choice is to prohibit the preservation/closure while en route, and after failure the draft is retained and retryable; Host views with Host even if they have primary capability; Web/Cell phones can still be viewed without primary capacity. |
| NDP04   | The original option still returns to a path or nulla; Multiple-selection cancellation returns []; The Dark and Clear Editor is available                                                                                                                        |

Electron interactive use example: `packages/desktop/test/e2e/workspace/projects/project-native-directory-picker.test.ts`. mock returns only the user value of the alternative system bullet window, authentically executes UI preload main, saves and edits; Do not claim to overwrite the mouse selection in the primary window of the operating system. Monometric Overwrite Host/Platform boundary and failure/in transit. Existing Local Directory Browser E2E Synchronize the original bullet window mock. Real phone connection with Windows/Linux GUI Additional verification is required.

## Validation records (2026-09-15)

- Relevant single 5 documents / 21 adopted; `pnpm typecheck`, desktop `typecheck:e2e` Adopted;`pnpm lint` Zero, zero, zero, zero, zero, zero.
- Electron:`desktop-e2e-20260915125744659-p84856-08e67d2dd0407c35` 2, 2/2 Pass, includes NDP01/NDP02 Yes, I do. WCP01 Delete and restart the regression and shadow screens.
- `architecture:check --changed --base HEAD` For 0 images; Default status baseline check still exists before construction starts `packages/ui/src/root/resolveConversationWorkspaceTarget.ts` unmanaged-new-file No new violations.
- Unrun real phone pairing, SSH/WSL Host, Windows/Linux GUI Or multiple selections by hand within the window of a raw bomb; These boundaries do not replace measurements with desktop bullet windows mock.
