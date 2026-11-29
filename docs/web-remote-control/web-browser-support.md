# Web Browser Support Range

`packages/web` Products (distant control) `/remote`, share pages, Web login) run in the user's own browser, and the version is out of our control. Desktop Electron carries a new version of Chromium, which is not covered by this document.

## Minimum version

| Layer           | Minimum version                               | Source                                                                                    |
| --------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------- |
| JS Syntax:      | Chrome/Edge 111, Firefox 114, Safari/iOS 16.4 | Vite 8 Default `build.target: "baseline-widely-available"`                                |
| CSS             | Chrome/Edge 111, Safari 16.4                  | `packages/ui/src/styles.css` Theme Token Directly Used `color-mix()` It's not faded back. |
| JS Run-time API | Ibid.; Table 1 API \_Other Organiser          | `packages/web/src/main.tsx` Starting with core-js Import; pdf.js See below                |

The formal range of support is: Chrome/Edge 111+. Browser below 111 is not committed to use: only to ensure that common pages are not missing API And the collapse, the border, part of the background color may be missing, PDF Preview is not validated on these versions.

## Polyfil Rules

Vite only converts and does not fill running times API. Code or relying on API If higher than the grammatical baseline above, must `packages/web/src/main.tsx` Start with as required core-js , and then select the individual module(s). `core-js/stable/<namespace>/<method>`) does not include the whole package.

| API                          | Original Initial Version (Chrome) | User                                  |
| ---------------------------- | --------------------------------- | ------------------------------------- |
| `Array.prototype.toSorted`   | 110                               | `packages/ui`,`packages/web` Multiple |
| `Array.prototype.toReversed` | 110                               | `packages/ui`                         |
| `Object.groupBy`             | 117                               | Third-party dependence chunk          |

- polyfill import must be placed `packages/web/src/main.tsx` All other imports before. ES modeule executes in the order in which the other modules are valued API Ready.
- core-js First, check the originals, and the new browser does not overwhelm the originals.
- Only `packages/web` Introduction; `packages/ui` The modules are not charged with filling the environment and are not carried on the desktop end.
- Add a new one outside the above table and above the grammatical baseline API , sync to update this table and `main.tsx` . pdf.js It's used. API Not included in this table, see the following section.
- `AbortSignal.any`(Chrome 116) Not to fill the polyfill, `packages/web` Do not call directly. When combining caller cancellation with request period, use `AbortController` Add `setTimeout`, the duration covers the text reading completed; Remotely requested reuse `withWebRemoteControlHttpSignal`, Web login in `webRegionalOAuth.ts` The same text is used in the inner text. `AbortSignal.timeout`(Chrome 103) Within the baseline, directly available.

## PDF Preview pdf.js)

pdf.js Run in two separate global fields: the main page thread, and `packages/ui/src/components/ui/pdf-viewer.tsx` Pass. `workerSrc` Separately loaded workker. `main.tsx` The polyfil only modifys the main route to the global level, not into Worker.

`pdfjs-dist` The default build is called directly on both sides `URL.parse`(Chrome 126) and `Promise.withResolvers`(Chrome 119). Main Course `getUrlProp()` Call before creating Worker `URL.parse`, so string URL(blob/http/httpsHere Chrome/Edge 111-125, right up and out. `TypeError`, session area crashes. Even if the main line is filled. `Promise.withResolvers`, the Uint8Array and Range data sources can only be shown as a main route to degrad after the Worker has failed to start; Only fill in the main thread `URL.parse` The real Worker, the range data source will be missing again because of Worker `Promise.withResolvers` Failure.

Therefore Web Build Replace pdf.js Official legacy construction:

- `packages/web/vite.config.ts` With two exact matches, lias, put `pdfjs-dist` Main entrance and `pdfjs-dist/build/pdf.worker.min.mjs` Replace `pdfjs-dist/legacy/build/` . Legacy built main thread file and Worker file with each other core-js Pollyfill, both global fields are covered.
- The law has to match exactly. String Keys `"pdfjs-dist"` Matches the prefix and changes the Worker path to the wrong path.
- The main thread and the Worker must come from the same. `pdfjs-dist` version, otherwise the Worker version will reject the document.
- Only `packages/web` Switch. Desktop-end Electron uses default build, `packages/ui` Source code remains unchanged. dev server uses the same share of production structures as the one used in the construction of the plant; dev for both. `optimizeDeps.exclude` Exclude `pdfjs-dist` Otherwise, depending on the scan, it'll be on the tape. `?url` . The worker import is used as a pre-builder and failed.
- pdf.js It's... API This post is part of our special coverage Global Voices 2011. `main.tsx` Not anymore. pdf.js Introduce polyfil.
- Upgrade `pdfjs-dist` , the following regression scene is used to rescale it on a low-end browser.

## Back scene

- ZCT-2118215639243444224: Chrome 109 opens a remote control session, a round containing Hook execution records, `ConversationHookDetailsAction` Call `executions.toSorted` Throw! `TypeError`, the region's wrong boundary shows that "this interface has a problem."Add a polyfill after the session is properly rendered. E2E:`packages/desktop/test/e2e/conversation-session/hooks/conversation-session-hooks-mobile.test.ts`(HK-MOB-01, pending) with the default use of the new Chrome; Settings `PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE` You can specify a low-end browser.
- Chrome/Edge 111–125 Open by String URL For Data Source PDF Preview (e.g. by pasting in cell phone input box) PDF Annex, data source is blob URL), pdf.js Throw! `TypeError: URL.parse is not a function`.react-pdf Synchronizes the error in effect, and the entire session area is replaced by the wrong boundary with " This interface has a problem. "After using the legacy construction, PDF Normal rendering and using real worker. E2E:`packages/desktop/test/e2e/conversation-session/presentation/conversation-session-pdf-preview-mobile.test.ts`(PDF-MOB-01, peding) HK-MOB-01 Same.
- 3.18.0 The authorization was not completed as soon as Case 69: Chrome 113 was published and clicked "Authorized Login Through Browser". `webRegionalOAuth.ts` Yes. `/api/v1/oauth/cli/init` Call Before Requesting `AbortSignal.any` Throw! `TypeError` The authorized bullet window was immediately closed. Change `AbortController` Merge to cancel with the 15-second period, initialize, rotate, cancel and work in original terms on the Chrome 113.
- 3.18.0-3.18.2 Area login in App failed: `window.open` Back `null` Promptly warns that the "authorization process is not complete"; Android WebView will destroy the original page of the inquiry by opening the bullet window on the current page. iOS The original page will be suspended upon entry into the backstage. For area login read same page jump, no more bullet windows. See[Region Login Same Page Jump](./web-remote-login.md#region-login-same-page-jump). E2E:`regional-login.mjs` It's... `no-popup` The scene. `window.open` Set Return `null` The login is still complete.
- Build and find the polyfil in the product, and core-js The code is in front of the entry chunk business code; PDF chunk with `pdf.worker.min-*.mjs` From `pdfjs-dist/legacy/build/`.
