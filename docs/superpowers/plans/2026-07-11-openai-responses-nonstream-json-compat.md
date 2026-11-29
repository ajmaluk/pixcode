# OpenAI Responses Non-stream JSON Compatibility Implementation Plan

> 2026-07-15 superseded note: This article records the completed implementation process at that time; where "compact fixed non-stream" is
> Historical baseline, no longer the current transport contract. The JSON compatibility implementation continues to be retained and is provided by
> `2026-07-15-compact-stream-first-nonstream-fallback.md` is reused as HTTP fallback leg.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the third-party OpenAI Responses provider omit the non-streaming JSON of message `id` and output_text `annotations` and still complete the compact, while keeping the main session SSE, compact non-streaming and other protocols unchanged.

**Architecture:** Added a standalone Responses JSON fetch compatibility in the adapter and only combined into the explicit `provider.responses` factory of `providerKind === "openai"`. The compatibility only adds two confirmed missing fields; the shared business-error fetch, Chat Completions, Anthropic, Gateway and retry lifecycles remain unchanged.

**Tech Stack:** TypeScript, Vitest, AI SDK `@ai-sdk/openai`, Node HTTP fake server, PixCode compact E2E harness.

## Global Constraints

- The protocol criterion only uses PixCode `providerKind === "openai"` and AI SDK `provider.responses` factory, and does not check URL, method, model name, provider name or baseURL.
- Only fix `message.id === undefined` and `output_text.annotations === undefined`; other schema issues are not within the scope of this article.
- Missing message ID is generated as `msg_<UUIDv4>` using Node `node:crypto.randomUUID()`; no new UUID dependency or collision resolver is added.
- No modifications to compact's non-streaming calls, no stream fallback, no additional requests, retries, model-io, telemetry or protocol events.
- `createProviderBusinessErrorFetch()` continues to be responsible only for shared network proxies and business error identification.
- Use fake API key with local fake server; do not call real provider.
- The production code strictly follows RED → GREEN; first prove that the current AI SDK fails in the real adapter link.

---

### Task 1: Adapter Responses compatibility layer TDD

**Files:**

- Create: `apps/pixcode-cli/packages/adapters/tests/openai-responses-json-compat.test.ts`
- Create: `apps/pixcode-cli/packages/adapters/src/model/openai-responses-json-compat.ts`
- Modify: `apps/pixcode-cli/packages/adapters/src/model/registry.ts`

**Interfaces:**

- Consumes: `ProviderFetch = typeof globalThis.fetch`, `AiSdkModelRegistry`, `AiSdkModelAdapter.generateText()`.
- Produces: `createOpenAIResponsesJsonCompatFetch(baseFetch: ProviderFetch): ProviderFetch`.
- Produces: `normalizeOpenAIResponsesJson(value: unknown): Record<string, unknown> | undefined`; `undefined` means the body remains unchanged.

- [x] **Step 1: Write real adapter link failure test**

First, only add integration tests and do not reference compatible modules that do not yet exist. The local HTTP server returns: `/responses`:

```ts
{
  id: "resp_compact",
  model: "gpt-5.5-e2e",
  output: [
    {
      type: "message",
      role: "assistant",
      content: [
        {
          type: "output_text",
          text: "RESPONSES_COMPACT_SUMMARY_MARKER",
        },
      ],
    },
  ],
  usage: { input_tokens: 1, output_tokens: 1 },
}
```

The test initiates a request through the following real path:

```ts
const registry = new AiSdkModelRegistry({
  env: {},
  providers: {
    responses: {
      kind: "openai",
      apiKey: "sk-e2e-fake",
      baseURL,
    },
  },
});
const adapter = new AiSdkModelAdapter({
  registry,
  retry: { maxAttempts: 1 },
});

const result = await adapter.generateText({
  model: "responses/gpt-5.5-e2e",
  messages: [{ role: "user", content: "compact" }],
});

expect(result.text).toBe("RESPONSES_COMPACT_SUMMARY_MARKER");
expect(requests).toHaveLength(1);
expect(requests[0]?.url).toBe("/responses");
```

- [x] **Step 2: Run RED**

Run:

```bash
pnpm --dir apps/pixcode-cli exec vitest run packages/adapters/tests/openai-responses-json-compat.test.ts
```

Expected: FAIL with adapter `Model request failed.`; cause is `AI_APICallError: Invalid JSON response`, validation issues point to `output[0].id` and `output[0].content[0].annotations`. Must not be an incorrect server, path, or API key.

- [x] **Step 3: Complement the compatibility boundary test in the same test file**

After RED has been acknowledged, add the following assertion for the target interface:

```ts
expect(normalizeOpenAIResponsesJson(missingFieldsBody)).toMatchObject({
  output: [
    {
      id: expect.stringMatching(
        /^msg_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
      ),
      content: [{ annotations: [] }],
    },
  ],
});

expect(normalizeOpenAIResponsesJson(validBody)).toBeUndefined();
```

