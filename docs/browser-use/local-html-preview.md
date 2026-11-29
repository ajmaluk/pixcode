# Built-in Browser Local HTML Preview

## Boundary

When the built-in browser opens a local `file://` `.html` / `.htm`, main converts it to
a `pixcode-html://` address. Cards, the file tree, and the address bar still use the existing open entry points.
Only `persist:pixcode-embedded-browser` installs the protocol handler; the defaultSession keeps the existing loading logic,
and Web and mobile do not inject this local preview capability. HTTP/HTTPS navigation semantics are unchanged.

Reason for the fix: Electron by default grants file pages extra cross-file read permissions, and sandbox and
contextIsolation do not stop those reads. The URL validation on first attach also does not cover later loadURL calls.

## Authorization and resources

- Only the main frame of a trusted host window may ask main to navigate the browser guest it hosts.
- Explicitly opening HTML authorizes its real directory and subdirectories; it does not automatically expand to the project directory or parent directories.
  Disk roots, network shares, hidden files/directories, and non-HTML are not allowed as authorization entry points.
- Every resource request checks the URL, request method, directory signature, real path, and regular-file type.
  Parent-directory traversal, encoded separators, symlinks pointing outside the directory, hidden files, and directory listings are rejected.
- A real path only proves the "name" is inside the preview root, not that the "content" is: a hard link inside the subtree still has itself as its realpath,
  yet shares an inode with a file outside the subtree (ZP-20261105-09). Resource reads therefore go by file handle:
  1. `open` binds the file; later reads use only that handle and never re-open by path, so there is no replacement window between check and read;
  2. `realpath` must still be inside the preview root, and `stat` on that real path must yield the same (dev, ino) as the handle's `fstat`.
     POSIX uses st_dev / st_ino; Windows obtains the volume serial number and file index through Node (libuv) and likewise compares (dev, ino);
  3. The handle must be a regular file, with `st_nlink` (nNumberOfLinks on Windows) equal to 1 and a non-zero ino.
     Multi-link files, or cases where the file index cannot be obtained, return 403 and log a warning containing no file content.
     All multi-link files are rejected because a hard link's names are all equal in standing: realpath returns only the name used in the request,
     and learning where the other names are would require scanning the whole volume; at the handle layer there is also no way to distinguish "a hard link inside the directory pointing outside" from "a normal hard link inside the directory",
     so both are rejected together, with no "reject only targets outside the preview root" judgment and no exceptions for directories such as node_modules.
- Known false rejection: pages inside the preview root that directly reference pnpm hard-link files (usually in `node_modules`) get 403 for those resources.
  This is an accepted cost, for the reasons above. Based on pnpm's default configuration, macOS APFS usually uses clones with nlink 1,
  so this mainly affects Linux and Windows; that inference has not been measured on each platform. A packaged `dist/` contains no hard links.
- Defense in depth (copy-on-serve, directory-watch alerts, preview-page network isolation, forbidding hard-link creation in restricted environments) is not implemented this time,
  and remains a follow-up suggestion only.
- Response types are decided by an extension table in the module, because handle reads no longer go through Chromium's file loader.
  The table's contents follow the types the pre-fix `net.fetch(file://)` returned by extension on Electron 44 / macOS;
  extensions outside the table return `application/octet-stream` with `nosniff`. Before the fix such files relied on content sniffing for their type;
  now there is no sniffing, so text files outside the table may become downloads and scripts outside the table cannot load. Add common types to the table when needed.
- Range requests are not handled; they always return 200 with the full content. This matches pre-fix behavior: the original `net.fetch` forwarded only the method,
  not request headers. Small audio/video can still seek after a full response; seeking in large files needs a separate Range implementation with `stream` declared for the protocol.
- HTML's relative CSS, ordinary scripts, ES Modules, images, and fetch data use the same preview origin.
  No wildcard CORS is set, CSP is not bypassed, and service workers are not enabled. Root-absolute resource paths must be changed to relative paths.
- All raw file requests in the built-in browser session are rejected, including navigation, iframes, and fetch.
  Standalone non-HTML file navigations show the existing load error; they are not auto-authorized.
- Each directory uses a different signed hostname, so a page cannot modify the address to authorize another directory.
  The signing key lives only in main's current process; neither web pages nor the preload obtain the key.
  Refreshes and in-process guest recovery reuse the address; a full exit clears tabs, and old signatures become invalid at next launch.
- The address-bar display and "Open in default browser" convert back to the resolved local file URL; that conversion is display-only and cannot authorize files.

## Ownership and timing

