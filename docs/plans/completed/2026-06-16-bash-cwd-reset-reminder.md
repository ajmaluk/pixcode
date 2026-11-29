# Bash cwd reset realization plan

> ** Request for implementation of angent:** Implementation of the plan on a case-by-case basis as it is achieved. Every step is followed by a checkbox; Test before code change is performed. Recommended use `superpowers:executing-plans` By mandate. Do not autocommit unless the user specifically requests it.

**Target:** Achieve the Bashir main course cwddddryft processing: foreground Bash after successful implementation and durability if cwd is ultimately within the project boundary; If the cwd eventually floats outside the project, return runtime cwd reset to the root of the project and in the Bash provider-visible Add in result `Shell cwd was reset to <root>`.

** Structure:** does not introduce long-shelms or add a new global dimension system-reminder. Continue to use existing `ExecutionResult.resolvedCwd` Capture channel, add a small cwd policy layer to the Bash Handler to focus on whether to update the cwd, whether to reset and whether to add the Bash stderr file. Other tools, books, Background Bash, Failed Bash, Timeout Bash do not consume that policy.

**Technology warehouse:**TypeScript, Vitest, `@pixcode/contracts`,`@pixcode/core` Existing `ExecutionPort` cwd capture.

## Execute Status

The review has been completed as currently achieved. The final realization and the original plan were deliberately narrowed down in two ways:

- No longer support the maintenance of additional branches of the project work catalogue through environmental variables (()`maintainProjectWorkingDir`); Currently, only plain Bash cwd drift behaviour is achieved.
- No new runtime level subagent test; subagent behavior already in Bash handler/policy Layer cover, avoiding expansion for single branch.

2026-06-16 Validation results:

- `pnpm --filter @pixcode/core exec vitest run tests/bash-handler.test.ts tests/runtime-tool-loop.test.ts tests/bash-result-mapping.test.ts --reporter=dot` Passed, 129 testes passed.
- `pnpm --filter @pixcode/adapters exec vitest run tests/exec.test.ts --reporter=dot` Passed, 52 testes passed / 2 skinped.
- `pnpm --filter @pixcode/core typecheck` Pass.
- `pnpm --filter @pixcode/adapters typecheck` Pass.
- `pnpm lint` Pass, zero errors / 66 warnings.
- `pnpm typecheck` Still failed in warehouse history. `@pixcode/shared` export/type Issues; The failed file is not in this Bashret realization facet.

---

## Targeted behaviour

- Only main (non-subagent) Bash changes session cwd; Subagent Bash doesn't change cwd.
- (a) Check whether the final cwd leaves the original project boundary after the main route Bash has succeeded; When you leave, reset back to the original cwd, and put `<Original stderr Remove leading and trailing blanks>\nShell cwd was reset to <root>` The stderr was exposed to provider as Bashir result.
- Reset file only appears in the rash tool result stderr, not independent system-reminder; Other settings, such as model effort, do not affect the act.

## Before realization PixCode Status

- `apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts`
  - Foreground Bash will set `captureCwdAfterSuccess: true`.
  - Success and `exitCode === 0` Directly `setWorkingDirectory(result.resolvedCwd)`.
  - Not at this point. `resolvedCwd` Whether or not to leave `workspaceRoot` And I won't add it. `Shell cwd was reset to ...`.
