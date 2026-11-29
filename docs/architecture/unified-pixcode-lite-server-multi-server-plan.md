# PixCode Lite / Server Unified Multi-End Architecture Implementation Plan

## Status

- Type: brand-new target architecture and implementation plan
- Status: product boundaries confirmed, awaiting phased implementation
- Scope: Desktop, Browser Web, phone Remote Controller, local machine, SSH, WSL, Docker, Direct URL
- Current factual basis:
  - `docs/architecture/pixcode-code-architecture-overview.md`
  - `docs/architecture/message-flow.md`
  - `docs/architecture/rpc.md`
  - `docs/web-remote-control/web-remote-control-architecture.md`
  - `docs/web-remote-control/task-realtime-sync.md`
  - `docs/web-remote-control-task-command-queue.md`
  - `docs/remote-prompt-attachment-materialization.md`
  - `docs/ssh-remote-app-global-state-authority.md`
  - `docs/task/task-sqlite-index.md`
  - `docs/working-memory/provider-refactor/design/environment/environment.md`
  - `docs/working-memory/provider-refactor/design/registry/runtime.md`

This document redefines target architecture without treating historical SSH/Web implementations as target models. Compatibility adapter layers may be retained during implementation, but must ultimately converge to this document's process, identity, state-authority, and communication boundaries.

### Current Temporary Product Boundaries

This document's later `Browser Web -> Lite Controller Runtime` is target architecture, not current implementation. Current ordinary Web (including development-environment Web entries and `pixcode-lite serve`) is still directly connected by browsers to `@pixcode/server` `/ws`, without Desktop Window Host Controllers. Therefore, before Lite / Browser Controller Runtime lands and completes multi-end regression, ordinary Web temporarily does not support Window Host Controller-dependent left global task lists and multi-source aggregation, nor maintains second Controller fallbacks in renderers.

```text
Current: Browser Web -> @pixcode/server /ws -> createLocalServices()
                                      -X-> Window Host Controller

Target: Browser Web -> Lite Controller Runtime -> Local / Remote Server sources
```

That temporary boundary does not affect Desktop local, Desktop SSH/WSL/Docker/Server workspaces, or phone `/remote` attached to existing Desktop Hosts. Current facts and specific scope follow `docs/pixcode-lite-static-distribution.md` "Current ordinary Web support boundaries".

## 1. Goals

The same PixCode Server capabilities support these entries:

1. Desktop UI manages local machines and multiple remote Servers.
2. Browser Web manages that machine and multiple remote Servers through one PixCode Lite.
3. One PixCode Lite can connect to another PixCode Lite.
4. Phone Remote Controllers attach to existing Desktop or Lite control ends, reusing their multi-Server views.
5. SSH, WSL, Docker, and Direct URL affect only connection-establishment methods without changing upper-layer RPC, resource, Session, and task semantics.
6. Each machine's same OS user and same data root directory runs at most one logical PixCode Server.
7. Each Workspace runs at most one Agent CLI; one Server can simultaneously manage multiple Workspace Agents.

## 2. Explicit Non-Goals

- Do not introduce centralized `PixCode Hub` services.
- Do not let one Session span multiple Servers.
- Do not automatically synchronize Server connection lists saved by different control ends.
- Do not let phones independently establish SSH/WSL/Docker connections or start Agents.
- Do not implement multi-user, roles, or fine-grained authorization; authenticated clients have complete PixCode permissions within that OS user's scope.
- Do not track Workspace path moves or renames; path changes are treated as new Workspaces.
- First phase does not handle automatic startup after OS restarts or missed-task catch-up runs; Servers run continuously after startup until users manually close them.
- Do not synchronize Provider display order, OAuth login states, current connection selections, or UI recent models.
- Do not add cross-Server persistence for grouping; tasks aggregating for display suffices, cross-Server sorting is best-effort.

## 3. Unified Concepts

### 3.1 PixCode Lite

PixCode Lite is an installable product, not equivalent to any one UI. It contains:

