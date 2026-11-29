# ToolSearch: enablement, persistence and cold recovery

Dynamic MCP: ordinary step fixed snapshot, real-time ToolSearch limited wait, MCP status (pending, needs-auth, failed) merged into the name delta. See [dynamic MCP spec](../../../../../../docs/mcp-async-tool-catalog-cache.md) for the complete contract.

## Module boundaries

`tool-discovery` registers the existing search schema, search control entry and request projection; continue to use the existing functions externally,
Executing side effects remains the responsibility of the tool executor. Discovery state comes from canonical history and does not add persistence or cross-request caching.
`tool-search-comparison` registers the offline trajectory comparison view separately, only derives the comparison copy, and cannot overwrite the original request.
Contract examples and tests for both verify history retention, name switching, and offline filtering scope.

## App Settings mode

General settings provide `toolSearchMode: auto | local | off`, the default is `off`.
`auto` determines Native/Local according to the actual Model of each request: Anthropic Messages + Coding Plan goes Native.
Other models that support tool call use Local; `local` is fixed to use Local and continues to use capability verification; `off` uses all tools.
App default value is only defined once in `DEFAULT_APP_TOOL_SEARCH_MODE` in `packages/shared`, setting schema,
It is read in both the Host preference response and the initial display of the settings page. The CLI four-value parameters and the default Off remain unchanged, and the independent CLI does not read App Settings.

The App default was changed to `auto` on 2026-11-05, and changed back to `off` on 2026-11-09. This default only enters unofficially released
v3.18.0 is built, so no migration is done; during the same period, TodoWrite/WebFetch/WebSearch/submit_result is changed to permanent
Changes reserved (see permanent list below). Changes to the default value do not overwrite any selections the user has saved.

Experimental description of persistent display at the bottom of tool search setting row: When the model supplier does not fully support native ToolSearch,
Using native mode may cause cache invalidation and increase token usage. The Chinese and English copywriting has the same meaning, and the bottom of the setting line is reused.
Description area and topic text styles. The default Off does not overwrite the user's saved Auto/Local selection and does not change the existing effective time.

```text
Settings -> Host SettingService / setting.json
  -> session/requestRuntimePreferences (runtime-materialization)
  -> Fixed runtimeConfig.toolSearch.mode when creating or cold restoring
  -> Existing request projection, tool execution and child agent inheritance
```

Setting modification only writes App settings and does not broadcast running policies. Existing runtime (including pre-created draft, hot resume)
Keep the original value; new and cold recovery read the latest value. The fork inherits the parent Runtime policy, and the child Agent inherits along the existing link.
Local, desktop-attached remote and mobile shared-host use the same set authoritative source of the host they belong to.
No additional RPCs, round-to-round reads, session mode persistence, or database migrations. The old host responds to the default field by Off.
The delivery boundaries for desktop continuous and mobile replayable remain unchanged.

Acceptance: three-value reading and writing and illegal value rejection; old settings/protocol default Off; new value/cold recovery reads new value, hot recovery remains unchanged;
Fork/sub-Agent inheritance; local/remote Host transparent transmission. Desktop E2E save and check final with real setup UI
provider wire: Off full amount, Auto's Coding Plan Native and ordinary provider Local, explicit Local
The search and packaging calls are successful, and after modification, the current session retains the original value, and cold recovery projects existing references according to the new value.

Verification (2026-09-23): macOS Electron TS11 passed, reported
`packages/desktop/.e2e-artifacts/desktop-e2e-20260923134550055-p73032-ec695c13f4b1f2a3/summary.md`.
229 App-related single tests, 23 Core regression items, and 13 CLI parameters passed; Bootstrap 109/111,
The two Cron denylist / Account Config failures are also reproduced in the original version of HEAD. Root and Bootstrap
typecheck, root lint, architecture check passed; CLI aggregation script lacks turbo, use package level check, existing max-lines
lint passes after the error is eliminated according to the previous agreement. The modified format check passed, `services/src/node.ts` only added one field,
Preserve existing format differences in the file. The real mobile phone, Windows/Linux and real remote workspace are not running; the remote Host has a single test,
The new E2E remains pending and has not been automatically converted to regular status.

## Local ToolSearch and three request projections

2026-10-21 Naming: Local mode exposes `LocalToolSearch` to the model, following the built-in tool PascalCase;
Native keeps `ToolSearch`, Off does not expose search control tools. Registry remains the same canonical
`ToolSearch` handler, `LocalToolSearch` is executed through the existing alias mechanism; permissions, Hooks, scope and persistence
Continue to use the original identity, do not modify the shared registry when switching modes, and do not add a second search status.

`LocalToolSearch` and `ToolSearch` share the same UI search cards, icons and Chinese and English copywriting, and cannot be expanded.
Hover titles uniformly use `ToolSearch`.
The original name of the model may be retained during parameter generation and after stopping, the UI must recognize both, independent of the execution phase
Canonical normalization just happens. Shared renderer covers desktop/mobile phone; TS14 controlled Local response usage
`LocalToolSearch` validates empty parameter stubs, completes, fails, and stops real desktop links when parameter streaming is generated.

Each request simultaneously projects tools, search call/result names, control tool references, and structured announcements in the current actual mode.
Local's packaging instructions, loading feedback and parameter error correction tips are all referenced to `LocalToolSearch`.
`ToolSearch` saved in old sessions and existing `LocalToolSearch` calls can be paired with projections between Native/Local;
Off Preserves historical call names and removes announcements/references. User text and non-search tool content do not undergo string replacement.
Discovery collections, compact checkpoints, and canonical history remain intact; model switching only affects the next new request,
Transport retries reuse prepared requests. New/cold recovery read settings, hot recovery retains the existing timing of runtime mode unchanged.

```text
Current Model / Runtime mode / canonical history
  -> Request projection at the same time
     Native: ToolSearch + native reference
     Local: LocalToolSearch + functions definition + DeferredToolCall
     Off: All tools, hidden search entrance and announcements
  -> tools/messages/execution context is sent as a package (no history written back)
```

Acceptance: Real execution of Local name; six-way mode switching, Auto model switching, old name history, call/result pairing,
Add/delete/restore notifications, duplicate searches, compact and SQLite cold recovery; Native and Off tool surfaces maintain original behavior.

The only entry to the CLI is `--toolsearch-mode auto|native|local|off`, remove `--enable-toolsearch` and
Old force value, aliases are not preserved. The default value for unpassed parameters is off, and all providers use the complete tool directory.
Explicit auto is selected according to the current actual Model: Coding Plan Anthropic uses native,
The rest of the Models that support normal tool calls use local. Explicit native/local will report an error before sending if it encounters unsupported capabilities.
CLI startup override supports prompt/target/TUI/resume/continue, which is inherited by sub-Agents and is not saved to session or user configuration.

Native maintains native references and discovered deferred schema; Local always sends resident tools, LocalToolSearch and
DeferredToolCall, ordinary search will not add the target schema to tools; the discovery checkpoint of successful compact will be the currently allowed
The original deferred tool is promoted to a normal tool in this context. Off sends the complete table of contents and hides search control tools.
Closes the search when no deferred tool or search control tool is available and logs the reason. ModelRequest.toolSearchEnabled
Only represents the Native protocol, beta/defer_loading/tool_reference is not sent because Local is turned on.

Local expands consecutive references at the actual result location from the same currently allowed Model tool directory:

```text
Reference A, Reference B -> <functions>
<function>{"description":"…","name":"A","parameters":{…}}</function>
<function>{"description":"…","name":"B","parameters":{…}}</function>
</functions>
```

Do not merge across results or intermediate text; preserve order and Hook text, do not output empty containers. Invalid references inherit the removal/placement rules.
The original history and state.metadata.modelContent still save the real reference and do not save the schema snapshot or repeatedly expand the body.
The final projection participates in token estimation, caching, and media processing; it does not truncate schema JSON and does not add schema reminders.
When the definition remains unchanged, new prefixes will be searched without changing the old prefix; actual changes in definitions/permissions/availability can change the projection.

The request preparation first scans the valid discovery collection, and then completes the Native/Local/Off reference projection in a shared loop;
Local no longer scans history separately after universal filtering. Unchanged entry/message/content reuses immutable references,
The corresponding results are only copied when the reference is deleted or expanded. Local schema encoding is only reused within the request as defined by the tool.
Different results maintain their own containers and order; the definition is re-read on the next request, without introducing cross-request caching or invalidation.
Announcement collection timing maintains the original contract with the isolated copy of the final provider render.

The input parameters of DeferredToolCall are strictly `{name: string, input: object}`, sharing the outer callID. Only accept current
Request allowed client-executed deferred tools; resident, alwaysLoad, control tools, and provider native tools
Not repostable. The resident target returns a common tool error and prompts direct call, without executing the target Hook/approval/handler.
Not searching does not enforce the ban, and ordinary direct calls maintain the existing rules. After packaging and unpacking, reuse the scheduling, verification, and
permissions,Hook, timeout, cancellation, background tasks, result format, media and turn-stop, run the second set without recursion executor.

