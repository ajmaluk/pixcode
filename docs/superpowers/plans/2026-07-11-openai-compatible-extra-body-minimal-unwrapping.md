# OpenAI-compatible `extra_body` Minimal Unwrapping Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Shallowly expand canonical `openaiCompatible.extra_body` to the real Chat Completions body without changing the existing model policy, namespace pass-through and provider dialect.

**Architecture:** Just add a shallow unpacking helper at the existing canonical → provider-name projection boundary in `runner-options.ts` and continue to reuse existing `mergePlainRecords`. The illegal wrapper reuses generate/stream and has an existing failure port; formal E2E only updates the existing I14/I15, and I17 is used as a direct-field comparison.

**Tech Stack:** TypeScript, Vitest, AI SDK `@ai-sdk/openai-compatible`, WebdriverIO, case-local DeepSeek replay fixture.

## Global Constraints

- No new model or provider specialties, field allowlist, snake/camel alias, 400 retry or model-io are added.
- Do not modify reasoning/default policy or models-dev snapshot.
- Only top-level shallow merging of canonical `extra_body` and direct fields is performed; direct takes precedence.
- Fixed existing generic → raw provider-name merge and all sibling namespace pass-through to remain unchanged.
- According to the TDD sequence, first see the real AI SDK wire test failure, and then modify the production code.

---

### Task 1: Solidify the minimum request contract

**Files:**

- Modify: `docs/conversation-session-case-catalog.md`
- Modify: `docs/testing/conversation-session-e2e-coverage-matrix.md`
- Modify: `apps/pixcode-cli/packages/adapters/tests/runner-options.test.ts`
- Create: `apps/pixcode-cli/packages/adapters/tests/openai-compatible-extra-body-wire.test.ts`
- Modify: `packages/desktop/test/e2e/conversation-session/models/conversation-session-glm52-reasoning-request-shape.test.ts`
- Modify: `packages/desktop/test/e2e/conversation-session/models/conversation-session-deepseek-v4-reasoning-request-shape.test.ts`
- Modify: `packages/desktop/test/e2e/conversation-session/models/conversation-session-gpt-openai-compatible-reasoning-effort.test.ts`
- Modify: `packages/desktop/test/e2e/helpers/upstream-capture.ts`
- Modify: `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-glm52-reasoning-request-shape.json`
- Modify: `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-deepseek-v4-reasoning-request-shape.json`
- Modify: `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-gpt-openai-compatible-reasoning-effort.json`

**Interfaces:**

- Consumes: `createGenerateTextOptions()` / `createStreamTextOptions()` with existing I14/I15/I17 replay case.
- Produces: The final wire does not contain `extra_body` and the GLM/DeepSeek extension fields are at the top level of the executable contract.

- [ ] **Step 1: Update NL Contract**

Change I14 to the top-level `chat_template_kwargs` and I15 to the top-level `thinking`, both of which make it clear that the final body does not contain
`extra_body`; I17 explicitly as direct `reasoning_effort` no regression control. The coverage matrix synchronizes the same semantics.

- [ ] **Step 2: Modify options single test expectations**

Existing GLM use cases must expect:

```ts
expect(options.providerOptions).toEqual({
  openaiCompatible: {
    extra_body: {
      chat_template_kwargs: { reasoning_effort: "max" },
    },
  },
  "GLM52 E2E": {
    chat_template_kwargs: { reasoning_effort: "max" },
  },
});
```

Fill in a pass-through use case and enter canonical, raw provider-name, camel sibling and other namespaces.
It is only asserted that the raw result after canonical unpacking and projection has override semantics as before repair, and other sibling is retained as it is.

Add another `extra_body: []` use case to assert that the options constructor throws code as `InvalidModelRequest` and message as
`openaiCompatible.extra_body Must be an object` of `AiSdkModelAdapterError`.

- [ ] **Step 3: Write real SDK wire failure test**

Using `createOpenAICompatible({ fetch })`, fake API key and `generateText()`, enter:

```ts
openaiCompatible: {
  extra_body: { thinking: { type: "enabled" } },
  reasoningEffort: "max",
}
```

Asserts that capture body contains top-level `thinking`, `reasoning_effort: "max"`, and does not contain `extra_body`.