```text
PixCode Lite
├─ Stable Launcher
│  ├─ Listening, authentication, and stable Bootstrap Protocol
│  ├─ Version negotiation, runtime caching, installation, and process locks
│  └─ Starts one current Server Core
├─ Versioned Runtimes
│  ├─ server/<version>
│  └─ connector/<version>
├─ Server Core
│  ├─ workspace / file / git / terminal
│  ├─ task / session / scheduler
│  ├─ model provider
│  ├─ plugins / skills / subagents
│  ├─ resource store
│  └─ workspace -> Agent CLI supervisor
├─ Browser Web static resources and Web control entries
└─ Local TUI
```

TUI is only Lite's local UI capability. It directly attaches to local Servers without cross-remote UI or transport responsibilities.

### 3.2 PixCode Server

PixCode Server is logical instances composed of `Launcher + current Server Core + data directories`.

- Multiple Server runtime versions can be installed on disk simultaneously.
- The same user and same data directory can run only one Server Core at the same time.
- Server lifecycles do not follow any one UI connection.
- After last UIs disconnect, Servers continue running to ensure scheduled and background tasks can execute.

### 3.3 Controller Runtime

Controller Runtime is connection managers behind UIs, not central Hubs, and does not own remote business data.

```text
Desktop UI
  -> Desktop Controller Runtime
     -> Server A / B / C

Browser Web (provided by Lite A)
  -> Lite A Controller Runtime
     -> Server A / B

Phone Remote
  -> Attaches to Desktop or Lite Controller Runtime
     -> Reuses its Server A / B / C connections
```

Controller Runtime is responsible for:

- Saving this control end's connection configurations.
- Establishing Direct URL, SSH, WSL, and Docker connections.
- Selecting compatible Connectors.
- Aggregating multiple Servers' read-only list projections for UI.
- Routing user operations to Source Servers owning objects.

Controller Runtime does not persist remote Session bodies, remote task runtimes, remote resources, or remote configuration copies.

### 3.4 Server, Workspace, and Session References

```ts
interface ServerRef {
  serverId: string;
}

interface WorkspaceRef {
  serverId: string;
  workspaceIdentity: string;
  workspacePath: string;
}

interface SessionRef {
  serverId: string;
  sessionId: string;
}
```

- `serverId` is random identities persisted in Server data roots, unrelated to IP, domains, SSH users, and connection methods.
- `workspaceIdentity` is Servers' local Workspace isolation identities and must not contain SSH accounts, IP, domains, or jump-host chains.
- `workspacePath` is only for path display and actual IO.
- Session, Task, and Workspace keys in global UI must all carry `serverId`.
- Within the same Server, still follow `workspaceKey = workspaceIdentity?.trim() || workspacePath`.

## 4. Target Process Model

### 4.1 Desktop Manages A, B, C

```text
Machine C
├─ Desktop Renderer
├─ Desktop Controller Runtime
│  ├─ local connector ───────────────> Server C
│  ├─ SSH bootstrap + tunnel ────────> Server A
│  └─ Direct WSS / SSH tunnel ───────> Server B
└─ Bundled Lite Launcher
   └─ Server C
      ├─ Workspace C1 -> Agent CLI C1
      └─ Workspace C2 -> Agent CLI C2

Machine A
└─ Lite Launcher -> Server A
   ├─ Workspace A1 -> Agent CLI A1
   └─ Workspace A2 -> Agent CLI A2

Machine B
└─ Lite Launcher -> Server B
   └─ Workspace B1 -> Agent CLI B1
```

Desktop local machines also work through unified Server contracts. MessagePort or in-process fast channels may be retained, but they are only one implementation of `IMessagePassingProtocol` and cannot form another Service semantics set.

### 4.2 Browser Web Manages A, B

```text
Browser
  -> HTTP/WSS -> Lite A Controller Runtime
                   ├─ local connector -> Server A
                   └─ SSH/Direct connector -> Server B
```

Browsers do not directly execute SSH. Browsers submit connection intent to Lite A's Controller Runtime, and Node capabilities on A establish SSH, WSL, Docker, or Direct URL connections.

### 4.3 Phone Remote Controller

```text
Mobile Web
  -> relay / direct paired transport
  -> Existing Desktop or Lite Controller attachments
  -> Servers Controllers have connected
```

