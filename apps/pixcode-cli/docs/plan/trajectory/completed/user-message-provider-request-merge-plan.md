# User Message Provider Request Ordering Plan

> **Status:** Complete for the 2026-06-06 ordering-only scope except the postponed first-turn attachment-vs-userContext ordering TODO. File path is kept for existing references, but the active scope is no longer adjacent user-message merge.

## Goal

Without changing the session store / UI transcript / replay storage schema, let the user messages eventually sent to the model provider satisfy the currently confirmed provider-visible ordering rules:

- attachment-like / system-reminder user context bubbles in front of the corresponding real user prompt in request-local projection;
- The file / image / url prompt attachments supported by PixCode in the same real user turn are located in front of the real prompt; whether the first round of attachments should cross the request-level userContext and enter the front of the prompt, and be followed up separately as postponed TODO;
- If the direct pasted image is already a block in the same real user `content[]`, the original block order will be maintained and will not be processed according to attachment bubble-up;
- Do not perform universal merging of adjacent `role: "user"` messages; this capability is reserved for postponed/future phase;
- Strip runtime metadata before provider request output, and finalize cache-control marker only on the last non-system message.

## Current Scope

This plan is responsible for:

- user-message ordering/projection before provider request;
- request-local bubble-up for attachment-like runtime user entries;
- provider-visible block order of same-turn file/image/url prompt attachment;
- source-only runtime metadata identity Determine and avoid users literal `<system-reminder>` misjudged;
- latest non-system message cache-control marker finalization after projection;
- regular turn, compact summary request, goal completion verifier request use the same provider projection;
- focused tests, prompt-trajectory E2E and repeat stability evidence.

This plan is not responsible for:

- Adjacent user messages are merged into the same `content[]`;
- Add `ContentPart` or rewrite session persistence schema;
- Modify the UI/session transcript display order;
- Added system-reminder source copy;
- ToolSearch/deferred tools, MCP instructions/resources, skill discovery;
- exact wording, or PixCode currently has no producer attachment type.

## Ordering Rules

- The attachment-like message bubbles in the request-local projection from bottom to top until it encounters the assistant or tool-result user boundary.
- The direct pasted image belongs to the user message's own content block, not the attachment message; its block order is determined by the original user content.
- PixCode currently does not have an independent attachment message taxonomy; the provider-visible producers involved in sorting are file / image / url prompt attachments, and the provider-visible synthetic user context of runtime metadata tags.
- Even if the user's real prompt starts with `<system-reminder>`, it must rely on runtime metadata/source to determine it as a real user, and cannot rely on text tag heuristic.

## Stability Requirement

This is a P000 level constraint:

- projection must be pure, deterministic, and idempotent;
- Does not read time, random numbers, UUIDs, environment variables or other non-input status;
- Do not mutate `MessageHistory`, pass in entries, message content blocks, toolCalls or cacheControl object;
- Do not trim, normalize, escape or rewrite existing text;
- Not sorted by alphabetic/descriptor order, only sorted by runtime/history order and clear bubble boundary;
- direct pasted image block is not logically moved by attachment bubble-up;
- cache-control is cleaned and reset on the final provider messages: keep the system prompt cacheControl itself, clean up the old cacheControl for non-system messages, and mark only the last non-system message;
- prompt-trajectory evidence must check exact provider-visible order/shape.

## Phases

### Phase A0: Runtime Metadata Prerequisite

**Status:** Completed by system-reminder work.

- [x] `RuntimeMessageMetadata` only retains `{ source }`.
- [x] `RuntimeMessageEntry = { message, metadata? }` for request-local projection.
- [x] `toRuntimeEntries()` deep clone metadata-bearing entries.
- [x] `toModelMessages()` keeps provider-clean and does not leak metadata.
- [x] synthetic notice persistence/hydration can roundtrip `metadata.runtimeMessage: { source }`.
- [x] real user / literal `<system-reminder>` badcase depends on source metadata.

### Phase A1: Provider Request Ordering Helper

**Status:** Implemented in current WIP.

- [x] Added `buildProviderRequestMessages(...)`.
- [x] Input `RuntimeMessageEntry[]`, output provider-clean `ModelInputMessage[]`.
- [x] attachment-like entries bubble to after assistant/tool-result boundary but before user run.
- [x] Do not merge adjacent user messages.
- [x] metadata/source/descriptor fields do not go into provider body.
- [x] When `applyCacheControl: true` is used, the last non-system entry after projection gets `{ type: "ephemeral" }`; cache-control no longer carries the real_user identity signal.
- [x] direct pasted image blocks maintain original order within real user content.

