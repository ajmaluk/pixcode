# 06 — Cellular Ender List is linked directly to the latest device

**What to build:** Cell phones that have been logged in are opened without a sweep `/remote/v4`(none) `sid`) when: priority is given to automatically connecting the most recently used and currently online desktop; Otherwise display the list of devices with the current account, topline devices and sort them by name, offline devices that are invisible and support manual and back-to-desk automatic refreshing; After the device is selected URL Write back `sid`/`mid`/`name` and connect, refreshing the page to restore it directly. The "Select Other Devices" entry to connect the failed page is effective.

**Blocked by:** 05

**Status:** in-progress

**Parent:** [Web Remote Access Relay V2: Connect desktop after cell phone login](./01-relay-v2-login-pairing.md)

## Acceptance and inspection standards

- [x] Document first:`relay-v2-pairing.md` Not completed `sid` The drop-in rule (latest device list), the list sorting and refreshing policy, URL Rewriting rules; Attached to the list of text line frames and text sheets (page headers and account-to-account entry, list item layout, online identification, offline ash, empty, refresh button drop points),** entered after confirmation by the user**.
- [x] None `sid`: Read localStorage Recent devices Sid, calling the device list interface to confirm direct connection online; A list of devices pages that are not online or recorded.
- [x] Device List Page: Pull once, refresh manually, `visibilitychange` I'll pull back to the front desk, and I won't do any talking. On-line device top press `meta.name` Sorted, offline devices are ash and visible `device_mid` Top 8 places; list with a clear hint when you are empty. Page is a separate full screen page before connection, with a narrow screen wide screen with the same layout, not entered `Root`/ Sidebar shell, following login page style with `pixcode-dark` Default theme, zh-CN/en-US The file is complete.
- [x] After the device is selected `history.replaceState` Write back `sid`,`mid`(from list) `device_mid`),`name`, Retain `app_version`; Recent Sid Write localStorage; The existing local state controlled by pressing the Sid key continues to be available; Refresh page by 05 with Sid path.
- [x] Failed page "Select Other Devices" action into the list page; `device-not-owned` Both actions on the page are available.
- [x] Visual check: provide the device list page cut-off matrix (online/offline mixed, empty list) after this is achieved; Narrow/widescreen x Deep Subject x zh-CN/en-US), follow the example of the pending screenshot of 05.
- [x] Testing (pre-formation module + false device interface): Recent equipment on-line/offline diversion, ranking rules, three refreshing triggers, URL Rewrite with localStorage Writing, empty lists; List page component rendering tests cover three states online/offline/empty.
- [ ] Test environment reality: Uncoded opening of selected device connection, refreshing and re-entry, mismatching and switching of account numbers when entering another account; Recorded `relay-v2-pairing.md` Receiving and Inspection Days.
- [x] `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`, the impact is individually measured.

## Comments

- 2026-09-19: User confirmed [Section 06 for matching spec](../../web-remote-control/relay-v2-pairing.md#list-of-mobile-devices-and-recent-devices-06) Line frames, bilingual cases and behavioral programs are completed by pre-positioning, false device interfaces and page rendering stitches.
- Local acceptance: Web 33 file 312 items, browser 41 items, version restored 6 sets of scene pass; 16 screenshots of the device list are located on `.tmp/remote-login-v2-e2e/`Ham `device-matrix.html` / `device-matrix.png` Overview and `index.html` Original matrix index. typecheck, Lint (60 already warning / 0 error, achitecure, desktop) E2E typecheck, Web V4 production construction is approved.
- (a) Two-axis review: the long-list scroll of Standards, the focus issues, and the offline background and button corner of Spec were repaired and reviewed; After supplementing the WebTailwind scan statement, the browser calculates style to validate the offline background.
- The real phone and the test environment have not been completed OAuth/OSS Receiving and Inspection.(a) Full measurement of 18,002 passes, 3 failures, 12 jumps and 1 exit anomaly; Process/ Desktop transport/Quits the abnormality-related test and reruns, but both of them. `feedback-upload-privacy.test.ts` The path audit still failed. Egan. AGENTS Hold `in-progress`, retain the change and do not automatically refer; These failed realizations or tests have not been modified.
- 2026-09-22: The user confirms that offline devices are changed to show the name of the device that this mobile phone remembers (no longer the name "unnamed device") and add a new sub-section "locally remembered device name" in spec 06; The original "non-quenching history online name" rule was reversed, with the corresponding singularity being replaced by an assertion that the name should be kept in mind and that no connection should be maintained.