- Phones have no independent Host, Server, Agent, or connection directories.
- Phones see multi-Server aggregate views of attached control ends.
- Phones continue using `web-remote-replayable`.
- Desktop and ordinary Browser control links use `desktop-continuous` or corresponding trusted continuous profiles.
- `clientMode` / `deliveryKind` are injected by trusted attachments, and UI must not forge them.

## 5. Unified Communication

### 5.1 Unified Are Messages and Services, Not Physical Links

```text
Typed Channel / V4 Protocol / Resource Protocol
                       |
              IMessagePassingProtocol
       ┌───────────────┼────────────────┐
       v               v                v
 MessagePort       WebSocket       SSH/WSL/Docker tunnel
 in-process        Direct WSS      Carries same frames after bootstrap
```

The following must be consistent across all transports:

- Service channel names, RPC commands, events, and schemas.
- Conversation V4 commands, ACK, snapshots, deltas, and subscriptions.
- Workspace, Session, Task, and resource references.
- Chunk, checksum, cancellation, backpressure, and error codes.
- Capabilities, versions, and delivery profiles.

SSH is responsible only for:

1. Finding or installing Stable Launchers.
2. Establishing secure bootstrap channels.
3. Obtaining short-term device credentials.
4. Establishing tunnels to Launcher listening ports.

SSH stdio no longer carries a different business protocol. During migration, current stdio RPC can be wrapped as unified transport adapters.

### 5.2 Multi-Layer Jump Hosts

Multi-layer jumps belong to Controllers' Transport/Bootstrap layers:

```text
Controller
  -> SSH Connector
     -> Jump 1
        -> Jump 2
           -> Target Launcher
```

- Jump chains exist only in connection configurations and SSH backends.
- Server, Workspace, Session, Task, and resource protocols are unaware of jumps.
- Target identities follow handshake-returned `serverId` and cannot use jump chains to generate identities.

## 6. Version Negotiation

### 6.1 Stable Bootstrap Protocol

Launchers expose small, stable protocols:

```ts
interface BootstrapHello {
  launcherVersion: string;
  serverId: string;
  activeServerVersion?: string;
  supportedProtocolRanges: string[];
  capabilities: string[];
}
```

Handshake flow:

```text
Initiating Launcher/Controller
  -> Read target BootstrapHello
  -> Current Connector compatible: connect directly
  -> Local machine has matching Connector: start that version
  -> Local machine has no matching Connector: install after signature verification
```

Target-end rules:

- When Server Cores already run, cannot switch versions for new clients or start second Server Cores.
- Initiating ends select Connectors matching target active Servers.
- Only when target ends have no Server Cores do Launchers select compatible versions from installed runtimes; install when none exist.
- Data schemas allow only monotonic upgrades. Must not downgrade Server runtimes to read upgraded data for old-client compatibility.

### 6.2 Capabilities Take Priority Over Version-Number Judgments

Product capabilities negotiate through capabilities. Connectors handle version adaptation, UI controls entries by capability. Scattering Desktop version-number or Server version-number branches in business components is forbidden.

## 7. Authentication and Listening

### 7.1 Listening

- Listen on `127.0.0.1` by default.
- SSH, WSL, and Docker access loopback through tunnels by default.
- Allow LAN or public-network connections only when users explicitly configure non-loopback addresses.
- Non-loopback listening must enable authentication; public-network TLS can be provided by Launchers or supported reverse proxies.

### 7.2 Unified Device Authentication

```text
SSH/WSL/Docker
  -> Issue device Tokens within existing secure channels

Direct URL
  -> One-time pairing codes
  -> Long-term, revocable device Tokens

Local Web/TUI
  -> Launchers issue local Sessions

Phone Remote
  -> Existing pairing flows
  -> Same device Token semantics
```

Authenticated clients have complete PixCode Server permissions under that OS user. First phase adds no RBAC.

## 8. State Authority

