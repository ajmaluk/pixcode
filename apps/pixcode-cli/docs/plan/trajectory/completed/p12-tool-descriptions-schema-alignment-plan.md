# P-12 Tool Descriptions / Schema Convergence Plan

Date: 2026-06-08

## Target

Convergence PixCode currently supports the provider-visible surface of the tool when it is finally sent to the model provider:

- `tools[].name`
- `tools[].description`
- `tools[].inputSchema`
- Whether tool appears in the final `tools[]` of main/Explore child request
- `Agent(Explore)` provider-visible description already supported by PixCode
- Explore Agent / Explore child of provider-visible system prompt

This plan does not use internal implementation forms such as registry, Zod, adapter, schema transform, etc. as acceptance targets. Only if there are differences in whether the tool appears, tool name, description, JSON schema or child prompt in the final provider body will the current round of P-12 be entered.

## Decision frozen

| ID | Decision |
| --- | --- |
| TD-D1 | `Read/Write/Edit.file_path` Model-oriented schema/description is unified into absolute path semantics; whether the runtime will continue to be internally compatible with relative path will not be written into provider-visible wording. |
| TD-D2 | `TodoWrite.priority` / `activeForm` field form will not be adjusted for the time being; retain `priority`, and only complete the guidance of `content/status`, status enum and active maintenance todo. |
| TD-D3 | `Skill` provider-visible schema changed to `skill` field; runtime is compatible with old `name` input, but final tool schema no longer exposes `name`. |
| TD-D4 | `Glob/Grep` removed from main provider `tools[]` and only retained in Explore child tool surface. `toolAllowlist` can only narrow the current tool pool and cannot promote the Explore-only tool to main. |
| TD-D5 | `GoalRead` is an expired provider tool and has been deleted from provider-visible `tools[]`; goal continuation / verification continues with runtime prompt, tool result or existing goal flow. |
| TD-D6 | `Agent` only covers the Explore subset supported by the current PixCode; at the same time, it explicitly converges the Explore Agent's child system prompt; `model`, custom/team/fork/worktree/isolation/cwd, etc. do not support capabilities postponed. |
| TD-D7 | `WebSearch` provider-visible schema/description/native-search branch is temporarily postponed in this round of P-12 baseline; it has been implemented separately by [WebSearch client tool plan](./websearch-client-tool-implementation-plan.md). |
| TD-D8 | Read PDF / notebook / SVG / `pages`, etc. PixCode does not have provider-ready capabilities postponed; this round only processes text/image Read supported capabilities. |
| TD-D9 | `ExitPlanMode` V2 / plan-file approval flow postponed; retain the current PixCode contract. |
| TD-D10 | `ApplyPatch`, `TodoRead`, `ReadSessionContext`, `Workflow` are reserved as PixCode-specific tools; they only require description/schema truthful and do not declare non-existent capabilities. |
| TD-D11 | Whether `Skill` will enter the child tool surface of other agents/custom agents in the future is temporarily postponed; currently only the main `Skill` schema is adjusted, and Explore child does not expose `Skill`. |

## Phase 0 Baseline Code Facts

This section records the baseline when the plan is started and does not represent the current status after Phase 6 is completed. The final status is subject to the verification results of Phase 6.

- `registerBuiltInTools(...)` already has the `includeExploreOnlyTools` switch, and `Glob/Grep` is also already in the explore-only set; but `includeExploreOnlyTools: true` is always passed in when constructing `AgentRuntime`, causing the main tool pool to still expose `Glob/Grep`.
- `EXPLORE_AGENT_ALLOWED_TOOLS` baseline contains `Bash/Glob/Grep/Read/WebFetch/WebSearch/TodoWrite/Skill`; the Explore child tool surface is consistent with the "Keep Glob/Grep" goal, but whether `Skill` belongs to the Explore child has not yet been decided.
- `GoalRead` baseline still enters `builtInTools` via `targetReadToolEntry` and therefore appears in main provider `tools[]`.
- `Skill` baseline provider schema is `{ name, args? }`, and the handler only parse `name`.
- `file_path` provider schema description baseline of `Read/Write/Edit` is still written with absolute or relative.
- There are old expectations locked in the baseline test. Main contains `Glob/Grep`, which needs to be changed to new target expectations along with the implementation.

## non-target

