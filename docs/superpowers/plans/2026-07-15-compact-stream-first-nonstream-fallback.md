# Compact Stream-first → Non-stream Fallback Implementation Plan

## Target and frozen boundaries

Goal: Only adjust the transport of compact summary to:

```text
a logical compact attempt
├─ streamText(compactRequest)
│ ├─ finish → Hide aggregation summary
│ ├─ request setup 404, or response body commit eligible failure
│ │ └─ generateText (same semantics compactRequest)
│ └─ Other request setup / post-commit failure → Throw as is
└─ Enter existing summary verification, timeline and persistence
```

Freeze:

- compact prompt, tools, thinking, selection, preserved tail and boundary;
- manual / auto / reactive life cycle and auto up to 3 logical attempts;
- adapter SSE/HTTP retry times, backoff and idle timeout;
- Streaming, eager tool-call and recovery strategies for ordinary main turns;
- protocol, UI, desktop continuous, web-remote replayable;
- cache-sharing fork, standalone summarizer and fixed compact model.

Current design contracts:

- `docs/superpowers/specs/2026-07-15-compact-stream-first-nonstream-fallback-design.md`

History Responses JSON spec/plan only retains the top superseded note, and the text retains the facts at the time of 2026-07-11, and does not mix with the current contract.

## Phase 0: Freeze baseline

### Checklist

- [x] Confirm that the target path is streaming-first, and it can be converted to non-stream after pre-commit terminal failure.
- [x] Confirm that the compact entry directly calls `generateText()` before changing PixCode.
- [x] Distinguish between logical compact attempt and provider physical SSE/HTTP request.
- [x] Clarify that cache-sharing fork and transport fallback are two independent concepts, and the former will not be implemented this time.

### Acceptance

```bash
git status --short --branch
```

## Phase 1: Spec-first and session E2E contracts

### document

- Create a new current spec and this plan;
- renew:
  - `docs/conversation-session-case-catalog.md`
  - `docs/conversation-session-ui-testid-contract.md`
  - `docs/superpowers/plans/2026-07-11-openai-responses-nonstream-json-compat.md`
  - `docs/superpowers/specs/2026-07-11-openai-responses-nonstream-json-compat-design.md`
  - `docs/testing/conversation-session-e2e-coverage-matrix.md`
  - `docs/testing/conversation-session-decision-e2e-roadmap.md`
  - `docs/testing/conversation-session-decision-workflow-board.md`
  - `docs/testing/conversation-session-compact-decision-worksheet.md`
  - `docs/testing/conversation-session-e2e-plan.md`
  - `docs/testing/conversation-session-environment-fault-catalog.md`
  - `docs/testing/conversation-session-fault-e2e-coverage-matrix.md`

### Checklist

- [x] Split the compact request count representation into "logical attempt / physical transport legs".
- [x] F08 registers stream success and stream failure → HTTP success as two representative paths.
- [x] F09/C01 only updates the transport premise and does not change the product failure final state.
- [x] Record pruning: Do not perform Cartesian expansion of provider × trigger × error.
- [x] Leave P32 cache-sharing/direct-summarizer as postponed.
- [x] Only superseded notes are added to the historical Responses document, and the historical text is not rewritten.

### Acceptance

```bash
node scripts/audit-conversation-session-case-coverage.mjs --check --json
```

If it is blocked by the existing catalog/generated-doc backlog in the warehouse, record the original error and confirm that there are no new audit errors in this new case.

## Phase 2: Core compact transport helper

### document

- `apps/pixcode-cli/packages/core/src/runtime/methods/compact-summary-model-request.ts`
- `apps/pixcode-cli/packages/core/src/runtime/methods/compact-active.ts`
- `apps/pixcode-cli/packages/core/tests/compact-summary-model-request.test.ts`
- `apps/pixcode-cli/packages/core/tests/runtime-compact.test.ts`
- `apps/pixcode-cli/packages/core/tests/media-budget.test.ts`

