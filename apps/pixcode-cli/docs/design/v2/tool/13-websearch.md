# WebSearch Client Wrapper Tool

## in conclusion

`WebSearch` is a normal client-side tool visible to the main model. Model call `WebSearch`
After that, PixCode initiates a query containing only provider-native `web_search` inside the tool handler.
model request. After the internal request returns, PixCode formats links/sources as
Ordinary tool result is fed back to the main model to continue generating the final answer.

Main model requests must not directly expose provider-native `web_search`.

## Design goals

1. The provider-visible tool name of the main loop is `WebSearch`, and the execution mode is `client`.
2. `WebSearch` must enter `ToolExecutor`, permission, scheduler, hooks, events,
   resultBudget, tool result history and replay life cycle.
3. provider-native `web_search` is only allowed to appear inside the `WebSearch` handler initiated
   side request and projected into provider SDK helper by adapter.
4. public input schema maintains core fields: `query`, `allowed_domains`,
   `blocked_domains`; while retaining the current Anthropic provider-native `web_search`
   The `maxUses` optional parameter field of actual consumption. `searchContextSize`, `numResults`,
   `safeSearch` is not visible to the main model.
5. Not supported native web search of provider/model Not exposed to the main model by default `WebSearch`;
   If the runtime cannot resolve the provider capability, `WebSearch` is not exposed either.
6. The handler output must extract the sources/results/usage returned by the provider and use ordinary tool result
   The master model is reminded to use markdown links to cite sources in the final answer.

## Public Tool Contract

The contract seen by the main model:

| field | value |
| --- | --- |
| `name` | `WebSearch` |
| `capability` | `web_search` |
| `executionMode` | `client` |
| `providerNative` | does not exist |
| `readOnly` | `true` |
| `concurrentSafe` | `true` |
| `sideEffectScope` | `network` |
| `needsApproval` | `false` |

public input:

| Field | Description |
| --- | --- |
| `query` | The natural language query to search for |
| `allowed_domains` | Optional, only results for these domains are allowed |
| `blocked_domains` | Optional, exclude results for these domains |
| `maxUses` | Optional, internal provider-native search limit, default `8` |

`allowed_domains` and `blocked_domains` cannot be passed in at the same time: when both arrays are non-empty, `validateInput` comes before PreToolUse Hook and permissions
Returning `errorCode=2`, the model received `<tool_use_error>Error: Cannot specify both allowed_domains and blocked_domains in the same request</tool_use_error>`.
This check is not written into the runtime schema, otherwise InputValidationError (root directory `docs/model-tool-call-validation.md`) will be returned first.
The rewritten input from the hook no longer passes through `validateInput`, and the same check is used at the beginning of the handler to reject it again.
Reason for repair: It turns out that only the refine of the runtime schema expresses this rule. The handler does not parse the input, and the request is handed over to the provider as it is, and no error is reported locally.
domain only accepts hostname, not protocol, path or wildcard.

The model visible description is fixed text. Month one line writing
`The current month is (provided in the conversation below)`, the real month is not written: the model retrieves the
The current date gets the month. Writing a real month in the description will cause the tools section to change once a month, and the cache prefix for the entire request will be invalidated.

## Internal Provider-Native Request

The `WebSearch` handler is responsible for converting public input into internal provider-native args:

| public fields | internal provider-native args |
| --- | --- |
| `allowed_domains` | `allowedDomains` |
| `blocked_domains` | `blockedDomains` |
| `maxUses` | `maxUses`, defaults to `8` if not passed |

Internal request fixed:

- system message: `You are an assistant for performing a web search tool use.`
- user message: `Perform a web search for the query: <query>`
- tools: only contains `web_search`
- toolChoice: Not set. The account provider's Anthropic-compatible endpoint rejects named forced
  `web_search` tool choice (1210); currently relies on a single tool request and prompt to trigger provider-native searches.
- metadata.querySource: `web_search_tool`

## Provider mapping

core does not import `@ai-sdk/anthropic` or `@ai-sdk/openai`. adapter is the only
Where provider-native contract is converted into SDK provider tool.

### Anthropic-compatible

Internally `web_search` uses `anthropic.tools.webSearch_20260209()` and is used internally by the AI ​​SDK
Generated in request:

```json
{
  "type": "web_search_20260209",
  "name": "web_search"
}
```

Support conditions:

- provider kind is `anthropic`.
- resolved baseURL host is `account-provider.cn`, `z.ai`, `deepseek.com` or their subdomains.
- Anthropic-compatible providers that miss the allowlist do not project provider-native search.

### OpenAI

`openai.web_search` is not currently projected, even if the baseURL host hits the WebSearch allowlist
`WebSearch`. WebSearch gate must satisfy both `providerKind === "anthropic"` and baseURL
host allowlist.

### Other Providers

`openai-compatible`, `gateway`, `custom` currently do not project the WebSearch provider-native tool.
Do not downgrade it to a normal function tool and do not restore the old account provider Web Search REST API or
DuckDuckGo HTML fallback.

