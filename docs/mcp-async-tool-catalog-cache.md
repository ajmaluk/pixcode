# MCP Dynamic Catalog and Asynchronous Connections

## Contract

Interactive sessions start MCP in the background, and first requests read only published in-memory snapshots. Headless, automation, and idle tasks retain first-send waiting. Connection readiness does not initiate model requests by itself. With ToolSearch on, servers still connecting are written in announcements; with ToolSearch off there are no announcements, and the `WaitForMcpServers` tool and executor waiting inform the model (see "Requests and Search").

```mermaid
flowchart LR
 A[Configuration and plugin file changes] --> B[Asynchronously parse complete configuration]
 B --> C[MCP session reconcile]
 C --> D[Pool leases and adapter connection records]
 D --> E[Ordinary step fixed snapshot]
 E --> F[Tool projection and deferred_tools_delta]
 D --> G[ToolSearch real-time reads and bounded waiting]
```

## Configuration

Configuration identity has one judgment: `mcpConfigKey` (`@pixcode/contracts`) sorts keys, drops undefined fields, and serializes. Pool connection keys, adapter reuse judgments, MCP App connection summaries, and session configuration-change judgments all use it; `{ timeoutMs: undefined }` and `{}` are the same configuration and do not rebuild shared connections.

The CLI in the execution environment watches user and project configurations, plugin installation record `installed_plugins.json`, official-plugin bundled shards, and inline-plugin (user configuration `plugins.dirs`) manifests and MCP declaration files. Desktop sessions read disk configuration; settings pages and plugin operations execute in other CLI processes, making file watching the sole cross-process propagation path.

Watch only commit points, not cached-plugin and official-plugin directory contents:

- Cached-plugin directories are written only by installation and update flows (`activateDirectoryAtomically`, with authoritative state `installed_plugins.json`), ending by writing installation records; uninstall deletes installation records; enable/disable writes user configuration. Official-plugin directories release at app startup, ending by writing bundled shards. Every effective change in those directories therefore accompanies a watched-file change, and loaders subsequently reread fully to obtain new directories.
- Plugin directories read during uncommitted transactions are unstable, and loaders retain the last stable execution configuration; writing installation records at commit triggers the next reread, converging results to the new generation.
- Inline plugins have no commit points and developers edit their files directly, so their manifests, MCP declaration files, and transaction records continue to be watched.
- Constraint: future flows writing cached-plugin or official-plugin directories must end by writing `installed_plugins.json` or bundled shards, otherwise open sessions cannot see the change. Directly hand-editing files in cache directories does not hot-apply.
- Watch count is unrelated to installed-plugin count. Before the fix, each plugin occupied about 3 directory anchors (version-directory parent, plugin root, manifest directory), with 26 plugins using about 84 watchers; new sessions acquiring configuration sources serially waited for those watchers to become ready, and sessions in different workspaces each built another set.

Watch rules:

- Anchors take existing directories containing files. When directories do not exist, search upward only within known roots containing the file (working directory, user configuration directory, plugin storage root); outside roots are not watched, and large directories such as the user directory are not watched. Inline-plugin roots' parent directories enter watching through transaction-record files (`.<name>.transaction.json`) to discover atomic renames; other anchors do not additionally watch parent directories.
- File events only invalidate configuration; after 300 ms without new events (trailing debounce, no maximum wait), serial drain rereads complete configuration; continuous atomic replacements ultimately publish the last write. Native events missing filenames invalidate by anchor. Debounce decides only when to read, not state: every read is full and content-compared, so removing timers leaves final state unchanged.
- When watchers error after readiness, schedule one drain immediately (no debounce) for drain to rebind; errors during binding do not proactively schedule and rebind at the next disk read. Failed bindings do not count as covered. Configuration is not polled.
- When a watcher with the same anchor and identity fails twice (counting before and after readiness), stop watching and log warn without rebinding; file events after stabilization reset the count, and identity changes or entry rebuilds retry, with new sessions still reading latest configuration after watching stops. See [Skill Live Catalog · Watch Scope](./skills-live-catalog.md# Listening Scope) for rules. Before the fix, post-readiness error rebinding had no cap; persistent failure kept drain from ending and held up new-session creation.
- Watch establishment has a 1-second total timeout: per-anchor stat and waiting for watcher readiness or error within one binding share the same deadline; timed-out anchors circuit-break, stop watching, and log one warn (`MCP configuration watcher bind timed out`) without scheduling rebinding; circuit-breaking follows entries, and new sessions still fully read latest configuration after watching stops. Timeout decides only whether watching continues, not configuration content. See [Skill Live Catalog · Watch Scope](./skills-live-catalog.md#Listening scope) for rules. Before the fix, slow network-disk responses could hang stat or leave watchers neither ready nor erroring, with unbounded binding making new sessions wait indefinitely.
- Anchors, binding, debounce, drain, and process-level registry are generic watch primitives; [Skill Live Catalog](./skills-live-catalog.md) reuses the same primitives with independent entries and loaders. The primitives additionally support directory entries (watching only direct subdirectory additions/removals), which MCP does not use; MCP watch sets, boundaries, and behavior are unchanged.

Within the same CLI process, sessions with identical loader inputs share one configuration source (the process-level registry is created and injected by the entry, not a module-global singleton):

- Shared keys include all loader inputs by value: configuration-file paths, user-configuration paths, fallback paths, plugin storage roots, official-plugin roots (order retained), explicit server maps (using `mcpConfigKey`), working directory, environment variables, and default-enabled plugins (converted to ordered arrays). Keys include environment variables and record only their hash.
- Each session holds a view: built-in servers, computerUse, explicit enabled, and broker injection compute within the view; all views share the same raw load result, so official CUA server identity judgments are unchanged. A view notifies its session only when its own computed result changes by content. One view's computation error skips only itself without affecting other views; computation errors during acquisition release that registration's reference.
- Acquiring a view first registers a reference, then skips the debounce timer and reads disk immediately until no pending reads remain, then reads the snapshot and subscribes in the same synchronous step. New sessions therefore always see the latest disk state.
- View close is idempotent release; releasing the last view closes watchers and timers. First-load failure deletes only that entry, all waiters receive the same error, and the next acquisition reloads. Process-exit cleanup force-closes the registry. Entries without injected registries (TUI, headless) each build private configuration sources per app under the same rules.
- Each model-request step reads only the session in-memory snapshot without file IO.

First load and hot updates call the same asynchronous loader, and the configuration source's first snapshot is the first-load result. Loader rules:

- A single MCP server warning skips only that item; file-read, JSON, or whole-schema errors retain that source's last valid result. Last valid results and stable plugin configurations commit only when load results are adopted (becoming the current snapshot, with content possibly unchanged); reads superseded by new events mid-drain do not change the next fallback basis.
- Plugin manifests take the first existing file in fixed order; invalid files skip that plugin, matching startup plugin-discovery rules.
- Plugin installation directories and `installed_plugins.json` share the same atomic-transaction judgment: during transactions, committed sources can be identified from backup without publishing backup execution paths; existing sources retain last stable execution configurations only while transactions are incomplete.
- Data directories are created only when MCP features are on, plugins are enabled, and MCP servers are declared. Optional filesystem workspace directory read failures skip only that directory and log warn.
- Single-plugin variable-expansion or data-directory preparation failures remove only that plugin's results. Startup plugin loaders likewise isolate errors by plugin, so one bad plugin cannot fail session creation.
- Reading configuration files (with last-valid-result fallback), parsing and merging configurations by startup-configuration rules, plugin candidate and enablement judgments, and watching only inline-plugin files are extracted into shared configuration and plugin-manifest reads; Skill Live Catalog uses the same rules to decide plugin enablement and skill roots.
- Load warnings (configuration read failures, invalid manifests, plugin MCP diagnostics and preparation failures, unreadable filesystem directories) are logged when results are adopted, only for entries absent from the last adopted result; repeated configuration saves with unchanged warnings do not log again.
- Project files (configuration paths other than user configuration) use the same project allow-list parsing as startup configuration ([Project Configuration Trust Boundary](./security/deep-link-project-trust-boundary.md)): only extension declarations and enablement count, while runtime parameters such as `features`, `plugins.enabled`, and `plugins.suppressedBuiltins` have no effect; illegal runtime-parameter values do not invalidate MCP declarations in the same file. The same shaping rules as startup configuration then apply: Hook declarations and `plugins.dirs` are removed, and relative stdio `cwd` resolves against the project root. Project configuration cannot introduce plugin root directories.
- Each configuration file merges wholly by scope priority (project above user), same as `createConfig`: top-level fields a file does not declare do not override lower-priority files. For example, if user configuration disables `features.mcp` and project configuration declares only `plugins.enabledPlugins`, MCP remains off. Nested-object merge rules also match `createConfig` (see [Configuration Merge Legacy Issues](./issues/config-merge-legacy/01-nested-fields-replaced-by-higher-layer.md)).
- When a configuration file has no servers, its registered fallback file is read: `<working directory>/.pixcode/config.json` falls back to `<working directory>/.agents/mcp.json`, and user configuration falls back to `~/.agents/mcp.json`.
- Each server is source-tagged by its file: project files and their fallbacks are `workspace`, user configuration and its fallback are `user`. Plugins and built-in servers keep their own sources, and explicitly passed maps keep caller tags. The workspace guard judges only by this tag and its own project declarations: servers tagged `workspace` without matching project declarations are all rejected and shown untrusted. For example, when other project files already declare servers, entries read via fallback `.agents/mcp.json` because `.pixcode/config.json` is empty fall into this case.

Without an explicitly passed server map, execution-environment disk configuration is read; explicit maps retain their original override semantics. Apart from source tags, loader first-load results match `createConfig` + plugins + built-in servers (locked by consistency tests).

## Ownership

```text
session (owner) -- configuration subscription / reconcile --> pool lease --> adapter connection record
fork (owner)    -- independent connection
subagent / workflow child -- borrows parent port (port carries borrow mark, scope frozen at creation)
```

Ownership is determined by the port itself: borrowed ports carry an unforgeable mark, and runtime uses it to skip configuration subscription, cache publication, and lifecycle calls without passing separate ownership parameters. Borrowed ports only read frozen scopes, subscribe to no configuration, and cannot converge or close parent connections.

New children wait only for still-pending servers they need, at most 30 seconds, ending early on server failure, without waiting for unrelated slow servers. "Needed servers" are the union of servers referenced in `mcpServers` and `tools` (`mcp__x__y`, `mcp__x`, `mcp__x__*`), with model-visible names mapped back to configuration names by whole name segments: no substring matching (`mcp__git__x` does not equal github), case-insensitive (same as subagent MCP capability checks); `mcp__*` and `*` trigger no waiting. Borrowed scope remains determined only by `mcpServers` and frozen at creation: servers connecting after waiting ends do not enter scope. Workflow children without scope do not wait for MCP, and servers still pending at creation do not enter their borrowed scope. Borrowed-port read paths retain source-consistency filtering: when parent connections have confirmed source changes, tools in old scopes leave borrowed catalogs.

## Connection Records

```text
records[name]: each connection creates a new record; generation serves only MCP App invalidation notices and late-task discarding
  connecting -- (sole committer: end of startConnection) --> connected / failed / disabled / untrusted
     ▲  Recovery (remote unexpected disconnect, built-in stdio process unexpected exit): new record retains old tools, at most 5 times, intervals 1/2/4/8 seconds, no interactive authorization prompt
     │                                    onerror classification:
     └──── invalidate ◄──────────────────── ├ HTTP session expiry -> invalidate
           Other stdio: failed (unexpected_disconnect) ├ HTTP GET event-stream open failure -> log only
                                             ├ SSE event-stream error -> invalidate
                                             └ 3 consecutive network errors -> invalidate
```

- Connection stage, effective catalog, and current connection task are held by the same server record. Readiness publication completes once after discovery succeeds, lifecycle handlers are installed, and the record is still current. Failures commit only once at connection-task end, and subscribers see only one terminal notice.
- New connections synchronously register connecting records, then close old record objects; close tasks and late results handle only old objects. Each new record increments generation, with multiple attempts within one recovery sharing that generation; record invalidation (stdio unexpected disconnect entering failed, explicit disconnect, adapter close) also increments generation. Every increment notifies MCP App connection invalidation.
- HTTP/SSE unexpected disconnects retry in the background at most 5 times; pending retains the last valid catalog, publishing failed and clearing the catalog only on exhaustion. Errors requiring interactive authorization during recovery end recovery immediately with failed and `failureKind` `oauth_authorization_failed`, appearing to the model as needs-auth.
- When stdio server processes with runtime source `builtin` exit unexpectedly or ping fails, the same background recovery applies. Source `builtin` includes host-injected `node_repl` and MCP servers declared by official-marketplace (`pixcode-plugins-official`) plugins; official-plugin HTTP servers use the HTTP recovery above and are not subject to the restart cap below. Recovery: retain catalog, restart immediately, at most 5 times. The same server auto-restarts at most 5 times within 10 minutes; beyond that it stops auto-restarting and enters failed (`unexpected_disconnect`) while retaining the catalog: tools remain in the session view, and the next execution admission (or MCP App open) restarts once as an ordinary connection with the catalog unchanged during reconnection; if that restart fails, the catalog clears as an ordinary failure. Non-recovery connections (configuration changes, explicit reconnects, execution-admission reconnects) restart counting. `node_repl` is not listed on settings pages, so users cannot trigger reconnects manually. Other sources' (user, workspace, third-party plugin) stdio servers still enter failed directly and clear catalogs on unexpected exit.
- Other stdio disconnects or ping failures enter failed (`unexpected_disconnect`) directly without background self-healing; catalogs clear and tools leave the session view at the next ordinary step. Until then, this step's registry still has their tools, and model calls reconnect once as ordinary connections at execution admission (explicitly disconnected `disconnected` records behave the same), executing normally if connected and otherwise returning "disconnected" text. After tools leave the session view, configuration changes (settings-page toggles), explicit reconnects (TUI `/mcp connect`, opening MCP Apps), or new connections restore them; `isolation: "workspace"` shared connections reuse this failed record in new sessions without reconnecting for it.
- Only two failures retain the last valid catalog: authorization failure (`oauth_authorization_failed`), and `builtin`-source stdio servers' unexpected disconnects after exceeding auto-restart caps (see the `builtin` item above). On authorization failure tools remain listed, calls return needs-auth text, and no revocation or recovery announcements occur. At next tool-execution admission they reconnect as ordinary connections (MCP App reads do not trigger): first with the latest credentials (other processes, e.g. settings pages, may have completed authorization); if authorization is still needed, another interactive authorization round starts. Other failures clear catalogs normally. Servers never connected at session startup have no catalog to retain and can only reconnect explicitly.
- Streamable HTTP onerror classifies by structured errors: POST 404 with a session ID present at call start, or 400 bodies indicating nonexistent sessions, count as session expiry; GET event-stream open failures (any status, including 404/405) only log debug, with GET stream breaks reopened by the SDK itself without rebuilding clients. SSE onerror receiving `SseError` (event-stream break) invalidates immediately because the SDK dispatches no onclose for SSE breaks. Fetch-layer network errors (structured error codes) and event-stream body errors count as server unreachable after 3 consecutive occurrences, with any HTTP response resetting the count; counting lives in the fetch wrapper layer shared by HTTP and SSE.
- Interactive authorization is allowed only at first connection, explicit reconnects (settings-page validation), and tool execution (calls encountering 401/insufficient_scope, or execution-admission reconnects after authorization failure).
- `tools/list_changed` during discovery only marks dirty; after ready commits it continues through the same refresh entry. Refresh is single-flight with bounded retries (at most 3, intervals 1 and 2 seconds), retaining the old list and dirty on failure. Snapshot reads trigger no I/O; `listTools()` only reads current snapshots.

Explicit validation (settings-page refresh) is decided by the adapter:

- When connected, ping. Ping failures share the disconnect invalidation entry: HTTP/SSE and `builtin` stdio under restart caps enter background recovery without interactive authorization prompts, and this refresh reports only the recovery record's current state without replacing recovery or waiting for it to end; other stdio enters failed, after which this refresh reconnects as an ordinary connection with interactive authorization allowed.
- When records are not connected (failed, disconnected), reconnect with interactive authorization allowed. So after background recovery ends for authorization (failed, `oauth_authorization_failed`), users refresh once more to start interactive authorization.
- Connecting, disabled, and untrusted return only current state.

The pool only manages leases and forwards explicit validation.

## Tool Calls

Model tool calls set no connection barriers and late-bind current clients at execution. Before calls, only checks run: leases still point to the connection, `mcpConfigKey` is unchanged, state is connected, and tool names exist. After permission or hook waits, handlers recheck target validity under the same conditions.

The workspace trust guard executes configuration changes serially, each in two stages: admission judgment first (reading trust records), then waiting for connection completion. Tool calls, resource requests, and pings wait only for the in-progress admission judgment to end, then execute by current admission results:

- They do not wait for other servers' connections. Calling connected A does not wait because B is still handshaking.
- They do not fail because of queued configuration changes. Before changes start, calls use current connections; when changes alter target-server configuration, old connections close at effect time and in-flight calls follow the connection-close rules below. Queued changes do not start new-configuration processes without admission.
- Calls arriving during admission judgment (the same server's record first set pending review, then released) wait for that judgment to end without reading intermediate states.
- Whole reconcile first releases workspace servers, then after other servers handshake revalidates admission and reconnects. During this period calls to workspace servers wait for reconnection and execute afterward without landing on released connections; user- and plugin-source servers are unaffected.

```mermaid
sequenceDiagram
 participant C as Caller
 participant A as adapter
 participant S as HTTP server
 C->>A: callTool (current client, record whether a session ID exists)
 A->>S: POST tools/call
 S-->>A: 404 (session expired)
 A->>A: onerror invalidates first, creating a new record
 A->>A: wait for current record's connection task (sharing the call deadline)
 A->>A: check adapter not closed, same configuration key, connected, tool exists, lease still valid
 A->>S: retry once on the new client
 S-->>C: result
```

Automatic retries occur at most once per call, only for Streamable HTTP, under either condition:

1. Session expiry: POST 404 with a session ID present at call start; or 400 bodies matching `Server not initialized`, `No valid session ID`, or `Mcp-Session-Id header is required` (case-insensitive). Servers express session invalidation only in text, and these two text judgments are exceptions to the "do not use error text for flow judgments" rule.
2. Connection close: local ConnectionClosed, or JSON-RPC `-32000` with messages containing `Connection closed`.

Duplicate execution is a known consequence: one session expiry closes the old client, all in-flight calls on the same client receive ConnectionClosed and each retries once; long calls may execute twice. The third consecutive network failure likewise synchronously closes the old client: the triggering call and other in-flight calls receive ConnectionClosed together and each retries once.

No retry for: server JSON-RPC errors (including `-32000 Not connected`), lost responses, HTTP 500, 404 without assigned session IDs, timeouts, and SSE/stdio connection closes. Reconnection wait is `min(reconnection wait cap, call remaining budget)`; if configuration is replaced during waiting, this lease no longer holds the server, or the adapter closes, the original error returns directly; when leases close wholly (session close), calls cancel with callers. If reconnection still has not connected at the wait cap, the original error likewise returns; only when calls' own budgets expire first is tool timeout reported.

When tool calls encounter 401/insufficient_scope, HTTP/SSE servers using authorization-code OAuth (including URL-only servers with server-declared OAuth) execute interactive authorization through the same reconnection path (step-up merging scopes) and retry once on success; official authentication, `client_credentials`, and servers with static Authorization headers do not start interactive authorization and return original errors. Conditions match connection-time interactive authorization. Concurrent 401s share one connection task. When authorization enters waiting-for-user state (authorization link published), triggering calls end immediately with needs-auth text without waiting for timeout; authorization continues in the background for at most 5 minutes, and users can open the same link in settings pages to complete it. Caller cancellation or timeout ends only this wait without cancelling shared tasks or producing unhandled rejections.

MCP App calls retain connection barriers: calls fix connection identity and generation at App open, reject after generation changes, never auto-retry, and perform no authorization recovery during calls.

## Resource Subscriptions

Subscription intent's sole source is live MCP App instances on the host; the adapter records only "confirmed subscriptions on the current client". On connection generation changes the host closes instances and unsubscribes by instance prefix; the adapter does not replay old subscriptions on new connections.

```text
Connection G1 disconnects -> adapter builds connection G2, generation +1
   ├─► onAppConnectionInvalidated(G1)
   │      └─ Host: close App instances on G1 -> unsubscribe by instance prefix -> desktop shows error card
User clicks "Retry" -> host opens a new instance
   ├─ Connection available: subscribe on G2, confirmation state belongs to G2
   └─ Connection unavailable: first wait for existing connection tasks (session recovery earlier than handshake completion is not misjudged as failure);
      still unavailable (e.g. failed after stdio crash), reconnect once and wait within budget; only if still unavailable afterward report -32001
```

Connection summaries are read once before and once after issuance: issuance rejects when sessions closed or replaced, or connection identity or generation changed. Open requests have no cancellation channel (protocol parameters contain no operationId), and waiting is bounded only by reconnection budgets.

- Registries distinguish successfully registered entries from incomplete applications by subscriberKey. Cancellation or failure revokes only this application; repeated or concurrent same-key applications cannot delete other applications or prior successful registrations; explicit unsubscribe or scope cleanup invalidates old applications, and late completion must not revive them.
- Current connection records save remote confirmations (subscribed, unsubscribed, unknown) and per-URI serial tasks. Errors servers explicitly answered keep original confirmation states; after other RPC failures confirmations become unknown and next applications reconfirm. Unsubscribe completion records only after unsubscribe requests truly send.
- Leases record (uri, subscriberKey) pairs registered through themselves. Lease release or switching to another connection unsubscribes only these keys, not by session prefix: when the same session reopens, old and new leases may briefly coexist, and new leases' subscriptions must not be taken away by old leases.

## State Classification and Model Reminders

`classifyServer(config, name, row)` is the sole availability judgment; catalog reads, state facts, execution admission, error text, and revocation reasons all read only it:

| Result           | Condition                                                                               | Model-visible                                   |
| ---------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `not_configured` | Server absent from configuration                                                        | Revocation reason                               |
| `disabled`       | MCP master switch or server switch off, or state disabled                               | Revocation reason                               |
| `absent`         | Server in configuration but no connection record (lease released or not yet started)    | Not reported; call errors use disconnected copy |
| `pending`        | State connecting with no authorization wait                                             | pending segment                                 |
| `needs_auth`     | Authorization wait present (authorization), or failed with `oauth_authorization_failed` | needs-auth segment                              |
| `failed`         | failed, disconnected, untrusted, `official_origin_untrusted`                            | failed row (delivered definitions not revoked)  |
| `connected`      | connected                                                                               | Tool catalog                                    |

State facts are `{ pending, needsAuth, failed }`: pending sorts by code points; needsAuth sorts by code points; failed lists ASCII names first (localeCompare among themselves), with non-ASCII names sorting by code points among themselves. Source indexes and permission denials compute revocations only in memory without persistence. Diagnostics redact once at fact boundaries.

The needs-auth segment goes before the failed segment:

```text
The following MCP servers require authentication before their tools can be used:
<names>

The authorization cannot be completed from this conversation. If the user's request depends on one of these servers (even if they didn't name it explicitly), or they ask about it, tell them that it needs to be authorized — via the MCP server settings in PixCode — and that the capability is unavailable until they do. Otherwise carry on with the request and do not mention these servers. Do not ask the user for authorization codes, tokens, or callback URLs.
```

Beyond 30 names, join with `, ` and append `…and N more`. ToolSearch no-match results attach only pending and failed facts.

Announcement rules:

- Announcements generate only when the request's ToolSearch mode is not off and control tools are available; generated announcements hide from projections only when request mode is off. State changes while ToolSearch is temporarily unavailable generate no announcements, and sent bytes remain unchanged after recovery.
- Unchanged names with changed states also produce announcements; same states deduplicate. Announcement bodies carry current pending, needs-auth, and failed facts.
- Compact rebuilds compare only tool names: they write no MCP state keys, compute no revocations or recoveries, and render no state segments. The next ordinary collection after compact compares against the last state in retained history.
- The old `toolSearchAnnouncement` strict schema still contains only three name arrays; MCP state lives in loose metadata's `toolSearchMcpDelta` key, with unknown fields discarded on read.
- Only tool-name changes write `toolSearchAnnouncement`. Announcements with only state, revocation, or recovery do not write that key, only `toolSearchMcpDelta`. Readers recognize announcements by "either key present": off-mode hiding, mode-based rerendering, empty-body filtering, cold recovery, and state accumulation share the same judgment. Fix rationale: old versions rerendered bodies from the three name arrays; when all three were empty they produced empty bodies, then errored `System reminder body cannot be empty` (measured in v3.16.3), leaving downgraded sessions unable to continue. Without writing that key, old versions restore these records as ordinary synthetic text without erroring; the cost is old versions send bodies as user text without system-reminder wrapping and do not hide them in off mode (measured in v3.16.3).

Execution-time unavailability splits into two paths:

- Tool absent from this step's registry, named `mcp__<server>__…`:
  - The latest view already has the tool (server connected after this step): execute immediately via the normal path, with permissions and Hooks as usual. Selection rules (allow/deny, official CUA, model visibility) match next-step registration; this step's registry is unchanged.
  - The owning server is in first connection (connecting, no tool list yet, not authorizing), and this session has not waited out this connection: wait for it to leave connecting state, with calls in the same assistant reply sharing a 10-second budget; execute when the tool appears. If the full 10-second wait times out without appearance (judged by wait result, not wall clock), record this connection and never wait for it again. Recovering servers retain tool lists and do not take this wait.
  - Other cases or tools still absent after waiting: `<tool_use_error>Error: No such tool available: <name><suffix></tool_use_error>`. When the main agent's tools for this request include `WaitForMcpServers` and the server is still connecting, the suffix is `. The MCP server '<server>' is still connecting. Call WaitForMcpServers to wait for it, then try again.`; otherwise only MCP tools this session announced or delivered append reason suffixes, chosen as fixed text by `classifyServer` results.
- Tool no longer in registry and name is not an MCP tool: same error above, no suffix appended.
- Tool still in registry but connection unavailable at execution: return one fixed text by `classifyServer` result.

## Historical Definitions and Request Projection

Native requests distinguish delivered definitions from historical references still needing replay:

- Deferred tools: record only definitions referenced and sent with defer_loading.
- Resident MCP tools: record and freeze at first appearance, sending recorded definitions thereafter. MCP records without references are resident records, with record order equal to first-appearance order.
- Resident tools leaving catalogs (including revoked ones) redeclare as non-deferred with bytes identical to previously sent definitions; tools still in registry but filtered this round are excepted. Position: in record order after the previous resident tool still in the request; with none before, before the first MCP tool; with no MCP tools in the request, at the end. Tool order changes once at departure (cache invalidates this once), then stays unchanged. Model calls to these tools receive "does not exist" errors and owning-server reasons.
- Revocation eligibility: referenced retained names plus names in resident records. With only announcement names and no delivered definitions, no "ignore prior definitions" revocation instructions generate.
- Input validation still uses live definitions. The model sees frozen definitions while live definitions at execution may be stricter; mismatches return errors from server or local validation.
- Compact carries deferred records corresponding to retained-segment references, plus departed, unrevoked resident records (`not_configured` carried as usual). Resident records still in catalogs are not carried; the first post-compact request rerecords by live definitions.

Request preparation is pure projection, simultaneously returning this delivery delta. Effective assistant or retained partial commits write existing internal-history metadata; estimates, unsent requests, and failed requests without effective responses do not commit. Delivery records' MCP sources write only `serverName` and `toolName`.

Persistence reads do not use strict: delivery records, state, and revocation deltas discard unknown fields on read; revocation reasons accept arbitrary strings, unknown reasons count as "revoked", and compact does not carry them. Thus after new versions add fields or reasons, downgrade reads do not drop whole records. Writers write only the fields above. Cold recovery, rewind, and fork rebuild by current history branches without new database tables. Local retains existing schema expansion and wrapper call protocols.

## Requests and Search

A single normalInputPreparationPending controls preparation after new inputs, guides, and complete tool batches: consume snapshots, generate tool sets, collect attachments. Retries, model downgrades, continuations, and reactive compact retain original snapshots.

ToolSearch is available even with only pending servers. Execution reads the latest scoped catalog; keyword hits return immediately, including tools retained in pending. No matches or select missing items refresh first, waiting at most 5 seconds while related servers remain pending before searching again; explicit targets do not wait for unrelated servers. Waiting reuses connection tasks without initiating connections or authorization, and cancellation ends only this wait. ToolSearch treats only complete service names or explicit `mcp__` prefixes as naming.

Cached descriptions are explicitly marked display-only and scheduled as non-read-only, non-concurrent, possibly destructive; parameter and permission validation runs after first obtaining live definitions. Known live definitions' real tightening still rejects this batch's calls.

### When ToolSearch Is Off: WaitForMcpServers

When request-resolved ToolSearch mode is off there are no announcements, and `WaitForMcpServers` is the sole still-connecting hint:

```text
This step's state facts have pending, or this session's main-agent requests already sent it --> add to tool list (latched, retained afterward)
Model calls WaitForMcpServers({servers?}) --> wait for targets to leave connecting state (≤5 s) --> report state line by line
Model calls tools of servers still in first connection --> executor waits ≤10 s (see "Execution-Time Unavailability")
```

- Visibility: judged by this step's state facts, with retries and continuations seeing the same list. It does not appear when ToolSearch is available (native, local). Latching sets only in main agents' ordinary requests, lives in memory, and cold recovery does not retain it: after recovery without pending, the tool disappears once. Subagents judge only by their own pending. Model-less tool lists (persisted records, subagent inheritance) include it only with pending or latched state. Sessions without MCP never show it, with tools-segment bytes unchanged. Tool allowlists excluding it also hide it, and execution-error suffixes do not point to it.
- Position: enters the name-sorted tool list.
- Definition (fixed bytes). description:

  ```text
  Wait for MCP servers that are still connecting and whose tools are not
  yet in your tool list. Pass `servers` to wait for specific ones, or omit
  it to wait for all pending servers (once none is pending, a call without
  `servers` reports any server that failed to connect or is not configured).

  If the user's request needs tools from a still-connecting server, call this
  tool to wait for it. Once it connects, its tools will be added to your tool
  list and you can use them directly. Returns ready=true when servers are
  ready, ready=false if they failed to connect, need authentication, or are
  disabled.

  You do not need to ask the user for confirmation to use this tool.
  ```

input schema: `{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","properties":{"servers":{"description":"Server names to wait for (default: all pending)","type":"array","items":{"type":"string"}}},"additionalProperties":false}`. Read-only, non-concurrent (not executed in streaming phases), no approval needed, no side effects.

- Targets: with `servers` passed, match by configuration names or model-visible names; without it, take all pending when pending exists, otherwise all failed servers. Official Computer Use tools are provided as `mcp__computer-use__*` with connection-record names carrying plugin namespaces; in name matching and executor server lookup by tool name, `computer-use` also corresponds to this official server.
- Waiting: while targets still include pending, wait at most 5 seconds; ending when servers leave connecting state or publish authorization links, without initiating connections or authorization, and cancellation ends only this wait.
- Results: group by targets' current classification, one line per group, omitting empty groups:

  ```text
  ready: <true|false>
  Connected (their tools are now available — call them directly): <names>
  Failed to connect: <names>
  Still connecting (try again or proceed without): <names>
  Needs authentication (ask the user to authorize them in the PixCode MCP settings): <names>
  Disabled (ask the user to enable them in the PixCode MCP settings): <names>
  Unknown (no MCP server with this name is configured): <names>
  ```

Configured servers without connection records fall into Failed. Only when all targets are connected is `ready: true`; otherwise the same text returns as an error result (`is_error`).

## Cache

Protocol entries (CLIs started by Apps via PixCode Protocol) create shared connection pools when MCP features are on and enable in-process stdio caching by default, still actively connecting in the background after hits; TUI and headless do not use this cache. The cache only supplements catalogs current valid pending connections do not yet know; no connection records, lease releases, final failures, and valid empty lists cannot fall back to cache. Capacity 32 entries, TTL 30 minutes, 2 MiB per entry, 16 MiB total; remote does not use local catalog caches. The cache holds no clients and serves as no execution or permission fact.

## Acceptance and Deferrals

Write failing tests before implementing. Core regressions:

- Connections: stateful HTTP returning 404/405 for GET still connects; identical configurations with different serialization initialize once; recovery-period 401 opens no authorization pages; each failure notifies once; stdio ping failures enter failed; `builtin`-source stdio processes retain catalogs and restart after unexpected exits, entering failed after 5 failures, with a 6th exit within 10 minutes no longer auto-restarting but retaining catalogs and restarting at next execution; 3 consecutive network errors trigger recovery, with one intervening response resetting.
- Calls: transparent success after session 404; 400 session bodies, ConnectionClosed, and `-32000 Connection closed` retry once; long calls in flight while another request triggers 404 execute twice; JSON-RPC errors, lost responses, 500s, and 404s without session IDs do not retry; configuration changes, lease releases, and adapter closes during waiting do not retry; reconnection waits reaching caps return original errors; concurrent 401s share one authorization; after authorization links publish, triggering calls immediately return needs-auth; authorization failures retain catalogs and next executions reconnect with latest credentials.
- Apps: post-generation App calls reject without retry; opening instances after stdio crashes can reconnect.
- Subscriptions: server-answered errors retain confirmation states; lease releases unsubscribe only keys registered by that lease; completion records only after real unsubscribes.
- Model-visible text: unregistered and registered error paths, needs-auth segments, sorting, deduplication, and no state replay after compact.
- Delivery: resident-definition bytes freeze across schema changes; departed resident tools redeclare in place; compact carries resident records.
- Configuration: no watchers above root directories; cached-plugin directories stay unwatched, with installation-record changes reading new directories and inline-plugin directories still watched; watchers rebind after errors; both atomic-transaction entries reach consistent conclusions; first-load consistency; one write loads once; same-key sessions share watchers; acquisition reads latest disk state; repeated closes release once; project-configuration `features` and plugin global switches have no effect, with same-file servers still loading when runtime parameters are illegal; fields project configuration does not declare do not override user configuration.
- Subagents: subagents writing only `tools` wait for referenced pending servers; `mcp__*` does not wait for unrelated servers; names map exactly.
- Connecting (ToolSearch off): `WaitForMcpServers` appears only with pending and latches after sending; definition bytes and ordering are fixed; result group text and `is_error`; unregistered tools wait for first connections, share 10 seconds within replies, stop waiting for the same connection after full waits, and do not wait during recovery; timeout suffixes point to `WaitForMcpServers`; servers connecting after steps execute directly.
- Trust guard: calls do not wait for other servers' connections; queued configuration changes do not fail calls; calls arriving during admission judgment wait for judgment to end; workspace-server calls during reconcile wait for reconnection.
- Downgrade: state-only announcements do not write `toolSearchAnnouncement`; off hiding, rerendering, empty-body filtering, cold recovery, and state deduplication are unchanged for such announcements; v3.16.3 reads such records without erroring.

MCPW01–10 use real controlled stdio/HTTP/SSE servers, verifying Native/Local final provider content, desktop/mobile events, and plugin UI; they remain manual-review/pending without automatic promotion.

Deferrals:

- 30-second wall-clock timeout (progress-reset total budget).
- Subagents inheriting main agents' `WaitForMcpServers` latches.
- Resident-tool latch and `tool_addition` surfacing; DeferredToolPlaceholder.
- Configuration priority and same-name deduplication; cache default adjustments; refreshing remaining plugin components on reload (Hooks, plugin Agent definitions). Plugin skills already take effect with live catalogs; see [Skill Live Catalog](./skills-live-catalog.md).
- Third-party stdio background self-healing (`builtin`-source stdio servers already auto-restart); Local-mode historical bytes.
- Servers never connected at session startup and stuck at needs-auth from authorization failure: no catalog to retain, models cannot call them, explicit reconnects only.
- Workflow children without scope do not wait for MCP.
- server instructions; generic capability frameworks or database tables.