### Checklist

- [x] compact request is constructed only once, stream and fallback reuse the same semantic input.
- [x] Hidden aggregation only submits the text block, tool calls, usage, finish reason and top-level provider metadata that have passed the text end; reasoning only retains the delta/commit status.
- [x] Do not create or persist compact `ModelStreaming`.
- [x] partial delta can be discarded; when there is raw message-block provenance, the same index block start and delta type matrices are first verified, and then the provider `content_block_stop` solidifies the commit; when there is no such provenance, normalized block end inference is used.
- [x] abort, context exceeded, media too large hand over existing dedicated recovery path.
- [x] The normal finish with existing committed block or final truthy provider stop reason is returned to the existing compact verification; empty SSE, missing response start, no block and no stop reason must fallback.
- [x] fallback only records low frequency warn once.
- [x] request setup can use the existing adapter/API retry first. After exhaustion, only the real HTTP 404 will enter the fallback; synchronization
      setup, deterministic configuration/model/request errors and other HTTP 4xx/5xx are thrown as is, SSE body logical status is not impersonated
      setup status, real 404 is not overwritten by logical status either.
- [x] convergence collector Status: Use single optional finish result substitution `finishSeen + default finishReason + default usage`.
- [x] Read trace from required compact request, remove duplicate parameters, redundant `streamText` runtime check and type cast.
- [x] Delete duplicate tests in core layer and adapter malformed-input case.

### Acceptance

```bash
pnpm --filter @pixcode/core exec vitest run \
  tests/compact-summary-model-request.test.ts \
  tests/runtime-compact.test.ts \
  tests/media-budget.test.ts \
  tests/compact-policy.test.ts
```

## Phase 3: Adapter’s provider-event and content-block double boundaries

### document

- `apps/pixcode-cli/packages/contracts/src/model/index.ts`
- `apps/pixcode-cli/packages/adapters/src/model/streaming-tool-call-assembler.ts`
- `apps/pixcode-cli/packages/adapters/src/model/runner-stream.ts`
- `apps/pixcode-cli/packages/adapters/tests/runner.test.ts`

### Checklist

- [x] compact waits for input end before issuing tool call; message-block provider's commit only recognizes raw `content_block_stop`, and ordinary main request remains eager.
- [x] Keep the existing SSE retry before AI SDK synthetic `start`; compact internally observes raw provider events (excluding `ping`), overwrites `message_start` swallowed by the SDK, stops the SSE retry after the first real event and hands it to the Core to judge the HTTP fallback.
- [x] Use iterator to create status, real response status, fullStream error chunk, event-stream content type and
      Provider boundary distinguishes request setup / response body; real transport status takes precedence over header and logical
      status. setup retains the existing API retry; HTTP 200 SSE protocol/business error no longer performs inner SSE retry.
      Only the stale/watchdog before the first event is retained, and caller cancellation takes priority.
- [x] When there is no raw provenance, the compact empty text/reasoning block end is also processed as a completed block: end SSE retry
      And HTTP fallback is prohibited; Anthropic Messages raw path still only corresponds to `content_block_stop`, and the behavior of ordinary main request remains unchanged.
- [x] The complete JSON delta does not synthesize a false commit when the stream is cut off/EOF before the real end.
- [x] adapter overlays raw response start, content block start/delta/stop with index/type, and each stop reason into compact-only semantic boundaries; orphan/mismatch does not commit or rollback existing commits, subsequent `null` clears the previous truthy state, and AI SDK synthesized end/finish does not pretend to be a provider commit.
- [x] invalid raw start/delta/stop is thrown immediately at the Core watchpoint; the "continue draining" patch status is no longer retained after unifying iterator cleanup.
- [x] If the name/input verification of the direct provider tool-call fails, first solidify the provable commit and stop SSE retry, and then propagate the error.
- [x] compact opt-in's manual iterator unifies abort on all unnatural EOF paths for this physical attempt and best-effort
      `return()` and completes the canceled final state when the consumer is closed early, and does not clean up the heap separately for direct tool/retry/error
      Branch; normal main consumer close maintains the existing life cycle.
