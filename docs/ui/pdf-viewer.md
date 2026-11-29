# PDF Viewer

`packages/ui/src/components/ui/pdf-viewer.tsx` It's generic. `PdfViewer` Read-only PDF Preview component, based on dependency `react-pdf` Covered. The components are only for rendering and browsing, and do not assume editorial and comment capabilities; PDF Data is imported by the caller.

## Render

- pdf.js Worker through Vite `?url` Import `pdfjs-dist/build/pdf.worker.min.mjs`, set once when the module is loaded `GlobalWorkerOptions.workerSrc`;`?url` Type declaration by `packages/ui/src/assets.d.ts` Provision
- Designtop use pdf.js Default build. Web Build on `packages/web/vite.config.ts` Middler `pdfjs-dist` Main entrance and above Worker path arias to the same version `pdfjs-dist/legacy/build/`, the main thread and the Worker of the old browser is available pdf.js Required Run-time API; The component source code does not feel the switch. See the reasons and scope. `docs/web-remote-control/web-browser-support.md`
- The Vite construction of Desktop and Web must be based on `pdfjs-dist/cmaps` Publish to the current build site `pdfjs/cmaps/`.`PdfViewer` Use the same set of module-level stabilization options for all source(sizing and range), transfer `cMapUrl` and `cMapPacked: true`;\_Other Organiser `UniGB-UCS2-H` Waiting for predefined CCMap without embedded character map CJK PDF Yes. pdf.js missing non-Latin text. CMap requests to read only the application of its own static resources and not to workspace file service, Host/relay Or task. continuous/replayable Message link
- `source` Prop Accept `string`(URL / data URL),`Blob`,`ArrayBuffer`,`Uint8Array`, as well as the range variant used for loading large files on demand. `{ totalBytes, initialData?, requestRange(offset, length) }`; Internal memoize react-pdf It's... `file` Inserts a reference to avoid the reference changes triggering the reloading of the document. Binary input will copy one and then hand it over. pdf.js, to prevent the worker transfer from holding the caller's buffer to detached
- Range internal construction pdf.js `PDFDataRangeTransport`(`requestDataRange` → `requestRange` → `onDataRange`) and open with modular constant options `disableAutoFetch` / `disableStream`,`rangeChunkSize = 256KB`(with service level) `readFileRange` , only drag the bytes required for the current page as needed; Shows and retraces the failed file when the segment request fails `onLoadError`, when document toggle/ unmount `abort()` Transfer
- Single-page mode: only current page is rendered once; Scroll the content area itself when page size exceeds the container, and centre the level when page size is smaller
- Keep the text layer open to support the selected copying; Comment/Link Layer Close, Avoid PDF Inline link trigger window whole navigation at desktop end
- Loading, loading failed and empty documents render text tips; It's approved. `labels` Prop Injection (default English), components not directly dependent on intl
- Switch `source` Reset to page 1, scale 100%
- Component by `packages/ui/src/previewPanePdfContent.tsx` I'm not going anywhere. I'm not going anywhere. react-pdf Do not enter master

## Bottom operating area

- Layout: `border-t` Separated, controls centered: previous page button, page number input + `/ Total pages`, next page buttons, dividing lines, shrink buttons, zoom percentages, zoom buttons
- Scale: Default `100%`, button step long `25%`, Scope `25%`–`400%` Disables the corresponding button when reaching the boundary
- Page Turnover button: Page 1 Disables one page and page 1 disables the next page
- Page code input: controlled draft values, Enter or focalless submissions; Parsing failed to return to the current page. Clap to active range when crossing
- Disable the whole area control when the document is not loaded

## Turn Page Interactive

- Keyboard: Component Container `tabIndex=0`, after getting the focus `ArrowLeft` / `ArrowRight` (a) Turn back the page; Focus does not intercept the arrow key while within the page number input box, and maintains the input frame cursor synonym
- Wheels only scroll the contents of the current page and do not engage in page flipping
- Scroll back to the top of the page (button, keyboard, page number jump)

## Zoom Interactive

- Modifier Key + Roller Continuous Zoom: macOS Tie `command`, the rest of the platform Windows/Linux♪ Tie it down ♪ `ctrl`, platform determines reuse `isAppleKeyboardPlatform`
- Scale `exp(-deltaY * 0.002)` Continuous changes (compatible touchboard small HF delta and mouse wheel one large delta), shared with buttons `25%`–`400%` Scope
- Modifier key + wheeling is the only way to get away and `preventDefault`, no more scrolling page content; React `onWheel` The commission is passive, not listening. `preventDefault`, so hang non-passive original wiel listening on the scroll container
- Do not register zoom listening before loading the document, consistent with the operational area control disablement
- ** Preview - Submission of two-part rendering (sflashproof)**: react-pdf Yes. `scale` The canvas is hidden and emptied when the change occurs until it is done with an aniso-spinning, and continuous submission leads to constant flashing of the picture. So the multiple rate is split. `displayScale`(target values seen by users, wheel/button update in real time) and `renderScale`(Really passed to `<Page>` Value: Page layout box during gestures press first `displayScale` It's finally wide and it's re-used inside. `transform: scale(displayScale / renderScale)`,`transform-origin: top left` (b) Making instant previews; Stop. `200ms` And then once again. `displayScale` Submitted as `renderScale`. The target layout box will remain the same size before and after submission and will avoid shaking the page as it moves from neutral to horizontal scroll dynamics. Zoom percentage display binding `displayScale`.
- ** Two buffers at the submission stage**: `<Page>` The scale key will unload the old canvas, and the new canvas will be hidden before the scale is finished. Copy the currently drawn canvas to the cover layer before submitting and use the target layout box to be wide; New canvas `onRenderSuccess` . Remove the cover after arriving. The old pixmap covers are shared with the new canvas with the same upper left angle and target size, with no blank frame or apparent error in button scaling, continuous rolling wheel scaling, and rapid change of target multiplier.
- ** pointer scroll anchor**: change key + record the bottom pointer before the wheel scale PDF (a) The coordinates of content points that are unified; `displayScale` Update, target layout box is finished and rearranged. `useLayoutEffect` Center fixes by new location `scrollLeft` / `scrollTop`, ensure that the same content remains below the pointer as far as possible. When the zoom button does not have the pointer coordinates, use the centre of the view. Real canvas submission no longer used `scrollWidth` Half of the margin is compensated for work done, as the layout box remained stable before and after submission.

## Relevant documents

- `packages/ui/src/components/ui/pdf-viewer.tsx`: Component realization (including) `PdfViewerRangeSource` and `PDFDataRangeTransport` Fitting)
- `packages/ui/src/components/ui/usePdfZoomOverlay.ts`: zoom layout, canvas double buffer cover for pointer anchoring and submission
- `packages/ui/src/previewPanePdfContent.tsx` Lazy load access layer for preview pane
- `packages/ui/src/assets.d.ts`: Vite `?url` Type declaration for resource import
- `packages/services/src/file/fileService.ts`:`readFileRange` Sub-reading and `stat` It's... `size` Fields (source of data loaded by Range)
- `docs/ui/preview-pane.md`: preview pane `pdf` source assigns to data loading policy