| State                                       | Authority location            | Aggregation/mirroring                      |
| ------------------------------------------- | ----------------------------- | ------------------------------------------ |
| Workspace files, Git, Terminal              | Servers owning Workspaces     | UI only projects                           |
| Session bodies and runtime states           | Source Servers' Agent CLI     | UI continuous/replayable projection        |
| Task lists, titles, pin, archive, grouping  | Source Server task index      | Controller best-effort aggregation         |
| Scheduled tasks and scheduling              | Source Server                 | UI only manages                            |
| Plugin, Skill, Subagent                     | Each Server                   | Do not merge across Servers                |
| Provider definitions                        | Each Server                   | Users explicitly directionally synchronize |
| OAuth, connection selections, recent models | Each Server/UI                | Do not synchronize                         |
| Server connection lists                     | Each Controller Runtime       | Do not automatically synchronize           |
| Theme, locale, drafts, scrolling            | UI/Controller                 | Do not sink into Server business layers    |
| Prompt Resource                             | Source Servers consuming them | Controllers only upload                    |

Unified UI settings pages must have explicit Server selectors. Capability menus construct from current Task/Workspace Source Server capabilities, forbidding unioning A, B, and C Plugins, Skills, or tools then submitting to wrong Servers.

## 9. Model Provider Configuration Synchronization

Synchronization is user-initiated directional operations:

```text
Source Server A ──complete mirror──> Target Server B
```

### 9.1 Synchronization Content

- User-defined Provider names and enabled states.
- Base URL, Endpoint Paths, and API format.
- Manual API Keys.
- Persisted Headers; even if current UI has no Headers editing entries yet, they belong to Provider definitions.
- Model lists, model ID mappings, context and output limits, reasoning, modalities, tool capabilities, and other Provider model configurations.

### 9.2 Do Not Synchronize

- OAuth login states and OAuth tokens.
- account providers current connection selections, domains, and family modes.
- UI recent models, thought levels, and Agent config.
- runtime-only headers.
- Provider display order.
- System-derived unavailable reasons, connection-test results, and temporary runtime states.

### 9.3 Merge Rules

- Users must first select Source and Target.
- Same Provider ID: Source overwrites Target.
- Source additions: write to Target.
- Existing only in Target: delete from synchronization scope.
- Target OAuth/local runtime states are unaffected.
- Imports must use temporary files or database transactions, atomically replacing after validation passes.
- Synchronization failures retain Target original states and return readable reports.
- Secrets are not logged and do not enter task events or replayable snapshots.

## 10. Unified Resource Store

Long-text automatic file conversion, dragged images, selected files, and phone attachments use the same resource protocol:

```text
UI/Controller
  -> resource/begin
  -> resource/chunk*
  -> resource/commit(hash, size)
  -> Source Server Resource Store
  -> AttachmentRef(resourceId)
  -> Agent CLI resolves to locally readable paths
```

Core rules:

- Prompts cannot pass Controllers' local `localPath` as remote paths.
- Resources must land on Source Servers consuming them before sending admission.
- RPC/WS/SSH tunnels transport identical chunk semantics; SFTP can optimize as upload adapters without changing upper-layer contracts.
- `AttachmentRef` uses `resourceId`, and local materialization paths generate only inside Source Servers.
- commit validates size/hash, and failures must not let prompts enter CLI.
- After commit succeeds, Sessions/queues adopt resources; unadopted uploads are recycled by janitors.
- Phone uploads continue routing through attached Controllers to Source Servers without saving resource business states in relay/main.

## 11. Multi-Workspace Sessions

One Session can associate multiple Workspaces but cannot cross Servers:

```ts
interface SessionWorkspaceBinding {
  primary: WorkspaceRef;
  secondary: WorkspaceRef[];
}
```

Constraints:

- `primary.serverId === secondary[i].serverId`.
- Primary is immutable after creation.
- Secondary can be added, deleted, and sorted.
- Agent CLI runs in Primary Workspaces.
- Tasks appear only in Primary Workspaces' lists.
- Secondary only extends file, Git, Terminal, and tool access scope within the same Server.
- When submitting bindings, Servers must validate all WorkspaceRefs belong to themselves; cross-Server requests are directly rejected.

## 12. Current-State Gaps

