# Context composition (Context Composition)

> Status: P1 Section 1 has been implemented (CLI generation, preview, protocol, App side interface). See [Extension Process](../../../../../../docs/plugins/extension-host.md) for the general design.
> Baseline: staging `2015563fc3`, recheck according to the code when implemented, the differences have been improved this article.

## 1. Goal

Let the consumer outside the App (the first one is the extension plug-in) read "how much each part accounts for in the current model request."

- Only give the category, item name and size, not the text.
- Give a preview of the first request before sending it (draft). Rehearsal has no side effects.
- Notify when there is a change. The notification only carries the revision number, and the consumer can pull it on demand.

## 2. Current situation (facts before implementation)

- Before each model request, the runtime is already calculating a decomposition: `buildContextUsageSnapshot` (`packages/core/src/runtime/methods/context-usage.ts:119-253`), calling point `model.ts:147-149`. Divided into 7 categories, each category has `chars`, `tokens`, `tokenMethod` and details.
- This decomposition has two exits:
  - debug log `context_usage_snapshot` (`context-usage.ts:45-57`). It is not a stable API by definition of [debug-observability](../debug-observability.md).
  - Dimensionality reduction to `{source, chars}`, issued as `ModelComplete.contextUsageBreakdown`, only requested in the main round (`turn-model-step.ts:749-751`). App uses it to draw the segmented bar of the input box usage ring ([segmented bar spec](../../../../../../docs/superpowers/specs/2026-06-11-context-usage-breakdown-bar.md)).
- The donut format's `source` is a strict enum, with 7 values ​​(`packages/shared/src/pixcode-protocol-legacy-types.ts:499-514`).
- No context preview API.

### 2.1 Gaps in existing decomposition

| gap                                                                                                                                                         | Location                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| User messages starting with `<system-reminder>` are excluded from messages, environment, agent listing, ToolSearch announcements, todo and other reminders are omitted; under MCS, reminders become system messages, which are also omitted | `context-usage.ts:147-155` |
| `deferLoading` tools are still counted according to the full schema | Tool classification office |
| The `app__` tool is counted as a built-in tool because only the `mcp__` prefix is ​​recognized | `runtime/helpers/tool-result.ts:144-157` |
| compact summary has no separate category and is grouped in messages | `compactBoundary` messages of `compact-active.ts:624-627` |
| Skills and instructions are estimated by builder sections, without reading the actual attachment text | `context-usage.ts:134-140` |

Source information is available: `buildProviderRequestMessages` returns `sourceEntries` with the same index as messages (`runtime/helpers/provider-request-messages.ts:33-43,106-113`), `metadata.source` can distinguish between reminder sources, real user input and `compactBoundary` (`agent/message-history.ts:63-96`). The system reminder projected by MCS, `sourceEntries` points back to the original attachment; the system message prefixed by context has no metadata and relies on `latestContextBuildResult.sections` for attribution.

## 3. Design

### 3.1 One decomposition, two exits

`buildContextUsageSnapshot` calls the classification pure function `classifyContextComposition` instead, without building a second set. It produces **fine categories**; the coarse categories required by the ring are projected from the fine categories by the pure function `projectContextCompositionToUsageSources`. There is only one calculation.

| Thin category id | Content | Source | Coarse category projected onto the donut |
| ----------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `system_prompt` | System prompt word | sections: `system` injection, source is not `skills`/`tools` | `system_prompt` |
| `meta_user_context` | Directive (AGENTS.md, memory index) | `context_prefix` The real text of the announcement in the request; the old version `<system-reminder>` prefix without metadata | `meta_user_context` |
| `skills` | Skills list | The actual text of all `skills_listing` announcements (initial and incremental) in the request | `skills` |
| `tool_prompt` | Tool description | sections: source `tools` | `tool_prompt` |
| `system_tool_schemas` | Built-in tool definitions | Request tools, not `mcp__`/`app__`, non-lazy loading | `system_tool_schemas` |
| `mcp_tool_schemas` | MCP tool definition | Request tools, `mcp__` prefix | `mcp_tool_schemas` |
| `app_tool_schemas` | Page tool definition (`app__` prefix) | Request tools, `app__` prefix | `system_tool_schemas` (consistent with before change) |
| `deferred_tool_schemas` | Delayed loading tools, only `{name, description}` | Request tools, `deferLoading: true` | `mcp__` prefix belongs to `mcp_tool_schemas`, and the rest belongs to `system_tool_schemas` |
| `reminders` | Other reminders (environment, model, date, Git, schema, subagent list, ToolSearch announcement, todo, etc.) | Messages from other known reminder sources in the request | `meta_user_context` |
| `compact_summary` | Compact summary | Messages with `metadata.compactBoundary` | `messages` |
| `messages` | Conversation messages | Other messages; the new round of notifications for `inputPresentation: "task_notification"` is also here | `messages` |

