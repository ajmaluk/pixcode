# Settings Project Memoory Layer Navigation

## Summary of issues

Settings Project Memoory viewer needs to press Workspace Spope looks at the corresponding Memoory file and can open the real file directly with the editor selected by the user.

Scope interactive for memory reuse capacity setting, but only available Workspace Spope, do not provide

```text
Workspace Memory switch
  └─ Workspace Scope + Current Memory Number + Refresh
       └─ All Memory files in the current Workspace
            └─ Editor button opens real file
```

## Product contracts

### Workspace Spope and file list

- The Workspace Memory switch card is displayed on a regular basis above the Spope toolbar; It's the Memory functionality entrance settings.
- Switchcards are streamlined using a single segment: "Saving and reusing long-term context in the working area, the new session is effective. This may increase the call and token costs of the model when it is opened. "No longer repeats the cost hint paragraphs separately.
- Default selection first after loading Workspace; The Spope menu lists only those with memoory datalogs Workspace, does not show User options. Application opened for priority reuse of project name Workspace With recent Workspace to keep the original case and character.
- Spope menu to `settings.json.recentProjects` the order in which the most recent use is made is the order in which it was made; Memoory matching with project directory name Workspace First in that order, unmatched history Memoory reserves the original order of the catalog and adds it to the end. Current Open But Not Writing `recentProjects` It's... Workspace Adds only the name and the end order, and does not overwrite the settings order.
- Reuse the Spope Toolbar MCP buttons, menu width, Workspace Icons and selected state, with the left displayed in descending order Workspace The number of memorys, showing file names on the right; `document` Shows a refreshing entry on the right side of the group heading.
- Toggle the list of the next files to replace them directly after Scop, without the item list or the breadcrumbs secondary navigation. Spope expresses the scope of Memoory's validity for the project and does not express its physical storage location; The bottom can still be stored in User Home.
- Searches for only current Spope filenames, ignoring case; Switch Workspace . Hides the file group titles and lists when no matching results are available, showing a uniform search empty status.
- List of visual and set pages MCP The list of Skills, Hooks resources is consistent: `document` Use a uniform group heading `h-7` (a) Height; List container without outer borders, use `bg-surface`, use separate lines `bg-border/50` Separator element.
- Use file icons `size-9`,`rounded-xl`,`bg-background` icon packagings; Line cover use `bg-hover`.
- The number contains all the catalog returns in the project directory `.md` Documentation, including `MEMORY.md`.
- The item continues to follow the latest update in reverse of service, not reordered at UI.

### Memoory File List

- list parsing all files returned by the Catalog; `MEMORY.md` is the normal option, which is no longer a virtual parent node.
- Reuse Every File `FileDisplayIcon`, displays the file type icon by file extension; The file line displays information only, and does not read or expand the Markdown text.
- Show file names and updates in the middle of the file line by two rows: file names in UI fonts, `font-medium` (a) Main text, with minor subcolon text used for updating; Keeps a separate editor segment menu on the right.
- Memoory Group Titles used in the same file group `h-7` (a) Height; File list with no borders `bg-surface` Packagings and separate separators.
- From the top toolbar to the right of each file line `WorkspaceEditorButtonGroup`: The main button displays the current editor icon and opens the file directly. The bottom arrow is used to select the other editor.
- file lines do not show an open arrow and do not set an open state; button to interact independently with the row body.
- (a) The file line subject is not a spreadable button; Only the right-hand primary editor button group is operational. The main button opens the real file with the current editor, and the arrow menu switches the editor.

### Rolling contracts

- With Settings Plugin Lists/details are consistent, with the Settings main content area bearing a single vertical scroll, without locking the outer scroll for the Memoory viewer.
- Memoory toolbars and file lists are associated with the same page scroll chain.
- A second vertical scrollbar is not created in the viewer, nor is the head of a fixed card used.

### Refresh

- The Spope toolbar maintains a visible refreshing entry.
- Refresh Current Workspace (b) Retain the option if it still exists; Current Workspace Automatically selects a new first entry on your disappearance.