- `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
  - `workingDirectory` Could be updated by Bash.
  - `workspaceRoot` Keeps the session initial working area boundary.
- `apps/pixcode-cli/packages/core/src/tool/types.ts`
  - `ToolExecutionContext` There is no scope that can distinguish the main route from the subagent.

## Design boundaries

- Only Bash Handler `resolvedCwd`. Execuator, serializer, other tool do not make cwd extrapolation.
- Foreground Bash; Background Bash continues to capture and update cwd.
- Handle Only `status === "completed"` and `exitCode === 0` Results; Failed, timed out, managed not to trigger reset reminder.
- Just... `taskType === "subagent_child"` Considers the subagent branch. Other runtimes first keep the main line semantics and avoid changing the workflow/fork behavior together.
- No, I don't. `resolvedCwd` The field itself is sequenced to processer; Provider only sees `Shell cwd was reset to <root>` The case.
- `workspaceRoot` / session identity / persisted message `path.root` No, Bash. `cd` Drifting.
- Paths include judgments that must be compatible macOS, Linux, Windows; Can not open message `startsWith`.

## Documentation planning

- Amendments: `apps/pixcode-cli/docs/bash-cwd-persistence-plan.md`
  - Update old borders: provider-visible Bash output adds reset stager to the reset scene.
- Revision: Bash matrix (deleted, Bash behaviour with `apps/pixcode-cli/docs/design/v2/tool/04-bash.md` applicable)
  - Updates the cwd reset case, marked as the production Bash handler behavior.
- Amendments: `apps/pixcode-cli/packages/core/src/tool/types.ts`
  - Add narrow: `ToolRuntimeScope = "main" | "subagent"`.
- Amendments: `apps/pixcode-cli/packages/core/src/tool/executor/types.ts`
  - Here you go, execulator. options/deps Increase `runtimeScope`.
- Amendments: `apps/pixcode-cli/packages/core/src/tool/executor/impl.ts`
  - Default scope for execuator `"main"`.
- Amendments: `apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts`
  - Put the scope in. `ToolExecutionContext`.
- Amendments: `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
  - `taskType === "subagent_child"` Organisation `runtimeScope: "subagent"` Other scenes `"main"`.
- Add: `apps/pixcode-cli/packages/core/src/tool/handlers/bash-cwd-policy.ts`
  - Focused cwd update/reset/reminder Decision-making.
- Amendments: `apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts`
  - Replace Direct with policy `setWorkingDirectory(result.resolvedCwd)`.
  - Yes. `toBashOutput` . Adds reset stderr by parameter.
- Amendments: `apps/pixcode-cli/packages/core/tests/bash-handler.test.ts`
  - Adds cwd reset / subagent / env / Windows path over to the handler layer.
- Amendments: `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`
  - Adds the runtime end twice called cwd reset back.

---

## Task 1: Update the spec document first

** Documents:**

- Amendments: `apps/pixcode-cli/docs/bash-cwd-persistence-plan.md`
- Revision: Bash matrix (deleted, Bash behaviour with `apps/pixcode-cli/docs/design/v2/tool/04-bash.md` applicable)

- [x] **Step 1: Update in cwd policy document provider-visible Boundary**

Yes. `apps/pixcode-cli/docs/bash-cwd-persistence-plan.md` Middle old ones."provider-visible "Bash output unchanged" to read:

```md
### Provider-visible cwd reset

The old plan only implemented Bash cwd persistence and did not implement cwd reset reminder. The boundary is now updated to: main-thread foreground After successful execution of Bash, if the final cwd leaves the session project boundary, the runtime must reset back to the session root and append `Shell cwd was reset to <root>` via Bash stderr.

This is not a standalone `<system-reminder>`, nor is it a message spelled out by the serializer layer; it is part of the provider-visible content of the Bash tool result. `resolvedCwd` is still an internal field and is not allowed to go directly to provider-visible output.
```

- [x] **Step 2: Update cwd reet row of conformance matrix**

