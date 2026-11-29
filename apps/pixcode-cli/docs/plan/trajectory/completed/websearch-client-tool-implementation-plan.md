# WebSearch Client Tool Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking; completed items are marked `- [x]`.

> **Status 2026-06-08:** Implemented. Final focused tests, CLI typecheck, explicit build,
> and prompt-trajectory e2e passed. Final trajectory evidence is local `tools/prompt-trajectory/out/`
> Two sets of records under (not stored in the database): P-12 outer request `test20260608-213225` and internal request `final3`.
> Full CLI lint/test still have unrelated pre-existing failures documented in the final
> implementation report.

**Goal:** Switch PixCode WebSearch from the main request direct provider-native `web_search` to client tool + internal side request form: the outer layer exposes the ordinary `WebSearch` client tool, the handler internally initiates a model request containing only provider-native `web_search`, and feeds the result back to the main model as a normal tool result.

**Architecture:** The main model request only sees the `WebSearch` function tool; `web_search` only appears in the internal side request of the `WebSearch` handler. Runtime registry, permission, scheduler, hooks, tool parts, history and nested usage all handle WebSearch according to the normal client-side tool path; the adapter's provider-native helper mapping continues to be retained, but only serves internal requests.

**Tech Stack:** TypeScript, Zod, Vercel AI SDK tool helpers, Vitest, prompt-trajectory, PixCode core runtime/tool registry/adapter contracts.

---

## Commit Policy

The user has explicitly requested "Don't automatically submit for me unless I actively ask for it." When executing this plan:

- A suggested commit message can be given at the end of each phase.
- Do not execute `git commit` unless the user explicitly requests a commit in the current round.
- User can be consulted before executing `git add`; only working tree diff is retained by default.

## Source References

- Current spec to rewrite: `apps/pixcode-cli/docs/design/v2/tool/13-websearch.md`
- Tool change chain: `apps/pixcode-cli/docs/design/v2/tool/00-tool-change-chain.md`
- Current handler: `apps/pixcode-cli/packages/core/src/tool/handlers/websearch.ts`
- Current result formatter: `apps/pixcode-cli/packages/core/src/tool/handlers/websearch-results.ts`
- Current provider support helper: `apps/pixcode-cli/packages/core/src/tool/handlers/websearch-support.ts`
- Current runtime direct append: `apps/pixcode-cli/packages/core/src/runtime/methods/config.ts`
- Current public/native schema: `apps/pixcode-cli/packages/contracts/src/tools/websearch.ts`
- Current adapter mapping: `apps/pixcode-cli/packages/adapters/src/model/tool-transform.ts`

## Frozen Decisions

| ID | Decision |
| --- | --- |
| WS-D1 | The outer provider-visible tool name is `WebSearch`, not `web_search`. |
| WS-D2 | The outer layer `WebSearch` is a client-side tool and must enter ToolExecutor, permission, scheduler, hooks, tool part persistence and tool result history. |
| WS-D3 | The only tool for internal side requests is provider-native `web_search`, which is mapped by the adapter to the Anthropic provider's native web search helper. |
| WS-D4 | The outer public schema uses snake_case domain fields: `query`, `allowed_domains`, `blocked_domains`. |
| WS-D5 | Only retain the `maxUses` public optional parameter field actually consumed by the current Anthropic provider-native `web_search`, and transparently transmit it to the internal provider-native args; `searchContextSize` is no longer exposed to avoid forming a no-op contract. |
| WS-D6 | `web_search` may be mapped to `WebSearch` as a legacy allowlist alias, but must not appear in the outer provider-visible `tools[].name`. |
| WS-D7 | Provider capability gate is first implemented in runtime tool projection; handler assertion continues to be the second line of fail-closed defense. |
| WS-D8 | The runtime only exposes `WebSearch` when it can resolve the model connection, and `providerKind === "anthropic"`, and the baseURL host is `account-provider.cn` / `z.ai` / `deepseek.com` or its subdomain; fail-closed when it cannot be resolved. |
| WS-D9 | The streaming progress of the internal request is not implemented yet; the internal request remains `generateText`, and only the request shape and tool result formats are guaranteed. |
| WS-D10 | Do not restore account provider Web Search REST API, DuckDuckGo HTML fallback, `numResults`, `safeSearch`. |

## File Map

