# File Tree HTML Internal Browser Open

## Objective

File Tree Right Key menu to Local `.html` / `.htm` The file provides the action " Open with an inline browser ". Action is generated using absolute path of the file `file://` URL, and hand it to the current right side of Browner side; Browser converts it to the main[Controlled HTML Preview Address](../browser-use/local-html-preview.md) After loading.

## Boundary of conduct

- Only local desktop file tree displays the action; Remote workspace Do not show, avoid misusing remote paths as a cost machine `file://` Documentation.
- Only file type is `file` And expand it by `.html` / `.htm`, which is displayed; The directory, Git deleted virtual files are not displayed.
- URL Generate reuse UI Layer Path Tool `toFileUrl()` Promise. macOS/Linux `file:///...` With Windows `file:///C:/...` Can be received by a built-in browser.
- Open the browser and still go. `handleOpenBrowserUrl()`, the existing Browner side pane creates tab, validates URL And navigation, not allowing the file tree to operate directly webview.

## Authentication

- Browser Safety and Resources Loaded by `packages/desktop/test/e2e/browser/files/browser-local-html-preview.test.ts` Validation; Keep the file tree entrance current HTML Type judgement.
- The change is not modified PixCode session/task realtime, snapshot, queue, replayable/continuous Semantics.