In the Bash matrix (deleted, Bash behaviour with `apps/pixcode-cli/docs/design/v2/tool/04-bash.md` Update cwd reset case to:

```md
| 20 | real shell execution | `commands that leave cwd outside the project append a shell reset message` | Command `cd /tmp` After leaving the project cwd, provider-visible result appends a cwd reset message. | planned | Append `Shell cwd was reset to <root>` in Bash result stderr, not separate system-reminder. | Execute cwd policy when Bash handler consumes `resolvedCwd`: main foreground success out of bounds reset to workspaceRoot and append stderr; subagent/background/failed/timeout is not triggered. |
```

- [x] **Step 3: Check the document diff**

Run:

```bash
git diff -- apps/pixcode-cli/docs/bash-cwd-persistence-plan.md
```

Expected: Only document synonyms are updated and no code changes are made.

---

## Task 2: add minimum runtime cape to the tool context

** Documents:**

- Amendments: `apps/pixcode-cli/packages/core/src/tool/types.ts`
- Amendments: `apps/pixcode-cli/packages/core/src/tool/executor/types.ts`
- Amendments: `apps/pixcode-cli/packages/core/src/tool/executor/impl.ts`
- Amendments: `apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts`
- Amendments: `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`

- [x] **Step 1: Add an optional scope** in tooltext

Yes. `apps/pixcode-cli/packages/core/src/tool/types.ts` Add the following:

```ts
export type ToolRuntimeScope = "main" | "subagent";
```

Yes. `ToolExecutionContext` , and add the following optional fields:

```ts
  runtimeScope?: ToolRuntimeScope;
```

The option is maintained to reduce the variation of unrelated tests and handwritten details; Bash policy will consider default values as `"main"`.

- [x] **Step 2: executor types add scope**

Yes. `apps/pixcode-cli/packages/core/src/tool/executor/types.ts` , and then replace "import" with "include" `ToolRuntimeScope`:

```ts
import type {
  ExecutableToolCall,
  ReadFileStateMap,
  ToolBatchEvent,
  ToolExecutionResult,
  ToolRuntimeScope,
} from "../types.js";
```

Yes. `ToolExecutorOptions` Add the following:

```ts
  runtimeScope?: ToolRuntimeScope;
```

Yes. `ToolExecutorDeps` Add the following:

```ts
runtimeScope: ToolRuntimeScope;
```

- [x] **Step 3: external defaultmain**

Yes. `apps/pixcode-cli/packages/core/src/tool/executor/impl.ts` Construct `this.deps` \* The present document is being issued without formal editing.

```ts
      runtimeScope: options.runtimeScope ?? "main",
```

- [x] **Step 4: call-runner EnterContext**

Yes. `apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts` Construct `ToolExecutionContext` \* The present document is being issued without formal editing.

```ts
      runtimeScope: deps.runtimeScope,
```

- [x] \*\*Step 5: AgentRuntime Map

Yes. `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts` It's... `createToolExecutor({...})` Add the following to the parameter:

```ts
        runtimeScope: this.config.taskType === "subagent_child" ? "subagent" : "main",
```

It's not working here. `parentSessionId` Broadening judgment. The subagent branch needs a clear sub-identity. PixCode The clearest semantic of the time is `taskType === "subagent_child"`.

- [x] **Step 6: Run narrow type/test Validation**

Run:

```bash
pnpm --filter @pixcode/core test -- bash-handler.test.ts
```

Expected: If failure occurs, only testing will be needed for helper `runtimeScope` and type of problem; There should be no change in the behaviour of other instruments.

---

## Task 3: Add Bash cwd policy helper

** Documents:**

- Add: `apps/pixcode-cli/packages/core/src/tool/handlers/bash-cwd-policy.ts`
- Amendments: `apps/pixcode-cli/packages/core/tests/bash-handler.test.ts`

- [x] **Step 1: Create helper files**

Add `apps/pixcode-cli/packages/core/src/tool/handlers/bash-cwd-policy.ts`:

```ts
import path from "node:path";
import type { ExecutionResult } from "@pixcode/contracts";
import type { ToolRuntimeScope } from "../types.js";

export interface BashCwdPolicyInput {
  resolvedCwd: string | undefined;
  status: ExecutionResult["status"];
  exitCode: number | undefined;
  workspaceRoot: string;
  runtimeScope?: ToolRuntimeScope;
  maintainProjectWorkingDir?: boolean;
}

export interface BashCwdPolicyDecision {
  nextWorkingDirectory?: string;
  stderrSuffix?: string;
}

export function decideBashCwdPolicy(input: BashCwdPolicyInput): BashCwdPolicyDecision {
  if (input.status !== "completed") return {};
  if (input.exitCode !== 0) return {};
  if (!input.resolvedCwd) return {};
  if ((input.runtimeScope ?? "main") !== "main") return {};

  const workspaceRoot = normalizeCwdBoundary(
    input.workspaceRoot,
    choosePathApi(input.workspaceRoot),
  );
  const resolvedCwd = normalizeCwdBoundary(
    input.resolvedCwd,
    choosePathApi(input.resolvedCwd, input.workspaceRoot),
  );

  if (input.maintainProjectWorkingDir) {
    return { nextWorkingDirectory: workspaceRoot };
  }

  if (isInsideOrSamePath(resolvedCwd, workspaceRoot)) {
    return { nextWorkingDirectory: resolvedCwd };
  }

  return {
    nextWorkingDirectory: workspaceRoot,
    stderrSuffix: `Shell cwd was reset to ${workspaceRoot}`,
  };
}

function isInsideOrSamePath(child: string, parent: string): boolean {
  const pathApi = choosePathApi(child, parent);
  const normalizedChild = normalizeCwdBoundary(child, pathApi);
  const normalizedParent = normalizeCwdBoundary(parent, pathApi);
  const relativePath = pathApi.relative(normalizedParent, normalizedChild);
  return (
    relativePath === "" || (!relativePath.startsWith("..") && !pathApi.isAbsolute(relativePath))
  );
}

function choosePathApi(...values: string[]): typeof path.posix | typeof path.win32 {
  return values.some(looksLikeWindowsPath) ? path.win32 : path.posix;
}

function looksLikeWindowsPath(value: string): boolean {
  return /^[a-zA-Z]:[\\/]/.test(value) || value.startsWith("\\\\");
}

function normalizeCwdBoundary(
  value: string,
  pathApi: typeof path.posix | typeof path.win32,
): string {
  let normalized = pathApi.normalize(value);
  if (pathApi === path.posix) {
    normalized = normalized
      .replace(/^\/private\/var\//, "/var/")
      .replace(/^\/private\/tmp(\/|$)/, "/tmp$1");
  }
  return pathApi === path.win32 ? normalized.toLowerCase() : normalized;
}
```

- [x] **Step 2: Filling the helper level test portal**

If... `bash-handler.test.ts` Not suitable for direct testing. Helper can be added to the same file `describe("Bash cwd policy", ...)`. Cover these four bases

```ts
describe("Bash cwd policy", () => {
  it("keeps cwd when resolved cwd stays inside workspace", () => {
    expect(
      decideBashCwdPolicy({
        status: "completed",
        exitCode: 0,
        resolvedCwd: "/repo/subdir",
        workspaceRoot: "/repo",
        runtimeScope: "main",
      }),
    ).toEqual({ nextWorkingDirectory: "/repo/subdir" });
  });

  it("resets cwd and returns provider-visible stderr suffix when resolved cwd leaves workspace", () => {
    expect(
      decideBashCwdPolicy({
        status: "completed",
        exitCode: 0,
        resolvedCwd: "/tmp/outside",
        workspaceRoot: "/repo",
        runtimeScope: "main",
      }),
    ).toEqual({
      nextWorkingDirectory: "/repo",
      stderrSuffix: "Shell cwd was reset to /repo",
    });
  });

  it("does not update cwd for subagent scope", () => {
    expect(
      decideBashCwdPolicy({
        status: "completed",
        exitCode: 0,
        resolvedCwd: "/tmp/outside",
        workspaceRoot: "/repo",
        runtimeScope: "subagent",
      }),
    ).toEqual({});
  });

  it("handles Windows path containment case-insensitively", () => {
    expect(
      decideBashCwdPolicy({
        status: "completed",
        exitCode: 0,
        resolvedCwd: "C:\\Repo\\Subdir",
        workspaceRoot: "c:\\repo",
        runtimeScope: "main",
      }),
    ).toEqual({ nextWorkingDirectory: "c:\\repo\\subdir" });
  });
});
```

- [x] **Step 3: Run test confirmation failed first** (post facto: landed, not redoed) red-run; Eventually, green. See you later. Task 8)

