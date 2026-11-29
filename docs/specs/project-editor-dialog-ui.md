# Create project window layout

Status: Achieved, 2026-10-15. Layout confirmed by prototype (select variant B, prototype saved in `prototype/project-editor-dialog` Branch, not fit.

## 1. Scope

| Item                    | Contents                                                                                                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Component               | `ProjectEditor`(Create / Edit Lists), `RemoteProjectList` Embedded page (add existing items)                                                                               |
| Change Layer            | Only displays; Connection process, chain, status machine, protocol, directory trust confirmation, directory browser, no change                                             |
| Override Entry          | A sidebar item plus a chat "Create a project on this device"Desktop, Web, cell phones share the same component, not a separate layout.                                     |
| State Source            | Device status point only from `resolveRemoteConnectionPresentation` Take, components do not select colours                                                                 |
| Relevant specifications | [Confirm trust folders before creation](project-creation-folder-confirmation.md),[Remote device status demonstration](../architecture/remote-device-connection-ux-spec.md) |

## 2. Form layout

Fields from top to bottom:** Item name Device Source folder** (2026-10-16 adjustments). The device selects the existing item entry below it as a group, after the name and before the source folder; Keyboard focus follows field order.

```
┌ Create project ─────────────────────────────┐
│Project name│
│ [New Project] │
│ Equipment │
│ [🖥/🗄 Name ● Status ▾] │
│Already have a project on this device? Add to sidebar > │ ← Only shown when remote device is selected
│ Source folder │
│ ┌┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┐  │
│ ┆ (📁+) Select folder/subtext ┆ │ ← Dotted empty state when there is zero directory
│ └┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┘  │
│ [Cancel] [Create] │
└─────────────────────────────────────────┘
```

- The labels for the three fields are harmonized `text-ui-sm font-medium`. Name is standard Input, with no prefix icon; Placeholder is the default "new item" for saving.
- Chat confirmed directory (%1)`fixedFolder`) does not show the device selection, the name of the device remains below the name as read-only text, and the directory line still shows the full path.

## 3. Equipment selection

- Continue with Select lower pull. Trigger and each option is " Icon + Name + Status": This computer is used `Monitor` remote equipment `Server`. No distinction SSH / WSL / Docker.
- Status to Right Show, Use `resolveRemoteConnectionPresentation({ state })` It's... `dot` Draw dots; Connecting uses a circle instead of a dot.
- Only dots are shown online and text is given only on screen; The remaining 4 states display both dots and short text (`project.deviceStatus.*`).
- The name is cut off too long, the status and the selection check is visible.
- "Add remote devices..." at the end. `Plus` icon, and separate the device list by a line.

## 4. Add an existing project portal

- Location: The device selects the right bottom of the frame, only the remote device is selected and provided `onBrowseExisting`.
- Form: one line `text-ui-sm` "There are items on this device?""and then a underlined behind it. `text-brand` . Add to the sidebar >. The query indicates the use, and the link is the only available area.
- Behavior unchanged: Click to walk `onBrowseExisting`, connect to the list when the device is not online; The equipment is in no condition to use this entry point.
- Back to focus back on this link.

## Source folders

- Zero Catalogue: Fragmented Line Border Cards, Circle Bottom `FolderPlus` icon, master script "Select Folder", by-word PixCode Readable and editable folders.
- Remote device is not online: the main script is changed to "Connect and Select Folder" and the advert displays "The device is currently {state}, click to connect first".
- A table of contents: follow a list with borders; The last line of the local project is "Add Folder". The non-main directory "main" is the ghost button, which is often visible on the mobile phone and is shown only when it is not done.

## 6. Existing list page (inline)

- Return button to the left of the title: `ArrowLeft` icon button, aria-label This post is part of our special coverage Global Voices 2011. `data-testid="remote-project-back"` No change.
- Could not close temporary folder:%s
- The form of stand-alone bullet windows (non-inline) remains unchanged.

## Validation

- UI Monometry: `packages/ui/test/projectEditorLayout.test.ts` Overwrites the field order, the dots and text of the 5 states, the existing item hint rows, the empty text file, the return button position and focus.
- E2E:`project-device-selection`,`existing-remote-project`,`virtual-project-mobile`,`background-connection` . 2026-10-15 Desktop 3 local examples SSH (a) Container passage; The cell phone is not running.
- Visual: two deep themes, Chinese English, 1440 / 480 window width from desktop E2E Cut-off.
- 2026-10-16 Fields TRANSFER: layout single measure 6/6 adopted; Real. `ProjectEditor` Browser mounted on 390 / 1200px, PixCode Light / Dark, a group of eight in Chinese and English, check local and remote layouts, existing entry points move with the device, Tab order and name. The screenshot and geometric data are located at `packages/desktop/.e2e-artifacts/project-editor-order/`; Desktop SSH Remote control with cell phones. E2E The assertion is synchronized and the current round has not rerun the full link.
