# Core / Adapters Boundary Refactor Plan

## Document positioning

This article is an implementation-level transformation plan. The goal is to bring the current implementation back to the layered boundaries defined by `architecture.md`:

- `core` only relies on `contracts` and only expresses business intentions and state transitions.
- `adapters` only relies on `contracts` and is responsible for external I/O such as file system, sub-process, network, model SDK, storage, logs, configuration, etc.
- `bootstrap` is the only combination layer, responsible for binding the ports required by the core to specific adapters.

This article is not the final interface RFC. The port names and stage tasks listed here are intended to guide migration; the full schema, error types, cancellation semantics, and cross-platform details for each port should still go into the corresponding RFC.

## Current issues

The current implementation already suffers from core/adapters boundary leaks:

1. `@pixcode/core` depends on `@pixcode/adapters`, which violates the compilation dependency direction of v2.
2. `packages/core/src/runtime.ts` directly references `AiSdkModelAdapter`, causing the provider SDK adapter form to enter the core.
3. `packages/core/src/tool/handlers/read.ts`, `write.ts`, `edit.ts` directly use `fs/promises`.
4. `packages/core/src/tool/handlers/bash.ts` directly uses `child_process.exec` and executes it through shell string.
5. The registration of the built-in tool and the specific I/O handler are located in the core, which makes ToolRuntime unable to achieve pure business orchestration.
6. `ToolRegistry.toContracts()` currently only exposes the tool schema to the model, and does not connect the model tool call back to the permission / scheduler / executor life cycle of PixCode.
7. Capabilities such as config, logging, and model adapter are taking shape at the adapter layer, but the core has not yet uniformly consumed these capabilities through the contracts port.

These problems have three consequences:

- core cannot be tested independently, and tests will be tainted by Node I/O, provider SDK and platform differences.
- Permissions, auditing, cancellation, retry, artifact, and trace cannot uniformly cover all external side effects.
- Windows/macOS/Linux file and sub-process differences will be scattered into business code.

## Target

After this transformation is completed, the following should be met:

- `packages/core/package.json` no longer depends on `@pixcode/adapters`.
- `packages/core/src/**` does not directly import `node:fs`, `fs/promises`, `node:child_process`, `child_process`, provider SDK, HTTP SDK or adapter implementation.
- `core` calls models, tool I/O, logging, trace, storage and configuration through ports in contracts.
- built-in tools Can be divided into two layers:core in tool contract / lifecycle,adapters in Node I/O implementation.
- bootstrap creates adapter instance and injects AgentRuntime/ToolRuntime.
- Single testing can use fake ports to cover the core's agent loop, tool lifecycle, permission and error path.

## non-target

This plan will not complete the following abilities at once:

- Incomplete implementation of SQLite event store.
- Incomplete sandbox implementation.
- Incomplete implementation of MCP/PixCode app-server.
- Incomplete implementation of compact/memory/subagent.
- Do not rewrite all tool behaviors, just remove the boundaries first and keep the minimum Read/Write/Edit/Bash runnable path.

## Target dependency direction

```text
packages/contracts
  ↑
packages/core          packages/adapters
  ↑                         ↑
  └──────── packages/bootstrap ────────┘
                  ↑
          packages/cli / tui / server
```

allow:

- `core -> contracts`
- `adapters -> contracts`
- `bootstrap -> contracts + core + adapters`
- `cli/tui/server -> bootstrap`

prohibit:

- `core -> adapters`
- `core -> fs / child_process / fetch / process.env`
- `adapters -> core`
- `contracts -> core / adapters / bootstrap`

## Contracts that need to be completed

### ModelPort

Replaces direct dependency on `AiSdkModelAdapter` in core.

Candidate Responsibilities:

- `generateText`
- `streamText`
- provider-neutral request / result / stream event
- model error normalization
- trace/abortSignal pass

Drop point:

- port definitions go into `packages/contracts/src/model` or `packages/contracts/src/interfaces/model.port.ts`.
- `AiSdkModelAdapter` implements this port.
- `AgentRuntimeDeps.modelAdapter` changed to `ModelPort`.

### FileSystemPort

Replaces `fs/promises` in core tool handler.

Candidate Responsibilities:

- read text / binary
- stat / exists
- mkdir
- atomic write
- compare-and-write / stale write check
- path normalization
- read baseline / revision / hash

Drop point:

- port definitions go into `contracts`.
- Node implementation goes into `adapters/src/fs`.
- In the first stage, let the core handler of Read / Write / Edit only express tool semantics and perform real I/O through `FileSystemPort`.
- If you want to support replaceable tool implementation in the future, move the handler registration to bootstrap/adapters; you can no longer bring Node `fs` back to the core.