Run:

```bash
pnpm --filter @pixcode/core test -- bash-handler.test.ts
```

It is anticipated that: helper/import Failed to access or assert a mismatch. Failed must come from a cwd policy test.

---

## Task 4: Bash handler consumption policy

** Documents:**

- Amendments: `apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts`

- [x] **Step 1: Introduction policy**

Yes. `bash.ts` Top addition:

```ts
import { decideBashCwdPolicy } from "./bash-cwd-policy.js";
```

- [x] **Step 2: Replace Direct setWorkingDirectory** (Final realization of environmental variables that do not include maintenance of the project work catalogue)

Put the current logic:

```ts
if (result.status === "completed" && result.exitCode === 0 && result.resolvedCwd) {
  // Reason for fix: The shell process is not reused, but successful Bash needs to write the final cwd back to the session.
  await context.setWorkingDirectory?.(result.resolvedCwd);
}
return toBashOutput(result, parsed, context);
```

There shall be substituted:

```ts
const cwdDecision = decideBashCwdPolicy({
  status: result.status,
  exitCode: result.exitCode,
  resolvedCwd: result.resolvedCwd,
  workspaceRoot: context.workspaceRoot,
  runtimeScope: context.runtimeScope,
});
if (cwdDecision.nextWorkingDirectory) {
  // Reason for repair: After the main thread Bash succeeds, the cwd in the project is retained;
  // When leaving the project boundary, reset returns to the original workspace and puts the reset copy into Bash stderr.
  await context.setWorkingDirectory?.(cwdDecision.nextWorkingDirectory);
}
return toBashOutput(result, parsed, context, {
  stderrSuffix: cwdDecision.stderrSuffix,
});
```