```text
Existing navigation entry point in the host renderer
  → main validates the sender, the guest's owning window, and the browser partition
  → Assign a guest navigation sequence number → asynchronously validate HTML / generate the signed URL
  → Still the latest navigation and the guest is alive → loadURL
  → Chromium commits the URL → the existing in-process history/recovery mechanism saves it

Page request → browser session protocol handler → verify signature
  → open binds a handle → realpath inside the preview root → stat(real path) and fstat(handle) share (dev, ino)
  → fstat the handle: regular file with nlink = 1 → stream the read-only resource from the same handle
  (any step failing: close the handle, return 403; no content is read before the handle passes)
```

Main is the sole owner of the in-process signing key and navigation admission. Stale async results must not overwrite newer navigations.
The renderer keeps using the existing pendingUrl and guest takeover receipts, with no navigation queue added.
File URLs passed by initial/recovery entry points go through the same conversion; raw file requests triggered by the page itself gain no authorization.

## Acceptance

Formal E2E: `packages/desktop/test/e2e/browser/files/browser-local-html-preview.test.ts`.
Existing regression: `packages/desktop/test/e2e/browser/files/browser-open-external-file-url.test.ts`.

| Scenario                | Must assert                                                                                                         | Evidence             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Chinese/space HTML path | The page's actual URL is the preview protocol, and the address bar shows the resolved file path                     | Desktop security E2E |
| Relative resources      | CSS, images, ordinary scripts, ES Modules, and JSON fetch succeed                                                   | Desktop security E2E |
| Out-of-bounds reads     | file fetch/iframe, path traversal, symlinks, hidden files, and forged signatures all fail                           | Desktop security E2E |
| Hard-link alias         | A hard link inside the preview directory pointing at a file outside the subtree fails to fetch (nlink > 1 rejected) | Desktop security E2E |
| Handle boundary         | HEAD returns only headers and length; directories and FIFOs are rejected without hanging; `.md` type is correct     | Desktop security E2E |
| Refresh/history         | The page reloads, relative resources still work, and Back returns to the original preview address                   | Desktop security E2E |
| Isolation               | File pages in the default session and ordinary HTTP pages still load                                                | Desktop security E2E |
| External open           | The preview page restores to a file URL and still goes through shell.openPath                                       | External-open E2E    |
| Navigation race         | A file check started earlier must not overwrite a navigation started later                                          | Desktop security E2E |

### Verification record (2026-10-28)

- Full-app acceptance passed on macOS / Electron 44.7.0; artifacts are in the run directory below.
- Windows/Linux have not run yet; they use Node's native path resolution and realpath, and the macOS result is not extrapolated.
- Web/mobile do not host an Electron webview and do not inject this local platform capability; their UI and remote-control protocol were not changed this time.
- A standalone Electron scenario additionally verified that the default session's module/fetch are unaffected, that simulated out-of-directory content never reached the loopback collector, and that signatures from different controllers cannot be used interchangeably.
- On 2026-11-10 it was manually reviewed and promoted, with both standalone and default replays passing; evidence is in the [promotion checklist](../testing/e2e-business-scenarios.md#2026-11-10-manual-review-and-correction). No Docker/three-platform CI admission was added.

Full desktop security and external-open E2E: `packages/desktop/.e2e-artifacts/desktop-e2e-20261028143115506-p90003-1da21085337a8236`, both specs passing.

Repeatable security case (local fixtures only, no model calls):

```bash
pnpm --filter @pixcode/desktop test:e2e -- --spec './test/e2e/browser/files/browser-local-html-preview.test.ts'
```

### Verification record (2026-11-16, ZP-20261105-09 hard-link bypass fix)

- macOS / Electron 44.7.0: `browser-local-html-preview.test.ts` passed (including the new hard-link alias assertion);
  a combined run of `browser-design-mode`, `browser-design-page-tools`, and `browser-open-external-file-url` passed.
  In one combined run, BU-E2E-023 in `browser-design-page-tools` timed out and failed; standalone and repeated combined runs both passed,
  and it has not been attributed to this change; recorded as flaky, to watch.
- Runtime comparison (temporary script, not checked in): before the fix, a hard link inside the preview directory pointing at a file outside the subtree returned 200 and read the external content;
  after the fix it returns 403 and logs an `nlink=2` warning. Symlink, FIFO (non-blocking), missing-file, and HEAD behavior are unchanged.
- Windows/Linux not run. Windows dev/ino/nlink semantics are inferred from libuv's NT implementation and have not been verified on real Windows hardware.

### Verification record (2026-11-17, staging baseline, multi-link decision)

- The branch was rebased onto `origin/staging` (`8ef505a287`); `browser-local-html-preview.test.ts` passes on that baseline (macOS / Electron).
- Multi-link files remain 403 (decision above, "all multi-link files are rejected"), with no exceptions for `node_modules` or target-insensitive files.
- Before running, `pnpm build:cua` must be executed first, otherwise the `node-repl-host` build fails for lack of `@pixcode/pixcode-cua` artifacts (unrelated to this change).
