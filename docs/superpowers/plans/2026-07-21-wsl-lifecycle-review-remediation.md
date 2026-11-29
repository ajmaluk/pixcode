# WSL Lifecycle Review Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Increase the deadline for deploy lock release, and use workspace generation/ACK to eliminate the race condition between pooled WSL workspace fast reconnection and old releases.

**Architecture:** deploy lock only closes this owner stream. If it is not closed within 5 seconds, the stream will be destroyed and a diagnosable error will be returned; do not dispose backend directly. WSL Main/Host adds acquire/release generation protocol. Main only attaches the new RPC port after the Host confirms that the old release has expired or is completed.

**Tech Stack:** TypeScript, Electron UtilityProcess postMessage, Zod runtime schema, Vitest, real Windows + WSL.

## Global Constraints

- All workspaces are isolated using `workspaceIdentity?.trim() || workspacePath`.
- Desktop attachment remains `desktop-continuous`, mobile attachment remains `web-remote-replayable`.
- Docker/Server remains dedicated, SSH pool behavior remains unchanged.
- app quit/window close/update install still bypasses the 60 second TTL and recycles the full host.
- Execute `pnpm typecheck` and `pnpm lint`.

---

### Task 1: Deploy lock release deadline

**Files:**

- Modify: `packages/server/src/remote/remoteDeployLock.ts`
- Modify: `packages/server/src/remote/deploy.ts`
- Test: `packages/server/test/remoteDeployLock.test.ts`
- Test: `packages/server/test/remoteDeploy.test.ts`

**Interfaces:**

- `AcquireRemoteDeployLockOptions.releaseTimeoutMs?: number`, default `5_000`.
- `RemoteDeployLockHandle.release()` exist deadline Inside resolve/reject;timeout error contains owner and deadline.

- [x] Write a failed test that close will never trigger, reject after asserting deadline and stdin/stdout/stderr will be destroyed.
- [x] Run `pnpm vitest run packages/server/test/remoteDeployLock.test.ts` to confirm that RED is an unsettled release Promise.
- [x] Implement bounded close wait and owner stream best-effort destroy; repeat release to continue idempotence.
- [x] Add deploy/release double failure test, use `AggregateError` to retain two errors.
- [x] Run two directional tests and confirm GREEN.

### Task 2: Workspace generation/ACK protocol

**Files:**

- Modify: `packages/shared/src/channels.ts`
- Modify: `packages/shared/src/validation.ts`
- Modify: `packages/shared/test/validation.test.ts`
- Modify: `packages/desktop/src/main/desktopRemoteSessions.ts`
- Modify: `packages/desktop/src/host/index.ts`
- Test: `packages/desktop/test/desktopRemoteSessions.test.ts`
- Test: host lifecycle test selected by repository search

**Interfaces:**

- Main → Host `AcquireRemoteWorkspace { requestId, generation, workspacePath, workspaceIdentity? }`.
- Main → Host `ReleaseRemoteWorkspace` Increase positive integer `generation`.
- Host → Main `RemoteWorkspaceAcquired { requestId, generation, workspacePath, workspaceIdentity?, ok, error? }`.

- [x] First extend the schema test to confirm that new messages are RED when the schema is not implemented.
- [x] Write close → release pending → reopen test, and do not send AttachServicePort before asserting ACK.
- [x] Write stale generation/pending release Host test, assert acquire to invalidate old pending release; ACK will be issued after in-flight release is completed.
- [x] Implement Main generation, 10 seconds ACK waiter, Host generation state and serial release.
- [x] Verify Host exit/cancel/app shutdown reject waiter, mobile owner uses bound session generation.
- [x] Run shared/desktop/host directed test and confirm GREEN.

### Task 3: Documentation, self-review, and runtime verification

**Files:**

- Modify: `docs/architecture/pixcode-code-architecture-overview.md`
- Modify: `docs/wsl-remote-workspace-design.md`
- Modify: `docs/superpowers/specs/2026-07-20-window-scoped-wsl-host-pooling-design.md`

- [x] Self-auditing state ownership, message reordering, duplicate release/acquire, Host exit, timeout and app shutdown.
- [x] Self-examination and supplementary repair of pending connect residue after Acquire ACK failure/timeout to avoid repeated release of pool owner during window cleaning.
- [x] Self-review SSH/Docker/Server, desktop continuous/mobile replayable, workspaceIdentity boundaries.
- [x] Run all directed tests, `pnpm typecheck`, `pnpm lint`.
- [x] Real Ubuntu/WSL verification lock release deadline normal path and workspace close/reopen PID/log timing.
- [ ] Submit Conventional Commit, push the current branch and check the remote hash.

### Task 4: Transaction compensation for attachment failure after Acquire

**Files:**

- Modify: `packages/desktop/src/main/desktopRemoteSessions.ts`
- Test: `packages/desktop/test/desktopRemoteSessions.test.ts`