- Each message counts `chars` according to `JSON.stringify({role, content, toolCalls, toolCallId, toolName})`, and uses `estimateTokens` to estimate the token (the same caliber as the messages before the change). Tools are counted as full contract JSON; lazy loading tools are only counted as `{name, description}`.
- The existing 7 IDs will not be renamed. The enumeration in donut format remains unchanged, and the new category only appears in the query results of §3.3. Reason: The CLI version of the remote workspace can be different from the App; when adding values ​​to the strict enumeration, the old one will fail to parse.
- After the gap is repaired, the value of the circle will be more accurate (reminder will be counted as "other", and the instruction will be counted as real text), and the shape and enumeration will remain unchanged.
- Known limitations: When the model capability `foldRemindersIntoToolResults` is true, reminders following tool batches will be accompanied by tool messages, which are included in `messages`. `sourceEntries` only retains representative entries for the merged message and cannot be split anymore.
- The types of fine categories come from the shared line format (§3.2), and `runtime/types.ts` remains unchanged (the original design plans to expand `ContextUsageCategory.source`, and during implementation, the thick/fine types will be separated to avoid the 1048-line file from becoming larger).
- CLI new code is placed in `packages/core/src/runtime/context-composition/` (category, status, preview) and `packages/bootstrap/src/pixcode-protocol/context-composition/` (revision number and protocol processing). Both directories belong to the same managed module `context-composition` as the shared line format.

### 3.2 Line format

Put `packages/shared/src/pixcode-protocol-v4/context-composition/contract.ts` (managed module `context-composition`), zod schema is the only definition, exported by `@pixcode/shared/pixcode-protocol-v4`.

```ts
interface ContextComposition {
  sessionId: string;
  revision: number; // monotonically increasing per session, see §3.4
  phase: "request" | "draft-preview";
  measuredAt: number; // millisecond timestamp
  model: { providerId: string; modelId: string; contextWindow: number | null };
  tokenMethod: "estimated";
  estimatedTokens: number; //The sum of tokens in each category
  providerInputTokens?: number; // Only in phase=request: input tokens reported by the request service provider
  providerContextTokens?: number; // Only in phase=request: the same value as the input box usage ring (input + this time output)
  freeTokens: number | null; // max(0, contextWindow - estimatedTokens); null when contextWindow is unknown
  categories: Array<{
    id: ContextCompositionCategoryId; // Detailed categories in §3.1
    tokens: number;
    chars: number;
    items?: Array<{ name: string; tokens: number }>; // Sort by token in descending order, up to 50 items
  }>;
}
```

- Only give names and sizes: tool name, skill name, command file path, reminder source name, section name, message role. Do not provide message text, tool schema, or reminder text.
- Entry name can be up to 200 characters. 0 value categories are not returned.
- token is an estimated value (`estimateTokens` of `context/utils.ts:12-18`), `providerInputTokens` is used for comparison, take `getModelUsageInputWindowTokens(usage)`.
- `providerContextTokens` takes `getModelUsageContextTokens(usage)`, which uses the same function and the same usage as the V4 state `usage.contextWindow.usedTokens` (input box usage ring), so they are equal. It has more output tokens for this request than `providerInputTokens`: these tokens will enter the context of the next request. Use it when the consumer wants to align with the ring. Do not use input plus output and calculate it again.
- Compatible: The schema on the App side is strict. The new fields are optional; queries only come from the native workspace (`context.get` of the extension process, see `docs/plugins/extension-host.md` §16), the native CLI is the same build as the App, there will be no new CLI for old Apps. The CLI of the remote workspace can be newer than the App. In the future, when opening this query for the remote session, the capability bit must be added first.