- No adjustments to WebSearch.
- Does not implement Read PDF / notebook / SVG / `pages`.
- Do not migrate Todo runtime/session model to `activeForm`.
- No new subagent `model` override or custom agent is added.
- Does not decide whether `Skill` should enter the child tool surface of other agents/custom agents in the future; the current Explore child explicitly does not expose `Skill`.
- Do not override plan mode / `ExitPlanMode` V2 flow.
- Do not change the behavior of session store, UI transcript, permission broker, tool execution side effect, unless provider schema changes require runtime compatible parsing.

## Phase Gate

Each phase must be stopped after completion, deliver the following content to the user for review, and wait for user confirmation before entering the next phase:

1. Summary and impact of changes in this phase.
2. Focused unit test results.
3. The prompt-trajectory e2e output directory corresponding to this phase, and indicate the `*.openai_request_body.json` to be viewed.
4. Whether the current provider-visible diff meets expectations and whether there is postponed/residual risk.

## Phase 0: Baseline and red-green test preparation

Status: Completed. Currently focused tests red light as expected with TDD, and the failure point is that main still exposes `Glob/Grep/GoalRead`; this is a targeted fix for Phase 1. Prompt-trajectory baseline has been generated to `tools/prompt-trajectory/out/p12-tool-surface-phase0/test20260608-163914`.

Goal: First lock the current provider-visible tool surface to avoid subsequent changes relying on manual visual inspection.

### Checklist

- [x] Update or add focused tests to clarify the current target:
  - main runtime provider `tools[]` should not contain `Glob` / `Grep` / `GoalRead`.
  - Explore-only tools cannot be promoted even if main `toolAllowlist` explicitly contains `Glob` / `Grep`.
  - Explore child provider `tools[]` should contain `Glob` / `Grep` and not edit/write/agent tools.
  - The behavior of provider-native `web_search` will not change for the time being. The relevant assertions only ensure that the existing native projection is not accidentally deleted in this round.
- [x] Add or update prompt-trajectory testcase, covering:
  - main basic request tool list.
  - Agent-enabled parent request tool list.
  - Explore child request tool list.
- [x] Record old assertions that currently fail, such as the old expectation that main in `main-tool-pool.test.ts` contains `Glob/Grep`.

### Expected modified files

- `apps/pixcode-cli/packages/core/tests/main-tool-pool.test.ts`
- `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`
- `apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts`
- `apps/pixcode-cli/tools/prompt-trajectory/testcases/p12-tool-surface/*`

### Verification command

```bash
cd apps/pixcode-cli
pnpm --filter @pixcode/core exec vitest run tests/main-tool-pool.test.ts tests/subagent-explore.test.ts tests/tool-contracts.test.ts
pnpm --filter @pixcode/bootstrap^... build
pnpm --filter @pixcode/bootstrap build
pnpm prompt-trajectory:testcases -- --cases testcases/p12-tool-surface --out-root out/p12-tool-surface
```

## Phase 1: Tool Exposure Convergence

Status: Completed. Focused tests have turned green; prompt-trajectory e2e is output to `tools/prompt-trajectory/out/p12-tool-surface-phase1/test20260608-165619`, parent requests no longer have `Glob/Grep/GoalRead`, and Explore child requests still retain `Glob/Grep`.

Goal: Only change the final provider-visible tool list, without adjusting the tool handler behavior.

### Checklist

- [x] Change `includeExploreOnlyTools` in main runtime to only be enabled when `config.toolset === "explore"`.
- [x] Keep the order of `resolveBuiltInToolAllowlist(...)` and register filter: filter by toolset scope first, then apply allowlist, and ensure that allowlist cannot promote `Glob/Grep` to main.
- [x] Remove `GoalRead` from provider-visible built-in tool list.
- [x] Keep the non-provider-visible logic required by `target.ts` / goal runtime; delete provider tool registration, but do not delete the goal continuation / verification capability that is still referenced internally.
- [x] Confirm that Explore child still contains `Glob/Grep`.
- [x] Confirm that PixCode-specific `ApplyPatch/TodoRead/ReadSessionContext/Workflow` has not been accidentally deleted.

### Expected modified files

- `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/index.ts`
- `apps/pixcode-cli/packages/core/tests/main-tool-pool.test.ts`
- `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`
- `apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts`
- `apps/pixcode-cli/packages/core/tests/target-tool.test.ts`

### Acceptance criteria