- [x] **Step 3: Here. toBashOutput Increase options**

Replace the signature with the following:

```ts
async function toBashOutput(
  result: ExecutionResult,
  input: BashInput,
  context: ToolExecutionContext,
  options: { stderrSuffix?: string } = {},
): Promise<BashOutput> {
```

Amend the stderr structure to read:

```ts
const stderr = appendStderrSuffix(
  result.stderr.text || result.error?.message || "",
  options.stderrSuffix,
);
```

Add at the bottom of the document:

```ts
function appendStderrSuffix(stderr: string, suffix: string | undefined): string {
  if (!suffix) return stderr;
  return [stderr.trim(), suffix].filter(Boolean).join("\n");
}
```

- [x] **Step 4: Run Bash Handler Test**

Run:

```bash
pnpm --filter @pixcode/core test -- bash-handler.test.ts
```

Expected: cwdpolicy single and original Bash handler tests passed; If... `resolvedCwd` The privacy test failed. You have to press Task 5 Updated assertion.

---

## Task 5: Complete Bash Handler Behaviour Test

** Documents:**

- Amendments: `apps/pixcode-cli/packages/core/tests/bash-handler.test.ts`

- [x] **Step 1: cwd procedure test**

Existing `"updates session cwd from successful foreground Bash execution"` Keep semantics. Just make sure. `resolvedCwd` In workspace:

```ts
const nextCwd = resolve(projectRoot, "nested");
```

It is expected that:

```ts
expect(observedCwd).toBe(nextCwd);
expect(content).not.toContain("Shell cwd was reset");
```

- [x] **Step 2: Add Reset Test to Workspace**

Add:

```ts
it("resets main Bash cwd to workspace root and exposes reset stderr when final cwd leaves workspace", async () => {
  const outsideCwd = resolve("/tmp/pixcode-outside");
  let observedCwd: string | undefined;
  const executionPort: ExecutionPort = {
    async run() {
      return executionResult({
        status: "completed",
        exitCode: 0,
        resolvedCwd: outsideCwd,
        stdout: "done\n",
      });
    },
  };

  const output = (await bashHandler(
    { command: "cd /tmp/pixcode-outside && echo done" } satisfies BashInput,
    contextWith(executionPort, {
      workingDirectory: projectRoot,
      workspaceRoot: projectRoot,
      setWorkingDirectory: (cwd) => {
        observedCwd = cwd;
      },
    }),
  )) as BashOutput;

  expect(observedCwd).toBe(projectRoot);
  expect(output.stderr).toBe(`Shell cwd was reset to ${projectRoot}`);
  expect(bashToolEntry.formatModelContent?.(output)).toBe(
    `done\nShell cwd was reset to ${projectRoot}`,
  );
  expect(JSON.stringify(output)).not.toContain("resolvedCwd");
  expect(JSON.stringify(output)).not.toContain(outsideCwd);
});
```

- [x] **Step 3: Add new subagent without adding reset test**

Add:

```ts
it("does not reset or expose cwd reminder for subagent Bash scope", async () => {
  let observedCwd: string | undefined;
  const executionPort: ExecutionPort = {
    async run() {
      return executionResult({
        status: "completed",
        exitCode: 0,
        resolvedCwd: "/tmp/subagent-outside",
        stdout: "child\n",
      });
    },
  };

  const output = (await bashHandler(
    { command: "cd /tmp/subagent-outside && echo child" } satisfies BashInput,
    contextWith(executionPort, {
      runtimeScope: "subagent",
      setWorkingDirectory: (cwd) => {
        observedCwd = cwd;
      },
    }),
  )) as BashOutput;

  expect(observedCwd).toBeUndefined();
  expect(output.stderr).toBe("");
  expect(bashToolEntry.formatModelContent?.(output)).toBe("child");
});
```

`contextWith` Options need to be completed:

```ts
    runtimeScope?: ToolExecutionContext["runtimeScope"];
```

Return value added:

```ts
    runtimeScope: options.runtimeScope,
```

- [x] **Step 4: Update old Privacy Test**

Old Test `"does not expose resolved cwd in provider-visible Bash content"` If used `/tmp/secret-cwd` Now it's gonna trigger reset reminder. Change to workspace internal path:

```ts
const secretCwd = resolve(projectRoot, "secret-cwd");
```

The assertion remains that:

```ts
expect(JSON.stringify(output)).not.toContain("resolvedCwd");
expect(JSON.stringify(content)).not.toContain("resolvedCwd");
```

Don't say that again. provider-visible Content does not contain any cwd strings, as reset would have exposed root.

- [x] **Step 5: Run Handler Test**

Run:

```bash
pnpm --filter @pixcode/core test -- bash-handler.test.ts
```

Expected: all Bash Handler tests passed.

---

## Task 6: Completing runtime loop returns

** Documents:**

- Amendments: `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`

- [x] **Step 1: retain cwd procedure test**

Existing `"persists successful foreground Bash cwd across tool calls"` Continue to pass: the first Bash resolved to workspace directory, the second Bash `request.cwd` It should be the subdirectories.

- [x] **Step 2: Add a new jobspace and reset back to runtime test for root**

Add test:

```ts
it("resets Bash cwd to workspace root after a successful command leaves the workspace", async () => {
  const sessionId = createSessionId("runtime-bash-cwd-reset-reminder");
  const workspaceRoot = await mkdtemp(join(tmpdir(), "pixcode-bash-root-"));
  const outsideCwd = await mkdtemp(join(tmpdir(), "pixcode-bash-outside-"));
  const requests: ExecutionRequest[] = [];

  const executionPort: ExecutionPort = {
    async run(request) {
      requests.push(request);
      if (requests.length === 1) {
        return executionResult({
          status: "completed",
          exitCode: 0,
          stdout: "left\n",
          resolvedCwd: outsideCwd,
        });
      }
      return executionResult({
        status: "completed",
        exitCode: 0,
        stdout: "root\n",
      });
    },
  };

  const runtime = createRuntimeForToolLoop({
    sessionId,
    mode: "yolo",
    workingDirectory: workspaceRoot,
    executionPort,
  });

  await runOneTurnWithToolCalls(runtime, [
    {
      id: "tool_1",
      name: "Bash",
      input: { command: "cd /tmp && echo left" },
    },
    {
      id: "tool_2",
      name: "Bash",
      input: { command: "pwd" },
    },
  ]);

  expect(requests[0]?.cwd).toBe(workspaceRoot);
  expect(requests[1]?.cwd).toBe(workspaceRoot);
  expect(providerVisibleToolResultFor("tool_1")).toContain(
    `Shell cwd was reset to ${workspaceRoot}`,
  );
});
```

The helper name in the test is based on the tool already available in the current file; Don't make a new set of runtimeharness.

- [x] **Step 3: Add a narrow test of subagent scope not reset** (scheduled to indicate no expansion)handler/policy Layers Overrided)

If the current runtime testharness is convenient to create `taskType: "subagent_child"`, add a test to confirm that subagent runtime does not call reset reminder. If it is costly, do not recreate runtime for this test; Keeps the handler level overwhelming it.

- [x] **Step 4: Runtime tests**

Run:

```bash
pnpm --filter @pixcode/core test -- runtime-tool-loop.test.ts
```

Expected: old test cwd certification passed, new test reset passed.

---

## Task 7: Inspection provider-visible Contents

** Documents:**

- Amendments: `apps/pixcode-cli/packages/core/tests/bash-handler.test.ts`
- Optional modifications: `apps/pixcode-cli/packages/core/tests/bash-result-mapping.test.ts`

- [x] \*\*Step 1: Confirm successful generic output

New or repeated assertions:

```ts
expect(
  bashToolEntry.formatModelContent?.({
    stdout: "ok\n",
    stderr: `Shell cwd was reset to ${projectRoot}`,
    interrupted: false,
    status: "completed",
    exitCode: 0,
  } satisfies BashOutput),
).toBe(`ok\nShell cwd was reset to ${projectRoot}`);
```

- [x] **Step 2: Confirm failed/timeout No additional reset**

Existing failed/timed_out The test needs to be filled. provider-visible It is asserted that:

```ts
expect(bashToolEntry.formatModelContent?.(output)).not.toContain("Shell cwd was reset");
```

- [x] **Step 3: Confirm that the branch of image is not expanded by cwd reset** (no new image cwd reset behaviour is added this time; Existing image short-circuit Coverage continues to pass)

If stdout is image and cwd out, image branch short-circuit. PixCode Current image behaviour has been dealt with separately; Don't change this time. Only regular text Bash reset verification, does not add image cwd reset behavior.

- [x] **Step 4: Run-related tests**

Run:

```bash
pnpm --filter @pixcode/core test -- bash-handler.test.ts bash-result-mapping.test.ts
```

It is anticipated that: provider-visible Text corresponds to the above-mentioned cwd reset syntax; No new image / error output changes.

---

## Task 8: Complete validation and risk inspection

** Documents:**

- Do not add a new code file.
- Only run validation commands and check diff.

- [x] **Step 1: Check diff range**

Run:

```bash
git diff --stat
git diff -- apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts apps/pixcode-cli/packages/core/src/tool/handlers/bash-cwd-policy.ts apps/pixcode-cli/packages/core/src/tool/types.ts apps/pixcode-cli/packages/core/src/tool/executor/types.ts apps/pixcode-cli/packages/core/src/tool/executor/impl.ts apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts
```

