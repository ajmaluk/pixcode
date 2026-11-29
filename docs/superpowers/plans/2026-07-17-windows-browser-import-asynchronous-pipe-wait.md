# Windows Browser Import Asynchronous Pipe Wait Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fixed the issue where the Windows Chrome App-Bound Cookie import must fail before the controller handshake due to the synchronous server pipeline calling the asynchronous wait API.

**Architecture:** Retain the existing process and identity boundaries of the broker → elevated controller → `LocalSystem` service, and only switch the server-side named pipe created by `CreatePipeServer` to `PipeOptions.Asynchronous`, making the existing `BeginWaitForConnection` / `EndWaitForConnection` bounded to wait for legal work. Clients continue to connect synchronously, and ACLs, timeouts, exact PIDs, image paths, and one-time token verification all remain unchanged.

**Tech Stack:** C#/.NET Framework `System.IO.Pipes`, TypeScript, Vitest, pnpm

## Global Constraints

- All server-side named pipes that implement bounded waiting via `BeginWaitForConnection` / `EndWaitForConnection` must be created with `PipeOptions.Asynchronous`; client connections remain synchronized.
- You must not expand pipe ACLs, remove timeouts, relax PID/image path/token validation, or change the identity boundaries of the broker → controller → `LocalSystem` service.
- Failure reasons are only left in the local security log; UI, IPC and public error codes remain unchanged.
- MUST NOT read, log, or submit real cookies, Chrome master keys, pipe/tokens, PIDs, or helper raw stdout.
- `pnpm typecheck` and `pnpm lint` must be executed; if a known unrelated baseline failure is encountered, record the complete command, failure file and supplementary verification results of the affected range.

---

### Task 1: Use source contract to reproduce synchronous/asynchronous mode mismatch

**Files:**

- Modify: `packages/desktop/test/windowsChromeAppBoundKey.test.ts`
- Test: `packages/desktop/test/windowsChromeAppBoundKey.test.ts`

**Interfaces:**

- Consumes: `CreatePipeServer`, `ConnectPipeClient` and `WaitForConnection` source code in `Program.cs`.
- Produces: BS-030 native source contract, locks server-side `PipeOptions.Asynchronous`, client-side `PipeOptions.None` and existing asynchronous wait calls.

- [ ] **Step 1: Write regression tests that will fail**

Add to `windowsChromeAppBoundKey` describe:

```ts
it("The server-side named pipe is created in asynchronous mode to support bounded waits", async () => {
  const source = await readFile(
    join(import.meta.dirname, "../native/windows-browser-import-helper/Program.cs"),
    "utf8",
  );
  const serverStart = source.indexOf("private static NamedPipeServerStream CreatePipeServer");
  const clientStart = source.indexOf("private static NamedPipeClientStream ConnectPipeClient");

  expect(serverStart).toBeGreaterThanOrEqual(0);
  expect(clientStart).toBeGreaterThan(serverStart);
  const serverSource = source.slice(serverStart, clientStart);
  expect(serverSource).toContain("PipeOptions.Asynchronous");
  expect(serverSource).not.toContain("PipeOptions.None");
  expect(source).toContain(
    '".", pipeName, PipeDirection.InOut, PipeOptions.None, TokenImpersonationLevel.Impersonation',
  );
  expect(source).toContain("pipe.BeginWaitForConnection(null, null)");
});
```

- [ ] **Step 2: Run directed tests and confirm RED**

Run:

```powershell
pnpm exec vitest run packages/desktop/test/windowsChromeAppBoundKey.test.ts
```

Expected: The new test fails at `expect(serverSource).toContain("PipeOptions.Asynchronous")`; the remaining existing tests pass. The failure must come from the current `CreatePipeServer` using `PipeOptions.None` and cannot be a path, syntax or fixture error.

### Task 2: Minimize and fix server-side pipeline open mode

**Files:**

- Modify: `packages/desktop/native/windows-browser-import-helper/Program.cs:1054-1062`
- Test: `packages/desktop/test/windowsChromeAppBoundKey.test.ts`

**Interfaces:**

- Consumes: BS-030 source contract for Task 1.
- Produces: The asynchronous server `NamedPipeServerStream` still returned by `CreatePipeServer(string, bool, bool)`; the method signature and caller remain unchanged.

- [ ] **Step 1: Write the minimum implementation and Chinese root cause comments**

Only replace the server-side construction parameters:

```csharp
        return new NamedPipeServerStream(
            pipeName,
            PipeDirection.InOut,
            1,
            PipeTransmissionMode.Byte,
            // Bugfix reason: WaitForConnection uses Begin/End asynchronous wait to implement hard timeout; the synchronous pipe will
            // The controller/service throws InvalidOperationException directly before access, causing Cookie decryption to never start.
            PipeOptions.Asynchronous,
            4096,
            4096,
            security);
```