- main provider request `tools[].name` does not contain `Glob/Grep/GoalRead`.
- Explore child provider request `tools[].name` contains `Glob/Grep`.
- `toolAllowlist: ["Glob", "Grep"]` These two provider tools will not be generated under main.

## Phase 2: Provider Schema hard difference correction

Status: Completed. Focused tests and contracts tests have turned green; prompt-trajectory e2e is output to `tools/prompt-trajectory/out/p12-tool-surface-phase2/test20260608-170424`, confirm that the `Skill` schema in the parent request exposes `skill` instead of `name`, and the `Read` provider schema is no longer exposed `pages`, `Read/Write/Edit.file_path` is absolute path wording, `TodoWrite` description contains proactive / `in_progress` / do-not-mark-complete guidance. The provider-visible recovery of `Read.pages` has been recorded as P-12/Read media-docs postponed item, and will be reopened separately after the real PDF/pages capability is completed; the runtime schema is temporarily reserved for legacy `pages` compatibility.

Goal: Processing the schema layer directly changes the differences in the model input contract.

### Checklist

- [x] `Skill` provider schema changed to `{ skill: string, args?: string }`.
- [x] `Skill` runtime parser is compatible with old `{ name: string }` and new `{ skill: string }`, but `inputSchema` only projects new fields.
- [x] `Skill` handler is internally unified and normalized into `skillName` to avoid subsequent code continuing to rely on provider-visible `name`.
- [x] `Read/Write/Edit.file_path` schema description changed to absolute path semantics.
- [x] `Read.pages` If there is currently no real provider-ready capability, it will not be added/deemphasized in this round; if the field still exists temporarily, the description must avoid declaring unsupported capabilities as available capabilities, and if necessary, move them out of the provider schema and retain runtime-only compatibility.
- [x] `TodoWrite` retains `priority` and does not add `activeForm`; complete `content/status`, status enum, at most one `in_progress` and actively maintain todo guidance.

### Expected modified files

- `apps/pixcode-cli/packages/contracts/src/tools/skill.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/skill.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/read.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/todo.ts`
- `apps/pixcode-cli/packages/core/tests/skill-tool.test.ts`
- `apps/pixcode-cli/packages/contracts/src/tools/read.ts`
- `apps/pixcode-cli/packages/contracts/src/tools/write.ts`
- `apps/pixcode-cli/packages/contracts/src/tools/edit.ts`
- `apps/pixcode-cli/packages/contracts/src/tools/todo.ts`
- `apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts`
- `apps/pixcode-cli/packages/core/tests/tool-input-normalization.test.ts`

### Acceptance criteria

- provider-visible `Skill.inputSchema.properties` has `skill` but not `name`.
- Both old and new input can be parsed when the runtime executes `Skill`.
- provider-visible `Read/Write/Edit.file_path` no longer teaches models to use relative paths.
- This round does not introduce `activeForm`, `Agent.model`, WebSearch or Read media capability.

## Phase 3: Common Tool Description / Guidance completion

Status: Completed. Focused tests and P-12 combined tests have turned green; prompt-trajectory e2e output to `tools/prompt-trajectory/out/p12-tool-surface-phase3/test20260608-171828`, confirm main / follow-up request without old `Glob/Grep` main guidance, `Read/Bash/EnterPlanMode/WebFetch` provider-visible description Phase 3 goals overwritten; parent request still has no `Glob/Grep/GoalRead`, Explore child still has `Glob/Grep`.

Goal: The description has complete semantic coverage, but does not require word-for-word consistency.

### Checklist

- [x] `Read` description Guidelines for completing supported capabilities: use Read first for known file paths, use Bash `ls` for directories, default line output semantics, do not speculate on empty file/unreadable results, and do not use Bash `cat` instead of Read.
- [x] `Write` description completion: existing files must be Read first, modification of existing files takes precedence in Edit, docs/README will not be actively created, and emojis will not be added by default.
- [x] `Edit` description completion: must read first, `old_string` is unique, use line-number-prefixed Read output to restore the real content, `replace_all` uses boundaries.
- [x] `Bash` description completed: destructive git / hooks / package install / polling / background / timeout / sandbox override guidance; at the same time, avoid the main prompt unconditionally requiring the use of non-existent `Glob/Grep`.
- [x] `WebFetch` description only completes source/quote safety, private/auth URL, redirect, GitHub prefer CLI, MCP preference and other semantics within the current field range; does not do WebSearch/native-search.
- [x] `AskUserQuestion` description completes the usage timing of clarification, does not replace plan approval, Other options are provided by the client, and preview/multiSelect usage boundaries.
- [x] `EnterPlanMode` description If `Glob/Grep/Read` is still mentioned, adjust it to main available tool facts: `Read/Bash/Agent(Explore)` is available in main; `Glob/Grep` is only available in Explore child.
- [x] Reserve PixCode-specific tool truthful wording: `ApplyPatch/TodoRead/ReadSessionContext/Workflow` only describes its true capabilities.

