# Bash Cwd Persistence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement Bash cwd persistence semantics: Bash tool still starts a new shell process every time, but captures the final `pwd -P` after the successful command ends and writes back to the `workingDirectory` of the current runtime, so that the next Bash/tool ​​call will be executed from the updated cwd.

**Architecture:** Does not introduce persistent shell child processes, nor persist env / alias / functions. Just adds an internal cwd capture channel for Bash foreground execution: the execution adapter writes the cwd file after the command succeeds, the `ExecutionResult` brings back the `resolvedCwd`, and the Bash handler updates the runtime cwd via the tool context's narrow setter. If cwd leaves the session project boundary after main-thread foreground Bash succeeds, reset back to session root and append `Shell cwd was reset to <root>` through Bash stderr.

**Persistence boundary:** This plan only updates the `workingDirectory` of the current `AgentRuntime` instance. The cwd after Bash `cd` is not written back to `SessionInfo.directory/path`: `directory` is currently also responsible for the session list and `--continue` discovery filtering, and `path` is responsible for the workspace/display/fork ownership semantics; letting them follow the `cd` drift in the tool will change the session discovery and workspace ownership behavior, and the impact exceeds the Bash provider-visible goal of this plan. `workspaceRoot` / `projectID` / persisted message `path.root` all maintain the stable workspace identity when the context is initialized; only `workingDirectory` / message `path.cwd` in execution semantics can follow Bash `cd` changes.

**Tech Stack:** TypeScript, Vitest, `@pixcode/contracts`, `@pixcode/adapters` NodeExecutionAdapter, `@pixcode/core` Bash handler / ToolExecutor / AgentRuntime.

---

## Background and Baseline

The current pixcode Bash prompt states "Working directory persists between calls", but the production path does not write the cwd after Bash execution back to the runtime:

- `apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts` only puts `context.workingDirectory` into `ExecutionRequest.cwd`.
- `apps/pixcode-cli/packages/adapters/src/exec/index.ts` only returns stdout/stderr/exit/status after completion of execution, and does not return the final cwd.
- `apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts` only reads `deps.getWorkingDirectory()`, no `setWorkingDirectory()` channel.
- `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts` holds `this.workingDirectory`, but the Bash tool cannot update it.

The target behavior is not to reuse the same shell process: each Bash call spawns a new shell, but the command wrapper appends:

```bash
eval <user command> && pwd -P > <cwdFile>
```

After the command ends, the main process reads `cwdFile` and updates the internal shell cwd if cwd changes. The next Bash call still starts a new shell, but the `cwd` parameter uses the last recorded cwd.

### Provider-visible cwd reset

The old plan only implemented Bash cwd persistence and did not implement the out-of-bounds cwd reset prompt. The boundary is now updated to: main-thread foreground After successful execution of Bash, if the final cwd leaves the session project boundary, the runtime must reset back to the session root and append `Shell cwd was reset to <root>` via Bash stderr.

This is not a standalone `<system-reminder>`, nor is it a message spelled out by the serializer layer; it is part of the provider-visible content of the Bash tool result. `resolvedCwd` is still an internal field and is not allowed to go directly to provider-visible output.

## non-target

- Shell provider selection logic is not implemented, this plan does not handle `/bin/sh` vs bash/zsh.
- Does not implement timeout auto-background.
- Do not change provider-visible `tool_result` content for non-cwd reset scenarios.
- Don't let hooks/plugin configured command automatically capture cwd.
- Don't let background Bash update cwd.
- Do not persist shell env, alias, function, shell option.
- Do not write Bash `cd` back to the session store; resume/continue semantics need to be designed separately, and the workspace ownership field cannot be allowed to drift with the cwd in the tool.

## Side Effect Isolation Constraints

This implementation must converge the behavior within Bash foreground execution and prohibit the spread of cwd persistence into generic shell / generic tool behavior.

