# MCP Status batch query control

## Background

MCP The settings page needs to display the status of the current configuration of the server. The old scheme performs a real connection check each time the page is first loaded, making it easy for UI to refresh to trigger a large amount control-plane The request also combines the "configuration display" with the "active health check-up".

## Objective

- Sets that the page is initially loaded using a batch status query to avoid triggering automatic checks by server numbers.
- Batch status query goes independently `mcp-status` lane control-plane CLI process, with plugin management commands (`plugins/*`(b) The process of separation; Both share the same internal cwd. `.pixcode/plugin-workspace` i.e. `getDataBaseDir()/.pixcode/plugin-workspace`, Default equals `~/.pixcode/plugin-workspace`; E2E Segregation HOME Not when custom data dir is not available `~` Down) but does not share stdio connections.
- Keeps a single server active check capability, but only triggers when manually checked or after enabled.
- No, I don't. MCP Decline to desktopMain, relay or mobile link.

## protocol syntax

- `mcp/list`\_Other Organiser MCP Server status snapshot. Request to be sent to independent. `mcp-status` lane control-plane CLI Process; The process is independent. `McpPort`, will use the same paragraph as runtime MCP Aadapter refreshs the connection status of a credible configuration and returns `status()` Local snapshots. project MCP Only return without trust `untrusted`, won't be connected.
- Process life cycle: mcp-status lane process for first time `mcp/list` Time inertity pulls up at most one per host (process key is a fixed internal cwd). It's really connected through the process-level connect pool. MCP The process itself is about 45 MB and hangs on to it. MCP Subprocesses; To avoid this part of the stay, manager is enabled for this light `idleTimeoutMs`(Default 5 min): No request to actively recycle the whole process tree after five minutes of flight is requested on the connection. `terminationKind=expected`,`terminationReason=idle-timeout` Next time. `mcp/list` Resuscitation in a transparent manner (cooling start approximately 1 s). Chat / plugin lane does not enable free recycling.
- Process detectability: spawn/ready/exit/error Event history `processLifecycleReporter` I want you to report that, most of it. ARMS Payload. `lane`(`mcp-status`) can be distinguished from the plugin lane process that shares the same cwd and common.
- Why the independence process: CLI It's... PixCode Protocol transfer strictly serializes requests for the same stdio connection (FIFOJust... `session/stop` Can cross the line. Conect mode `mcp/list` It'll really connect to the whole thing. MCP Server, any one of them shakes hands or eats 30s out of time; Before it was with `plugins/uninstall` Waiting for commands to share the plugin management process, unmounted after 30s detection, UI requests no feedback within 5 minutes of timeout (2026-09-03 online: `uninstallPlugin` Waiting for 37s until the user withdraws, `mcp/list` 60.5s = two 30s at the end). Dismantling to stand-alone Lane does not block plugin management slow enough, and process recovery to detect time-lapse triggers is no longer associated with sit-in installation/disloading.
- `mcp/list` I can bring it. `mcpServers` Visible input. Desktop Settings Page has been parsed by desktop Main `~/.pixcode/cli/config.json` and `.agents/mcp.json` Fallback, real session create/resume Timetable MCP Send as `params.mcpServers`; Status queries must be reused in the same batch UI-resolved MCPAvoid control-plane About yourself. `createConfig()` I can't read it. `.agents` Fallback will actually use the server label red.
- `mcp/probe`: Retain as a single server to check semantics. Only for user visible or post-enabled checks, the results can be reconciled `mcp/list` Different.

So UI shouldn't put `mcp/list` The result is explained by the fact that a genuine health check was successful; Green connected only indicates that the snapshot source report is connected.

## Data stream

1. UI MCP Request after setting the page to load the local configuration `pixcodeAgentService.listMcpServerStatuses(...)`, and upload the current workspace to availabled PixCode Agent MCP list.
2. It's through. `getMcpStatusClient()` Use `mcpStatusProcessManager`(`lane: "mcp-status"` independent of plugin `pluginProcessManager`\_Other Organiser `mcp/list`. New edition agent receiver `mcpServers`; An old version of script anent will remove the field and try again if it rejects the optional field.
3. control-plane CLI Read plugin configurations within the process as requested by workspace; If requested to carry `mcpServers` Local PixCode Agent MCP The status is based on this explicit input, otherwise back to angent itself `createConfig()` Read `mcp.servers`.
4. CLI Handler within a credible configuration call process `mcpPort.connectConfiguredServers(...)` Update local records; project untrusted MCP Removes you from the connection input. Visible `mcpServers` With session create/resume Use the same protocol-to-runtime Convert helper, hold timeout/env/header The paragraph is identical.
5. CLI Handler Packing Existing `listMcpServerStatuses(...)` returns status snapshot; `status()` Reads local only, no extra connection.
6. UI store Press Current Local PixCode Agent MCP (a) Line merge status; plugin-managed The read-only list continues to be driven by plugin management data, avoiding a string state of the same name.