- [x] clean finish does not submit untext-end pending delta; the unclosed tail block after completing the block will not pollute the summary.
- [x] committed malformed input does not allow normalization errors to preemptively trigger HTTP replay.
- [x] Narrow the `"eager" | "input-end"` policy enum to one-way
      `preserveProviderStreamBoundaries?: boolean`, unified expression of the first provider event, content commit and tool input end provenance.
- [x] Convergence the assembler into a unified flush: main retains the best-effort ending, and compact's finish/EOF do not repair unclosed tool blocks.
- [x] The adapter case is organized according to the three groups of retry boundary, provider provenance, and tool-call commit. It only extracts duplicate runtime scaffolding and does not bind the number of use cases that are prone to expiration.

### Acceptance

```bash
pnpm --filter @pixcode/adapters exec vitest run \
  tests/runner.test.ts \
  tests/runner-retry.test.ts \
  tests/openai-responses-json-compat.test.ts
```

## Phase 4: Test fake and Desktop fixture convergence

### document

- `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-plan-file-compact-continuity.json`
- `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-v4-compact.json`
- `packages/desktop/test/e2e/fixtures/upstream/provider-basic.json`
- `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-background.json`
- `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-compact-interrupted.json`
- `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-compact-manual-queue.json`
- `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-edit.json`
- `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-goal-interruptions.json`
- `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-plan-file-compact-continuity.json`
- `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-v4-compact.json`
- `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-v4-edit.json`
- `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-v4-rewind-compact-extended.json`
- `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-v4-rewind-queue-background.json`

### Checklist

- [x] Delete the unsourced synthetic `text_end` in the runtime test fake; fail to pass through the real pre-commit error.
- [x] Rename helper to `withStreamTextFromGenerateText` to make it clear that it only migrates old successful fakes.
- [x] "Same fallback request" by semantics `toEqual`, does not bind object identity.
- [x] 19 existing compact success fixtures were switched to use the replay server's `response.text` SSE generator.
- [x] success fixture explicitly matches `"stream":true`.
- [x] The 404 of the new fallback case and the non-stream JSON raw body are reserved and cannot be swallowed by shorthand transport evidence.
- [x] Do not add provider/trigger Cartesian E2E.

### Acceptance

```bash
pnpm --dir packages/desktop e2e:fixture:check -- \
  --spec ./test/e2e/conversation-session/context/conversation-session-compact-stream-fallback.test.ts

pnpm --dir packages/desktop typecheck:e2e
```

## Phase 5: Provider and Desktop represent paths

### document

- `apps/pixcode-cli/e2e/compact-microcompact/README.md`
- `apps/pixcode-cli/e2e/compact-microcompact/case-openai-responses-compact.mjs`
- `packages/desktop/test/e2e/conversation-session/context/conversation-session-compact-stream-fallback.test.ts`
- `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-compact-stream-fallback.json`
- `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-compact-stream-fallback.json`

### Scripted Responses

```text
setup main stream success
→ compact stream:true / deterministic 404
→ compact non-stream / missing-field JSON success
→ post-compact main stream success with summary
```

- [x] The two main requests directly assert `stream:true` according to marker.
- [x] compact just has the two legs of stream → non-stream, and the semantic input is consistent.
- [x] One compact `ModelRequest`, one `ModelComplete`, zero compact `ModelStreaming`.
- [x] post-compact request with fallback summary marker.

### Desktop SF

- [x] case catalog and coverage matrix register `SF` first.
- [x] case-local fixture explicitly matches stream first legs with non-stream fallback legs.
- [x] Formal spec asserts two provider requests, final leg 2xx non-stream, final marker success.
- [x] Existing v4 compact continues to demonstrate normal stream success.

### Acceptance