```text
Original wrapper call -> public access -> target call with same callID + modelCallWrapper tag
                       -> Internal History / Normal Scheduling Execution / Target Event / SQLite
SQLite -> hydrate target call and result -> restore original packaging when requesting rendering -> Model
```

Internal calls and results use the target name uniformly, and the wrapping tag is only `modelCallWrapper: "DeferredToolCall"`.
The target part saves the strict literal in metadata starting from pending, and `tool` / `state.input` saves the original target
Names and inner parameters; resave, history copy, and branch recovery must be preserved. Execution parameters are isolated from history, Hook, approval and
The handler must not modify the historical raw input. Do not store package input repeatedly; delete the old modelToolCall format during the development stage.
No compatible reads or data migrations are preserved. If the access fails, only the packaging failure record will be saved.

Text for access failure (`errorCode` 1, executor packaged as `<tool_use_error>…</tool_use_error>`, starting from 2026-11-14; originally without label):

```text
DeferredToolCall is not available for this request.
Invalid DeferredToolCall input.
Tool not available in this request: <name>
Call <name> directly using its normal tool call; DeferredToolCall only accepts deferred tools.
```

When the packaged input parameter itself is not legal JSON, an unparsable JSON error (root directory `docs/model-tool-call-validation.md`) will be returned first, with the name
`DeferredToolCall`; returns InputValidationError when entering missing fields, both of which are determined before the above four sentences (except for the first sentence: this request does not provide
DeferredToolCall returns the first sentence first).
Request rendering restores wrapped calls and result names in existing traversals, stripping off internal tags; no new historical scans or callID caches are added.
Business judgments such as Todo directly use the internal target identity; microcompact uses sourceEntries classification and still uses the projected
Message estimation token. V4 finalizes the tool line with scheduled target events, and the late original stream must not overwrite the finalized input;
Desktop continuous and mobile replayable use the same target row and are not unpacked by each UI consumer.
The disconnection after the complete call may not be scheduled; V4 consumes tool_call_closed at this time, and it is in the same callID
When the tool line is still a DeferredToolCall, only the Core-confirmed target name and full input are used to complete the presentation identity.
No new tool lines, no reset status, no advance update of Todo/approval or execution status; normal lines, access failure, lack of input,
Other ledger states, expired turns, and child Agent mirroring events in the parent session do not participate in completion. Repeated events are not updated repeatedly.
The original model flow and Core scheduling timing remain unchanged, and no incremental JSON parsing or reverse inference permissions from display data are added.
App shared render unit hides the DeferredToolCall temporary line of inputStreaming; reuses the original tool after the target is confirmed
Card and display settings, parameter previews of direct tools and fail/stop display of wrapper calls are unchanged.
Tool name, input, inputText are delivered via the same full row upsert, and cold recovery is still reconstructed by the persistence target part.
No database table columns or migrations required. Native/Local/Off switch only modify requests
Projection, retain the original results, announcements and package calls, without forging direct calls. compact saves the discovery name,
Rebuild name announcement; Local promotes currently allowed tools with valid checkpoints, retains trailing references to continue projection, and does not synthesize search results.
Both the direct/embedded whitelists of Explore contain search control entries and retain the original target tool scope; custom scopes that lack control entries still close search according to existing rules.
Pure Continue does not refresh the announcement. Desktop continuous and mobile replayable maintain original delivery boundaries.

Acceptance covers multiple references and mixed text, six-way mode switching, scope/classification changes, direct and packaged execution comparison, concurrency/cancellation,
Real SQLite restart with fork/rewind/compact recovery of new runtime, final wire and stable prefix. Mock provider
Testing is not equal to real model capabilities or cache hit verification; no dedicated production entrance for testing is added.

### Boundary normalization verification (2026-09-23)

- First reproduce the loss of historical markers, repeated input placement, and product tool identity errors, and then modify the public boundaries. Directed regression has a total of 43 files and 678 passes, including real SQLite reopening, fork/rewind, parameter modification isolation, Todo reminder, microcompact and continuous/replayable projection.
- macOS Local CLI/PTY E2E 5/5, verification of wrapper debugging, successful execution, compact metadata, cold recovery and mode switching via real Anthropic/OpenAI HTTP requests; reporting `packages/desktop/.e2e-artifacts/desktop-e2e-20260923083224384-p82053-9fe19005d39623fa/summary.md`.
- Desktop default Off with cold recovery use case passed, reported `packages/desktop/.e2e-artifacts/desktop-e2e-20260923082900087-p78208-c6f3fa5bd67ce86b/summary.md`. This batch of Local initially failed: the new completed assertion found that the old good fixture used an unsupported activeForm; after correcting it to priority and adding the actual successful assertion, the above Local batch passed. The old "result-only" assertion cannot be used to prove that tool execution was successful.
- The root and CLI package typecheck and Desktop E2E typecheck passed; there were 0 violations in the architecture check. The CLI top-level script lacks turbo, so use the original package script instead; the full lint only has max-lines errors. There are no errors in the affected production directory after ignoring this rule according to the confirmed scope of this task.
- Not running Windows/Linux, mobile phone relay or Desktop Local package approval UI; mobile phone verification ends with protocol projection. The UI style, tool permissions, database structure or new test production interface have not been modified, and the pending use cases have not been corrected.

### Local first version verification record (before boundary normalization)

- Directed Core/Adapter/Bootstrap 40 files, 514/514; covers execution/approval/Hook/media/turn-stop, streaming interruption, Continue/compact, Memory/Explore, SQLite reopen/branch and final wire.
- CLI single test 188/190; both provider registry use cases also failed on HEAD original CLI source code. New mode parameters, default off, old parameters rejected and each entry pass assertion passed.
- macOS official WDIO merged batch: 9 spec, 34/34 (29 existing items + 5 new Local CLI/TUI items). Report: `packages/desktop/.e2e-artifacts/desktop-e2e-20260922160802850-p98628-e8d69b77464ad70e/summary.md`. The new spec remains pending, the fixture/manifest check has passed, and Docker access has not been added.
- Root and CLI typecheck passed; root lint had no errors; architecture check had 0 violations; format change and diff checks passed. CLI full lint still fails with the existing max-lines, and there is no error after excluding this rule in the affected production directory.
- The full CLI suite is not fully green: CUA lacks adjacent producer checkout, other provider/bootstrap/packaging and other use cases have failed or have not been completed, and baseline attribution has not been completed. Five non-ToolSearch failures in Core and the above two CLI failures have been reproduced in the HEAD source code; ToolSearch persistence timeout no longer occurs in directed reruns.
- Real third-party Anthropic/OpenAI attempts not getting responses due to configured API connection rejection (ECONNREFUSED); no evidence of real cache usage. Fixed tools/history prefix assertion not representing server-side cache hits.
- This round does not run Windows/Linux, mobile phone real relay or Desktop Local packaging approval UI; Desktop has no new mode settings, and the default Off tool card, recovery and switching E2E are already running. The protocol and continuous/replayable implementation are unchanged.

## Boundaries and Owners

Native mode uses the tool reference protocol. Default is off; see above for explicit auto/native/local selection rules.
Runtime uses the mode determined at startup, which is inherited by sub-Agents and does not write to the session; see above for the source of App settings and CLI coverage.
When there are no deferred and no pending services, or when necessary control tools are disabled, restore the full definition and record the reasons. The MCP interaction portal is started in the background; ToolSearch reads the directory in real time and waits for up to 5 seconds for the relevant pending service when there is no match or the select item is missing.
Does not implement OpenAI native references, auto:N or automatic patching of historical calls.

```mermaid
flowchart TD
  M[Current Model and startup coverage] --> P[Runtime request exposure decision]
  T[Scope Allow Tool] --> P
  H[real history and valid compact checkpoints] --> P
  P --> R[Supporting tools/messages/enable flag]
  P --> E[The same candidate directory is handed over to the executor]
  R --> A[Adapter encoding]
  E --> O[Submit and save the real results]
  O --> H
```

The Registry holds the complete tool, and the Runtime is solely responsible for request decisions. Candidates go through Model, visibility, allowlist/denylist,
Master-child scope filtering. Uncommitted/cancelled/discarded results do not become findings of fact. The request is rebuilt when the Model is changed, and the request during execution is not rewritten.

### Independent request preparation link

`prepareRuntimeProviderRequest` is the main/sub-Agent, Goal verifier, Memory Extraction/Dream and
Compact assembles a shared entry point for real requests. ToolSearch preparation is only executed once internally, and then the existing message projection is called;
The media capabilities, aggregation budget, and execution/retry processes of each entry remain independent.

```text
This time Model/Startup strategy/Full scope tool directory/Original entries
  -> ToolSearch: Enable judgment, discovery collection, schema and historical reference/announcement projection (no new announcements are generated)
  -> Message projection (retain the latest real user attribution, add verification/summary prompt as needed)
  -> Supporting request { messages, tools, toolSearchEnabled }
  -> Existing media strategy -> Adapter
```

- The caller must provide the complete candidate directory that has not been deferred; the old location is not prepared again.
  Registry only completes the metadata of candidate tools and does not expand permissions or scope.