- For the foreground call of the Bash tool, cwd capture must be enabled by default; this is the Bash semantics to be implemented this time.
- `captureCwdAfterSuccess` must be turned off by default for generic execution adapter / generic `mode: "shell"` requests; currently only `apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts` can explicitly set it for foreground Bash.
- The configured hooks in `apps/pixcode-cli/packages/core/src/hooks/configured-runner.ts` continue to use the original `mode: "shell"`, `captureCwdAfterSuccess` must not be set, and the runtime cwd must not be updated.
- `NodeExecutionAdapter` must not include all `mode: "shell"` default packages of cwd wrapper; only when the request explicitly contains `captureCwdAfterSuccess: true`.
- cwd capture file uses the system temporary directory and cannot reuse the persisted output directory to avoid changing the Bash execution success rate when the output directory is unwritable.
- `setWorkingDirectory` is only used as an internal channel for the Bash handler to consume `result.resolvedCwd`; the executor does not make the generic inference of "automatically update when it sees cwd in the output".
- Bash `cd` only updates the `workingDirectory` of the current runtime; `workspaceRoot` maintains the workspace boundary when the context is initialized to prevent subsequent tools such as Read/Edit/Glob/Agent from drifting the workspace ownership with cwd.
- `resolvedCwd` must not be written to `BashOutput`, and must not enter the provider-visible content of `formatBashModelContent`, tool result serializer, and history persistence; only the `Shell cwd was reset to <root>` copy can be exposed during a real reset.
- Bash failed / timed_out / canceled / spawn_error / backgrounded must not update cwd.
- Bash tool metadata currently `concurrentSafe: false`, this implementation does not change the concurrent scheduling semantics; if parallel Bash is allowed in the future, cwd update ordering will be designed separately.
- Windows must also support cwd capture, but the implementation must use `cmd.exe` compatible syntax, and the POSIX wrapper cannot be applied to the Windows shell. The first version only covers the default `cmd.exe` / `ComSpec` path; if the Bash tool supports explicit PowerShell shell in the future, the PowerShell wrapper will be added separately.

## File Responsibilities

- `apps/pixcode-cli/packages/contracts/src/interfaces/execution.port.ts`
  - Extend the internal cwd capture contract of execution request/result.
- `apps/pixcode-cli/packages/adapters/src/exec/index.ts`
  - Call cwd capture plan in NodeExecutionAdapter and backfill `resolvedCwd` to result.
- `apps/pixcode-cli/packages/adapters/src/exec/cwd-capture.ts`
  - Encapsulates Bash cwd wrapper generation, cwd file reading, realpath verification and temporary file cleaning.
- `apps/pixcode-cli/packages/core/src/tool/types.ts`
  - Add optional cwd setter in `ToolExecutionContext`.
- `apps/pixcode-cli/packages/core/src/tool/executor/types.ts`
  - Add optional `setWorkingDirectory` to executor options/deps.
- `apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts`
  - Inject cwd setter into tool context.
- `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
  - Provide a setter to write legal cwd to the current runtime instance; while retaining a stable `workspaceRoot` for use by project identity and message root.
- `apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts`
  - Bash foreground request enables cwd capture and consumes `result.resolvedCwd` after success.
- `apps/pixcode-cli/packages/adapters/tests/exec.test.ts`
  - Override adapter layer cwd capture.
- `apps/pixcode-cli/packages/core/tests/bash-handler.test.ts`
  - Override whether the Bash handler calls the cwd setter.
- `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`
  - Override runtime level persistence across Bash call cwd.

## Task 1: Extend Execution Contract

**Files:**
- Modify: `apps/pixcode-cli/packages/contracts/src/interfaces/execution.port.ts`

- [ ] **Step 1: Write contract field**

In `ExecutionRequest` add:

```ts
  /**
   * Internal state capture. Defaults to false and must only be enabled by the
   * Bash tool for foreground executions. This must not be used for hooks or
   * generic shell commands.
   */
  captureCwdAfterSuccess?: boolean;
```

In `ExecutionResult` add:

```ts
  /**
   * Final real cwd captured after a successful command. This is internal runtime
   * state and must not be serialized into provider-visible tool output.
   */
  resolvedCwd?: string;
