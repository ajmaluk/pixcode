# Request-level UserContext Provider-visible Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Do not move from one phase to the next without user confirmation after tests, code review, and prompt-trajectory e2e. Do not create a commit unless the user explicitly asks after review.

**Goal:** Determine the final provider-visible content, order, and key request aspects of request-level `userContext` without refactoring the `MessageHistory` prefix lifecycle.

**Status:** ✅ Complete for the provider-visible active scope. Full request prefix projection / `MessageHistory` structural split remains a future reference, not part of this completed plan.

**Architecture:** Keep the current `ContextBuilder -> MessageHistory` prefix model: system prompt blocks, skills listing, context meta-user still enter the memory during initialization `MessageHistory`, reset/compact continues to rely on `countContextPrefixMessages(...)` to retain the prefix. This plan only modifies the request-level userContext copy structure, field order, custom/compact/Explore performance and validation coverage that are ultimately sent to the model provider. The complete request prefix projection split (moving system/skills/userContext out of `MessageHistory` and changing to each request prefix projection) is not included in this plan and is a possible future refactoring direction.

**Tech Stack:** TypeScript, Vitest, `@pixcode/core`, prompt-trajectory.

---

## Scope

This plan is responsible for:

- Keep the `MessageHistory` prefix status quo and do not separate system / skills / userContext from history.
- Retain PixCode's existing provider-visible title `# user_instructions`, and fix the prepend structure and relative order of request-level userContext.
- Keep PixCode's current `AGENTS.md -> CLAUDE.md` single file priority as a clear product decision.
- Add `project_context` as PixCode extra content to the end of `# user_instructions` block and no longer serve as an independent provider-visible field.
- Lock userContext order: `# user_instructions` block first, `# currentDate` after; no empty `# user_instructions` is generated when there is no instruction/project context.
- Review the final provider body of custom system prompt, compact/reset, and Explore subagent, and make small-scale targeted fixes as needed.
- Each phase uses focused tests + prompt-trajectory e2e to verify the final request body.

This plan is not responsible for:

- Move system/skills/request-level userContext out of `MessageHistory`.
- Remove `countContextPrefixMessages(...)` or refactor request assembly segments.
- Full multi-layer `CLAUDE.md` / `.claude/rules` / include / conditional discovery.
- user-message `content[]` merge, attachment bubble-up, ToolSearch, MCP instructions.
- exact wording; the goal is to fix the provider-visible structure, order, and semantics while retaining PixCode's own section title.

## Current Baseline

- `ContextBuilder.build()` currently outputs system messages, skills listing meta-user and context meta-user.
- context meta-user currently contains `# currentDate`, `# user_instructions`, `project_context`, and is written to memory `MessageHistory` on initialization.
- Custom `systemPrompt` currently retains skills/currentDate/userInstructions, but `project_context` is still excluded due to custom path; this plan will restore it to default retention with `# user_instructions` ownership.
- `date_change` reminder has been completed by system-reminder slice; this plan does not redesign the cross-day logic.
- The complete prefix projection solution (request-time insertion, no history writing) has been discussed as an independent solution; the current active plan does not perform this structure split yet.

## Product Decisions

| ID | Decision | Current plan caliber |
| --- | --- | --- |
| PVC-D1 | Internal structure | Keep status quo: prefix continues in memory `MessageHistory`. |
| PVC-D2 | provider-visible title | Temporarily use PixCode's existing `# user_instructions` title; do not use other section names, nor dynamically generate `# agentMd` based on file names. |
| PVC-D3 | instruction source | Keep `AGENTS.md -> CLAUDE.md` priority as a clear product decision. |
| PVC-D4 | project context | By default, it is spelled to the end of `# user_instructions` block as PixCode extra content; no independent `# projectContext` will be added. |
| PVC-D5 | custom system prompt | custom body Skip default system/systemContext, but retain userContext; `project_context` should also be retained because it is classified into `# user_instructions`. |
| PVC-D6 | compact/reset | Keep the existing prefix retention mechanism first; only verify the final provider body and do not perform request-time projection reconstruction. |
| PVC-D7 | Explore subagent | read-only omit semantics: Explore subagent omit instruction/project userContext block, retain `currentDate`. |
| PVC-D8 | full discovery | Postpone: multi-layer `CLAUDE.md` / `.claude/rules` / local / include / conditional discovery is not implemented. |

