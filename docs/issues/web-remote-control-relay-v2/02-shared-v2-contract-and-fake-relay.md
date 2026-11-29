# 02 — Relay V2 Shared Contract and Fake Relay Test Plugin

**What to build:** Provide a Relay V2 shared contract for desktop and mobile phones without changing any existing V1 behaviour (expand phase): V2 relay message type and run-time verification, device registration/ list/ deletion and one-time token HTTP Type of contract, no support `hash` 2D code URL Build and interpret, V2 heart rate constant; And a two-end test-shared process fake replay V2. Once done, any end can be targeted at V2, handshake, heartbeat, wrong code and HTTP Could not close temporary folder:%s

**Blocked by:** None — can start immediately.

**Status:** in-progress

**Parent:** [Web Remote Access Relay V2: Connect desktop after cell phone login](./01-relay-v2-login-pairing.md)

## Acceptance and inspection standards

- [x] Document first: New `docs/web-remote-control/relay-v2-pairing.md` Bones, write V2 WebSocket Message Compact. `auth_init` None `role`,`pair_status_query` None `device_sid`,`client_ts` Unix seconds, HTTP Contract (Registration of equipment/list/deleted, `role=device|terminal` One-time token) and fake replay capacity boundaries.
- [x] Shared Add V2 Access Station Relay Message Type, HTTP The type of request/response and the corresponding running-time resolution function; Parsing rejected illegal fields. V1 type remains unchanged from resolution, and all existing sharet tests are passed.
- [x] Two-dimensional code URL Builder Support Without `passHash`/`timestamp` V2 form; Parser Accepts `sid`,`mid`,`name`,`app_version` All available and none available `hash` It's... URL. V1 Belt `hash` The resolution remains unchanged.
- [x] Add V2 groups to the heartbeat constant: base 5 seconds, jitter ±1 seconds, ACK 15 seconds; V1 Constant retained.
- [x] Fake play V2 plugin: to provide equipment registrations/lists/delete with token HTTP Processor, and `/api/v1/remote/ws2?token=` WebSocket Server. Token One-time, Tie `role` With users; `auth_init` Verifying device attribution, non-user return `AUTH_FAILED`; New connection to role replaces old connection and sends it to old connection `KICKED`;`data` Transmit and replace pairs `client_ts` Yes. `server_ts`.
- [x] Fake Relay Schedule: `auth_ack`/`pair_status_ack` It's... `pair_status`, Any Error Code `AUTH_FAILED`/`WRONG_PARAM`/`KICKED`/`INTERNAL`/`DEVICE_OFFLINE`) The service has broken up, HTTP 401/5xx/(a) Network error; Record every message received and every time HTTP Called for assertion. It's both a service, Node. `ws` Client, also serves the browser WebSocket compatible client.
- [x] False play has its own test to match the above-mentioned behaviour with the V2 document. Put the plugin where it can be imported on both the desktop and cell phone tests and where it is determined and written when it is achieved `relay-v2-pairing.md`.
- [ ] `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`, the impact is individually measured.

## Comments

2026-09-19: Functional completion, baseline/environmental blockage for validation doors, status maintained `in-progress` not submitted.

- The basis of the contract and the package API See [Relay V2 twinning contract](../../web-remote-control/relay-v2-pairing.md). independent V2 message/HTTP Parsing, Visible V2 2D code resolution, V2 heart beat constant and shared false relays have been achieved, V1 defaults retained.
- `pnpm typecheck`,`pnpm lint`(0 errors, 60 already warnings)`pnpm architecture:check --changed` Adopted; The final shared package and desktop/cell phone has been returned to 133 files, 1,504 tests passed.
- Full amount requested for implement `pnpm test:unit` Implemented: 1,914 documents passed, 4 documents failed, 2 documents Skipped; 17,943 Test passed. After the direct runback, CUA staging, TTFT The timeout and teardtown error has not happened, and the failure is still `e2eRuntimePaths.test.ts`(As is already in existence.) `feedback-upload-privacy.test.ts:105` Use `/private/tmp`) and `storagePreparationProtocol.test.ts`(`@pixcode/adapters/storage` Export local list missing existing source code `SqliteSessionStore.openStartup`). The relevant source code is unchanged from the start-up baseline; The repairs, which were not related to the promissory notes, were not commingled.
- code-review Two-axis review: Standards No findings; Delete found in Spec HTTP Status/business code discrepancies were repaired and closed. The full door ban was not passed, and the change was retained in accordance with the root rule and did not automatically come together.