| Domain             | Current implementation                                                                                     | Target                                                                                         |
| ------------------ | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| SSH lifecycle      | Desktop starts and holds remote stdio `pixcode-server`                                                     | User-level persistent Launcher + one Server                                                    |
| Server entries     | `entry-stdio.ts` and `entry-http.ts` separated                                                             | Share Server Core, entries are only transport adapters                                         |
| Desktop local      | Per-window Local Host                                                                                      | Local unified Server, windows are only clients                                                 |
| SSH Host           | Window-level shared Remote Host                                                                            | Controllers connect to target user-level Servers                                               |
| Identity           | remote route + workspace path participate in identity                                                      | persistent serverId + server-local workspaceIdentity                                           |
| Provider authority | Each current Environment holds its own Config, Credential, and Registry; Desktop does not deliver Registry | Each Server continues its own authority, future explicit A→B Provisioning writes target Stores |
| Attachments        | host-local paths eagerly stage to remote paths                                                             | Resource Store + resourceId                                                                    |
| Web                | Mainly phone `/remote` static clients                                                                      | Lite provides complete Browser Web + multi-Server Controllers                                  |
| Phones             | Attach to single existing Local/Remote Hosts carrying target workspace scopes                              | Attach to Controllers, reuse their multi-Server views                                          |
| Versions           | Deploy current Desktop bundles then start directly                                                         | Stable Launcher + versioned Connector/Server runtime                                           |

## 13. Implementation Phases

### Phase 0: Test Baseline and Protocol Freeze

First add documentation and tests without changing default paths:

1. Add multi-Server, resource upload, version negotiation, and phone attachment cases to conversation case catalogs and coverage matrices.
2. Establish contract tests for current stdio, HTTP/WS, server-remote, and remote prompt attachment.
3. Save existing network/log baselines for Desktop continuous and phone replayable.
4. Establish Docker SSH test topologies: Controller, Jump 1, Jump 2, Target A, Target B.

Exit conditions: current behavior is reproducible in tests, and later phases can prove V4 conversation semantics are unchanged.

### Phase 1: Shared Identity and Connection Contracts

1. Add strict schemas in `packages/shared`:
   - `ServerDescriptor`
   - `ServerRef`
   - `WorkspaceRef`
   - `SessionRef`
   - `ServerCapabilities`
   - `BootstrapHello`
2. Add Controller-side `IServerConnection` / `IServerDirectory` interfaces.
3. Change all global UI keys to include at least `serverId`.
4. Existing connections generate temporary descriptors through compatibility adapters without immediately modifying persistence.

Exit conditions: one UI can simultaneously hold tasks with identical `workspacePath` and different `serverId` without state crossing.

### Phase 2: Stable Launcher and Version Management

1. Implement Launcher processes, stable bootstrap endpoints, and data-root locks.
2. Implement runtime manifests, signature verification, download, caching, and cleanup.
3. Implement Connector version selection.
4. When targets have no active Servers, select compatible Server runtimes.
5. When targets already have active Servers, switch only initiating-end Connectors.

Exit conditions: version matrices never start second Servers or use old runtimes to downgrade-read new schemas.

### Phase 3: Merge Server Core Entries

1. Extract the same `createPixCodeServerCore()` from `entry-stdio.ts` and `entry-http.ts`.
2. stdio, WS, and MessagePort only provide `IMessagePassingProtocol`.
3. Server Core holds service collections, schedulers, workspace registries, task indexes, and Agent supervisors.
4. UI disconnection releases only attachments without exiting Servers.
5. Desktop local machines first connect to unified Servers through compatibility local connectors.

Exit conditions: after Desktop exits or Browsers close, Servers and scheduled tasks remain alive; they exit only when users manually close them.

### Phase 4: Controller Multi-Server Connections

1. Extract Desktop Controller Runtime.
2. Assemble the same Controller Runtime in Lite for Browser Web use.
3. Implement direct, SSH, WSL, and Docker transport adapters.
4. SSH supports ProxyJump/multi-hop only in backend layers.
5. Connection lists persist locally by Controller without automatic synchronization.
6. UI queries carry `serverId`, actions return to Source Servers.

Exit conditions: A Web can manage A/B, C Desktop can simultaneously manage A/B/C, and three Source Servers' states do not cross.

### Phase 5: Server/Workspace Identity Migration

1. Each data root generates and persists `serverId` on first startup.
2. Establish server-local Workspace registries.
3. Scan old `tasks-index.sqlite` workspace keys carrying SSH account/IP/target information.
4. Map to new workspace identities by `workspace_path` inside target Servers.
5. Automatically merge without conflicts; write migration reports for title, grouping, pin, or sorting conflicts.
6. After writing new keys, retain one version of compatibility read paths and migration-completion markers.
7. When same-serverId data directories run concurrently, reject later starters; offline backup restoration may retain identity.