- [x] Write a test where desktop acquire ACK succeeds and renderer port transfer fails; asserts RED for missing `ReleaseRemoteWorkspace`.
- [x] Added a race test that the pending connect is canceled after the ACK is successful to ensure that there is no attach and the release is compensated.
- [x] Record acquired generation on the caller, release the workspace runtime as compensation when attachment fails, and then release the pool owner.
- [x] Advance mobile workspace generation verification before MessageChannel creation and Host port transfer.
- [x] Run directed tests, typecheck, lint, and self-examine attachment exceptions, cancel race conditions, and mobile port transfer sequences.

### Task 5: Canonical WSL pool identity and deploy-lock acquire deadline

**Files:**

- Modify: `packages/server/src/remote/wsl-backend.ts`
- Modify: `packages/server/src/remote/remoteDeployLock.ts`
- Modify: `packages/server/src/remote/deploy.ts`
- Create: `packages/desktop/src/main/desktopWslTargetResolver.ts`
- Modify: `packages/desktop/src/main/desktopRemoteSessions.ts`
- Test: `packages/desktop/test/desktopRemoteSessions.test.ts`
- Test: `packages/desktop/test/desktopWslTargetResolver.test.ts`
- Test: `packages/server/test/remoteDeployLock.test.ts`
- Test: `packages/server/test/wslBackend.test.ts`

- [x] Write default/explicit equivalent target concurrent connection test, assert that RED is resolver not called and spawn two WSL Hosts.
- [x] Write a deadline test where the lock acquire marker never appears, asserting that RED is a Promise that does not settle.
- [x] The implementation can inject canonical WSL resolver, enter the pool only after the resolved target, and recheck teardown after await.
- [x] WSL resolver returns a list of canonical distro and `id -un` actual user, failed Promise is not solidified.
- [x] The acquire deadline defaults to 120 seconds and is transparently transmitted by DeployOptions; only the waiter owned stream is destroyed after timeout.
- [x] Run directed tests, typecheck, lint, review platform/lifecycle.
- [x] Real WSL briefly returned `CreateVm/HCS/0x800705aa`; after the environment was restored, default/explicit was resolved to `Ubuntu/dev`.
- [x] Commit and push.

## 2026-07-21 Running state evidence

- Environment: Windows + WSL2 Ubuntu, Desktop version `3.4.0`, remote server `3.4.0`.
- Clean up historical orphan baselines: old `pixcode-server` PID `1160` (running for about 7 hours) was killed exactly, subsequently confirmed to have no server processes.
- First connection: session `ee2d9a74-a9f0-4ef5-a019-bf9c811aca41` successful; WSL `pixcode-server` PID `1156`, Windows pooled Host PID `15120`, launcher PID `24620`.
- Fast reconnection: `1.6ms` initiated reconnection to the workspace after closing the old session, `77.1ms` successfully obtained the session `d4a7de35-f4db-45c8-994f-e23efa23a506`; the WSL server is still PID `1156`, and the second server has not been started.
- Whole window closing: After closing the only window through CDP, without waiting for the 60 seconds TTL, both the Electron main PID `25820` and the WSL server PID `1156` disappear within 4 seconds.
- deploy lock is closed normally: `~/.pixcode/.deploy.lock` does not exist after connection and reconnection; no lock-holder residue is observed.
- canonical identity: Run `WSLBackend.resolveIdentity()` directly to get `Ubuntu/dev`; concurrently resolve the default target and
  Explicit `{ distro: "ubuntu", user: "dev" }` all returns `{ distro: "Ubuntu", user: "dev" }`, `equal=true`.

## Task 6: pending WSL owner idempotent release

- [x] Two logical connections share the same Host, one of which stays on acquire and cancels by requestId; RED capture `attach-error:idle-timeout` is destroyed by mistake.
- [x] The pending owner's cancel/acquire error/connect error/attach error are all released idempotently.
- [x] Directed testing, typecheck, lint, self-review, submission and push.

## Task 7: WSL spawn lifecycle gate

- [x] Let availability discovery pending after warming up resolved identity, and resume discovery after dispose is completed; RED proves that the old logic will still spawn.
- [x] `exec()` rechecks disposed before final synchronization of spawn to ensure that no new children are registered after the barrier.
- [x] Directed testing, typecheck, lint, self-review, submission and push.

## Task 8: abandoned WSL acquire generation compensation release

- [x] timeout/cancel test asserts that the same generation Release will be sent immediately; late successful ACK will be compensated again and never attached, first observe RED.
- [x] pending connect saves the context/generation and uses the idempotent helper to close the local abandon path; unmatched successfully ACKs to perform security compensation.
- [x] pending Host reject unified reuse owner release helper.
- [x] Directed testing, typecheck, lint, self-review, submission and push.

## Task 9: Merge the manifest deadline and GLM SHA identity of the target branch

- [x] Confirm that the current branch is missing `manifestRequestTimeoutMs` complete passthrough and GLM artifact SHA decision chain.
- [x] Merge the latest `origin/main`, retain deploy-lock acquire/release deadline and in-lock review.
- [x] A single deploy fixes the fresh manifest and transparently transmits the same SHA snapshot to the GLM decision and release cache.
- [x] Run manifest timeout, same version with different SHA, deploy lock directed regression.
- [x] Run typecheck, lint, diff check, and reversely check `origin/main` remote deployment capabilities.
- [x] Independent code review did not find Critical/High/Medium, submitted and pushed.
