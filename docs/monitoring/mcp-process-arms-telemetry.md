# MCP Process ARMS Observability

## Status

- Scope: Agent Inside MCP connection pool / stdio transport, PixCode Protocol Dynamic Notifications, Host Forwarding and Desktop Main ARMS Report.
- Level of change: `commit-effect`(New low frequency, side-time observation).
- No change. MCP Connections, tool calls, session recycling, desktop continuous or mobile capable delivery syntax.

## Objective

Three types of life cycle retained ARMS (a) Events; Resource events are described in the following migration:

| Events                     | Trigger                                               | Questions answered                                                            |
| -------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------- |
| `perf_mcp_process_start`   | Formal stdio MCP Complete Connection and `tools/list` | Each MCP How many times have you started successfully, Crash rate denominator |
| `perf_mcp_process_crash`   | Connected stdio MCP Unexpected exit                   | What kind? MCP Collapse, exit features and running hours                      |
| `perf_mcp_session_startup` | Session First MCP Startup snapshot                    | Number of sessions, connections, processes and failures per session           |

HTTP/SSE MCP No local OS subprocess, no process start/crash With a sample of resources, but will enter `perf_mcp_session_startup.configured_count/connected_count/failed_count`.

## Security markings

- `mcp_source`: into three categories by operational distribution channel: built-in host MCP and PixCode Official Marketplace (`pixcode-plugins-official`, with Builtin Plugin and CDN Plugin) by declaration MCP Unite As `builtin`; Personal Source / Inline Plugin Declarations MCP Yes. `plugin`; Users, Projects, etc. MCP Configure As `custom`. Plugin Runtime namespace only expresses tool naming space, not just by `plugin:<pluginName>:<serverName>` Inference of distribution channels; Plugin Localer must be attached after public configuration verification runtime-only The field is not accepted.
- `mcp_id`: Same MCP Steady within current installation. Internal `node_repl` Use public ID `builtin:node_repl`; PixCode Official Marketplace Plugin Use public information `builtin:<pluginName>:<serverKey>`; Personal Source Plugin & With User Configuration MCP Continued use of equipment salt HMAC After `plugin:<digest>` / `custom:<digest>`. Every ID published `:` Sub-paragraph retained only `[A-Za-z0-9._~-]` other UTF-8 Byte uppercase `%HH` Encoding, so readable, reversible, does not send control characters directly to ARMS.
- `mcp_instance_id`: random IDs generated every time a formal stdio connection is successful; Reconnecting will create new IDs.
- Divide PixCode The official market is open. `<pluginName>:<serverKey>` I'm sorry, I'm sorry. ARMS Prohibits uploading original server name; command, args, cwd, workspace identity/path, env, header, stderr and PID Uploads are always prohibited.
- Local structured logs are also recorded `mcp_id`,`mcp_instance_id` with original server name / PID- For counter-checking.

## Incident compacts

### `perf_mcp_process_start`

- `group=stability`,`value=1`.
- Fields:`mcp_id`,`mcp_instance_id`,`mcp_source`,`mcp_isolation`, `runtime_surface`,`platform`,`arch`.
- Only final session transfer successfully connected and completed `tools/list` Later. Version negotiated probe not distributed.

### `perf_mcp_process_crash`

- `group=stability`,`value=1`.
- Field: Re-start identification, add `exit_code`,`signal`,`uptime_ms`, `affected_session_count`.
- Sends only once a stdio example of started. Active, session close, idle recycle, app quit/update None of them are crash.
- MCP Process crash rate:

  ```text
  distinct crash.mcp_instance_id / distinct start.mcp_instance_id
  ```

### `perf_mcp_session_startup`

- `group=stability`,`value=process_count`.
- Every belt. `session_id` The session please at most.
- Fields:`session_id`,`configured_count`,`connected_count`,`process_count`, `failed_count`,`runtime_surface`.`failed_count` The first snapshot was not connected to a successful number, including `failed` / `connecting` / `untrusted` Waiting for nonconected state, therefore always satisfied `configured_count = connected_count + failed_count`.
- `process_count` It was the session held connected stdio MCP Number of connections. workspace-shared MCP Counts 1 in every session in which it is used, without trying to force the sharing process to the first session.

### Resource event migration (08)

