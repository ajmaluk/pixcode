# Right Picture Preview Operation

## Download and Add to Chat (2026-10-14)

User confirms that "Add to Chat" follows the file references of the file tree, adding the current input box and not sending it automatically. The current round covers empty drafts, drafts already available and workspace segregation; The status combination of sending, queuing, fork, rewind is not in the scope of this extension.

- The right-key menu of the picture area provides "Add to chat" "Replicate pictures" "download pictures". The narrow screen expands the same menus through the " Picture Operations " button, avoiding right-clicking and horizontal stacking buttons.
- Downloads a screen-wide preview of the bounded downloads and shares `IPlatformService.saveFile`; Save the desktop as untouched, and Web downloads with a browser. Save original bytes and graphic formats (in%2)PNG/JPEG/WebP/SVG Wait, no. SVG Download it into a screenshot, and don't change the copy. PNG It's semantic.
- The original saving success only suggests "download success" and does not show the file path; The full screen image preview uses the same short hint. Browser does not confirm that you have yet to drop the disk, but still hints that "the download of the picture has begun" and that you will not save the hint.
- Add to Chat Replay `dispatchWorkspaceFileAddToChat`, add the document description to the current focus; Keep existing text and attachments without creating user message, upload or Agent Request.
- Add a successful post-menu (right-click menu and narrow screen "photographic operation" menu) without returning the focus to the image preview area and leaving the focus on Composer; Back to the preview area using the menu default when copying, downloading and adding failed.
- File citation must be real workspacePath. Relative references are generated only when the photo path is actually located in the source working area; Pictures outside the workspace retain absolute paths even if they have the same name as the files in the workspace. Local documents use absolute references in drafts that are not bound or are not available in different local workspaces. Must match with remote host `workspaceIdentity?.trim() || workspacePath`; Disables the reference entry when remote identity has different or no source path, rather than inserting remote path as local path.
- Download extension over preview supported PNG/JPEG/APNG/AVIF/BMP/GIF/ICO/SVG/WebP. MIME Keep a photo extension of a trusted source filename when unknown; Known MIME Priority is given to ensuring that the extension is consistent with the format.
- Source path available SVG Download original bytes to be read when clicking through file services that match the source workspace, instead of using text preview recoded data URL. No inlink in source document SVG We can only download from the current inline content.
- PreviewPane reads content along the existing source scope and quotes only those who change the current Compoper's render Draft; No change. `remoteSessionId`, shared-host attachment, continuous/replayable Restore semantics.
- Disable copying/downloading of images that are not loaded or the current picture operation is not finished; Failed to add a clear reference when there is no receiver available.

```text
File SVG path → source workspace’s fileService raw byte reading ─┐
Other images/inline SVG raw bytes ─────────────────────────────────────────┴→ Share bounded download → Desktop saveFile / Web download
Current image path + workspaceKey → Match focused Composer → Original file reference event
                                                   └─Append to draft, do not send
```

Add acceptance: PIA01 Download and cancel in the original format; PIA02 Empty drafts/document references and annexes in drafts already available are retained; PIA03 A different path to workspace ability to refuse to be collusive; PIA04 Cellular width, Chinese English, and dual subject menus are available. Desktop Candidates and Folder Set In `conversation-session/manual-review/pending`; Real phone, real. SSH/WSL/Docker and Windows/Linux In case of non-implementation, the original remains clearly marked.

Review returns: PIA01 Add APNG/BMP/ICO bytes of extension compared with original bytes, and ISO-8859-1 Non-Statement UTF-8 SVG; PIA03 Adds images with the same name inside and outside the workspace, and checks the absolute path of external images after the document refers to the event consumption. Original Desktop PIA02 Continue to check the actual Composer draft with zero. Continues the confirmed drafting/download syntax without adding the sending or session status combination.

## Behaviour

- Normal pictures and SVG Rendering results provide a right-click menu for Copy Pictures.
- (a) A keyboard menu for desktop focus preview areas; The narrow screen displays the " Picture Operation " menu button with a text label to avoid relying on the right mouse button.
- Copy to the system clipboard for the current client in the format of PNG, preserve the natural size and transparency of the picture; SVG, JPEG When the grid is sewn, the image is copied instead of a screenshot of the path, source code or board background.
- Disables the entry before loading and during copying. Copying the display of success hints; Decoding, clipboard privileges or API Unable to use a clear hint of failure and not to misstate success.
- Reuse existing menus, buttons, toast, theme token and Chinese English translation; Do not change the preview layout, retina display rules and SVG Source Switches.

## Boundary and time series

```text
Current preview image → User right click/button → Submit immediately ClipboardItem(Promise<PNG>)
                                  └─ Current img natural pixel → canvas → PNG
Writing to the system clipboard is completed → success prompt; reject any step → failure prompt
```

PNG The conversion must be created and submitted immediately within the user operation to avoid the insular conversion that first consumes Safari user activation privileges. The component only has the pending state of this copy, without adding a service level or the main process operational state.