| File | Responsibility in this change |
| --- | --- |
| `apps/pixcode-cli/docs/design/v2/tool/13-websearch.md` | Formal spec, changed from direct provider-native to public wrapper + internal native side request. |
| `apps/pixcode-cli/docs/design/v2/tool/00-tool-change-chain.md` | Update provider-native/server-side checklist to explain that WebSearch adopts side request form. |
| `apps/pixcode-cli/docs/design/v2/tool/README.md` | Tool matrix changed to `WebSearch` client-side wrapper. |
| `apps/pixcode-cli/docs/design/v2/model/http-proxy.md` | Description WebSearch internal model request follows provider transport/proxy. |
| `apps/pixcode-cli/docs/design/v2/compact/plan.md` | WebSearch has a local tool result budget. |
| `apps/pixcode-cli/docs/design/v2/loop/system-prompt-contract.md` | WebSearch is no longer the main request provider-native tool. |
| `apps/pixcode-cli/docs/design/v2/loop/architecture.md` | read-only/concurrent tool Scheduling instructions added WebSearch. |
| `apps/pixcode-cli/docs/design/v2/tui-network-status-panel.md` | Network status description of model request inside WebSearch handler. |
| `apps/pixcode-cli/packages/contracts/src/tools/websearch.ts` | Remove public schema, internal provider-native args, client contract. |
| `apps/pixcode-cli/packages/core/src/tool/handlers/websearch.ts` | normalize public snake_case input; internally initiate provider-native `web_search` request. |
| `apps/pixcode-cli/packages/core/src/tool/handlers/websearch-results.ts` | tool result text, sources reminder, typed result extraction. |
| `apps/pixcode-cli/packages/core/src/tool/handlers/websearch-support.ts` | Export provider support predicate, shared by runtime projection and handler. |
| `apps/pixcode-cli/packages/core/src/tool/handlers/index.ts` | Register `webSearchToolEntry`. |
| `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts` | Save `modelConnectionPort`; allowlist alias normalize; register/filter WebSearch. |
| `apps/pixcode-cli/packages/core/src/runtime/internal.ts` | `AgentRuntimeInternal` added `modelConnectionPort?: ModelConnectionPort`. |
| `apps/pixcode-cli/packages/core/src/runtime/methods/config.ts` | Remove direct append `web_search`, `getTools()` returns filtered registry contracts. |
| `apps/pixcode-cli/packages/core/src/tool/scheduler.ts` | `READ_ONLY_TOOLS` Added back `WebSearch`. |
| `apps/pixcode-cli/packages/core/src/permission/service.ts` | `isReadOnlyTool()` Added back `WebSearch`. |
| `apps/pixcode-cli/packages/adapters/src/model/tool-transform.ts` | Keep provider-native helper mapping; make sure public `WebSearch` does not go into provider-native branch. |
| `apps/pixcode-cli/packages/core/tests/websearch.test.ts` | Main red and green tests: schema, registry, runtime projection, handler side request. |
| `apps/pixcode-cli/packages/core/tests/main-tool-pool.test.ts` | Main request tool list changed from `web_search` to `WebSearch`. |
| `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts` | Explore child tool list changed from `web_search` to `WebSearch`. |
| `apps/pixcode-cli/packages/core/tests/scheduler.test.ts` | WebSearch read-only/concurrent scheduling coverage. |
| `apps/pixcode-cli/packages/adapters/tests/websearch.test.ts` | provider-native mapping changed to internal `web_search` contract semantics. |
| `apps/pixcode-cli/packages/adapters/tests/runner.test.ts` | Maintain internal native request body / providerExecuted normalization coverage. |
| `apps/pixcode-cli/tools/prompt-trajectory/testcases/*` | Add or update WebSearch request-body fixtures. |

## Phase Gate

Stop giving users review after each phase is completed:

1. Summary of this phase diff.
2. Focused test command and results.
3. Influence areas: provider-visible request, runtime lifecycle, UI/remote, docs.
4. Residual risk.
5. No automatic commit.

## Phase 0: Spec and Red Tests

**Files:**
- Modify: `apps/pixcode-cli/docs/design/v2/tool/13-websearch.md`
- Modify: `apps/pixcode-cli/docs/design/v2/tool/00-tool-change-chain.md`
- Modify: `apps/pixcode-cli/packages/core/tests/websearch.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/main-tool-pool.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`
- Modify: `apps/pixcode-cli/packages/adapters/tests/websearch.test.ts`

- [x] **Step 0.1: Rewrite the WebSearch spec**

Replace `13-websearch.md` with a spec whose top-level conclusion states:

```markdown
# WebSearch Wrapper Tool

## in conclusion

`WebSearch` is a normal client-side tool visible to the main model. Model call `WebSearch`
After that, PixCode initiates a query containing only provider-native `web_search` inside the tool handler.
model request. After the internal request returns, PixCode formats links/sources as
Ordinary tool result is fed back to the main model to continue generating the final answer.

Main model requests must not directly expose provider-native `web_search`.
```

- [x] **Step 0.2: Update provider-native checklist wording**

In `00-tool-change-chain.md`, replace the WebSearch direct exposure paragraph with:

```markdown
The current target of WebSearch adopts side request form: the main loop registers ordinary `WebSearch`
client-side tool; `web_search` provider-native contract only in `WebSearch`
Appears in handler internal request. The outer `WebSearch` must completely pass through ToolExecutor,
permission, hook, scheduler, event, resultBudget and tool result history.
```

- [x] **Step 0.3: Write failing public schema tests**

In `apps/pixcode-cli/packages/core/tests/websearch.test.ts`, change the schema test to:

```ts
it("exposes WebSearch schema without unsupported provider-native no-op options", () => {
  const properties = WebSearchInputJsonSchema.properties as Record<string, unknown>;

  expect(properties.query).toBeDefined();
  expect(properties.allowed_domains).toBeDefined();
  expect(properties.blocked_domains).toBeDefined();
  expect(properties.allowedDomains).toBeUndefined();
  expect(properties.blockedDomains).toBeUndefined();
  expect(properties.maxUses).toBeDefined();
  expect(properties.searchContextSize).toBeUndefined();
  expect(properties.numResults).toBeUndefined();
  expect(properties.safeSearch).toBeUndefined();
});
```

- [x] **Step 0.4: Write failing registry/runtime projection tests**

In `apps/pixcode-cli/packages/core/tests/websearch.test.ts`, replace the unregistered/direct-native assertions with:

```ts
it("registers WebSearch as a client-side built-in tool", () => {
  const registry = createToolRegistry();
  registerBuiltInTools(registry, { includeAgent: true });

  expect(registry.has("WebSearch")).toBe(true);
  expect(registry.has("web_search")).toBe(false);
  expect(registry.toContracts()).toContainEqual(
    expect.objectContaining({
      executionMode: "client",
      name: "WebSearch",
      providerNative: undefined,
    }),
  );
});

it("does not add direct provider-native web_search to main model contracts", () => {
  const runtime = createRuntime("runtime-websearch-client-wrapper");
  const tools = runtime.getTools();

  expect(runtime.getToolRegistry().has("WebSearch")).toBe(true);
  expect(tools).toContainEqual(
    expect.objectContaining({
      executionMode: "client",
      name: "WebSearch",
      providerNative: undefined,
    }),
  );
  expect(tools.some((tool) => tool.name === "web_search")).toBe(false);
});
```

- [x] **Step 0.5: Write failing handler side request test**

Add this focused test to `websearch.test.ts`:

```ts
it("runs an internal provider-native web_search request from the WebSearch handler", async () => {
  const sessionId = createSessionId("runtime-websearch-handler-side-request");
  const eventStore = createTestSessionEventStore();
  const requests: any[] = [];
  const runtime = new AgentRuntime(sessionId, { modelRef }, {
    eventStore,
    modelAdapter: {
      async generateText(request: any) {
        requests.push(request);
        if (request.metadata?.querySource === "web_search_tool") {
          return {
            finishReason: "stop",
            model: request.model,
            providerMetadata: undefined,
            text: "Search summary",
            toolResults: [
              {
                id: "server_search_1",
                name: "web_search",
                output: [{ type: "web_search_result", title: "Example", url: "https://example.com" }],
                providerExecuted: true,
              },
            ],
            sources: [{ sourceType: "url", title: "Example", url: "https://example.com" }],
            usage: {
              inputTokens: 5,
              outputTokens: 7,
              totalTokens: 12,
              serverToolUse: { webSearchRequests: 1 },
            },
          };
        }
        return {
          finishReason: "tool-calls",
          model: request.model,
          providerMetadata: undefined,
          text: "",
          toolCalls: [
            {
              id: "call_websearch",
              name: "WebSearch",
              input: { query: "latest pixcode", allowed_domains: ["example.com"] },
            },
          ],
          usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
        };
      },
      resolveConnection() {
        return {
          providerId: "deepseek",
          providerKind: "anthropic",
          baseURL: "https://api.deepseek.com/anthropic",
        };
      },
    } as never,
  });

  await runtime.executeTurn("Search current PixCode info");

  const innerRequest = requests.find((request) => request.metadata?.querySource === "web_search_tool");
  expect(innerRequest).toBeDefined();
  expect(innerRequest.messages).toEqual([
    { role: "system", content: "You are an assistant for performing a web search tool use." },
    { role: "user", content: "Perform a web search for the query: latest pixcode" },
  ]);
  expect(innerRequest.tools.map((tool: any) => tool.name)).toEqual(["web_search"]);
  expect(innerRequest.tools[0]).toMatchObject({
    executionMode: "providerNative",
    providerNative: expect.objectContaining({
      logicalName: "WebSearch",
      providerToolName: "web_search",
      args: expect.objectContaining({
        allowedDomains: ["example.com"],
        maxUses: 8,
      }),
    }),
  });
  expect(innerRequest.tools[0].providerNative.args).not.toHaveProperty("searchContextSize");
  expect(innerRequest.toolChoice).toBeUndefined();
});
```