```

- [ ] **Step 2: Run contract typecheck**

Run:

```bash
pnpm --filter @pixcode/contracts typecheck
```

Expected: PASS.

## Task 2: Adapter captures the final cwd of successful commands

**Files:**
- Modify: `apps/pixcode-cli/packages/adapters/src/exec/index.ts`
- Add: `apps/pixcode-cli/packages/adapters/src/exec/cwd-capture.ts`
- Test: `apps/pixcode-cli/packages/adapters/tests/exec.test.ts`

- [ ] **Step 1: Write the failed test first: successful shell command returns resolvedCwd**

Add tests in `exec.test.ts`, using temporary directory and real `NodeExecutionAdapter`:

```ts
it("captures final cwd for successful foreground shell commands when requested", async () => {
  const root = await mkdtemp(join(tmpdir(), "pixcode-exec-cwd-"));
  const child = join(root, "child");
  await mkdir(child);

  try {
    const adapter = new NodeExecutionAdapter();
    const result = await adapter.run({
      command: {
        mode: "shell",
        command: `cd ${JSON.stringify(child)}`,
      },
      cwd: root,
      captureCwdAfterSuccess: true,
    });

    expect(result.status).toBe("completed");
    expect(result.exitCode).toBe(0);
    expect(result.resolvedCwd).toBe(await realpath(child));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
```

- [ ] **Step 2: Write a test that does not capture cwd by default shell request**

This test ensures that generic `mode: "shell"` behaves unchanged and avoids affecting hooks or other future shell callers:

```ts
it("does not capture cwd for generic shell commands by default", async () => {
  const root = await mkdtemp(join(tmpdir(), "pixcode-exec-cwd-default-"));
  const child = join(root, "child");
  await mkdir(child);

  try {
    const adapter = new NodeExecutionAdapter();
    const result = await adapter.run({
      command: {
        mode: "shell",
        command: `cd ${JSON.stringify(child)}`,
      },
      cwd: root,
    });

    expect(result.status).toBe("completed");
    expect(result.exitCode).toBe(0);
    expect(result.resolvedCwd).toBeUndefined();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
```

Need to add imports:

```ts
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
```

- [ ] **Step 3: Test of writing failed command without updating cwd**

```ts
it("does not capture cwd when the shell command exits non-zero", async () => {
  const root = await mkdtemp(join(tmpdir(), "pixcode-exec-cwd-fail-"));
  const child = join(root, "child");
  await mkdir(child);

  try {
    const adapter = new NodeExecutionAdapter();
    const result = await adapter.run({
      command: {
        mode: "shell",
        command: `cd ${JSON.stringify(child)}; false`,
      },
      cwd: root,
      captureCwdAfterSuccess: true,
    });

    expect(result.status).toBe("failed");
    expect(result.exitCode).toBe(1);
    expect(result.resolvedCwd).toBeUndefined();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
```

- [ ] **Step 4: Write a Windows test without POSIX cwd capture enabled**

This test avoids the first version changing Windows shell behavior:

```ts
it("does not wrap Windows shell commands for POSIX cwd capture", () => {
  const resolved = resolveExecutionCommand(
    {
      mode: "shell",
      command: "cd C:\\repo",
    },
    {
      env: {
        COMSPEC: "C:\\Windows\\System32\\cmd.exe",
      },
      platform: "win32",
    },
  );

  expect(resolved).toEqual({
    args: [],
    file: "cd C:\\repo",
    shell: "C:\\Windows\\System32\\cmd.exe",
  });
});
```

If you end up exporting the wrapper helper independently as a testable function, you will instead directly assert Windows `createSpawnPlan(...).cwdFilePath === undefined`.

- [ ] **Step 5: Run test to confirm failure**

Run:

```bash
pnpm --filter @pixcode/adapters test -- tests/exec.test.ts
```

Expected: FAIL, the reason for failure is that `resolvedCwd` has not been implemented yet.

- [ ] **Step 6: Implement cwd wrapper**

Construct the cwd capture plan before `NodeExecutionAdapter.spawnChild()` and do not directly rewrite the request. cwd capture details are placed in `src/exec/cwd-capture.ts` to avoid further expansion of `index.ts`.

```ts
interface CwdCapturePlan {
  command: ExecutionCommand;
  cwdFilePath?: string;
}
```

Added helper behavior:

```ts
function createCwdCapturePlan(
  request: ExecutionRequest,
  platform: NodeJS.Platform,
): CwdCapturePlan {
  if (
    request.captureCwdAfterSuccess !== true ||
    request.command.mode !== "shell" ||
    platform === "win32"
  ) {
    return { command: request.command };
  }

  const cwdCaptureDir = tmpdir();
  mkdirSync(cwdCaptureDir, { recursive: true });
  const cwdFilePath = join(cwdCaptureDir, `pixcode-${crypto.randomUUID()}-cwd`);
  const wrappedCommand = `${request.command.command}\n__pixcode_status=$?\nif [ "$__pixcode_status" -eq 0 ]; then pwd -P > ${shellQuote(cwdFilePath)}; fi\nexit "$__pixcode_status"`;

  return {
    command: {
      ...request.command,
      command: wrappedCommand,
    },
    cwdFilePath,
  };
}
```

Added `shellQuote(value: string)`, only for POSIX cwd file path:

```ts
function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}
```

Chinese comments should be written near wrapper:

```ts
// Reason for fix: Bash prompt statement cwd is retained across calls, but runtime cwd is never written back after execution.
// Each time Bash still starts a new shell; after success, only the final pwd -P is written back to the main process, and env/alias/function cannot be persisted.
// By default, shell, hooks, and background commands do not take this branch to avoid changing other execution surfaces.
```

- [ ] **Step 7: Backfill cwdFilePath into result**

Save `cwdFilePath` in `run()` and read it after child completes:

```ts
const resolvedCwd = readCapturedCwd(cwdFilePath);
```

`readCapturedCwd` must satisfy:

```ts
function readCapturedCwd(cwdFilePath?: string): string | undefined {
  if (!cwdFilePath) return undefined;
  try {
    const value = readFileSync(cwdFilePath, "utf8").replace(/\r?\n$/u, "");
    if (!value) return undefined;
    const stats = statSync(value);
    if (!stats.isDirectory()) return undefined;
    return realpathSync(value);
  } catch {
    return undefined;
  } finally {
    try {
      unlinkSync(cwdFilePath);
    } catch {
      // ignore cleanup failure
    }
  }
}
```

To synchronize fs imports, you need to add `readFileSync`, `realpathSync`, `statSync`, `unlinkSync`.

- [ ] **Step 8: Run adapter test**

Run:

```bash
pnpm --filter @pixcode/adapters test -- tests/exec.test.ts
```

Expected: PASS.

## Task 3: Tool Context Add cwd setter

**Files:**
- Modify: `apps/pixcode-cli/packages/core/src/tool/types.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/types.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`

- [ ] **Step 1: Extended type**

In `ToolExecutionContext` add:

```ts
  setWorkingDirectory?: (cwd: string) => void | Promise<void>;
```

In `ToolExecutorOptions` and `ToolExecutorDeps` add:

```ts
  setWorkingDirectory?: (cwd: string) => void | Promise<void>;
```

Note: Do not automatically call this setter based on any tool output in the executor. Call sites are only allowed in Bash handlers.

- [ ] **Step 2: call-runner injects context**

Add when constructing `context`:

```ts
      setWorkingDirectory: deps.setWorkingDirectory,
```

- [ ] **Step 3: runtime provides setter**

Add where `AgentRuntime` creates tool executor deps:

```ts
        setWorkingDirectory: (cwd) => {
          this.workingDirectory = cwd;
        },
```

Chinese comments are written next to the setter:

```ts
        // Bash will write back cwd after successful execution; only update the current runtime instance to avoid contaminating the parent agent or other sessions.
```

- [ ] **Step 4: Run core typecheck**

Run:

```bash
pnpm --filter @pixcode/core typecheck
```

Expected: PASS.

## Task 4: Bash Handler consumes resolvedCwd

**Files:**
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts`
- Test: `apps/pixcode-cli/packages/core/tests/bash-handler.test.ts`

- [ ] **Step 1: Write handler test first: foreground successfully updates cwd**

In `bash-handler.test.ts` add:

```ts
it("updates session cwd from successful foreground Bash execution", async () => {
  const nextCwd = resolve("/tmp/pixcode-next-cwd");
  let observedCwd: string | undefined;
  let capturedRequest: ExecutionRequest | undefined;
  const executionPort: ExecutionPort = {
    async run(request) {
      capturedRequest = request;
      return executionResult({
        status: "completed",
        exitCode: 0,
        resolvedCwd: nextCwd,
      });
    },
  };

  await bashHandler(
    { command: "cd /tmp/pixcode-next-cwd" } satisfies BashInput,
    contextWith(executionPort, {
      setWorkingDirectory: (cwd) => {
        observedCwd = cwd;
      },
    }),
  );

  expect(capturedRequest?.captureCwdAfterSuccess).toBe(true);
  expect(observedCwd).toBe(nextCwd);
});
```

`contextWith` helper needs to support `setWorkingDirectory` override.

- [ ] **Step 2: Write background test without updating cwd**

```ts
it("does not capture or update cwd for background Bash execution", async () => {
  let observedCwd: string | undefined;
  let capturedRequest: ExecutionRequest | undefined;
  const executionPort: ExecutionPort = {
    async run() {
      throw new Error("run should not be used for background execution");
    },
    async start(request) {
      capturedRequest = request;
      return {
        taskId: "exec_bg",
        status: "running",
        startedAt: new Date(),
      };
    },
  };

  await bashHandler(
    { command: "cd /tmp", run_in_background: true } satisfies BashInput,
    contextWith(executionPort, {
      setWorkingDirectory: (cwd) => {
        observedCwd = cwd;
      },
    }),
  );

  expect(capturedRequest?.captureCwdAfterSuccess).toBeUndefined();
  expect(observedCwd).toBeUndefined();
});
```

- [ ] **Step 3: Write failed / timed_out test without updating cwd**

```ts
it.each([
  ["failed", executionResult({ status: "failed", exitCode: 1, resolvedCwd: "/tmp/ignored" })],
  ["timed_out", executionResult({ status: "timed_out", timedOut: true, resolvedCwd: "/tmp/ignored" })],
])("does not update cwd for %s Bash results", async (_name, result) => {
  let observedCwd: string | undefined;
  const executionPort: ExecutionPort = {
    async run() {
      return result;
    },
  };

  await bashHandler(
    { command: "cd /tmp && false" } satisfies BashInput,
    contextWith(executionPort, {
      setWorkingDirectory: (cwd) => {
        observedCwd = cwd;
      },
    }),
  );

  expect(observedCwd).toBeUndefined();
});
```

- [ ] **Step 4: Run test to confirm failure**

Run:

```bash
pnpm --filter @pixcode/core test -- tests/bash-handler.test.ts
```

Expected: FAIL, the reason for failure is that the Bash request does not set capture or does not consume `resolvedCwd`.

- [ ] **Step 5: Implement Bash handler update**

In `createExecutionRequest`:

```ts
    captureCwdAfterSuccess: input.run_in_background ? undefined : true,
```

After `bashHandler` foreground run, consume before `toBashOutput`:

```ts
  if (result.status === "completed" && result.exitCode === 0 && result.resolvedCwd) {
    await context.setWorkingDirectory?.(result.resolvedCwd);
  }
```

Chinese note:

```ts
  // Reason for repair: Bash does not reuse the shell process. The final cwd of successful Bash needs to be written back to the session, and subsequent calls can be executed from the new cwd.
  // This only updates the internal runtime cwd and does not change the provider-visible Bash output.
```

- [ ] **Step 6: Run handler test**

Run:

```bash
pnpm --filter @pixcode/core test -- tests/bash-handler.test.ts
```

Expected: PASS.

## Task 5: Runtime level regression testing

**Files:**
- Test: `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`

- [ ] **Step 1: Write cross-Bash call cwd persistence test**

Add runtime integration test and use fake execution port to observe the second cwd:

```ts
it("persists Bash cwd updates across tool calls in the same runtime", async () => {
  const root = resolve("/tmp/pixcode-runtime-cwd-root");
  const child = resolve(root, "child");
  const observedCwds: string[] = [];
  const executionPort: ExecutionPort = {
    async run(request) {
      observedCwds.push(request.cwd ?? "");
      if (observedCwds.length === 1) {
        return executionResult({
          status: "completed",
          exitCode: 0,
          resolvedCwd: child,
        });
      }
      return executionResult({
        status: "completed",
        exitCode: 0,
        stdout: request.cwd ?? "",
      });
    },
  };

  const runtime = createRuntimeForTest({
    executionPort,
    workingDirectory: root,
  });

  await runSingleToolCall(runtime, {
    id: "toolu_cd",
    name: "Bash",
    input: { command: "cd child" },
  });
  await runSingleToolCall(runtime, {
    id: "toolu_pwd",
    name: "Bash",
    input: { command: "pwd" },
  });

  expect(observedCwds).toEqual([root, child]);
});
```

If the existing `runtime-tool-loop.test.ts` does not have exactly the same helper, reuse the existing runtime factory and tool-call driver methods of the file without adding a second set of runtime harness.

- [ ] **Step 2: Run runtime test**

Run:

```bash
pnpm --filter @pixcode/core test -- tests/runtime-tool-loop.test.ts
```

Expected: PASS.

## Task 6: Side Effect Regression Testing

**Files:**
- Test: `apps/pixcode-cli/packages/core/tests/tool-executor-trace.test.ts`
- Test: `apps/pixcode-cli/packages/core/tests/bash-handler.test.ts`
- Test: `apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts`

- [ ] **Step 1: configured hooks without setting cwd capture**

Assert that hook request does not have cwd capture enabled near an existing configured hook test:

```ts
expect(capturedRequest?.captureCwdAfterSuccess).toBeUndefined();
```

If the current test does not expose `capturedRequest`, only modify the fake `ExecutionPort.run` collection request of the test, and do not add a second set of hook harness.

- [ ] **Step 2: Bash provider-visible output does not contain resolvedCwd**

In `bash-handler.test.ts` add:

```ts
it("does not expose resolved cwd in provider-visible Bash content", async () => {
  const executionPort: ExecutionPort = {
    async run() {
      return executionResult({
        status: "completed",
        exitCode: 0,
        resolvedCwd: "/tmp/secret-cwd",
        stdout: "ok\n",
      });
    },
  };

  const output = (await bashHandler(
    { command: "cd /tmp/secret-cwd && echo ok" } satisfies BashInput,
    contextWith(executionPort),
  )) as BashOutput;

  const content = bashToolEntry.formatModelContent?.(output);
  expect(content).toBe("ok");
  expect(JSON.stringify(output)).not.toContain("resolvedCwd");
  expect(JSON.stringify(content)).not.toContain("secret-cwd");
});
```

- [ ] **Step 3: Bash contract metadata does not change concurrency semantics**

Confirm in `tool-contracts.test.ts`:

```ts
expect(bashToolEntry.metadata.concurrentSafe).toBe(false);
```

This assertion prevents Bash concurrency semantics from being turned on when cwd persistence is online, causing cwd update ordering risks.

- [ ] **Step 4: Run side effect regression testing**

Run:

```bash
pnpm --filter @pixcode/core test -- tests/tool-executor-trace.test.ts tests/bash-handler.test.ts tests/tool-contracts.test.ts
```

Expected: PASS.

## Task 7: Validation and regression scope

- [ ] **Step 1: Run focused tests**

Run:

```bash
pnpm --filter @pixcode/contracts typecheck
pnpm --filter @pixcode/adapters test -- tests/exec.test.ts
pnpm --filter @pixcode/core test -- tests/bash-handler.test.ts
pnpm --filter @pixcode/core test -- tests/runtime-tool-loop.test.ts
pnpm --filter @pixcode/core test -- tests/tool-executor-trace.test.ts tests/tool-contracts.test.ts
```

Expected: all PASS.

- [ ] **Step 2: Run touched package typecheck/lint**

Run:

```bash
pnpm --filter @pixcode/adapters typecheck
pnpm --filter @pixcode/core typecheck
pnpm --filter @pixcode/adapters lint
pnpm --filter @pixcode/core lint
```

Expected: all PASS.

- [ ] **Step 3: Optional real smoke**

Execute a minimal real trajectory in the pixcode CLI runnable environment:

```bash
pixcode --prompt "Use Bash to run: mkdir -p /tmp/pixcode-cwd-smoke/child && cd /tmp/pixcode-cwd-smoke/child. Then use Bash to run: pwd."
```

Expected: The stdout of the second Bash result is `/tmp/pixcode-cwd-smoke/child`.

## Shell / cwd dependency impact sorting

| Relying party | Current dependency | This impact assessment |
| --- | --- | --- |
| Bash foreground | Set `shellProfile: "posix-bash"` and `captureCwdAfterSuccess: true` by the Bash handler, and consume `ExecutionResult.resolvedCwd` after success. | Affected and expected: cwd persistence within the main scope project; cwd outside the project reset to `workspaceRoot` and append reset stderr. |
| Bash background | Bash handler uses `executionPort.start`, request does not set cwd capture; adapter `start()` will also remove the capture field. | Does not update cwd, does not append reset; background stdout/stderr path behavior remains as is. |
| subagent Bash | `AgentRuntime` maps `taskType: "subagent_child"` to `runtimeScope: "subagent"`. | Do not consume `resolvedCwd`, do not reset, do not append provider-visible cwd copy, subagent does not change cwd. |
| failed / timeout / canceled / spawn_error Bash | adapter only returns `resolvedCwd` when `status === "completed" && exitCode === 0`; policy also only accepts this status. | Do not update cwd and do not append reset to avoid failed commands from polluting session cwd. |
| configured hooks / plugin command hooks | hooks call `ExecutionPort.run({ command: { mode: "shell" } })` directly without setting `shellProfile` or `captureCwdAfterSuccess`. | Does not capture cwd and does not update runtime cwd; it will only continue to use the current runtime cwd as the hook execution directory. |
| generic `ExecutionPort` shell request | contract The default `captureCwdAfterSuccess` is false, `cwd-capture` only takes effect when explicitly true and `mode: "shell"`. | Default behavior remains unchanged; non-Bash callers will not automatically persist cwd due to shell mode. |
| Read/Edit/Write/Glob/Grep/Agent/Workflow and other tools | Do path resolution or permission boundaries through `context.workingDirectory` and stable `context.workspaceRoot`. | You will only see the cwd executed after successful Bash update; the workspace root / project identity does not drift with the cwd. |
| MCP / memory / hooks context / history persistence | Read runtime current `workingDirectory`; message `path.root` uses stable `workspaceRoot`. | message `path.cwd` can reflect Bash cwd; `path.root`, project id, session discovery do not change. |
| symlink workspace | context root may be the symlink passed in by the user, cwd capture uses `pwd -P` / realpath to get the physical path. | policy uniformly compares logical paths and realpath equivalence boundaries to avoid misjudgment of physical children within the project as outside the project. |
| Windows shell | foreground cwd capture uses cmd-compatible wrapper; cwd policy uses the current Node running platform in the production path and does not transparently transmit the platform to `ToolExecutionContext` / executor; Windows path normalization is covered by the shared tool path normalizer drive-letter, extended drive prefix, Git Bash `/c/...` alias. | The default cmd/ComSpec path continues to be available; the POSIX wrapper will not be applied to the Windows shell; Windows path normalization is no longer maintained separately by Bash, and the platform will not be inferred based on the path string; the helper single test can explicitly pass in `win32` to cover the Windows branch. |

## Risk list

| Risks | Control methods |
| --- | --- |
| Failed commands also change cwd | The wrapper only writes the cwd file at exit code 0. |
| provider-visible output change | `resolvedCwd` only internally context setter Consumption, no entry `BashOutput`;only main foreground Appended when successfully leaving the project boundary reset stderr. |
| background command changes session cwd | background request does not set `captureCwdAfterSuccess`, and the handler does not consume cwd. |
| hooks/plugin affected | Capture is only enabled by Bash handler; generic `mode: "shell"` default behavior remains unchanged. |
| Misuse of setters by other tools | executors do not automatically call setters; only Bash handlers consume `resolvedCwd`. |
| provider-visible content leak cwd | `resolvedCwd` does not enter `BashOutput`; add formatter/serializer regression test. |
| Concurrent Bash update order is undefined | Keeping Bash `concurrentSafe: false`, this plan does not change the scheduling semantics. |
| cwd file leak | The adapter is `finally` deleted after reading; it is also deleted if the reading fails. |
| subagent pollutes the main runtime cwd | setter only updates the current runtime instance. |
| Windows Behavior Shift | Default `cmd.exe` / `ComSpec` shell has captured cwd using cmd-compatible wrapper; PowerShell / Git Bash shell provider remains as subsequent independent scope. |

## Completion criteria

- After Bash foreground successfully executes `cd`, subsequent tool calls in the same runtime use the new cwd.
- Bash failed / timeout / canceled / background does not update cwd.
- When main foreground Bash successfully leaves the workspace boundary, provider-visible Bash result appends `Shell cwd was reset to <root>`; no copy is added in other cwd scenarios.
- hooks/configured shell command are not affected.
- Default behavior for non-Bash tools and generic `mode: "shell"` requests remains unchanged.
- Bash `concurrentSafe` remains `false`.
- Focused tests and touched package typecheck/lint all passed.