### ContextSourcePort

Replaces direct detection of host processes, workspace files, and project structures in the context builder and runtime.

Candidate Responsibilities:

- Provide parsed `EnvInfo`, including cwd, platform, shell, Node/OS version.
- Find and read user instructions such as AGENTS.md / CLAUDE.md according to configuration.
- Detect project types, package managers, build files and package scripts.
- Return diagnostics instead of swallowing I/O errors in core.

Drop point:

- port definitions go into `contracts`.
- Node implementation goes into `adapters/src/context`.
- core `ContextBuilder` only renders `ContextSourceSnapshot` and does not directly read `process`, `node:fs` or project files.
- bootstrap is responsible for providing `workingDirectory`, core does not fall back to `process.cwd()`.

### ExecutionPort

Replaces `child_process.exec` in core.

Candidate Responsibilities:

- Execute the command using the argv array.
- Support cwd, env overlay, timeout, abortSignal.
- Support stdout/stderr streaming events and final results.
- Normalized exit code, signal, timeout, cancel, spawn error.
- Reserve sandbox policy.

Drop point:

- port definitions go into `contracts`.
- Node implementation into `adapters/src/exec`.
- Bash handler moved to adapters, core only dispatches `ExecutionPort` intent.

### ToolRuntimePort / ToolImplementationPort

Unpack the tool contract and tool implementation.

Candidate Responsibilities:

- core holds tool metadata, schema, permission, scheduler, and event lifecycle.
- adapter registration concrete tool implementation.
- The implementation can only do side effects through the adapter I/O port.
- Tool result first enters the unified serializer/artifact policy, and then feeds back into the model.

Drop point:

- The handler type of `ToolEntry` is moved to contracts or changed to port-based implementation.
- `core` no longer exports the Node built-in handler.
- `bootstrap` assembles the built-in tool implementation.

### Logger / Trace / Config

Already have a prototype, but the border needs to be closed:

- core only relies on `Logger`, `TraceContext`, and `ConfigPort` contracts.
- Node logger, env config, file config only exist adapters.
- env ​​reading only occurs in CLI/bootstrap/adapters and does not enter core.

## Phased plan

### Phase 0: Repair current health

Goal: Provide a reliable verification base for boundary transformation.

Task:

- Fix `Partial<RuntimeConfig>` type error in `packages/adapters/src/config/*.ts`.
- Make sure `pnpm test` can run to core/adapters/cli for all tests.
- Add real `lint` script to each package to prevent `pnpm lint` from running empty.
- Keep the user's changes in the current dirty worktree and do not perform irrelevant rollback.

acceptance:

- `pnpm test` passed.
- `pnpm lint` executes at least actual lint tasks and cannot display 0 tasks.

### Phase 1: Cut off core’s compilation dependency on adapters

Goal: Make core a pure business package again.

Task:

- Define minimal `ModelPort` in contracts.
- Changed `AgentRuntimeDeps.modelAdapter?: AiSdkModelAdapter` to `modelPort?: ModelPort`.
- `AiSdkModelAdapter` implements `ModelPort`.
- Removed `@pixcode/adapters` from `packages/core/package.json`.
- Add dependency guard test: core source code prohibits import `@pixcode/adapters`.

acceptance:

- `pnpm --filter @pixcode/core typecheck` does not require adapters build.
- `rg "@pixcode/adapters" packages/core/src packages/core/package.json` No results.

### Phase 2: Migrate built-in tool I/O to adapters

Goal: core no longer touches the file system and child processes directly.

Task:

- Define minimal `FileSystemPort` and `ExecutionPort` in contracts.
- Converg Node I/O for Read/Write/Edit to `FileSystemPort`, Bash continues through `ExecutionPort`.
- core retains tool schema, metadata, permission, scheduler, and event lifecycle.
- bootstrap injects Node `FileSystemPort` / `ExecutionPort` / `ContextSourcePort`.
- Add dependency guard test: core's file tool, runtime context initialization and context section prohibit import `fs`, `fs/promises`, and prohibit reading `process.cwd()` / `process.env` / `process.platform`.

acceptance:

- `rg "fs/promises|node:fs|process\\.cwd|process\\.env|process\\.platform" packages/core/src/runtime.ts packages/core/src/context packages/core/src/tool/handlers/{read,write,edit}.ts` No result.
- Read/Write/Edit single test uses fake `FileSystemPort` to cover the core life cycle.
- Node fs/context adapter single test covers the happy path of real I/O.

