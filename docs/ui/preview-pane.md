# Preview Pane

## Objective

Preview Pane on the right for preview tools to call in side pare tab, links to files and workspace files. It is only responsible for displaying, not for the direct interpretation of business syntax; Preview data by `packages/ui/src/lib/codeViewer.ts` ♪ And call the equation ♪ `CodeViewerSource` Later in.

## Supported Preview Type

- `file`: Read the actual file content by path; Up to `256KB` , and displays localized big file tips when the upper limit is exceeded; Binary files assign specific previews by file type (currently graphics, media, PDF, PPTX) Unadapted types still display unforeseeable hints
- `text`: Directly render the contents of the text in the memory, press `language` Highlight using code
- `patch`: Rendered diff / Patch, retain additions and deletions
- `image` Read media previews and display pictures; Current Recognition `apng`,`avif`,`bmp`,`gif`,`ico`,`jpeg`,`jpg`,`png`,`svg`,`webp`
- `media`: Use primary `video` / `audio` Control Preview MP4, MOV, WebM, M4V, MP3, WAV, M4A, OGG, Opus, FLAC and WEBA; Disktop Local File is authorized `pixcode-media://` URL, Desktop SSH/WSL/Docker Document by Host Loopback HTTP Range Proxy, cell phone. `/remote` Use only workspace-scoped Small Files Inline Read
- `pdf`: Render PDF Read-only previews; Current Recognition `pdf` Only preview capacity is provided and no editorial capacity is provided. Create all portals centrally `file` - Oh, my God, thanks, by PreviewPane. `resolvePreviewPanePdfSource` Inert to `pdf`(Systems with the upgrade mode of image), guarantee the tab key to go all `file:{path}` Go heavy. Loading data away `fileService` in the following paragraphs: `stat` Get size; less than `2MB` Loop `readFileRange` Pull the full amount, and the excess will be handed over. pdf.js (a) Range, load as required), no maximum size of the slotting; Old Far End (Performance)`stat` Do Not Return `size` Back to base 64. `readMediaPreview` Old channel, keep its 8MB cap
- `office` Preview in read-only mode `.xlsx`,`.xlsm`,`.xls`,`.docx` and `.doc`; Excel to `.xlsx` To fully support the path, `.xlsm` / `.xls` This post is part of our special coverage Global Voices 2011. `.docx` / `.doc` Unifiedly to Word Renderer. `.xlsx` Prioritize in-streaming of plugin panels when available `spreadsheets` View panel, Preview Pane only `.xlsm` / `.xls` See you with the back path. [office-file-preview](office-file-preview.md) ..of the entry section.
- `pptx`: Render PPTX Read-only previews; Current Recognition `.pptx`, with a list of vertical thumbnails to the left and a preview of a single page to the right, with a bottom toolbar providing a flip page, page number jump and scaling. All portals are still created `file` source, upgraded from PreviewPane inertia to `pptx` Keep moving. Keep moving. `file:{path}` Go heavy. Phase I only achieved `PresentationPreviewEngine`, edit, export, and write back only the layer interface. New Host Use `64MB` (a) The ceiling; Old Far End Missing `stat.size/readFileRange` Keep `8MB` base64 compatible cap and display independent localized tips instead of misrepresentation `64MB` Or go through a remote path. For more details. `docs/ui/pptx-preview.md`

## File & Text Rendering Rules

### Native Media Control Theme

