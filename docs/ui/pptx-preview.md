# PPTX Preview

## Objective

Phase 1 in Preview Pane `.pptx` Read only previews. Preview Usage `@aiden0z/pptx-renderer` Parsing in Renderer OOXML, select slides to DOM. Users can enter the Selection Elements mode visibly, adding specific elements as structured references to the current main Composer; Agent And then through the official. PPTX Skill yes, quote to flyerprint check, OOXML Positioning and narrow range writing back.

Not available inside Preview Pane DOM Editor, PPTX Export or write back directly; Desktop can export the current read-only rendering to new PDF, however, the interface must be split according to capacity and subsequent realization cannot be relied upon `@aiden0z/pptx-renderer` Private DOM Structure. Preview Pane topbar retained with XLSX, DOCX The same generic " Open in an external editor " button; This operation leaves the internal preview, which does not belong to PPTX Internal editorial capacity.

## Product boundary

- Series names and values ​​in bubble diagram tooltip are transposed as text to prohibit the use of OOXML Fields Spelled Directly as Executable HTML. Preview and PDF Prints the shared patched browser rendering portal; I'll see you around. [Office Preview of Secure Borders](./office-file-preview.md# Known injection and external link bypass fix for built-in preview).

- Only support `.pptx`;`.ppt`,`.pptm`, encrypted or corrupted documents are not within the first phase.
- Internal PPTX Keep preview read-only, no display DOM Editor, PPTX Save or collaborate with the portal. Desktop provides both on the platform `printPageToPdf` and `saveFile` Show as Export PDF"; Web and cell phones. `/remote` Do Not Display Electron-only The entrance.
- PDF Export to create a new local `.pdf`, do not overwrite source PPTX, and don't write back to the remote workspace. Output Expression Current `pptx-renderer` DOM Chromium printing effect, no commitment PowerPoint/WPS Primary or non-destructive conversion.
- Element reference first issue only supported slide-owned `shape`,`picture`,`chart`,`table` and `table-cell`.master/layout Elements, group itself and non-text sub-elements in the group do not generate optional references; The group text can be cited as a sape text.
- Regular clicks continue to perform preview interactions such as hyperlinks; The element overlay takes over the click only after the user has opened the Selection Elements mode in a visible way.
- Select an element to show the local selection and then let the user perform the Add to the Current Job; No automatic dispatch of prompt.
- Quote only current focused/primary Composer, press. `workspaceKey + remoteSessionId + draft/session scope` Segregation; The exact weight of the same source path, finnerprint, slide part, node id and table cell coordinates.
- Composer aggregate chip only to expand the list of references; Specific references in the list open the corresponding entry PPTX, and try to locate the reference `slideIndex`. Draft references use the same navigational syntax as read-only references recovered from history userrows.
- The element selection mode of Preview Pane must be exited and the locally selected element removed before reference to navigation starts. Navigation only locates files and page numbers, does not automatically restore selection patterns, does not highlight old elements, and does not modify structured references.
- The file does not exist and the reference page number does not exist with two separate periods. A file preview must be developed as long as the file is still open, even if the reference page number does not exist; The newly opened file stays on the default page, and the open same file keeps the current page, so the rest of the page after the clamp cannot be disguised as a location successful.
- The file fingerprint is changed but continues to be positioned by the original page number when the original page number still exists, and the non-obstructed toast hint may differ from the reference. The file/page number navigation failure does not affect the Composer draft or historical references.
- Topbar displays the Preview Pane common "Open in External Editor" button, and XLSX, DOCX Use the same editor selection, competency judgement and `IPlatformService.openInEditor()` (b) Chains; This entry does not change the read-only boundary of the internal preview, nor does it carry the syntax of the original file.
- Do not promise PowerPoint integrity. Animation, switching, formulae, OLE Complete EMF/WMF 3D and so on. `pptx-renderer` The current capability is downgraded.
- UI Final acceptance related to this is done manually on the Desktop and mobile phones.

## Changed Opened File Auto-Reload

Opened in Preview Pane tab PPTX The directory in which the source file is located must be monitored. Host Document listening event hit current `source.path` Then Preview Pane reread the full file bytes and recreate the new `ArrayBuffer` Gives the viewer lifetime. Can not insert watcher, file reading or preview status into listtop Main, relay, Agent Runtime or review snapshot.

