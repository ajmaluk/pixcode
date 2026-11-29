# System Prompt Assembly Historical Plan

Date: 2026-06-02

Status: Principal implemented. This article is a historical completion record and is no longer used as an executable implementation plan.

Related submissions:

- `5f073d6a feat(pixcode-cli): align system prompt assembly`
- `37de3682 fix(pixcode-cli): align provider-visible prompt identity`
- `523f1332 fix(pixcode-cli): align git system context prompt`

## Original target

Within the active system prompt slice, determine the content, structure, and order of the system prompts that pixcode-cli ultimately sends to the model provider:

- P-01: Stabilize PixCode CLI/product identity prefix.
- P-02: default stable system body.
- P-03: custom prompt semantics for `systemPrompt` (replaces default body, retains CLI prefix and request-level context).
- P-04: The first batch of active dynamic system sections: `session_guidance`, `language`, `output_style`, `frc`, `summarize_tool_results`.
- P-05: git/env_info/project_context provider-visible context strategy.

Not implemented in this slice: request-level `userContext`, follow-up attachments, P-12 tool schema text, P-13 ToolSearch, postponed MCP instructions, auxiliary/side request prompt chrome.

## Completion status

| Slice | Status | Result |
| --- | --- | --- |
| SP-S1 CLI prefix + stable body | Done | Provider-visible request body uses an independent first system message to carry the PixCode CLI prefix; the stable body starts from `# Agent Identity` and does not repeat the prefix sentence. |
| SP-S2 custom prompt semantics | Done | `systemPrompt` goes to custom path: retain PixCode CLI prefix and request-level/meta-user context, skip default stable body, dynamic system sections, `env_info`, git snapshot and `project_context`; independent `overrideSystemPrompt` input has been removed to avoid the second set of override semantics. |
| SP-S3 active dynamic sections | Done | `session_guidance`, current-prompt-language guidance, `output_style`, FRC, `summarize_tool_results` have been added, and output in the relative order of "active dynamic system section order" below. |
| SP-S3 postponed dynamic sections | Done as absence | `scratchpad`, `token_budget`, MCP instructions, and dynamic sections without corresponding functions in PixCode do not generate empty placeholders. |
| SP-S4 git/env_info/systemContext | Partial | `env_info` has been converged into env_info_simple, git branch/status/commits has been split into independent gitStatus systemContext messages and inserted after dynamic system; the complete decision-making background and provider-visible location of `project_context` and `systemContext` will be expanded separately later. |
| SP-S5 prompt-trajectory evidence | Manual evidence | `system-prompt-basic` testcase and `git-system-context-check` out request body have been used to manually confirm the provider-visible order; the `expect.json` automatic comparison capability is not currently extended. |

## Final Provider-Visible Shape

Default main session:

```text
messages:
  [0] system: PixCode CLI prefix
  [1] system: stable body beginning with # Agent Identity
  [2] system: selected dynamic system sections
  [3] system: optional gitStatus systemContext snapshot when cwd is a git repository
  [4...] user meta context / conversation messages
```

custom body:

```text
messages:
  [0] system: PixCode CLI prefix
  [1] system: custom system body from systemPrompt
  [2...] user meta context / conversation messages
```

active dynamic system section order:

```text
session_guidance
memory
env_info_simple
language
output_style
frc
summarize_tool_results
```

## Implementation Evidence

| Area | Evidence |
| --- | --- |
| ContextBuilder boundaries | `apps/pixcode-cli/packages/core/tests/context-builder.test.ts` covers separate prefix/stable/dynamic/git systemContext messages, custom body, default semantic anchors, current-prompt-language guidance, output style framing, FRC and summarize conditions. |
| Runtime request shape | `apps/pixcode-cli/packages/core/tests/runtime-trace.test.ts` covers `systemPrompt`, no request-time context prefix mutation after MCP initialization, and multi-turn request shape with dynamic sections plus MCP tools. |
| Bootstrap locale boundary | `apps/pixcode-cli/packages/bootstrap/tests/session-persistence.test.ts` covers UI locale detection/persistence while keeping provider-visible language guidance independent of locale, plus model refresh and resume-time git systemContext snapshot stability. |
| Prompt trajectory | `apps/pixcode-cli/tools/prompt-trajectory/testcases/system-prompt-basic/` and `apps/pixcode-cli/tools/prompt-trajectory/out/git-system-context-check/trajectories/0001.openai_request_body.json` provide manual provider request-body inspection evidence. |

Focused validation used for this slice:

```bash
pnpm --filter @pixcode/core exec vitest tests/context-builder.test.ts tests/runtime-trace.test.ts tests/runtime-hooks.test.ts tests/runtime-memory.test.ts tests/mcp-runtime.test.ts --run
pnpm --filter @pixcode/bootstrap exec vitest tests/session-persistence.test.ts --run
pnpm --filter @pixcode/prompt-trajectory typecheck
```

## Residual Follow-Ups

| Item | Status | Note |
| --- | --- | --- |
| SP-S4 project_context / systemContext background | Follow-up | It is necessary to separately expand the decision-making background at that time, `systemContext` semantics, PixCode `project_context` provider-visible surface, and whether to continue to converge. |
| Auxiliary / side request prompt chrome | Out of scope | Does not serve as acceptance criteria for this system prompt active slice; should be addressed in auxiliary request / P-36 / P-37 separate document. |
| Prompt-trajectory `expect.json` automation | Skipped | Currently only manual request-body evidence is retained; automatic comparison will not be implemented in this cleanup. |
| Full repo checks | Not recorded here | This history record only lists focused validation; repo-wide `pnpm typecheck` / `pnpm lint` results are not used as proof of completion of this historical plan. |

## Completion Notes

- The original executable checklist has been removed to prevent subsequent agents from mistakenly following the old steps to implement or submit again.
- The intermediate code snippets in the old plan have been removed; the final implementation is subject to the current source code and testing.
- If you continue to promote SP-S4 or auxiliary request in the future, you should create/update an independent plan instead of reusing this article.