### Expected modified files

- `apps/pixcode-cli/packages/core/src/tool/handlers/read.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/write.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/edit.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/webfetch.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/todo.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/ask-user-question.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/plan-mode.ts`
- `apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts`

### Acceptance criteria

- main provider `Bash.description` no longer unconditionally points to non-existent `Glob/Grep` in main.
- The key behavioral guidance of `Read/Write/Edit/Bash/TodoWrite` can be found in the provider-visible description.
- description does not declare postponed or unimplemented capabilities.

## Phase 4: Glob/Grep Explore-only Schema and Description

Status: Completed. Focused tests have turned green; prompt-trajectory e2e is output to `tools/prompt-trajectory/out/p12-tool-surface-phase4-full-description-20260608-175318/test20260608-175318`, confirm that parent/follow-up request still has no `Glob/Grep/GoalRead`, and Explore child request is retained `Glob/Grep`, and `Glob/Grep` provider schema path wording is current working directory semantics, `additionalProperties: false`, description retains complete semantics: fast pattern matching / ripgrep search, mtime sorting, regex/filter/output mode, disable Bash grep/rg substitution, and open-ended multi-round search to the Agent tool.

Goal: Provide `Glob/Grep` only in Explore child surface, main is no longer exposed.

### Checklist

- [x] `Glob` schema fields converge to current PixCode support range: `pattern` required, `path` optional, strict object.
- [x] `Glob` description focuses on fast file pattern matching, modification-time sorting, find files by name patterns, and open-ended multi-round search using Agent tool.
- [x] `Grep` schema fields converge to the current PixCode support range: `pattern` required, `path/glob/output_mode/-A/-B/-C/context/-n/-i/type/head_limit/offset/multiline` and other supported fields remain truthful.
- [x] `Grep` description focuses on ripgrep-compatible search, regex, glob/type filter, output modes, do not use Bash `grep/rg` instead of specialized tools, and open-ended multi-round search using Agent tool.
- [x] If the same description is still shared by the registry, it must be confirmed that main no longer sees the `Glob/Grep` tool contract.

### Expected modified files

- `apps/pixcode-cli/packages/contracts/src/tools/glob.ts`
- `apps/pixcode-cli/packages/contracts/src/tools/grep.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/glob.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/grep.ts`
- `apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts`
- `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`

### Acceptance criteria

- `Glob/Grep` schema/description in Explore child request is fully covered.
- There are no `Glob/Grep` in the main request, so their descriptions will not be received.

## Phase 5: Agent Tool Description + Explore Agent Prompt Convergence

Status: Completed. Focused tests have turned green; prompt-trajectory e2e is output to `tools/prompt-trajectory/out/p12-tool-surface-phase5-agent-full-usage-20260608-182624/test20260608-182625`, confirm that the `Agent` description of the parent request covers the complete usage notes in PixCode Supported parts: description/prompt parameter description, result relay, trust-but-verify, background/foreground, fresh agent/self-contained prompt, parallel launch and available agents; also covers open-ended codebase research, stateless child, parent relay, background/parallel usage, and does not expose the `model` / `isolation` fields. Explore child system prompt overrides read-only file-search/codebase-research specialist, tool priority, read-only shell pipeline allow boundaries, final report guidance, and removes old `|` pipeline mis-inhibition. Explore child does not write `Skill` guidance, nor does it expose `Skill` tool; the main `Skill` tool schema adjustment still belongs to Phase 2.

Goal: Converge two provider-visible aspects at the same time: the description/schema of the `Agent` tool in the main request, and the Explore Agent system prompt in the Explore child request. Do not introduce agent features not supported by PixCode.

### Checklist

