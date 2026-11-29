# Remote Deploy Transaction Lock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let cross-Host/cross-process remote deployment be executed serially within the same install root, and eliminate directory upload fixed archives and final directory staggered replacement.

**Architecture:** Create a new remote lock-holder, manage `${REMOTE_BASE}/.deploy.lock` with remote atoms `mkdir`, UUID owner, 30 seconds heartbeat and 600 seconds stale takeover; `deployServer` re-executes the deployment judgment in the lock and completes the installation of all components. LocalUpload, RemoteDownload and development directory installation respectively use owner's unique archive/extract staging, and only clean up their own paths when they fail.

**2026-07-23 SSH exception:** The desktop currently only has a single window, and the same window is reused with SSH target shared SSH host readiness; without considering the product premise that multiple clients are deployed to the same SSH install root, and accept that old remote commands may briefly overlap with reconnection after disconnection, the desktop `InitRemoteSshHost` shared-host call declares caller-side serialization and skips the remote lock-holder. Dedicated SSH runtime, WSL, Docker, and calls that do not explicitly declare caller-side serialization continue to execute the remote lock defined by this plan.

**Tech Stack:** TypeScript, Vitest, POSIX shell, `IRemoteBackend` stdio.

## Global Constraints

- Unless the desktop shared SSH host explicitly declares caller-side serialization, the lock covers the entire `deployServer` transaction and cannot be reduced to a single asset installer.
- workspace/distro/user install root is still `~/.pixcode/server` and does not call `wsl --terminate`.
- The owner token must be unpredictable; release and stale takeover do not use wide globs.
- Maintain POSIX backend compatibility for WSL, Docker, and SSH calls that still use locks, without relying on `flock`, GNU `mv -T` or system tar.
- Run directed tests, `pnpm typecheck` and `pnpm lint` before finishing.

---

### Task 1: Remote deploy lock-holder

**Files:**

- Create: `packages/server/src/remote/remoteDeployLock.ts`
- Test: `packages/server/test/remoteDeployLock.test.ts`

**Interfaces:**

- Produces: `acquireRemoteDeployLock(backend, options?): Promise<RemoteDeployLockHandle>`.
- Produces: `RemoteDeployLockHandle.release(): Promise<void>`, repeated release is idempotent.

- [x] **Step 1: Write failing tests**

  The test command contains atoms `mkdir`, owner token, 30 seconds heartbeat, 600 seconds stale determination and owner-checked cleanup; use controllable stdio backend to verify that the Promise before the acquired marker does not resolve, resolve after the marker, and release write the owner token and wait for close.

- [x] **Step 2: Run test and confirm RED**

  Run: `pnpm vitest run packages/server/test/remoteDeployLock.test.ts`

  Expected: FAIL, module or `acquireRemoteDeployLock` does not exist.

- [x] **Step 3: Implement minimal lock-holder**

  ```ts
  export interface RemoteDeployLockHandle {
    ownerToken: string;
    release(): Promise<void>;
  }

  export async function acquireRemoteDeployLock(
    backend: IRemoteBackend,
    options?: { lockDir?: string; ownerToken?: string },
  ): Promise<RemoteDeployLockHandle>;
  ```

  stdout will only resolve after seeing `pixcode-deploy-lock-acquired:<owner>`; it will reject if the stream is closed early. release write
  `pixcode-deploy-lock-release:<owner>\n` and end stdin, then wait for lock-holder close.

- [x] **Step 4: Run test and confirm GREEN**

  Run: `pnpm vitest run packages/server/test/remoteDeployLock.test.ts`

  Expected: PASS.

### Task 2: Deploy transaction and lock internal version review

**Files:**

- Modify: `packages/server/src/remote/deploy.ts`
- Test: `packages/server/test/remoteDeploy.test.ts`

**Interfaces:**

- Consumes: `acquireRemoteDeployLock()`.
- Produces: `deployServer()` calls `checkServerDeployDecision()` after holding the lock, and releases on all success/failure exits.

- [x] **Step 1: Write failing tests**

  Inject controllable lock backend: The first deployment judgment returns that deployment is required, and while waiting for the lock, the simulation of another owner has been completed; after obtaining the lock, the second judgment returns a matching version, asserting that there is no upload and the lock is released. Let the installer fail again and assert that the abnormal path still releases the lock.

- [x] **Step 2: Run test and confirm RED**

  Run: `pnpm vitest run packages/server/test/remoteDeploy.test.ts`

  Expected: FAIL, the current deployment judgment is only executed once or there is no lock-holder command.

- [x] **Step 3: Access the complete transaction**

  `deployServer()` calculates `serverDeployDecision` after acquiring the lock; `options.force` maintains forced deployment semantics, and ordinary waiters enter the skip/repair path based on the review results in the lock; `finally` releases unconditionally.

- [x] **Step 4: Run test and confirm GREEN**

  Run: `pnpm vitest run packages/server/test/remoteDeploy.test.ts`

  Expected: PASS.

### Task 3: Owner’s unique directory staging and cleanup

**Files:**

- Modify: `packages/server/src/remote/remoteAssetInstaller.ts`
- Modify: `packages/server/src/remote/pixcodeAgentDevDeploy.ts`
- Test: `packages/server/test/remoteAssetInstaller.test.ts`
- Test: `packages/server/test/remoteDeploy.test.ts`

**Interfaces:**

- Consumes: deploy-root transaction lock ensures final directory replacement is serial.
- Produces: Each directory deployment has unique `remoteArchivePath`, `extractRoot`, and `stagingDir`; failed cleanup only references these owner paths.

- [x] **Step 1: Write failing tests**

  Call LocalUpload `installDirectory()` twice concurrently to assert that the two remote tar/extract paths are different; the assertion command contains owner cleanup trap. The development directory upload assertion no longer uses fixed `packages.tar.gz`; the RemoteDownload assertion only staging is only executed within transaction lock.

- [x] **Step 2: Run test and confirm RED**

  Run: `pnpm vitest run packages/server/test/remoteAssetInstaller.test.ts packages/server/test/remoteDeploy.test.ts`

  Expected: FAIL, LocalUpload and development mode still reuse fixed tar.

- [x] **Step 3: Implement directory staging and failure cleanup**

  LocalUpload first uploads to `${remoteDir}.tar.gz-<owner>`, extracts it to `${remoteDir}.extract-<owner>`, and extracts it from the basename
  The directory is moved to its final location; both shell trap and upload failure catch only clean these two paths. The development state adopts the same owner rules;
  RemoteDownload preserves existing unique staging and adds explicit transaction-lock annotations and failure cleanup traps.

- [x] **Step 4: Complete verification and submission**

  Run:

  ```powershell
  pnpm vitest run packages/server/test/remoteDeployLock.test.ts packages/server/test/remoteAssetInstaller.test.ts packages/server/test/remoteDeploy.test.ts
  pnpm typecheck
  pnpm lint
  ```

  Expected: exit code 0; then commit `fix(remote): serialize remote asset deployment` and push the current branch.