- Message projection no longer guesses the ToolSearch state based on the Model or launch configuration; pure display/record/estimate projection does not perform search preparation.
- Goal uses the empty tool directory to automatically downgrade; Memory uses the directory at the time of scheduling (excluding ToolSearch), retaining the original
  model/starts overwriting boundaries and inherits prepared tools and enable flags in subsequent loops. Compact starts with the same tools as the main loop, see below.
- Explicit native/local interface capability verification is performed before sending; coverage is not diffused to auxiliary calls that do not originally inherit the flag.
- Prepare results that contain the search context used by the executor, do not generate or return new announcements, and do not write history, DB, or global state.
  Request projections for Compact/Memory/Goal are not written back to Main.
- The session capability tag (`x-pixcode-session-features`) used for statistics has two recording points, and the preparation process itself remains unchanged:
  - Mode tags `tool_search_native` / `tool_search_local`: pressed by the caller `turn-loop` after preparation but before model call
    The effective mode record of `prepared.toolSearch` only covers the main loop request, and will be included in this request.
  - `tool_search_called`: Settled by tool results logged after successful execution of ToolSearch, starting with the next model request.
  - See [session-features-header.md](../model/session-features-header.md) for rules.
- Historical references, valid compact checkpoints and announcements must be processed before internal metadata is removed. asynchronous consumer
  Fixed historical members and model snapshots; downgrading does not modify the canonical history and does not create a new discovery cache.
- Transfer retries of the same model reuse companion requests; rebuild from original input when switching Models or reselecting compact history.
- Regression coverage covers no discovery for the first time, changes in permissions/directories, repeated preparations to prevent regression, and isolation of the announcement sequence from the original history;
  After using real SQLite/runtime to verify the search, Goal determines that it is not completed and does not enter fail-open complete.
  Also check Memory multi-round requests, Compact fallback and existing cold recovery/provider switching.
  Desktop continuous and mobile replayable have unchanged persistence/event delivery boundaries.

## Tools and protocols

Model requestCapabilities.toolSearch save protocolSupported/defaultEnabled; request to carry
toolSearchEnabled. ToolMetadata added shouldDefer/alwaysLoad/searchHint; request tool added
deferLoading;Model content adds strict `{type:"tool_reference",toolName:string}`.

Built-in resident list: Agent/AskUserQuestion/Bash/Edit/Glob/Grep/Read/ReportFindings/Skill/TodoWrite/
ToolSearch/WebFetch/WebSearch/Write, plus submit_result for the workflow actor session.
Only exposed tools that are currently registered, allowed by the scope, and meet the original visibility rules; there is currently no ReportFindings implementation,
No new tools will be added based on the list. submit_result is only registered when `workflowSubmitPort` is injected, so "resident" only works on
actor session, the main session directory remains unchanged; each actor must call it to deliver results, and delayed loading will only add one search round trip.
Local will also be wrapped by DeferredToolCall and lose the strict constraints of typed declaration.
Sessions created before the upgrade accept the following behaviors and will not be migrated: TodoWrite/WebFetch/WebSearch in the old announcement will not be deleted.
Correction, since deletion only checks the current full scope directory, these tools are still available; the model is reissued according to the Local old history
When `DeferredToolCall {name:"TodoWrite"}` is used, the wrapper entry returns a recoverable error
"Call TodoWrite directly using its normal tool call", the model can be changed to call it directly.
The remaining registered built-in tools declare shouldDefer: true in their respective metadata.
Includes PixCode workflow (including FillWorkflowHole), OffPeak, TodoRead, CronUpdate, js, escalate and sub-Agent collaboration tools.
ReplyToChannel retains the implementation but is not registered by default and therefore does not enter the search directory or provider tool list.
Task compatible entries keep providerVisible: false and do not enter request or search directories due to deferred classification.
When ToolSearch is not turned on, the complete tool set is retained; when it is turned on, only the resident definitions are sent in the first round, and they are added after the actual search finds them.
Corresponding deferred schema (Native); Local is expanded and defined at the actual result location and called via DeferredToolCall. Permissions, execution, grayscale, and embedded search filtering remain intact.
MCP default delay, supported
server alwaysLoad and `_meta["anthropic/alwaysLoad"]`, `_meta["anthropic/searchHint"]`.
This metadata does not constitute authorization or official trust. Provider native tools maintain existing protocols.

Accept the use of the real built-in registration directory (including dynamic factory, typed submit_result and js branch): check the first round of tool list,
The announcement contains other allowed tools, and the next request after executing ToolSearch carries the corresponding schema and deferLoading.
When ToolSearch is closed or disabled to restore the full definition, the Task compatible entry still does not enter the model directory.

The plug-in `.mcp.json` and the server `alwaysLoad` of the manifest are uniformly parsed and transparently transmitted by the plug-in configuration converter.
Covers stdio, normal HTTP/SSE and official authenticated HTTP branches; only accepts boolean values, leave false,
Unconfigured or non-Boolean values ​​follow the plug-in optional field rules as undefined, and no string truth value conversion is performed.
This field only controls schema exposure in model requests and does not change MCP initialization, asynchronous readiness, authentication, or permissions.
Regression covers each configuration source/transport, and real plug-in discovery → MCP tool list → Registration → Request preparation →
Anthropic wire: When there is no search history, the resident tool has a complete schema and no defer_loading, and the default tool is still delayed.

App's `PixCodeAgentMcpServer` type and existing configuration conversion function must be transparently transmitted in stdio/HTTP/SSE
Boolean `alwaysLoad`, reserved as false; missing or non-Boolean values ​​do not output the field and do not perform true value conversion.
Return to the App conversion portal to verify JSON round-trip and strict protocol schema; the Agent receiving end continues to use the existing transparent transmission.
The current App caller is MCP settings page connection/status query, and MCP DTO injection for ordinary session creation is not added;
Does not modify persistence, MCP initialization, Desktop continuous, or mobile replayable boundaries.

Input query:string, max_results?:number (default 5, no additional integer range); supports select:A,B, canonical/
alias, MCP prefix, keyword and +required. Select directly without truncation; only search for deferred keywords, and the precise name can be selected as permanent.
Mark both query and max_results as required in the JSON Schema of the model;
The runtime schema still accepts the omission of max_results, first fill in the default value 5 along the existing execution chain, and then verify the JSON Schema.
Only complete the declaration on the ToolSearch export schema without changing the universal converter or other tools; wire and executor are verified separately.
The search generates results based on word segmentation, weight, stable sorting and deduplication. Output matches/query/total_deferred_tools; successful model result is
Ordered reference, empty match is text. Read-only, concurrency-safe, no external side effects, reuse permissions/Hook/trace/budget/cancel chain.

2026-10-21: Exact selection example for Native/Local sharing description changed to
`"select:TodoWrite,mcp__byob__browser_navigate" — fetch these exact deferred tools by name`.
2026-11-05: After TodoWrite is changed to permanent, the example is changed to
`"select:TaskStop,mcp__byob__browser_navigate" — fetch these exact deferred tools by name`,
Avoid examples naming a resident tool; use the undeprecated TaskStop, consistent with the Local call example.
The result of the empty matching model is fixed to the following text; this time only the copy will be adjusted, and the precise selection, loaded tools or keyword matching behavior will not be modified:

```text
No matching deferred tools found. Loaded tools are not searchable here and need no loading. Check your loaded tool list and query; try corrected spelling, alternative names, or broader keywords before concluding a tool is missing.
```

Not searching is not an execution ban; if the tool is not found and the parameter verification fails, it prompts that the loading definition be searched first.

The metadata.searchHint of the built-in tool uses the following search materials without changing the provider description,
Parameter or sort weight; MCP continues to use its own searchHint. The keyword search only searches for deferred tools.
WebFetch/WebSearch/TodoWrite retains searchHint after becoming resident, but does not participate in keyword matching.

| Tools | searchHint |
| ------------- | ----------------------------------------------------------- |
| WebFetch      | fetch and extract content from a URL                        |
| WebSearch     | search the web for current information                      |
| TodoWrite     | manage the session task checklist                           |
| EnterPlanMode | switch to plan mode to design an approach before coding     |
| ExitPlanMode  | present plan for approval and start coding (plan mode only) |
| TaskOutput    | read output/logs from a background task                     |
| TaskStop      | kill a running background task                              |
| SendMessage   | send messages to agent teammates                            |
| CronCreate    | schedule a recurring or one-shot prompt                     |
| CronList      | list active cron jobs                                       |
| CronDelete    | cancel a scheduled cron job                                 |
| CronPauseSelf | pause the automation that triggered this run                |

Native sends the complete schema of resident and discovered deferreds, only the latter deferLoading; other tools only announce the name.
Announcements of additions and deletions are added only when the directory changes. Close and remove ToolSearch/DeferredToolCall/announcement/field, delete the reference block, and replace the empty result with
`[Tool references removed - tool search not enabled]`, retaining the call/result pairing. Delete when opened
Unavailable references, empty results use tools no longer available placeholder. All deletions only affect the request projection.
Adapter natively outputs tool_reference/tool_name and defer_loading, disables JSON stringification, and enables additional
advanced-tool-use-2025-11-20 beta, no server search is required. Media/cache/token estimates consume the same final projection.

