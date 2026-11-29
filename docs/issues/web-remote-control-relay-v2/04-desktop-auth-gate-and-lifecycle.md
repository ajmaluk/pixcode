# 04 — Desktop end-entry door disabled and remote-controlled life cycle associated

**What to build:** Unregistered desktop users who open remote-controlled bullet windows see "need to log in first" and have access to login, Main unregistered devices and relays; If the user login successfully, main receives notification that remote control will be restored automatically if the last enabled target exists and the window workspace is synchronized; The remote control stops and stops immediately after the user logs out `auth-required`; Apply without startup JWT, recovery process stopped in `auth-required` Wait for the login. Attach a Desktop E2E.

**Blocked by:** 03

**Status:** in-progress

**Parent:** [Web Remote Access Relay V2: Connect desktop after cell phone login](./01-relay-v2-login-pairing.md)

## Acceptance and inspection standards

- [ ] Document first:`relay-v2-pairing.md` Timescales for re-entry/posting with remote control life cycle and `auth-required` Semantics; Update the section of the architecture document "Appliced Enable Recovery with Rebooted Desktop" to wait JWT; List `auth-required` Status zh-CN/en-US Documentary form (title, description, login button) for confirmation.
- [x] Add Remote Control Status `auth-required` (a) Presentation: the bullet window displays the "need to login first" file and the login entry (re-started with the existing login), without displaying a 2-dimensional code; zh-CN and en-US The file is complete.
- [x] Visual verification: provision of bullet windows when achieved `auth-required` State cut-off (deep theme x zh-CN/en-US) by promissory note E2E (b) Affiliated outputs.
- [x] Add renderermain Unidirectional IPC Login status notification (login successful/ login successful), sent by renderer when the OAuth session changes; The protocol uses strict type and run-time schema verification.
- [x] main received "login successful": if there is an active target and the window workspace is synchronized, try to recover; Received Logout: Stop current runtime, status set `auth-required`, do not clear enabled records. None at startup JWT Hold on. `auth-required` Waiting for notification without a host, remote session or Agent runtime.
- [x] Test (manager open interface + false login status source): None JWT Refusal to start without anything HTTP/WS Call;(a) The login notification triggers recovery; (a) The logout notice ceases and the enabled record is maintained; Start recovery in nil JWT Wait. IPC Schema has tested rejection of illegal fields; Blast the window. `auth-required` State has a rendering test.
- [ ] Desktop E2E One: Unlogged-in to open remote-controlled bullet windows to show the need to log-in, and main does not initiate registration or relay connection; Press E2E Workstream skill adds, validates and corrects.
- [ ] `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`, single and new impact measurements E2E Pass.

## Implementation and validation

- Completed life-cycle time series, bilingual case forms, strict one-way IPC, manager access/restoration, and access. For remote control workspace read full snapshot only entry; There is a return to waiting for login, to closing targets during disk reading, to remote location missing session, to repeated notification and to late walk.
- Desktop pending E2E Full build 1/1 pass, remote HTTP/WS 0 times each; Deep theme x English screenshot in `packages/desktop/.e2e-artifacts/desktop-e2e-20260919054022407-p76850-149c65ccfe5737d4/`. Manual confirmation has been requested and has not yet been corrected.
- The full warehouse receipt is operational: 17,958 passed, 1 failed, 12 jumped. The only failure is `e2eRuntimePaths.test.ts` Detected original `feedback/manual-review/pending/feedback-upload-privacy.test.ts` It's... `/tmp` Literally; The document and the mission start baseline and HEAD The content is consistent, and a stand-alone run still fails. The final increase in the promissory notes runs 10 additional files, 125 related tests passed.
- `pnpm typecheck`,`typecheck:e2e`,`pnpm lint`(60 established warning, 0 error)`pnpm architecture:check --changed` and diff blank check passed; Standards/Spec The remaining findings of both reviews are 0.
- `e2e:fixture:check` Current only Support conversation-session/plugins, auth-config Paths are not supported; No model requests direct validation of existing contracts in this area.
- No changes have been made to the user by 02/03 votes. In accordance with the project rules, the full warehouse receipt was not fully green and manual transfer was not completed and was not automatic. Cell phone with Windows/Linux Not known.