```bash
pnpm --dir apps/pixcode-cli build
pnpm --filter pixcode-cli exec tsx \
  ../../apps/pixcode-cli/e2e/compact-microcompact/run.mjs \
  --case=openai-responses-compact --keep-tmp

pnpm --dir packages/desktop test:e2e:serial -- \
  --spec ./test/e2e/conversation-session/context/conversation-session-compact-stream-fallback.test.ts
```

## Phase 6: Full return and mechanical gate

### Checklist

- [x] Core/Adapter target tests all passed.
- [x] CLI typecheck 20/20, build 13/13.
- [x] Desktop fixture check, `typecheck:e2e` and compact are officially returned.
- [x] Root `pnpm typecheck` passes.
- [x] Root `pnpm lint` 0 error; existing warnings are logged as is.
- [x] CLI full lint If it is still blocked by the existing `max-lines` debt, record the boundary and verify that there are no new errors in the target file this time.
- [x] `git diff --check` passes.
- [x] The final diff only contains compact transport, necessary spec/E2E and this round of convergent reconstruction.

### Order

```bash
pnpm --dir apps/pixcode-cli typecheck
pnpm --dir apps/pixcode-cli build
pnpm --dir apps/pixcode-cli lint

pnpm --dir packages/desktop typecheck:e2e
pnpm typecheck
pnpm lint

git diff --check
git status --short
```

## Phase 7: Delivery

### Checklist

- [x] Summary of production code convergence points, retained safety margins, and removed test/fixture noise.
- [x] Report actual test results without restating stale artifact paths.
- [x] Do not automatically stage, commit or push.
- [x] Only when the user explicitly requests a commit later, press the final `git diff --name-only` precise stage and use Conventional Commit.

### Recorded subsequent test migrations

The actual migration files in this round:

- `packages/desktop/test/e2e/helpers/v4-conversation.ts`
- `packages/desktop/test/e2e/conversation-session/models/conversation-session-model-switch-auto-compact.test.ts`

This round of documentation updates confirms that the following `manual-review/pending` spec still asserts non-stream; it will be completed in subsequent code rounds
Before stream-first assertions are migrated and rerun, they are not included in the transport coverage or normalization admission:

- [ ] `conversation-session-compact.test.ts`
- [x] `conversation-session-model-switch-auto-compact.test.ts`: Migrated V4 helper with streaming success
      Assertion; running N06 health no-op passed, N05 confirm/cancel failed due to lack of guard pop-up window before compact request, as
      Product semantics failing probe reserved.
- [ ] `conversation-session-model-switch-compact.test.ts`

These migrations do not change the current production implementation or official SF/v4 compact evidence, only fix the expired test contract of the pending case itself;
The product gaps of N05 are not within the scope of this stream-first change and cannot be easily realized or relaxed.

## Stable acceptance criteria

| Level     | Must prove                                                                                                                                                                                                                                                                                                                                         |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core      | stream success; empty SSE/orphan/eligible body failure/HTTP 404 setup fallback; other setup, post-commit, abort/context/media no fallback; hidden stream session                                                                                                                                                                                   |
| Adapter   | compact observes raw non-ping events and projects response-start/block-start-stop/stop-reason; uses hard transport status to distinguish setup/body errors; setup retains the existing API retry, inner stream only pre-event stale/watchdog retry and cancellation priority; direct tool verification commits first; main eager remains unchanged |
| Responses | `stream:true / failure → non-stream / success`, missing fields JSON continues to be compatible                                                                                                                                                                                                                                                     |
| Desktop   | Normal stream compact and fallback compact both go to success marker, model selection/main request does not return                                                                                                                                                                                                                                 |
| Static    | core/adapters tests, CLI/root typecheck, root lint, fixture/typecheck:e2e, diff check                                                                                                                                                                                                                                                              |

Complete definition: only implement compact stream-first → non-stream fallback; no cache-sharing fork or general transport is introduced
Policy framework, main request fallback, UI/protocol state or additional retry capabilities.
