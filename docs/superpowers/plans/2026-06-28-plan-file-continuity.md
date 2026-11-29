# Plan Mode Plan File Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Will PixCode Plan Mode `ExitPlanMode(plan)` Design change. plan-file Design: Write the plan file in the main text of the plan to ensure that complete plans can be restored from the plan file after it is used.

**Architecture:** With provider-visible tool schema, tool prompt, runtime injected input, tool output, plan-file reminder composition plan-file The contract is the sole objective. The model only sees. `ExitPlanMode({ allowedPrompts? })`; Runtime in permission/hook/handler Injecting from the current plan file `{ plan, planFilePath }`; Tool output used after approval `{ plan, isAgent, filePath, hasTaskTool?, planWasEdited?, awaitingLeaderApproval?, requestId? }` shape. Plan File is the actual source of the plan text, only plan file path/status This post is part of our special coverage Global Voices 2011.

**Tech Stack:** TypeScript, Zod, Vitest, `@pixcode/contracts`, PixCode core runtime/tool executor, session events/reducer, provider-visible prompt trajectory, desktop continuous and web-remote replayable session projection.

## Global Constraints

- "Target Contract" and Task 0 Written `docs/plan-mode-plan-file.md` It's the only source of fact.
- Target range only Plan mode plan-file Design: `EnterPlanMode` / `ExitPlanMode` schema, prompt, plan file path, permission approval, tool result, compact/resume continuity, UI snapshot/replay. Don't change it. Read/PDF, Agent.model, TodoWrite.activeForm, Bash dynamic fragments, server compact, team/agent swarm, ultraplan, auto-mode Quite a bit of suspense.
- Do not keep new provider-visible legacy `plan` Parameters are compatible paths. New provider-visible `ExitPlanMode.inputSchema` Only include `allowedPrompts?`, can't contain `plan`,`planFilePath`,`filePath`.
- Runtme, internted input scheme: `allowedPrompts?` + `plan?` + `planFilePath?`. The schema is only used for normalize / permission / hooks / handler, not leaking to `registry.toContracts()`.
- Output schema field fixed to: `plan`, `isAgent`, `filePath`, `hasTaskTool?`, `planWasEdited?`, `awaitingLeaderApproval?`, `requestId?`. Do Not Add `planFilePath` Output field.
- Plan File path using workspace root `.claude/plans/plan-session-id.md` Name mode. Actual utilization `plan-<sanitized session id>.md` and digital suffix guarantees only; This is the location of this warehouse that already exists. Don't change it. `.pixcode/plans`, artifact store, session sqlite, docs/superpowers/plans Or a temporary directory.
- Plan File write only allows current reserve plan file. Plan Mode still prohibits ordinary non-read-only changes; Only `Write` / `Edit` the exact current plan file path. Bash redirect, ApplyPatch, workspace write, whatever. `.claude` Write.
- `EnterPlanMode` Only serve plan file path, no precreated files. This model works. `Write` Creates the file and does not trigger a Write Stare Guard that has an existing file that is not read.
- `ExitPlanMode` The plan file cannot be read in the handler because it all happened before the handler. Runtime input execution must be completed before PreToolUse hook, so PreTooluse, PermissionReQuest, Broker, pending snapshot, PostToolUse saw the project input.
- If the current plan file does not exist or the content is empty, `ExitPlanMode` Returns to restore tool error and keep plan mode; Do not use toolcall arguments, summy, read-state Or antotic store.
- Compact / result has to pass Explicit `plan_file_reference` Producer restores plan file path and complete content. Do Not Reuse Generic read-state Reminder, do not remove read-state Yeah. `docs/superpowers/plans/` The skip guard.
- Desktop `desktop-continuous` With Mobile `web-remote-replayable` The boundary remains unchanged: relay/main Passage only, not saving plan business status; session snapshot/replay Payload had to be able to carry the peding approximation required insulation.
- Use file operations for remote workspace `workspacePath` / runtime working directory; I. D. continues to be isolated. session/workspace Use the owner `workspaceIdentity?.trim() || workspacePath`Don't put `workspaceIdentity` When the file path.
- Modify `packages/ui` You must read the root directory first. `DESIGN.md`. The UI will only do field resolution and the existing block presentation, without adding a big UI experience.
- The new log follows the existing logger rule: HF provider/tool Payload, the details are gone. debug/model-io, do not go to produce the information.
- Each of the tasks performed writes a failed test before it is achieved and then runs the focused testes. We have to run at last. `pnpm typecheck` and `pnpm lint`.
- Submit a small committee by Common Committees at the end of each task; Don't push.

---

## Explicit Skip List

- Not possible `awaitingLeaderApproval` and `requestId` Keep only output schema, normal PixCode main-agent Flow does not set.
- Unrealized angent identity branch: normal PixCode `ExitPlanMode` Output `isAgent: false`.
- Not achieved `Ctrl+G` plan editor UI; Only the user can modify the file by using an external editor when it already exists, and runtime is based on the dissk condition.
- No plan file executive summary, closed snapshot or artifact fallback. Tool result for the model is still controlled by the existing result button, but the plan file itself is not cut off.
- No change. `ExitPlanMode` Border clearance: remaining in compliance `docs/plan-mode-approval-boundary.md` Users confirm, reject, reject, and refuse feedback continue to revise semantics.
- Do Not Add `.gitignore` Rules Hide `.claude/plans`. This warehouse already has. `.claude/plans/*.md` (b) being followed; Whether or not the version of the plan description is a fact of the existing warehouse, is not changed in this plan.
- No Update E2E Case catalog, unless actually modified when achieved conversation/session E2E Behavior. If only changing session snapshot/projection unit tests, do not extend to new conversion E2E matrix.

## Target Contract

These contracts are... Task 0 Write to spec, no deviation from subsequent realization:

- `ExitPlanMode` - Yes, sir. `strictObject({ allowedPrompts }).passthrough()`, do not contain provider-visible `plan`.
- On that basis, I'm gonna have to ask you, internal schema. `{ plan?: string, planFilePath?: string }`, by runtime injected from disk before mission/books.
- I'm sorry, I'm sorry, but... `{ plan, isAgent, filePath, hasTaskTool?, planWasEdited?, awaitingLeaderApproval?, requestId? }`.
- A non-attactive low tool result file consists of:
  - `User has approved your plan. You can now start coding. Start with updating your todo list if applicable`
  - `Your plan has been saved to: ${filePath}`
  - `You can refer back to it if needed during implementation.`
  - `## ${planWasEdited ? "Approved Plan (edited by user)" : "Approved Plan"}:`
- `plan_file_reference` The text is:
  - `A plan file exists from plan mode at: ${planFilePath}`
  - blank line
  - `Plan contents:`
  - blank line
  - `${planContent}`
  - blank line
  - `If this plan is relevant to the current work and not already complete, continue working on it.`
- `plan_mode_exit` Add at plan exists: ` The plan file is located at ${planFilePath} if you need to reference it.`
- This warehouse already has. `.claude/plans/*.md`, as plan-file Local location of artifact.

## File Map

- Create: `docs/plan-mode-plan-file.md`
  - Spec: plan file path, programr schema, runtime intended input, program, compact/resume, UI/replayable Boundary.
- Modify: `apps/pixcode-cli/docs/design/v2/tool/16-plan-mode.md`
  - Delete the old "Plan text passed" `ExitPlanMode.plan` Import directly, do not include plan file'contraction, replace with plan-file contract.
- Modify: `docs/plan-mode-approval-boundary.md`
  - Retain the approval boundary and supplement the approval content from `input.plan` Replace with the itemed plan file present.