### Phase A2: Request Wiring

**Status:** Implemented in current WIP.

- [x] regular turn messages after using provider projection.
- [x] compact summary auxiliary request messages using provider projection.
- [x] goal completion verifier auxiliary request messages after using provider projection.
- [x] `ModelRequest` event and adapter call use the same projected messages.

### Phase A3: Same-turn Prompt Attachment Order

**Status:** Implemented in current WIP.

- [x] live turn `buildUserContentFromTurn(...)` output attachment blocks before prompt.
- [ ] TODO: In the first round/without assistant boundary, the prompt attachment in the same real user `content[]` still cannot cross the request-level userContext; just changing the `content[]` push order cannot fix this problem. In the future, a separate provider-only split or request-local content projection needs to be designed.
- [x] text file/source attachment Continue to use SR12 synthetic Read reminder text.
- [x] image attachment retains the image block and is placed before the prompt.
- [x] URL/resource attachment retains the resource block and is placed before the prompt.
- [x] direct pasted image is not included in attachment sorting; if PixCode supports a separate entrance for paste image in the future, a separate producer branch should be built.

### Phase A4: Validation

**Status:** Complete for ordering-only scope.

- [x] Focused tests: `provider-request-messages.test.ts`, `prompt-attachments.test.ts`, `runtime-reminders.test.ts`, `runtime-tool-loop.test.ts`, `runtime-trace.test.ts`, `runtime-compact.test.ts`, `session-history-hydrator.test.ts`.
- [x] `@pixcode/core` typecheck.
- [x] Touched-file lint gate: provider projection / conversation / turn-loop / compact / verifier / hydrator files passed oxlint.
- [x] prompt-trajectory E2E for `user-message-provider-request-order` with both OpenAI-compatible and Anthropic Messages snapshots.
- [x] prompt-trajectory E2E for `user-message-pasted-image-order` verifies pasted inline image placeholder stays after the real prompt text.
- [x] Review generated request bodies for exact ordering and absence of runtime metadata.

Validation note: package-level `pnpm --filter @pixcode/core lint` still fails on pre-existing `max-lines` errors in `src/workflow/lifecycle.ts` and `src/subagent/runner.ts`; touched files pass targeted oxlint.

## Postponed

| Item | Why postponed |
| --- | --- |
| Adjacent user-message merge | Temporarily removed to avoid provider-visible shape churn and cache instability; if re-enabled in the future, separate phase, separate cache-stability E2E and Anthropic Messages request shape reviews are required. |
| First-turn attachment vs request-level userContext ordering | No change for the time being; currently the file/url/local-image attachment in the same real user `content[]` can be located in front of the real prompt, but cannot cross the preceding request-level userContext. Just changing the push order will become `userContext -> prompt -> attachment`, which is even more wrong; in the future, an independent provider-only split or request-local content projection solution is needed. |
| Complete attachment taxonomy | Only processes the current PixCode-supported file/image/url/system-reminder context; other attachment types will be included after they have corresponding producers. |
| Native session store content[] refactor | The current target is request-local provider projection, and the persistence/UI transcript will not be changed. |

## Prompt-trajectory Evidence

Current testcase:

```bash
pnpm --filter @pixcode/prompt-trajectory record -- --fixture testcases/user-message-provider-request-order/fixture.json --out out/user-message-provider-request-order/integration-e2e-final
pnpm --filter @pixcode/prompt-trajectory record -- --fixture testcases/user-message-pasted-image-order/fixture.json --out out/user-message-pasted-image-order-latest
```

Expected derived snapshots per trajectory:

- `*.openai_request_body.json`
- `*.anthropic_request_body.json`

The expected provider-visible shape is attachment/context before real prompt, adjacent user messages still separate, and cache-control follows the latest non-system provider message rule.

Observed evidence:

- `out/user-message-provider-request-order/integration-e2e-final/trajectories/0001.openai_request_body.json`
- `out/user-message-provider-request-order/integration-e2e-final/trajectories/0001.anthropic_request_body.json`
- `out/user-message-pasted-image-order-latest/trajectories/0001.openai_request_body.json`
- `out/user-message-pasted-image-order-latest/trajectories/0001.anthropic_request_body.json`
- OpenAI-compatible snapshot keeps adjacent user messages separate.
- Anthropic Messages snapshot represents the provider-normalized adjacent-user content block shape.
- Pasted image order snapshot keeps the real prompt text before the pasted image placeholder.