Add the overload used above:

```ts
function createRuntime(
  sessionId: string,
  config: ConstructorParameters<typeof AgentRuntime>[1] = {},
  deps: Partial<ConstructorParameters<typeof AgentRuntime>[2]> = {},
): AgentRuntime {
  return new AgentRuntime(
    createSessionId(sessionId),
    {
      modelRef,
      ...config,
    },
    {
      eventStore: createTestSessionEventStore(),
      ...deps,
    },
  );
}
```

- [x] **Step 0.6: Run red tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/websearch.test.ts tests/main-tool-pool.test.ts tests/subagent-explore.test.ts
pnpm --filter @pixcode/adapters exec vitest run tests/websearch.test.ts
```

Expected: FAIL with old direct provider-native behavior:

- public schema still has `allowedDomains`.
- registry does not have `WebSearch`.
- runtime tools still include `web_search`.
- handler side request test cannot execute because `WebSearch` is not registered.

## Phase 1: Contract Split

**Files:**
- Modify: `apps/pixcode-cli/packages/contracts/src/tools/websearch.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/websearch.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/websearch-results.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/websearch.test.ts`

- [x] **Step 1.1: Replace public input schema with snake_case**

In `websearch.ts` contracts, use this shape:

```ts
export const WebSearchInputSchema = z
  .object({
    query: z.string().min(2).describe("The search query to use"),
    allowed_domains: z
      .array(DomainSchema)
      .max(20)
      .optional()
      .describe("Only include search results from these domains"),
    blocked_domains: z
      .array(DomainSchema)
      .max(20)
      .optional()
      .describe("Never include search results from these domains"),
  })
  .strict()
  .refine((input) => !(input.allowed_domains?.length && input.blocked_domains?.length), {
    message: "allowed_domains and blocked_domains cannot both be specified",
    path: ["blocked_domains"],
  });
```

- [x] **Step 1.2: Add internal provider args type and normalizer**

In the same file, add:

```ts
export interface WebSearchProviderNativeArgs {
  allowedDomains?: string[];
  blockedDomains?: string[];
  maxUses?: number;
}

export function toWebSearchProviderNativeArgs(
  input: WebSearchInput,
  defaults: { maxUses: number },
): WebSearchProviderNativeArgs {
  return {
    allowedDomains: input.allowed_domains,
    blockedDomains: input.blocked_domains,
    maxUses: input.maxUses ?? defaults.maxUses,
  };
}
```

- [x] **Step 1.3: Make the public contract client-side**

Change `WEBSEARCH_TOOL_CONTRACT` to:

```ts
export const WEBSEARCH_TOOL_CONTRACT: ToolContractDeclaration = {
  capability: "web_search",
  executionMode: "client",
  inputSchema: WebSearchInputJsonSchema,
  outputSchema: WebSearchOutputJsonSchema,
  permission: {
    permission: "websearch",
    reason: "WebSearch performs read-only provider-native web searches through an internal model request",
    riskLevel: "low",
    sideEffectScope: "network",
    needsApproval: false,
    patternSources: ["toolName", "input", "network"],
    denyPriority: "beforeAsk",
  },
  resultBudget: {
    maxInlineBytes: 10_000,
    maxModelBytes: 20_000,
    strategy: "truncate",
    preview: {
      maxLines: 30,
      direction: "head",
    },
  },
  timeout: {
    defaultMs: 60_000,
    maxMs: 120_000,
    allowCallOverride: true,
  },
  cancellation: {
    supported: true,
    cleanup: "bestEffort",
    userVisibleMessage: "WebSearch was cancelled",
  },
  trace: {
    required: true,
    propagateToAdapters: true,
    recordInput: "full",
    recordOutput: "summary",
  },
};
```

Do not include `providerNative` on `WEBSEARCH_TOOL_CONTRACT`.

- [x] **Step 1.4: Update handler args mapping**

In `apps/pixcode-cli/packages/core/src/tool/handlers/websearch.ts`, import `toWebSearchProviderNativeArgs` and change the provider-native contract args:

```ts
providerNative: {
  ...WEBSEARCH_PROVIDER_NATIVE_SPEC,
  args: toWebSearchProviderNativeArgs(input, {
    maxUses: DEFAULT_MAX_USES,
  }),
},
```

- [x] **Step 1.5: Update input references**

Replace handler reads:

```ts
input.allowedDomains
input.blockedDomains
```

with:

```ts
input.allowed_domains
input.blocked_domains
```

The handler should still pass provider-native camelCase args to the adapter through `toWebSearchProviderNativeArgs(...)`.

- [x] **Step 1.6: Run contract tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/websearch.test.ts
```