```text
open PPTX tab
  -> workspace-scoped fileWatcherService.watch(parent directory)
  -> watcher subscription ready
  -> initial stat + range read + final stat
  -> viewer generation N

target file changed / renamed / recreated
  -> debounced directory event
  -> reload generation latest-wins
  -> stat + range read + final stat
     |-- complete -> dispose viewer N -> reset local preview state -> viewer N+1
     |-- stale read -> ignore; latest generation owns the result
     |-- missing/invalid -> show existing localized read error; keep directory watcher alive
```

### Border decision-making

| Boundary           | Decision-making                                                                                                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Listener Object    | Listen to parent directories instead of file handles, compatible PowerPoint/WPS temporary file with atomic rename saver                                                                         |
| Target Filter      | `FileWatchEvent.changedPath` Optional; Ignored while explicitly being another file, old Host or unknown path events are reloaded                                                                |
| First Reading      | Create watcher subscriptions to read before subscriptions are created to avoid saving events before subscriptions are created that lead to previews staying in the old version for long periods |
| Side by side       | Watcher events increase only the number of events; Old Range read, old resolution and old render not to submit state                                                                            |
| Reset Status       | Successfully receive new bytes and return to page 1, 100% zoom in and exit elements selection, clear selected elements and unrecognized AI edit drafts                                          |
| Composer Reference | Retain original fingerprint without reloading or rewriting as previews                                                                                                                          |
| Local/ Remote      | Continue to pass. `useWorkspaceServices(workspacePath, remoteSessionId, workspaceIdentity)` Host watcher/file service                                                                           |
| delivery           | Preview Reload is renderer-local Projection, do not enter the database archive or webremote replayable stream                                                                                   |
| PDF Export         | (a) No change in the current round of export services; Exporting document submission does not get wrongly reused by a different step watcher, and failed to follow the existing error path      |

### Status Grouping & Croping

| Case ID        | Setup                                                               | Event                                                                | Expected result                                                                        | Status                             |
| -------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------- |
| PPTX-RELOAD-01 | Local PPTX Tab Opened                                               | Save Same File                                                       | Reread and display new viewer generation from default status                           | accepted                           |
| PPTX-RELOAD-02 | SSH/WSL/Docker Or a cell phone. `/remote` Host                      | Save same remote file                                                | Only call matching workspace-scoped watcher/file service, do not read the same path    | accepted                           |
| PPTX-RELOAD-03 | PPTX Opened                                                         | Change in other files and events in the same directory `changedPath` | Do not read again PPTX                                                                 | accepted                           |
| PPTX-RELOAD-04 | Old Host or Platform Watcher does not provide specific change paths | Catalogue event received                                             | Conservative Read Current PPTX                                                         | accepted                           |
| PPTX-RELOAD-05 | Multiple incidents occurring while saving or writing                | Multiple Read-and-Send                                               | Only the latest reload promotion can submit bytes, errors and loading status           | accepted                           |
| PPTX-RELOAD-06 | The tab is still open after the file has been deleted               | Recreate After Delete                                                | Show errors first; Father directory watcher save, restore preview after reconstruction | accepted                           |
| PPTX-RELOAD-07 | Existing Composer PPTX References                                   | Source File Reload                                                   | viewer-local Select emptied, Composer Quote Keepint                                    | accepted                           |
| PPTX-RELOAD-08 | Not opened or tab closed                                            | Document changes                                                     | Watcher does not exist, do not trigger reading                                         | Pruned: No preview available owner |

It's not about that ability. conversation/session Status group, no new review E2E Case catalog or coverable matrix; Automation covers service, hook and viewer lifecycle, real Office preservation behavior and UI refreshing is manually checked and checked on all platforms.

## PDF Export

Desktop PDF Export to same `PresentationPreviewDocument`, create a one-time full-volume print in Renderer DOM, wait for the page render handle, font, image decode and two drawing frames to be ready before Desktop Main against the current `webContents` Call `printToPDF()`. Save dialogue only PDF The byte is produced successfully; Unsaved save without error, print or save failed to use unified failed feedback. Print DOM With the render handle in success, failure and the unrouting of paths must be released.

```text
viewer(document ready)
  -- export --> render pages serially in print host
               -> materialize printable font families
               -> await fonts/images/paint frames
               -> desktop main printToPDF
               -> dispose print host
               -> saveFile dialog
                  |-- canceled -> viewer(document ready)
                  |-- saved ----> success toast
                  `-- failed ---> failure toast