- [ ] **Step 4: Run RED**

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters test -- --run tests/openai-compatible-extra-body-wire.test.ts tests/runner-options.test.ts
```

Expected: FAIL; the existing code copies `extra_body` unchanged to the provider-name namespace, and the wire body still contains the wrapper.

- [ ] **Step 5: Update the existing E2E contract but do not run the pass statement yet**

I14/I15 re-read the top-level field and assert that `extra_body` is `undefined`; I17 continues to assert direct
`reasoning_effort`. Added `extra_body` to `bodyExcludes` of six main fixture matchers. shared
The OpenAI Chat branch of `upstream-capture.ts` reads the top-level `thinking.type` instead.

### Task 2: Implement single shallow unpacking

**Files:**

- Modify: `apps/pixcode-cli/packages/adapters/src/model/runner-options.ts`

**Interfaces:**

- Consumes: canonical `Record<string, unknown>` with existing `mergePlainRecords()`.
- Produces: `unwrapOpenAiCompatibleExtraBody(options): Record<string, unknown>`.

- [ ] **Step 1: Add minimum helper**

```ts
function unwrapOpenAiCompatibleExtraBody(
  options: Record<string, unknown>,
): Record<string, unknown> {
  if (options.extra_body === undefined) {
    return options;
  }

  const extraBody = asPlainRecord(options.extra_body);
  if (!extraBody) {
    throw new AiSdkModelAdapterError(
      ModelErrorCode.InvalidModelRequest,
      "openaiCompatible.extra_body must be an object",
      { context: { namespace: "openaiCompatible", option: "extra_body" } },
    );
  }

  const { extra_body: _extraBody, ...directOptions } = options;
  return { ...extraBody, ...directOptions };
}
```

- [ ] **Step 2: Replace only the projection base**

```ts
[providerOptionsName]: mergePlainRecords(
  unwrapOpenAiCompatibleExtraBody(openAiCompatibleOptions),
  existingProviderOptions,
),
```

`...input.providerOptions` must not be deleted, camel aliases must not be read, and `mergePlainRecords()` must not be modified.

- [ ] **Step 3: Run GREEN**

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters test -- --run tests/openai-compatible-extra-body-wire.test.ts tests/runner-options.test.ts
```

Expected: Both test files passed, the real wire has no `extra_body`.

### Task 3: Close the illegal wrapper life cycle

**Files:**

- Modify: `apps/pixcode-cli/packages/adapters/src/model/failure-classifier.ts`
- Modify: `apps/pixcode-cli/packages/adapters/src/model/runner-generate.ts`
- Modify: `apps/pixcode-cli/packages/adapters/tests/runner.test.ts`

**Interfaces:**

- Consumes: `AiSdkModelAdapterError(ModelErrorCode.InvalidModelRequest)`.
- Produces: generate/stream consistent non-retryable `invalid_request` failure contract.

- [ ] **Step 1: Write generate/stream failed test**

Both tests pass in `openaiCompatible.extra_body: []` and assert:

```ts
expect(runtimeCallCount).toBe(0);
expect(retryStatusCount).toBe(0);
expect(startedStatusCount).toBe(0);
expect(failedStatus).toMatchObject({
  type: "model_request_failed",
  reason: "invalid_request",
  retryable: false,
  message: "openaiCompatible.extra_body must be an object",
});
```

The caller received `AiSdkModelAdapterError` with code `InvalidModelRequest`; model-io is not checked or added.

- [ ] **Step 2: Run RED**

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters test -- --run tests/runner.test.ts
```

Expected: The stream has not yet retained an explicit invalid-request message; the generated options exception has not yet entered the unified catch.

- [ ] **Step 3: Minimal adjustment of classifier and generate try boundaries**

`classifyModelFailure()` returns the original error message, `invalid_request`, and cannot be retried for `InvalidModelRequest`.
`runGenerateText()` keeps `resolveModelForAttempt()` outside try, only options constructor, started release and runtime
Put the call into an existing try; skip `recordGenerateTextDebug()` if options are not constructed.

- [ ] **Step 4: Run GREEN**

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters test -- --run tests/runner.test.ts
```

Expected: Two new tests of generate/stream pass, and there are no regressions in the existing runner tests.

### Task 4: E2E and warehouse verification

**Files:**

- Verify only: all files above.

**Interfaces:**

- Consumes: I14/I15/I17 case-local fixtures.
- Produces: Minimum repair and verification records that can be submitted.

- [ ] **Step 1: Check three fixture contracts**

```bash
pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-glm52-reasoning-request-shape.test.ts
pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-deepseek-v4-reasoning-request-shape.test.ts
pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-gpt-openai-compatible-reasoning-effort.test.ts
```

- [ ] **Step 2: Run three default replay E2E**

```bash
pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-glm52-reasoning-request-shape.test.ts'
pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-deepseek-v4-reasoning-request-shape.test.ts'
pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-gpt-openai-compatible-reasoning-effort.test.ts'
```

- [ ] **Step 3: Run static and override access control**

```bash
pnpm --filter @pixcode/desktop typecheck:e2e
pnpm audit:conversation-session-coverage
pnpm typecheck
pnpm lint
```

- [ ] **Step 4: Review final diff and submit**

Only spec/plan, runner options/error boundary, targeted adapter tests, I14/I15/I17 and their existing fixtures are allowed
changes occur. Submit information:

```bash
git commit -m "fix(model): unwrap OpenAI-compatible extra body"
```