Expected: schema tests pass; registry/projection tests still fail until Phase 2.

## Phase 2: Registry and Runtime Projection Cutover

**Files:**
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/index.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/internal.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/config.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/websearch-support.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/websearch.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/main-tool-pool.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`

- [x] **Step 2.1: Register the client tool**

In `handlers/index.ts` add:

```ts
import { webSearchToolEntry } from "./websearch.js";
```

and include it in `builtInTools` after `webFetchToolEntry`:

```ts
webFetchToolEntry,
webSearchToolEntry,
todoReadToolEntry,
```

- [x] **Step 2.2: Normalize legacy allowlist alias**

In `agent-runtime.ts`, add:

```ts
function normalizeBuiltInToolAllowlist(
  allowlist: readonly string[] | undefined,
): readonly string[] | undefined {
  return allowlist?.map((toolName) => (toolName === "web_search" ? "WebSearch" : toolName));
}
```

Then call it in `resolveBuiltInToolAllowlist(...)`:

```ts
const normalizedAllowlist = normalizeBuiltInToolAllowlist(config.toolAllowlist);

if (config.toolset !== "explore") {
  return normalizedAllowlist;
}

if (!normalizedAllowlist) {
  return EXPLORE_AGENT_ALLOWED_TOOLS;
}

return normalizedAllowlist.filter((toolName) => EXPLORE_AGENT_ALLOWED_TOOL_SET.has(toolName));
```

- [x] **Step 2.3: Store modelConnectionPort on runtime**

In `agent-runtime.ts`, add a private field:

```ts
private modelConnectionPort?: ModelConnectionPort;
```

Set it in the constructor before creating the executor:

```ts
this.modelConnectionPort =
  deps.modelConnectionPort ?? (deps.modelAdapter as ModelConnectionPort | undefined);
```

Pass `this.modelConnectionPort` into `createToolExecutor(...)`:

```ts
modelConnectionPort: this.modelConnectionPort,
```

In `runtime/internal.ts`, import `ModelConnectionPort` and add:

```ts
modelConnectionPort?: ModelConnectionPort;
```

- [x] **Step 2.4: Export a provider support predicate**

In `websearch-support.ts`, export:

```ts
export function supportsProviderNativeWebSearch(
  connection: Pick<ModelConnectionInfo, "baseURL" | "providerKind">,
): boolean {
  return (
    connection.providerKind === "anthropic" &&
    isWebSearchCapableBaseURL(connection.baseURL)
  );
}
```

Then simplify `assertProviderSupportsWebSearch(...)`:

```ts
if (!supportsProviderNativeWebSearch(connection)) {
  throw createCoreError(
    CoreErrorType.ConfigurationError,
    "Current provider/model does not support native WebSearch",
    { context: { toolCallId, toolName: WEBSEARCH_TOOL_NAME }, recoverable: true },
  );
}
```

- [x] **Step 2.5: Remove direct provider-native append**

In `runtime/methods/config.ts`, remove:

```ts
WEBSEARCH_PROVIDER_NATIVE_SPEC
WEBSEARCH_TOOL_CONTRACT
WEBSEARCH_PUBLIC_TOOL_NAME
WEBSEARCH_PROVIDER_TOOL_NAME
withRuntimeProviderNativeTools(...)
shouldExposeProviderNativeWebSearch(...)
createProviderNativeWebSearchContract(...)
```

Replace `getTools()` with registry contracts plus capability filter:

```ts
export function getTools(this: AgentRuntimeInternal): ModelToolContract[] {
  if (this.cachedTools === null) {
    this.cachedTools = filterRuntimeVisibleTools.call(this, this.registry.toContracts());
  }
  return this.cachedTools;
}
```

Add:

```ts
function filterRuntimeVisibleTools(
  this: AgentRuntimeInternal,
  tools: ModelToolContract[],
): ModelToolContract[] {
  return tools.filter((tool) => {
    if (tool.name !== "WebSearch") return true;
    return shouldExposeWebSearch.call(this);
  });
}

function shouldExposeWebSearch(this: AgentRuntimeInternal): boolean {
  if (!this.modelConnectionPort) return true;
  try {
    const connection = this.modelConnectionPort.resolveConnection(this.defaultModelRef);
    return supportsProviderNativeWebSearch(connection);
  } catch {
    return true;
  }
}
```

Import `supportsProviderNativeWebSearch` from `../../tool/handlers/websearch-support.js`.

- [x] **Step 2.6: Update main/explore expectations**

In `main-tool-pool.test.ts`, change:

```ts
expect(toolNames).toContain("web_search");
expect(toolNames).not.toContain("WebSearch");
```

to:

```ts
expect(toolNames).toContain("WebSearch");
expect(toolNames).not.toContain("web_search");
```

In `subagent-explore.test.ts`, change expected child tools from:

```ts
"web_search",
```

to:

```ts
"WebSearch",
```

- [x] **Step 2.7: Run runtime projection tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/websearch.test.ts tests/main-tool-pool.test.ts tests/subagent-explore.test.ts
```