### Phase 3: Let the model tool call return to PixCode ToolRuntime

Goal: Model tool calls cannot bypass permissions, scheduling, auditing, and trace.

Task:

- `ToolRegistry.toContracts()` does not directly expose the I/O handler when the tool schema is visible in the generated model.
- After receiving the tool call, the Model adapter returns the core in the form of event, or enters the core `ToolRuntime` through the callback.
- AgentRuntime implements minimal tool loop:
  1. model request
  2. model tool call event
  3. schedule tools
  4. permission check / pending approval
  5. execute tools through ToolRuntime
  6. serialize tool results
  7. continue model request
- All tool lifecycle events use the same turn trace.

acceptance:

- A fake model returns a Read tool call, and the core can execute the fake Read implementation and feed the tool result back into the next round of model.
- High risk Bash generates pending / denied events under default policy instead of executing directly.
- When the tool result exceeds the budget, a summary and artifact reference are returned instead of being fully stuffed back into the model context.

### Phase 4: Convergence file writing correctness

Goal: Meet basic security requirements for cross-platform and concurrent writing.

Task:

- Read records file baseline: path, mtime or revision, hash, whether to truncate the read.
- Write / Edit reread and verify the baseline before writing.
- Support atomic write and handle Windows rename semantics.
- Give structured errors for symlinks, case sensitive differences, permission errors, BOM, newlines.
- Add per-path in-process lock, but don't treat it as a source of cross-process correctness.

acceptance:

- Direct overwriting of unread existing files is not allowed unless the user explicitly allows it.
- Edit/Write returns a stale write error when the file is modified externally after being read.
- macOS current platform tested; Windows/Linux risks are clearly documented in the adapter documentation.

### Phase 5: ExecutionPort cross-platform

Goal: Bash/command execution enters unified execution boundaries.

Task:

- ExecutionPort main path uses `spawn` / `execFile` argv array.
- Clarify shell mode and command mode, shell mode must explicitly declare the risk.
- Supports Windows `.cmd` / `.exe` search, space path, env key case, cwd verification.
- Support timeout, cancel, output truncation, streaming stdout/stderr.
- Support sandbox policy placeholder.

acceptance:

- command mode does not rely on POSIX shell.
- Both timeout and abortSignal can terminate the process and return structured results.
- Truncate when output exceeds budget and generate artifact / preview policy.

### Phase 6: Add architectural gatekeeping test

Goal: Prevent the boundary from rolling back again.

Task:

- Add tests in `tests/architecture-boundary.test.ts` or package.
- Check core package dependencies to only allow `@pixcode/contracts`, necessary pure type packages and test dependencies.
- Check core source to disable low-level I/O imports.
- Check adapters source to disable import `@pixcode/core`.
- Check contracts source to disable import core/adapters/bootstrap.

acceptance:

- Any new illegal import will cause CI to fail.

## Recommended submission split

1. `docs: add core adapters boundary plan`
2. `fix(adapters): make config adapters typecheck`
3. `test: add architecture boundary guards`
4. `refactor(contracts): add model port`
5. `refactor(core): depend on model port instead of ai sdk adapter`
6. `refactor(contracts): add filesystem and execution ports`
7. `refactor(tools): move node tool implementations to adapters`
8. `feat(core): route model tool calls through tool runtime`
9. `feat(fs): enforce read baseline and stale write checks`
10. `feat(exec): add cross-platform execution adapter`

## Risks and Precautions

- There are uncommitted changes in the current workspace, which must be split by file domain during migration to avoid overwriting other people's changes.
- `runtime.ts` is undergoing changes to model, tool, trace, and logger at the same time. It is recommended to extract the port first and then reconstruct the agent loop.
- The config adapter is still evolving. Let the types and tests turn green first, and then connect it to bootstrap.
- Don't copy adapter types to core to quickly cut dependencies; shared types must go into contracts.
- Do not move the Node I/O handler from core to adapters and still import it directly from core; registration must occur in bootstrap.

##Complete definition

When this plan is completed, the following commands should all be passed:

```sh
pnpm lint
pnpm test
pnpm --filter @pixcode/core typecheck
```

And the following checks should have no results:

```sh
rg "@pixcode/adapters" packages/core/src packages/core/package.json
rg "fs/promises|node:fs|child_process|node:child_process|process\\.env|fetch\\(" packages/core/src
rg "@pixcode/core" packages/adapters/src packages/adapters/package.json
```