The fetch wrapper must also prove that: valid JSON, SSE, non-2xx, invalid JSON returns the original `Response` instance; retains status, statusText and normal headers when overwritten, and removes `content-length`, `content-encoding`.

- [x] **Step 4: Implement minimal compatibility**

```ts
type ProviderFetch = typeof globalThis.fetch;

export function createOpenAIResponsesJsonCompatFetch(baseFetch: ProviderFetch): ProviderFetch {
  return async (input, init) => {
    const response = await baseFetch(input, init);
    if (!response.ok || isEventStream(response)) return response;

    const body = await parseResponseJsonObject(response);
    if (!body) return response;
    const normalized = normalizeOpenAIResponsesJson(body);
    if (!normalized) return response;

    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.delete("content-encoding");
    return new Response(JSON.stringify(normalized), {
      headers,
      status: response.status,
      statusText: response.statusText,
    });
  };
}
```

Normalization only traverses the message item in `output`: when the top-level `response.id` is a non-empty string, use Node `node:crypto.randomUUID()` to fill in `msg_<UUIDv4>` for the missing message ID; when output_text is missing annotations, fill in `[]`. Using shallow copy, only build compatible contracts for the two identified missing fields; other schema issues are outside the scope of this article.

- [x] **Step 5: Only in explicit Responses factory combination**

```ts
case "openai": {
  const provider = createOpenAI({
    apiKey,
    baseURL: providerConfig.baseURL,
    fetch: createOpenAIResponsesJsonCompatFetch(fetch),
    headers,
  });
  return provider.responses as LanguageModelFactory;
}
```

Other factory branches are not modified. Test and add an OpenAI-compatible fake server for comparison, and assert that `/chat/completions` is still requested and successful.

- [x] **Step 6: Run GREEN and adapter adjacency regression**

Run:

```bash
pnpm --dir apps/pixcode-cli exec vitest run \
  packages/adapters/tests/openai-responses-json-compat.test.ts \
  packages/adapters/tests/registry.test.ts
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters typecheck
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters lint
```

Expected: The two test files, adapter typecheck and changed file directed lint pass; if the package-level lint hits the existing baseline of the unmodified file, it will be left to Task 3 to record the truth.

### Task 2: Record F08 supplementary evidence and add fake Responses compact E2E

**Files:**

- Modify: `docs/conversation-session-case-catalog.md`
- Modify: `docs/testing/conversation-session-e2e-coverage-matrix.md`
- Modify: `apps/pixcode-cli/e2e/compact-microcompact/constants.mjs`
- Modify: `apps/pixcode-cli/e2e/compact-microcompact/suite-cases.mjs`
- Modify: `apps/pixcode-cli/e2e/compact-microcompact/case-utils.mjs`
- Modify: `apps/pixcode-cli/e2e/compact-microcompact/run.mjs`
- Modify: `apps/pixcode-cli/e2e/compact-microcompact/scripted-provider.mjs`
- Modify: `apps/pixcode-cli/e2e/compact-microcompact/README.md`
- Create: `apps/pixcode-cli/e2e/compact-microcompact/case-openai-responses-compact.mjs`

**Interfaces:**

- Consumes: `startScriptedProvider()`, `writeProviderConfig()`, `createApp()`, `compactBoundaries()`.
- Produces: fake case `openai-responses-compact`, as additional evidence of provider compatibility for existing F08.
- Extends: scripted handler optionally returns `{ bodyText: string, headers: Record<string, string>, status?: number }`; the existing `{ body, status? }` remains compatible.
- Produces: dry-run retains the existing top-level `model/baseURL`, and suite results retain the existing top-level `model`; single case
  Top-level values ​​can be overridden with case-local models, and mixed suites can express exceptions through an optional `model` for specific cases.

- [x] **Step 1: Update confirmed NL→E2E boundaries**

The missing field in Responses is the provider input variant of F08 manual compact success, and does not add session product status. catalog
The compatibility boundary is recorded under the F08 group, and the F08 remarks of the coverage matrix are directly quoted.
`apps/pixcode-cli/e2e/compact-microcompact/case-openai-responses-compact.mjs` as additional evidence.
May not add new F10, automation abbreviation, product statistics, or general coverage audit rules; nor extend malformed JSON,
manual/auto, remote or provider name arrangement.

- [x] **Step 2: Make existing fake server support original SSE**

`scripted-provider.mjs` selects body and headers by handler output:

```js
const responseBody = scripted.bodyText ?? JSON.stringify(scripted.body);
const responseHeaders = scripted.headers ?? { "content-type": "application/json" };

response.writeHead(scripted.status ?? 200, responseHeaders);
response.end(responseBody);
```

capture also saves the actual responseBody/responseHeaders. Existing JSON handler behavior must not be changed.

- [x] **Step 3: Allow case-local Responses provider configuration**

`writeProviderConfig()` uses:

```js
kind: input.kind ?? "openai-compatible",
options: {
  ...(input.apiKey ? { apiKey: input.apiKey } : {}),
  apiKeyRequired: input.apiKeyRequired ?? true,
  baseURL: input.baseURL,
},
```

The existing fake case continues to default to `openai-compatible`; the new case explicitly passes `kind: "openai"` and `apiKey: "sk-e2e-fake"`.

- [x] **Step 4: Add main SSE + compact JSON scenario**

main turn returns the following minimal Responses SSE, with each frame separated by a blank line:

```text
data: {"type":"response.created","response":{"id":"resp-main-1","created_at":1,"model":"gpt-5.5-e2e","service_tier":null}}

data: {"type":"response.output_item.added","output_index":0,"item":{"type":"message","id":"msg-main-1","phase":"final_answer"}}

data: {"type":"response.output_text.delta","item_id":"msg-main-1","delta":"RESPONSES_COMPACT_SETUP_ACK"}

data: {"type":"response.output_item.done","output_index":0,"item":{"type":"message","id":"msg-main-1","phase":"final_answer"}}

data: {"type":"response.completed","response":{"incomplete_details":null,"usage":{"input_tokens":10,"input_tokens_details":{"cached_tokens":0},"output_tokens":1,"output_tokens_details":{"reasoning_tokens":0}},"service_tier":null}}

data: [DONE]
```

The output text of compact non-streaming responses is fixed to:

```text
<analysis>compat e2e</analysis><summary>RESPONSES_COMPACT_SUMMARY_MARKER: compact succeeded.</summary>
```

The response omits only the two confirmed fields. case assertion:

- All model request pathnames are `/responses`, and `/chat/completions` does not exist;
- main request `stream === true` and successfully returns setup marker;
- compact request `stream !== true`, the original capture response does lack two fields;
- Only one compact provider request;
- `CompactBoundary` is manual/standalone/user-requested;
- compact `ModelComplete` content contains summary marker, the final response is `Compacted`.

- [x] **Step 5: Register fake case and update run instructions**

Add `openai-responses-compact` to `CASE_NAMES`, `FAKE_CASE_NAMES` and `suite-cases.mjs`; README added:

```bash
pnpm --filter pixcode-cli exec tsx ../../apps/pixcode-cli/e2e/compact-microcompact/run.mjs \
  --case=openai-responses-compact
```

- [x] **Step 6: Build and run targeted E2E**

Run:

```bash
pnpm --dir apps/pixcode-cli build
pnpm --filter pixcode-cli exec tsx \
  ../../apps/pixcode-cli/e2e/compact-microcompact/run.mjs \
  --case=openai-responses-compact
pnpm audit:conversation-session-coverage
```

Expected: case status `passed`, captured provider requests prove both main SSE and compact non-stream; coverage audit passed.
Coverage audit must maintain the original product/covered statistics, and the generated documents must maintain `0 stale, 0 missing`.

### Task 3: Full verification and document consistency

**Files:**

- Modify: `docs/superpowers/specs/2026-07-11-openai-responses-nonstream-json-compat-design.md`
- Create: `docs/superpowers/plans/2026-07-11-openai-responses-nonstream-json-compat.md`
- Verify only: Production code and test files of Task 1 and Task 2.

**Interfaces:**

- Consumes: passed adapter tests and `openai-responses-compact` fake E2E.
- Produces: spec/plan and static access control results consistent with typed factory criteria.

- [x] **Step 1: Self-examination spec/plan no longer uses URL criteria**

Run (only checks the production implementation; E2E's assertion of the actual wire pathname is not a protocol criterion):

```bash
if rg -n 'pathname|endsWith\(.*/responses|request\.method' \
  apps/pixcode-cli/packages/adapters/src/model/openai-responses-json-compat.ts; then
  exit 1
fi
```

Expected: No output and exit code 0, production compatibility has no URL/method guard.

- [x] **Step 2: Static access control required to run the warehouse**

Run:

```bash
pnpm --dir apps/pixcode-cli typecheck
pnpm --dir apps/pixcode-cli lint
pnpm typecheck
pnpm lint
git diff --check
```

Expected: All command exit codes are 0; if there is a baseline failure unrelated to this change, keep the complete output and clearly distinguish it, and do not claim to have passed.

Execution results: two sets of typecheck, root repository lint, CLI build, change file orientation lint/syntax/format and
`git diff --check` passed; CLI full lint is still blocked by the failure of the existing `max-lines` and other rules of the unchanged file.
Not cleaned up in this task.

- [x] **Step 3: Review final diff**

confirm:

- shared `createProviderBusinessErrorFetch()` has no Responses normalization code;
- `openai` explicitly returns `provider.responses`, and other factories remain unchanged;
- No URL/provider/model allowlist, stream fallback, extra retry or model-io;
- E2E is only used as F08 provider supplementary evidence, and does not add new product cases or expand remote/auto/malformed JSON coverage statements;
- There are no extraneous changes to the workspace.