Expected: registry/projection tests pass; handler result formatting tests may still fail until Phase 3.

## Phase 3: Handler Result Formatting and Nested Usage

**Files:**
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/websearch.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/websearch-results.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/websearch.test.ts`
- Modify: `apps/pixcode-cli/packages/adapters/tests/runner.test.ts`

- [x] **Step 3.1: Ensure inner request is side-request only**

Confirm `websearch.ts` handler request keeps this exact shape:

```ts
const result = await modelPort.generateText({
  model: {
    ...modelRef,
    role: modelRef.role ?? ModelRole.Main,
  },
  messages: [
    {
      role: "system",
      content: "You are an assistant for performing a web search tool use.",
    },
    {
      role: "user",
      content: `Perform a web search for the query: ${input.query}`,
    },
  ],
  tools: [createProviderNativeWebSearchContract(input)],
  // The account provider's Anthropic-compatible endpoint will reject named forced web_search tool_choice (1210).
  // Keep automatic selection here, relying on single tool requests and prompts to trigger provider-native searches.
  maxOutputTokens: 4096,
  abortSignal: context.abortSignal,
  metadata: {
    traceId: context.traceId,
    sessionId: context.sessionId,
    turnId: context.turnId,
    toolCallId: context.toolCallId,
    toolName: WEBSEARCH_TOOL_NAME,
    querySource: "web_search_tool",
  },
  statusSink: createToolModelStatusSink(context),
  traceContext: webSearchTraceFromContext(context),
});
```

- [x] **Step 3.2: Tighten model-visible result reminder**

In `websearch-results.ts`, change the final reminder to:

```ts
lines.push(
  "",
  "REMINDER: You MUST include the sources above in your response to the user using markdown hyperlinks.",
);
```

- [x] **Step 3.3: Preserve typed web_search_tool_result hits**

Extend `collectResults(...)` so it handles typed wrapper objects:

```ts
if (Array.isArray(value.content)) {
  return value.content.flatMap((item) => collectResults(item));
}
```

Keep existing direct `url` extraction so both Anthropic provider typed results and OpenAI provider source-like results work.

- [x] **Step 3.4: Add formatter test**

In `websearch.test.ts`, add:

```ts
it("formats WebSearch tool results with markdown sources reminder", () => {
  const text = webSearchToolEntry.formatModelContent?.({
    query: "latest pixcode",
    results: [{ title: "Example", url: "https://example.com" }],
    sources: [],
    durationMs: 10,
    webSearchRequests: 1,
    modelUsage: {
      inputTokens: 5,
      outputTokens: 7,
      totalTokens: 12,
      serverToolUse: { webSearchRequests: 1 },
    },
  });

  expect(String(text)).toContain('Web search results for query: "latest pixcode"');
  expect(String(text)).toContain("- [Example](https://example.com)");
  expect(String(text)).toContain("markdown hyperlinks");
});
```

- [x] **Step 3.5: Run handler tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/websearch.test.ts
pnpm --filter @pixcode/adapters exec vitest run tests/runner.test.ts
```

Expected: WebSearch handler side request, formatter, providerExecuted normalization, and nested usage extraction pass.

## Phase 4: Permission, Scheduler, Hooks, and Lifecycle

**Files:**
- Modify: `apps/pixcode-cli/packages/core/src/tool/scheduler.ts`
- Modify: `apps/pixcode-cli/packages/core/src/permission/service.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/scheduler.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/websearch.test.ts`

- [x] **Step 4.1: Add WebSearch to read-only scheduler set**

In `scheduler.ts`, change:

```ts
export const READ_ONLY_TOOLS = new Set([
  "Read",
  "Glob",
  "Grep",
  "WebSearch",
  "WebFetch",
  "TodoRead",
  "TodoWrite",
  "AskUserQuestion",
  "Agent",
  "Skill",
]);
```

- [x] **Step 4.2: Add WebSearch to permission read-only set**

In `permission/service.ts`, change `isReadOnlyTool(...)` to include:

```ts
"WebSearch",
```

Remove the old Chinese temporary-debug comments that said WebSearch does not enter local scheduling.

- [x] **Step 4.3: Add lifecycle assertions**