- `video[controls]` / `audio[controls]` Follow the existing application in a uniform fashion `.dark` Theme Class Settings `color-scheme`: Light colour is `light` Dark color. `dark`. Continue `applyTheme` Yeah. PixCode, old version preferences and system resolution, not read system preferences alone.
- The rules are loaded by the UI public style portal, covering Preview Pane, chat attachment bullet windows, shared media previews and cloud media Hero; None `controls` The thumbnails are out of range.
- Style definition in `packages/ui/src/nativeMediaControls.css`by `packages/ui/src/styles.css` Import; The theme is still analyzed by `packages/ui/src/useTheme.ts` It's... `applyTheme` Responsible.
- Desktops and mobile phones share styles. Change only the look of the browser's primary menu and controls, and keep the play, speed selection, media loading and remote data paths.
- macOS Keep video menus locally dependent on packing `en.lproj` / `zh_CN.lproj`; Themes styles cannot replace language package fixes.
- Validation requirements: Single-reading of actual media styles, covering deep-seated themes with System, Desktop/Web Surface and uncontrolled thumbnails; Real Electron validates the English-language overflow menu and speed submenu, and checks the dark theme switch under desktops/blank screens.

### General Rendering Rules

- `.md` / `.markdown` File markdown text source default to preview mode, switch to source code for more menus
- `.svg` Documents and tapes `.svg` Text text for path by default SVG Preview, to which codes can be switched; You can continue to use automatic line break switches after you have reached code mode
- Picture preview using 4px Marseille background, content area reserved `p-10`; The bitmap is shown by default by natural size, file name belt `@2x`,`@3x`,`@1.5x` When the multiplier is equal, it is converted to a multiple. CSS (a) Showing the size and continuing to be bound by the maximum width of the packaging; SVG As vector chart by container `contain` Fitness, non-participant digitisation rate
- Office File Passed workspace-scoped `fileService` Read full binary content, cross RPC (b) A maximum of 25 MB; Renderers and WASM Assets are loaded lazyly by file type, avoiding an additional first-screen burden for regular text, photo previews
- Excel Preview with Current PixCode Light / Dark theme; DOCX Pages remain in white-paper semantics, desktop and mobile phones can be accessed in the preview container by scrolling to the full content
- Common code files use syntax highlighting based on Shiki tokens, with more menus providing automatic line break switches
- Code Source Rendering to Line-by-line Structure: Each line contains unselectable `line` Line Numbers and Selected `code` Content Area
- Scroll horizontally `line` Line-numbered areas to be static; After opening the automatic line break, only `code` Content area participation in line break
- Normal text/code files to `256KB` To preview the maximum: read and render as a single complete document within the upper limit, guaranteed UTF-8 Decoding, line numbers and scrolling context continuous; Do not render local content when exceeding the limit, show localized hints and guide users to open with other editors
- `256KB` The upper limit limits the preview of the normal text/code only; PDF, PPTX and Office files continue to use their respective binary reading, size limits and rendering links
- `.pdf` File Entry PDF Read-only previews, page-by-page rendering and support for scrolling browsing; No source view switching, no editing, comment capability in current version
- Word, Excel, PPTX and PDF The document preview must be displayed at the top of the generic titlebar `border-border` (a) Horizontal dividing lines; The usual code, pictures, Markdown previews, etc., are maintained in the unseparated title bar.
- `.pptx` File Entry PPTX Read-only previews, with only selected pages mounted in the main area; No source view, built-in editing, export, or saving capability provided, but topbars retained with XLSX, DOCX Same generic " Open in external editor " button that does not belong to Preview Pane internal editing or writing back

## Path Processing

- Preview Pane will be standardized at the entrance. `CodeViewerSource`, in the local path URI Conversion, for example `Auto%20Snake` Show and read as `Auto Snake`
- The same norm will be applied before side pane generates tab key, avoiding the same file because `%20` Both writings and spaces were opened into two tabs.
- Paths are used only in path syntax such as file reading and writing, opening the editor; Workspace, quarantine is still in place. `workspaceIdentity?.trim() || workspacePath`

## Link to file with line numbers

The local document link in the main chat message text can be used with line numbers, line number slots or segments. Click to open the file, locate and highlight these lines in Preview Pane.

In the words:

- Single-line, three writings having the same effect: `a.ts:42`,`a.ts#L42`,`a.ts:42:5`. Column numbers are only deciphered and not used for positioning.
- In the continuum, the three writings have the same effect: `a.ts:30-35`,`a.ts#L30-L35`,`a.ts#L30-35`. Line 30-35 is full of light.
- Multiple paragraphs: `a.ts:30,40`,`a.ts:30-35,40-42`, the paragraphs are separated by a commas in English, each of which is a single line or compartment. All segments are highlighted and positioned to the first segment. `#L` Writing does not support more paragraphs.
- Line suffix is only at the end of the path, and the whole is by number, `-`,`,` (a) The composition is broken down by line number; Windows Disk `C:/a.ts`) and other colonized documents are treated on a path-by-path basis.

Validation and cut-off (by the actual number of lines in the file, completed by preview):

- End line is smaller than start line (e. g.) `:35-30`): Handle in single line, only highlight row 35, not swap.
- End line goes beyond the end of the document: to the last line. For example, 150 line files, `:140-999` Highlight the 140th to 150th row.
- Start line is less than 1 or more than the number of file lines: this paragraph is discarded. When all paragraphs are invalid, they are shown from the beginning of the document, not highlighted, and no errors are shown.

Positioning rules:

- Positioning range: from the first line of the paragraph to the largest end line of the active paragraph.
- (a) The total width is medium when the altitude does not exceed the visible area of the rolling container; When the visual area is exceeded, the starting line tops. Single-line is a one-line situation, so it is a one-line situation.
- Change the location of the document link only. Code Review (CAD)`code-review` The rule does not affect the usual starting of the occupation.

Highlight rule:

- The first paragraph uses the CodeViewer selected line style (in which you can use the CodeViewer). `@pierre/diffs` It's... `selectedLines`, only one continuous area is supported)
- And the rest of the paragraph goes with `unsafeCSS` Injecting the same style variable as the selected row, press `data-line` / `data-column-number` Take a roll call. The code base colour, line number bottom colour and line number text color are all consistent with the first paragraph, with deep and shallow themes following `@pierre/diffs` It's... `light-dark()`.
- When the user drags a new line in the preview (starts with comments), the selection style gives the draft comment the choice, and the other paragraphs are removed from the light, so that only a few are highlighted.
- The rest of the infusions cover up to 2000 rows (cumulative by the sequence of the segments in the link, after renumbering). The line above the ceiling is not injected into the additional highs and remains engaged in positioning ranges; The original selection style for the first paragraph is not affected by the ceiling. The code line and the line number are merged into one. `:is(...)` Rule (which differs from the selected variable) is only regenerated when the content of a line number changes.

One click to position only once:

- Each click on the link to locate it. CodeViewer, we'll get this back when we're successful. `focusRequestId`, the side panel state puts it on the preview tab (`appliedFocusRequestId`) and the request does not trigger a rolling.
- Then CodeViewer re-mounts (toggle preview tabs again, side panel folds and expands, window resize) or file content refreshs, and previews no longer automatically roll into the link line, keeping the user ' s current position or previewing the original rolling recovery logic. Highlight Follow `lineRanges` Reservations are not relevant to whether they have been located.
- Another click on the link will generate new `focusRequestId`, as opposed to recorded on tab, the repositioning is still taking place; The same line will be repositioned once again.
- The location tags only exist in the memory status of the side panel (with the life cycle of the tab), do not drop the disc, and do not reset after restarting. It writes on tab instead of rewriting tab's source: rewrite the source will allow previews to reread files and reset Markdown/SVG View mode.
- Markdown, SVG CodeViewer does not render and requests remain unexecuted while in rendering preview mode; This is the time when the user cuts to the code view.
- Code Review (CAD)`code-review` It doesn't work like that.

Other:

- Preview of the same file when the tab has been opened, click another line number link to the same document, re-click the tab, reposition and highlight it. One more link and repositioned.
- The link without line numbers appears from the file at the beginning of the file, without highlighting any line.
- Only effective for code views. Markdown, SVG When you are in rendering preview mode, do not locate; Pictures, PDF, Office, etc. do not preview lines.
- Data links (the only source is `lineRanges`):`resolveMarkdownFileLink` Parsing `lineRanges`(Retains the opening and ending lines in the original formulation; `lineNumber` is the first line starting with a single line only) `MessageFileLinkTarget.lineRanges` → `buildFileLinkLineFocus` Discard the start line smaller than 1, change the end line smaller than the start line to a single line, generate `FileCodeViewerSource.lineRanges` and each click on the newly generated `focusRequestId` → `previewPaneContent` Interrupt and discard invalid paragraphs by number of file lines, to `CodeViewer` Pass `focusedLineRanges`(Highlight) and not yet implemented `focusRequestId`(positioning). `focusRequestId` Each click is different, so repositioning is triggered when the tab is reused; The request was executed by tab `appliedFocusRequestId` Filters out; No timers.
- Before the message is rendered, the link to the file is set once (in English)`formatMarkdownFileLinkTargetHref`) Inter- and multi-part uniformly recast as a colon ()`#L30-L35` → `:30-35`), don't lose the part.
- Outside: Positioning of toolcards (Read, Edit, etc.) when previews are opened, external editor jumps.

## Bread crumbs.

- Top bread crumbs should be given priority by the current workspace as `workspace -> Table of contents -> document`
- Long path using a horizontal scroll without compressing the filename area
- After initial opening or switching source, the breadcrumbs will by default roll to the rightmost side, giving priority to the end directory and filename
- Show edges only when there is a scrollable content; On the left, middle, and right, show the right, the double, and the left side, respectively.

## Relevant documents

- `packages/ui/src/PreviewPane.tsx`: pane shells, bread crumbs, view switching and file reading life cycle
- `packages/ui/src/components/ui/code-viewer.tsx`: General `CodeViewer` Shiki code to view components, which are line-by-line rendering, sticky line numbers and line-repeated strategies; side pane and subsequent markdown code block reuses the same entry
- `packages/ui/src/components/ui/pdf-viewer.tsx`: General `PdfViewer` PDF Read-only preview components for page-by-page rendering and scrolling browsing; By Preview pane `pdf` Source Assigned, does not assume editorial capability, as detailed `docs/ui/pdf-viewer.md`
- `packages/ui/src/previewPanePdfContent.tsx`: pdf hard-copy packaging, lazy load `PdfViewer`(react-pdf It's bigger, it's only open for the first time. PDF Bundle)
- `packages/ui/src/previewPanePptxContent.tsx`: pptx text wrapping, lazy load PPTX Preview component and `@aiden0z/pptx-renderer`
- `packages/ui/src/lib/shikiHighlighter.ts`: General Shiki Highlight Cache and Step Token & Access, Avoid `components/ui` Dependency `ai-elements` Details of implementation
- `packages/ui/src/previewPaneContent.tsx`: Press `CodeViewerSource` Type Assign Body Rendering
- `packages/ui/src/previewPaneOfficeContent.tsx`: Office Binary decoded, lazy load and unified error boundary
- `packages/ui/src/previewPaneOfficeXlsxContent.tsx`: Excel Rendering & Theme only
- `packages/ui/src/previewPaneOfficeDocxContent.tsx`: DOCX Parsing, white paper theme and responsive packagings
- `packages/ui/src/lib/officeFilePreview.ts`: Office Extension Recognition and Base64 Decoding
- `packages/ui/src/lib/codeViewer.ts` Preview source type, tool call preview extraction, language and image type recognition
- `packages/ui/src/lib/codeViewerSource.ts`: Code Viewer source path regularization
- `packages/ui/src/lib/workspaceSidePane.ts`: Code Viewer tab key generation and reuse
- `packages/ui/src/plugin-ui/officeViewerOpen.ts`:`.xlsx` File Opens to Internal Spreadseets View Panel by Table, Capable Doors and Documents
- `docs/ui/office-file-preview.md`: Office file preview of boundaries, status combinations and authentication compacts