- [x] `Agent` provider description is changed to Explore routing semantics: suitable for open-ended codebase research / locating files / references / answering where/how questions; it should not continue to be written as "not suitable for open-ended analysis", which conflicts with the Explore goal.
- [x] `Agent` description makes it clear that Explore is stateless, read-only, and the final answer is only returned to the parent and requires parent relay.
- [x] `Agent` schema keeps only exposing currently supported fields: `description/prompt/run_in_background/subagent_type: "Explore"`; without adding `model`.
- [x] The identity / role framing of Explore Agent prompt is changed to read-only file-search and codebase research specialist semantics while retaining PixCode identity.
- [x] Completed the read-only critical section of Explore Agent prompt: prohibit creation, modification, deletion, move, and copy of files, temporary files, and Bash commands that change the file/process/system state.
- [x] Fixed the over-wide prohibition of `|` in "Using redirect operators (>, >>, |) ..." in the Explore Agent prompt: prohibiting redirection/heredoc writing files and state-changing commands, but allowing read-only pipelines.
- [x] The tool guidance of the Explore Agent prompt is consistent with the final child `tools[]`: priority is given to `Glob` to find files, `Grep` to search content, `Read` to read known paths, and `Bash` to only perform read-only shell operations; spawning agents are not allowed.
- [x] Agent description and Explore Agent prompt maintain PixCode's real extended tool surface: WebFetch/TodoWrite guidance only describes currently supported behaviors; `Skill` does not write the Explore system prompt, and does not enter the Explore child `tools[]`; `WebSearch` / native-search exact schema and provider-specific request body were postponed in this round of P-12 baseline, and have been implemented separately by the WebSearch client tool plan; Agent description and Explore prompt Allows semantic `WebSearch` to guide current / post-knowledge-cutoff information search.
- [x] Complete the final answer guidance of the Explore Agent prompt: answer directly, give the path to the evidence file, only quote code snippets when necessary, explain gaps when the evidence is insufficient, and the output is compact enough for the parent agent to continue processing.

### Expected modified files

- `apps/pixcode-cli/packages/contracts/src/tools/agent.ts`
- `apps/pixcode-cli/packages/core/src/tool/handlers/agent.ts`
- `apps/pixcode-cli/packages/core/src/subagent/explore.ts`
- `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`
- `apps/pixcode-cli/packages/core/tests/tool-contracts.test.ts`

### Acceptance criteria

- When the Parent request has `Agent`, its description clearly states the usage scenarios and limitations of Explore.
- The system prompt of Explore child request is clearly read-only file-search/codebase-research specialist, and covers read-only boundary, tool priority, and final answer guidance.
- The system prompt of Explore child request does not accidentally disable read-only pipe.
- Child request tool list is consistent with Phase 1 goals.

## Phase 6: Prompt Trajectory E2E and document closing

Status: Completed. Focused tests / touched package typecheck / prompt-trajectory e2e / request-body sampling has passed; `tools/prompt-trajectory/out/p12-tool-surface-final-review-20260608-184856/test20260608-184857` is the final Phase 6 evidence. `pnpm typecheck` / `pnpm lint` is blocked by the local pnpm/turbo environment at the root or `apps/pixcode-cli` entry. Touched package `tsc --noEmit` and touched-file `oxlint` have been used for full verification; the blocking details are at the bottom of this section.

Goal: Use provider-visible request body for final acceptance and synchronize the status of this plan.

### Checklist

- [x] Run main request testcase and check `tools[].name`, `Skill.inputSchema`, `Read/Write/Edit.file_path` description.
- [x] Run Agent-enabled parent/Explore child testcase and check that parent does not have `Glob/Grep/GoalRead` and child has `Glob/Grep`.
- [x] Check the system prompt of Explore child request and confirm that the identity, read-only boundary, tool priority, and final answer guidance of Phase 5 are all provider-visible.
- [x] Compare the generated `*.openai_request_body.json` to ensure that there is no request top-level / message-level runtime metadata leaked. `AskUserQuestion.metadata.source` is a provider-visible tool schema field and does not belong to runtime metadata.
- [x] Update the status and verification results of each phase of this plan.
- [x] Merge and record the P-12 implementation summary of this round under the current day's entry in `trajectory-align-log.md`.

### Phase 6 verification results