### 3.3 Agreement

- Query: `v4/conversation/contextComposition`, parameters `{ sessionId, modelSelection? }` (strict), return `{ composition: ContextComposition | null }`.
  - Returns `null` if the session is not in memory, does not cold start or resume the session for queries (existing-only).
  - Returns `null` when the session has no model selection and no parameters are given.
  - The most recent request composition is valid (§3.4) and the model is the same as the `providerId`/`modelId` of the queried model: Return the composition of the request, `phase: "request"`. Thinking gear does not affect composition and does not participate in comparison.
  - Otherwise (draft, not yet sent, model just changed, request composition has been invalidated): Return the next request previewed according to the checked model, `phase: "draft-preview"`.
  - `modelSelection` is the complete model selection (including thinking gear); when omitted, the current model of the session is used. When the queried model does not exist in the provider registry, the error from the model factory is returned to the caller unchanged.
- Notification: `v4/conversation/contextCompositionChanged`, parameters `{ sessionId, revision }`. live-only, no snapshot.
- Old CLI returned method-not-found (-32601) when the method was not recognized. The app treats it as `null`, and the interface displays "The current version does not support it".
- `V4_METHODS.conversationContextComposition` / `V4_NOTIFICATIONS.conversationContextCompositionChanged` of `transport.ts`; `bootstrap/src/pixcode-protocol/server.ts` only adds one line of case, the logic is in `pixcode-protocol/context-composition/handler.ts`.

### 3.4 Change trigger and revision number

The only owner of the revision number is the bootstrap's `ContextCompositionRevisionTracker` (one copy per protocol server).

- Each session starts from 0 and increases monotonically within the CLI process; runtime rebuild (cold recovery) does not reset. After the CLI process is restarted, it starts over from 0. The consumer refreshes based on the notification and does not compare across processes.
- Query to read the revision number before measuring **. When there are changes during the measurement period, the later notification will have a larger revision number, and the consumer will discard the old result according to the revision number.
- The runtime calls the listener synchronously on the following events; the tracker uses `queueMicrotask` to combine multiple triggers in the same event loop of the same session into one "revision number plus one + one notification" without a timer.

| Event | Location | Request Composition |
| ------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| The decomposition of the main round request is calculated | `runModelTextRequest` of `model.ts` | is recorded as the latest request composition |
| The request is completed and the service provider usage arrives (newly added) | Same as above, before returning the result | Add `providerInputTokens` and `providerContextTokens` |
| compact completed | `compact-active.ts` after replacing history | void |
| Tool cache invalidation (MCP, page tool changes) | `invalidateToolCache` of `config.ts` | Invalidated |
| Context prefix reconstruction | `rebuildContextPrefix` of `context-refresh.ts` | Obsolete |
| Change model | `setModel` of `bootstrap/src/app/session-facade.ts` calls `runtime.markContextCompositionChanged()` | Obsolete |

"Voided": The composition of the next request after these events must be different, and returning the composition of the old request will be misleading, so the query is changed to a preview until the next main round request is decomposed. Prefixes are also rebuilt at the start of a round, so queries before the first request in each round are previews.

Fact: MCP's `list_changed` does not actively generate events between turns, it is only checked at the beginning of the turn (`mcp.ts:222-266`, `turn-loop.ts:94`). So MCP tool changes between rounds are not reflected until the next round. This version remains unchanged.

### 3.5 Draft preview

The runtime method `getContextComposition({ modelSelection?, traceContext? })` follows the following sequence when previewing is required, and simulates on the **copy** of entries:

1. `ensureContextInitialized(trace, model)` (`context.ts:43-100`)
2. `initializeMcp`
3. Create a new context builder according to the queried model and `build()`, `persistEnvInfo: false`, do not write back `contextBuilder`/`latestContextBuildResult`/history (do not adjust `rebuildContextPrefix`). The prefix is ​​replaced with the new result, followed by the conversation part of the history.
4. Use pure functions to simulate input attachments and pre-request announcements, in the same order as `turn-loop.ts`: environment, model, output style instructions → ToolSearch announcement (`buildToolSearchAnnouncement`) → subagent list (`collectRuntimeAgentListing`) → skills list (`collectSkillsListing`) → plan mode reminder (`buildRuntimeModeReminderBody`) → output style reminder → Command, Git, Date (`buildRequestAnnouncements`).
5. `prepareRuntimeProviderRequest` (contains `buildToolExposure`)
6. Use the same classification function in §3.1 to get the results