In `websearch.test.ts`, extend the handler side request test after `executeTurn(...)`:

```ts
const storedEvents = await eventStore.getEvents(sessionId);
expect(
  storedEvents.some(
    (event: any) =>
      event.type === SessionEventType.ToolCallResult &&
      event.payload?.toolName === "WebSearch",
  ),
).toBe(true);
```

- [x] **Step 4.4: Run lifecycle tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/websearch.test.ts tests/scheduler.test.ts
```

Expected: `WebSearch` is treated as read-only/concurrent safe and produces ordinary tool lifecycle events.

## Phase 5: Adapter Semantics and Prompt Trajectory

**Files:**
- Modify: `apps/pixcode-cli/packages/adapters/tests/websearch.test.ts`
- Modify: `apps/pixcode-cli/packages/adapters/tests/runner.test.ts`
- Modify: `apps/pixcode-cli/tools/prompt-trajectory/testcases/p12-tool-surface/main-and-explore/expect.json`
- Create: `apps/pixcode-cli/tools/prompt-trajectory/testcases/websearch-client-tool/fixture.json`
- Create: `apps/pixcode-cli/tools/prompt-trajectory/testcases/websearch-client-tool/expect.json`

- [x] **Step 5.1: Rename adapter test helper to internal native contract**

In `adapters/tests/websearch.test.ts`, change helper contract name to `web_search`:

```ts
function createInternalWebSearchContract(args?: Record<string, unknown>): ModelToolContract {
  return {
    name: "web_search",
    capability: "web_search",
    description: "Provider-native web search used internally by WebSearch",
    executionMode: "providerNative",
    inputSchema: WEBSEARCH_TOOL_CONTRACT.inputSchema,
    outputSchema: WEBSEARCH_TOOL_CONTRACT.outputSchema,
    providerNative: {
      ...WEBSEARCH_PROVIDER_NATIVE_SPEC,
      args,
    },
  };
}
```

Then update provider-native expectations from `tools?.WebSearch` to:

```ts
expect(tools?.web_search).toMatchObject({
  id: "anthropic.web_search_20260209",
  type: "provider",
});
```

Keep the existing public client tool test:

```ts
expect(tools?.WebSearch).not.toMatchObject({
  id: "anthropic.web_search_20260209",
  type: "provider",
});
```

- [x] **Step 5.2: Update runner native request tests**

In `runner.test.ts`, keep tests that verify provider request bodies can contain private `web_search`, but rename descriptions to say internal native request:

```ts
it("keeps internal web_search for allowlisted Anthropic-compatible side requests", async () => {
  ...
});
```

- [x] **Step 5.3: Update P-12 expect file**

In `p12-tool-surface/main-and-explore/expect.json`, change parent/explore expectations to no longer exclude `WebSearch` as out of scope. Expected final shape:

```json
{
  "expected": {
    "parentTools": {
      "contains": ["Agent", "WebSearch"],
      "doesNotContain": ["Glob", "Grep", "GoalRead", "web_search"]
    },
    "exploreChildTools": {
      "contains": ["Read", "Bash", "Glob", "Grep", "WebSearch"],
      "doesNotContain": ["Agent", "Skill", "Write", "Edit", "ApplyPatch", "GoalRead", "web_search"]
    }
  }
}
```

- [x] **Step 5.4: Add WebSearch client tool trajectory fixture**

Create `apps/pixcode-cli/tools/prompt-trajectory/testcases/websearch-client-tool/fixture.json`:

```json
{
  "name": "websearch-client-tool",
  "description": "WebSearch should be exposed as a public function tool in outer requests; provider-native web_search should only appear in the internal web_search_tool request.",
  "turns": [
    {
      "user": "Search the web for current PixCode WebSearch behavior and cite sources."
    }
  ],
  "runtime": {
    "mode": "build",
    "workingDirectory": "/tmp/pixcode-websearch-client-tool"
  }
}
```

Create `expect.json`:

```json
{
  "description": "Inspect derived request bodies. The main turn exposes WebSearch and not web_search. The internal web_search_tool request exposes only web_search.",
  "expected": {
    "mainTurnTools": {
      "contains": ["WebSearch"],
      "doesNotContain": ["web_search"]
    },
    "internalWebSearchTools": {
      "containsOnly": ["web_search"]
    }
  }
}
```

If prompt-trajectory cannot force a WebSearch tool call without live provider behavior, keep this testcase as a manual inspection fixture and rely on focused handler tests for the internal request.

- [x] **Step 5.5: Run adapter and trajectory checks**

Run:

```bash
pnpm --filter @pixcode/adapters exec vitest run tests/websearch.test.ts tests/runner.test.ts
pnpm --filter @pixcode/bootstrap^... build
pnpm --filter @pixcode/bootstrap build
pnpm --filter @pixcode/prompt-trajectory run:testcases -- --cases testcases/p12-tool-surface --out-root out/websearch-client-tool-p12
```

Expected:

- Adapter maps only provider-native internal `web_search` contracts to native helpers.
- Public `WebSearch` stays a regular function tool.
- P-12 trajectory parent/explore request bodies contain `WebSearch`, not `web_search`.

## Phase 6: Docs Sweep and Full Validation

**Files:**
- Modify: `apps/pixcode-cli/docs/design/v2/tool/README.md`
- Modify: `apps/pixcode-cli/docs/design/v2/model/http-proxy.md`
- Modify: `apps/pixcode-cli/docs/design/v2/compact/plan.md`
- Modify: `apps/pixcode-cli/docs/design/v2/loop/system-prompt-contract.md`
- Modify: `apps/pixcode-cli/docs/design/v2/loop/architecture.md`
- Modify: `apps/pixcode-cli/docs/design/v2/tui-network-status-panel.md`

- [x] **Step 6.1: Replace stale direct-provider-native wording**

Run:

```bash
rg -n "direct provider-native|Main request.*provider-native|provider-native `web_search`|Do not register local handler|Do not enter local scheduling|ToolExecutor does not perform search" apps/pixcode-cli/docs -g '*.md'
```

For every WebSearch hit, update wording to:

```markdown
WebSearch is a public client-side wrapper tool. Its handler sends an internal model request whose only provider-native tool is `web_search`.
```

Keep docs that describe generic provider-native behavior or adapter internals if they are not claiming main-turn direct exposure.

- [x] **Step 6.2: Run focused WebSearch suite**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run \
  tests/websearch.test.ts \
  tests/main-tool-pool.test.ts \
  tests/subagent-explore.test.ts \
  tests/scheduler.test.ts

pnpm --filter @pixcode/adapters exec vitest run \
  tests/websearch.test.ts \
  tests/runner.test.ts
```