- Focused core tests: `main-tool-pool`, `subagent-explore`, `tool-contracts`, `skill-tool`, `tool-input-normalization`, `target-tool` under `packages/core`, a total of 6 files / 36 tests passed.
- Focused contracts tests: `packages/contracts/tests/grep.test.ts` 1 file / 1 test passed.
- Touched package typecheck: `tsc --noEmit` of `@pixcode/contracts`, `@pixcode/core`, `@pixcode/bootstrap` all passed.
- Build for trajectory: `tsc` builds of `@pixcode/contracts`, `@pixcode/core` and `@pixcode/bootstrap` all pass.
- Prompt trajectory: `tools/prompt-trajectory/out/p12-tool-surface-final-review-20260608-184856/test20260608-184857`.
- Request-body random inspection: parent request has `Agent/Skill` and no `Glob/Grep/GoalRead`; Explore child has `Read/Bash/Glob/Grep` and no `Agent/Skill/Write/Edit/ApplyPatch/GoalRead`, provider-native `web_search` does not appear in this round of P-12 baseline fixture; `Skill` schema has `skill` None `name`; `Read/Write/Edit.file_path` description is absolute path; `Agent` schema has no `model/isolation`; Agent description and Explore prompt can semantically prompt `WebSearch`. `WebSearch` / native-search exact schema and provider-specific request body have been implemented separately by the WebSearch client tool plan; the Explore prompt is not old, `|` pipe is accidentally banned and does not include `Use Skill`.
- Touched-file lint: P-12 touched `contracts/core/bootstrap` src/tests file via `oxlint`.
- `git diff --check`: passed.

Blocking instructions:

- root `pnpm typecheck` / `pnpm lint` blocked by pnpm deps status check: Refuse to clean `node_modules` and exit without TTY.
- `pnpm typecheck` / `pnpm lint` of `apps/pixcode-cli` blocked by local `turbo` shim: `apps/pixcode-cli/node_modules/turbo/bin/turbo` not found.
- Wider package `oxlint src tests` hitting existing `max-lines` / unused / optional-chaining issues, such as `core/src/workflow/lifecycle.ts`, `core/src/subagent/runner.ts`, `contracts/src/model/index.ts`, `bootstrap/src/pixcode-protocol/session-mapper.ts` etc., does not belong to this round P-12 touched file.

### Expected verification command

```bash
cd apps/pixcode-cli
pnpm --filter @pixcode/core exec vitest run tests/main-tool-pool.test.ts tests/subagent-explore.test.ts tests/tool-contracts.test.ts tests/skill-tool.test.ts tests/tool-input-normalization.test.ts
pnpm --filter @pixcode/core exec vitest run tests/target-tool.test.ts
pnpm --filter @pixcode/contracts exec vitest run tests/grep.test.ts
pnpm --filter @pixcode/bootstrap^... build
pnpm --filter @pixcode/bootstrap build
pnpm prompt-trajectory:testcases -- --cases testcases/p12-tool-surface --out-root out/p12-tool-surface
pnpm typecheck
pnpm lint
git diff --check
```

If full `pnpm lint` is blocked by an existing untouched issue, the blocking files and focused lint/typecheck results need to be listed in the delivery. Blocked cannot be said to be passed.

## Risk points

- `Skill.skill` is a provider schema breaking change; the runtime parser needs to be compatible with the old `name` and check whether the historical tool calls in trajectory/replay can still be executed.
- Removing main `Glob/Grep` will change the available search paths of the model; you need to confirm that `Agent` is exposed when the subagent capability is available, and Bash/plan-mode guidance no longer requires main to use `Glob/Grep` directly.
- Deleting the `GoalRead` provider tool cannot affect the internal prompt or tool result flow of goal continuation / verification; a focused test is required to ensure that the goal runtime can still work.
- `Bash` description is the provider text shared by main and Explore; it is necessary to avoid writing it as a fact unique to a surface, unless only the surface is ultimately visible.
- `Read.pages` There may be historical inconsistencies between the current fields and the real capabilities; Phase 2 needs to confirm whether the handler/provider really supports it before deciding whether to move out of the provider schema or change to postponed-safe wording.

## Execution notes

- After each phase, you must stop waiting for user review and do not automatically enter the next phase.
- No automatic commit; only commit when explicitly requested by the user.
- If code comments must be added, use Chinese to explain the bug/design reasons, and do not mention other product names in the code comments.
- The Plan completion status is only marked after Phase 6 acceptance is passed and the plan status is updated.