### Official MCP .......

Host at every time `mcp/list` The actual detection targets are recorded through the existing clit workspace registration form prior to dispatch and re-registration at re-test. `mcp-status` CLI The internal cwd determines only the process vehicle and does not replace the target area identity.

```text
Settings page → Host registration probe target → mcp-status CLI's mcp/list
                           → Official MCP reverse authorization → Verify registration ownership and Origin → Current certificate
Chat CLI → Original active runtime ownership verification (independent of detection lane)
```

Only Host confirmed `mcp-status` Lane, legal. `interaction/requestOfficialMcpAuthHeaders` Request and `consumer=mcp-server` Use the log path (with default values) and do not require the same chat line as the one on the project. It is prohibited to write detection as chatner and to register in reverse requests; Other requests, notifications and old chat clients continue to perform the original attribution check. Unregistered workspaces, different opinions, illegal parameters, other consumer and untrustworthy Origin cannot be readable via this path. Registration follows the clean-up exit of the client; Toggle items not to change the identity of registered targets, connect to switch, Outlook cancel with UI late results and discard them to continue with the existing ones owner/epoch Rule control.

Host's path logs only keep light, stages, error codes and requested correlation information; Do not add voucher caches, timers or retry.

2026-10-30 Return: Candidate `settings/mcp/manual-review/pending/mcp-official-auth-routing.test.ts` Yes. `official-mcp-auth-final` 3/3 pass, covering desktops, 390px mobile phones, real control process switching, reconstruction and five types of malicious reverse requests. I'll see you at the border.[Overwrite Matrix](../testing/conversation-session-e2e-coverage-matrix.md).

## UI Merger Rules

- Merge only for `source === "zcodeagentmcp"` Local MCP All right.
- Merge with the current row `name`, but not overwrite with name plugin-managed Read only rows.
- Set Page Send To `mcp/list` It's... `mcpServers` Enabled from the current UI store PixCode Agent MCP We have to bring it. workspaceIdentity/workspacePath , the current input is sent together. The cache of other workspaces cannot be reused.
- The request must be protected by epoch or equivalent, and the late batch result does not cover the resulting editing by the user during the request `changed` Nor is it possible to overwrite the results of the updated manual check.
- UI is only a display for interactive feedback (e.g. display immediately after enabled) `connecting` Show when disabled `unknown`) may not invalidate current batch requests; epoch can be advanced only if you can configure, disable, and workspace identity changes angent reading input.
- Set page to allow only one at the same time `mcp/list` - In flight; If you start refreshing again during flight, only merge into the next round after completion, avoiding multiple clicks on the switch to turn the whole batch MCP Line up to a dozen seconds.
- When runtime status map to UI, `failed` Map to `error`;`connected`,`connecting`,`disconnected` (b) Maintenance of semantics to be displayed; `disabled`,`untrusted` Displays a non-successful configuration with a security statement.
- status snapshot `failureKind` and `serverRequestId`.`error` Continue to save original details, UI does not directly treat it as the user's master file.
- stdio failed to start `error` Merge transmission error and dissensitisation, go ANSI Long, recent stderr; Classification and connectivity The life cycle remains unchanged. Details Popover Press steady `failureKind` Show me what's next. See the rules. [Settings MCP List](../settings-mcp-list.md). No additional protocol fields or a second diagnostic status.
- Credible official HTTP MCP Read Response Header Only `X-Request-Id`; Connect, Intialize, `tools/list` The diagnosis is available on the settings page. `tools/call` . Only enters the result of the corresponding tool. None HTTP The restone of the stdio, DNS, timeout does not forge id.
- PixCode envelope `3001`,`1000`, JSON-RPC `error.code=1006/3101`, HTTP 429/5xx and other JSON-RPC Map to error `server_not_found`,`server_unavailable`,`not_authenticated`,`coding_plan_required`,`rate_limited`,`server_internal_error`,`protocol_error`; Use when broken down `connection_failed`.

## Authentication

2026-09-06 Consolidated restoration: The plugin UI has been restored before, but the service level stand-alone Lane has been omitted. This time, take back the manager, request zero and free recovery, not revert to the old one. Provider Store. Sub-process separation special 4/4, complete `pixcodeAgentService` Adopts a single measurement of 45/45; This is not a substitute for setting the page for a true interactive acceptance.