Exit conditions:

- After SSH IP, domain, port, or account changes, handshakes obtain the same serverId and historical tasks remain.
- Workspace path changes are treated as new Workspaces.
- Migration can run repeatedly without duplicate tasks.

### Phase 6: Resource Store

1. First add tests for overlong pastes, image dragging, ordinary files, and failure retries.
2. Add resource begin/chunk/commit/abort/adopt APIs.
3. Servers implement content hash, atomic disk landing, references, and GC.
4. Composer changes to send `AttachmentRef(resourceId)`.
5. Retain existing `IPromptAttachmentTransferService` as compatibility facades, internally switching to Resource APIs.
6. Delete remote prompt dependencies on Controller `localPath`.

Exit conditions: all attachment paths Agents read in Docker SSH Targets are located in Targets; Controller temporary paths do not appear in protocols or prompts.

### Phase 7: Server State Authority and Provider Synchronization

1. Cancel target architecture `desktop-attached-remote` Provider authority overrides.
2. Each Server uses its own `modelProviderService`.
3. Add typed `exportProviderDefinitions` / `importProviderDefinitions`.
4. Implement Source→Target atomic mirroring, Secret desensitized logs, and failure rollback.
5. Settings pages add Server selection and synchronization-direction confirmation.
6. Plugin, Skill, and Subagent read only selected Source Servers.

Exit conditions: after A→B, user Provider definitions are consistent; B OAuth, local connection selections, and recent models are unchanged; A/B Plugin, Skill, and Subagent can differ.

### Phase 8: Multi-Workspace Sessions

1. Extend Session schemas to immutable primary + mutable secondary.
2. Validate all WorkspaceRef serverId are identical when writing.
3. Primary Agent runtimes obtain controlled Secondary Workspace capabilities within Servers.
4. Task indexes establish membership only by Primary Workspaces.
5. Resume, fork, snapshots, and migration retain bindings.

Exit conditions: same-Server primary/secondary Workspaces can read/write; cross-Server secondary is rejected by both schema/service layers.

### Phase 9: Phone Controller Attachments

1. Extend phone workspace attachments to Controller attachments.
2. Phones reuse Controllers' Server lists and aggregate queries.
3. After opening tasks, still attach to Source Servers' existing Host/CLI scopes.
4. Retain `web-remote-replayable` gap/snapshot recovery.
5. Do not let relay/main own task, resource, or connection-directory business states.

Exit conditions: phones can see control ends' A/B/C; disconnection recovery does not affect Desktop continuous; phones cannot create independent SSH runtimes.

### Phase 10: Delete Old Main Paths

Delete only after all migration thresholds are satisfied:

- Desktop-lifecycle-bound remote stdio Server main paths.
- Remote-route-derived workspace identity.
- Any compatibility paths reintroducing Desktop automatic overwriting of remote Provider Registry.
- Prompt attachment cross-machine `localPath` compatibility branches.
- Per-window local business Hosts as sole authority-source paths.

## 14. Verification Matrix

### 14.1 Required Test Topologies

```text
Host C: Desktop + local Server C
Docker A: SSH + Lite Server A
Docker B: Direct URL + Lite Server B
Docker J1 -> Docker J2 -> Docker A: two-layer jumps
Mobile browser: attachment to C or A Controller
```

### 14.2 Core Cases