```

Font processing only for single printing DOM, do not change the main preview DOM:

- Installed, measurable and accessible Chromium PDF The preferred font remains unchanged to avoid the degradation of the layout by unconditional harmonization of fonts.
- If PPTX Specifies that fonts are not available in the current system or are not known to enter the current Chromium PDF, select the first real printable font from the original font stack; If the whole font stack is not available, press CJK/Latin Text and sans/serif/monospace/narrow Category selects the certainty that the current operating system can use. macOS `PingFang SC` Current Skia/PDF m146 Available for screen drawing but not written PDF, you must skip and select when exporting `Hiragino Sans GB`,`Arial Unicode MS` Waiting for Printable CJK font.
- You must remove the unusable font prefix before printing, and place the actual font available `font-family` First. Just wait. `document.fonts.ready` Can't prove system fonts, or Chromium PDF The pipe will keep the hidden fallback of the screen.
- Font replacement may change the width of characters and line breaks, therefore PDF Still using the "readable export with current preview capability" as the boundary; Cannot describe fallback as original font authenticity or Office original conversion.

## Interface

```text
┌──────────────────────────────────────────────────────────────┐
│ Preview Pane header                                          │
│                                      [Open in editor]         │
├──────────────┬───────────────────────────────────────────────┤
│              │                                               │
│  1 [thumb]   │                                               │
│              │       [Select element] selected slide         │
│              │             ┌───────────────┐                  │
│              │             │   AI editing  │                  │
│              │             └──────┬────────┘                  │
│              │             ┌──────┴────────┐                  │
│              │             │ selected node │                  │
│  2 [thumb]   │                                               │
│              │                                               │
│  3 [thumb]   │                                               │
│              ├───────────────────────────────────────────────┤
│  ...         │  ‹  [page] / total  ›     −   100%   +       │
└──────────────┴───────────────────────────────────────────────┘
```

- The left is a list of vertical thumbnails in fixed semantics; Select items to use `bg-selected` and visible borders.
- The main area is only one page mounted at a time, keeping a page-like comparison and centering within the available area.
- PPTX The preview thumbnail bar and bottom toolbar are used uniformly `bg-surface/30`; Slide frames, thumbnail canvass and master preview canvass are kept at the background level, and slides are presented with content, selection and the hover semantics remain independent.
- The lower toolbar of the main area supports the previous page, the next page, the input page number jump, shrink, display a multiplier and zoom in.
- The toolbar provides a visible " selection element " switch; It's open. hover/selected Overlay uses stable foundations, not read `pptx-renderer` Private DOM Class, sub-node order or stock.
- Multi-layer elements press slide z-order (a) Top of the hit; Table cell first than table container. The selected elements are first shown with a context-slide that only contains "AI Edit "; Only enter after clicking viewer-local Edits draft comments and does not immediately distribute references to Composer. Replace the original float with the multi-line comment box following the code comment style, the two-stage suspensions of " Cancel " and " Add to Dialogue ": eliminate only discarding this comment and return to the "AI Edit " menu; Confirms that the structured reference is added to the current Compoper, does not automatically send prompt, and maintains the element ' s highlight. Enter empty also allows for the addition of pure element references; Save non-empty input trim after saving as `comment`. While the comment box is expanded, the keyboard input is attributed to the input box all: the arrow moves only the cursor, not the page, Esc is synonymous with "Close" and only discards the draft of the comment and returns to the "AI Edit" menu; In Chinese/Japanese Esc is a candidate for cancellation, neither closes the suspension nor discards the draft (reads the local status and platform for maintenance of the command event) `isComposing` to avoid a time-series of events that would render one of them premature; Esc exits the selection mode only when the comment box is not expanded.
- Highlighted `shape` or `table-cell` Recover the original text of the browser in the bunds when it contains text; Highlight box and "AI Edit" suspension continues. Drag-and-wrinkle selection does not change the structured element selection or trigger PPTX , or jumps in the hyperlink or page; Clicking on other elements outside the bunds to switch to the current highlight. Textless elements such as piccure, chart, table packagings maintain the overlaying of the pointer.
- If the browser has an empty text selection while executing "AI Edit" `selectedText` Only saves selected text within the current highlighted element bases that can be reviewed in the full text of the element; A constituency that cuts across other pieces of shape or table cell (including the bases overlap elements) must filter out the content of other elements. `text` and `textFingerprint` Always text that corresponds to the full text of the current high-profile element. Agent Inspect uses the full text fingerprint for conflict verification. `selectedText` The context of the user ' s editorial intent is understood only as a model. If there is no non-empty constituency that can be attributed to the current high-profile element, it is not generated `selectedText`.
- `comment` Alignment of the semantics of the code view comments, saves only changes entered by the user for the current element, which is an optional model command; It's with `selectedText` I'm not even involved. `sourceFingerprint`,`textFingerprint`, OOXML Positioning, weighting or conflict verification. The model must first press the original reference inspect complete elements and then combine them. `selectedText` and `comment` Generates the full replacement text.
- Suspend with the selected element overlay as the anchor for positioning, to stabilize the UI by rendering the application layer Portal, not following slide zoom and not being paged `overflow-hidden` Cut. The default is shown above the elements, flip below when space is insufficient, and make boundary concessions within the Preview report; Repositioning the zoom, scroll and view repositioning with anchor points.
- If the current operating environment cannot reliably maintain the position of the zoom anchor, the zoom operation must exit the element selection mode and close the suspension, so that the menu cannot remain at the old coordinates. Current Radix Popover/Floating UI path support after transform DOM The anchors, you should follow them first.
- Left- and right-hand-key cut pages; Keeps the text cursor synonym in the page number input box.
- The narrow screen still retains thumbnails, main previews and all core operations; The thumbnail bar is narrow, and the "AI Edit" suspension maintains the same meaning and is limited to the Preview view, without changing to the bottom of the standalone accelerator.
- External open button to reuse Preview Pane 's generic topbar behavior; Whether or not it can be decided by the current platform, the type of workspace and the external editor found, PPTX No additional independent selection or fallback rules.
- Quoting list entries to use real button syntax to support mouse, Enter and Space; The deletion of the reference is an independent brother button, and cannot trigger the file navigator because the event bubbles. Desktop, cell phone, Web, PixCode Light with PixCode Dark keeps the same semantic.

## Abstract Boundaries

The power of the Presentation is isolated by interface:

```text
PresentationCapabilities
├─ preview: PresentationPreviewEngine       # phase 1 implementation
├─ edit?: PresentationEditEngine             # later DOM editing
├─ export?: PresentationExportEngine         # later DOM -> PPTX
└─ persistence?: Host document service       # later workspace write-back
```

`PresentationPreviewEngine` Exposure to stable page-level contracts:

- `open(data)`: parsing binary and returning preview document.
- `pageCount` / `pageSize`: Page list and canvas size.
- `renderPage(pageIndex, container)`: Render a single page to the specified container and return to release handle.
- `getPageElements(pageIndex)`: returns a self-owned stable element model, including slide part, OOXML node id, type, name, text digest, bunds, z-order, and table cell coordinates; Only return to the current range slide-owned Element.
- `dispose()`: Destruction of document-level resources.

Caller cannot read third-party generation DOM , or interconnector styles to achieve business logic. Follow-up editor through independence `PresentationEditEngine` and stabilize the emulation ID modelling; Export by Independent DOM Done.

`renderPage` It's... `container` Must be independent of the React subnode. Third party renderer and its `dispose`/cleanup can only add or delete inside the node DOM; React management nodes, such as selfoverlay, suspended operating lines, must exist as brother nodes of leaf track, prohibition of co-containers with renderer or ref to avoid command clean-up damage DOM Ownership.

## Structured Reference and Composer

```text
Preview source bytes + source metadata
  -> sha256 source fingerprint
  -> PresentationPreviewDocument.getPageElements(page)
  -> explicit selection overlay
  -> PPTX_ELEMENT_REFERENCE_ADD event
  -> focused/primary ConversationComposer
  -> chip + hidden `# Presentation element comments:` prompt tail