### Empty Status and Load Status

- Catalog positioning, no memory saved and only local viewing of hints to use a single transparent background, `rounded-xl border border-dashed border-border` - a prompt container; When the function is closed, only the top switch card is shown and no additional prompt packaging is rendered.
- It's not fake. Workspace Spope, does not provide a new portal or change the existing Memoory data source.

## Status and events

```text
memories(workspaceId)
  ├─ selectScope(nextWorkspaceId) ─────────> memories(nextWorkspaceId)
  ├─ open(file, editor) ───────────────────> external editor
  └─ refresh
       ├─ workspace exists ────────────────> memories(workspaceId)
       └─ workspace missing ───────────────> memories(firstWorkspaceId)
```

UI's Spope selection only exists `MemorySettingsSection` During mount, do not write to setting, localStorage I'm not sure what I'm talking about, or what I'm saying.

## Platform and structural boundaries

- Desktop Settings is still fixed to read the current local profile through the local Base Host.
- Memoory Directory Parsing and Opening `stat` Also use local Base Host; Current Activation SSH, WSL Or Docker workspace should not hand over its own Memory path to a remote host.
- Catalog returns the true absolute path of each file; File button to pass this path to the existing one `IPlatformService.openInEditor` Renderer doesn't spell his own path.
- Web Remote / Mobile still displays only switches and the "Go to the local desktop side" hint, without calling the catalog.
- Do Not Aggregate SSH, WSL, Docker, custom-agent Or external story memory.
- Do Not Modify `memoryEnabled` It's... app-global Enduring with session metralization.
- No new protocol, watcher, polling, interlinking, deleting, searching or exporting capability.

## Responsiveness and accessibility

- Desktop and cell phone widths use the same scope syntax as the file list and do not change the information structure with breakpoints.
- Spope uses the original menu keyboard syntax; Memoory file line is a static information container, and the editor button group uses the original button keyboard syntax.
- Folder/FileText icon only allows for recognition, Workspace The name and filename remain the subject of the accessible name.
- Long Workspace Both the name and the long file name are allowed to be cut and the Tooltip is not displayed.
- Use i18n for all files, all colours, fonts, spacing and round corners `DESIGN.md` Semantics token.

## Examples of acceptances

| ID    | Setup                                             | Action                  | Assertions                                                                                                                                              |
| ----- | ------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PMN01 | Desktop, Memoory on two projects                  | catalog ready           | Switches on; Spope default first without User; Number of toolbars shown; Show the current directly below Workspace Documentation                        |
| PMN02 | The Spope menu contains several entries Workspace | Switch Workspace        | File List Replace Target Workspace Content, no list of items or bread crumbs                                                                            |
| PMN03 | Current Workspace File List                       | View and use file lines | The file type icon, name, update time and right editor segment menu are correct; Main button opens the real path, and next arrow selects another editor |
| PMN04 | \_Other Organiser Workspace                       | Visible Refresh         | Workspace (b) To retain the option where it still exists; Select a new first entry when disappearing                                                    |
| PMN05 | Catalog positioning, emtty or error               | Load, try again         | loading/empty (b) Use of uniform and transparent dot-line packagings; Error retaining clear feedback and visible refreshing entry                       |
| PMN06 | Web Remote / Mobile                               | Open memory.            | Show only switches and local view tips, catalog zero call                                                                                               |
| PMN07 | File list above view                              | Roll                    | Only Settings Main Content Vertical Scrolling                                                                                                           |

## Cut the branches.

- Do not list Runtime, provider, desktop continuous messages with mobile replayable messages: This change does not trigger Runtme or protocol, only zero calls do not use variables to prove isolation.
- No new price equivalents for service filesystems: directory contents, symlink, simultaneous deletion, atomic update and 5 MiB caps continue from `memoryService.test.ts` Overwrite.
- Do not keep old selforcter, virtual tree, folding and roving-focus Example: These cross-exit product contracts are replaced by the original button list keyboard syntax.