Result budgets are handled with reference block semantics: text/reference array containing real `tool_reference`, 100 KB budget only constraint
Text, references remain intact and in order. Hook text is an attachment after the batch and will not be entered into the tool result; it will be given when the text exceeds the limit.
Truncation tip, reference array cannot be reduced to tool name string. Display text is derived from the final block, byte statistics are still as existing
The text serialization caliber is included in the tool name and is not missed because the reference is exempt from truncation; `truncated` only reflects the actual text truncation.
Budget contracts for general text, media and official CUA remain unchanged. Do not tighten `max_results` or `select:`: large directory results
It is still possible to include a large number of references corresponding to the schema entered into subsequent requests. Acceptance covers more than 100 KB of real executor output,
Very long hook text, final Anthropic wire, and completed part atomic save with real SQLite cold recovery.

### Model visible copy

Native ToolSearch description, query/max_results parameter descriptions and name addition/deletion/restoration announcements use fixed copywriting.
Does not add model judgment, experimental configuration or runtime status.

Add the following description under `Query forms:` shared by ToolSearch / LocalToolSearch and before the example list:

```text
Regular expressions are not supported. Use space-separated keywords for broad searches, or "select:<name>[,<name>...]" for exact tool names. Characters such as "|" and ".*" are treated literally. For example, use "shell terminal execute command".
```

Query parameter description is appended synchronously `Regular expressions are not supported.`. Just clarify existing behavior,
No regex execution, query modes, input fields or states are added; keywords, `+required`, `select:` and sorting semantics remain unchanged.
Both Native and Local real provider requests verify this description and parameter description.

- Native description retains the model-side schema expansion description of `<functions>` / `<function>`; the client still sends the real
  `tool_reference`, does not synthesize XML or tool call/result.
- The new announcement is fully listed; the restoration announcement is divided into MCP and other two sections. The name and quantity of MCP segments are summarized by server. The copy is
  `available again (MCP server reconnected — names announced earlier in this conversation)`;
  Other tools are listed with commas and the text is `available again in this session (announced earlier in this conversation)`.
- Deletion is divided into three sections, in the following order:
  1. The tool directory has been left, the name starts with `mcp__`: the copy is `(their MCP server disconnected)`, more than 30 hours
     Summarized by server as `(MCP server disconnected)` count version.
  2. Other tools that have left the tool directory: The text is `no longer available in this session`, and the column names are listed one by one.
  3. Still in the registry, only hidden due to restrictions in this round: keep the neutral copy `no longer available` (no more than 30 lines by line,
     Aggregated when exceeded), does not claim to be unavailable within the session.
- MCP segments are only judged by name prefix, `McpPort.status()` is not read; the server is still connected but the tool is removed, the server is disabled, or
  Disconnect and reconnect are also written when deleting. Non-MCP names are not written as MCP Disconnected. Tools that have been included in the undo segment are no longer written as disconnected.
- Removed explanation by actual source and connection facts. Connection failure simply indicates that it is currently unavailable; configuration deletion, disabling, or policy revocation requires that directives in the old definition and its description be ignored (revocation sections are grouped by reason). Use the recovery segment to cancel the undo after the source is restored.
- Paragraph order: Add → Restore available (MCP, other) → Undo → Delete three paragraphs → Undo → ambient-context prompt
  (When deleted or revoked) → MCP connection status (authorization required, connection failed, still connected). In the connection paragraph, write the search entry name of the current mode.
- Each announcement section is separated by a blank line and uses the `<system-reminder>` packaging and existing incremental metadata. Each request is based on the current mode
  Announcements are re-rendered from metadata (see Local naming above), so the copy can only rely on persisted facts.
  "Hide this round" requires checking the registry when generating, and then the registry will change: when generating, record these names as
  `toolSearchHiddenNames`, sibling to `toolSearchAnnouncement`. `toolSearchAnnouncement` by strict
  For schema verification, the old version will discard the entire announcement fact when reading the new key; the sibling field is a loose field, and the old version ignores it.
  There are no old records with this field, and the deleted name is rendered as "Leaved Tool Directory".
- MCP extension facts are recorded as sibling `toolSearchMcpDelta`: pending, needs-auth, failure diagnostics, revocation and recovery.
  Rendering and generation use the same function and the same facts; without this field, the output is byte-for-byte consistent with the announcement of only three arrays.
  Announcements can also be generated if the name is the same but the status changes; no delta is generated when it is completely unchanged; the current status text is included when generating delta. No independent Ready text will be added.
  Announcements are generated only when the request mode is not off and the control tool is available; generated announcements are only hidden when the request mode is off.
- When the tool is temporarily hidden due to restrictions in this round, it will still be announced according to the existing incremental logic; the same directory and the same MCP status will not be added repeatedly.
- Removal announcements are still submitted when the last currently deferred tool is deleted; ToolSearch is retained when the history has committed definitions and valid references. The old mcp_server_status is no longer projected, and the original historical text is not rewritten. Off does not give unavailable search or wait instructions.
- Native retains real tool references; Local expands the schema using the new directory in the next normal step. Real-time search does not modify the same batch of registries. Pure Continue, retry, and reactive compact inherit fixed snapshots.
- link:`incremental facts + Hide name + MCP extended facts -> persistence -> Requests the projection to be rendered in the current mode`;pure Continue No announcement is generated.
  In the same mode, the same copy is rendered after each request and cold recovery, and the cache prefix remains unchanged.
  Do not change App protocol, Desktop continuous or mobile replayable delivery boundaries.

The first sentence of the Local description clearly states that the deferred tool is called through `DeferredToolCall`; the search and return format instructions remain the same
The original `<functions>` / `<function>` structure clearly states that `parameters` describes the `input` that is packaged and called.
No longer claims the same encoding as the prompt top tool list, nor does it use abstract classification instructions.
Resident tools are still called directly. Only keep a short TaskStop `<example>` (TodoWrite before 2026-11-05,
After TodoWrite becomes resident, it uses the deferred tool without registration gate and is not abandoned), showing the top-level `name` and complete
`input`; the value of `task_id` is written in the placeholder `<task_id returned when the task started>`, and the fictitious ID is not written.
Avoid model copying. Does not add scene dialogue or `<commentary>`; does not require already loaded tools to be searched again.
The example is verified against the current packaging and target tool schema, and CLI/PTY E2E checks Local/auto and cold recovery requests.
Actual description, Native complete copy is protected by existing wire test. This time, only the Local description is changed, and the results are not changed.
Projection, call parameters, execution logic or repeated search feedback; bench behavior benefits need to be verified separately.

The search corpus uses the final description that is projected by the model contract and contains modelInstructions.
Do not construct a second search corpus based on different interface names. Existing tool descriptions are not rewritten here; for example, TaskOutput has been adopted
Correspondingly, Cron retains descriptions of PixCode-specific behaviors such as persistent automation.

Verify fixed complete description/parameter description, as well as new, single/multiple recovery, MCP grouping, 30/31 deleted names
With mixed addition and deletion of text; real Runtime -> Anthropic wire checks copy and continues writing to remove duplicates, and continues to reuse compact/SQLite regression.

2026-09-17 Copywriting verification: 6 old copywriting failures were reproduced first; after modification, 10 files / 55 items under Node 24.14.0 passed.
In addition, an independent implementation is used to compare the default description and 120 groups of announcement text verbatim, all of which are the same; the warehouse test does not depend on
Native external files. CLI/root directory typecheck, root lint (43 existing warnings), change production file lint,
Format and schema checks passed. This round did not rerun Desktop/Mobile E2E or real remote provider.

Compact's summary request always uses the same tool directory as the main loop, whether ToolSearch is turned on or not:
Candidates are the tool directory for continuation (`getContinuationTools`, manual compact uses the current Runtime/Model),
The entrance projection is prepared from the same request, without additional filtering or clipping by number of tools.
The discovered tools are only calculated based on the messages of this request just like ordinary requests, that is, the history to be summarized (including the information brought by the last compact boundary)
tools have been discovered). Tools found only in the reserved section are not sent. In this case, the tools requested by the summary are different from the main loop.
The tools segment is the same as the main loop, and digest requests must hit the cache prefix of the main loop. Regression to check actual Runtime compact request,
Override ToolSearch disable, alwaysLoad and directories of over 100 tools.

### Announcement collection and continuation timing

The announcement follows the attachment collection boundary and is submitted by the Runtime historical owner.
Requesting projection only consumes existing announcements and cannot add reminders when preparing each request.

```text
Normal input / full tool batch -> collect and submit announcements -> copy original request snapshot -> request projection
Pure max-token Continue -> Inherit snapshot, append Partial / Continue -> Request projection
Compact successful -> Rebuild announcement with retained history -> Replace context -> Subsequent requests
```

- The announcement belongs to the input attachment collection, is an increment of deferred tools, and is located after environment/model.
  before agent listing; in the compact attachment, it is located after the plan reminder and before agent listing.
  Skips output-token recovery and the first request of a new round of notifications like other input attachments; announcements come first
  canonical and turn-local history, and then copy requestEntries. Pure Continue does not call the announcement generator, and existing announcements are retained with the snapshot.