```

Quote minimum structure:

```text
PptxElementReference
├─ id
├─ workspacePath / workspaceIdentity / remoteSessionId
├─ sourcePath / sourceTitle / sourceFingerprint
├─ slideIndex / slidePart
├─ nodeId / nodeType / nodeName / bounds / zIndex
├─ rowIndex? / cellIndex?                  # table-cell only
├─ text? / selectedText? / comment? / textFingerprint?
└─ capturedAt
```

- `sourceFingerprint` For full preview bytes `sha256:<hex>`No, it's not. size/mtime the approximation.
- Authority key is... `sourcePath + sourceFingerprint + slidePart + nodeId`; I'm gonna need more, table cell. `rowIndex + cellIndex`. `nodeName` Complete `text`,`textFingerprint` (b) The fact that the United Nations is not a party to the Convention, and the fact that it is not a party to the Convention, and the fact that it is not a party to the Convention; `selectedText` It is not possible to get the message out of the media. `comment` Only expresses the user ' s opinion on the change of the element; Neither of them is involved in positioning or conflict verification. Agent You must first have the full text of the elements and then combine these two upper and bottom text segments to transmit them to `update-text` to replace the text with a complete text, which does not allow a substring or modification to be considered independent OOXML Objective.
- Model semantic of the newly sent prompt end-coding review of the code, entitled `# Presentation element comments:`And... JSON Previous fixed declaration: each non-empty `comment` Both are individual user-modification requirements for the reference to this article, which must be dealt with article by article and must prohibit cross-reference mixing. Statement and `comment` Fields go directly to user programt, without model loading PPTX skill. History `# Presentation elements:` JSON The tail block continues to support insoluble, but the new reference no longer generates the old title.
- Composer/ Chip's suspended list follows the level of the code comment attachment: the element summary and position information is displayed after the non-empty `comment`, allows for checking the binding relationship between the reference to each element and the modification before sending.
- Prompt tail separated from attachment protocol, unpaved PPTX Binary; History user row counter-refer only shows the text and quote chip and hides the internal structure blocks. Self-use, CDC, Web element and presentation element use a fixed tailing order, and parser consumes in the opposite order.
- The source switch clears the viewer hover/selected (a) Status; Adds a reference reservation to the Composer until the user deletes, sends successfully or scope switches. Quote Not Ask snapshot/replayable Run the state.