## Phase PVC0: Normalize Plan State

**Phase goal:** Switch the active plan to the provider-visible only route and mark the old full projection plan as a future reference.

**User confirmation gate:** Stop after the PVC0 document update is completed, wait for user confirmation before entering PVC1.

### Checklist

- [x] The old full prefix projection plan is marked as a future structural split reference, not as the current active plan.
- [x] Caliber changed to "dual path": currently active is provider-visible formatting, complete request prefix projection postponed/reference.
- [x] Worklog merges and updates the same request-level userContext record without adding duplicate action blocks.
- [x] Old UC1 split runtime code has been rolled back by users; current implementation baseline reverts to prefix-in-MessageHistory.

### Verification

```bash
rg -n "UC1 expanded|complete request prefix assembly" apps/pixcode-cli/docs/plan/trajectory apps/pixcode-cli/worklogs/trajectory-align-log.md
```

Expected: The old full projection plan only appears as a reference; the active plan points to `request-level-user-context-provider-visible-plan.md`.

## Phase PVC1: UserContext Content And Order Formatting

**Phase goal:** Adjust the provider-visible text of context meta-user while keeping the `MessageHistory` prefix life cycle unchanged.

**User confirmation gate:** PVC1 stops after completing tests + prompt-trajectory e2e and waits for user review.

### Checklist

- [x] Before writing RED tests for this phase, use `git status --short` to confirm that no old UC1 split runtime code remains.
- [x] `# user_instructions` continues as provider-visible title.
- [x] instruction/project content goes into the same `# user_instructions` block.
- [x] `project_context` is spelled to the end of `# user_instructions` block; `# user_instructions` is still generated when there is no instruction but there is a project context.
- [x] Do not generate empty `# user_instructions` when there is no instruction and no project context.
- [x] `# user_instructions` before `# currentDate`.
- [x] `AGENTS.md -> CLAUDE.md` priority remains unchanged.

### Target Shape

```text
<system-reminder>
As you answer the user's questions, you can use the following context:
# user_instructions
Codebase and project instructions are shown below.

Source: /path/to/AGENTS.md
...

Project context:
...

# currentDate
Today's date is YYYY-MM-DD.

IMPORTANT: this context may or may not be relevant to your tasks. You should not respond to this context unless it is highly relevant to your task.
</system-reminder>
```

### Files

- Modify: `apps/pixcode-cli/packages/core/src/context/builder.ts`
- Modify: `apps/pixcode-cli/packages/core/src/context/types.ts`
- Add: `apps/pixcode-cli/packages/core/src/context/sections/request-user-context.ts`
- Test: `apps/pixcode-cli/packages/core/tests/context-builder.test.ts`
- Testcase: `apps/pixcode-cli/tools/prompt-trajectory/testcases/request-user-context/`

### Tests

- [x] ContextBuilder: no instruction/project -> only `# currentDate`.
- [x] ContextBuilder: AGENTS.md + CLAUDE.md -> provider body contains `# user_instructions` with AGENTS.md content and not CLAUDE.md content.
- [x] ContextBuilder: only CLAUDE.md -> provider body contains `# user_instructions` with CLAUDE.md content.
- [x] ContextBuilder: projectContext only -> provider body contains `# user_instructions` and no empty instruction source.
- [x] ContextBuilder: instruction + projectContext -> project context appears at the end of `# user_instructions`, before `# currentDate`.

### Verification

```bash
pnpm --filter @pixcode/core exec vitest tests/context-builder.test.ts --run
pnpm --filter @pixcode/core typecheck
pnpm --filter @pixcode/core build
pnpm --filter @pixcode/prompt-trajectory run:testcases -- --cases testcases/request-user-context --out-root out/request-user-context-pvc1
```

Expected: final request body has `# user_instructions` before `# currentDate`; no other instruction section title; no standalone `# projectContext` / `## Project information` outside `# user_instructions`.

## Phase PVC2: Custom And Compact Surface Verification

**Phase goal:** Maintain the existing prefix lifecycle and verify that the provider body is not lost, duplicated or misordered after custom/compact/reset; only make targeted fixes.

**User confirmation gate:** PVC2 stops after completing tests + prompt-trajectory e2e and waits for user review.

### Checklist