| ID      | Setup                                           | Action                       | Assertions                                                                |
| ------- | ----------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------- |
| UMS-001 | C connects A/B/C                                | Fetch tasks                  | Same-path tasks isolated by serverId and aggregate-displayed              |
| UMS-002 | C connects A through two SSH addresses          | Complete handshakes          | Only one Server A appears, historical tasks do not duplicate              |
| UMS-003 | All A UI disconnected                           | Reach cron times             | Server/Agent runs as needed and records results                           |
| UMS-004 | A already runs v4, C defaults v5                | C connects A                 | C selects v4 Connector, A does not restart or downgrade                   |
| UMS-005 | A has no active Server                          | C connects A                 | Launcher selects compatible installed runtimes; installs when missing     |
| UMS-006 | SSH Workspace overlong paste                    | Send Prompt                  | Resources exist in A, Agents can read, C localPath does not leak          |
| UMS-007 | SSH Workspace drags images                      | Send Prompt                  | Image bytes/hash correct, retries do not adopt repeatedly                 |
| UMS-008 | A→B Provider synchronization                    | Check B                      | Definitions/API Key/headers mirror; OAuth/UI states unchanged             |
| UMS-009 | B→A reverse synchronization                     | Check A                      | User-selected direction decides sole Source                               |
| UMS-010 | A/B skills differ                               | Switch Task                  | Menus switch by Source Server without capability unions                   |
| UMS-011 | Phone attaches to C                             | Browse A/B/C                 | Lists visible; opening tasks uses replayable                              |
| UMS-012 | Phone gap + Desktop streaming                   | Recover                      | Phone snapshots converge, Desktop continuous does not splice replay       |
| UMS-013 | Session primary/secondary both in A             | Access secondary directories | Succeeds, Tasks list only in primary                                      |
| UMS-014 | Session secondary points to B                   | Save                         | schema/service explicitly reject                                          |
| UMS-015 | Old SSH keys contain accounts/IP                | First migration              | Tasks migrate to server-local keys, automatically merge without conflicts |
| UMS-016 | Clone A data directories and start concurrently | Start second copies          | serverId lease conflicts, later starters rejected                         |
| UMS-017 | A paths renamed                                 | Open new paths               | Treated as new Workspaces without automatically associating old data      |
| UMS-018 | Two-layer Jump Host                             | Connect A                    | Business handshakes expose only A serverId without jump identity          |

### 14.3 Evidence Layers

Each high-risk E2E collects at least:

- UI: Server, Workspace, Task visible states.
- Protocol: bootstrap hello, capability, source server route, resource commit.
- Process: Launcher, single Server Core, workspace Agent counts.
- Files: server identity, workspace registry, task index, resource store.
- Network: Direct WS or SSH tunnel frames, recording Secrets forbidden.
- Recovery: continuous seq and replayable watermark/gap/snapshot.

## 15. Release and Rollback

1. First release new schemas and read-only handshakes, old paths unchanged.
2. Then canary Launcher and persistent servers while retaining stdio compatibility connectors.
3. Identity migration uses explicit schema versions, migration logs, and completion markers.
4. Resource Store first dual-writes/verifies, then stops sending cross-machine `localPath`.
5. Provider authority switching must have capability gates, forbidding old and new sets simultaneously overwriting the same runtime.
6. Each phase provides rollback to old Connectors without downgrading already-upgraded data schemas.
7. Before deleting compatibility code, complete full Desktop, Browser, Mobile, SSH, WSL, and Docker matrices.

## 16. Invariants That Must Be Maintained

1. CLI remains Session body and runtime-state authority.
2. Task indexes cannot become Session content or current runtime config authority.
3. Relay/Main only performs authentication, pairing, frame pass-through, and attachment scheduling.
4. Desktop continuous and phone replayable remain independent.
5. `workspacePath` is only for execution/display; identities use serverId + workspaceIdentity.
6. One Session does not cross Servers.
7. One data root has only one Server Core at the same time.
8. One Workspace has at most one Agent CLI.
9. Secrets do not enter logs, task events, snapshots, or migration reports.
10. File, model-configuration, task, and capability operations always return to Source Servers owning objects.

## 17. Definition of Done

Unified architecture counts as complete only when all following conditions are simultaneously satisfied:

- Desktop, Browser Web, and phones use the same Server/Workspace/Session references.
- Local machines, Direct URL, SSH, WSL, and Docker retain only transport/bootstrap differences.
- Each machine and each OS user runs only one logical Server.
- UI can simultaneously manage at least three Servers without state, capability, or Secret crossing.
- Overlong text and all external attachments are taken over by Source Server Resource Stores.
- Old SSH tasks migrate smoothly after IP/account changes.
- Users can directionally mirror Provider definitions while OAuth and other local states remain isolated.
- Phone multi-Server views still follow shared-host attachment and replayable recovery.
- `pnpm typecheck`, `pnpm lint`, protocol unit tests, Docker SSH/jump integration tests, and core E2E all pass.