- When the directory changes during the pure Continue period, the addition and deletion announcements will wait for the next normal collection; the schema of each request,
  Reference, permission and enablement judgments are still performed. MCP pending, failure and revocation facts use independent metadata expansion and do not change the old name increment schema.
- Compact calls the same pure announcement generator after digest success: full keeps history with empty, compact keeps trailing
  Use preservedEntries for comparison. Announcement joins postCompactReminderEntries; fails, cancels or skips without submitting.
  Auto/Reactive is also rebuilt when triggered during Continue and does not rely on the next normal reminder collection.
- Compact announcement reads the tool directory for continued execution and cannot use summary requests for pruned candidate tools.
  The internal getContinuationTools callback reuses this round of tool scope filtering; manual compact uses the current Runtime/Model.
  Does not change the summary tool policy and does not create a second state for the scope.
- The announcement is saved through the existing runtimeMessage metadata; the old name increment is maintained as a three-array array, the toolSearchMcpDelta is used independently to save MCP status, undo and restore, and unknown fields are independently verified and discarded. Compact reconstruction only compares names, does not write MCP status, and does not calculate revocation. After cold recovery, the increment calculation continues based on the retained history.
  Discovered tools are still restored only by real references and compact checkpoints, and P/C, App protocols and multi-end delivery boundaries are unchanged.
- Return to capture the Model request and canonical history of the real Runtime: there is only one copy for three consecutive continuations and the next input
  First announcement; directory changes, normal tool batches, full/retain tail/compact during continuation, failed cancellation, scope,
  Provider switching and SQLite cold recovery maintain this boundary, covering streaming on/off and the final adapter request body.

### Announcement incremental record

RuntimeMessageMetadata.toolSearchAnnouncement only records the fact of this announcement:

```ts
toolSearchAnnouncement?: {
  addedNames: readonly string[];
  removedNames: readonly string[];
  readdedNames: readonly string[];
};
```

The three arrays are always present, deduplicated, and sorted; readdedNames is a subset of addedNames.
Write this key only if the name has changed; only write `toolSearchMcpDelta` for announcements of status, undo, or restore.
The reader presses "one of two keys" to identify the announcement (off to hide, re-render by mode, empty text filtering, cold recovery, status accumulation).
The old version re-renders the text according to three arrays. If all three arrays are empty, an empty text will be obtained and an error will be reported; when this key is not written, the old version will restore the text as ordinary synthesized text.
Do not save full directory snapshots or addedLines; full column names are addedNames − readdedNames.
Historical copy copies three arrays separately and cannot share mutable references.

```text
Currently reserved incremental announcements
  -> Sequence added / removed -> Currently announced and available A
  -> Merge added - readded -> Completely listed L
Current scope: all tools T, deferred tool D
  -> added = (D - A) ∪ (D - L)
  -> readded = (D - A) ∩ L
  -> removed = A - T
  -> The same calculation result generates text and metadata
```

Normal collection and compact use the same generator and only scan the currently valid history. The text can be rendered according to the model above.
Individual prompts are available again; the name fact still comes from the delta collection and the state is not derived from the announcement copy.
No changes are made and no announcements are submitted.
Root cause of the bug: The old metadata is the full directory but the text only lists increments. When compact retains the latter one, it mistakenly thinks that the old name is still there.
In context; the old deletion judgment only looks at the deferred collection, and will announce the still resident tools as unavailable.
Incremental facts support tail padding, deleting and viewing the complete tool pool; deferred → alwaysLoad → deferred does not cause false positives.

The announcement text and incremental metadata are persisted with the hidden synthetic message/text part, using existing JSON
metadata, no new DB table columns, migration, session cache or announcement checkpoints are added. Save the announcement first for normal collection.
Submit the runtime history and request snapshot again; pure Continue does not add new announcements. Announcement of Compact rebuild comes with success history
Replace save, rollback with summary on failure. Fork/resume/rewind inherits valid branches and compact boundaries,
Restore the announcement text and strictly verified incremental fields in place, and do not announce again that the tool has not been loaded when the directory has not changed.
Announcement access tool_search_announcement attachment/MCS, use user reminder when not supported, UI/transcript is hidden; close ToolSearch only when requesting
Announcements are hidden in the projection and stored facts are not deleted. The real modelContent and preCompactDiscoveredTools are unchanged.
Announcements that are not stored in old sessions will not be backfilled or inferred from search results, and will still be reconstructed using the original first collection; the compatibility policy will not be expanded this time.

```text
Normal collection/compact successful → Announcement text + incremental metadata → Existing Session Store
                                                     ↓ Valid branches / fork boundaries
Next request ← Derive delta from announcement ← hydrate restore text + metadata in place
```

Return to using real SQLite: close and reopen the database, create a new runtime, fork/cold recovery after overwriting the search,
Recovery after compact, announcements after boundaries are not inherited, provider projection is turned off, and announcements are not repeated after three Continues.
Acceptance covers additions and deletions/restoration/retaining only restoration announcements, actual Model requests for incremental tails and continuous compacts, and historical copy isolation.
And use the real built-in directory to verify that checklist/cancel/active and +required hit. Temporary pure function differential verification
Does not become a dependency on warehouse operation; the existing boundaries of Desktop continuous and mobile replayable remain unchanged.

This round of verification (2026-09-17):

- The new contract first validates that the old implementation fails, then passes 5 files / 48 tests. Expand ToolSearch, continuation, compact,
  After the return of main-child scope and wire, 232 out of 23 files / 233 items passed; the Explore background completed the notification test
  `can launch Explore in the background and inject completion on a later turn` in
  `subagent-explore.test.ts:4424` still fails (expecting no system-reminder wrapper), loading via isolation
  The same failure occurred in the source code before this round of modification, and the scope of this modification has not been expanded.
- Production announcement generator and independent implementation on 729 three-step status sequences, each reserved historical suffix and successor directory
  52,488 comparisons all agreed. Fixed a deferred tool remaining enabled; the validation does not override enable switches or MCP diagnostics.
- CLI full package and root directory typecheck, Desktop E2E typecheck, 17 modified file format checks, and architecture check passed.
  The root lint has no errors and 43 existing warnings; the core lint still has problems such as baseline overruns. 10 production files for this round
  Comparing the same rules before and after, only the existing max-lines of message-history (445 → 455) are hit, and there is no new diagnostic category.
- Existing Desktop TS01/TS04 search, execution and cold recovery smoke first pass:
  `packages/desktop/.e2e-artifacts/desktop-e2e-20260917092805624-p37188-32ac7469c9f8c8f7/summary.md`.
  This round has not re-run the real provider or mobile UI; the App/remote control protocol has not been changed.

## Persistence and recovery

No changes to SQLite table columns/migration. The state.metadata.modelContent of the final state part can optionally save ordered text/references
Array, same upsert as completed; schemaVersion remains 1. output is the display text, and the media follows attachments/
layout. Do not save loadedTools or schema. Save the final model content after processing existing results.
Public metadata parsing is also used for error parts. The compatibility of the existing string modelContent must be retained to avoid V4
Transcript cold recovery discards display in the same metadata. ToolSearch writes with hydrate still only accept strict validation
Text/reference arrays; strings and failure results do not produce discovery records.
Cold hydrate selects active branch/valid compact first, and restores according to callID/declaration order; legal modelContent takes priority.
Missing/damaged media/output, damaged record diagnosis. Interrupts/failures do not generate discovery; references are not cleaned in advance according to the current provider.

Compact merges the real discovery name from the original valid history with the previous checkpoint, writes existing preCompactDiscoveredTools, during shutdown
Also save. Only successfully effective boundaries participate in recovery. live/cold uses the same function to link boundaryId/discovery name to summary
The internal metadata of entry does not enter the text and does not forge calls. Copy/rewind/fork retains metadata and does not scan abandoned branches.
Requests the intersection of the discovery name with the currently allowed deferred, using the current schema; the discovery record does not guarantee that the definition is still expanded in the context.

## Search result prompts and announcement projection (2026-09-24)

This round only adds success prompts, parameter error guidance, announcement reminder projections and MCP short name selection. Define snapshots, unavailable tools
Historical schema retention and cache stability extension are implemented separately; no metadata fields or migrations are added, and no changes are made.
Current schema/reference filtering, enabling conditions, execution directory and permissions.

```text
real ToolSearch results → Native reference filtering → valid results callID → results out of batch Tool loaded.
                   → Local expansion → Loaded guidance/loaded reminder in results
Normal notification collection → original attachment + incremental metadata → persistence/recovery → MCS or user reminder
```

For each search result where Native is successful and still has valid references after projection, a `Tool loaded.` is derived, located outside tool_result,
After the entire batch of results. `Tool loaded.` is inserted before the reminder is merged into the tool result and the new line is added: the user-side reminder immediately following this batch of results is ranked
After `Tool loaded.`, the tool result is not merged; before the subsequent user input, `Tool loaded.` ends with a newline.
Local only uses the loading and calling guidance within the result and does not append external prompts (see itemized feedback contract below).
Prompt not to write canonical history or database, Off, error, no match
All references are invalid and not generated. Reuse existing references and message traversals, preserving the media's real user index, sourceEntries, and cache tags.
Continue to persist according to the hidden reminder record. The ModelRequest event and the actual request are the same message. The location and number of the successful prompt are consistent with the actual request.
Do not rescan references or persistence hints. The regression simultaneously checks the actual Model request, the ModelRequest event, and the main wheel state snapshot.