**DO NOT DO**:

- Do not adjust `persistAnnouncements`. Fact: It will fall out of the library, and calling it on draft will upgrade the session from deferred to immediate persistence (`v4-bridge.ts:1273-1320`, `server-operations.ts:3213-3216`).
- No history is written, no requests are sent, and no hooks are run.
- No IO detection: environment announcements use the history or startup snapshot (the warehouse attribute of cwd is not re-explored), Git announcements use the startup snapshot (without adjusting `resolveGitContext`, nor consuming `sessionStartGitPrefetch`), and do not read the reply language from the Host (the preview does not count one pending `language` announcement).
- Do not simulate reminders that require IO or consume one-time status: todo reminder (read todo), plan mode exit reminder, silent turn reminder (only in non-first step), Memory update (take out and consume).

**Acceptable side effects**: `ensureContextInitialized` will start the MCP connection, create the memory and gen-ui directories, and install the context prefix (`context.ts:81,89,97,195`) in the memory. There is precedent: the skill panel also follows this path (`skill-reference-catalog.ts:21-24`). This would have happened when the draft was first sent and would not have been missed.

### 3.6 App side

`IPixCodeAgentService` (`packages/services/src/pixcode-agent/pixcodeAgent.ts`) adds two optional methods, implemented in `contextCompositionClient.ts`, `pixcodeAgentService.ts` only does wiring:

```ts
getContextComposition?(
  params: PixCodeAgentContextCompositionParams, // { workspacePath, workspaceIdentity?, remoteSessionId?, sessionId, modelSelection? }
): Promise<ContextComposition | null>;
onDynamicContextCompositionChanged?(
  target: PixCodeAgentWorkspaceTarget,
): Event<ContextCompositionChangedEvent>; // { sessionId, revision }
```

- `getContextComposition` is existing-only: returns `null` when the workspace does not have a running CLI, does not start the CLI for the query. When the CLI returns method-not-found, it returns `null` and does not throw an error. Other errors are thrown as usual.
- Notifications are routed to the workspace based on `sessionId`; if the parameters are invalid, they are discarded and debug logs are recorded.
- Only serve the local workspace. The remote workspace does not connect to the extended data pump (determined by the Window Host in paragraph 2).

## 4. Test (write the test first and then implement it)

| #   | content                                                                                                                | test file                                                                                                                    |
| --- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 1 | Categories: Reminders (including MCS system reminders), `app__` tools, lazy loading tools, compact summary, instructions and skills real text each fall into the correct detailed category | `packages/core/tests/context-composition/classifier.test.ts` |
| 2 | Projection: The coarse category has only 7 existing values, and each fine category is projected to the coarse category in the §3.1 table | Same as above |
| 3 | There are no side effects in the preview: the session before and after the call is still a draft (not persisted), the number of dialogue history entries remains unchanged, and there is no announcement of dropout | `packages/core/tests/context-composition/runtime.test.ts` |
| 4 | Revision number: Each §3.4 event triggers the listener; if it is triggered multiple times in the same round, only one notification will be sent, and the revision number will only increase by one | Same as above + `packages/bootstrap/tests/context-composition/tracker.test.ts` |
| 5 | Query: The model is the same and returns `request`; after changing the model, it returns `draft-preview`; the session is not in memory and returns `null` | `packages/core/tests/context-composition/runtime.test.ts` + `packages/bootstrap/tests/context-composition/protocol.test.ts` |
| 6 | Upper limit of entries: if there are more than 50 entries, only the first 50 will be taken; entry names are truncated to 200 characters | `packages/core/tests/context-composition/classifier.test.ts` |

Protocol layer integration: `packages/bootstrap/tests/context-composition/protocol.test.ts` Really use `PixCodeProtocolAgentServer`, create a draft session → call `v4/conversation/contextComposition` → get `draft-preview`, the system prompt word and built-in tool are not 0 → assert that the session is still a draft (`record.persistence === "deferred"`, no session rows are stored).