It is anticipated that:

- Bash Handler no longer direct set `resolvedCwd`.
- cwd reset policy concentrates `bash-cwd-policy.ts`.
- Execuator. Only passing through. `runtimeScope`, don't change the other tool.
- Runtime. Just... `subagent_child` Map to `"subagent"`.

- [x] **Step 2: Run package tests**

Run:

```bash
pnpm --filter @pixcode/core test -- bash-handler.test.ts runtime-tool-loop.test.ts bash-result-mapping.test.ts
```

Expected: adopted.

- [x] **Step 3: Run the advanced capture test, confirm that the execuator layer is not destroyed**

Run:

```bash
pnpm --filter @pixcode/adapters test -- exec.test.ts
```

Expected: available `captureCwdAfterSuccess` (a) The act is still committed; Background doesn't capture cwd.

- [x] **Step 4: Run typecheck/lint**(root `pnpm typecheck` There are still unrelated historical failures, see status of implementation)

Run:

```bash
pnpm --filter @pixcode/core typecheck
pnpm typecheck
pnpm lint
```

Expected: adopted. If root `pnpm lint` Exposure is not historical, recording the specific failure document and whether it is relevant for this diff, and not hand-in-hand with unrelated modules.

- [x] **Step 5: Optional real-world Session Validation** (passed) `sess_3894adde-75bc-4be3-bde2-977020725c69` Coverage; No rerun this time

Use existing `apps/pixcode-cli/real-world-test-prompt` The session of the Bashir run round containing the following serial commands:

```md
Please execute the following Bash tool calls serially without doing a verification summary:

1. `pwd`
2. `mkdir -p /tmp/pixcode-cwd-reset-check && cd /tmp/pixcode-cwd-reset-check && pwd`
3. `pwd`
4. `cd "$PWD" && pwd`
```

Use after execution prompt-trajectory Turn anthropic trajectory, check:

- Article 2 provider-visible Result includes `Shell cwd was reset to <workspaceRoot>`.
- Article 3 Bashir returned to workspace root.
- No, I didn't. `resolvedCwd` Field leak.

## Not doing anything.

- Do not achieve long-shelter subprocesses.
- Not durable env / liaas / funcing.
- Do Not Add Global `SystemReminderSource`.
- Do not allow serializer to automatically spell messages according to cwd.
- Not allowed & & & & & & & general `mode: "shell"` Automatically capture cwd.
- No, I don't. workflow/fork Unified as subagent; Not unless the semantics of his son's identity are identified separately.
- Not automatically commmit.

## Acceptance and inspection standards

- Main foreground Bash successfully enters the workspace directory: next time Bash executes from that directory; provider-visible Output does not appear reset reminder.
- Main foreground Bash successfully entered the workspace external directory: runtime cwd reset to workspace root; provider-visible Bash result includes `Shell cwd was reset to <workspaceRoot>`.
- We don't trigger cwd reset reminders.
- `resolvedCwd` Still not entering. provider-visible content.
- Windows-style path case, disc, backslash condition is correct.
- macOS `/private/tmp`,`/private/var` There is no miscalculation of the sentence.
- I don't know, symlink workspace. `pwd -P` The returned physical child path is still recognized as cwd within the project, without adding a reset.
- hooks/plugin shell command, generic `ExecutionPort` Shell rest, Background Bash, Subagent Bash, other file classes tools do not automatically consume cwd policy.
- `pnpm --filter @pixcode/core test -- bash-handler.test.ts runtime-tool-loop.test.ts bash-result-mapping.test.ts` Pass.
- `pnpm --filter @pixcode/adapters test -- exec.test.ts` Pass.
- `pnpm typecheck` and `pnpm lint` Passed, or only left a record of historical failures that were clearly unrelated.