When the parameter verification fails and the target is that no deferred tool is currently found, append the complete error correction paragraph with a blank line after the original error text and before `</tool_use_error>`:
Note that the definition has not yet entered the discovered collection, and parameter verification will fail when arrays, numbers, and Boolean values ​​are output as strings;
Then the exact `select:<canonicalName>`, retry instructions and the current complete input schema are given.
Native uses a public paragraph; Local keeps the DeferredToolCall call instructions on a new line at the end of the paragraph. Both parts are included in the package.
Reason for repair: The paragraph originally followed `</tool_use_error>` and fell outside the package; the error correction explanation belongs to this verification error and should be in the same package as the error text.
Regression asserts the complete paragraph and its concatenation with the original validation error, not just checking for keywords.
Not searched does not become an execution ban; found/Off/does not exist and the tool maintains the original error.

Announcement uses `tool_search_announcement` attachment source to participate in existing MCS projection; output when not supported
Common system-reminder. The main text is only saved once, and incremental metadata is retained during cold recovery; only legal announcement metadata is retained.
Old synthetic announcements are only adapted and user text is not inferred. The announcement only lists the name, does not load the schema, and does not introduce tool_addition or
nameOnlyAnnouncements or strippedReferences. Continue does not collect, and the reconstructed timing remains unchanged until compact is successful.

select gives priority to canonical/alias, and if not matched, matches the MCP original short name and the short name standardized by the existing naming rules;
Multiple servers all match and are deduplicated in directory order, without duplication of normalization rules, and without changing ordering, quantity, or scope.

Acceptance covers final wire hints, mixed/parallel/invalid references, mode switching, MCS/non-MCS, real SQLite cold recovery and
Continue/compact, no tool error, MCP same name/alias conflict. Desktop continuous and mobile replayable
Delivery boundaries are unchanged and there are no modifications to the UI, auto-compact estimates, or MCP connection lifecycle.

## Impact area and acceptance

### E2E official admission (2026-09-18)

Users have confirmed that this and the previous 8 ToolSearch specs have been regularized (29 items: 7 Desktop, 14 CLI/TUI,
8 Runtime/HTTP integration). The original assertions and execution entries are retained, the production implementation is not changed, and the test-specific production interface is not added.

The model response is moved to the case-local provider fixture of each spec, and the request list of the manifest mirrors the fixture item by item.
id and metadata. Isolation of Desktop Data Plane Proxy from CLI The HTTP server must actually read these responses;
Simply saving a copy of an unconsumed fixture does not count as a replay. Dynamic catalog, error/cancellation and streaming on/off phases
If you choose to continue to be orchestrated by the original test harness, the fixture will only have the response content; unknown response ids will fail directly without any details.

```text
Real UI / CLI / PTY / Runtime input → original test harness identification request phase
    → case-local fixture responds as is → product tool execution / SQLite / request projection
    → Existing HTTP, UI and original history assertions
```

Enter the official direct-root directory after passing fixture check, correcting the transaction audit of dry run and apply,
Runs default E2E acceptance and updates references. Correct existing document indexing and generation statistics required for access without relaxing audit rules.
Docker preset still requires additional container isolation verification, and this local conversion is not automatically equivalent to Docker admission.

### Single test completion contract (2026-09-18)

This round only adds testing and documentation. All E2E/single tests are not allowed to modify the production implementation for testing, add test-specific switches,
Export or inject entries; reuse existing executor, Hook, ModelFactory and SessionStore contracts.
Log failures when product defects are discovered, without modifying production code or relaxing assertions to make tests pass.

| scene               | must be asserted                                                                                                                                                                                |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Execution boundary | Undiscovered deferred tool legal calls are still executed and no discovery is generated; found tool parameter errors no longer prompt search; ToolSearch fails with no reference when the search context is closed or missing |
| Hook result cold recovery | After the real search appends text through PostToolUse, the final ordered reference/text is saved at the same time as completed; after closing SQLite and new Runtime hydrate, the callID/block order is maintained, and the first request brings native reference and discovered schema; override streaming on/off |
| Search subdivision input | Word segmentation of explicit MCP metadata, intersection of multiple required, literal matching of regular special characters, complete sorting and truncation of name/hint/description competition |
| All references will be invalid when turned on | When ToolSearch is kept turned on and all targets in the results are removed, the empty results are placed using tools no longer available; the call/result pairing is retained, and the original history and discovery facts remain unchanged |

```text
real ToolSearch → PostToolUse text → existing result processing → completed part / SQLite
    → Close the database → New Runtime hydrate → Reference / schema for the first Model request
```

The test only orchestrates the Model response and existing dependencies, and does not replace result processing, persistence or hydrate implementation; no changes
App protocol, Desktop continuous, mobile replayable or previous E2E acceptance boundaries.

This round adds 16 new single tests (4 test files), together with ToolSearch, adapter wire, universal executor,
hydrate, message history, and memory scope regression 19 files / 275 items passed. Search related collection file line coverage
100%, branch coverage 97.09%; this number does not represent full warehouse coverage or that all functional branches are covered.
Root directory typecheck, lint (0 error, 43 existing warnings), new test lint, format and architecture check passed.
CLI aggregation typecheck cannot be started due to the lack of `turbo` in the current environment. Instead, the workspace is used to recursively execute each CLI package.
`typecheck`, all passed. E2E was not rerun in this round; previous E2E evidence and platform boundaries remained unchanged.

Codegraph scan not performed (tool unavailable); source code verification CLI/bootstrap/runtime/executor/adapter/storage/
hydrate/compact/subagent. App/TUI reuse display, no new settings/queue; Desktop continuous and mobile phone replayable
Using the original link, the workspace identity isolation remains unchanged.

| ID | Scenario Accepted | Assertion |
| ---- | ----------------------------- | ------------------------------------------- |
| TS01 | First search and call | No schema was found in the first round, and native references are matched with subsequent definitions |
| TS02 | Automatic/forced/provider switching | on/off/on retains the original history, force does not support interface error reporting |
| TS03 | Restart SQLite/runtime after search | callID/block sequence/next request definition consistent |
| TS04 | Cold start after compact during startup or shutdown | Valid boundary recovery discovery |
| TS05 | rewind/fork/permissions/directory changes | Abandoned branches and unavailable tools are not exposed |
| TS06 | Cancel/Concurrency/Old Records/Bad Fields | No ghost discovery, compatible with old restores |
| TS07 | CLI entrances and restart | flag takes effect this time, restart without recovery auto |
| TS08 | Desktop/Mobile | Existing display and delivery boundaries remain unchanged |

Test first, code later. The actual SQLite restart, the new runtime, and the final request body are recovery acceptance surfaces. Real Coding Plan, force
Non-Coding Plan Anthropic and Desktop E2E record evidence separately, and do not use mocks to pretend to be live. Run the affected single test,
typecheck, lint, format, architecture and related E2E; formal use cases follow the pending/review/promotion process.

Memory Extraction/Dream follows the existing restricted execution policy, and ToolSearch is not within its executable scope; it requests to retain the complete common tool schema, and performs request-level downgrades on references in the inheritance history without modifying the Main history.

## Implementation verification (2026-09-15)

### Plug-in MCP alwaysLoad transparent transmission repair

Added regression before fix: boolean configuration lost in plugin conversion, actual Anthropic request missing resident tool.
After repair, the plug-in source/transport matrix and the local real HTTP MCP → Anthropic wire two links pass;
Together with the existing plugin, authentication, origin and ToolSearch tests, a total of 8 files / 113 passed.
Adapters pass root typecheck, root lint, schema and change file format checks.
Before the repair, the full baseline of Adapters had 58 failures and 1 suite that failed to load; independent lint also had existing problems.
This modified file only retains the original max-lines diagnosis, the count is reduced from 402 to 401, and irrelevant issues are not expanded to fix.
The UI/protocol, database or MCP initialization method has not been changed; the Desktop/mobile UI or real provider has not been rerun this round.

### Request preparation phase reconstruction verification

- First use real SQLite/runtime and Adapter message conversion to reproduce: after searching, no tool Goal verifier reports an error, and the target is
  fail-open is saved as complete; after migrating the shared preparation entry, the same use case remains active, and the real reference and callID remain unchanged.
- This round of Core-related regressions has 20 files and 426 passes, including Memory multiple rounds, master-child scope, Compact fallback,
  SQLite cold recovery, provider switching and output token continuation; Adapter wire/capability/MCP 9 passes.
- Core and root repository typecheck, Desktop E2E typecheck, root repository lint, architecture check, and modified file format check passed.
  Core independent lint still has 30 max-lines errors and 10 warnings before the modification; the files modified in this round only hit
  Compact has the original overline count and unused variable diagnostics, but no new diagnostics.
- The existing Desktop pending ToolSearch E2E passed for the first time, and both search execution and restart recovery were successful. Report:
  `packages/desktop/.e2e-artifacts/desktop-e2e-20260915144451763-p6294-0cc136517acd90ac/summary.md`.
  The use case status has not been improved; the real remote coding plan/forced provider or mobile phone UI has not been re-run in this round.

