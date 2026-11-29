# Agent Model Request Attribution

## Background

Agent When the model requests are launched, the dapter layer will already put `TraceContext.traceId` Writing Request Header `x-pixcode-trace-id`, which links the provider side network request to local logs, events, debugging network capture. But there may be a main session, a sub-conference, a tool-level model request, a tool-based model under the same track. compact/title For multi-type model requests, only a trace is not sufficient to quickly press session aggregation at the service end and on the side of the grab; Every single model at the same time. HTTP Request needs to be stable. `x-request-id`, to log backends, grab bags and local `ModelStatusContext.requestId` Alignment.

## Objective

- All agent model requests to continue sending existing `x-pixcode-trace-id` No change of name. `x-trace-id`.
- All agent model requests must be sent `x-request-id`, value is current `ModelStatusContext.requestId`.
- All agent model requests must be sent extra `x-session-id`, take value to the current delegate session id remove the internal `sess_` The value after the prefix.
- All agent model requests must be sent `x-pixcode-session-type`# It's only worth # `main`,`subagent`, `side_chat` or `other`, for service-end statistics and sources of requests for diagnostics.
- Existence Legal `metadata.querySource` Organisation `x-pixcode-query-source`, to filter the service side directly by the call-uses of effect, memory, header generation, etc., without relying on the host session 's rough classification.
- `x-request-id` / `x-session-id` / `x-pixcode-session-type` For observation, audit and request attribution purposes only, and not as basis for assurance, billing, restriction of flow or business routing.
- Fluid `streamText` non-flow `generateText`, autodapter internal retest and primary/submodel call paths share the same header configuration.
- OpenCode Go requests extra dispatch `x-opencode-session`, Current conversation/session Stable attribution ID; The request for the same session remains unchanged.

## Non-target

- Do not change the static configuration of the provider `headers`, avoid cache of session-level dynamic values to projectr registry.
- No change. app/agent Agreement, schema; Current `TraceContext` Supported by Modere request metadata `sessionId`.
- No, I don't. `x-pixcode-trace-id` was replaced by `x-trace-id`.
- No normal OpenCode Zen()`/zen/v1`) or other path to send the header.

## Design

Model Request Header Continue `apps/pixcode-cli/packages/adapters/src/model/runner-options.ts` , and merge:

1. Provider static header enters the request first.
2. According to `ModelStatusContext` Generate observation attributions to header.
3. Attribution Header Overwrite with the same name, secure request level request/trace/session/type Not contaminated with static configuration.

`x-pixcode-session-type` This is the first time that the government has been able to provide information about the type of session to which the request relates. `x-pixcode-query-source` This is the first time that the request has been made, and the two are independent of each other. It can't be based on `sessionId` Prefix, prefix. `querySource` Or a telemetry. `actorKind` Inverse session type. Which of the powers used in the sessions is the third dimension of independence, by `x-pixcode-session-features` Load, see `apps/pixcode-cli/docs/design/v2/model/session-features-header.md`. Runtime in `createRuntimeModel` Harmonize classification when creating a model handle and call on layers to declare only uses; After binding. `generateText`,`streamText`,`bind` Keep classification, title, memory, internal tool request not to be overwritten `other`.

```text
runtime.taskType ──→ session-type ──┐
Caller querySource ─→ query-source ├─→ adapter → HTTP headers
Workspace request scope ──→ other ────────┘
```

| Scope of the request                                              | `x-pixcode-session-type`                                                   |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------- |
| interactive, fork, workflow parent                                | `main`                                                                     |
| subagent child                                                    | `subagent`                                                                 |
| Selfside chat `/side`,`/btw`)                                     | `side_chat`                                                                |
| workflow child, nested workflow child                             | `other`                                                                    |
| Sessions session/goal Title, Memoory, Tool Internal Model Request | Inheritance of the above-mentioned host classification, not related to use |
| Workspace level Repo Wiki, Git file, connection test, etc.        | `other`                                                                    |

(a) A working-area request may borrow a runtime that already exists, but does not belong to the session; Its Model Create Entry Visibility Aspect `scope: "workspace"`, affects only the attribute classification of this model handle and does not modify the runtime configuration or pass it to the projector practice. Default scope is session without adding a white list matching to the use. This change only adjusts the attributions and does not enable previously unused Memory/Title path, without changing model selection, retesting, access, tool execution and UI/Remotely controlled delivery syntax.

`side_chat` Direct Map already available `taskType: "selection_side_chat"`, do not add a permanence type or app/agent protocol field. General requests, campaign, title, memory and tool-in-house requests in this session will be inherited `side_chat`; `querySource` Maintain the original use value and the normal request remains `main_turn`. Workspace independence request remains `other`. A new value addition is required for the recipients of this header service; This warehouse is responsible only for client-to-client delivery and cannot be used to confirm that external services are compatible.

System program does not launch model requests on a stand-alone basis, it classifies as an individual step; The next time a normal tool is called, angent step also continues to use host classification. If old calls do not have a visible classification, adapter only allows to base `agent_step + main/subagent actor` Compatible guidance. The rest of you back up. `other`. The new client sends the header every physical model request; When the old client is missing or the service receives an unknown value, the service should apply `other` The request shall not be denied.