Expected: PASS.

- [x] **Step 6.3: Run repo-required gates**

Run:

```bash
CI=true pnpm typecheck
CI=true pnpm lint
```

Expected:

- `pnpm lint` should exit 0. Existing warnings may remain if oxlint reports warnings without nonzero exit.
- `pnpm typecheck` may fail on the current baseline `@pixcode/shared` export/type errors unrelated to WebSearch. If it fails, capture the first 20 error lines and confirm none reference files touched by this WebSearch implementation.

- [x] **Step 6.4: Manual runtime check**

Status: current environment did not run a live external-provider smoke test because no
throwaway native-search provider credentials were configured for this review pass. The
runtime-equivalent check was completed with focused runtime tests plus prompt-trajectory
recordings:

- `packages/core/tests/websearch.test.ts` covers `ToolCallStarted` /
  `ToolCallResult`, `querySource: "web_search_tool"`, automatic internal
  tool choice, provider-native args, and nested `serverToolUse.webSearchRequests`.
- Local P-12 outer request record `test20260608-213225` (not stored in the library)
  confirms outer main/Explore request bodies expose `WebSearch` and not
  `web_search`.
- A local internal request record `final3` (not committed) confirms the
  internal `web_search_tool` request exposes only `web_search` and the final
  outer request receives a formatted `WebSearch` tool result.

If a disposable real provider key is available, rerun this as a final smoke check with
a provider that supports native web search and confirm:

1. Main model request `tools[]` includes `WebSearch`.
2. Main model request `tools[]` does not include `web_search`.
3. Tool lifecycle shows `WebSearch` pending/running/completed.
4. Internal request metadata has `querySource: "web_search_tool"`.
5. Internal request `tools[]` contains only `web_search`.
6. Final answer cites links from WebSearch tool result.
7. Nested usage records `serverToolUse.webSearchRequests`.

## Final Acceptance Criteria

- Public provider-visible main/explore tool name is `WebSearch`.
- Private provider-native `web_search` never appears in outer main/explore `tools[]`.
- Handler internal request uses only provider-native `web_search` and does not set `toolChoice`.
- Public schema is `query`, `allowed_domains`, `blocked_domains`, `maxUses`.
- `allowedDomains`, `blockedDomains`, `searchContextSize`, `numResults`, `safeSearch` are not public provider-visible fields.
- Adapter provider-native mapping still works for internal requests.
- `WebSearch` is read-only, concurrent safe, low-risk, no approval by default.
- `WebSearch` triggers normal ToolExecutor lifecycle and tool result replay.
- Result text includes sources and markdown hyperlink reminder.
- No code path restores account provider REST search or HTML fallback.
- Docs no longer describe WebSearch as direct main-turn provider-native exposure.
- No automatic commit has been made.