- Modify: `apps/pixcode-cli/packages/contracts/src/tools/plan-mode.ts`
  - Split between provider input schema and internal objected intoput schema; Output plus plan-file field.
- Modify: `apps/pixcode-cli/packages/contracts/src/events/session.events.ts`
- Modify: `apps/pixcode-cli/packages/contracts/src/events/event-reducer.ts`
- Modify: `packages/shared/src/pixcode-protocol/index.ts`
  - Add the plan file state / snapshot field, and keep the pending status input.
- Modify: `apps/pixcode-cli/packages/core/src/tool/types.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/types.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/validation.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/permission-flow.ts`
  - Add projecter input validation, pre-hook Input status, export input status, and use of project induct.
- Modify: `apps/pixcode-cli/packages/core/src/permission/service.ts`
  - Add the exact current plan file write addition.
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/write.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/edit.ts`
  - Only when plan mode is allowed Write/Edit.
- Create: `apps/pixcode-cli/packages/core/src/runtime/helpers/plan-file.ts`
  - plan file path generation, slug generation, leap POSIX/Windows path join, disk read, system reminder formatter.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/internal.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/session-mode-port.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/helpers/runtime-reminders.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/turn-loop.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/resume.ts`
  - Maintained current / applied plan file path, injected plan mode / exit reminders.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/helpers/compact-post-reminders.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/compact-active.ts`
  - After the campaign, after the original plan file is available.
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/plan-mode.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/plan-mode-prompts.ts`
  - `ExitPlanMode` Readed input, output `filePath`.
- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/session-mapper.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/interaction-broker.ts`
- Modify: `packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts`
- Modify: `packages/ui/src/lib/pixcodeSessionProjection.ts`
- Modify: `packages/ui/src/lib/toolDisplay.ts`
- Modify: `packages/ui/src/ToolCallBlocks/ToolCallBody.tsx`
  - snapshot/replay/UI Use `filePath`, keeping application schema retained.
- Test: `apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts`
- Test: `apps/pixcode-cli/packages/core/tests/plan-mode-tool.test.ts`
- Test: `apps/pixcode-cli/packages/core/tests/permission-service.test.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-compact.test.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-persistence.test.ts`
- Test: `packages/ui/test/toolDisplay.test.ts`
- Test: `packages/ui/test/pixcodeSessionProjection.test.ts`
- Test: `packages/services/test/pixcodeAgentService.test.ts`
- Test: `packages/services/test/pixcodeSessionService.test.ts`
- Test: prompt trajectory fixture under `apps/pixcode-cli/tools/prompt-trajectory/testcases/`

---

### Task 0: Write Plan File Contract Spec

**Files:**

- Create: `docs/plan-mode-plan-file.md`

**Interfaces:**

- Produces: `docs/plan-mode-plan-file.md` Medium `## Tool Contract` Follow-up tasks can only refer to contracts here.

- [ ] **Step 1: Write spec documents**

Create `docs/plan-mode-plan-file.md` with this content:

```markdown
# Plan Mode Plan File

## Target

PixCode Plan mode keeps the plan body in a reserved plan file; `ExitPlanMode` reads the plan from disk instead of taking it as a tool parameter.

## Tool Contract

- Provider-visible `ExitPlanMode` input has only `allowedPrompts?`.
- Internal runtime input may include `plan?` and `planFilePath?`, injected from disk before permission and hooks.
- Output schema includes `plan`, `isAgent`, `filePath`, `hasTaskTool?`, `planWasEdited?`, `awaitingLeaderApproval?`, and `requestId?`.
- Normal main-agent approval output uses `isAgent: false`, `filePath`, and the plan content read from the plan file.
- `plan_file_reference` re-injects the plan file path and complete plan contents after compact/resume.
- `plan_mode_exit` tells the model that edits/tools are allowed and includes the plan file path when a plan exists.

## PixCode Contract

- `EnterPlanMode` reserves a unique plan file path under the workspace root, using the `.claude/plans/plan-session-id.md` naming pattern.
- `EnterPlanMode` does not create the file.
- Plan mode allows only read-only tools plus `Write` or `Edit` targeting the exact reserved plan file path.
- `ExitPlanMode` provider input does not contain plan text.
- Before PreToolUse hooks, runtime reads the reserved plan file and injects `{ plan, planFilePath }`.
- User approval sees the injected plan content and plan file path.
- Approval exits plan mode and returns `{ plan, isAgent: false, filePath }`.
- Rejection without feedback stops the current turn and keeps plan mode.
- Rejection with `reasonSource: "plan_approval_feedback"` keeps plan mode and lets the model revise the same plan file.
- Compact and resume re-inject `plan_file_reference` from the plan file. If a referenced plan file is missing or empty, the operation fails explicitly instead of silently dropping the plan.
- Desktop continuous and web remote replayable both consume session events/snapshots; relay and main process do not own plan state.

## Out Of Scope

- Team lead / teammate mailbox approval.
- Agent swarm `isAgent: true` behavior.
- Ctrl+G or web UI plan editor.
- Plan summary fallback.
- Other postponed surfaces unrelated to plan files.
```

- [ ] **Step 2: Commit Task 0**

Run:

```bash
git add docs/plan-mode-plan-file.md
git commit -m "docs: record plan file contract"
```

Expected: commit succeeds.

---

### Task 1: Update existing Plan Mode Semantic Document

**Files:**

- Modify: `apps/pixcode-cli/docs/design/v2/tool/16-plan-mode.md`
- Modify: `docs/plan-mode-approval-boundary.md`

**Interfaces:**

- Consumes: `docs/plan-mode-plan-file.md`.
- Produces: docs no longer claim `ExitPlanMode.plan` is current contract.

- [ ] **Step 1: Update `16-plan-mode.md`**

Replace the old first-version scope with:

```markdown
The current version of PixCode adopts plan-file semantics: the plan text is written to `.claude/plans/plan-session-id.md` under the workspace root, the provider-visible input of `ExitPlanMode` only contains `allowedPrompts?`, and the runtime injects `plan` and `planFilePath` from the plan file before permission / hook / handler.
```

In the `ExitPlanMode` section, make the input/output bullets:

```markdown
- Provider-visible input:
  - `allowedPrompts?: { tool: "Bash"; prompt: string }[]`
- Runtime injected input:
  - `plan?: string`: Read from the current plan file, used by permission, hooks, approval UI and handler.
  - `planFilePath?: string`: The absolute path of the current plan file.
- Output:
  - `plan: string | null`
  - `isAgent: false`
  - `filePath?: string`
  - `hasTaskTool?: boolean`
  - `planWasEdited?: boolean`
  - `awaitingLeaderApproval?: boolean`
  - `requestId?: string`
```

Remove all statements that say:

```text
The tool must pass in the complete plan via the plan parameter
Models should not assume the existence of a plan file
ExitPlanMode's plan remains in tool input / result payload
Directly allow when entering plan mode from yolo
```

Keep the current approval boundary from `docs/plan-mode-approval-boundary.md`: `ExitPlanMode` still asks user approval in plan mode.

- [ ] **Step 2: Update `docs/plan-mode-approval-boundary.md`**

Add this paragraph under `## Semantics`:

```markdown
The source of the approval content is the runtime injected `ExitPlanMode` input: the runtime reads the current plan file before entering the permission broker and injects `{ plan, planFilePath }` into the tool input. UI, hook, pending snapshot and tool result all consume this injected input instead of the provider-visible toolcall parameter.
```

- [ ] **Step 3: Verify docs no longer contain stale contract**

Run:

```bash
rg -n 'DOES take the plan content|required plan parameter|Plan content is passed in directly through `ExitPlanMode.plan`|Do not do `ExitPlanMode` V2|Keep PixCode current `ExitPlanMode\\(plan\\)`|The tool must pass `plan` parameter' apps/pixcode-cli/docs docs
```

Expected: no hits except historical completed-plan files under `apps/pixcode-cli/docs/plan/trajectory/completed/` if those files are explicitly describing old completed work. Do not edit completed historical plans.

- [ ] **Step 4: Commit Task 1**

Run:

```bash
git add apps/pixcode-cli/docs/design/v2/tool/16-plan-mode.md docs/plan-mode-approval-boundary.md
git commit -m "docs: align plan mode docs with plan files"
```

Expected: commit succeeds.

---

### Task 2: Split Provider Schema and Runte Injected Schema

**Files:**

- Modify: `apps/pixcode-cli/packages/contracts/src/tools/plan-mode.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/types.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/validation.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/types.ts`
- Test: `apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts`
- Test: `apps/pixcode-cli/packages/core/tests/plan-mode-tool.test.ts`

**Interfaces:**

- Produces: `ExitPlanModeInputSchema` for provider input: `{ allowedPrompts? }`.
- Produces: `ExitPlanModeInjectedInputSchema` for runtime input: `{ allowedPrompts?, plan?, planFilePath? }`.
- Produces: `ToolEntry.executionInputSchema?: JsonSchema`.
- Produces: `ToolEntry.prepareInput?: (input, context) => Promise<unknown>`.

- [ ] **Step 1: Write failing contract test**

In `apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts`, replace the current ExitPlanMode contract test with:

```ts
it("matches the ExitPlanMode plan-file provider contract", () => {
  const registry = createToolRegistry();
  registerBuiltInTools(registry);
  const contract = registry.toContracts().find((item) => item.name === "ExitPlanMode");

  expect(contract?.description).toContain("finished writing your plan to the plan file");
  expect(contract?.description).toContain("does NOT take the plan content as a parameter");
  expect(contract?.description).toContain("read the plan from the file you wrote");
  expect(contract?.description).not.toContain("required plan parameter");
  expect(contract?.inputSchema).toHaveProperty("properties.allowedPrompts");
  expect(contract?.inputSchema).not.toHaveProperty("properties.plan");
  expect(contract?.inputSchema).not.toHaveProperty("properties.planFilePath");
});
```

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/tool-contracts.test.ts -t "ExitPlanMode plan-file provider contract"
```

Expected: FAIL because current schema exposes `plan`.

- [ ] **Step 2: Write failing injected schema test**

In `apps/pixcode-cli/packages/core/tests/plan-mode-tool.test.ts`, add:

```ts
it("keeps injected ExitPlanMode plan fields out of provider schema", () => {
  expect(exitPlanModeToolEntry.inputSchema).toHaveProperty("properties.allowedPrompts");
  expect(exitPlanModeToolEntry.inputSchema).not.toHaveProperty("properties.plan");
  expect(exitPlanModeToolEntry.inputSchema).not.toHaveProperty("properties.planFilePath");
  expect(exitPlanModeToolEntry.executionInputSchema).toHaveProperty("properties.plan");
  expect(exitPlanModeToolEntry.executionInputSchema).toHaveProperty("properties.planFilePath");
});
```

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/plan-mode-tool.test.ts -t "injected ExitPlanMode plan fields"
```

Expected: FAIL because `executionInputSchema` does not exist.

- [ ] **Step 3: Implement contract schemas**

In `apps/pixcode-cli/packages/contracts/src/tools/plan-mode.ts`, replace the current `ExitPlanModeInputSchema` with:

```ts
export const ExitPlanModeInputSchema = z
  .object({
    allowedPrompts: z
      .array(ExitPlanModeAllowedPromptSchema)
      .optional()
      .describe(
        "Prompt-based permissions needed to implement the plan. These describe categories of actions rather than specific commands.",
      ),
  })
  .strict()
  .catchall(z.unknown());
export type ExitPlanModeInput = z.infer<typeof ExitPlanModeInputSchema>;
export const ExitPlanModeInputJsonSchema = toToolJsonSchema(ExitPlanModeInputSchema);

export const ExitPlanModeInjectedInputSchema = ExitPlanModeInputSchema.extend({
  plan: z
    .string()
    .optional()
    .describe("The plan content (injected by the runtime from the plan file)"),
  planFilePath: z.string().optional().describe("The plan file path (injected by the runtime)"),
});
export type ExitPlanModeInjectedInput = z.infer<typeof ExitPlanModeInjectedInputSchema>;
export const ExitPlanModeInjectedInputJsonSchema = toToolJsonSchema(
  ExitPlanModeInjectedInputSchema,
);
```

Update output schema to the plan-file shape:

```ts
export const ExitPlanModeOutputSchema = z
  .object({
    plan: z.string().nullable().describe("The plan that was presented to the user"),
    isAgent: z.boolean(),
    filePath: z.string().optional().describe("The file path where the plan was saved"),
    hasTaskTool: z
      .boolean()
      .optional()
      .describe("Whether the Agent tool is available in the current context"),
    planWasEdited: z
      .boolean()
      .optional()
      .describe(
        "True when the user edited the plan; determines whether the plan is echoed back in tool_result",
      ),
    awaitingLeaderApproval: z
      .boolean()
      .optional()
      .describe("When true, the teammate has sent a plan approval request to the team leader"),
    requestId: z.string().optional().describe("Unique identifier for the plan approval request"),
  })
  .strict();
```

Do not export `PLAN_MODE_MAX_PLAN_CHARS`; it no longer applies to provider input.

- [ ] **Step 4: Add execution input schema plumbing**

In `apps/pixcode-cli/packages/core/src/tool/types.ts`, add:

```ts
export interface ToolInputPreparationContext {
  abortSignal: AbortSignal;
  fileSystemPort?: FileSystemPort;
  getCurrentPlanFilePath?: () => string | undefined;
  logger?: Logger;
  sessionId: SessionId;
  toolCallId: string;
  traceContext: TraceContext;
  workingDirectory: string;
  workspaceRoot: string;
}
```

Add to `ToolEntry`:

```ts
executionInputSchema?: JsonSchema;
prepareInput?: (
  input: unknown,
  context: ToolInputPreparationContext,
) => Promise<unknown>;
```

Add matching fields to `ToolExecutorOptions` / `ToolExecutorDeps` in `executor/types.ts`:

```ts
getCurrentPlanFilePath?: () => string | undefined;
```

- [ ] **Step 5: Split validation phases**

In `apps/pixcode-cli/packages/core/src/tool/executor/validation.ts`, change `validateInput` to:

```ts
export function validateInput(
  input: unknown,
  entry: ToolEntry,
  phase: "provider" | "execution" = "execution",
): Error | undefined {
  const schema =
    phase === "provider" ? entry.inputSchema : (entry.executionInputSchema ?? entry.inputSchema);
  const validation = validateJsonSchemaValue(input, schema);
  if (validation.valid) return undefined;

  return createCoreError(
    CoreErrorType.ToolExecutionFailed,
    `Tool input failed ${phase} schema validation`,
    {
      context: {
        errors: validation.errors.slice(0, 20),
        toolName: entry.metadata.name,
      },
      recoverable: true,
    },
  );
}
```

- [ ] **Step 6: Call `prepareInput` before hooks and permission**

In `call-runner.ts`, use this order:

```ts
let executionInput = normalizeToolExecutionInput({
  entry,
  input: toolCall.input,
  logger: deps.logger,
  source: "initial",
});
const providerInputValidation = validateInput(executionInput, entry, "provider");
if (providerInputValidation) return createErrorResult(toolCall, providerInputValidation);

if (entry.prepareInput) {
  executionInput = await entry.prepareInput(executionInput, {
    abortSignal: options?.signal ?? new AbortController().signal,
    fileSystemPort: deps.fileSystemPort,
    getCurrentPlanFilePath: deps.getCurrentPlanFilePath,
    logger: deps.logger,
    sessionId: deps.sessionId,
    toolCallId: toolCall.id,
    traceContext,
    workingDirectory: deps.getWorkingDirectory(),
    workspaceRoot: deps.getWorkspaceRoot(),
  });
  executionInput = normalizeToolExecutionInput({
    entry,
    input: executionInput,
    logger: deps.logger,
    source: "initial",
  });
}

const executionInputValidation = validateInput(executionInput, entry, "execution");
if (executionInputValidation) return createErrorResult(toolCall, executionInputValidation);
```

When PreToolUse or permission modify input, normalize and validate with phase `"execution"`.

- [ ] **Step 7: Wire ExitPlanMode entry**

In `plan-mode.ts`, set:

```ts
inputSchema: ExitPlanModeInputJsonSchema,
executionInputSchema: ExitPlanModeInjectedInputJsonSchema,
runtimeInputSchema: ExitPlanModeInjectedInputSchema,
```

Do not implement `prepareInput` yet; Task 3 adds it.

- [ ] **Step 8: Run focused tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/tool-contracts.test.ts tests/plan-mode-tool.test.ts
```

Expected: only tests that require actual plan file enrichment may still fail; schema tests pass.

- [ ] **Step 9: Commit Task 2**

Run:

```bash
git add apps/pixcode-cli/packages/contracts/src/tools/plan-mode.ts apps/pixcode-cli/packages/core/src/tool/types.ts apps/pixcode-cli/packages/core/src/tool/executor/types.ts apps/pixcode-cli/packages/core/src/tool/executor/validation.ts apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts apps/pixcode-cli/packages/core/src/tool/handlers/plan-mode.ts apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts apps/pixcode-cli/packages/core/tests/plan-mode-tool.test.ts
git commit -m "feat: split plan mode provider and injected schemas"
```

Expected: commit succeeds.

---

### Task 3: Achieved Plan File Path Life Cycle and Plan Mode Write Exceptions

**Files:**

- Create: `apps/pixcode-cli/packages/core/src/runtime/helpers/plan-file.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/internal.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/session-mode-port.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/types.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/impl.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts`
- Modify: `apps/pixcode-cli/packages/core/src/permission/service.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/write.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/edit.ts`
- Test: `apps/pixcode-cli/packages/core/tests/plan-mode-tool.test.ts`
- Test: `apps/pixcode-cli/packages/core/tests/permission-service.test.ts`

**Interfaces:**

- Produces: `runtime.currentPlanFilePath?: string`.
- Produces: `runtime.approvedPlanFilePath?: string`.
- Produces: `buildPlanFilePath({ workspaceRoot, sessionId, now, exists })`.
- Produces: `PermissionToolCapability.allowInPlanMode?: boolean`.

- [ ] **Step 1: Write failing plan file path tests**

In `plan-mode-tool.test.ts`, add:

```ts
it("reserves a .claude/plans markdown file when entering plan mode", async () => {
  const result = await enterPlanModeHandler(
    {},
    createPlanModeToolContextWithFileSystem({
      mode: "build",
      workspaceRoot: "/workspace/project",
    }),
  );

  expect(result.mode).toBe("plan");
  expect(testRuntime.currentPlanFilePath).toMatch(
    /^\/workspace\/project\/\.claude\/plans\/[a-z0-9-]+\.md$/u,
  );
});

it("does not create the plan file when entering plan mode", async () => {
  await enterPlanModeHandler(
    {},
    createPlanModeToolContextWithFileSystem({
      mode: "build",
      workspaceRoot: "/workspace/project",
    }),
  );

  expect(fakeFileSystem.writeTextFile).not.toHaveBeenCalled();
});
```

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/plan-mode-tool.test.ts -t "plan file"
```

Expected: FAIL because no plan path is reserved.

- [ ] **Step 2: Implement plan file helper**

Create `apps/pixcode-cli/packages/core/src/runtime/helpers/plan-file.ts`:

```ts
import path from "node:path";
import type { FileSystemPort, SessionId } from "@pixcode/contracts";

export interface PlanFilePathInput {
  fileSystemPort: FileSystemPort;
  sessionId: SessionId;
  workspaceRoot: string;
}

export function workspacePathApi(workspaceRoot: string): typeof path.posix | typeof path.win32 {
  return /^[A-Za-z]:[\\/]/u.test(workspaceRoot) || workspaceRoot.includes("\\")
    ? path.win32
    : path.posix;
}

export function buildPlanFileCandidate(workspaceRoot: string, slug: string): string {
  const pathApi = workspacePathApi(workspaceRoot);
  return pathApi.join(workspaceRoot, ".claude", "plans", `${slug}.md`);
}

export function slugFromSessionId(sessionId: SessionId): string {
  return `plan-${String(sessionId)
    .replace(/[^a-zA-Z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .toLowerCase()}`;
}

export async function reservePlanFilePath(input: PlanFilePathInput): Promise<string> {
  const baseSlug = slugFromSessionId(input.sessionId);
  for (let index = 0; index < 100; index += 1) {
    const slug = index === 0 ? baseSlug : `${baseSlug}-${index + 1}`;
    const candidate = buildPlanFileCandidate(input.workspaceRoot, slug);
    const stat = await input.fileSystemPort.stat({ path: candidate }).catch((error) => {
      if (error && typeof error === "object" && "code" in error && error.code === "not_found") {
        return undefined;
      }
      throw error;
    });
    if (!stat || stat.kind === "missing") return candidate;
  }
  throw new Error("Unable to reserve a unique plan file path after 100 attempts");
}
```

Use deterministic `plan-<sessionId>.md` instead of whimsical random names. The invariant is the `.claude/plans/*.md` location; random word naming is cosmetic and not provider-visible.

- [ ] **Step 3: Add runtime state**

In `AgentRuntimeInternal` add:

```ts
currentPlanFilePath?: string;
approvedPlanFilePath?: string;
```

Initialize both as `undefined` in `agent-runtime.ts`.

Pass to `createToolExecutor`:

```ts
getCurrentPlanFilePath: () => runtime.currentPlanFilePath,
```

- [ ] **Step 4: Reserve path on enter**

In `session-mode-port.ts`, before switching mode to `plan`, require `runtime.fileSystemPort` and call `reservePlanFilePath`. Store:

```ts
runtime.currentPlanFilePath = reservedPath;
runtime.approvedPlanFilePath = undefined;
```

If already in plan mode and `currentPlanFilePath` exists, keep the same path.

- [ ] **Step 5: Write failing permission test for plan file write**

In `permission-service.test.ts`, add:

```ts
it("allows Write to the exact current plan file while in plan mode", () => {
  const service = new PermissionService();
  const decision = service.checkPermission(
    {
      input: { file_path: "/workspace/.claude/plans/plan-session.md", content: "# Plan" },
      mode: "plan",
      riskLevel: "medium",
      toolName: "Write",
    },
    {
      allowInPlanMode: true,
      destructive: false,
      needsApproval: false,
      readOnly: false,
      riskLevel: "medium",
      sideEffectScope: "workspace",
    },
  );

  expect(decision).toMatchObject({
    allowed: true,
    decision: "allow",
    ruleId: "mode.plan.planFileWrite",
  });
});

it("still denies non-plan-file writes while in plan mode", () => {
  const service = new PermissionService();
  const decision = service.checkPermission(
    {
      input: { file_path: "/workspace/src/app.ts", content: "x" },
      mode: "plan",
      riskLevel: "medium",
      toolName: "Write",
    },
    {
      destructive: false,
      needsApproval: true,
      readOnly: false,
      riskLevel: "medium",
      sideEffectScope: "workspace",
    },
  );

  expect(decision).toMatchObject({
    allowed: false,
    decision: "deny",
    ruleId: "mode.plan.nonReadOnly",
  });
});
```

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/permission-service.test.ts -t "plan file"
```

Expected: FAIL because `allowInPlanMode` does not exist.

- [ ] **Step 6: Add permission capability field**

In `PermissionToolCapability` add:

```ts
allowInPlanMode?: boolean;
```

In `checkPlanMode`, before read-only allow:

```ts
if (capability.allowInPlanMode === true) {
  return this.allow(
    context,
    capability,
    "mode.plan.planFileWrite",
    "Plan mode allows writing the current plan file",
  );
}
```

- [ ] **Step 7: Add mode and current plan file to permission capability context**

In `ToolRuntimePermissionCapabilityContext`, add:

```ts
currentPlanFilePath?: string;
mode?: CollaborationMode;
```

In `resolveRuntimePermissionCapability`, pass:

```ts
currentPlanFilePath: deps.getCurrentPlanFilePath?.(),
mode: deps.getMode(),
```

- [ ] **Step 8: Mark Write/Edit exact plan path as allowed**

In `write.ts` and `edit.ts`, add `resolvePermissionCapability` to the tool entries:

```ts
resolvePermissionCapability: (input, context) => {
  const currentPlanFilePath = context?.currentPlanFilePath;
  if (context?.mode !== "plan" || !currentPlanFilePath) return undefined;
  const parsed = WriteInputSchema.safeParse(input);
  if (!parsed.success) return undefined;
  const filePath = resolveWorkspacePath({
    inputPath: parsed.data.file_path,
    operation: "write",
    workingDirectory: context.workingDirectory ?? ".",
    workspaceRoot: context.workspaceRoot ?? ".",
  });
  if (filePath !== currentPlanFilePath) return undefined;
  return {
    allowInPlanMode: true,
    needsApproval: false,
    permission: { needsApproval: false },
    riskLevel: "medium",
    sideEffectScope: "workspace",
  };
},
```

Use `EditInputSchema` in `edit.ts`. Do not add this to `ApplyPatch` or `Bash`.

- [ ] **Step 9: Run focused tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/plan-mode-tool.test.ts tests/permission-service.test.ts
```

Expected: PASS.

- [ ] **Step 10: Commit Task 3**

Run:

```bash
git add apps/pixcode-cli/packages/core/src/runtime/helpers/plan-file.ts apps/pixcode-cli/packages/core/src/runtime/internal.ts apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts apps/pixcode-cli/packages/core/src/runtime/session-mode-port.ts apps/pixcode-cli/packages/core/src/tool/executor/types.ts apps/pixcode-cli/packages/core/src/tool/executor/impl.ts apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts apps/pixcode-cli/packages/core/src/permission/service.ts apps/pixcode-cli/packages/core/src/tool/handlers/write.ts apps/pixcode-cli/packages/core/src/tool/handlers/edit.ts apps/pixcode-cli/packages/core/tests/plan-mode-tool.test.ts apps/pixcode-cli/packages/core/tests/permission-service.test.ts
git commit -m "feat: reserve plan files in plan mode"
```

Expected: commit succeeds.

---

### Task 4: From Plan File Injecting ExitPlanMode Input and Output Plan-File Tool Result

**Files:**

- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/plan-mode.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/plan-mode-prompts.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/session-mode-port.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/helpers/runtime-reminders.ts`
- Test: `apps/pixcode-cli/packages/core/tests/plan-mode-tool.test.ts`
- Test: `apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts`

**Interfaces:**

- Produces: `prepareExitPlanModeInput(input, context)`.
- Produces: model result content for the normal main-agent flow.

- [ ] **Step 1: Write failing test for input enrichment before approval**

In `plan-mode-tool.test.ts`, add:

```ts
it("injects plan and planFilePath from disk before requesting approval", async () => {
  const permissionRequests: unknown[] = [];
  const executor = createPlanModeExecutor({
    fileSystemFiles: {
      "/workspace/.claude/plans/plan-session.md": "# Build plan\n\n1. Add tests.",
    },
    getCurrentPlanFilePath: () => "/workspace/.claude/plans/plan-session.md",
    mode: "plan",
    permissionBroker: {
      requestPermission: async (request) => {
        permissionRequests.push(request.input);
        return { decision: "allow", reason: "approved" };
      },
    },
  });

  const result = await executor.execute({
    id: "toolu_exit",
    name: "ExitPlanMode",
    input: { allowedPrompts: [{ tool: "Bash", prompt: "run tests" }] },
  });

  expect(permissionRequests[0]).toMatchObject({
    allowedPrompts: [{ tool: "Bash", prompt: "run tests" }],
    plan: "# Build plan\n\n1. Add tests.",
    planFilePath: "/workspace/.claude/plans/plan-session.md",
  });
  expect(result.output).toMatchObject({
    filePath: "/workspace/.claude/plans/plan-session.md",
    isAgent: false,
    plan: "# Build plan\n\n1. Add tests.",
  });
});
```

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/plan-mode-tool.test.ts -t "injects plan"
```

Expected: FAIL because `prepareInput` is not implemented.

- [ ] **Step 2: Implement `prepareExitPlanModeInput`**

In `plan-mode.ts`, add:

```ts
async function prepareExitPlanModeInput(
  input: unknown,
  context: ToolInputPreparationContext,
): Promise<ExitPlanModeInjectedInput> {
  const parsed = ExitPlanModeInputSchema.parse(input);
  const planFilePath = context.getCurrentPlanFilePath?.();
  if (!planFilePath) {
    throw createCoreError(
      CoreErrorType.ToolExecutionFailed,
      "No plan file is registered for the current plan mode session.",
      {
        context: { toolCallId: context.toolCallId, toolName: EXIT_PLAN_MODE_TOOL_NAME },
        recoverable: true,
      },
    );
  }
  if (!context.fileSystemPort) {
    throw createCoreError(
      CoreErrorType.ConfigurationError,
      "FileSystemPort is not configured for ExitPlanMode",
      {
        context: { toolCallId: context.toolCallId, toolName: EXIT_PLAN_MODE_TOOL_NAME },
        recoverable: false,
      },
    );
  }
  const read = await context.fileSystemPort
    .readTextFile(
      { path: planFilePath, trace: context.traceContext },
      { signal: context.abortSignal },
    )
    .catch((error) => {
      throw createCoreError(
        CoreErrorType.ToolExecutionFailed,
        `No plan file found at ${planFilePath}. Please write your plan to this file before calling ExitPlanMode.`,
        { cause: error instanceof Error ? error : undefined, recoverable: true },
      );
    });
  const plan = read.content.trim();
  if (!plan) {
    throw createCoreError(
      CoreErrorType.ToolExecutionFailed,
      `No plan file found at ${planFilePath}. Please write your plan to this file before calling ExitPlanMode.`,
      {
        recoverable: true,
      },
    );
  }
  return { ...parsed, plan, planFilePath };
}
```

Set on the entry:

```ts
prepareInput: prepareExitPlanModeInput,
```

- [ ] **Step 3: Update handler**

Change `exitPlanModeHandler` to parse `ExitPlanModeInjectedInputSchema`, require `parsed.plan?.trim()` and `parsed.planFilePath`, then return:

```ts
return {
  filePath: parsed.planFilePath,
  isAgent: false,
  plan: parsed.plan,
} satisfies ExitPlanModeOutput;
```

After transition, set:

```ts
context.sessionModePort.approvePlanFile?.({
  planFilePath: parsed.planFilePath,
  toolCallId: context.toolCallId,
  traceContext: {
    traceId: context.traceId,
    spanId: context.spanId,
    parentSpanId: context.parentSpanId,
    turnId: context.turnId,
  },
});
```

If adding `approvePlanFile` to `SessionModePort` is too large, extend `exitPlanMode(input)` to accept `planFilePath?: string` and update runtime state there.

- [ ] **Step 4: Update result formatter**

Replace `formatExitPlanModeModelContent` with the normal main-agent content:

```ts
function formatExitPlanModeModelContent(output: unknown): string {
  const result = output as ExitPlanModeOutput;
  const plan = result.plan?.trim();
  if (!plan) {
    return "User has approved exiting plan mode. You can now proceed.";
  }

  const taskNote = result.hasTaskTool
    ? `\n\nIf this plan can be broken down into multiple independent tasks, consider using the Agent tool to create a team and parallelize the work.`
    : "";
  return `User has approved your plan. You can now start coding. Start with updating your todo list if applicable

Your plan has been saved to: ${result.filePath}
You can refer back to it if needed during implementation.${taskNote}

## ${result.planWasEdited ? "Approved Plan (edited by user)" : "Approved Plan"}:
${plan}`;
}
```

Use `Agent tool` only if `hasTaskTool` is true; otherwise omit `taskNote`.

- [ ] **Step 5: Update ExitPlanMode prompt text**

In `plan-mode-prompts.ts`, replace the current prompt with the plan-file prompt:

```text
Use this tool when you are in plan mode and have finished writing your plan to the plan file and are ready for user approval.

## How This Tool Works
- You should have already written your plan to the plan file specified in the plan mode system message
- This tool does NOT take the plan content as a parameter - it will read the plan from the file you wrote
- This tool simply signals that you're done planning and ready for the user to review and approve
- The user will see the contents of your plan file when they review it
...
```

Keep the trailing newline.

- [ ] **Step 6: Update plan mode exit reminder**

Change `buildPlanModeExitReminderBody` to accept `{ planFilePath?: string }` and emit:

```ts
export function buildPlanModeExitReminderBody(input: { planFilePath?: string } = {}): string {
  const suffix = input.planFilePath
    ? ` The plan file is located at ${input.planFilePath} if you need to reference it.`
    : "";
  return `## Exited Plan Mode

You have exited plan mode. You can now make edits, run tools, and take actions.${suffix}`;
}
```

Update `turn-loop.ts` to pass `this.approvedPlanFilePath`.

- [ ] **Step 7: Run focused tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/plan-mode-tool.test.ts tests/tool-contracts.test.ts
```

Expected: PASS.

- [ ] **Step 8: Commit Task 4**

Run:

```bash
git add apps/pixcode-cli/packages/core/src/tool/handlers/plan-mode.ts apps/pixcode-cli/packages/core/src/tool/handlers/plan-mode-prompts.ts apps/pixcode-cli/packages/core/src/runtime/session-mode-port.ts apps/pixcode-cli/packages/core/src/runtime/helpers/runtime-reminders.ts apps/pixcode-cli/packages/core/src/runtime/methods/turn-loop.ts apps/pixcode-cli/packages/core/tests/plan-mode-tool.test.ts apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts
git commit -m "feat: read exit plans from plan files"
```

Expected: commit succeeds.

---

### Task 5: Usage Session Event / Snapshot Restore Plan File State

**Files:**

- Modify: `apps/pixcode-cli/packages/contracts/src/events/session.events.ts`
- Modify: `apps/pixcode-cli/packages/contracts/src/events/event-reducer.ts`
- Modify: `packages/shared/src/pixcode-protocol/index.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/session-mapper.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/session-mode-port.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/resume.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-persistence.test.ts`
- Test: `packages/services/test/pixcodeSessionService.test.ts`

**Interfaces:**

- Produces: `SessionEventType.PlanFileChanged`.
- Produces: `SessionProjection.planFile?: { currentPath?: string; approvedPath?: string; status: "none" | "draft" | "approved" }`.
- Produces: protocol snapshot field `planFile`.

- [ ] **Step 1: Write failing reducer test**

Add a reducer test near existing session event reducer tests:

```ts
it("projects current and approved plan file paths", () => {
  const reducer = new EventReducer();
  const projection = reducer.reduce([
    makeEvent(SessionEventType.PlanFileChanged, {
      planFilePath: "/workspace/.claude/plans/plan-session.md",
      status: "draft",
    }),
    makeEvent(SessionEventType.PlanFileChanged, {
      planFilePath: "/workspace/.claude/plans/plan-session.md",
      status: "approved",
    }),
  ]);

  expect(projection.planFile).toEqual({
    approvedPath: "/workspace/.claude/plans/plan-session.md",
    currentPath: undefined,
    status: "approved",
  });
});
```

Run the exact reducer test file. Expected: FAIL because event does not exist.

- [ ] **Step 2: Add event contract**

In `session.events.ts`:

```ts
PlanFileChanged: "plan_file_changed",
```

Payload:

```ts
export interface PlanFileChangedPayload {
  planFilePath: string;
  status: "draft" | "approved" | "cleared";
  toolCallId?: ToolCallId;
}
```

Add to payload union.

- [ ] **Step 3: Add projection state**

In event reducer projection types, add:

```ts
planFile?: {
  approvedPath?: string;
  currentPath?: string;
  status: "none" | "draft" | "approved";
};
```

Reducer behavior:

```ts
if (payload.status === "draft") {
  planFile = {
    currentPath: payload.planFilePath,
    approvedPath: p.planFile?.approvedPath,
    status: "draft",
  };
}
if (payload.status === "approved") {
  planFile = { approvedPath: payload.planFilePath, currentPath: undefined, status: "approved" };
}
if (payload.status === "cleared") {
  planFile = { approvedPath: undefined, currentPath: undefined, status: "none" };
}
```

- [ ] **Step 4: Emit events**

In `session-mode-port.ts`:

- After reserving path on enter, append `PlanFileChanged(status: "draft")`.
- On approved exit, append `PlanFileChanged(status: "approved")`.

Do not emit content in the event.

- [ ] **Step 5: Resume runtime state**

In `resume.ts`, after reducing projection:

```ts
this.currentPlanFilePath = projection.planFile?.currentPath;
this.approvedPlanFilePath = projection.planFile?.approvedPath;
```

- [ ] **Step 6: Map protocol snapshot**

In shared protocol schema and bootstrap session mapper, expose:

```ts
planFile: z.object({
  approvedPath: z.string().optional(),
  currentPath: z.string().optional(),
  status: z.enum(["none", "draft", "approved"]),
}).optional();
```

The UI and services must receive this under session projection, not as relay/main state.

- [ ] **Step 7: Run focused tests**

Run:

```bash
pnpm --filter @pixcode/contracts exec vitest run
pnpm --filter @pixcode/core exec vitest run tests/plan-mode-tool.test.ts tests/runtime-persistence.test.ts
pnpm vitest run packages/services/test/pixcodeSessionService.test.ts
```

Expected: PASS.

- [ ] **Step 8: Commit Task 5**

Run:

```bash
git add apps/pixcode-cli/packages/contracts/src/events/session.events.ts apps/pixcode-cli/packages/contracts/src/events/event-reducer.ts packages/shared/src/pixcode-protocol/index.ts apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/session-mapper.ts apps/pixcode-cli/packages/core/src/runtime/session-mode-port.ts apps/pixcode-cli/packages/core/src/runtime/methods/resume.ts
git commit -m "feat: persist plan file session state"
```

Expected: commit succeeds.

---

### Task 6: Compact / Resume Injection `plan_file_reference`

**Files:**

- Modify: `apps/pixcode-cli/packages/core/src/runtime/helpers/plan-file.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/helpers/compact-post-reminders.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/compact-active.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-compact.test.ts`

**Interfaces:**

- Produces: `buildPlanFileReferenceEntry({ planFilePath, planContent })`.
- Produces: `buildPostCompactPlanFileReminderEntries(runtime)`.

- [ ] **Step 1: Write failing compact preservation test**

In `runtime-compact.test.ts`, add:

```ts
it("re-injects approved plan file contents after compact", async () => {
  const runtime = createRuntimeForCompactTest({
    approvedPlanFilePath: "/workspace/.claude/plans/plan-session.md",
    files: {
      "/workspace/.claude/plans/plan-session.md": "# Approved plan\n\n1. Keep this exact plan.",
    },
  });

  await runtime.compactActiveConversation({ trigger: CompactTrigger.Manual });
  const entries = runtime.messageHistory.toRuntimeEntries();
  const planReference = entries.find((entry) => entry.metadata?.source === "plan_file_reference");

  expect(planReference?.message.content).toContain(
    "A plan file exists from plan mode at: /workspace/.claude/plans/plan-session.md",
  );
  expect(planReference?.message.content).toContain("# Approved plan\n\n1. Keep this exact plan.");
});
```

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-compact.test.ts -t "approved plan file"
```

Expected: FAIL because no plan reminder exists.

- [ ] **Step 2: Add formatter**

In `plan-file.ts`, add:

```ts
import { systemReminderAttachmentEntry } from "../../agent/message-history.js";
import type { RuntimeMessageEntry } from "../../agent/message-history.js";

export function formatPlanFileReference(input: {
  planFilePath: string;
  planContent: string;
}): string {
  return `A plan file exists from plan mode at: ${input.planFilePath}

Plan contents:

${input.planContent}

If this plan is relevant to the current work and not already complete, continue working on it.`;
}

export function buildPlanFileReferenceEntry(input: {
  planFilePath: string;
  planContent: string;
}): RuntimeMessageEntry {
  return systemReminderAttachmentEntry("plan_file_reference", formatPlanFileReference(input));
}
```

- [ ] **Step 3: Read plan file during compact**

In `compact-active.ts`, when building `postCompactReminderEntries`, append plan file reference before generic read-state reminders:

```ts
const postCompactPlanEntries = await buildPostCompactPlanFileReminderEntries.call(this, {
  traceContext: modelTraceContext,
});
const postCompactReminderEntries = [
  ...postCompactPlanEntries,
  ...buildPostCompactReadStateReminderEntries({
    preservedEntries,
    readFileState: this.readFileState,
  }),
];
```

Helper behavior:

```ts
async function buildPostCompactPlanFileReminderEntries(
  this: AgentRuntimeInternal,
  input: { traceContext: TraceContext },
) {
  const planFilePath = this.currentPlanFilePath ?? this.approvedPlanFilePath;
  if (!planFilePath) return [];
  if (!this.fileSystemPort) {
    throw createCoreError(
      CoreErrorType.ConfigurationError,
      "FileSystemPort is required to restore plan file context after compact",
      { recoverable: false },
    );
  }
  const read = await this.fileSystemPort.readTextFile({
    path: planFilePath,
    trace: input.traceContext,
  });
  const planContent = read.content.trim();
  if (!planContent) {
    throw createCoreError(
      CoreErrorType.ToolExecutionFailed,
      `Plan file is empty at ${planFilePath}`,
      { recoverable: true },
    );
  }
  return [buildPlanFileReferenceEntry({ planFilePath, planContent })];
}
```

Do not catch and downgrade missing/empty file.

- [ ] **Step 4: Preserve existing read-state skip guard**

Keep `shouldSkipPostCompactReadStatePath()` unchanged for `.codex/memories`, `docs/superpowers/plans`, and `.git`. Do not add `.claude/plans` there; explicit plan-file producer owns plan file continuity.

- [ ] **Step 5: Add active plan mode compact test**

Add:

```ts
it("re-injects draft plan file contents when compact runs during plan mode", async () => {
  const runtime = createRuntimeForCompactTest({
    currentPlanFilePath: "/workspace/.claude/plans/plan-session.md",
    files: {
      "/workspace/.claude/plans/plan-session.md": "# Draft plan\n\nStill planning.",
    },
    mode: "plan",
  });

  await runtime.compactActiveConversation({ trigger: CompactTrigger.Manual });
  expect(
    runtime.messageHistory
      .toRuntimeEntries()
      .some(
        (entry) =>
          entry.metadata?.source === "plan_file_reference" &&
          String(entry.message.content).includes("# Draft plan"),
      ),
  ).toBe(true);
});
```

- [ ] **Step 6: Run focused tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-compact.test.ts
```

Expected: PASS.

- [ ] **Step 7: Commit Task 6**

Run:

```bash
git add apps/pixcode-cli/packages/core/src/runtime/helpers/plan-file.ts apps/pixcode-cli/packages/core/src/runtime/helpers/compact-post-reminders.ts apps/pixcode-cli/packages/core/src/runtime/methods/compact-active.ts apps/pixcode-cli/packages/core/tests/runtime-compact.test.ts
git commit -m "feat: restore plan files after compact"
```

Expected: commit succeeds.

---

### Task 7: Fix Pending Approval / UI / Replayable Snapshot Plan Payload

**Files:**

- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/interaction-broker.ts`
- Modify: `packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts`
- Modify: `packages/ui/src/lib/pixcodeSessionProjection.ts`
- Modify: `packages/ui/src/lib/toolDisplay.ts`
- Modify: `packages/ui/src/ToolCallBlocks/ToolCallBody.tsx`
- Test: `packages/ui/test/pixcodeSessionProjection.test.ts`
- Test: `packages/ui/test/toolDisplay.test.ts`
- Test: `packages/services/test/pixcodeAgentService.test.ts`
- Test: `packages/services/test/pixcodeSessionService.test.ts`

**Interfaces:**

- Produces: pending ExitPlanMode elicitation `schema` includes original injected input plus `{ interaction: "plan_approval", toolName }`.
- Produces: UI plan result reads `output.filePath`.

- [ ] **Step 1: Read DESIGN.md before UI edit**

Run:

```bash
sed -n '1,220p' DESIGN.md
```

Expected: file is read. Apply only field/display changes; do not redesign the plan block.

- [ ] **Step 2: Write failing pending snapshot test**

In `packages/ui/test/pixcodeSessionProjection.test.ts`, update the pending ExitPlanMode approval test to assert:

```ts
expect(elicitation.schema).toMatchObject({
  interaction: "plan_approval",
  toolName: "ExitPlanMode",
  plan: "# Plan",
  planFilePath: "/workspace/.claude/plans/plan-session.md",
});
```

Run:

```bash
pnpm vitest run packages/ui/test/pixcodeSessionProjection.test.ts -t "ExitPlanMode"
```

Expected: FAIL because schema currently drops `permission.input`.

- [ ] **Step 3: Preserve injected input in UI projection**

In `pendingExitPlanModeToElicitationEvent`, change schema to:

```ts
schema: {
  ...(isRecord(permission.input) ? permission.input : {}),
  interaction: "plan_approval",
  toolName: permission.toolName,
},
```

Use the existing local `isRecord` helper or add one in the file.

- [ ] **Step 4: Preserve injected input in services adapter**

Apply the same schema merge in `packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts`.

- [ ] **Step 5: Update interaction broker**

In `interaction-broker.ts`, keep `input: request.input`, and change schema to:

```ts
schema: {
  ...(typeof request.input === "object" && request.input !== null && !Array.isArray(request.input)
    ? request.input as Record<string, unknown>
    : {}),
  interaction: "plan_approval",
  toolName: request.toolName,
},
```

This keeps approval replay self-contained.

- [ ] **Step 6: Update tool display to use `filePath`**

In `toolDisplay.ts`, change extraction:

```ts
const rawPlanFilePath = value["filePath"];
```

Keep the local display model property named `planFilePath` if that avoids component churn; the source field must be `filePath`.

Update `packages/ui/test/toolDisplay.test.ts`:

```ts
output: { plan: "# Plan", filePath: ".claude/plans/plan-session.md", isAgent: false }
```

Expected display path resolves to `/workspace/.claude/plans/plan-session.md`.

- [ ] **Step 7: Run focused UI/services tests**

Run:

```bash
pnpm vitest run packages/ui/test/pixcodeSessionProjection.test.ts packages/ui/test/toolDisplay.test.ts
pnpm vitest run packages/services/test/pixcodeAgentService.test.ts packages/services/test/pixcodeSessionService.test.ts
```

Expected: PASS.

- [ ] **Step 8: Commit Task 7**

Run:

```bash
git add packages/ui/src/lib/pixcodeSessionProjection.ts packages/ui/src/lib/toolDisplay.ts packages/ui/src/ToolCallBlocks/ToolCallBody.tsx packages/ui/test/pixcodeSessionProjection.test.ts packages/ui/test/toolDisplay.test.ts packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts packages/services/test/pixcodeAgentService.test.ts packages/services/test/pixcodeSessionService.test.ts apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/interaction-broker.ts
git commit -m "fix: preserve plan approval payloads in snapshots"
```

Expected: commit succeeds.

---

### Task 8: Provider-Visible Trackory and Request acceptances

**Files:**

- Modify: `apps/pixcode-cli/tools/prompt-trajectory/testcases/system-reminder-sr9-runtime/expect.json`
- Create: `apps/pixcode-cli/tools/prompt-trajectory/testcases/plan-file-exit/fixture.json`
- Create: `apps/pixcode-cli/tools/prompt-trajectory/testcases/plan-file-exit/expect.json`
- Test: `apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts`
- Test: prompt trajectory tests

**Interfaces:**

- Produces: provider-visible evidence that `ExitPlanMode` schema has no `plan`.
- Produces: provider-visible evidence that post-compact request includes `plan_file_reference`.

- [ ] **Step 1: Add prompt trajectory fixture**

Create a fixture that enters plan mode, writes `.claude/plans/plan-session-id.md`, calls `ExitPlanMode({ allowedPrompts })`, approves, then compacts.

Expected assertions in `expect.json`:

```json
{
  "mustContain": [
    "finished writing your plan to the plan file",
    "does NOT take the plan content as a parameter",
    "Your plan has been saved to:",
    "A plan file exists from plan mode at:"
  ],
  "mustNotContain": [
    "DOES take the plan content as the required plan parameter",
    "\"plan\":{\"type\":\"string\"",
    "required plan parameter"
  ]
}
```

- [ ] **Step 2: Rebuild trajectory dependencies**

Run:

```bash
pnpm --filter @pixcode/contracts build
pnpm --filter @pixcode/core build
pnpm --filter @pixcode/bootstrap build
```

Expected: all build commands exit `0`.

- [ ] **Step 3: Run trajectory tests**

Run:

```bash
pnpm --filter @pixcode/prompt-trajectory run:testcases -- plan-file-exit
```

Expected: new plan-file fixture passes and old SR9 runtime fixture is updated for plan file wording.

- [ ] **Step 4: Verify final provider tool contract directly**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/tool-contracts.test.ts -t "ExitPlanMode"
```

Expected: PASS and no provider-visible `properties.plan`.

- [ ] **Step 5: Commit Task 8**

Run:

```bash
git add apps/pixcode-cli/tools/prompt-trajectory/testcases/system-reminder-sr9-runtime apps/pixcode-cli/tools/prompt-trajectory/testcases/plan-file-exit apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts
git commit -m "test: cover plan file provider trajectory"
```

Expected: commit succeeds.

---

### Task 9: Full Validation

**Files:**

- No planned source edits.

**Interfaces:**

- Produces: final validation evidence.

- [ ] **Step 1: Check working tree**

Run:

```bash
git status --short
```

Expected: no unrelated uncommitted changes from this plan. If user WIP exists, leave it untouched and mention it in final handoff.

- [ ] **Step 2: Run focused test suite**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/tool-contracts.test.ts tests/plan-mode-tool.test.ts tests/permission-service.test.ts tests/runtime-compact.test.ts
pnpm vitest run packages/ui/test/pixcodeSessionProjection.test.ts packages/ui/test/toolDisplay.test.ts
```

Expected: PASS.

- [ ] **Step 3: Run required repo checks**

Run:

```bash
pnpm typecheck
pnpm lint
```

Expected: both commands exit `0`.

- [ ] **Step 4: Inspect provider-visible diff**

Run:

```bash
rg -n "DOES take the plan content|required plan parameter|properties\\.plan|planFilePath.*output|ExitPlanMode\\(plan" apps/pixcode-cli/packages apps/pixcode-cli/docs docs packages
```

Expected:

- No active code/provider prompt hits for stale `ExitPlanMode(plan)` contract.
- Historical completed docs may mention the old state only when clearly labeled completed/history.

- [ ] **Step 5: Confirm validation did not edit files**

Run:

```bash
git status --short
```

Expected: clean working tree except pre-existing user WIP. Task 9 must not introduce edits; if validation reveals a required fixture or doc update, stop and add a new focused task rather than committing ad hoc changes from this validation task.

---

## Acceptance Checklist

- [ ] Provider-visible `ExitPlanMode.inputSchema` has `allowedPrompts?` and no `plan`.
- [ ] `ExitPlanMode` prompt says the plan was written to the plan file and the tool reads it from file.
- [ ] Runtime injected input includes `plan` and `planFilePath` before PreToolUse hooks, PermissionRequest hooks, permission broker, and pending approval snapshot.
- [ ] `ExitPlanMode` fails in plan mode when the reserved plan file is missing or empty.
- [ ] `Write` / `Edit` can write only the exact reserved plan file while in plan mode.
- [ ] `Bash`, `ApplyPatch`, arbitrary `Write`, and arbitrary `Edit` remain blocked in plan mode.
- [ ] Approval output shape uses `filePath`, `isAgent: false`, and approved plan content.
- [ ] Tool result model content includes `Your plan has been saved to:`.
- [ ] `plan_mode_exit` includes plan file path when a plan exists.
- [ ] Compact after approval injects `plan_file_reference` with full plan file content.
- [ ] Compact during draft plan mode injects `plan_file_reference` with current draft content.
- [ ] Resume rehydrates current/approved plan file path from session projection.
- [ ] Pending approval replay in desktop and web-remote snapshot preserves plan and plan file path.
- [ ] UI plan block reads `filePath` and shows the existing plan display without redesign.
- [ ] `pnpm typecheck` passes.
- [ ] `pnpm lint` passes.