`ModelStatusContext.sessionId` Sources maintained: priority for reading `request.traceContext.sessionId`, Second Read `request.metadata.sessionId`. Agent Runtime wrote to the current when creating root track context `sessionId` The son will inherit it; So the main turn, effect, title generation, prompt environment, Goal adaptation, and tool level two callers will all take the same session header. Internal `SessionId` The type is usually like `sess_xxx`; Strip only the beginning of the writing process. `sess_`, the original value is maintained if the prefix does not exist in the input itself.

`ModelStatusContext.requestId` Sources maintained: priority for reading `request.metadata.requestId`, generated by dapter when no visible value UUID. Writing `x-request-id` Use the same value to ensure that models status events, local logs and actual HTTP Request to have the same id for the requested level.

The new physical request will be updated. `x-request-id`, but the same logic is used `x-pixcode-session-type` It must remain the same. The header does not contain a certificate or user content and can access a unified dissensitized debugging record.

### Query source header

`x-pixcode-query-source` Only from current request `metadata.querySource`♪ By the way ♪ `ModelStatusContext.querySource` (a) To enter a unified header; Not from prompt, session type or `modelCall.operation` Inverse, no new business status or app/agent protocol field.

```text
Caller metadata.querySource
  → Adapter ModelStatusContext.querySource
  → Unify attribution header builder
  → generateText/streamText (reassemble with each retry)
  → Provider HTTP header: x-pixcode-query-source
```

- Value removes the blanks and then transmits them as they are. Allows 1 to 128 ASCII Letters, numbers, underlineds, dots, colons or short-lines. The header is omitted when the value is missing, empty or illicit, and the model request does not fail because of the observation field.
- (b) The list of names for which no use is maintained; The addition of a legal use mark is directly transmissible. Common value as `main_turn`,`subagent`, `compact`,`session_title`,`goal_summary_title`,`project_memory_extract`, `project_memory_dream`,`project_memory_recall`.
- This header retains fields for the request level. Provider Static header (includes) SDK (a) the same name item in the facty default header) is removed by the caseless rule and injected as currently requested; The missing or illicit source cannot be reversed to the static value. Do not change the Durable Configuration.
- The same static value is removed only to `x-pixcode-query-source`; Other header keep the object merge order and SDK Behaviour, the existing case conflict at the attribution point is not adapted to the function.
- Quey source; They also request that their own sources be used. Original `x-pixcode-session-type` Still classified by host, compact can carry `main` and `compact`.
- `skipTranscript` Control only model-io Records, without prejudice to this header; Memory Extraction/Dream Could not close temporary folder:%s Request body do not add `querySource`.
- This field is used only for observation, filtering and auditing and does not participate in assurance, billing, restricted flow or business routing. When the old client lacks fields, the service process the request by source unknown.
- Desktop Local, Remote Workspace, Web/Cell phone call is the same. Agent Adapter; This change does not change `desktop-continuous` / `web-remote-replayable` . There is no UI interactive change either by delivering, queuing or restoring syntax.

### OpenCode Go Session

`x-opencode-session` Only request URL . The host is `opencode.ai` or its subdivisions, and regularize the path as `/zen/go/v1` , and then send it (mind case, allow tail slash). The host + path combination avoids normal Zen `/zen/v1` Or else OpenCode API Wrongly judged as the Go entrance, and without relying on a variable provider id. Reuse Value `normalizeModelSessionIdForAttribution()` Results: priority for use `traceContext.sessionId`, second use `metadata.sessionId` And remove the interior. `sess_`/ Subagent prefix; No session id omitted header. This logic is located in the unified attribution header builder, provider static header still covered by running-time attribute.

## Authentication

- contracts/core Table-driven test overwrites all session task type; Runtime test covers the session title, memory, host(s) requested by tool, generate/stream/bind Segregation from parallel, and work area request continued `other`.
- `side_chat` Overwrite task type map, runtime inheritance, adapter verification, and three API Formatted generate/stream Actual HTTP header; Existing main/subagent/workflow The classification is maintained as original.
- Acapter Monometric Overwrite `generateText` and `streamText` Both `x-request-id`,`x-pixcode-trace-id`, `x-session-id` and `x-pixcode-session-type`.
- Options Monometric Overwrite `generateText` / `streamText` Both requests will be made. `x-request-id` Header cannot overwrite running-time classification with session type, and provider static.
- Retry single-detected cover request update id, session type remains unchanged.
- Query source validates coverage of the main session, compact, title, memory, unknown legal source, empty/unlawful value, static header case conflicts and missing; Adoption of the formal SDK It's... HTTP Requesting capture to cover three types API Formatted generate/stream Path and verify that the source of retry is stable, separated and separated `skipTranscript` Not affecting the header.
- Keeps other attributions of existing cases in case of header case conflicts SDK Merges the result, and validates that the new source does not change the old header.
- OpenCode Go Monocover root/subdomain and `/zen/go/v1` path Boundaries, Normal Zen/Other path not hit, and generate/stream And retry carry stability. `x-opencode-session`.
- Implementation after completion contracts/core/adapters Tests, CLI workspace typecheck/lint, and execute the root directory as required by the warehouse `pnpm typecheck` and `pnpm lint`.