MCP CPU / Memory sampling and `perf_process_window`(`process_role=mcp` I'll see you again. [Overall process CPU / Memory monitoring sites](./process-resource-telemetry.md); Old Events From v3.12.1 Stop. The following orphan caliber is retained only for tracker internal facts, no increase ARMS Resource attributes; Old CLI It's... `memory` Notifier to discard in main.

## Suspected orphan caliber

```text
pool owner count == 0
AND continuous ownerless duration > 60 seconds
AND OS resource sampling can still observe the process
=> orphan_suspected = true
```

- Threshold is strict "more than 60 seconds"; Just as 60 seconds is still false.
- The pol currently has 30 seconds of idle Grace which is part of the normal recycling window and will not be marked.
- `protocol-settings` Waiting for a session please is still an individual, not a reason `owner_session_count=0` I'm going to judge the orphan.
- The first edition will only discover that it's still alive. CLI The tracker mastered the suspected orphan. CLI When you're out of your OS when you're out of the tracker, you're out. Desktop/Host System scan, not this time.

## Data flow and multiple-end boundary

```text
MCP adapter / pool
  -> process-scoped McpTelemetryTracker
  -> process/mcpTelemetry strict notification
  -> PixCodeAgentService dynamic event
  -> trusted Desktop Host relay
  -> Host parentPort strict response
  -> Desktop main ARMS sendCustom

mobile / renderer conversation attachment ---------------- X
task snapshot / queue / replay / owner command ------------ X
```

- local/remote CLI They're all sampled in real implementation machines. Desktop Main is only responsible for the end. ARMS Submitted.
- mobile `/remote` \_Other Organiser Host/CLI, do not subscribe, cache or replay MCP telemetry.
- Any sampling, schema, RPC, parentPort or `sendCustom` Failures are simply discarding the current event, not blocking it. MCP/session/Agent Life cycle.

## Feature Impact Brief

### Feature Summary

| Field            | Value                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------------- |
| Developer intent | Report. MCP Process startup, number of crashes, number of sessions; Resource compacts maintained by process |
| Capability       | `capability.data-observability` + MCP runtime                                                               |
| Change layer     | `commit-effect`                                                                                             |
| Operating mode   | implemented                                                                                                 |
| Primary seeds    | MCP adapter/pool, Protocol notification, Agent service, Host parentPort, Desktop ARMS                       |
| Out of scope     | UI, MCP Connect semantics, tool calls, durable, real OS orphans global scan                                 |

### UI Surface Matrix

| User scenario          | UI entry | Shared implementation       | Display/draft owner | Default/inherit source | Validation/gating | Commit action     | Authority/persistence             | Mode boundary                       | Must remain isolated from              |
| ---------------------- | -------- | --------------------------- | ------------------- | ---------------------- | ----------------- | ----------------- | --------------------------------- | ----------------------------------- | -------------------------------------- |
| Online. MCP Observable | none     | CLI tracker -> Host -> main | none                | 5min / 60s constants   | strict schemas    | ARMS `sendCustom` | live process/pool; no persistence | local/remote; desktop reporter only | UI, conversation stream, mobile replay |

### Feature Relationships

| Rank           | From                | Semantic edge                  | To                    | Condition      | Why inspect it               | Evidence                       |
| -------------- | ------------------- | ------------------------------ | --------------------- | -------------- | ---------------------------- | ------------------------------ |
| must-inspect   | MCP adapter         | emits lifecycle/resource facts | process tracker       | stdio          | PID/exit/memory authority    | adapter code                   |
| must-inspect   | MCP pool            | emits ownership/session counts | process tracker       | all leases     | sharing/orphan authority     | pool code                      |
| must-inspect   | CLI notification    | forwards strict facts          | Desktop main          | local/remote   | ARMS owner boundary          | CLI resource telemetry pattern |
| invariant-only | MCP telemetry       | must remain separate from      | conversation delivery | desktop/mobile | no replay/snapshot pollution | architecture docs              |
| evidence-only  | MCP/telemetry tests | covers                         | event contract        | all            | behavior proof               | focused unit/integration tests |

### State Owners And Commit Sinks

| State/fact           | Draft/display owner | Authoritative owner       | Commit command/service | Persistence/cache   | Evidence          |
| -------------------- | ------------------- | ------------------------- | ---------------------- | ------------------- | ----------------- |
| MCP process instance | none                | stdio transport + tracker | lifecycle event        | process memory only | adapter           |
| session owners       | none                | connection pool refs      | tracker owner update   | process memory only | pool              |
| ARMS payload         | none                | Desktop main reporter     | `sendCustom`           | ARMS backend        | Desktop telemetry |

### Must-Preserve Invariants

1. The failure of sampling and reporting does not affect MCP/session/Agent.
2. Active recovery does not count, probe does not count start/crash.
3. No originals. MCP Name, command, path, certificate, stderr or PID.
4. workspace-shared Process is counted as owner case without forging a single session owner.
5. Desktop main/relay Not held MCP (a) State of operations; Mobile does not repeat the report.
6. PixCode - Of course. - Of course. Builtin/CDN Plugin MCP With host `node_repl` Press All `mcp_source=builtin` Aggregation; Personal Source / Inline Plugin MCP Keep pressing. `plugin` Aggregation, no identical. `plugin:` Runtime namespace confuses both channels.

### Codegraph Evidence

There is no coder tool in the current environment, trace to depth by exact symbol text:

| Seed                                  | Direct callers / key path                        | Depth | Interpretation            |
| ------------------------------------- | ------------------------------------------------ | ----- | ------------------------- |
| `createMcpAdapterConnectionPool`      | protocol entrypoint -> session lease             | 2     | process tracker owner     |
| `NodeMcpAdapter.openServerConnection` | pool adapter -> stdio transport                  | 2     | start/crash/PID authority |
| `createPixCodeProcessResourceSampler` | protocol notification -> service -> Host -> main | 2     | forwarding pattern        |

### Graph Drift / Delta

- I don't know, feature gram. `capability.data-observability` Registered `createMcpTelemetryTracker` and `reportMcpTelemetryToArms` Two code seed, see? `.agents/skills/feature-boundary-planner/references/pixcode-feature-graph.yaml`.
- Three types of life cycle events are currently being maintained; CPU / Memory sampling is harmonized with resource properties based on the full process spec. Over 60 seconds of suspected orphans only remain internal facts of tracker.

## Case Planning

### Clarification Log

| Round | User answer                                                   | Boundary fixed                                         |
| ----- | ------------------------------------------------------------- | ------------------------------------------------------ |
| 2     | Need to locate specifics MCP                                  | Open ID + anonymous device stable ID + random entry ID |
| 3     | Plus the orphan's verdict, the firm press is over 60 seconds. | `unowned_ms > 60_000` And OS is still alive.           |
| 4     | PixCode Official market MCP It's all internal.                | Builtin/CDN Plugin Both. `mcp_source=builtin`          |
| 5     | Internal Source MCP Unnamed                                   | Official Plugin Open `mcp_id`                          |

### Boundary Decisions

| Boundary          | Decision                                  | Includes                            | Excludes / prunes                    | Source      |
| ----------------- | ----------------------------------------- | ----------------------------------- | ------------------------------------ | ----------- |
| crash denominator | successful connected stdio instance       | start + unexpected close            | probe/connect failure/expected close | user + code |
| session count     | one first snapshot per session lease      | configured/connected/process/failed | per-server event fan-out             | user        |
| orphan            | no pool owner for >60s and still observed | tracker-only suspected orphan       | CLI-death OS sweep                   | user        |

### Accepted Cases

| Case ID      | Setup                                                     | Action                   | Assertions                                                                                          | Evidence layers         | E2E status          |
| ------------ | --------------------------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------- | ----------------------- | ------------------- |
| MCP-ARMS-001 | connected stdio final transport                           | startup completes        | one start with safe/readable or anonymous ID; probe absent                                          | adapter + tracker       | focused integration |
| MCP-ARMS-002 | connected stdio instance                                  | unexpected exit          | one crash with same instance ID/code/signal/uptime                                                  | adapter + tracker       | focused integration |
| MCP-ARMS-003 | connected stdio instance                                  | deliberate close         | no crash                                                                                            | adapter                 | unit                |
| MCP-ARMS-004 | session has stdio + HTTP + failed server                  | first snapshot           | configured/connected/process/failed counts once                                                     | pool                    | unit                |
| MCP-ARMS-005 | shared stdio connection, two sessions                     | acquire/release leases   | each session process_count=1; owner count 2 -> 1                                                    | pool + tracker          | unit                |
| MCP-ARMS-006 | tracked process has no owners                             | sample at 60s / 60s+1ms  | false at 60s, true after 60s                                                                        | tracker                 | unit                |
| MCP-ARMS-007 | valid/invalid notification and Host message               | forward                  | strict validation, local/remote only, mobile excluded                                               | shared/service/Host     | unit                |
| MCP-ARMS-008 | main receives each event kind                             | report                   | exact three lifecycle ARMS names; legacy memory ignored                                             | Desktop reporter        | unit                |
| MCP-ARMS-009 | PixCode Official market and Plugin Declarations stdio MCP | discover + process start | Official Plugin (a) source=biltin and id readable; Personal source source=pugin and ID is anonymous | loader + pool + tracker | unit                |

GUI/conversation Product remains unchanged, no new conversion case catalog/E2E The matrix combination.