### Announcement timing repair verification (2026-09-17)

- Before fixing, the Runtime regression captured the first request, three Continues, and the next input announcement number was `[1,1,1,1,4]`;
  Fixed to `[1,1,1,1,1]`, canonical history with only one announcement. streaming on/off with native Anthropic
  The wire body is verified; the first request after SQLite is restarted and its three renewals also do not accumulate announcements.
- 20 related test files, 163 passes; 7 passes related to existing permissions/automation.
  Covers normal tool batches, directory changes, full/retained tail/Auto/Reactive compact, failed cancellation and current scope.
- The package typecheck, architecture and changed file format checks of the root warehouse and CLI passed. CLI turbo wrapper command
  Turbo cannot be started locally due to the lack of it. Instead, pnpm executes typecheck package by package, and all are successful.
- Root warehouse lint 0 error, 43 original warnings; CLI modified files individually lint and compare with the snapshot before modification are both
  4 existing max-lines errors, 2 existing unused variable warnings, and no new diagnostic categories or files.
- Desktop pending ToolSearch search/execution/restart recovery smoke passed without improving the use case status. Report:
  `packages/desktop/.e2e-artifacts/desktop-e2e-20260917034554193-p29480-01ab7933dc1352e5/summary.md`.
  This round does not run the mobile phone real-machine UI or the real remote provider separately; the multi-terminal delivery protocol, database or P/C rules are not changed.

### First version of proficiency testing

- Added search semantics, exposure decision, concurrency/cancellation, sub-agent, SQLite cold recovery, MCP metadata, native wire body and CLI entry tests.
  SQLite use cases cover stream on/off, restart without flag after force startup, compact during shutdown, and restart the database after real atomic fork.
- Core related regression: 275 out of 276 items passed; the only failure was the original Explore background notification wrapper assertion. The same example of exporting the HEAD source code for retest also failed (41 out of 42 items passed).
- Adapter related regressions: 42 all passed, including media downgrades that still retain native references. CLI: 182 out of 184 items passed; the two provider registry precision parameter assertions also failed in HEAD (175 out of 177 items passed), and the 7 new items this time all passed.
- The root warehouse runs Vitest related according to the modified source files: 965 test files, 10,376 passed, 6 skipped. All 91 additional verification items related to continuous/shared-host/replayable passed; the actual mobile UI is not running.
- Desktop pending E2E passed. The use case checks the first request, native reference, delayed schema, TodoWrite success result, ToolSearch card after restart, and next request; the mock uses the existing HTTPS capture proxy and does not modify the signature requirements.
  Final artifact: `packages/desktop/.e2e-artifacts/desktop-e2e-20260915120842415-p20103-a333174b85e72492/summary.md`.
  The use case is still pending and will not be promoted to a formal use case without manual review.
- Real network closed loop: account provider Coding Plan API (GLM-5.3, automatically enabled) and ZAPI Anthropic (GLM-5.3, CLI --enable-toolsearch) both return successfully.
  Both have completed ToolSearch, native TodoWrite reference and completed TodoWrite in SQLite; use isolation configuration and existing credentials, no user settings have been modified.
  You can check `.cache/toolsearch-verification/20260915/live-results.json` with two copies of SQLite in the same directory.
- Root repository typecheck, Agent contracts/core/adapters/bootstrap/cli typecheck, root repository lint and architecture check passed (0 architecture violations).
  The root lint originally excludes the CLI; after additional removal of the exclusions, there are currently 13 max-lines errors, 6 warnings, and no new violation categories/files in HEAD and HEAD.
  The turbo packaging script of `pnpm --dir apps/pixcode-cli` is not available because there is no local turbo, so the above checks are performed package by package instead.
- Full warehouse fmt:check failed due to existing unformatted content and docs/electron sample HTML syntax errors; all changed file format checks passed this time, and git diff --check passed.
  The affected runner only compares submissions, and HEAD..HEAD will skip uncommitted content, so using Vitest related with explicit changed source does not count skipping as a test pass.

Rerun Desktop:

```bash
PIXCODE_E2E_MANUAL_REVIEW=1 pnpm --filter @pixcode/desktop test:e2e -- --spec test/e2e/conversation-session/manual-review/pending/conversation-session-toolsearch.test.ts
```

### Review before submission (2026-09-17)

- Current source code rerun ToolSearch / MCP / transcript hydration: 15 files, 138 passes; shared MCP configuration
  18 passed. The previous regressions of continuation, compact, SQLite, master-child scope, etc. of the same version of the source code remain valid.
- Desktop TS01/TS04 smokes in one pass, covering actual search, delayed schema, TodoWrite execution and restart recovery;
  The provider uses mocks and does not count them as real network verification. Report:
  `packages/desktop/.e2e-artifacts/desktop-e2e-20260917124733222-p7632-d2b8d8eb7bd890d7/summary.md`.
- Independently re-run the real account provider Coding Plan to automatically enable and ZAPI Anthropic to force enable, both paths were successful.
  SQLite all confirms completed ToolSearch, TodoWrite native reference, and completed TodoWrite; results and database:
  `.cache/toolsearch-verification/20260917-ship/`. Isolated configuration is used and user settings are not modified.
- Root directory, affected CLI packages and Desktop E2E typecheck pass; CLI aggregation command lacks local turbo, use per-package
  typecheck. Root lint is 0 error / 43 existing warnings; 0 architecture check violations; all 106 changed files
  Format check and git diff --check passed. Previously recorded cross-margin format and CLI lint baseline issues are not included in this modification.
- This time, the actual mobile phone and Windows/Linux verification were not run; the continuous/replayable state machine was not modified.
  E2E retains the pending status and does not improve use cases without manual review.

### E2E fills the boundary (2026-09-18)

To supplement the real CLI process and Desktop request-level acceptance, the scenario is based on the TS sub-scenario in the root directory `docs/testing/conversation-session-e2e-coverage-matrix.md`. Cold recovery checks the first request; provider downgrade requests must also be captured and cannot be filtered by "contains ToolSearch schema" to miss the closed branch. The test provider only orchestrates responses and does not inject runtime history or discovered collections. New candidates remain pending, and the running results will not be mixed with existing single tests.

The final complete batch of this round is 6 specs, 20/20 passed (19 new scenarios), report `packages/desktop/.e2e-artifacts/desktop-e2e-20260917170825511-p87277-d34516349bddc10a/summary.md`. Controlled provider, does not mean that all platforms/portals are covered; the current gap is based on the root directory coverage matrix.

Later, 1 item of TUI PTY and 8 items of directory/continuous compact/classification change Runtime/HTTP integration (streaming on/off) will be added.
macOS officially merges and returns WDIO on 29/29, and finally TUI helper is retested separately on 1/1; Windows native process batch
22/22 (14 CLI/TUI E2E + 8 integrated), does not represent Windows Electron GUI. See root directory for reports and remaining boundaries
"Subsequent supplementary measurement results" of coverage matrix. Only the test directory uses registry injection to construct a dynamic directory, and no MCP is added.
Hot update product capability; mobile phone shared-host/replayable UI still needs to be logged in to the pairing environment.

### E2E regularization verification (2026-09-18)

This and the previous 8 ToolSearch specs have all been transferred to the official directory, and the fixture/check/promote transaction audit has passed.
Official default E2E entry 29/29 passed, no failures or skips; reported as
`packages/desktop/.e2e-artifacts/desktop-e2e-20260918072918357-p60083-5a0baf60295a16ca/summary.md`.
The model response actually reads 8 copies of case-local JSON; the stage selection and cancellation timing is still driven by the original harness.
Only testing and documentation changes, no production code modifications. There is no new Docker access; see the root directory matrix for Windows/mobile phone boundaries.

## Local item-by-item feedback and improvement after compaction

Local determines whether the definition is already visible in the current valid historical order; compares canonical names and does not require continuous search.
Real user input and other tool calls do not clear loaded collections. All searches for the same assistant batch use the pre-batch collection,
Parallel sibling results are not considered delivered to the model. Future results cannot reverse previous feedback.

| Search results | tool_result projection | Results after batching |
| ----------------------------- | --------------------------------------- | ---------- |
| A and B are both unloaded deferreds | A, B schema + merge Loaded calling guide | Silent |
| A is loaded deferred, B is not loaded | B schema + B Loaded guide + A loaded reminder | Silent |
| A and B are both loaded deferreds | Merge reminder, no duplicate schema | No prompt |
| A resident (including compact promotion) | A schema, still called directly | Silent |
| A is resident, B is loaded deferred | A schema + B is loaded reminder | No prompt |
| Error, no match, all references invalid | Original text/error/placeholder | No prompt |