State and time series:

```text
viewer idle
  -- enable selection --> selecting(no selection)
  -- click overlay ----> selecting(selected reference + anchored AI Edit bar)
  -- scroll/resize/zoom> floating bar follows transformed anchor
  -- AI Edit ---------> editing local instruction draft; composer unchanged
                       |-- arrow keys -> caret only; never paginate
                       |-- Esc while IME composing -> IME cancels candidates; draft kept
                       |-- cancel/Esc -> discard draft; return to AI Edit bar
                       `-- add to conversation -> composer receives immutable reference
                                                  with optional comment;
                                                  discard local draft and keep selection
  -- unsupported zoom -> viewer idle; floating bar closes
  -- page/source change> clear local selection
  -- Esc(no draft)/disable -> viewer idle

composer(scope A, focused)
  -- add matching A --> append/dedupe chip
  -- add scope B -----> ignore
  -- open reference ---> close viewer selection; open source file; try referenced page
                       |-- file missing -> file-missing toast
                       |-- page missing -> keep file preview + page-missing toast
                       `-- fingerprint changed + page exists -> navigate + stale toast
  -- send accepted ---> serialize tail, then clear A references
  -- blocked/error ----> keep A references
  -- switch scope -----> clear renderer-local reference draft
```

Reference Navigation Use renderer-local One-time request, not entering prompt, tsk snapshot or replayable runtime:

```text
PptxReferencePreviewNavigation
├─ requestId                         # repeated clicks on the same reference still re-locate
├─ pageIndex                         # zero-based, matches the reference slideIndex
└─ expectedSourceFingerprint
```

Code Viewer tab continues to press only `workspaceKey + sourcePath` Re-use; Common to file tree generation `file` source created with reference to reverse open `pptx` I'm sorry, source, if it leads to the same end. `.pptx` The path must be the same. PPTX Source key, cannot use the source type of entry as a different file identity. `requestId`, page numbers and `expectedSourceFingerprint` No one is allowed to enter the stable tab key. The new navigation request with the file drives only the loaded local page number state of the viewer and should not be reset range-read Or parse the whole thing. PPTX. Remote workspace continues to be carried with reference `workspaceIdentity` and `remoteSessionId` Most file service; Renderer, relay and desktopmain do not add files to read or navigate.

## Agent Resolver and Writeback