Remote files follow the existing file reading and preview data links, which are replicated on the client viewing the picture; Do Not Include Agent Request, no change workspaceIdentity, resuscitate the border. Do not extend to the full-screen session picture gallery.

## Example of authentication

| Numbering | Preconditions and actions                                      | The assertion.                                                           |
| --------- | -------------------------------------------------------------- | ------------------------------------------------------------------------ |
| PIC-01    | PNG Right-click copy after loading                             | The original clipboard is a picture, pixel sizes the original one        |
| PIC-02    | SVG Right-click copy after preview                             | Original Clipboard As PNG, after copying, paste as a picture             |
| PIC-03    | A narrow screen opens the picture operation and selects a copy | Same right-key path, no horizontal spill                                 |
| PIC-04    | Loading, decoding failed or clipboard rejected                 | Access disabled or explicitly failed, no success shown                   |
| PIC-05    | Deep theme, Chinese English, keyboard menu                     | Text is visible, menus are operational, preview layouts remain unchanged |

E2E Candidates:`packages/desktop/test/e2e/ui-shell/panels/preview-pane-image-copy.test.ts`. This example is only previewed by a file tree and picture and does not change the status of the session; Keeps the pending status until manual review.

## Validation records (2026-10-14)

### Review Fix Authentication

- First review CR-01/02/03 Restored: external pictures retain absolute references, preview support format retain correct extensions, files SVG Downloads the original bytes through the source file service.
- New returns fail to recur first: out-of-scope path, format extension list fail; Real Desktop APNG Default save name error. 135 impact single files, 2303 passed after rehabilitation.
- Expanded macOS Electron Candidate 2/2 Passed (`desktop-e2e-20261014073357957-p93626-1fd083e49fa01cc4`): PNG/APNG/BMP/ICO, UTF-8/ISO-8859-1 SVG . Saves bytes and default file names, cancels, drafts/annexes and zeros.
- Browser 9/9 Passes: original 8 groups of desktops/cell phones width, deep-seated themes, interaction in Chinese and English, and the absolute reference event chain for images with the same name outside the workspace.
- root typecheck, desktop typecheck: e2e, lint, architecure and candidate fixture are checked; Int still is 210 already warnings. The verification limits for the platform are the same as in the following section.

### Successful tip to streamline validation

- Save the original as "download success"/ "Download system" after completion, and the hint no longer contains the path. A stand-alone Electron window has actually downloaded and checked short tips and bytes of files.
- Final return: 501 affected single documents, 5417 adopted; Desktop Candidate 2/2 `desktop-e2e-20261014080901855-p14519-20731221317b237a`) Browser 9/9 passes; typecheck, lint, architecure through.

### Download and File Reference Append Authentication

- macOS Desktop:`conversation-session-preview-image-actions` Finally 2/2 through, Run `desktop-e2e-20261014070220038-p64953-d881563a059ec2b4`. Authentication PNG/SVG Original byte save, cancel, empty/non-empty draft, focus, original attachment retention and zero model request.
- Browser:`node --test packages/ui/test/browser/manual-review/pending/preview-image-actions.test.mjs`,390/1100px × Light/Dark x In Chinese, for a total of 8/8; This group actually executes copying, downloading, adding references.
- Workspace references and component events, original format downloads validated by Focused unit; E2E Starts the clip with 41 returns passed. Candidates are still waiting for manual promotion and do not claim Docker access.
- Eventually, 504 documents were returned and 5447 adopted; root typecheck, desktop typecheck: e2e This post is part of our special coverage Global Voices 2011. The functional chart has 4 suspended edges, and this time a new 0 article is added, and a new code seems validated.
- Add function not validated Windows/Linux Live as, or Safari's, real or real faraway host.

### Copy Validation of First Edition

- macOS Electron: Open from the real-world file tree SVG/PNG Right-click to copy and read the original clipboard size, authenticate the keyboard Shift+F10 Menu; 1 E2E Example adopted.
- Chrome: 390 x 844 deep themes under touch screen, hard-copy English buttons are all copied; 720×440 SVG Output is the same size PNG; Retina PNG Output retains 64x48 original pixels and transparency areas; Clipboard rejects only a reminder of failure.
- `pnpm test:unit:affected --base <change baseline>` 499 documents, 5387 adopted; Contains this function 7 individual measurements.
- `pnpm typecheck` Desktop `typecheck:e2e`,`pnpm lint`,`pnpm architecture:check --changed` All adopted. lint exists in the warehouse as it was.
- Windows, Linux primary clipboard and mobile phone Safari were not implemented; Touch screen validation is a browser simulation viewer and does not represent real machines or remote host full chain acceptance.

Candidates E2E Use a public replay kit to start the environment without creating a model request:

```sh
PIXCODE_E2E_MANUAL_REVIEW=1 \
E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json \
pnpm --filter @pixcode/desktop test:e2e -- \
  --spec './test/e2e/ui-shell/panels/preview-pane-image-copy.test.ts'
```