- Initial Open MCP Set page to trigger only once `mcp/list`, is not checked automatically at the UI level.
- `mcp/list` Yes. `mcp-status` lane CLI Refresh credible in process MCP live status, correctly configured but unattainable failed/error, the connection should show the number of contacts and tools.
- `mcp/list` Flying (e.g. some) MCP During the time of the handshake, I was told that I would not be able to hold my hand. `plugins/uninstall`,`plugins/list` Must return immediately, not lateral (services single measure) `plugins/uninstall Will not be listed as pending mcp/list later`).
- Just... `.agents/mcp.json` server for fallback will also follow when setting the page display `mcpServers` Enter `mcp/list` and return snapshot, do not appear again `MCP server status was not returned by agent` Fake red.
- The active check is only triggered when a single server is manually checked or enabled.
- Same name local/plugin MCP No string status.
- The English summary of the failure is transposable and uses normal minor text colours; Original English error only shows by Popover after clicking on the information button that the service-end ReQuest ID appears as a compact suffix of the detailed text and is no longer shown independently. Successfully refreshing will clear the old diagnosis.
- The mass result does not overwrite the user edit or update manual check results when it is late.
- There will be no overlap when clicking again on a switch or react dev trigger again `mcp/list` Queue; Up to one round of the latest input after the current request has been completed.
- Desktop End Through CDP Validate Settings MCP Servers does not repeat the cycle, Console does not error, and is in a normal state of rendering.

## Workspace MCP Manual trust (2026-10-23)

Settings `mode=status` Reconnect only existing settings in the current working area; Returns by configuration when no connection is matched and does not take over the shared connection, cancel Outlook or clean up other workspaces. Just... default/connect The request can switch to the working area to which the connection is attached.

This round only handles workspaces directly MCP(`.pixcode/config.json` and already `.agents/mcp.json` fallback). Plugin contribution MCP General, user level MCP Maintain existing behaviour. Host, workspaceIdentity• Article-by-article review and long-term domain records; Hook and MCP Ratification does not succeed to each other.

```text
Workspace MCP Current Valid Configuration → Immutable Declaration Summary → Set Line-by-Line Review
Desktop/Mobile → Same target Host Reread and check summary → User domain record
Session/Settings/subagent/Backend UI → MCP port admission → Connection pool → stdio/HTTP/SSE
A new round of connection access encounters untrusted / modified / revoked → untrusted, no connection is established, and normal chat continues
```

Record binding workspaceIdentity +server name + source path + valid configuration. command/args/cwd/env, URL/headers/oauth/auth, protocol version, etc. into a fixed version. SHA-256 Summary; Enabled with trust. values for env, header, Oouth only participate in the summary and are not kept in the record; Verify that UI only displays the names of these fields and filters the common key parameters of the command, URL query and user information. UI displays the configuration source at the same time. User Field `security/workspace-mcp-trust-v1.json` Re-use cross-process locks and private atom writing; The item cannot assign its location. Connection access is defaulted when it is corrupted, an unknown version or a reading failed. The authorization only accepts the current server name and the exact summary, and rejects it if it does not match the rereading.

Not allowed if connection access is not passed HTTP/SSE, Oouth Discovery and documents sent. When new, cold restores or restarts a session, the outer gate connection access will reread the current declaration and authorization; Visible reconfiguration of connections and connect pools requires access as well. The working area is being checked to declare the default refusal. The tool/resource request, status, tool list and ping attached to the connection only check the memory access results that are available in the Gate without repeating the configuration or trust file.

2026-10-26 Confirmation of delay in acceptance effective: withdrawal of trust, external modification/delegation/disable configuration, destruction of authorized file, uninterrupted follow-up of approved session calls. (a) Reconnecting the bottom line in the session, OAuth restores the configuration and authorization of this access without rereading the authorization document; Rechecks when creating new or restarting a session. The hint reflects the current protracted state in advance, but does not modify the authorization of the running session. Visible disconnections, closures or workspace gate lapses are still prohibited immediately; Connections are released according to their original life cycle and no rollback has been submitted for side effects. "Restart Session" here means recreate Agent runtime/gate, toggle the session page, to continue sending messages, or to reconnect the bottom automatically. No additional watcher, timer, or second set of authorized caches, reset the Gate configuration with blocked status.

```text
Connection admission → Read the current configuration and authorization → Fixed the admission result of the connection
In-session call/list/status/automatic reconnect → inherit this gate access
Persistent authorization or configuration changes → prompt to refresh; reread when creating a new session or restarting the session
```

Skipped connection does not automatically replay; Manually trusted by the user to refresh/check or start the connection at the next session. A modified statement must be re-examined if it does not match the record of the authorization; Same nameserver does not cross workspaceIdentity Succession. The old client continues to refuse when it does not have an entry. Trust covers only declarations and does not cover the complete supply chain of scripts, binary, package-dependent or remote services.

Acceptance: real and harmless stdio tags and minimum handshakes, HTTP (a) The request is counted; Initial opening/creation/restoration/renewal of zero unauthorized side effects; Authorization, declaration changes, revocation, cross-workspace, and write-in, damage storage and user/plugin MCP Compatibility; Desktop and mobile settings line-by-line trust. Undo E2E; Resurgent units with obsolete targets and outdated summaries.