`PipeOptions.None` of `ConnectPipeClient` must not be modified, and ACL, `PipeTimeoutMs`, `VerifyPipeClient` or token reading and writing must not be changed.

- [ ] **Step 2: Run directed test and confirm GREEN**

Run:

```powershell
pnpm exec vitest run packages/desktop/test/windowsChromeAppBoundKey.test.ts
```

Expected: 14 tests passed; BS-030 test proves server-side asynchronous, client-side synchronous, `BeginWaitForConnection` retained.

- [ ] **Step 3: Compile Windows helper**

Run:

```powershell
pnpm --filter @pixcode/desktop prepare:browser-import-helper
```

Expected: Output `[browser-import-helper] built ...pixcode-browser-import-helper.exe`, C# comments and `PipeOptions.Asynchronous` are accepted by the current Roslyn/.NET Framework compilation chain.

- [ ] **Step 4: Update verification status**

Change the BS-030 override status of `docs/browser-use/2026-07-13-browser-settings-spec.md` from:

```markdown
The source contract needs to be filled; the actual signature needs to be re-verified.
```

Change to:

```markdown
source contract automated; helper compiled; signed real machine to be re-verified
```

In the Windows real machine evidence section of the same document, the latest signature package record `controller_handshake_failed` is added; the isomorphic .NET runtime probe confirms that `PipeOptions.None` calls `BeginWaitForConnection` and throws "Pipe is not opened in asynchronous mode"; the workspace helper fix is ​​compiled, the real cookie and master key are not entered into the log, and the next signature package smoke is still needed.

### Task 3: Mechanical verification, cleaning and delivery

**Files:**

- Delete: `.tmp-controller-lifecycle-probe.ps1`
- Delete: `.tmp-controller-lifecycle-probe-result.txt`
- Delete: `.tmp-cross-account-path-probe.ps1`
- Delete: `.tmp-cross-account-path-probe-result.txt`
- Delete: `.tmp-cross-account-pipe-probe.ps1`
- Delete: `.tmp-cross-account-pipe-probe-result.txt`
- Delete: `.tmp-cross-account-pipe-probe-result.txt.client`
- Verify: repository-wide TypeScript and lint targets

**Interfaces:**

- Consumes: Tests for Tasks 1-2, helper source code, and updated BS-030 status.
- Produces: No ad-hoc probes, reviewable bugfix commits, and pushed branches.

- [ ] **Step 1: Run affected scope type check**

Run:

```powershell
pnpm exec tsc -p packages/desktop/tsconfig.host.json --noEmit
```

Expected: PASS.

- [ ] **Step 2: Run warehouse force typecheck**

Run:

```powershell
pnpm typecheck
```

Expected: PASS; if it still hits the missing direct dependency of E2E `expect` that already exists in the current warehouse, only record the specific files, and use Step 1 and directed testing to prove the scope of this desktop host/test.

- [ ] **Step 3: Run warehouse force lint**

Run:

```powershell
pnpm lint
```

Expected: 0 errors; existing warnings must have nothing to do with this change, and new files must not generate warnings.

- [ ] **Step 4: Repeat the directed test and compile and check the diff**

Run:

```powershell
pnpm exec vitest run packages/desktop/test/windowsChromeAppBoundKey.test.ts
pnpm --filter @pixcode/desktop prepare:browser-import-helper
git diff --check
git status --short
```

Expected: 14 tests passed; helper built; `git diff --check` passed; status only contains plan, test, `Program.cs` and spec status updates.

- [ ] **Step 5: Clean up temporary runtime probes**

Use `apply_patch` to delete the three `.ps1` and delete the four `.txt` result files after confirming that the paths are all located in `C:\Users\dev\z-code`. Run `git status --short` again, and no `.tmp-*` should be left.

- [ ] **Step 6: Submit implementation**

Run:

```powershell
git add -- packages/desktop/test/windowsChromeAppBoundKey.test.ts packages/desktop/native/windows-browser-import-helper/Program.cs docs/browser-use/2026-07-13-browser-settings-spec.md docs/superpowers/plans/2026-07-17-windows-browser-import-asynchronous-pipe-wait.md
git commit -m "fix(desktop): open browser import server pipes asynchronously"
```

Expected: Conventional Commit successful; temporary probes and extraneous files are not staged.

- [ ] **Step 7: Push the current branch**

Run:

```powershell
git push origin feat/browser-use-web-app
```

Expected: `origin/feat/browser-use-web-app` is updated to implement the commit; if pre-push only hits the unrelated baseline failure that has been recorded, specific evidence will be reported first and the hook will not be bypassed by itself.