## Registration, permissions and execution

- `WebSearch` is registered into `builtInTools`, and both the default main agent and Explore agent can be configured according to their respective
  tool pool/allowlist exposes it.
- `web_search` only maps to `WebSearch` as a legacy allowlist alias; must not appear in the main request
  `tools[].name`.
- Provider capability gate prioritizes filtering `WebSearch` in runtime projection; handler's
  `assertProviderSupportsWebSearch` is the second line of defense.
- capability gate is determined by provider kind and resolved baseURL; only `anthropic`
  It is exposed only when the baseURL host is `account-provider.cn`, `z.ai`, `deepseek.com` or its subdomain.
- `WebSearch` enters the local `ToolExecutor` and triggers the normal tool lifecycle:
  `ToolCallScheduled`, `ToolCallStarted`, `ToolCallResult`, permission, hook,
  scheduler, resultBudget and session history.
- The network status of the internal provider-native request continues to be forwarded through the tool context as
  `ModelNetworkStatus` event.

### Search budget for dynamic workflow subagents (2026-11-02)

- tool context can take `webSearchBudget` (`WorkflowWebSearchBudgetPort`). Only dynamic workflow subagent
  The runtime injects it; the main session, `Agent` subagent, and legacy `Workflow` subagent do not have this port, so there is no upper limit.
- The handler calls `charge()` after verifying model capabilities and before making internal requests. When the port returns to `exhausted`, the handler
  No request is sent, and `ToolHandlerFailure` (`WEB_SEARCH_BUDGET_EXHAUSTED_ERROR_CODE`) is returned. The copywriter takes the port given by
  `message`: The search budget for this task has been exhausted. Do not adjust WebSearch again. Use existing information to complete the task, and indicate in the results that the search was truncated.
- The count, upper limit and reset belong to the driver: each ask defaults to 128 times, persona's `budget.webSearch` can be changed to
  0–1024; nudge and repair rounds share the same count, and the next ask is reset to zero. See the contract
  `packages/dynamic-workflow/docs/execution-engine.md` "Search budget" and root directory
  `docs/dynamic-workflow/authoring.md` "A subagent's search budget".
- The tool schema, description, permissions and tools section bytes remain unchanged; rejected calls will still generate tool lifecycle events as usual,
  `tool_usage` is recorded as error.

## Delete and migrate

Delete or not restore:

- The main request directly appends the provider-native `web_search` contract.
- Old account provider Web Search adapter tool.
- DuckDuckGo HTML fallback.
- `searchContextSize` / `numResults` / `safeSearch` fields.
- `allowedDomains`, `blockedDomains` legacy camelCase domain in public schema
  field.

reserve:

- `WEBSEARCH_PROVIDER_NATIVE_SPEC` as internal request adapter mapping basis.
- provider-native helper mapping in `packages/adapters/src/model/tool-transform.ts`.
- `ModelUsage.serverToolUse.webSearchRequests` aggregates provider usage and serves as nested usage
  Counts towards main turn.

## Testing requirements

Core:

- public JSON Schema exposes `query`, `allowed_domains`, `blocked_domains`,
  `maxUses`, but does not expose `allowedDomains`, `blockedDomains`, `searchContextSize`,
  `numResults` or `safeSearch`.
- `registerBuiltInTools()` registers `WebSearch`, not `web_search`.
- `tools[]` of main runtime and Explore child request include `WebSearch` but not
  `web_search`.
- `toolAllowlist: ["web_search"]` can expose `WebSearch` as a compatible alias.
- The internal request initiated by the handler only contains provider-native `web_search` and is not set
  `toolChoice`.
- `WebSearch` as a read-only concurrency safety tool into permission, scheduler and lifecycle events.

Adapters:

- Only the internal provider-native `web_search` contract will be mapped to
  `anthropic.web_search_20260209`.
- Only Anthropic provider kind and baseURL host hits `account-provider.cn`, `z.ai`,
  `deepseek.com` allowlist time projection; official OpenAI, MiniMax, any custom/gateway provider
  Does not expose WebSearch.
- public client-side `WebSearch` remains the normal function tool.

Trajectory:

- Only `WebSearch` appears in the main request request body.
- Only `web_search` appears in the request body of internal `metadata.querySource === "web_search_tool"`.
- The current prompt-trajectory mock proxy will affect the runtime provider capability injection; it will be restored later.
  In the WebSearch trajectory testcase, the harness needs to explicitly provide the allowlisted Anthropic baseURL.

return:

- `CI=true pnpm typecheck`
- `CI=true pnpm lint`
- focused core/adapters vitest
- prompt-trajectory P-12 testcase; WebSearch testcase needs to fill in the harness capability baseURL first

## Residual risk

- Currently streaming progress is not implemented; internal request uses `generateText`, which only guarantees
  request shape, tool lifecycle and tool result comply with this contract.
- The exposure of citations, sources, and providerExecuted tool results by different providers is not completely consistent;
  The handler needs to be compatible with provider `sources`, typed tool result output and source-like
  result payload.