> Status: Inline document-skills Plugin aligned to market version `pptx` Production of skill, no longer distributed with packages `scripts/pptx_reference.py`. Resolver Compact (fingerprint verification, `--replace-source` and `--output` ♪ Crusade each other, ♪fail-closed Conflict management) remains the baseline for the design of this capability, but currently no built-in coverage; Preview Pane Structured Quote used to inject Composer, by Agent Side by side.

Official `pptx` Skill offers inspect-before-update (a) A narrow interface; Preview Pane still has read-only:

```text
reference from prompt
  -> pptx_inspect_element(source, reference)
  -> read one source byte snapshot and compute whole-file sha256
  -> locate slidePart + cNvPr@id (+ table cell coordinates)
  -> validate node kind/name/text fingerprint
  -> update shape text or table-cell text in a temporary PPTX
  -> reopen/validate ZIP + OOXML + target
  -> choose output policy
     |-- default structured-reference edit -> replace source path
     |-- user explicitly requests a copy  -> requested new .pptx path
  -> replace-source rechecks source fingerprint
  -> atomic replace selected output path
```

- The initial writeable range is sape text and table-cell Text; picture/chart/table Packagings can be precise, but there is no undefined generalization. The update command cannot treat the whole slide or similar text as fallback. Multiple references to the same source reference must be entered as a watch at a time on a temporary basis PPTX, the output cannot be overridden from the original file and the pre-reformation cannot be lost.
- File finderprint inconsistent, slide/node When non-existent, non-conforming type, table coordinates crossing borders, zero matching or multiple matching, must fail to match and alert users to reopen previews and re-select; Continued writing is prohibited.
- Fingerprint with OOXML Positioning/replicating must consume the same source bytes snapshot, and it is forbidden to have a Hash to open again by path, so that it does not co-issue the verification separation from the actual writing review.
- Agent Resolver must be in any ZIP Concentrating pre-screening before the entry is released: compression file does not exceed `64MB`, the non-directory entry does not exceed `4000`, single bar decompression size does not exceed `32MB`, the total decompression size does not exceed `256MB`,`ppt/media/` The total size does not exceed `192MB`, single bar compression ratio does not exceed `200:1`. The first five with Preview Pane currently read upper limit and `RECOMMENDED_ZIP_LIMITS` Alignment; Compression ratio is a resolver to prevent high compression entry consumption Agent/Host The independent boundaries of resources.
- Resolver must refuse to repeat entries, absolute path, backslash, NUL,`.`/`..` path and encrypted entries. Although the searcher won't depress the entry into the directory, the abnormal name will still break the button. OOXML Part locate and repackage consistency.
- slide XML Reading and archive heavy packing shall be carried out using fixed size segments and re-examining the individual bar/volume limit by actually reading bytes; It's forbidden to pass. `ZipFile.read()` Loads the media or embedded object in its memory. Overstretch and anomalies ZIP Return stable `pptx_update_failed`, where `reason` Yes. `zip_limit_exceeded` or `invalid_zip_entry`, and shall not produce an output.
- Preview Pane Structural Elements Reference Edition Default Overriding Reference `sourcePath`; User explicitly requests Save as, Save as, or Assign New `.pptx` . A copy is only written when you have a path. The default value is only structured reference editing, non-proliferation to normal PPTX Create, convert, convert, PDF Export or future raw editor.
- Overwrite source file must be visible `--replace-source`, save copy used `--output <path>` The two models are mutually exclusive; It is prohibited to interpret the missing output parameters silently as destructive overlay. Both models must be prepared and completed with a directory ad hoc file ZIP/XML/Target check.
- `--replace-source` The source path must be read and verified again before the final atom replacement `sourceFingerprint`. If it's outside, PowerPoint/WPS Or another one. Agent A new view has been saved during the temporary file generation, and a temporary file, a fail closed, and the current source file has to be deleted and the model based on the old view is forbidden to overwrite the new content.
- Overwrite mode does not automatically create backups or undo records; Users who need to retain the original draft must explicitly require a copy. Remote workspace execution by existing Agent/Host Workspace load, do not put IO into Renderer, relay or desktop main.
- OOXML Write only the above-mentioned narrow text replacement, and not PowerPoint without prejudice to editing, layout, animation or collaborative syntax.

### Write back status combination and cut