Sub-agent's name MCP Quote retention of parent source, inline declaration not to carry host exclusive source/official field. The captured sub-agent description is not rewrited; It's still called through the father. MCP Gate, following the same connected access result and failed borders.

Border regression constraints:

- When setting the light switch to workspace, first disable the old Gate and then release the old connection in a serial line; Old OAuth/The late handshake must not trigger the subsequent connection to the old workspace. Closes the old gate without closing the process sharing raw case.
- Summary of the audit and DTO Use the same stdio commands to normalize; Windows `cmd /c` Packaging and `environment -> env` The "trusted but refused connection" shall not be created. `isolation` Verify and participate in the summary according to existing performance fields.
- fallback by article; Keep invalid entries rejected without dragging others down MCP list with the connection. Do not provide approval declaration if project configuration is not readable, user-level MCP The source is still indicated by the configuration assembly layer.
- `.pixcode` It's... MCP Map is allowed when you are empty `.agents/mcp.json` fallback; Existing entries (including invalid entries) cannot be replaced by fallback because verification failed.
- Clearing subscriptions by subscriber is a life cycle release and does not require a reauthorization; Other server untrusted or current server has been revoked and cannot prevent clean-up.

### Guidance and status semantics in sessions

Icon bomb layer next to the input box control using Hooks: First time MCP Initialization and subsequent real user input read current workspace access when consumed, only active and untrusted direct MCP Take into account the number of pending audits; Normal chat continues. Agent Release `WorkspaceMcpAdmissionUpdated`, projection to optional `snapshot.workspaceMcpAdmission`, Desktop continuous shares the same host event and snapshot with Mobile available. Organisation `pendingCount`... `bundleDigest` and `workspaceIdentity`, do not carry orders or evidence. A collection of abstracts is used only for hints and weights, not for awards MCP Enforcement authority.

```text
Current statement and authorization → MCP gate reread → Session events/snapshots → MCP icon next to the input box permissions/click the pop-up layer
Set item-by-item trust/revocation → Same as workspace active session reread ──────────────┘
```

Tips to refresh and not hang at each model step: normal prompt, queue into actual consumption and user guide/steer Updates each; User-in-Focus Started `workflow_launch` It's also processed by real input; The attachment is still judged by the original input source. First input reuse MCP Initialized reading. Model follow-up, tool round-trip, re-test and goal/No additional upgrades to back-office/coordinators. External configuration editor reflects the next actual user input after consumption to the hint; Initialization, reinstatement and express authorization/withdrawal of the reservation. No additional watcher, timer or reader re-engineering; Existing synchronized configurations to read these low-frequency borders remain. Reminds to update not to grant or revoke execution privileges for existing connections; Connected access remains the enforcement of the authorized boundary.

MCP Use a stand-alone icon with Hook. The first pending statement shows Sky unread points, shared `workspace-admission-unread` Token (Slight colour) sky-500Dark sky-400); Click on the icon to open the shell layer and mark it as read; Click, click or press Escape again to close the shell layer and keep the icon. The bomb layer displays the amount of trust to be trusted and the description of the date of entry into force, which provides for "to verify" and "neglect". Read/ Ignored isolated only in renderer by alarm type, workspace, session and summary of statements, multi-pane sharing; New declaration or page reload to re-show unread points, and toggle the declaration without inheriting the active status. Desktops and mobile phones use the same components to support keyboards, touch, Chinese and English, and deep-seated themes; Do not add a new configuration to read or authorize requests.

"To verify" to open using existing settings MCP (b) Division and selection of the current working area; Do not automatically trust or connect. Sets a page to be opened for the first time and to be mounted with a consumption target scope; Confirms that the script indicates that the skipping session tool needs to be loaded on a new session, setting the page refreshing only to check connections and not inject the current session into the tool. Ignored only hides the current session + workspace + statement set in this Renderer life cycle; Declare changes or re-inverts after reloading the page. Sending a zero hint disappears; The cold recovery first clears the hints of the old operating state and then recalculates with the current declaration. Access rereads and events release lines, and old reading results do not cover the newer authorization status; Close date no longer published. The access alert event is a configuration projection and not a user activity; Keeps the original session activity time and list sorting after cold recovery and trust/revocation tips. Sets to notify active sessions with the workspace after writing successfully, and fails to record only new alerts and not to misstate a successful mandate as a failure.

Set rows to remain independent `untrusted` Status, show "Current declaration to trust" and alert status points, not used `status_unavailable` This post is part of our special coverage Syria Protests 2011. Missing `workspaceTrust` It is still not authorized, but the trust button is disabled; Host is allowed to submit only when it provides the current auditable declaration. Unknown connection status still used `unknown`.
