# BG26 429 Failure Projection Isolation Plan

**Goal:** Let BG26 use a real synthetic `429` to deterministically verify failed notification, hover and restore without modifying the normal product network logic.

**Architecture:** BG26 worker also converges retry to 0, and sets the dynamic replay server to case-local HTTP proxy, forcing model requests to go through the Node http + independent `ProxyAgent` channel; other workers restore the environment before WDIO is started.

## Constraints

- Do not modify `apps/pixcode-cli`, `packages/ui` or `product-projection.ts`.
- Does not increase timeout, does not change provider original error.
- Does not extend desktop `continuous` or mobile `web-remote-replayable` semantics.

### Task 1: Record and undo falsified experiments

- [x] Undo runner cleanup/abort sequence experiment.
- [x] Cancel registry single body reading experiment.
- [x] Remove `server.maxConnections = 1` false positive test.
- [x] Use real E2E to prove that neither `closeConnection` nor retry=0 alone can stably fix BG26.

### Task 2: Isolate BG26 worker request channel

- [x] Added focused RED test, requiring BG26 to set retry=0, bind the current replay proxy, and restore the original value for subsequent workers.
- [x] Implement worker-scoped environment isolation and run GREEN.
- [x] Delete the retry fixture that is no longer used by BG26 and run fixture contract check.

### Task 3: Verify and submit

- [x] Run two rounds of BG26 continuously as is, and confirm that both are 1 passed.
- [x] Check from capture/log for a child 429, `maxAttempts=1`, child failed and parent notification original errors.
- [x] Run `pnpm --filter @pixcode/desktop typecheck:e2e`, `pnpm typecheck`, `pnpm lint`.
- [ ] commit `test(e2e): isolate BG26 failure projection`.