| Case ID       | Setup                                                                                        | Event                                                        | Expected result                                                                                                  | Status                               |
| ------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| PPTX-WRITE-01 | Single or same reference for multiple structured elements                                    | User does not specify saving policy                          | Use one-time watch `--replace-source`, temporary file verified atomic overlay `sourcePath`                       | accepted                             |
| PPTX-WRITE-02 | Structured Element Reference                                                                 | User explicitly requests to save, keep or specify a new path | Use `--output` New `.pptx` Source file remains unchanged                                                         | accepted                             |
| PPTX-WRITE-03 | Quote Post Capture Source File Changed                                                       | Update starts fingerprint not matching                       | Do not create a trusted output, hint to reopen preview and re-select                                             | accepted                             |
| PPTX-WRITE-04 | Initial verification passed, source file saved externally during temporary output generation | replace-source Fingerprint changes again before submitting   | Delete temporary output, retain external new access, return to stable conflict                                   | accepted                             |
| PPTX-WRITE-05 | Same source review contains multiple references                                              | Model Execution Changes                                      | Allow only once `update-texts` Watch, no one-by-one coverage leads to the loss of front-line changes             | accepted                             |
| PPTX-WRITE-06 | Normal PPTX Create, convert, convert, PDF Export or Future Native Editor                     | Uncarried Preview Pane Structured Reference                  | Do not inherit this section overwhelm the defaults and continue to comply with each other artifact/save contract | Pruned: Independent product boundary |

## Data and process boundaries

```text
PreviewPane
  -> workspace-scoped IFileService.stat(path)
  -> readFileRange(path, offset, length)
  -> Uint8Array
  -> PresentationPreviewEngine.open()
  -> preview DOM
```

- Path execution continues to be used `workspacePath/path`.
- Workspace, quarantine continues. `workspaceIdentity?.trim() || workspacePath`, the remote link is maintained `remoteSessionId`.
- Cell phone. `/remote` Pass. shared-host A file service for the desktop window already exists for attachment; Do Not Create Independence local/remote Host or Agent runtime.
- Document preview and non-conversion task without sending references continuous/replayable (a) The flow of information; Structured text after sending transfers along existing conversion paths, no new relay/main Business status.
- `pptx-renderer` Need complete Array Buffer. First period by `256KB` Can not open message `64MB`; Old Far End Missing `stat.size/readFileRange` # When only the existing ones are returned # `readMediaPreview` It's... `8MB` Compatible access. This version's deviation can't be made by Renderer again. `stat` Elimination: Old Host will not return to real size and has no range capability.
- Old far end. `readMediaPreview` Overlimit error must be map to PPTX Exclusive, internationalized `8MB` Compatible upper bound file, not reusable `64MB` The file misrepresents the real threshold and does not show the absolute path to service return directly to the user.
- Division reading must meet " Actual read bytes equal to the first time `stat.size`"No change; Empty chunk or read twice after finished `stat.size` Changes are processed incompletely by the file, and the cut-off buffer cannot be handed over ZIP The solver.

## Performance and resource management

- PPTX React components and `@aiden0z/pptx-renderer` Must be lazy and not enter the initial bookle of the normal code/photo preview.
- Parsing Usage `RECOMMENDED_ZIP_LIMITS`, lazy slide and lazy media capacity.
- The main preview only mounts the current page; The one that calls the ender handle when cutting and unloading pages `dispose()`.
- Thumbnails are mounted on the IntersectionObserver close screen, releasing slide handle when off screen.
- Release all pictures while document switching or Pane unmounting URL, chart examples and font resources.
- Document resolution and page rendering must be tied to the current viewer generation. Toggle or unmount documents, even old `open()` / Reader Handle `ready` Promise completes or fails, and can only release old resources and no longer write to the current viewer status of document or load error.

```text
generation N             cleanup / data changed             generation N+1
open(N) ────────────────> invalidate N + dispose handles ──> open(N+1) -> render(N+1)
render(N).ready ── late reject ─────────────────────────────> generation mismatch -> ignore
open(N) ───────── late resolve ─────────────────────────────> dispose old document -> ignore
```

- `readFileRange` There is no bottom abort protocol; After switching documents at each renge RPC Checks the missing status of effect on return and immediately ceases subsequent readings and the old source status writing.

## Errors and Logs