Local feedback is all located in tool_result, and `Tool loaded.` outside the result is no longer derived; Native still succeeds as valid
The result appends this prompt after the entire batch of tool_result. Existing reference projections only collect external success prompt callID for Native,
Actual request, continue, and compact record reconstructions share the same collection; no changes are made to the discovery collection, success status, or persistence.
Reminder to remove duplicates by name in the result, indicating that the definition is already visible, use `DeferredToolCall {name,input}` to execute,
The search itself does not execute the tool. The reminder text uses the public `<system-reminder>` wrapper and still belongs to the current tool_result,
No attachment or standalone system messages are generated; MCS switches do not change their position, role, or `Tool loaded.` rules.
When the deferred definition is actually expanded for the first time, a call guide is also appended after the functions content of the same tool_result:

```text
<system-reminder>
Loaded: TaskOutput. Call it now with DeferredToolCall {"name":"<tool name>","input":{...}}, using the exact tool name and filling input according to its schema above. No additional ToolSearch is needed before calling these tools.
</system-reminder>
```

Several new tools are only adjusted at the beginning to `Call them now`, and the rest of the templates remain the same:

```text
<system-reminder>
Loaded: TaskOutput, TodoRead. Call them now with DeferredToolCall {"name":"<tool name>","input":{...}}, using the exact tool name and filling input according to its schema above. No additional ToolSearch is needed before calling these tools.
</system-reminder>
```

The name only contains the deferred tool actually expanded this time, and the duplicates are removed and merged in the order of reference; the `input` placeholder needs to be pressed
Fill in the corresponding schema. Resident, compact promotion, dead references, and failed results do not generate this guideline. Mixing old and new results are given first
Add a new defined guide and retain the original loaded reminder; the pure duplicate result will only have the loaded reminder without appending `Tool loaded.`.
Derived only from existing reference projections, no new history traversal or persistence fields are added; subsequent requests, Continue and cold recovery reproject
Time does not accumulate. The copy directly guides the next step of execution, but it does not automatically initiate a call, nor does it promise that the definition will never expire. Native/Off remains as is.
Consecutive new definitions share the functions container and are not merged across texts or results; the original order of Hooks is retained.
Whether the loading is successful cannot be determined by matching the functions text in the Hook. Resident exact name, alias, select select
The schema is still returned normally; the keyword only searches the current deferred category.

```text
Valid history -> discovery scan (discovery collection + compact checkpoint)
         -> Current scope classification (Local promotes the original deferred within the checkpoint)
         -> Reference projection (visible collection before batch -> schema + Loaded guide / loaded reminder)
         -> Request rendering / Continue / compact record reconstruction
Successful compact -> new checkpoint + retain tail -> rebuild announcement -> commit history -> request normal tools next time
```

Promotion only affects the current local context: the checkpoint name intersects the currently allowed and available original deferred directory,
Ordinary schema does not have defer_loading. Exposure, keyword search, announcements, and packaging access share categories; tools improved
Wrapper calls inherit the "direct call" error and do not execute the target. All deferreds still retain the Local two control entries when they are promoted.
Promotion is based on the checkpoint that successfully takes effect,full/tail compact consistent, failed/Cancel does not submit. New search until next time compact
Just improve. Does not modify registry, alwaysLoad, permissions, or history of wrapper calls.

The original results still have complete and real references; request projection decision deduplication and reminder, without adding DB fields, schema snapshots, and sessions.
State, cross-request caching or full history traversal. Native/Off is unchanged. Cold recovery, fork, and rewind use valid branch checkpoints;
The Local/Native/Off switch still does not promise cache contiguity. Preserve existing filtering behavior when definition changes/tool ​​disappears, not implemented
unavailable schema Reserved, no adjustments are made to UI, auto-compact estimation, or multi-port delivery boundaries.

Acceptance: combination table, parallel/non-consecutive/alias/short name, Hook order preservation, invalid reference, prefix stability, ordinary calls after promotion and
Wrap rejection (zero execution), full promotion, scoping, Continue/compact success or failure cancellation, SQLite cold recovery and branching.
Real process E2E output model-io, then use prompt trajectory to check quantity, position and pairing; simulate prefix assertion
It cannot replace real bench task success rate, repeated search rate, or server-side cache usage.

### This round of verification (2026-09-28)

- 2026-09-29 Local removes out-of-result prompts: Adjust assertions to reproduce 18 failures first; Core ToolSearch after implementation
  186 items and 5 adapter wire items passed. 30 out of 31 WDIO items passed, covering Native/Local, two interfaces,
  streaming, MCS, mode switching, SQLite cold recovery and Continue/Auto/Reactive compact request logging.
  TS10-TUI independent retest still times out: the terminal confirms that both `/model` and `/effort disabled` are successful, followed by a normal prompt
  Intercepted by the existing login check, prompting `Model not set, send /login to login.`, Mock received 0 requests.
  The search phase has not been entered, the path has not been changed, and this round of E2E cannot be reported as all green. Main report:
  `packages/desktop/.e2e-artifacts/desktop-e2e-20260929-150638-717/summary.md`; Recheck:
  `packages/desktop/.e2e-artifacts/desktop-e2e-20260929-151813-512/summary.md`.
  Main report `prompt-trajectory/` and `trajectory-audit.json` in the same directory: 34 real main requests strictly converted,
  Local external prompts are zero, internal guidance is retained; only compact segmentation, call/result complete pairing.
  Root/CLI/E2E typecheck, root lint, code format change and architecture checks passed; CLI lint was passed by the existing max-lines
  block. It has not been run on other operating systems, real mobile phones or remote benches, and does not claim to improve the repeated search rate of the real model.

- 2026-09-29 First search call guide: 7 failures occurred in the new assertion first, and after implementation, Core ToolSearch had 186 failures,
  adapter wire 5 passes, TS13 real process E2E 4/4. Strictly transform the 34 main requests of actual model-io,
  Normal/cold recovery remains continuous, only compact segments are processed; reminder content, location, and call/result pairing all pass.
  Reports and traces: `packages/desktop/.e2e-artifacts/desktop-e2e-20260929-144809-083/`.
  Root/CLI/E2E type check, root lint, change code format and architecture check passed; CLI lint still has existing max-lines.
  Not running Windows/Linux/mobile phone real machine or remote bench, no repeated search rate or real cache hit will be inferred based on this.

- Supplementary verification of inline reminder packaging: two new assertions for MCS on/off failed first; after repair, 6 related test files and 107 items passed,
  TS13 Real Process E2E 4/4. New model-io After strict transformation, 34 main requests are only segmented at compact,
  The reminder label is located in the original tool_result, and the call/result is completely paired. Reports and Tracks:
  `packages/desktop/.e2e-artifacts/desktop-e2e-20260928080047472-p86891-f421a8f3bd4c6de0/`.
- First run the new failed assertion, and the old implementation failed 9 times; in the end, Core 33 files and 391 items passed under Node 24.14.0.
  Covers ToolSearch, Continue/Record, compact success/failure cancellation, SQLite cold recovery/post-boost fork/rewind and media regression.
- macOS official WDIO: 4 specs, 31/31. Four new TS13 items are pending; a total of 27 existing TS10/TS12 items have been passed.
  CLI on overrides real process exit/restart of SQLite; streaming off and explicit compact use real Runtime child process/HTTP.
  Report: `packages/desktop/.e2e-artifacts/desktop-e2e-20260928-062536-147/summary.md`.
- Four sets of new model-io are strictly converted by prompt-trajectory (ignore-tool-search-changes is not turned on), 34 main requests,
  Only compact scenarios have two `post-compaction` segments each, no unexpected non-incremental-change, calls/results all matched.
  Review scripts and results: `audit-local-feedback.mjs`, `trajectory-audit.json`, `prompt-trajectories/` in the same report directory.
- CLI (turbo entry from root, 30 tasks) and root typecheck passed; root lint, architecture, E2E fixture verification,
  Conversation covers index audit, change code/fixture format and diff whitespace check passed.
- CLI full lint is still blocked by existing max-lines and other diagnostics; this round involves the existing super-line count and compact-active
  executionMaxOutputTokens Unused diagnostics are not handled incidentally. Root fmt:check scans into existing documents/hidden working trees
  HTML syntax and binary issues; existing formatting issues in the two directory indexes are retained, and only new paragraphs are formatted to avoid expanding the diff.
  The complete check output is saved in the report directory `validation/` and does not declare that all warehouse access control passes.
- Not running Windows/Linux, real phone, or real provider. The user confirms that the bench is located on a LAN machine that is inaccessible to this machine;
  Repeated search rate, task success rate, token overhead and server cache usage are to be verified in this environment. Controlled responses do not demonstrate that the model reduces search.
- Production changes are only 4 files, no new test production interfaces, database fields or UI/multi-terminal links are added. Not submitted, not pushed.

Real-time queries share the MCP session view with ordinary steps; queries do not maintain independent directories, do not modify batch registries, and do not promote connection or directory refresh tasks.

### Historical definition delivery

Native historical references are separated from the current directory. The deferred tool only records definitions that are referenced and sent with defer_loading; resident MCP definitions are recorded and frozen when they first appear, and are redeclared in place after leaving the directory. The request prepares the pure projection delivered definition, and only valid assistants or reserved partials are submitted before the existing historical metadata is written; records do not enter the execution registry, and optional fields with undefined values ​​are omitted. The revocation of qualification is the referenced retained name plus the resident record; only the announced name does not count as a load. compact carries records referenced by retained segments and resident records that have left and not been revoked.