- [x] custom `systemPrompt` path retains context meta-user.
- [x] `project_context` in custom `systemPrompt` path is retained with `# user_instructions`.
- [x] When continuing to ask questions after compact/reset, the userContext prefix in the provider body is not repeated or missing.
- [x] compact auxiliary request If a provider request is sent, the userContext will be included according to the current product decision; if the existing path does not have this capability, it will be recorded as targeted follow-up and will not be expanded to prefix projection reconstruction.

### Files

- Modify as needed: `apps/pixcode-cli/packages/core/src/context/builder.ts`
- Modify as needed: `apps/pixcode-cli/packages/core/src/runtime/helpers/compact.ts`
- Modify as needed: `apps/pixcode-cli/packages/core/src/runtime/methods/compact-active.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-trace.test.ts`
- Testcase: `apps/pixcode-cli/tools/prompt-trajectory/testcases/request-user-context/`

### Tests

- [x] Runtime trace: custom system prompt + projectContext -> request body contains CLI prefix + custom system + context meta-user with `# user_instructions` and `# currentDate`, no default dynamic system.
- [x] Runtime trace: reset/compact-like history preservation -> context meta-user appears once.
- [x] Prompt-trajectory: custom-system-project case exports expected request body.
- [x] Prompt-trajectory: multi-round/compact case exports no duplicate context meta-user.

### Verification

```bash
pnpm --filter @pixcode/core exec vitest tests/context-builder.test.ts tests/runtime-trace.test.ts tests/runtime-compact.test.ts --run
pnpm --filter @pixcode/core typecheck
pnpm --filter @pixcode/core build
pnpm --filter @pixcode/prompt-trajectory run:testcases -- --cases testcases/request-user-context --out-root out/request-user-context-pvc2
```

Evidence: `apps/pixcode-cli/tools/prompt-trajectory/out/request-user-context-pvc2/test20260605-142700`; The derived request bodies of `custom-system-project` and `compact-prefix` are both `# user_instructions -> Project context -> # currentDate`, and userContext prefix only appears once in each provider request.

## Phase PVC3: Explore Subagent Context Trimming

**Phase goal:** Implement userContext pruning semantics of read-only agent: Explore sub-request omit instruction/project userContext block, retain `currentDate`.

**User confirmation gate:** PVC3 stops after completing tests + prompt-trajectory e2e and waits for user review.

### Checklist

- [x] Find PixCode Explore subagent request construction path.
- [x] Explore subrequest does not contain `# user_instructions`.
- [x] Explore subrequest retains `# currentDate`.
- [x] Main session requests are not affected.
- [x] prompt-trajectory can express subagent child request and has been covered by focused runtime tests.

### Files

- Modify as needed: `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`
- Modify as needed: `apps/pixcode-cli/packages/core/src/context/builder.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-trace.test.ts`
- Test as available: `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`

### Tests

- [x] Explore child request: no `# user_instructions`.
- [x] Explore child request: has `# currentDate`.
- [x] Parent main request: still has both `# user_instructions` and `# currentDate` when instruction/project context exists.

### Verification

```bash
pnpm --filter @pixcode/core exec vitest tests/subagent-explore.test.ts tests/runtime-trace.test.ts --run
pnpm --filter @pixcode/core typecheck
pnpm --filter @pixcode/core build
pnpm --filter @pixcode/prompt-trajectory run:testcases -- --cases testcases/request-user-context --out-root out/request-user-context-pvc3
```

Evidence: `apps/pixcode-cli/tools/prompt-trajectory/out/request-user-context-pvc3/test20260605-144412`; `explore-trim/0002-non-incremental-change.openai_request_body.json` is an Explore child request that contains `# currentDate` and does not contain `# user_instructions` / `Project context:`; parent initial/final request still retains full request-level userContext.

## Final Acceptance

- [x] Final provider body keeps PixCode `# user_instructions` title with the request-level userContext order/structure defined above.
- [x] PixCode `AGENTS.md -> CLAUDE.md` priority remains intact and documented as a deliberate product decision.
- [x] `project_context` is appended inside `# user_instructions`, not a standalone provider field.
- [x] `# user_instructions` precedes `# currentDate`.
- [x] Empty `# user_instructions` is not emitted.
- [x] custom system prompt keeps userContext.
- [x] compact/reset does not duplicate or drop userContext.
- [x] Explore child request omits instruction/project userContext but keeps currentDate, with focused test and prompt-trajectory evidence.
- [x] Full prefix projection / MessageHistory cleanup remains future reference, not current active scope.