- File does not exist, `64MB` Universal maximum, old far end `8MB` Compatibility caps, incomplete reading, other reading failures, and parsing failures show internationallyable read-only errors.
- Other PPTX If the read error contains the current source file path, only the file name is retained in the user-visible file file file; Full path only allows access to local logs, preventing cell phones `/remote` or a remote workspace exposes the service-end directory to an interface.
- UI Log Unanimously Passes `packages/ui/src/logger.ts`; No direct call. `console.log` or `window.pixcode?.log`.
- HF-by-node rendering of the production log; The first issue records only one loading/decomposition failure.

## Provision for follow-up capacity

- DOM Edit: Text, Move, Scale, Delete, Level and undo/redoby `PresentationEditEngine` Manages the command status.
- The current context hovers only achieve " AI Edit ", without displaying a disabled or occupied format control. The future only corresponds to the other. `PresentationEditEngine` The actual available line edit action can only be added to the same line when the status capacity exists; `canSelect`,`canReference` and `canMutate` The separation must continue.
- Export: `PresentationExportEngine` Consumption Regularization DOM, output new PPTX Copy that.
- Preview Pane Original Saver: If you join the future, you must add workspace-scoped Host Documentation Service, responsible for edit case, source fingerprint, conflict check, temporary file and atomic replacement; Do Not Expand `IFileService` Undertakes editorial services.

## Authentication

Automation checks:

- `.pptx` Path recognition, source upgrade and size limit.
- `.pptx` and XLSX, DOCX . The generic external open button maintains the same display, disablement and terminologies.
- The pure logic of turning pages, page numbers, scaling camp.
- The old resolution is released when the document is changed continuously, and the lateness of the old page to render error does not contaminate the new document status.
- Watcher must be ahead of the first PPTX Read access; Release subscription and call after closing tab or switching source `unwatch`.
- Target file event triggers readout and other clearly identified path events from the same directory are filtered; Unknown path event compatible with old Host and conservatively reload.
- Continuous watcher event is used latest-wins Generation, old read successes, failures and closing of reads do not cover new reads.
- Automatically reset the page number, zoom, element selection mode, selected elements and unrecognized AI editing drafts after success; Composer quotes unchanged.
- Element model filter, table cell bases, z-order hit-test, source cleanup.
- Quote payload verification, workspace/remote/scope Segregation, precise deweighting, prompt sequencing and introlysis.
- Draft with the button/keypad navigation of the historical reference entry, removal of button event segregation, re-positioning with the file tab and repeat request.
- Exit element selection before navigation; (a) Effective page location; File does not exist, page number does not exist, independent feedback for change of file.
- Navigator with file number does not read again PPTX; Cross-document navigation continues to use existing rooting to clean and belated to protect the results.
- Selected text to keep complete elements `textFingerprint`,`selectedText` (a) Access to the Composer context without prejudice; Part of the electoral district. shape/table-cell Quoting still completes inspect and complete text update.
- Findrprint mix, node/miss, shape text and table-cell Update, interim document validation.
- `--replace-source` and `--output` (a) mutual reticence; (a) The original path covers successfully; Maintain external new view when submitting pre-source fingerprint changes; Keep the source document as it is explicitly saved.
- Chinese English text and UI fonts token.
- `pnpm typecheck`,`pnpm lint`.

Artificial UI acceptance:

- Disktop Local, SSH/WSL/Docker Remote workspace.
- Cell phone. `/remote`.
- PixCode Light / PixCode Dark.
- Normal, graphic, SmartArt, embedded fonts, large files, damaged files.
- Thumbnail selection, previous/subpage, page number jump, buttons and shortcut scaling.
- The selection mode is non-polluted with a common hyperlink click; Overlap elements, table cell, cut/cut files, add/delete Composer Chip.
- Click on the specific quote from the draft and history userrow; Repeated clicks on documents; Select mode to close before positioning; Missing files, missing page numbers and fiderprint changes last; Preview Pane is still active when you can locate files only.
- Desktop Master Composer and split screens other than Focused Composer, mobile phones `/remote` shared-host The scene is isolated.
- PPTX, XLSX, DOCX The visibility, disablement, prompting file and actual opening results of the outside buttons are consistent.
- PowerPoint/WPS In situ saving and temporary file rename saving trigger heavy load; Keeps the final version continuously.
- Opened files are deleted and rebuilt to recover; Closes the tab and does not trigger Host Watcher or file reading.
