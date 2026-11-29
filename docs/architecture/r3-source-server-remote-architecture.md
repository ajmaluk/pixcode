# R3 Source Server Unified Remote Main-Chain Specification

## 1. Status and Scope

- Status: implemented (code baseline `fad93b9e57`, 2026-09-13). Formal release verification and real SSH E2E reruns are still in progress, governed by [issue ledger](./r3-source-server-remote-open-issues.md) R3-ISSUE-001 / 020. This document is the current factual specification; R3 process documents have been archived to `docs/archive/remote-r3/`, and the reading entry is [docs/remote/README.md](../remote/README.md)
- Revision: after merging Provider refactoring M2 (Provider refactoring M1~M4 + Remote Provider Provisioning) on 2026-09-07, model-configuration semantics in §1/§2/§3.1/§6.2/§7.1/§8/§10/§11 changed to "settings page binds locally + Provisioning automatic one-way delivery"; on the Provider side, [Remote Provider Provisioning](../remote/provider-provisioning.md) and [SSH Remote Workspace State Authority Boundary](../ssh-remote-app-global-state-authority.md) are the factual documents, and the merge process and decisions are in [r3-provider-refactor-merge.md (archived)](../archive/remote-r3/r3-provider-refactor-merge.md)
- Phase: unified multi-end remote architecture R3 / D5—D11
- Release method: SSH, WSL, and Docker switch uniformly to the new main chain in the same App version; no versioning or grayscale by connection method; the R3 App retains no runnable old remote main chain
- Core goal: introduce Source Server, `sourceServerId`, Connection Profile, Transport Adapter, Source authority, identity migration, and version compatibility, letting the three connection methods complete the product loop on the new main chain of "window-level Local Host (R1) ↔ resident PixCode Server daemon (R2)"

This document is based on:

- [PixCode Unified Multi-End Remote Connection Architecture and Product Proposal (review draft)](https://internal-docs.example.invalid/redacted) (D5—D11 definitions)
- [R1 Window-Level Single Host Process Refactor Specification](./r1-single-window-host-refactor.md) (implemented, current architecture facts)
- [R2 Standalone Server CLI and Daemon Specification](./r2-server-cli-and-daemon.md) (implemented; `verify-remote-ssh.mjs` is the minimal-form rehearsal of R3 SSH Transport)
- [R3 Source Server Release Test Plan (historical, archived)](../archive/remote-r3/r3-source-server-release-test-plan.md): stable numbers REMOTE-01—15 are now carried by [conversation-session-case-catalog.md](../conversation-session-case-catalog.md), and the current execution plan is in [r3-remote-automation-plan.md](../testing/r3-remote-automation-plan.md)
- [Remote Workspace Projection and Persistence Compatibility](./remote-domain-simplification-and-conversation-workspace-spec.md) (unified projection, open set, strict schema, and R4 remaining items)
- [PixCode Lite / Server Unified Multi-End Architecture Implementation Plan](./unified-pixcode-lite-server-multi-server-plan.md) (target architecture background)
- [Remote Target Abstraction](./remote-target-abstraction.md) (target/backend facts of the existing old main chain)

R3 delivers:

- Remote domain model and protocols: `SourceServerRecord`, `ConnectionProfile`, `sourceServerId`, compatibility manifest, handshake/migration/sync schema (D5);
- Transport framework and SSH, WSL, and Docker Adapters: responsible only for discovery, installation, startup, and transport (D6);
- Stable `sourceServerId` handshake, Profile merging, Source write routing, and identity migration (D7);
- Unified remote main chain: all three connection methods change to connecting to resident Server daemons, deleting the old business main chain of "deploying temporary stdio pixcode-server"; old connection records and old remote data complete migration (D8);
- Lifecycle and recovery: startup automatic reconnection, online disconnect retries, offline probing, disconnect data recovery, and pending-confirmation request recovery (D9);
- Version compatibility and updates: two-end compatibility manifests, upgrading only the old end, complete Server CLI remote updates, and re-handshakes (D10);
- Multi-Source product surface: connection management page, flat projects and task source identifiers, non-blocking continuous-running prompts, and complete update interactions (D11). Model configuration and login information **no longer** provide device selectors or "one-click sync" entries: Provider Provisioning delivers automatically one-way on first connection / reconnection / successful local saves, and the settings page's "Model Settings" always binds to the local Environment (decided when merging Provider refactoring M2 on 2026-09-07, route A; see §8.2, §8.3, and [Remote Provider Provisioning](../remote/provider-provisioning.md)).

R3 does not deliver:

- New Direct URL entries (`kind: "server"` direct connections remain dev-only debugging entries and do not enter the phase-one product surface);
- Cross-network remote control, new Mobile product capabilities, or task-completion push (existing phone QR-scan attachment and replayable boundaries must regress without degradation);
- Phone-specific sandboxes; Resource Store-ized attachment protocols (retaining the existing prompt-attachment-transfer contract);
- Automatic continuation of running Tasks after Server/Agent crashes; remote editing of model configuration, reverse (remote → local) sync, or remote configuration management UI (remotes are only discardable execution mirrors of local configuration, see §8.3); remote automation (cron scheduling remains a local workspace capability, with schedulers staying in window Hosts);
- Desktop Local Hosts sharing the same data directory with same-machine standalone daemons (explicitly unsupported);
- Deletion of old-data migration compatibility code (left for R4 / D12).

## 2. Core Decisions

| Decision item           | R3 conclusion                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sourceServerId`        | Directly uses remote Server installations' `install.json.installationId` (implemented in R2: UUID, atomic generation, retained during data-retaining uninstalls, exposed through `/api/server-info.serverId`). No second identity system is introduced                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Identity boundary       | `sourceServerId` means "Server environment + login account": different OS accounts/WSL distros/containers each have independent server roots → naturally different ids; changing IP/domain/port/connection method does not change ids; formal uninstalls retain user data and identity, and in-place reinstalls reuse original Source Servers, Profiles, and projects; new identities are confirmed only when connection targets change to independent data environments. Detection of id duplication caused by cloned data directories is outside R3 scope                                                                                                                                                                                                                                                |
| workspace identity      | Control-end identity is unified as `remote:server:<sourceServerId>:<posixPath>` (reusing existing `buildServerRemoteWorkspaceIdentity`). Remote authoritative storage keys in R3 **keep the old route-derived format without full rewrites**: each path elects one canonical key, and new main-chain reads/writes route uniformly to it (see §3.2/§9.2); true server-local cleanup is left for R4. Route-derived formats stop being generated at control ends, and Hosts deliver them only as hints for canonical election                                                                                                                                                                                                                                                                                 |
| Connection topology     | Hosts establish byte channels to remote loopback ingress through Transport Adapters, running exactly the same HTTP+WS handshake chain as `kind:"server"` direct connections (server-info → capability ticket → `/ws/host`). `connectServerRemote` and `createServerRemoteWorkspaceServiceCollection` are the new main chain's existing skeleton                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Adapter channels        | SSH uses `ssh2 forwardOut` (direct-tcpip to remote loopback dynamic ports); WSL and Docker unify on stdio bridges (new internal command `pixcode server proxy-stdio`). WSL host localhost direct connections do not enter phase one (reducing the test matrix, left for later performance optimization)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| bootstrap base          | Reuses existing `IRemoteBackend` `detect/exec/upload` primitives (SSH sftp, WSL UNC direct copies, and docker cp are all retained); `deployServer` old asset orchestration is abandoned entirely                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Remote installation     | Uploads R2 six-platform release package archives, remotes execute local archive installation (the same immutable promote semantics as R2 update), then `serve --daemon`. First installation and upgrades share the same chain                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| daemon keepalive        | All three Transports first select startup methods by actual remote capability: accessible launchd/systemd --user registers OS services (`serviceRegistered=true`); when service managers are missing, not started, or current user sessions are inaccessible, they automatically take detached fallback (`serviceRegistered=false`). Successful service-manager probing with failed real registration still fails closed, forbidding fallback from masking permission, descriptor, or system errors. Fallback residency assumes upper environments survive, and after restarts the next automatic/manual connection re-runs `ensureDaemon`                                                                                                                                                                 |
| ingress authentication  | Adds file tokens at `run/ingress-token` (0600) under server roots. Adapters read them as target users through transport channels, and all HTTP/WS requests carry them. This upgrades R2's "network location boundary" to an "OS user identity boundary"; R2's one-time host capability ticket mechanism remains above tokens                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Version compatibility   | Both ends generate compatibility manifests `{schemaVersion, productVersion, minCompatibleVersion}`; newer-end manifests judge old ends; only old ends are upgraded. Existing R2 servers without manifest fields → uniformly judged "too old, upgrade required"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Remote updates          | Desktops parse and verify current Server release archives and uniformly execute `pixcode update --from-archive` through Adapter `installOrUpdate(..., { force })` (reusing R2 running-task guards, atomic switching, and failure rollback); target-version CLIs must converge Supervisor/Core/Agent all to the same immutable release before returning `applied:true`, without depending on remote manifest URLs. Automatic re-handshakes follow completion                                                                                                                                                                                                                                                                                                                                                |
| Authority switching     | Remote daemons run with `standalone-server` authority (R2 Cores already do); the `desktop-attached-remote` provider delivery main chain is deleted. Model Provider configuration is self-authoritative in remote Environments (Core `createLocalServices({ providerProvisioningTargetEnabled: true, pixcodeBuiltinProviderConfigFilePath })`); local Personal Layers, Configured Defaults, account narrow settings, and allowlist credentials are **automatically delivered one-way** by Provider Provisioning on first connection / reconnection / successful local saves. The settings page's "Model Settings" always binds to local Environments, without device selectors, remote editing, or manual "one-click sync" (decided when merging Provider refactoring M2 on 2026-09-07, route A; §8.2/§8.3) |
| Service collections     | All three connection methods uniformly adopt "full forwarding" mode (consistent with existing server transport's `createServerRemoteWorkspaceServiceCollection`); `LegacyRemoteWorkspaceRpcContract` is renamed to versioned `RemoteWorkspaceRpcContract` and becomes part of handshake verification                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Connection record model | `lastWorkspaceSession`'s "combined connection-and-workspace entity" is split into three entities: `SourceServerRecord` (established after handshakes), `ConnectionProfile` (route + credential references), and workspace open history (referencing the former two). Credential keys migrate from `remote-workspace:<workspaceKey>:*` to `connection-profile:<profileId>:*`                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Remote data migration   | **R3 performs no destructive key rewrites**. Server Cores maintain path → canonical key alias resolution layers, executing lazily by workspace opening; single-route history has zero data changes (old and new versions read/write the same rows, naturally compatible with rollback and mixed connections); only multi-route variant history is merged once into canonical (backup + ledger), with failures blocking opening at workspace granularity without blocking connections. R4 executes server-local cleanup                                                                                                                                                                                                                                                                                     |
| Directory coexistence   | Old main-chain assets (loose files `node`, `pixcode-server.cjs`, `agents/`, `tools/`, and `build/` under `~/.pixcode/server`) coexist in the same directory with R2 release layouts. R3 installations do not clean old loose files (protecting rollback paths for unupgraded Desktops); cleanup is left for R4                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Automatic reconnection  | Startup attempts all saved connections ordered by most recent online time, without 7-day filtering (for concurrency and single-attempt budgets see the [current recovery contract](../remote/desktop-remote-session-renderer-reattach.md), one attempt each); online disconnects retry 3 times at 2/4/8s; offline probes run silently every 2 minutes. This applies only to Profiles whose "credentials can be obtained silently"; when interaction is needed (passwords unsaved, version incompatibility, migration failure), they stop in offline states waiting for users                                                                                                                                                                                                                               |
| Window model            | Retains R1 window-level isolation; phase one is designed and accepted around single windows (main windows), startup automatic reconnection is executed by main-window Hosts, and multi-window behavior carries no product commitment                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Remote automation       | Not supported in phase one. Cron scheduling and run lifecycles currently live in window Host processes (`cronAutomationRepo`/`cronRunLifecycle`); moving them to Cores involves scheduler porting, missed-run catch-up semantics (the proposal already lists this as later capability), and multi-Source management UI, changes that are independent and not small; resident daemons have paved the way for later implementation, and the R3 architecture sets no obstacle                                                                                                                                                                                                                                                                                                                                 |
| Grayscale and rollback  | Grayscale proceeds by App/user version; rollback = reinstalling old Desktop versions. Under canonical key schemes, single-route user rollback costs zero (zero remote data changes); pre-merge backups + ledgers for multi-route cases are reconcilable, see §9.3/§9.4                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

Existing invariants (all retained):

- `workspaceKey = workspaceIdentity?.trim() || workspacePath`; path IO continues to use `workspacePath`.
- Desktop `continuous` and phone Web `replayable` queues, seq, gaps, and recovery boundaries are isolated from each other; phone `/remote` only attaches existing window Hosts.
- Main and relays hold no business state; `remoteSessionId` is allocated by Hosts, remains a within-window routing handle, and does not enter global identity.
- CLIs are authoritative for Session bodies and running state; Supervisors hold no business state; Tasks interrupted by crashes/updates do not automatically continue.
- Secrets do not enter logs, task events, snapshots, or migration reports.

## 3. Domain Model and Identity

### 3.1 New Shared Types (D5, landing in `packages/shared/src/source-server/`)

```ts
/** Control-end persistence: one route reaching a Server. */
interface ConnectionProfile {
  profileId: string; // UUID generated by control ends
  transport: "ssh" | "wsl" | "docker";
  target: SSHProfileTarget | WSLProfileTarget | DockerProfileTarget; // reuses existing snapshot fields (secrets always credential-key references)
  sourceServerId?: string; // backfilled after first successful handshake; Profiles display independently before handshakes
  displayName?: string; // user-editable; defaults to host/alias/distro/container
  lastConnectedAt?: number;
  lastConnectError?: string;
  createdAt: number;
}

/** Control-end persistence: one identified Source Server. */
interface SourceServerRecord {
  sourceServerId: string; // = remote install.json.installationId
  displayName: string; // defaults to `${hostname} · ${osUser}`, user-editable
  osUser?: string;
  hostname?: string;
  lastSeenVersion?: string; // remote productVersion
  lastOnlineAt?: number; // basis for the 7-day startup silent-reconnect gate (§7.1)
  declaredWorkspaces?: Array<{ workspacePath: string; workspaceIdentity: string; label?: string }>; // remote known directories replaced wholesale at handshake, ≤20 entries (§8.4.1)
  preferredProfileId?: string; // user-specified default route; otherwise the most recently successful route
}

/** Control-end persistence: workspace open history, with stable identity and rollback hints stored in separate columns. */
interface SourceServerWorkspaceHistoryEntry {
  workspacePath: string;
  workspaceIdentity?: string;
  legacyWorkspaceIdentity?: string;
  profileId: string;
  sourceServerId?: string;
  lastOpenedAt: number;
}

/** Cross-Environment delivery of model configuration is not defined in this directory: for Envelope / Result / Trigger schemas see
 *  packages/shared/src/provider-provisioning.ts, and for semantics see docs/remote/provider-provisioning.md. */

interface SourceServerResolveWorkspaceRequest {
  workspacePath: string;
  legacyRouteHint?: string;
}

interface SourceServerResolveWorkspaceResult {
  canonicalWorkspaceKey: string;
  mergedKeys: string[];
  migrationId?: string;
}

/** Compatibility manifests embedded in two-end build artifacts. */
interface CompatibilityManifest {
  schemaVersion: 1;
  productVersion: string; // = PIXCODE_VERSION
  minCompatibleVersion: string;
}
```

All of the above types come with zod strict schemas (`.strict()`), placed in the `packages/shared/src/validation*` system with contract tests. `RemoteTarget`'s three `ssh/wsl/docker` connection-parameter shapes are unchanged and continue as Adapter inputs. Model configuration delivery uses `ProviderProvisioningEnvelope` (Personal Layer + Configured Default + account narrow settings + allowlist credentials), whose fields and transaction semantics follow [Remote Provider Provisioning](../remote/provider-provisioning.md); R3 no longer defines its own sync snapshot types.

### Data-Retaining Uninstall and Reinstall (2026-10-10)

`sourceServerId` denotes remote persistent user-data environments and continues to use `install.json.installationId` as its sole source.
Formal `uninstall` cleans program runtime assets while retaining user data and `install.json`; reinstallations reuse original UUIDs.
Apps do not trigger identity generation changes, archive original Profiles, or add devices or projects; original tasks remain visible and usable.
Ordinary updates and data-retaining reinstalls do not change workspace identity; connections' temporary `remoteSessionId` may be reallocated.

```text
Original device / Profile / projects / history
  -> uninstall: retain data and install.json, write uninstalled.json to prohibit startup
  -> archive installation complete: clear uninstall markers, handshakes still return original sourceServerId
  -> reuse original devices, Profiles, and projects, open original tasks and continue conversations
```

When the same route actually connects to independent data environments, identity confirmation still proceeds by different UUID: cancellation changes no records, and confirmation establishes
new devices and independent Profiles, with original connections archived and original project identities retained. Tests must replace complete data environments, not merely swap UUIDs
while sharing history databases. Identity-change copy expresses connection-target changes and does not describe data-retaining reinstallations as new devices.
This version is not yet launched and adds no old-version identity-loss recovery or historical duplicate-device merging. Data cloning still follows §2 scope constraints.

### 3.2 Three-Layer Structure of workspace Identity

SSH route identity continues to use `remote:ssh:<host>:<port>:<username>:<posixPath>`. Usernames may contain
colons (for example `user:tenant`); unified parsers first consume host and port, then locate post-username
absolute paths with `:/`, without treating colons inside usernames as path starts. Colons in paths are retained verbatim. Construction results, saved
route keys, stable Source identities, and credential keys are not rewritten, nor is historical data migrated; authentication still uses complete original usernames.
Empty host/port/username and missing absolute paths are still rejected. WSL, Docker, and Server parsing rules are unchanged.

Both connection admission and directory-state projection reuse this parser. Usernames with colons must reach original SSH authentication;
if remotes reject accounts, authentication-failure prompts are retained, without reporting `remote-project.invalid-host-identity`
or letting that connection's failure state block entire remote project directory reads. For regression scenarios see SSH-P0-CONN-09.

Current problem: old identity `remote:ssh:<host>:<port>:<user>:<path>` encodes routes into identity (`packages/shared/src/remote-workspace-identity.ts`), so changing IP/aliases forms new keys and loses history; the same directory connected through multiple routes leaves multiple parallel histories in two remote databases (`~/.pixcode/v2/tasks-index.sqlite`, `~/.pixcode/cli/db/db.sqlite`).

R3 identity has three layers. Core tradeoff: **control-end identity is thoroughly route-independent; remote storage keys keep the old format (canonical keys) during the migration window, ensuring old-version Desktop rollback/mixed connections read and write the same data**; server-local cleanup of storage keys is deferred to R4 (after old versions leave the support window).

```text
Control end (Host / Renderer / phone bridge / credential key / tab deduplication)
  workspaceIdentity = remote:server:<sourceServerId>:<posixPath>   ← route-independent, unchanged when routes change
  workspaceKey      = workspaceIdentity
        │
        │  wire: Host delivers { workspacePath, legacyRouteHint? }
        │        legacyRouteHint = old-format keys constructed by current routes (only for canonical election, deleted in R4)
        ▼
Remote Server Core (sole mapping point: workspace location layer)
  canonical key resolution: path ──alias table──► canonical key (old route-derived format)
        │
        ▼
Remote authoritative storage (Server Core / Agent CLI / SQLite / sessions/<hash>/ configuration directories)
  workspaceKey = canonical key (R3 migration window) ──R4──► server-local path
```

- Control-end format reuses existing `buildServerRemoteWorkspaceIdentity({ serverId: sourceServerId, workspacePath })`; `isRemoteWorkspaceIdentity` determination, phone chains running through `workspaceIdentity + remoteSessionId`, and realtime `workspaceKey + taskId` routing all keep their semantics unchanged and change only values.
- Changing routes does not change control-end identity; on the remote side, alias layers converge arbitrary routes to the same canonical key → the same history (REMOTE-09).
- Different OS accounts → different server roots → different `sourceServerId`, and remote databases already belong to different accounts → strict isolation (REMOTE-10).
- Canonical keys are old-format → old-version Desktops (old main chain) read and write **the same task rows and session rows** by old keys: after rollback, existing sessions are visible and continuable (messages/parts are associated by session_id and visible both ways); `sessions/<hash>` configuration-directory hashes are unchanged. Old/new compatibility does not depend on old code understanding any new concepts.
- Remote local TUIs opening the same directory still use path keys and temporarily do not share remote history—retaining the current state consistent with old versions, unified during R4 cleanup.
- Realpath belongs only to new-directory selection: when users newly select a directory, realpath should first be performed remotely through `fileService.resolvePath` before binding, avoiding two identities for the same directory under symlink aliases. Project root directories are given by Hosts and bound by original paths.
  Currently only openings without `preparedWorkspaceIdentity` (conversation workspaces) pass through realpath; SSH wizard directory selection generates identities from original paths and then opens or creates projects, still retaining symlink paths; for the gap see [issue 12](../issues/remote-e2e-stability/12-project-symlink-workspace-identity.md).
- Already-bound workspaces no longer rewrite paths. In-place reconnections, automatic reattachment after Sources come online, and openings from history all bind with persisted `workspacePath`, without realpath. Tabs, project root directories, and history all follow first-bind paths; rewriting to symlink targets during reconnection would yield another identity, so retention verification would reclaim just-established sessions as "already removed" (3.17.1, for example `/home/dev/projects/app → /data/projects/app`).
- Renderers no longer construct formal identities from SSH/WSL/Docker targets. `bindRemoteWorkspaceSessionContext`
  must return authoritative
  `{ sourceServerId, workspacePath, workspaceIdentity }` after Hosts complete canonical preparation and new attachments are ready; tabs, history, credentials, and reconnections
  uniformly consume that return value for matching. Route-derived identities serve only as Host-internal `legacyRouteHint` and must not be returned to Renderers/phones.

Core mapping seams are fixed as follows:

- After `source-server-workspace.resolveWorkspace` resolves aliases remotely, it registers
  `remote:server:<sourceServerId>:<workspacePath> ↔ canonical key` into Core in-memory mapping tables;
- Ordinary RPC value mapping is assembled in remote Cores' `IChannelServer` decoration layers, applying workspace identity value-level replacement to all business
  channels' call parameters, return values, and listen events;
- V4 topic logical frames are exceptions: Source Server internal CLI wires may already have performed
  JSON + CRC32 + base64 fragmentation by canonical identity, so fragment outer objects must not be changed alone. Core external seams must, within
  the existing bounded budget of 16 MiB/1,024 fragments, first reassemble internal logical frames, map topics,
  snapshot.workspaceId and session.workspaceId, then re-JSON-encode/CRC32/fragment them into external stable
  wires; any checksum/schema/limit failure continues to fail closed, forbidding partial application;
- The three V4 topics conversation, sessions-index, and workspace-config share the above physical fragment seam.
  When assemblers return faults and completes in the same batch, each item must be processed; faults or re-encoding failures may send control ends only
  typed recovery candidates without canonical payloads, forbidding passthrough of original base64 and forbidding exceptions from crossing event listeners
  to close entire CLI runtimes;
- Unfragmented ordinary mapping strings fall into two classes: ① complete values equal identities; ② registered protocol composite values
  `sessions-index/<identity>` and `workspace-config/<identity>`. Composite values must use corresponding parser/builder codecs
  to parse and rebuild, forbidding generic substring replacement to avoid mistakenly changing paths, logs, and user text; new composite identity strings
  must first update this section and codec contract tests;
- Binary data, `Date`, `ArrayBuffer`, typed arrays, and other non-plain objects must pass through verbatim; mappers must not use
  `Object.entries` to deep-copy arbitrary objects;
- `source-server-workspace` itself does not pass through mapping and still returns real canonical keys for migration diagnostics; Desktop Hosts do not save
  or consume canonical keys, nor wrap `IServiceAccessor` anymore;
- This seam ensures R4 cleanup replaces only remote mapping implementations, without requiring coordinated Desktop/Renderer/phone releases.

### 3.3 Task Address Evolution

```ts
interface WindowHostTaskAddress {
  sourceServerId?: string; // new: stable identity of remote sources (absent for local tasks)
  remoteSessionId?: string; // retained: within-window connection handle (may change after reconnection)
  workspacePath: string;
  workspaceIdentity?: string; // control-end identity (remote:server:…)
  taskId: string;
}
```

Controller write routing (pin/archive/delete/open/resume) locates unique sources by `sourceServerId + workspaceKey + taskId`; `remoteSessionId` is used only to route requests to active connections in current windows. After disconnect/reconnect, `remoteSessionId` changes generation while stable triples in addresses remain unchanged, and R1's `replaceDisconnectedSource` atomic replacement semantics are retained.

## 4. Process and Connection Topology

Before the refactor (old remote main chain after R1 completion):

```text
Window Host (R1)
├─ LocalSource ── stdio ── local pixcode-cli
└─ RemoteConnectionRegistry
   ├─ SSH entry ─ ssh2 exec ─ deployServer deploys loose assets ─ starts foreground stdio pixcode-server (entry-stdio)
   │                               versions must be strictly equal          │ SERVICE_AUTHORITY_MODE=desktop-attached-remote
   │                                                       └─ remote Agent CLI (exits with connection EOF)
   ├─ WSL entry ─ wsl.exe ─ same as above (60s idle TTL)
   ├─ Docker entry ─ docker exec ─ same as above (per-session dedicated)
   └─ Server entry ─ HTTP+WS ─ already-running pixcode-server /ws/host (dev-only)
identity = remote:ssh:<host>:<port>:<user>:<path> (route-derived)
Model configuration = Desktop delivery overwrites remotes
```

After R3:

```text
Window Host (R3)
├─ LocalSource ── stdio ── local pixcode-cli (unchanged)
└─ SourceServerConnectionManager (RemoteConnectionRegistry evolution)
   ├─ ServerDirectory (app-level persistent reads/writes: SourceServerRecord + ConnectionProfile)
   ├─ one window-level connection per online Source Server
   │  ├─ TransportAdapter(ssh|wsl|docker)
   │  │  ├─ bootstrap: probe → (install/update after confirmation) → ensure daemon → read port/token
   │  │  └─ channel: Duplex byte channel → remote 127.0.0.1:<dynamic port>
   │  ├─ handshake: /api/server-info (version compatibility + migration gate) → ticket → WS /ws/host
   │  └─ @pixcode/rpc service collection (full forwarding) + multiple logical remote sessions (remoteSessionId)
   │                         │
   │                         ▼
   │              remote PixCode Server daemon (R2)
   │              OS service / detached ── Supervisor ── Server Core ── Workspace Agent CLI
   │              Desktop disconnection releases only attachments; daemons and tasks keep running
   └─ ControllerProjection (source dimension = sourceServerId)
```

Window closing/App exit disconnects only attachments and transport channels and never stops remote daemons (REMOTE-03). When the same Server is connected by multiple windows/multiple Desktops, Cores naturally support multiple attachments without affecting each other.

## 5. Transport Adapter Contract (D6)

### 5.1 Interface

```ts
interface SourceServerTransportAdapter {
  readonly kind: "ssh" | "wsl" | "docker";

  /** Probe remote environments and Server CLI installation state; perform no writes. */
  probe(target: RemoteTarget, ctx: TransportContext): Promise<SourceServerProbeResult>;

  /** Upload release packages and install/upgrade with local archive semantics; report progress structurally through RemoteWorkspaceConnectionLog. */
  installOrUpdate(
    target: RemoteTarget,
    release: ServerReleaseAsset,
    ctx: TransportContext,
    options?: { force?: boolean },
  ): Promise<void>;

  /** Ensure daemons run (serve --daemon; select service or detached fallback by remote service-manager capability), returning ingress ports and tokens. */
  ensureDaemon(target: RemoteTarget, ctx): Promise<SourceServerIngressInfo>;

  /** Establish Duplex byte channels to remote loopback ingress; upper layers execute HTTP/WS over them. */
  openChannel(target: RemoteTarget, ingress: SourceServerIngressInfo, ctx): Promise<Duplex>;

  /** Run remote management commands (status/update/migrate retry/uninstall, etc., always --json). */
  exec(target: RemoteTarget, argv: string[], ctx): Promise<RemoteExecResult>;
}

interface SourceServerProbeResult {
  platform: string;
  arch: string;
  installed: boolean;
  installedVersion?: string; // bin/pixcode --version
  daemonStatus?: PersistedServerStatus; // status.json read results (valid/missing/invalid)
}

interface SourceServerIngressInfo {
  port: number; // dynamic ports from status.json
  ingressToken: string; // run/ingress-token contents (in-memory state, not written to control-end logs/persistence)
}
```

Contract constraints (connection-method independence, REMOTE-15): handshakes, service collections, identities, lifecycles, and error semantics above Adapters are completely consistent; contract tests run the same case set against fake/real implementations of the three Adapters, forbidding any `kind`-specific business branches from leaking above Manager layers.

Remote platform support retains the current state: remote environments for all three transports require POSIX (linux/darwin), and win32 remotes continue to be rejected (`assertSupportedRemoteEnvironment` semantics retained); win32 assets in R2 release packages serve only "local manual Server CLI installation" scenarios and do not belong to the R3 remote connection matrix.

- Unsupported platforms use public code `remote-platform-unsupported` and are not grouped into generic preflight or download failures. There are three sources: uname reports win32; probe scripts fail because of Windows native shells (SSH exec fixedly enters `/bin/sh`, Windows OpenSSH cmd/PowerShell cannot find it, and stderr contains clear features such as `CommandNotFoundException` and `is not recognized as`); release resolvers receive architectures other than x64/arm64 (such as riscv64). Garbled text is not Windows evidence: probes are shared by SSH, WSL, and Docker, and POSIX startup scripts' local-encoding errors and `wsl.exe` UTF-16LE prompts decoded as UTF-8 likewise produce illegal characters; such failures remain preflight failures with stderr retained; Windows hosts with only local-encoding errors therefore also display preflight failures. Windows prompts reuse "Only POSIX shell environments are supported; native Windows remote hosts are not supported yet". Unsupported-architecture reasons state measured platforms and supported ranges (Linux and macOS x64 and arm64). Enumerations do not use `/` separators: connection-error redaction treats bare `/` after spaces as paths and would mask to line ends.
- The C library floor for Linux remotes is glibc 2.28. Release packages embed official Node.js 22.16.0 Linux builds, which require GLIBC_2.28 (and GLIBCXX_3.4.21 / CXXABI_1.3.9, satisfied by glibc 2.28 distributions); CentOS 7 (2.17), Ubuntu 18.04 (2.27), and similar cannot run them. Musl systems (such as Alpine) are also unsupported: measured installs of gcompat still leave Node reporting `fcntl64: symbol not found`. Probes read `getconf GNU_LIBC_VERSION` in the same round trip; when glibc is absent, they then check `/lib/ld-musl-*.so.1`. When Linux remotes (including WSL and Docker) have glibc below 2.28 or are identified as musl, probes output only `warn` through existing connection logs, stating detection results, bundled-runtime required versions, and possible startup-failure risks, then continue installation confirmation, uploads or remote direct downloads, and existing service connections; refusing connections by glibc reports would prevent even installed services from attempting connections. Hosts retain that log level; no confirmation steps are added and warnings are not converted into preflight failures. When neither item can be read (missing getconf, unrecognizable output), there is no warning and no blocking. Allowing passage does not change bundled-runtime compatibility requirements, and later real installation or startup failures still report through original error channels. When glibc is too low, dynamic linker errors look like ``<program path>: <library path>: version `GLIBC_2.28' not found (required by <program path>)``. Connection-log redaction must mask paths but retain ``: version `<symbol>'`` and the following `not found`, so connection logs and feedback can show which GLIBC / GLIBCXX / CXXABI version is missing (ZCT-2115996335380615168).

Probe-result validation (ZCT-2114700808714715136): `probeSourceServer` is the shared
probe-result validation boundary for SSH / WSL / Docker. Failure of either `uname -s` or `uname -m` must end immediately with that command's nonzero exit code,
without being overwritten into success by the final `printf`. Optional libc, version, release, and daemon-state reads may still be empty.
Even when commands exit 0, non-empty `PLATFORM`, `ARCH`, and `ROOT` must be obtained, `INSTALLED` must be exactly `0` or `1`,
and the `END` marker must be received. Missing or invalid results throw environment-probe failures, retaining missing field names and stderr processed through existing redaction boundaries;
systems are not guessed from stdout, unknown platforms are not reported as confirmed unsupported, and unknown installation states are not projected as `installed=false`.
Existing Sources' installation states and identities must not be cleared because of such failures. Truly identified unsupported platforms/architectures still use dedicated error codes.

```text
Backend read-only commands → probeSourceServer validates exit codes and required results
                   ├─ invalid → preflight failed → retain existing Source installation states
                   └─ valid → original platform-support determination → install / upgrade / reuse
```

This fix does not change probe-segment newline compatibility strategies and does not claim to have identified upstream causes of users' on-site "old versions can connect".
Desktops and phones still consume Source states from the same Window Host; no retries, timeouts, or independent probe states are added.
For acceptance cases and actual run evidence see [RDUX-11-11/12](../conversation-session-case-catalog.md#rdux-11-connection-and-directory-screen-acceptance-accepted).

### 5.2 Three Implementations

| Capability       | SSH                                                                                                                                                                                                                                  | WSL                                                                                                                                                                                                                                      | Docker                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Base             | Existing `SSHBackend` (ssh2; exec forces `/bin/sh`)                                                                                                                                                                                  | Existing `WSLBackend` (wsl.exe -d distro -u user)                                                                                                                                                                                        | Existing `DockerBackend` (docker exec -i)                                        |
| probe/exec       | `client.exec`                                                                                                                                                                                                                        | `spawn wsl.exe`                                                                                                                                                                                                                          | `spawn docker exec`                                                              |
| Upload           | SFTP, falling back to `cat >` pipes on failure                                                                                                                                                                                       | `\\wsl.localhost\` UNC direct copies, falling back to streaming                                                                                                                                                                          | `docker cp`, falling back to `cat >`                                             |
| channel          | `client.forwardOut` → remote `127.0.0.1:<port>` (direct-tcpip, occupying no exec channels); when sshd disables forwarding (`AllowTcpForwarding no`), fall back to stdio bridges (the same proxy-stdio command through exec channels) | stdio bridges (`wsl.exe -d <distro> -u <user> --exec bash -lc '<serverRoot>/bin/pixcode server proxy-stdio --server-root <serverRoot>'`; `--exec` is required, because `--` lets default shells expand commands early, see R3-ISSUE-024) | `docker exec -i <c> <serverRoot>/bin/pixcode server proxy-stdio` (stdio bridges) |
| daemon residency | `serve --daemon` preferentially registers launchd/systemd --user; when service managers are inaccessible or systemd unit loading fails, detached fallback, with the next connection responsible for restart                          | detached fallback; if accessible service managers become available later, the same capability-probing contract is consumed                                                                                                               | detached fallback; exits when containers stop                                    |
| Connection reuse | One ssh2 Client per `buildSshRemoteHostKey` (exec/sftp/forwardOut multi-channel reuse)                                                                                                                                               | Reuses wsl.exe invocation contexts by normalized distro+user                                                                                                                                                                             | Reuses by container                                                              |

- `pixcode server proxy-stdio` (new internal subcommand): after reading this root's `status.json` port, performs pure-byte bidirectional forwarding between stdin/stdout ↔ `127.0.0.1:<port>`; when daemons are not running, outputs one structured error line and exits. It does not call `createLocalServices` and holds no business state.
- Host sides execute HTTP requests and WS upgrades over arbitrary Duplex streams (`http.request`/`ws` both support custom `createConnection`), and SSH forwardOut streams and stdio bridge streams take exactly the same upper-layer code.
- The old main chain's WSL 60s idle TTL and Docker per-session dedicated lifecycle differences are all abolished: connection lifecycles unify as "window-level connections ↔ resident daemons", and workspace runtime start/stop is managed entirely by remote Cores.
- The three Backends' exec exit codes use the same rules. When commands exit normally, their exit codes are taken. When commands are terminated by signals, return `128 + signal value` (for example SIGKILL is 137). When SSH channels close without receiving exit-status or exit-signal, return 255, consistent with OpenSSH clients. The latter two cases are failures and cannot be treated as 0. Exit-code-dependent steps (download, unpacking, update) therefore do not treat killed commands as successes.
- WSL canonical identities (distro + user) are resolved before connection and written into device Profiles, so resolution results can come only from identity probing itself:
  - Probe commands do not take login shells: `wsl.exe [-d <distro>] [-u <user>] --exec bash --noprofile --norc -c '<identity>'`. Output first prints one sentinel line, and only the three lines after the sentinel are read (`$WSL_DISTRO_NAME`, `id -un`, `$HOME`). Text printed by profiles, bashrc, or wsl.exe cannot enter identities.
  - Distros follow `wsl.exe -l -v` lists. When reported distros match an item in lists (case-insensitive), list names are adopted; when they differ, list-selected distros are adopted; only when lists are empty are reported values adopted. Users must pass `isValidWslUser`, otherwise identity resolution fails and Profiles are not written.
  - Identity-resolution failures (including nonexistent distros) are not cached; the next call re-probes.
  - When wsl.exe fails, errors carry exit codes. When stderr is empty, errors carry stdout (wsl.exe often writes errors to UTF-16 stdout). When Main records discovery failures, it expands error fields and cannot record only `{}`.
- Docker Backend direct exec and home-relative path reads validate container references before calling CLIs: after trimming leading/trailing whitespace, they must match `^[A-Za-z0-9][A-Za-z0-9_.-]*$`, accepting names, full IDs, and ID prefixes; illegal references are explicitly rejected, without adding container enumeration or CLI round trips.
- When Docker daemon probing fails, connection errors retain docker CLI original causes (stderr, or errors that docker commands cannot start). Examples include daemons not started, sockets without permission, and docker not installed. Error classification remains "unknown": cause text enters only "details" and logs and cannot be used to guess errors into categories such as "no container write permission". When Main records Docker discovery failures, it expands error fields and cannot record only `{}`.
  - R3 probes execute through `docker exec` and do not pre-run daemon probes. When daemons are unavailable, `docker exec` merely exits nonzero, with exit codes identical to remote script failures (both 1) and indistinguishable. Therefore after probes exit nonzero, Docker Backends re-probe daemons once: when unavailable, report under the previous rule ("unknown", with docker CLI causes), not as preflight failures; when daemons are available, still handle as remote environment check failures. Successful probes add no docker CLI calls.
  - Daemon addresses in docker CLI causes (`unix://`, `npipe://`, `tcp://`) are redacted wholesale as URLs (macOS socket paths contain usernames), retaining body text after addresses. Bare socket paths appearing again later in the same error are also redacted, but the three definite system-diagnostic tails `: connect: no such file or directory`, `: connect: connection refused`, and `: connect: permission denied` must be retained; other tails whose boundaries cannot be determined are still conservatively filtered, without passing private paths containing spaces as body text.
- R1 registry generation/fail-closed/two-stage attachment generation-change mechanisms are retained verbatim.

Daemon startup capability determination is fixed as follows (from 2026-10-23):

```text
serve --daemon
  ├─ existing live daemon (control reports ready / starting)
  │    ├─ default path, service manager accessible, and same root has old identity service
  │    │    └─ with no running tasks, stop old daemons then register by cold startup below; with running tasks, return errors
  │    └─ other cases ────────────────────────────────────► reuse; when starting, wait until ready
  └─ cold startup (no live daemon)
       ├─ explicit opt-out (WSL/Docker) ───────────────────► detached fallback
       └─ default path
            ├─ OS user service manager inaccessible ──────────────► detached fallback
            │    Linux non-interactive SSH first tries /run/user/<uid>/bus
            │    to restore XDG_RUNTIME_DIR/DBUS_SESSION_BUS_ADDRESS
            └─ service manager accessible
                 ├─ registration succeeds ───────────────────────────► OS service
                 ├─ systemd loading-stage failure ────────────────► detached fallback + serviceFallbackReason
                 │    (daemon-reload, enable <unit path>)
                 └─ systemd startup-stage failure (start <unit name>)
                    or launchd / Task Scheduler registration failure ──► return errors (no fallback)
```

- "Service manager inaccessible" is a capability fact, not installation failure: common when SSH enters containers, minimal systems, user managers not started, or macOS SSH sessions lack accessible launchd user domains.
- Capability probing proves only that user manager buses can connect, not that managers can read server roots. `enable` is executed by user managers using managers' own group lists and mount views, not SSH sessions'. When users join directory-access groups only after managers start, or managers use private `/tmp`, `enable` fails (`Access denied`, `Unit file … does not exist`), while detached fallback derived from SSH sessions for the same root can run normally (2026-10-23).
- Automatic fallback does not change Source/Task/Session authority; Desktop disconnection releases only attachments. Fallback processes keep running while remote environments survive and are relaunched after host/container restarts by existing startup reconnections or manual connections.
- Connection-log daemon stages report only actual actions of this connection: startup methods (detached fallback or OS user services) are reported only when this connection executed `serve --daemon`; when probes already confirmed daemons ready and reused them, only reuse is reported. Reuse must not look like another instance was started.
- Probes' "ready" is only disk snapshots: `status.json` is ready and its Core PID can `kill -0`. After remote environment restarts, snapshots remain, PIDs may have been reused by other same-user processes, and ports may have no listeners. Reuse is therefore only an optimization saving one `serve --daemon`, not a source of readiness facts (2026-10-21):
  - When handshakes fail after reuse (not cancelled), Managers fall back to executing `serve --daemon --json` once, then handshake once more. `serve --daemon` reads Supervisors' real-time state through control sockets, taking over residual locks and relaunching when necessary.
  - Fallback happens only once. Second-handshake failures are reported verbatim; connections that actually executed `serve --daemon` this time do not fall back again on handshake failure.
  - When Supervisors are alive and Core event loops are stuck, control real-time state remains ready before Supervisor determination, and fallback can obtain only the same port. Recovering stuck Cores is handled by Supervisor liveness checks ([R2 §4.2 Core Liveness](./r2-server-cli-and-daemon.md#core-liveness)), and Desktops add no force-kill or restart paths; after Supervisors restart Cores, the next connection reads new ports (ZCT-2113570821476302848).
  - First-handshake connections are already closed, and their close events cannot count toward second handshakes. Late closes are ignored by handshake identity; closes triggered synchronously on failure (`ws` emits `error` then `close` in the same tick on upgrade failure, before failures reach callers) are isolated by clearing "closed before publication" records at each handshake start (2026-10-22).

```text
probe: status.json ready + Core PID alive ──► reuse ports ──► handshake
                                                        ├─ success ──► online
                                                        └─ failure ──► serve --daemon --json (control real-time state) ──► handshake once more ──► online / report failure
```

- For Linux SSH, if `/run/user/<uid>/bus` exists, that user bus should be used to complete service probing and registration even when sshd does not inject `XDG_RUNTIME_DIR`/`DBUS_SESSION_BUS_ADDRESS`; "environment variables missing" must not be misjudged as "systemd does not exist".
- Linux capability probing reads `systemctl --user show --property=Version`, confirming user manager accessibility only when exit codes are 0 and non-empty `Version` properties return. Chroot / offline environments may skip commands and return 0; such results without property responses must enter existing detached fallback, without relying on localized stderr copy for judgment or overriding users' offline environment settings.
- Capability probing retains 2-second process timeouts. After commands are terminated by signals, executors must close local stdout/stderr pipes and return failures, without continuing to wait for D-Bus helper processes holding pipes to exit; normal exits still wait until `close` before reading complete responses. This closure does not change service-registration error propagation or add startup paths.
- After successful probing, fallback decisions follow which registration step execution reached, not stderr copy (2026-10-23):
  - Linux systemd registration is split into three calls: `daemon-reload` → `enable <unit path>` → `start <unit name>`. The first two are loading stages, and the third is the startup stage.
  - When loading stages fail, no units were started this time (measured units after failure are not-found / inactive with no jobs), and CLIs directly switch to detached fallback without stopping or disabling units before fallback. Successful output has `serviceRegistered=false` with optional field `serviceFallbackReason`, whose value is the original registration-failure error; non-`--json` modes write one prompt line to stderr. That reason is not written to `status.json`.
  - When startup stages fail, units are already enabled and may be starting or waiting for automatic restart; automatic fallback would first need to stop and disable units, so errors are returned verbatim. Cores not ready and launchd / Task Scheduler registration failures likewise return errors verbatim without fallback.
  - When detached Supervisors after fallback still fail to start, fallback failure causes are reported through existing error chains, without appending registration causes.
- Connection-log detached fallback lines attach `serviceFallbackReason`, retaining connection logs' existing redaction rules; copy is unchanged when no reason exists.
- Each cold startup reselects startup methods without persistently saving fallback choices. After environments are fixed, the next cold startup automatically switches to OS services. Live daemons (ready / starting) are always reused: even if service managers later become available, fallback is not stopped, and running tasks do not cause errors; only the next cold startup after fallback stops switches to OS services. The sole exception is same-root old identity service migration, for whose rules see [R2](r2-server-cli-and-daemon.md).
- Daemon startup owners are still selected by Server CLIs between OS services and detached Supervisors, without adding retries, state caches, startup locks, or parallel startup paths. The same canonical server root has only one Supervisor and Core, guaranteed by existing `server.lock`: later Supervisors exit when lock acquisition fails, without changing status. When previously successfully registered enabled units and fallback start simultaneously, or two CLIs fall back simultaneously, later arrivals fail lock acquisition, with results identical to WSL/Docker fallback. Running Supervisors that lose locks no longer write status and end after stopping Cores; for rules see [R2](r2-server-cli-and-daemon.md) (2026-10-26): nonexistent lock files (server roots deleted or replaced) end with exit code 1, with new instances launched by service managers or the next `serve --daemon`; locks with changed owners end with exit code 0, new owners are already running, and service managers do not restart.
- When `serve --daemon --json` exits nonzero, Adapters must first parse structured `{ error, code?, retryable? }` from stdout, then use stderr as supplementary diagnostics. Node warnings, login banners, or shell noise must not overwrite real CLI errors.
- Server CLI `--json` results (success or failure) are the last single-line JSON objects in stdout; Adapters skip plain-text lines before and after them when reading results. Some SSH bastions merge remote stderr into stdout and deliver it only after stdout ends, so Node warnings may appear after result lines; the last non-empty line cannot be treated as the result.
- Source Server bootstrap executables are placed in temporary staging under final executable roots (`~/.pixcode/server`), not executed from commonly `noexec` `/tmp`; archive temporary files must still be cleaned after success, failure, and cancellation.
- Remote direct downloads treat only curl/wget, tar, and SHA-256 tools as required capabilities; awk/wc/date and similar only enhance progress, degrading to speedless progress when missing rather than blocking downloads. Desktop download-then-upload must likewise probe tar before uploading, avoiding failure only after large archives finish transferring.
- When macOS builds POSIX archives, bsdtar xattr/PAX metadata must be explicitly disabled; setting only `COPYFILE_DISABLE=1` is insufficient to remove `LIBARCHIVE.xattr.*`, otherwise Linux extraction emits thousands of unknown extended header lines per entry and masks real errors.

### 5.3 Discovery, Installation, and Upgrade Chain

```text
probe ──installed and daemon ready──────────────────────────────► ensureDaemon (reuse)
  │
  ├─ not installed ──► show target account/version/install location, user confirms ──► upload archive (platform-matched R2 release package)
  │                                                        └─► remote local archive installation (immutable promote)
  │                                                              └─► serve --daemon ──► ready
  └─ installed but version-incompatible ──► §6.3 upgrade flow (same install/update chain)
```

- Release package sources: retain existing remote asset distribution modes (CDN manifest + local cache + `assetInstallMode` remote direct-download options), with asset content changing from "loose file sets" to `pixcode-server-<os>-<arch>.tar.gz` for four `linux/darwin × x64/arm64` platforms. Version roots must simultaneously publish independent `source-server-release.json`, recording `version`, `fileName`, `sha256`, `sizeBytes`, and relative `urls` by target; Desktops and remote direct downloads must consume the same description and verify SHA-256 before installation. Windows stages may still produce `.zip` for R2 local verification, but R3 remote environments do not accept win32 and it does not enter Desktop Source Server resolver release contracts.
- Formal `build:remote-assets` executes only four targets' Server CLI stages, copies descriptor/archive to current-version release roots, and uploads; from R3 onward it no longer builds or publishes legacy `manifest-*.json` / `components/**`. CI validates file by file fail-closed before copying and uploading, forbidding development worktree `dist-release` caches as release evidence. Published old versions' legacy objects continue to be retained by CDN/OSS, and deleting new-version build entries must not delete historical objects.
- `assetInstallMode` determines only which side obtains archives: `local-download-upload` has Desktops download and verify, then upload through Backends; `remote-download` has SSH targets download and verify using descriptor URLs; both paths, starting from remote temporary archives, must converge to the same `pixcode update --from-archive`, forbidding restoration of old loose-component installers.
- Remote application entry: `pixcode update --from-archive <path> --json` (R2 update adds local archive sources; first installation first unpacks `bin/pixcode` for bootstrapping). Installation, upgrades, component caches, atomic switching, and failure rollback all reuse R2's verified release semantics, and Adapters do not invent second installation logics.
- First installation immediately executes `serve --daemon`: when OS user service managers are accessible it returns `serviceRegistered=true`; otherwise it automatically takes detached fallback and returns `false`, with connection logs clearly stating "resident while current remote environments survive, automatically launched by connections after restarts".
- Source Server deployment strategies must explicitly distinguish `release-versioned` from `development-content-addressed`. They differ only in "whether updates are needed" determination: packaged Desktops fixedly use the former, judging only by version compatibility; unpackaged development SSH uses the latter, judging updates needed when Server versions equal current archive versions but `archiveSha256` differs or remote identities are missing. Identical SHA continues reuse; that determination must not spread to production or WSL/Docker.
- After updates are judged needed, both strategies' update logic must be completely identical: connection flows only set Profiles to `needs-upgrade + updateAvailability: required` and reject connections with `source-server-upgrade-required`, without directly executing archive updates inside connection flows; updates themselves are uniformly executed by §6.3's `updateSource → Manager.updateServer` (`updating` states, operation logs, `force:false` first, then `force:true` only after explicit user confirmation following running-task guards). Therefore automatic updates in connection wizards, "update now" entries for startup reconnection/disconnect recovery, and forced-update confirmations apply equally to development states. (R3A-B-06 correction: previously development states directly ran `installOrUpdate` inside connection flows, guards could appear only as ordinary connection failures, and UI had no forced-update entry.)
- Development content refresh accepts only this round's local staging descriptor/archive and uniformly takes Desktop uploads; even when SSH Profiles save `remote-download`, it must not switch to obtaining same-version artifacts from CDN. If local artifacts are missing, verification fails, or updates are blocked by running-task guards, connections must fail closed, forbidding CDN fallback or continued old-release operation.
- Development `bootstrap:with-remote` must call the same Source Server staging entry as CI and refresh descriptor/archive; ordinary `bootstrap` continues to skip remote resources. Successful returns mean all repository-source-derived runtimes, plugins, and archives were built this round, and only fixed-version verified external binaries may reuse caches. Staging starts by invalidating old descriptors, atomically writes and verifies all four platform archives, then atomically publishes new descriptors; failures must not leave old generations consumable by development connections. The Linux development-specific entry `prepare:remote-assets:linux` reuses the same path, building and publishing only `linux-x64` / `linux-arm64`, with descriptors listing only this round's targets and no historical macOS entries mixed in; for environments and usage conventions see [Bootstrap Commands](../bootstrap.md).
- Old main-chain loose files in remote `~/.pixcode/server` (`node`, `pixcode-server.cjs`, `agents/`, `build/`, `tools/`) share directories with R2 layouts: R3 installations **do not delete** these old files—unupgraded old-version Desktops still depend on them to run old main chains; cleanup belongs to R4. R2's uninstall allowlist must expand to list these old paths, ensuring post-R3 `pixcode uninstall` can clean them together and write `preservedPaths` reconciliation.

## 6. Handshake, Authentication, and Version Compatibility

### 6.1 ingress Authentication (Completing R2's Leftover Security Boundary)

R2's loopback-only is a network-location boundary: on multi-user servers any local process can access `/ws` and capability issuance endpoints. R3 tunnels expose this port to "any PixCode user who can connect to that machine", so it must first be closed:

- At daemon startup, write random tokens to `<serverRoot>/run/ingress-token` (0600, rotated at each daemon startup);
- Core ingress requires `authorization: Bearer <token>` for all `/api/*`, `/ws`, and `/ws/host` (or `?token=`, reusing carrying methods already implemented by existing server transport clients); `/api/server-info` allows anonymous degraded forms returning **only version and compatibility fields**, for upgrade prompts;
- Adapters read that file as target users through transport channels during bootstrap—being able to read 0600 files proves callers are the same OS users, upgrading authentication boundaries from "network location" to "OS user identity";
- Tokens reside only in Host memory and are not written to control-end persistence or logs; files are re-read on WS reconnection (tokens have rotated after daemon restarts);
- One-time host capability tickets (30s TTL, deleted on consume) remain second-layer gates for `/ws/host`, with unchanged semantics;
- `server-info.authRequired` changes from hardcoded `false` to truthfully reflecting token requirements.

### 6.2 Handshake Sequence

```text
Adapter                                    remote daemon (Server Core)
  │ probe: exec bin/pixcode status --json / read status.json
  │ ensureDaemon: serve --daemon (when necessary)
  │ read run/ingress-token (0600)
  │ openChannel ══ Duplex → 127.0.0.1:<port> ══════════════╗
  │                                                        ║
  │ GET /api/server-info (Bearer token) ──────────────────►║
  │ ◄── { serverId, version, compatibility{min…}, migration{failedPathCount}, identity{osUser,hostname}, … }
  │
  │ ① version compatibility judgment (newer-end manifest, see §6.3) → if incompatible, stop at needs-upgrade
  │ ② Profile.sourceServerId backfill/verification: inconsistent with existing records → handle as new Source Servers and prompt
  │
  │ POST /api/rpc-host-capability (Bearer token) → ticket
  │ WS /ws/host + ticket + token ─────────────────────────►║ desktop-continuous / trusted-host-relay
  │ assertRemoteWorkspaceRpcContract (channel integrity)
  │ → Main: ProviderProvisioningEnvironmentCoordinator.register(...).initialSync
  │   (first-connection barrier, §8.3.2: publish ready only on applied/already-applied; failed/rollback_failed/unsupported take connection failure)
  │ → online: register Controller sources, read authoritative task facts
  │
  │ (canonical key resolution/merging is not in handshake stages: executed lazily by workspace opening,
  │   failures block only that workspace's opening, see §9.2; migration.failedPathCount is only for connection pages to display report entries)
```

`/api/server-info` extensions (all new fields optional, `protocolVersion` remains 1):

```ts
interface ServerRemoteInfo {
  serverId: string; // = installationId = sourceServerId
  version: string;
  protocolVersion: 1;
  authRequired: boolean;
  compatibility?: CompatibilityManifest; // required from R3; missing → judged pre-R3, upgrade required
  migration?: { failedPathCount: number }; // counts of workspaces with multi-route merge failures; display only, does not block connections
  identity?: { osUser: string; hostname: string };
  capabilities: { desktopContinuous: true; websocketRpc: true };
}
```

When Servers construct their own outputs they use strict schema self-validation; when Desktops/control ends parse wire inputs they ignore unknown fields, ensuring
new optional fields under `protocolVersion=1` do not break old clients. Anonymous server-info uses independent schemas, exposing only
`version/protocolVersion/authRequired/compatibility`, without forcing complete handshake schemas onto it.

`identity.osUser` is display information for system users and does not participate in `sourceServerId`, workspace identity, or authentication.
Server Cores and direct HTTP Servers share Node-side parsing: preferentially read `os.userInfo().username`;
when systems return `uv_os_get_passwd` `ENOENT` and runtimes provide `process.geteuid()`, use
`uid:<effective UID>`, consistent with effective users queried by `os.userInfo()`. When Docker runs with numeric UIDs not registered in `/etc/passwd`, it must still listen normally and publish
ready. Forgeable `USER` / `USERNAME` must not be read as substitutes for system identity, and container account databases are not modified; other
query errors or platforms without numeric UIDs continue to retain original errors.

```text
Username queryable → original username → server-info
User entry nonexistent → current process numeric UID → server-info → Core ready
Installation UUID → sourceServerId / workspace identity (independent of the above display values)
```

Regression: two HTTP entries verify handshake information remains readable when user entries are missing; `R3A-TRN-01-UID` through Desktop
Docker entries connects numeric-UID containers and opens projects, checking Server ready, installation UUIDs, and `uid:10001`.

Verification (2026-10-20): 23 focused regressions passed; 239 affected test files completed verification (one unmodified
telemetry test timed out on first triggering Electron downloads, and targeted reruns passed 2/2 after downloads completed). Types, Lint, formatting, and
architecture checks passed. macOS arm64 Desktop → Linux arm64 Docker `R3A-TRN-01-UID` passed,
run `local-docker-20261020151240-63b1f0`, with evidence including screenshots, `docker-transport.json`, and run logs.
Kept pending, not promoted or added to CI; Windows/WSL, Linux x64, and phone GUI were not actually run.

### 6.3 Version Compatibility and Remote Updates (D10)

- Desktop build artifacts and Server CLI release packages each embed `CompatibilityManifest`; judgment rule: take the end with newer `productVersion` and use its `minCompatibleVersion` to judge the older end; compatible with different versions → after successful connection, proactively display one non-blocking "update available" prompt and retain update entries on Source management pages; incompatible → block business connections and display current versions/minimum versions/ends to upgrade.
- Server older: when users explicitly click connect, automatically initiate one protected `force:false` update inside connection wizards (except when remotes carry valid
  `downgradedFrom`, see "Explicitly switching remotes when Desktop is older" below); with no running
  Tasks, update directly and continue original connection intent, confirming with users whether to force interruption only after receiving running-task guards. Startup reconnections,
  disconnect recovery, and offline probing still stop at `needs-upgrade`, providing only "update now" without silent updates or confirmation popups. Upgrade commands use
  `profileId + target` as addressing boundaries and do not require prior handshakes to obtain `sourceServerId`; after Desktops parse current release archives they
  uniformly call Adapter `installOrUpdate`, so pre-R3 can also upgrade first and then handshake. When running Tasks exist, guard
  errors are returned by default to wait, and continuation is allowed only when users explicitly choose force. **Updates are explicit orchestration operations**: connections enter `updating` states, passive
  disconnect retries; after updates complete, proactively re-handshake and backfill `sourceServerId`, displaying causes and retries on failure without depending on §7 passive probing.
- **Connections during updates (2026-10-30, ZCT-2116085848489570304)**: when the same Profile or same Source has in-flight updates,
  Managers' public `connect` entries (window connections, device-card connections, identity confirmation, startup reconnection), before writing state and device operation logs,
  reject with `source-server-update-in-progress` (`retryable:true`): no probe, no transport creation, no change to `updating`.
  Re-handshakes after updates complete take internal connection flows and do not pass through that entry. Original connection intent is continued only by the party that initiated updates; later connections do not merge into
  updates, because they would have to wait for entire updates and cannot handle running-task guard force confirmations. UI displays that code as "remote service is updating"
  waiting points, not counted as connection failures and not triggering new updates from it. Previously, when the same wizard connected again during update uploads, connections probed old versions,
  changed state to `needs-upgrade` and replaced update logs, users saw only "upgrade required", and updates still proceeded in the background.

```text
Update flight (profileId / sourceServerId) ── probe ── archive ── install ── internal re-handshake ── online
          │
Other-entry connect() ── hits in-flight updates for the same Profile or Source ── reject source-server-update-in-progress
                                                     (no state changes, no log writes, no transport creation)
```

- **Update local stages and cancellation (2026-11-03, ZCT-2117527614209818624)**: one update has two stages. Local stages are probe,
  release parsing, and local archive downloads (local-download-then-upload mode); remote stages start from Adapter `installOrUpdate` (preflight,
  upload or remote download, unpacking, verification, restart), followed by internal re-handshakes.
  - While local stages are in progress, Host state snapshots additionally carry `updateCancelable: true` on `updating`. Before calling
    `installOrUpdate`, Managers synchronously remove that field; later cancellation requests have no effect. Fields are maintained solely by Hosts, and Renderers only read them.
    When Hosts write state, they derive this field from that Profile's update flight: it is included only when writing `updating` with updates in local stages not yet cancelled.
    Therefore, after old online connections close during local downloads (connection-invalidation projections for expected disconnects), snapshots still carry that field.
  - `SourceServerManagementService.cancelSourceUpdate(profileId)` cancels only that Profile's update flights in local stages,
    returning `{ canceled }`; other cases are no-ops returning `canceled: false` without errors. Snapshots Renderers receive may be slightly later than
    Host stage switches, so cancellation follows return values. Cancellation uses independent cancellation signals, not disconnection: it does not delete recovery intent or publish offline terminal states.
    Updates close along failure paths without writing error fields: online cases restore pre-update states; offline cases match failures, re-entering
    recovery when recovery intent exists, otherwise becoming unconnected while retaining compatibility fields (devices still needing upgrades continue to display "update needed"); routes without device identities yet restore
    pre-update states. Device operation logs record at info level
    `remote-connection-canceled`, and `updateSource` rejects with the same error code. Remotes were not written, so no rollback is needed.
  - Release parsing receives update cancellation signals: descriptor and archive requests and disk writes all pass `signal`, and after abortion no next
    candidate address is attempted, with incomplete temporary files deleted. Explicit disconnection, Profile deletion, and Host release can therefore also stop local downloads immediately.
    First-installation connection flows reuse the same resolver, passing connection flights' cancellation signals and logs: "Cancel connection" likewise stops local downloads immediately,
    and installation stages likewise display download progress.
  - When downloading archives locally, write `download` stage logs: first record "download started", then write at most once every 500 milliseconds
    `download progress: N% (downloaded/total MB, speed MB/s)`, with `progress`. Formats match upload progress, and wizards, device cards, and
    recent logs reuse them directly. Cache hits do not download or write progress. Remote-download mode progress still comes from remote command output.
  - Timeouts are unchanged this phase: local requests still use Node fetch (undici) default timeouts (failing after about 300 seconds when connections stall).
  - Previously local stages had no logs and did not respond to cancellation; wizards' "Cancel connection" was disabled throughout updates. Downloading 90MB archives
    on slow networks takes minutes, users saw only "Checking the remote device", and interfaces stayed at "updating" without exits.

```text
updateSource ─► updating + updateCancelable ─► probe ─► parse descriptor ─► local download (download progress)
                     ▲  cancelSourceUpdate: abort local requests, close as failures (no error fields) ┘
                     └───────────────────────────────────────────────────────────────┐
Before installOrUpdate: remove updateCancelable ─► preflight / upload / unpack / verify / restart ─► re-handshake ─► online
                                              (remote stages: cancelSourceUpdate is a no-op)
```

- Host state snapshots are the sole authority for version judgment, fixedly carrying
  `updateAvailability: none | available | required`, `currentVersion`, `availableVersion`,
  `minimumVersion`, `upgradeTarget`, `errorCode`, `retryable`, and additionally carrying
  `downgradedFrom` when remotes are explicitly switched to old versions; Renderers do not compare versions themselves.
- `source-server-upgrade-required` connection failures retain `profileId`s actually used by Hosts, validated by strict Host response schemas and passed through Main. They identify only this failure's route, and upgrade eligibility must still read latest Host snapshots; no credentials are passed and no persistent state is added. After WSL parameter normalization, wizards continue updates and reconnections with that route's actual target, avoiding upgrade-entry no-ops caused by default users differing from UI original parameters.
- Automatic upgrades are constrained by immutable target identities at failure time, and `profileId` identifies only editable records. WSL upgrade failures and installation waits both return this resolution's `resolvedWslTarget`. Wizards first verify latest Profiles' targets, then submit `updateSource({ profileId, expectedTarget, force })`; `expectedTarget` contains only SSH addresses/ports/users/configuration aliases, WSL actual distros/users, or Docker containers, without credentials.
- Hosts perform strict runtime validation on `expectedTarget` and compare current Profiles with resolved targets. Updates use fixed targets resolved from the same Profile snapshots and cannot fetch targets by ID again after validation; mismatches return `remote-target-changed` without probe/install/reconnect, and UI terminates old upgrades and displays explicit retries. Original identities are still carried during force confirmations. Old management entries without expectedTarget remain compatible; desktop continuous / phone replayable and remote task owners are unchanged.

```text
Failed target A → UI latest Profile verification → expectedTarget=A → Host verifies and fixes A → update
                    changed to B ─reject──────┘           changed to B ─reject──────┘
Host has fixed A → later Profile edits B → in-flight operations still use only A
```

- `source-server-install-required` likewise retains actual `profileId`. WSL installation-failure responses additionally carry strictly validated `resolvedWslTarget: { kind: "wsl", distro, user }`, with both identity fields non-empty and no credentials. It comes from this Host connection request's resolved target, independent of attached installation previews; the same target can still be confirmed when previews are unavailable. That field is retained through Main, platform, and original project failure handoffs, without changing discovery caches, persistence, installation authorization, or desktop/phone transport boundaries.
- Public error codes are uniformly registered by `@pixcode/shared` and consumed by CLI/Host: running-task guards use
  `source-server-update-running-tasks` (`retryable:false`, allowing explicit user `force`), compatibility blocking uses
  `source-server-upgrade-required`, connections rejected during updates use `source-server-update-in-progress`,
  unauthorized downgrades use `source-server-downgrade-unconfirmed` (`retryable:false`); workspace migration and bind cancel likewise must not maintain their own allowlists.
  Remote service lifecycles (§8.4.5) use `source-server-stop-failed` (Supervisors failing to stop Cores enter `stop-failed`) and
  `source-server-control-unresponsive` (control request timeouts; uniformly coded by control clients, with all control command timeouts carrying this code).
- Connection/deployment failures are uniformly classified through shared: authentication failure, additional verification required (second verification), connection refused/unreachable, timeout, host nonexistent, explicit SSH host-key verification failure, download, upload, preflight, installation, remote space/permission, cancellation, and unknown all have public codes. AggregateError reads inner codes, empty messages get non-empty fallbacks, and Host failure responses cannot hang because schemas reject them; UI maps Chinese and English, with unknown codes displaying generic copy.
- User-visible logs receive only explicit pipeline progress, without forwarding Host console/other-service diagnostics. Absolute paths, tokens, credential references, and device identifiers are uniformly redacted; waiting for installation confirmation is info. Connection feedback prefills this log and does not upload full diagnostic files by default.
- Connection-log credential fields also include various `apiKey` / `api_key` / `api-key`, `secret`, Authorization, and Cookie / Set-Cookie; both Bearer and Basic credentials are masked. Ordinary Authorization/Cookie Header values are covered to line ends, structured fields with quoted key names are filtered by complete escaped strings; repeated filtering remains idempotent, and later log lines are retained.
- Server CLIs natively provide `version --json`/`--version` and must not delegate version output to Agent `pixcode.cjs`. When probing pre-R3
  installations, extracting the sole legal semver from old text output is allowed; when compatibility cannot be proven, conservatively enter `needs-upgrade`.
- Desktop older: the main action is upgrading Desktop; Servers must not be automatically downgraded. When users still want to use that remote after rolling back Desktop,
  users confirm switching under "Explicitly switching remotes when Desktop is older" below.
- Existing R2 servers (without compatibility fields) are judged too old and take the same upgrade chain; R3 Desktops' `minCompatibleVersion` is set to the first Server version carrying R3 handshake contracts.
- Current releases by default declare no `pixcodeCompatibility` override in root `package.json`; Desktop and Server CLI builds both fall back missing `minCompatibleVersion` to current `productVersion`, so by default only same-version compatibility is promised. Lower `pixcodeCompatibility.minCompatibleVersion` may be explicitly declared again only after cross-version contract and release verification complete.
- When Servers are older and must upgrade, startup reconnection prompts, connection-wizard failure panels, and connection management pages must all provide in-place "update now" and uniformly submit to `SourceServerManagementService.updateSource`; users must not be required to remember or find sole entries in Settings. When Desktops are older, main actions still lead to Desktop upgrades without Server update actions; secondary "switch remote to <version>" is provided only in connection-wizard failure panels and device cards.
- Source Server update Toasts for startup/task-list reconnection use independent display variants: top-centered, fully wrapping device and version copy, complete "update now" and close entries. That variant serves only Source Servers and does not change positions or truncation rules of existing compact update Toasts such as Desktop application updates.
- After connection wizards take over a target, that target's Server-must-upgrade prompts are presented by wizards, without duplicate global Toast prompts; collapsing wizards retains takeover, released only on exit/target reselection, and other devices and Desktop upgrade prompts are unaffected. Wizards synchronously publish targets before initiating connections and cannot wait until `needs-upgrade` to suppress prompts. When Hosts enter `updating`, upgrade needs clear, or Profiles are removed, old upgrade Toasts are immediately revoked; click actions must recheck current snapshots, and the same prompt submits updates only once. After failures return to upgrade-needed states, retry entries are retained, without permanently losing notifications through old-prompt deduplication.
- Update actions execute with `force:false` by default first; only after receiving `source-server-update-running-tasks` guards do they second-confirm with users and retry with `force:true`. "Version incompatibility" itself does not equal authorization to force-interrupt running Tasks.
- "Updating" must override old required/error copy in all entries, displaying clear loading, current structured stages, and expandable logs; percentages display only when uploads/downloads produce verifiable numbers, with indeterminate progress in other stages. After success, automatically re-handshake and continue original connection intent; failures retain stages, logs, retries, and manual guidance.
- `applied:true` is a complete remote runtime convergence contract: `current.json`, Supervisor, Server Core, and Agent/Plugin Host
  must come from the same target release. Current Supervisors may first verify candidate Core ready, but target-version CLIs must then stop
  old Supervisors, re-execute `serve --daemon` from target immutable releases, and only after control runtime identity verification
  allow success; `status.version` or new Core ready must not be treated as whole daemons having changed generation. Brief offline periods during updates belong to
  `updating` and cannot publish new online attachments.
- Explicit updates of identified Sources must reuse §7.1's physical → logical generation-change seam: only when old physical connections are actually removed from Manager online owners are that Source's existing logical workspaces marked recoverable offline; after new physical connections handshake successfully, reconnect handles for the same Source must be published, with `WindowRemoteConnectionRegistry` changing generation for `remoteSessionId`, generation, scoped services, and Desktop/Mobile attachments. When running-task guards or update preparation fail and old physical connections remain alive, invalidating or generation-changing logical workspaces is forbidden.

```text
Version incompatible
  ├─ user explicit connection ─────────► connection wizard automatically updateSource(force=false)
  ├─ startup/reconnection Toast ──────► "update now" ─┐
  └─ remote device Server card ─► "update now" ─┴─► updateSource(force=false)
                                                           │
                                                           ├─► Host operation log Event
                                                           │      └─ phase / message / real progress
                                                           ├─ running-task guard
                                                           │      └─ user confirms ─► force=true
                                                           └─ old physical owner removed
                                                                  └─ logical offline
                                                                       └─ success ─► re-handshake
                                                                            └─ logical/attachment generation change
                                                                                 └─ continue original connection intent
```

**Explicitly Switching Remotes When Desktop Is Older (2026-10-21)**

Scenario: after users upgrade Desktop, wizards upgrade remotes to new versions; users then roll back Desktop, and old Desktops cannot connect because Servers are newer.

- Entry: secondary actions appear only under `needs-upgrade + upgradeTarget: controller + updateAvailability: required`
  "Switch remote to <Desktop version>", located in connection-wizard failure panels and device cards' must-update areas; main actions remain "Update desktop".
  Startup Toasts do not provide that action. Version numbers take Host snapshots' `currentVersion` (the older end, namely local Desktop).
- Confirmation: clicks require second confirmation. Copy explains: devices still using new versions need to upgrade remotes again when connecting; old versions may not fully display
  content written by new versions. Cancellation sends no requests.
- Execution: after confirmation, submit `updateSource({ profileId, expectedTarget?, allowDowngrade: true, force: false })`, reusing
  the same update chain: `updating`, operation logs, and after running-task guards users confirm and retry with `force: true`, with retries retaining
  `allowDowngrade`. After success, re-handshake and continue original connection intent.
- Authorization owner: downgrade determination is executed only by remote Server CLIs. After `pixcode update --from-archive` holds update locks, it compares archive
  versions with `current.json` versions. When targets are lower without `--allow-downgrade`, delete this write's `pending.json` and fail with
  `source-server-downgrade-unconfirmed`, without switching releases. Desktops do not prejudge directions from probe results: after probes,
  other devices may already have upgraded remotes to higher versions, and ordinary upgrades then cannot silently downgrade them either.
- Downgrade markers: when CLIs accept downgrades, write `<serverRoot>/downgrade.json`: `{ releaseId, fromVersion }`. Markers are valid only when
  `releaseId` equals `current.json.releaseId`. Later upgrades or failure rollbacks to other releases naturally invalidate them,
  without extra cleanup. Probes read them in the same remote round-trip; Hosts publish `downgradedFrom` only under `needs-upgrade + upgradeTarget: server`,
  and that field is retained with compatibility fields in `updating`, `offline`, and retry states.
- New-version Desktop reconnecting: when remotes carry `downgradedFrom`, connection wizards do not automatically update. Failure panels explain remotes have switched from `downgradedFrom`
  to current versions, upgrading only after users click "update now" to confirm. Startup Toasts and device cards already require user clicks, with unchanged behavior.
- Data: switching changes only program releases, without rolling back or migrating user data. Risks match local Desktop rollback; see §9.3.

```text
Desktop 3.17 connects → wizard automatically upgrades → Server 3.17
Desktop rolls back to 3.16.2 → connects → needs-upgrade(upgradeTarget=controller)
   ├─ "Update desktop" (main action)
   └─ "Switch remote to 3.16.2" (secondary action) → second confirmation → updateSource(allowDowngrade=true)
          → CLI: target < current with --allow-downgrade → write downgrade.json → switch release
          → re-handshake → online
Desktop 3.17 reconnects → probe: version older + downgrade.json valid
   → needs-upgrade(upgradeTarget=server, downgradedFrom=3.17)
   → wizard does not automatically update → user clicks "update now" → normal upgrade → downgrade.json invalidated
```

- Update failure: update operation states and compatibility states are separate columns. If Sources were online and version-compatible before updates, after running-task guards, download/upload, or installation failures the original `online + updateAvailability` facts must be restored, attaching only this update's errors and retry/force-update entries; usable Sources must not be rejudged as `needs-upgrade + required`. Blocking `needs-upgrade` is entered only when handshake compatibility is explicitly incompatible, or development content-addressing determines archive SHA mismatch (updates required before connection). Phase one adds no extra release rollback orchestration at control ends.
- Explicit disconnection, deleting Profiles being updated, or Host release must cancel in-flight updates held by Managers, covering probe, release parsing (including local downloads, see "Update local stages and cancellation" above), installation, running-task list reads, and re-handshakes. Profiles that have not yet obtained `sourceServerId` are also cancelled by Profile; Source disconnection cancels all that Source's updates. Late successes, failures, and cleanup must not redial, publish online, restore old states, schedule retries, or overwrite later manual connections. Cancellation terminates only local connection intent and does not promise rollback of already-applied remote releases; normal updates and unexpected disconnect recovery retain existing contracts.
- When deleting non-current update routes, if updates have invalidated old physical connections and that Source has no other in-flight updates, Managers must hand recovery back to still-retained original recovery routes within deletion operations, reusing existing retries; they must not wait for cancelled updates' late results. No additional recovery starts when still online, later connected, or other updates remain in progress. Deleting current recovery routes, explicit disconnection, or Host release remains terminal without selecting substitute routes; desktops and phones continue consuming the same Source recovery owner.
- Host release must also clear offline Sources' recovery inputs, covering connections in retry or offline probe; late catches after flight abortion must not reschedule timers or publish ownerless connections.

```text
Update → Manager registers independent operations → probe / archive / install / re-handshake → online
              │
Disconnect / delete / release → cancel and remove that operation → late results only exit
                                           └─ retain offline / deleted states / later new connections
```

```text
A online → B updates → old physical connection invalidated → delete B
                                  ├─ other updates remain → closed by those updates
                                  └─ original recovery route A still retained → existing retries → A online
```

## 7. Connection Lifecycle and Automatic Reconnection (D9)

### 7.1 State Machine (Window-Level, One per Source Server)

```text
                ┌────────────── App startup: Servers used in the last 7 days
                │               (≤3 concurrent, 10s per node, one attempt, silent)
                ▼
 absent ──connect──► bootstrapping ──incompatible──► needs-upgrade (user action)
                │        │ probe→install?→daemon→channel→handshake
                │        └─success
                ▼        ▼
             failed    online ◄────resync complete──────┐
                          │ channel/WS disconnect             │
                          ▼                         │
                       retrying (2s → 4s → 8s, ×3)──┘
                          │ all fail
                          ▼
                       offline (silent probing every 2 minutes + manual retry + "last online time")
                          │ probe reachable and credentials silently obtainable
                          └────────► bootstrapping (no-interaction path: no credential prompts, no new-version installation)
```

- **Silent premise**: automatic paths (startup reconnection/disconnect retries/offline probing) allow only no-interaction steps—credentials must be silently obtainable from credential stores (private keys without passphrases, or passwords/passphrases saved); cases requiring password entry, installation confirmation, or version incompatibility all stop in corresponding states waiting for users.
- **New recovery cycles after terminal states**: when the same Source republishes physical connections, Registries first establish new recovery barriers for old terminal owners and clear old failures, then start asynchronous reattachment. Other routes joining the same Source at that time must wait for new cycles and must not read old installation/upgrade waiting errors; recovery budgets and Managers' connection single-flight semantics remain unchanged.
- **During disconnection**: retain R1 semantics—keep last trusted task projections marked `sourceAvailability=offline`, with all writes and IO failing closed and no fallback to local; after successful reconnection, new source snapshots atomically replace them (existing `replaceDisconnectedSource` path).
- **Recovery completion**: complete Task/Session/pending-confirmation requests (reusing existing disconnect data recovery: authoritative state queries + incremental convergence); when pending-confirmation requests exist, bottom blocking cards consume `pendingInteractions` projections, no longer displaying top warning prompts or "go handle" entries, without adding second sources of truth. That display rule applies to local desktops, remote desktops, and phone Web. Remotes continuing to run during disconnection is natural daemon behavior; recovery only re-reads authoritative state and does not replay inputs.
- **Startup reconnection scope**: at main-window Host startup, initiate for "Servers with `lastOnlineAt` within the last 7 days (`SourceServerRecord.lastOnlineAt`, taking their default routes)" (phase one designed around single windows; Profile `lastConnectedAt` is used only for route ordering and does not participate in gating). After devices come online, Renderers reattach all open `remote:server:*` disconnected tabs under that device in current windows, no longer filtering by workspace age or last connected history (see [remote-device-sidebar-device-level-connect-spec.md](./remote-device-sidebar-device-level-connect-spec.md) C3); this is an explicit behavior change from the current state of "cold starts restore only disconnected entries and wait for manual reconnection" (SSH-P0-LIFE-01), and case catalogs must update synchronously.
- **Probing**: lightweight paths (transport dialing + anonymous server-info), entering complete bootstrap only on success; probing produces no user-visible UI changes except status badges.
- **Last online**: successful handshakes initialize `lastOnlineAt`; when Managers leave online, they submit last-online times with Host clocks to Directory serial write queues, refreshing projections through original directory events after disk persistence. Later offline retries do not advance times; late writes must not overwrite later handshakes or rebuild removed Sources. This metadata update does not change desktop continuous / mobile replayable recovery chains.
- When daemons are absent (such as server restarts with WSL/Docker not registered for autostart), automatic reconnection may execute `ensureDaemon` (excluding installation/upgrades).
- **Lifecycle operations**: updates and restarts share Source-level lifecycle operation flights. While flights exist, online connection closes are treated as expected disconnects, performing only connection invalidation without scheduling retrying; after commands complete, flights themselves take connection flows and emit reconnect. Stopping first fully executes explicit disconnection (deleting recovery intent), then executes remote commands, so it does not trigger retrying or offline probing. For contracts see §8.4.5.
- **Pre-publication disconnection**: physical connections enter "channel/WS disconnect → retrying" paths only after Managers register them as that Source's online owners. When connections close during handshake persistence (`recordHandshake`), Managers must not publish closed connections as online, but close them as ordinary connection failures (`failed` with `retryable:true`, automatic paths continuing to next-tier retries); handshake-period disconnections of other Profiles on the same Source must not affect already-online owners. Close events act only on their own connections and are not generalized by `sourceServerId`.

Recovery owners and generation-change seams:

```text
Source transport disconnects
  -> SourceServerConnectionManager handles only 2/4/8s transport reconnect flights
  -> WindowRemoteConnectionRegistry retains the same connection entry and marks old logical session generations offline
  -> Host closes old scoped ports; Desktop/phone enter reconnecting/recovering respectively, Controllers retain last trusted projections
  -> Manager produces new connection handles
  -> Registry changes remoteSessionId/generation for still-open workspaces with entry + generation CAS
  -> Host/Main atomically rebuilds Desktop attachments
  -> Main removes Provisioning lanes bound to old remoteSessionId and re-registers with new remoteSessionId
     (triggers one environment-online full redelivery; failures only warn without dismantling Workspaces, §8.3.2)
  -> Main first completes Desktop attachments and notifies Renderers; phone recovery does not participate in judging Desktop success
  -> Main sends non-terminal bridge-degraded to old phone bridges, and Web proactively uses new bridgeSessionId/generation
     to rebuild replayable attachments, returning to ready after gap/snapshot recovery completes
  -> release old connection/session/port
```

- `WindowRemoteConnectionRegistry` is the sole recovery owner for connection handles, logical sessions, `remoteSessionId`, generation, and
  `sourceAvailability`; Managers do not directly hold or replace Renderer/phone attachments.
- SSH/WSL/Docker route keys are allowed only as pre-handshake provisional lookup keys. After handshakes obtain
  `sourceServerId`, managed connection entries' canonical owner keys must converge to
  `source:<sourceServerId>`; multiple route aliases within the same window may point to that Source entry, but each Profile is forbidden from
  retaining its own online/recovering entry. Source owner claims must occur before entries, logical sessions, or attachments
  publish online; provisional entries losing contention reclaim only logical wrappers/subscriptions and cannot disconnect Manager-held
  physical Source connections.
- After transient closes, persistent Source entries continue occupying connection keys; manual reconnection only triggers or joins the same
  Manager/Registry recovery flight and must not create second entries. All `entriesByKey` writes and logical replacements
  must verify expected entry/generation, and late flights cannot overwrite new owners.
- Each connection entry maintains monotonic `transitionEpoch`. Recovery replacement, manual connect joins, workspace
  prepare, and attachment generation changes capture epochs before crossing `await`, and after resumption must simultaneously verify entry owners, epochs,
  `closePhase/state`, and logical session identities; when terminal closes arrive meanwhile, old flights must fail closed,
  forbidding republication of online.
- `connectionKey + workspaceKey` can have only one online/recovering logical owner at a time. Bot/phone-triggered reconnections must
  join existing recovery and return the sole post-generation-change session; they must not create second logical sessions for upper layers to clean up afterward.
- Logical replacement commit and rollback units are single `connectionKey + workspaceKey`, not entire Source entries.
  After workspace A's Controller/Main attachments on the same physical Source complete generation changes, workspace B's
  prepare, Controller snapshot, or attachment replacement failures may roll back and retry only B; A's Registry owner must not be rolled back
  to old `remoteSessionId`. Physical transports remain online during logical replacement failures, and still-uncommitted
  workspaces remain offline with all scoped IO failing closed; budget exhaustion also terminalizes only those workspaces.
- `SourceServerConnectionManager` owns resident physical Source connections and offline probing; Window registry entries own only
  logical wrappers and subscriptions. When last logical owners release or entries are replaced by new owners, wrappers/subscriptions must be reclaimed,
  without implicitly calling Managers' physical `disconnect`. Physical disconnection comes only from explicit connection-management-page operations or Host shutdown.
  Recovery waiters still pending on replaced entries must end with connection-cancellation errors; aborting transports alone cannot substitute for
  rejecting recovery Promises. Requests already handed to canonical Source owners continue to completion by those owners, unaffected by old entry release.
- Device transport sessions (SSH connections, WSL child processes, etc., including credentials within them) are likewise owned by Managers. Adapters cache sessions by target object;
  retries, offline probing, and device operations reuse recovery-intent targets, thereby reusing the same sessions. When target holders end, Managers must release their sessions:
  explicit disconnection and deleting current routes release recovery-intent targets; when new connections publish with other targets and replace recovery intent, old targets are released; when connections, updates,
  restarts, stops, and running-task reads end, targets used that are not current recovery-intent targets are also released. Reclamation cannot happen only wholesale at Host release:
  otherwise every update or connection with new targets leaves one more idle session to devices, and local machines remain connected to devices after remote services stop (fixed 2026-10-21).
- Logical replacement/attachment replacement failures have their own bounded retries; after physical connections recover, they must not wait
  until the next disconnection to retrigger. Replaced `ServerRemoteConnection`s must be explicitly disposed.
- Logical replacement scheduled retries belong only to transport epochs at scheduling time; at execution, entries must still be online with
  `transitionEpoch` unchanged. On receiving physical closes again (including recoverable and terminal), old timers are immediately cancelled;
  late callbacks must not change disconnected to online, consume new recovery cycles' budgets, or clear new cycles' timers.
  After recoverable closes, waiters continue waiting for real reconnections; terminal closes reject waiters; only real reconnections or
  connected-handle takeovers can start new generation-change rounds, and timers cannot serve as evidence that transports have recovered.
- Managers' `onDidReconnect` has only one source of truth: the same Source, after first publishing online and before explicit disconnection, is published again
  as online (whether triggered by 2/4/8s retry, offline probing, `updateServer`, or manual `connect()` such as `connectProfile` / `confirmIdentityChange`).
  Successful manual connections must also make Host wrappers change services and Registries complete logical generation changes;
  forks of "Manager online, Registry still recovering, new joins waiting forever" are not allowed. First publications and sibling Profile
  joins of already-online owners are not reconnections and do not fire.
- Successful reconnection cannot update only Managers' internal `services` snapshots; before Registries complete handle/session generation changes, old sources
  always remain offline, with all writes and IO failing closed.
- Desktop attachments continue injecting `desktop-continuous`, and phone attachments continue injecting
  `web-remote-replayable`; generation changes rebuild only their respective connection-owned subscriptions, without spreading replayable snapshot/gap
  semantics to Desktop.
- Phone bridges during transient retry send only recovering states, not terminal `workspace-bridge-error`; only when
  recovery budgets are exhausted, credentials/versions/migration need user action, or users explicitly disconnect do they enter terminal errors.
- Renderers must distinguish automatic recovery from user manual reconnection: automatic recovery displays current attempt counts and fixed budgets (1/3, 2/3, 3/3),
  manual reconnection does not forge automatic retry counts; budget exhaustion enters explicit terminal states displaying Host-provided `reasonCode/retryable` mappings.
  During recovering, scoped services are already released, and sidebar workspace expansion, task clicks, new-task creation, and write operations all
  fail closed until replacement attachments are ready. Bot connection-state queries recognize only attachable routes and must not report closed /
  recovering routes as connected.
- Managers' every retry state must pass through Registry/Main to Renderers; while Registries are recovering, later
  recoverable closes cannot be discarded as duplicate terminal states. Budget exhaustion closes with public `reasonCode` and localized copy, without using Host-internal
  hardcoded Chinese body text to override client locales.
- Main must not use the same `bridgeSessionId + bridgeGeneration + recoveryId` to create new
  acknowledged relay protocols with seq starting from 1; new protocols must have new identities. Phone attachment rebuild failures must not
  dispose already-ready Desktop logical sessions.
- `bridge-degraded` is bridge generations' persistent invalidation latch and does not enter ordinary 5-second app payload buffers.
  After Source generation changes, old phone attachments are immediately released, and invalidation is resent when relays are paired/send-ready until
  phones complete `workspace-bridge-ready` with new bridge identities. Web bridge rebuild failures retry boundedly under the same recovery generation;
  ordinary transport background recovery must not mistakenly create new Agent/Host/session.
- Old `remoteSessionId`, old generations, and old scoped ports are uniformly released after new attachments are ready; any late events,
  owner commands, or write requests must be rejected by old scopes.
- Workspace binds establish Main deadlines by `requestId`. After deadlines expire, Main must send cancel to Hosts; Hosts, before and after
  each cross-`await` remote RPC, check cancel epochs, especially after `recordWorkspaceOpen` and before publishing success, where they must check again.
  Late completions reclaim only resources newly created and exclusively owned by that bind request; when joined to existing logical sessions or other attachment owners remain,
  `disposeSession` must not run unconditionally. Main timeouts themselves also return `remote-bind-canceled`, late ACKs are idempotently ignored, and after timeout
  callers disappear, ghost scopes or implicating other owners is forbidden.

### 7.2 Waiting for User Confirmation (3.11)

Blocking requests such as permissions/inputs are stored on Source Servers (existing Agent/Core behavior); control-end disconnection does not reject requests, and Agents do not exit from losing attachments (naturally true after daemonization, replacing old main-chain behavior where "servers die when connections disconnect"). After reconnection, `pendingInteractions` are re-fetched under recovery flows: Desktop automatic recovery, Desktop manual reconnection, and phone replayable attachments all reproject requests from first snapshots. Bottom permission/Q&A cards read that projection; after resolution they disappear with the next authoritative snapshot frame. Tops no longer repeatedly display pending-request prompts.

## 8. Source Authority and Configuration Surface (D7 / D11)

### 8.1 Authority Table

| Data/capability                                              | Authority                                                            | R3 change                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace files, Git, Terminal, Task, Session, running state | Source Server / Agent CLI                                            | Unchanged (remote authority), services change to full forwarding                                                                                                                                                                                                                                                                                                                                                                                              |
| Task indexes, pin/archive, workspace settings                | Source Server                                                        | Unchanged; Controllers only aggregate and route                                                                                                                                                                                                                                                                                                                                                                                                               |
| MCP, Skills, Hooks, plugins, Commands, permission modes      | Source Server                                                        | Skills/Plugins/Commands/Hooks are already remote; **Subagents/Memory/OutputStyle/settings-sync switch from local to remote**, eliminating UI and runtime source-of-truth splits                                                                                                                                                                                                                                                                               |
| Model Provider configuration, model availability             | Source Server (execution mirror); local machine is editing authority | **Main-chain switch**: delete desktop-attached delivery; remote `standalone-server` self-authoritatively reads its own Built-in Release + Personal Layer and builds Registries. Personal Layers and Configured Defaults are automatically overwritten one-way by local Provider Provisioning, and remotes provide no editing entries; model catalogs for conversation areas / Subagents / Automation read from target Hosts' `model-selection` Facades (§8.2) |
| OAuth / `pixcodejwttoken` login state                        | Each end holds its own; local machine is the source                  | Provisioning allowlist credentials (`oauth:active_provider`, `oauth:zai\|account-provider:*`, `pixcodejwttoken`, `account-provider:*:api-key`) replace to target Sources with each delivery; Source ends decrypt, target ends re-encrypt with their own Credential Stores; local logout / account changes converge at the next trigger. Remotes cannot initiate browser OAuth themselves                                                                      |
| Connection Profile, windows, Theme, Locale                   | Control end                                                          | Theme/Locale are provided by window base attachments' local services and do not switch with Sources                                                                                                                                                                                                                                                                                                                                                           |

Service collection landing: all three transports uniformly switch to full-forwarding mode using `createServerRemoteWorkspaceServiceCollection({ connectionServices, sourceServices })` (`packages/desktop/src/host/remoteWorkspaceServiceCollection.ts`), deleting SSH/WSL/Docker-specific "local-authority mixed" branches; `onDynamicSessionRuntimePreferencesRequest` reverse bridges retire together with desktop-attached mode. Full-forwarding collections also register Host-private `RemoteProviderProvisioningExecutor` (local `ProviderProvisioningSource` + remote `IProviderProvisioningTargetService`) on WeakMaps for Main scheduling, without entering Renderer RPC (§8.3).

Under full forwarding, app-global services (OAuth, usage-stats, bots, coding-plan-subscription, etc.) behavior in remote scopes must be confirmed item by item by channel list in implementation slice 5, of which decided: remote Sources cannot directly initiate browser OAuth (control-end browsers cannot serve remote callbacks), but automatically receive local current active OAuth sessions through Provider Provisioning (allowlist credentials); when targets hold no usable models, conversation areas display "This remote device has no usable model yet; configure models locally first, and they will automatically sync to remote devices after saving", with configuration / upgrade actions always pointing locally.

`RemoteWorkspaceRpcContract v1` list after implementation confirmation:

| channel group                                                           | remote scope authority/behavior                                                                              | Phase-one limits                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| file/file-watcher/git/git-checkpoint/system/terminal                    | Source Server full forwarding                                                                                | `workspacePath` is used only for remote IO                                                                                                                                                                                                                                                                 |
| pixcode-task/pixcode-agent/pixcode-session                              | Source Server/CLI full forwarding                                                                            | Desktop continuous; phones retain replayable attachments                                                                                                                                                                                                                                                   |
| setting/credential/broadcast                                            | Source Server full forwarding                                                                                | Connection Profile, Theme, and Locale still belong to control-end base attachments                                                                                                                                                                                                                         |
| onboarding-record                                                       | Source Server full forwarding (same source as setting/OAuth)                                                 | Does not borrow control-end records; phone replayable allowlists allow it, see onboarding-record-spec §5.1                                                                                                                                                                                                 |
| provider-settings/model-selection/media-preview                         | Source Server full forwarding (remote Facades read remote Registries)                                        | Settings page "Model Settings" does not consume remote `provider-settings` (always binds locally, §8.2); conversation-area / Subagents / Automation model catalogs consume target Hosts' `model-selection`; `media-preview` is a contract-required channel validated by `assertRemoteWorkspaceRpcContract` |
| provider-provisioning-target                                            | Remote Environment internal Provisioning target; **Host-only**                                               | Not in `RemoteWorkspaceRpcContract v1`, does not enter Renderer or phone allowlists; `/ws` replayable connections receive throwing stubs (§8.3.4)                                                                                                                                                          |
| OAuth/usage-stats/coding-plan/client-scenes/bots                        | Source Server full forwarding                                                                                | Remotes do not directly start browser OAuth; they consume Provisioning-delivered sessions without falling back to control-end services                                                                                                                                                                     |
| skills/MCP/plugins/commands/hooks/subagents/memory/output/settings-sync | Source Server full forwarding                                                                                | Sources offline fail closed                                                                                                                                                                                                                                                                                |
| conversation-share                                                      | Source Servers execute using target OAuth/JWT, HTTP, Rows/File; Desktops forward trusted attachment contexts | SSH/WSL/Docker can publish; Server direct connections and phones remain disabled; for details see conversation-sharing specs' R3 authority conventions                                                                                                                                                     |
| prompt-attachment-transfer                                              | Source local implementations retained; SSH/WSL/Docker Window Host attachments cover cross-machine staging    | Reuses current Transport backends to upload desktop localPath; operations are held by attachments and cancel unadopted content on close; no Resource Store is introduced, see attachment materialization specs                                                                                             |
| repo-wiki                                                               | Source Server full forwarding                                                                                | Uses remote files and models                                                                                                                                                                                                                                                                               |
| source-server-workspace                                                 | Source Server canonical alias/migration authority                                                            | `legacyRouteHint` is used only at Host→Core boundaries and does not enter Renderer/phone identities                                                                                                                                                                                                        |

New channels must first update this table and `RemoteWorkspaceRpcContract v1`; control-end local retains only Source/Profile
directories, windows, Theme/Locale, Web remote-control pairing, attachment scheduling, and model Provider editing authority (local `IProviderSettingsService`) and Provisioning Source.

`REMOTE_WORKSPACE_RPC_CHANNELS` (`packages/desktop/src/host/remoteWorkspaceRpcContract.ts`, `REMOTE_WORKSPACE_RPC_CONTRACT_VERSION = 1`) current list, with `assertRemoteWorkspaceRpcContract` requiring remotes to provide each item at handshake:

```text
fileService gitService gitCheckpointService systemService terminalService
settingService onboardingRecordService credentialService broadcastService
pixcodeTaskService pixcodeAgentService pixcodeSessionService conversationShareService botsService fileWatcherService oauthService
providerSettingsService modelSelectionService mediaPreviewService          ← from 2026-09-07 replaces modelProviderService / providerSyncService
sourceServerWorkspaceService usageStatsService codingPlanSubscriptionService clientScenesService
skillsService skillSyncService mcpSyncService pluginSyncService pluginsService pluginManagementService
subagentsService commandsService hooksService memoryService outputStyleService settingsSyncService
promptAttachmentTransferService repoWikiService
```

`modelProviderService` and `providerSyncService` have been removed from contracts; `providerProvisioningTargetService` is not in contracts (Hosts read it on demand from `connectionServices`, without validation or forwarding). Contract versions remain v1: compatibility gates by default promise only same-version connections, old remotes are updated before handshakes, and for whether to raise to v2 see [r3-provider-refactor-merge.md (archived)](../archive/remote-r3/r3-provider-refactor-merge.md).

#### Control-End Settings Persistence Transactions

Main saving window preferences and Local Hosts saving Source Directories both retain `SettingService` patch updates; Source/workspace history owners are unchanged. Shared `setting.json` writes must execute under same-file interprocess locks as "acquire lock → re-read latest disk → merge this patch/migration → atomic replace → release lock", not merely protect final renames. Atomic writes inside locks reuse held locks to avoid reentry; failures release locks, pre-commit timeouts revoke write generations, and late old writes cannot overwrite later settings; after entering rename commits, existing commit barriers are retained until completion. Window-size saves must not erase just-recorded remote directories.

### 8.2 Model Settings Page Binds to Local Environments

Decided when merging Provider refactoring M2 on 2026-09-07 (route A): the settings page's "Model Settings" **always binds to local Environments**, without device selectors, remote editing, or manual "one-click sync" buttons. The basis is Provider Refactor Design V2 §7.1 (each execution Environment reads its own environment configuration, Hosts do not send Registry Snapshots to Workers; remote editing and login sync are independent product capabilities outside Provider cores) and [Remote Provider Provisioning](../remote/provider-provisioning.md)'s "Desktop Model Configuration Page" section.

```text
SettingsPage
  └─ activeSection === "modelProvider"
       └─ ServiceProvider(localHostServices)            ← useBaseWorkspaceServices(), unrelated to active workspaces
            └─ ModelProviderSection
                 ├─ reads/writes: local IProviderSettingsService (provider_config.json / model-selection.json / setting.json narrow fields)
                 ├─ connectivity tests: connectivityWorkspacePath forces local workspaces; when remote workspaces are active with no local workspace, use local Host conversation directories, returning unavailable only when Hosts also cannot provide them
                 └─ save success ──► local Provisioning Source triggers ──► §8.3 automatic delivery to all online Sources

Active workspace (local / remote) ── determines only workspace context, does not change model configuration data sources
```

- Settings pages no longer have "local / each remote Server" device menus and do not remember `lastAgentSettingsSourceServerId`; `ModelProviderSourceControls.tsx`, `useSourceSettingsAttachment.ts`, `providerSyncSnapshot.ts`, and `AppSettings.lastAgentSettingsSourceServerId|providerSyncDefaultModel|providerSyncRuntimeCredentialBindings` have been deleted. When remotes lack models, settings pages display no remote guidance; guidance appears only in conversation areas (§8.3).
- Retained `source-settings` attachment scopes (`sourceSettingsServiceCollection.ts`) do not register `provider-settings` / `model-selection` and serve only non-Provider configuration surfaces such as Skills / MCP / Plugins / Commands / Hooks / Subagents / Memory / OutputStyle / settings-sync; other capability pages (plugins, MCP, skills, commands, subagents, hooks) use device-grouped Scope menus: local "User" takes local, remote-device "User" takes that device's source-settings attachment (without opening projects), and projects take their own configuration-specific services; by default the "User" of current workspaces' devices is selected, failing closed when selected devices are offline ([Data Sync](../remote/data-sync.md) "Scope menus grouped by device"). Spreading "model settings bind locally" into "all settings pages bind locally" is forbidden.
- Model catalogs for conversation areas, Subagents, and Automation come from **target Hosts**: `useModelSelectionView(workspacePath, remoteSessionId, workspaceIdentity)` resolves through `useWorkspaceServicesResolution` to that workspace's service collection, then reads its `modelSelectionService` (ssh/wsl/docker/server all remote-consistent); while waiting for remote attachments it remains `remote-waiting` and never falls back to local Local Host catalogs. During first bind/rekey, even if tabs briefly still carry legacy `remote:ssh|wsl|docker:*` identities, local catalogs must not be read.
- When remote workspaces lack models, `ChatErrorBanner`'s `modelConfigTarget: "remote"` switches only wording (`chat.error.remoteNoAvailableModel`: "This remote device has no usable model yet; configure models locally first, and they will automatically sync to remote devices after saving"), with buttons still "Configure" (open local model settings) / "Upgrade"; the "go sync" entry has been deleted.
- When Renderers receive remote scoped service ports, whether Source Server full-authority service collections are adopted still follows Host-injected `sourceServerId`; SSH/WSL/Docker describe only transports and cannot be used to fall back to legacy mixed services. For identified Sources, even when connected through SSH, `settingService`, credential, usage, and `modelSelectionService` must come from remotes.
- Exception: high-speed cards and off-peak tasks take effect only locally (product decision 2026-10-21), and remote contracts do not include these two channels. In all remote workspace service collections, `highspeedCardService` uses "remote unsupported" implementations (immediate fallback, no draw), and `offPeakTaskService` fixedly takes local Desktop Hosts; neither may route to remotes. See [Highspeed §8](../highspeed/highspeed-card-spec.md#8-Multi-End and Recovery Boundaries), [Off-Peak Tasks §Multi-End](../off-peak-task/spec.md).

### 8.3 Provider Provisioning Integration into the R3 Main Chain

Model configuration has no user-triggered sync entries; the sole exception is "Retry" provided by data-sync pages' "Model Providers" category when that device's most recent automatic delivery failed (§8.3.6). Local machines are the sole editing authority for Provider configuration, and each online Source Server is a discardable execution mirror of local configuration; Envelope contents, target-end transactions / rollback, `syncId` idempotency, and validation boundaries follow [Remote Provider Provisioning](../remote/provider-provisioning.md) as the factual document, and this section describes only how it attaches to the R3 Source Server main chain, without contradicting it.

#### 8.3.1 Chain: Main coordinator → Window Host executor → Source Server target

```text
Desktop Main                         Window Host                              Source Server daemon (pixcode-server-cli Core)
------------                         -----------                              --------------------------------------------
ProviderProvisioning                 RemoteProviderProvisioningExecutor       createLocalServices({
EnvironmentCoordinator               (registered by                             serviceAuthorityMode: "standalone-server",
  key = buildRemoteEnvironmentKey     createServerRemoteWorkspaceService-       providerProvisioningTargetEnabled: true,
        (descriptor.target)           Collection; Host-private WeakMap,         pixcodeBuiltinProviderConfigFilePath })
  single-flight lane + generation     never exposed to Renderer RPC)           IProviderProvisioningTargetService
        |                                    |                                         |
        | HostMessage                        |                                         |
        | ProviderProvisioningExecute        |                                         |
        | {requestId, environmentKey,        |                                         |
        |  remoteSessionId, trigger}         |                                         |
        |----------------------------------->|                                         |
        |                                    | (1) source.read(syncId)                 |   <- local ProviderProvisioningSource
        |                                    | (2) target.apply(envelope)              |   <- /ws/host, desktop-continuous,
        |                                    |---------------------------------------->|      channel "provider-provisioning-target"
        |                                    |                                         | validate envelope
        |                                    |                                         | -> account narrow settings
        |                                    |                                         | -> credentials (re-encrypt on target)
        |                                    |                                         | -> provider_config.json
        |                                    |                                         | -> model-selection.json
        |                                    |                                         | any failure: reverse rollback
        |                                    |<----------------------------------------|
        |                                    | ProviderProvisioningResult              | success: refresh Account Source / Registry
        | HostResponse                       | {syncId, status, personalProviderCount, |          -> remote Host -> Worker overlay
        | ProviderProvisioningExecutionResult|  credentialCount, rolledBack}           |
        |<-----------------------------------|                                         |
        |
        | status in {applied, already-applied} -> resolve -> lane.lastResult = success
        | otherwise: warn (no Secret) -> reject(ProviderProvisioningExecutionError{errorCode}) -> lane.lastResult = failed
        |   coordinator: trigger == environment-online -> rethrow (first connect fails); other triggers -> swallowed
```

- Main holds only Environment keys, Host registrations, triggers, generations, and `requestId` associations, neither reading nor forwarding configuration or Secrets; Envelopes pass through Window Host memory only once, and disk persistence occurs only in target Sources' formal Stores.
- Trigger sources (`ProviderProvisioningTrigger`): `environment-online` (first connection / reconnection), `personal-config`, `configured-default`, `account-settings`, `credential`, and `user-retry` produced only by Main coordinators (§8.3.6). The latter four are reported by local Local Services after successful persistence through `HostResponse ProviderProvisioningSourceChanged`, and Main calls `coordinator.requestAll(trigger)` to advance generations for all online Environments; new triggers during sync only advance generations, and after this round ends the latest snapshot is read once more to form trailing sync.
- Compared with old "one-click sync": there are no target-confirmation interfaces and no journal + write barriers; target ends change to transaction staging + reverse rollback + `syncId` idempotency; ours-specific fields such as Team Plan runtime Key bindings and whole family runtime-selection packages no longer exist, and account sides sync only `providerFamilyDomain` / `providerFamilyConnectionSelections` narrow fields and allowlist credentials.

#### 8.3.2 First-Connection Barriers and Reconnection Re-registration

```text
First connection (desktopRemoteSessions.ts handleConnected)
  RemoteWorkspaceConnected(descriptor)
    -> routesBySessionId.set(remoteSessionId, route)
    -> registration = coordinator.register(environmentKey, remoteSessionId, execute)
    -> route.providerProvisioningDispose = registration.dispose
    -> await registration.initialSync                       ← Remote Workspace ready barrier
         ├─ applied / already-applied ──► attachRendererPort ──► pending.resolve (connection success)
         └─ failed / rollback_failed / unsupported
               ──► dispose lane, delete route, DisposeRemoteWorkspaceSession ──► pending.reject (connection failure)

Reconnection generation change (handleReconnected; §7.1 Source automatic reconnection / re-handshake after explicit updates)
  RemoteWorkspaceReconnected(previousRemoteSessionId, descriptor)
    -> route migrates from old sessionId to new sessionId
    -> route.providerProvisioningDispose()                   ← remove lanes bound to old sessionId
    -> registration = coordinator.register(environmentKey, new remoteSessionId, execute)
    -> registration.initialSync.catch(warn)                  ← reconnection is not a publication barrier: failures only log warnings without dismantling Workspaces
    -> attachRendererPort(win, route, "source-server-reconnected")
```

- Barriers act only on first connections triggered by `environment-online`; second Workspaces of the same Environment join existing lanes without producing second first syncs (E2E `SSH-P0-TASK-01` asserts remote `~/.pixcode/v2/provider-provisioning-state.json` `records[]` does not increase after second Workspace connections).
- Reconnection must re-register: lanes register by `remoteSessionId` and execute closures also bind old sessionIds; if Sources change generation without re-registration, later deliveries hit Hosts' already-invalid old sessions and remotes never receive configuration again. Re-registration triggers one `environment-online` full redelivery, filling local configuration changes during offline periods; unit test `desktopRemoteSessions.test.ts` covers "re-register and redeliver with new sessionId after reconnection" and "reconnection-triggered failures only warn".
- Environment keys are derived by `buildRemoteEnvironmentKey(target)` by transport (`ssh:<hostKey>` / `wsl:<distro>` / `docker:<container>` / `server:<serverId|url>`), not `sourceServerId`; the same Source connected through different routes forms different lanes (each first-connection syncing, with idempotent results). Converging to `sourceServerId` is a later option; see [r3-provider-refactor-merge.md (archived)](../archive/remote-r3/r3-provider-refactor-merge.md).

#### 8.3.3 `unsupported` Connection Rejection and Compatibility-Gate Automatic Updates

```text
Connection wizard / automatic reconnection
  -> handshake /api/server-info → compatibility judgment (§6.3)
       ├─ remote < minCompatibleVersion (default = local product version)
       │     ├─ explicit connection: wizard in-place updateSource(force=false) → re-handshake → continue original connection intent
       │     └─ startup / offline reconnection: stop at needs-upgrade, wait for user "update now"
       └─ compatible → /ws/host → assertRemoteWorkspaceRpcContract → Provisioning first-connection barrier (§8.3.2)
```

- `PIXCODE_MIN_COMPATIBLE_VERSION` defaults to product versions (root `package.json` declares no `pixcodeCompatibility`), so old daemons without Provisioning targets are judged "upgrade required" at handshake stages and first take §6.3 updates, and updated Cores necessarily register targets; the R3 main chain does not send Envelopes to pre-Provisioning daemons.
- `unsupported` connection-rejection semantics are retained verbatim under Provisioning factual documents, still covering: local `ProviderProvisioningSource` unavailable (Window Hosts have no active local services yet, `sourceServices` empty), remote Cores not registering targets (for example `kind:"server"` dev direct connections to `packages/server` HTTP pixcode-server without configured `PIXCODE_SERVER_AUTH_TOKEN`).
- `unsupported` / `failed` / `rollback_failed` first connections all take formal connection-failure channels: no Remote Workspace ready publication, no Secret sending, no silent retries; Renderers see ordinary connection failures and logs, and reconnection after user correction retries.

#### 8.3.4 Non-Desktop clientMode Rejection Stubs

```text
Source Server Core (server-core/http.ts exposeWebSocket)
  /ws/host  clientMode = desktop-continuous (trusted Desktop Host: capability ticket + ingress token)
     └─ overrides do not replace → IProviderProvisioningTargetService real implementation
  /ws       clientMode = web-remote-replayable (phone / Web)
     └─ overrides.set("provider-provisioning-target",
            { apply: () => throw Error("Provider Provisioning supports trusted Desktop Hosts only") })

Window Host (windowHostAttachmentRpcPolicy.ts)
  web-remote-replayable allowlist: includes ProviderSettings / ModelSelection / MediaPreview, excludes ProviderProvisioningTarget
```

- Cores always register targets (R3 ingress tokens are always present, without HTTP pixcode-server branches such as "unsupported when authentication is unconfigured"); isolation completes at clientMode layers: phone replayable connections, even knowing channel names, can obtain only throwing stubs and cannot write cross-Environment credentials into Source Servers.
- `RemoteProviderProvisioningExecutor` is stored in Host-private WeakMaps and is not exposed to Renderers with ServiceCollections; phones have no sync-triggering entries. Desktop Renderers have only §8.3.6 failure retries, requesting Main coordinators through local Hosts to advance existing lanes without directly calling executors.

#### 8.3.5 Built-in Provider Config Materialization Directories

```text
pixcode-server-cli build
  tsup define SERVER_CLI_DEFINES = { __PIXCODE_VERSION__, __PIXCODE_MIN_COMPATIBLE_VERSION__, __PIXCODE_BUILTIN_PROVIDER_CONFIG_JSON__ }
        │
Core startup (server-core/core.ts runServerCore)
  layout = resolveServerLayout(PIXCODE_SERVER_ROOT)
  ├─ PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE explicitly specified ──► use that file directly
  ├─ otherwise materializePixCodeBuiltinProviderConfig({ runtimeRoot: layout.serverRoot, content })
  │     └─► ~/.pixcode/server/config/provider/pixcode-builtin-<sha256(content)>.json (tmp + rename; same-hash idempotent, inconsistent content fails)
  └─ neither ──► startup failure (fail-closed)
```

- Materialization directories are `serverRoot` (`~/.pixcode/server`), **not** releases' bundled `runtime/`: release directories are immutable, reinstalling the same releaseId recomputes whole-tree content hashes, and extra materialized files would judge that directory a damaged copy and replace it wholesale ([R2 immutable promote](./r2-server-cli-and-daemon.md)); filenames contain content hashes and are safe to share across releases. `config/` is currently not in `pixcode uninstall` allowlists and is retained after uninstall as `preservedPaths` (see [r2-server-cli-and-daemon.md](./r2-server-cli-and-daemon.md)).
- Remote Built-in Releases are not copied with Provisioning: when local Personal Layers reference Providers/Models nonexistent in remote Built-in, targets return structured errors and roll back this configuration write.

#### 8.3.6 Latest Results and Failure Retries (Data Sync Page)

Data-sync pages' "Model Providers" category ([data-sync.md](../remote/data-sync.md) "Model Providers (read-only)") displays that device's most recent automatic delivery result and provides "Retry" on failure. The sole data source is Main coordinators' lanes, without adding persistence or sync chains.

```text
Renderer DataSyncDialog (providers category / overview row)
  └─ providerProvisioningStatusService (channel provider-provisioning-status, registered only on local Hosts;
     │  does not enter remote workspace RPC contracts / source-settings collections / phone allowlists)
       ├─ getStatus({sourceServerId, waitForIdle?})
       └─ retry({sourceServerId})
            │ HostResponse ProviderProvisioningLaneRequest {requestId, sourceServerId, action: read|wait|retry}
            ▼
Desktop Main (desktopHostProcess → remoteSessionManager → coordinator)
  getLaneStatus(sourceServerId): find lanes still registering that device (register carries descriptor.sourceServerId)
      ├─ none → { lane: "none" } (local machine has no projects open on that device; no delivery, cannot retry)
      └─ present → { lane: "present", running: any drain executing, lastResult: latest-time {at, outcome, errorCode?} }
  retry(sourceServerId): same lane generation+1, trigger = user-retry → #startDrain (single-flight)
      └─ when executing, merge into current drains' trailing sync; return latest state after drains end
            │ HostMessage ProviderProvisioningLaneResult {requestId, status}
            ▼
Local Host returns to callers by requestId
```

- Lanes record `lastResult` after each truly completed execution (executions where Hosts are taken over by other registrations are not recorded); failures carry only fixed stage codes (`ProviderProvisioningErrorCode`), without remote free text or Secrets. After lanes lose all registrations, they return as "no lane".
- Retries add no automatic retries, timeout pass-through, or second sync chains; source-settings attachments do not register lanes, and devices without open projects neither deliver nor retry.
- When the same Source forms multiple lanes through different routes, status takes latest-time results, and retries advance all that device's lanes.
- Host-side implementation: `packages/services/src/provider-provisioning-status/` (`createHostProviderProvisioningStatus`, associating requests and results by requestId, without timeouts).
- Unit tests: `providerProvisioningEnvironmentCoordinator.test.ts`, `desktopRemoteSessions.test.ts`, `desktopHostProcess.test.ts`, `hostProviderProvisioningStatus.test.ts`, `windowHostControlProtocol.test.ts`; E2E `DSYNC-13-01`.

### 8.4 Device Management Contract (Merged 2026-09-13 from `docs/archive/remote-r3/r3-remote-ui-prototype-gap-audit.md` §8; Original Archived)

The following contracts are implemented. Code sources of truth: `packages/shared/src/source-server/contracts.ts`, `packages/shared/src/source-server/errorCodes.ts`, `packages/desktop/src/host/sourceServerDirectory.ts`, `packages/desktop/src/host/sourceServerManagementService.ts`, `packages/shared/src/validationAppSettings.ts`.

**8.4.1 `declaredWorkspaces` (Remote Known Directories)**

- Attached to `SourceServerRecord`, with entries `{ workspacePath, workspaceIdentity, label? }` and schema `.default([])`; when old persisted data lacks keys, empty arrays are filled at parse stages; no AppSettings keys are added, and they change generation and delete with device records.
- The only write point is `recordHandshake`: successful handshakes replace wholesale with remote `ServerRemoteInfo.workspaces[]` (empty arrays returned mean clear), at most 20 entries per device; connection failures / disconnections do not touch them. Protocols missing `workspaces` fields take existing handshake-failure paths, without silent empty-array degradation.
- Identity: when remote entries' `workspaceIdentity` is missing or mismatches devices / paths, complete it to device-level stable identities with `buildServerRemoteWorkspaceIdentity({ serverId: sourceServerId, workspacePath })`; merging and deduplication with local `workspaceHistory` always use `workspaceKey`, forbidding path-only equality. That field carries no `profileId`, and quick-open backfills only paths, submitted by currently established connections.

**8.4.2 `removeSourceServer(sourceServerId)` (Remove All Connections)**

- Deletion surface: all that device's Profiles (active / retired) and their credentials, all `workspaceHistory` entries, and `sourceServers` record bodies (including `declaredWorkspaces`); migration ledgers and remote data are unaffected.
- Order: ① Managers idempotently dispose running connections → ② `await onBeforeSourceServerRemoved(sourceServerId)` (desktop Host production assembly must inject it; callbacks detach that device's Runtime resources) → ③ Directory writes AppSettings once within a single `enqueue`, with credentials retaining `removeProfile` backup-before-delete and failure rollback → ④ publish management snapshots.
- Error codes: missing callbacks reject execution with `source-server-remove-callback-missing`; callback failures abort without deleting any persistent records with `source-server-remove-callback-failed`; persistence / credential deletion failures enter "device records retained, connections disconnected" recovery states with `source-server-remove-persist-failed`. Nonexistent devices return successful no-ops. Service-layer and UI tests assert error codes rather than exception text.
- UI: device more-menus provide "Remove all connections" in all installed states, independent of device online status, with danger second confirmation; only "Show in sidebar" depends on online status.

**8.4.2.1 Local Member Reservations for Unidentified Routes (2026-11-03)**

- First connections, before probe, have admission write local member rows by route address (`remote:ssh|wsl|docker:…`), and only after successful handshakes does `bindHost` rename them to `remote:server:<sourceServerId>`. When failures or cancellation occur before handshakes, those rows belong only to unidentified routes without `sourceServerId`.
- `removeProfile`, when deleting unidentified routes, first releases reservations, then writes AppSettings; `updateProfile` releases old-address reservations after successful address changes. Release conditions: no other unarchived routes map to the same address, and that row has no project entries. When AppSettings writes fail, routes are retained and the next `add` connection rebuilds reservations.
- Address rows with project entries (old-version migration) are not released and are handled by sidebar "Remove connection". Identified routes and `removeSourceServer` do not take this path.
- Routes whose addresses cannot form member identities (such as IPv6 hosts, whose authority segments contain `:`) fail before admission writes, with no reservation rows and owning no member rows. Everywhere member rows are enumerated by route treats them as "non-matching": reservation release is a no-op without same-address comparison; `readConnectionStates` projects no state for them; `connectHost` does not select them when choosing routes. They cannot block deletion, address changes, directory reads, or reconnection of other devices. IPv6 connections themselves are still explicitly rejected by admission, and identity-format IPv6 support is outside this section.
- Bug cause: previously deletion or address changes changed only AppSettings, leaving reservation rows orphaned; sidebars `readTree` them on every refresh, Hosts route only for `remote:server:`, continuously recording `project.host-offline`. Existing orphan rows are outside this cleanup scope.

**8.4.3 Directory Change Events and Unified generation**

- `SourceServerDirectory.onDidChange` fires after each successful `enqueue` persistence; management services merge it with `manager.onDidChangeState` into the same monotonic `generation`, exposing `onDidChangeDirectory` through RPC with payload `{ generation }` (`sourceServerManagementDirectoryDeltaSchema`). Snapshot content changes necessarily accompany generation increments.
- `getSnapshot()` uses optimistic reads: record `startGeneration` → read directory / states / counts → compare `endGeneration`, rereading wholesale on mismatch without producing "old content + new version numbers".
- Management snapshots must not wait for remote statistics RPC: directories and connection states return first, and Hosts independently read migration statistics by current physical connections. `migrationCounts` distinguishes `loading`, `unavailable`, `requires-connection`, and `available` carrying real values; top-level totals summarize only available items and do not imply other items are zero. Each connection has at most one statistics request set in flight, and statistics completion raises generations and notifies refresh through existing directory-change events; one slow or failed Source does not block other Sources or manual disconnection. Old results after connection generation changes, deletion, and dispose must not publish. Directory changes and migration retry/abandonment invalidate statistics; in-flight invalidation merges into one re-read after completion, without adding scheduled polling or unbounded retries.
- Explicit page entry/refresh uses `getSnapshot({ refreshMigrationCounts: true })` to request background statistics updates; event-driven reads use default false and read only projections, avoiding statistics-completion events retriggering remote reads. That optional parameter is validated by Host strict schemas, belongs only to same-version Desktop local management services, and does not change remote Server/Agent protocols.
- All Renderer management-snapshot subscription points subscribe to both events simultaneously and merge into the same in-flight / queued refresh queue, ordering by "discard generations below observed values"; `useRemoteWorkspaceHistory` directory callbacks only refresh snapshots without triggering automatic reconnection.

**8.4.4 Connection Preference `remoteStartupAutoReconnectEnabled`**

- AppSettings top-level boolean, default `true`, with missing fields treated as `true`; both full schemas and patch schemas declare that field, and explicit `false` must not be stripped before disk writes.
- Gates only Host startup silent-reconnection entries (`listStartupReconnectCandidates → reconnectOnStartup`), without affecting manual connections or post-disconnect retrying / offline recovery; changes persist immediately and take effect at next startup. Only desktop settings pages provide entries, without adding cross-end RPC.
- No global download-method default preference is provided (2026-08-28 decision revoking `remoteDefaultAssetInstallMode`); SSH new-route forms start from `local-download-upload` each time, with Profiles' own `assetInstallMode` taking precedence.

**8.4.5 Stopping and Restarting Remote Services (2026-10-20)**

For product contracts and acceptance see [Stopping and Restarting Remote Services](../issues/remote-daemon-lifecycle/01-stop-restart-remote-service.md); for CLI semantics see
[R2 §8.1](./r2-server-cli-and-daemon.md#81-stop---wait-and-whole-process-tree-restart-2026-10-20).

- Management services add `stopSource(sourceServerId)`, `restartSource(sourceServerId)`, and `getSourceRunningTasks(sourceServerId)`, with strict schemas open only to desktop Renderers; phone attachment allowlists do not increase.
- Routes are selected by Hosts by `sourceServerId` (updates still pass `profileId` from Renderers, unchanged): online cases use online connections; otherwise default connections, then connections whose credentials can be silently obtained selected by most recent connection time (same ordering as startup silent-reconnection candidates); when none can be obtained, return `credentials-required`. Desktops execute only fixed argv through transports: `stop --wait --json`, `restart --json`, `running-tasks --json`; non-SSH `restart`, like `serve --daemon`, carries service-registration-skip environment variables.
- Stopping: first execute the same closure as explicit disconnection (clear timers, abort in-flight connections and updates, delete recovery intent, release connections, set `offline`), then execute remote `stop --wait`. Remote commands reuse disconnected connections' transport sessions (without re-authentication), releasing those sessions after commands end so local machines no longer connect to devices. Both success and failure remain `offline`, with failure causes presented through operation results and logs. No persistent markers are written; startup silent reconnection remains gated only by §8.4.4 switches.
- Restarting: register lifecycle operation flights and clear recovery timers, projecting state as connecting; execute `restart --json`, during which online connection closes are treated as expected disconnects under §7.1. After success, take existing connection flows and emit reconnect, with Registries changing generation for open workspaces; on failure: with recovery intent and non-terminal states, match update failures and automatically recover from the first tier; without recovery intent, become `failed` (device cards display connection failure). Update failures without recovery intent remain `offline` with errors, unchanged by this contract.
- Lifecycle operations for the same Source are mutually exclusive: while restarts or stops are in progress, any new lifecycle operations (update, restart, stop) are rejected; while updates are in progress, restarts and stops are rejected; multiple coexisting updates (initiated through sibling Profiles) retain the current state; the same Profile allows only one update, and when updates already exist new updates are rejected with `source-server-operation-in-progress` before writing device operation logs (2026-11-04: two updates once recorded each other's written `updating` as pre-update states and wrote them back on cancellation or failure closure, leaving devices still displaying "updating" after all updates ended); manual connections are outside stop/restart mutual exclusion, and connections separately established during stops recover as ordinary disconnects; connections during updates are rejected under §6.3 "Connections during updates". Explicit disconnection or device removal aborts in-progress restart flights. No Host connection states are added, and timeouts are not used to wait for local state synchronization.
- Other clients' (another Desktop's) automatic recovery may relaunch remote services; phase one explains this only in confirmation copy.
- Implementation landing (stopping, 2026-10-20): when Host mutual exclusion rejects, throw non-public code `source-server-operation-in-progress`, rejecting before writing device operation logs
  without overwriting in-progress operations' logs; stop flights do not treat online connection closes as expected disconnects (connections were released before stopping, and connections users newly create meanwhile recover as ordinary disconnects).
  Remote command output retains public error codes through transports' unified result parsing; success must be final `stopped` states, and old remotes' acks count as failures.
  On stop failure, causes are written on used connections' `offline` states (without changing unconnected display) for failure-detail classification. Device operation log `operation` adds `stop`.
  `errorCode` and `retryable` written to state on update, stop, and restart failures come from the same normalized results; when remotes do not declare `retryable`, uniformly use `true`
  (confirmed 2026-10-21, including stop failures).
  Version-gate constants are `@pixcode/shared`'s `SOURCE_SERVER_LIFECYCLE_CONTROL_MIN_VERSION`, compared with device records' `lastSeenVersion`,
  taking `3.17.0` (confirmed 2026-10-27): this is the first formal version containing this contract. Published 3.16.3 and earlier remotes do not support this contract.
  It once took `3.16.3`, premised on "the next release is at least 3.16.3 and contains this contract"; actual v3.16.3 was released from release branches without this contract,
  so unconnected or connection-failed devices whose latest handshake was 3.16.3 had menus opened (release verification REL3170-CAP-01).
  Root versions are not taken: during this contract's development, root versions shared numbers with published versions not supporting this contract, and gates taking them would open menus for old remotes.
  The cost is that before root versions rise to 3.17.0, development builds, E2E remote packages, and staging test packages all report 3.16.3 and menus display disabled; when root versions upgrade is decided by teams.
- Implementation landing (restarting, 2026-10-21): at restart start, project used connections as `bootstrapping` (without retry counts); expected-disconnect connection-invalidation events
  have `reason` `restart`, all online connections of the same Source project as `bootstrapping`, and Host wrappers, like updates, notify
  Registries as recoverable closes. Remote commands must return ready states (old remotes' acks count as failures); old connection closes may be later than command returns, and before connecting, if old connections are still registered
  online, proactively invalidate them first without reusing exited connections. Failure closure shares the same implementation as updates. If manual connections have published recovery intent while offline routes read credentials,
  use recovery-intent connections instead; after Profile deletion aborts restarts, recovery-intent connections stopped at `bootstrapping` without in-flight connections automatically recover from the first tier.
  Device operation log `operation` adds `restart`, with stage name `service-restart` (`restart` stages would be treated by error normalization as installation failures).
- Implementation landing (running-task reads, 2026-10-21): Host `getSourceRunningTasks` routing matches restarting (recovery intent first; offline routes read
  credentials then recheck recovery intent), executing `running-tasks --json` through transports. Output `null` (Cores have not reported yet), nonzero exits, execution exceptions, or
  schema nonconformance all return `{ available: false }`, not treated as no tasks; result schemas are `@pixcode/shared`'s
  `sourceServerRunningTasksResultSchema`. Reads are read-only: they register no lifecycle operations, participate in no Host mutual exclusion, change no connection states, and write no
  device operation logs (logs retain only the most recent operation per device). List reads after update guard rejections share the same parsing.

```text
Stop: disconnect closure (recovery intent deleted) ──> exec stop --wait ──> offline
Restart: lifecycle flight ──> exec restart ──(online connection close = expected disconnect)──> connect ──> online + reconnect ──> remove flight
                                 └─ failure ──> with recovery intent: retrying first tier; otherwise failed

Same-Source mutual exclusion (rows = new operations, columns = in-progress operations):
             update      restart   stop
  update     sibling allowed  reject      reject
             same Profile reject
  restart    reject         reject      reject
  stop       reject         reject      reject
```

## 9. Data Migration (D7 / D8)

Structural upgrades uniformly enter physical databases' formal migration ledgers: Controller/Source attached tables enter by purpose
`tasks_schema_migration`, and session identity tables enter CLI `schema_migration`.
Repos no longer independently create tables/add columns. For old schemas, unfinished plans, and rollback compatibility rules see
[`Task SQLite Index: R3 Attached Tables Enter Database-Level Ledgers`](../task/task-sqlite-index.md#r3-Attached tables are included in the database-level ledger).
The workspace-level data merge ledgers below still handle business progress and do not replace database-level schema versions.

### 9.1 Control-End Migration (First Startup After App Upgrade)

Inputs: `~/.pixcode/v2/setting.json#lastWorkspaceSession[kind="remote"]` (connection and workspace combined, ≤20 entries) + `remote-workspace:<workspaceKey>:{password,private-key-passphrase,server-token}` in `credentials.json`.

```text
Each remote entry
  ├─ target snapshot ──deduplicate by (transport, normalized target)──► ConnectionProfile (new profileId)
  │     └─ credential key redirection: remote-workspace:<key>:* → connection-profile:<profileId>:*
  │        (N credentials for multiple directories on the same host converge to 1; old keys retained until R4 deletion)
  ├─ workspacePath + lastOpenedAt ──► workspace open history (references profileId; sourceServerId pending handshake backfill)
  └─ old identities retained on history entries for remote history-matching fallback at opening
```

- Migration is purely local, idempotent, and completed at schema parsing stages (retaining existing `migrateLegacyWorkspaceSession` patterns); failures do not block App startup, affecting only connection-page display and remaining retryable. Directory rejected initialize flights must be cleared to allow later explicit retries; Window Hosts must first expose local base attachments regardless of migration results, forbidding Source Server directory faults from deadlocking local workspaces together.
- When the same target has multiple credentials (different workspace entries each storing one), non-sensitive target metadata takes latest `lastOpenedAt` entries; passwords and private-key passphrases respectively take the first entry with "credential values actually present" after scanning in descending `lastOpenedAt` order. Empty sources must not mask older valid siblings. Values local machines cannot decrypt (`PIXCODE_CREDENTIAL_DECRYPT_FAILED`) are handled as "no usable value": record one warn (without keys or values), continue scanning, and neither delete nor rewrite original records; migration must not be interrupted for this. Other read errors (credential file corruption, IO failure) still fail and roll back this migration.
- New Profiles and migration use the same credential seam: after Hosts owning plaintext targets generate `profileId`, write passwords/private-key passphrases to `connection-profile:<profileId>:*` and write references in the same persistence operation. Migration writes new references only after value copies succeed; empty sources continue expressing interactive-credential needs, forbidding dangling keys.
- Within R4 compatibility windows, when Renderers project stable Source workspaces for old Desktops, Profile secrets must materialize to each workspace's independent `remote-workspace:<legacyWorkspaceKey>:*` mirror, writing secrets first and submitting `lastWorkspaceSession` references afterward. Old keys are used only for rollback compatibility, and current main chains still consume only Profile credentials.
- `sourceServerDirectoryMigrationVersion=1` does not mean credentials are necessarily complete; Host initialize performs idempotent audits on active SSH Profiles, repairing missing or undecryptable canonical values only with legacy siblings of the same normalized route, without guessing by alias/hostname similarity.
- "Undecryptable = no usable value" is the unified rule for all Host `SourceServerDirectory` credential reads, not only migration and audits (2026-10-21): silent connections treat undecryptable Profile secrets as missing and return `credentials-required`; startup reconnection skips that Profile while other Profiles enter candidates as usual; when users supplement credentials they directly overwrite that key; rollback snapshots for editing, deletion, and identity replacement record it as valueless, deleting on rollback without restoring ciphertext local machines cannot decrypt. "Original records are neither deleted nor rewritten" constrains only legacy sources. Renderers follow the same rule when reading Profile secrets (device connection flow `loadConnectionProfileCredentials` and original project reconnection): decryption failures are handled as missing, entering existing supplementary-credential interactions; other read errors propagate as usual.
- `SourceServerRecord` is not created at this stage—it can come only from real handshakes (`sourceServerId` unknown); unhandshaken Profiles display independently on connection pages and merge into Server cards by `sourceServerId` after first successful connections.
- Rows in control-end local `tasks-index.sqlite` referencing old remote identities are rewritten to new identities after corresponding Servers' first handshakes, forbidding silent discard. Table-by-table inventory follows (implemented: `packages/services/src/session/controllerRemoteIdentityMigration.ts`; merged 2026-09-13 from `docs/archive/remote-r3/r3-controller-remote-row-migration-inventory.md`). Control-end `tasks-index.sqlite` is only Controller shell / scheduling records, not remote Session body authority; old `lastWorkspaceSession` and old credential keys remain read-only until R4.

| Table/field                                                 | Existing semantics                                                                                | R3 action                                                                                                                      | Conflict/reconciliation rules                                                                                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tasks.workspace_key/workspace_identity/meta_json`          | Controller task membership/cache                                                                  | Rewrite new keys by `(oldWorkspaceKey, task_id)`; synchronously correct meta identity                                          | When new keys already have the same task, retain shell rows with newer update times; bodies are not in this database, and no Session content adjudication is made |
| `task_group_members.workspace_key/workspace_identity`       | Local group membership references                                                                 | Rewrite in the same transactions as task rows                                                                                  | Same-task conflicts retain target memberships; duplicate members must not be produced                                                                             |
| `task_group_workspace_bootstraps.workspace_key`             | Workspace first group bootstrap markers                                                           | Rewrite keys                                                                                                                   | When targets already have markers, delete old markers; group ids are retained to avoid reordering                                                                 |
| `task_group_view_node_orders.node_key` (`node_type='task'`) | `JSON.stringify([workspaceKey, taskId])` sort keys                                                | After parsing JSON, replace only workspace keys                                                                                | When target nodes already exist, retain target ordering; illegal historical keys are skipped and counted in reports                                               |
| `automations.workspace_key/workspace_identity`              | Control-end cron definitions                                                                      | Retain records and rewrite identities, without changing `location_kind`                                                        | R3 remote automation opens no execution entries; migration only prevents record disconnection without changing scheduling capability boundaries                   |
| `automation_runs.workspace_key`                             | Cron run reconciliation/history                                                                   | Rewrite with automation identities                                                                                             | `run_id` is the primary key and does not merge because workspace keys update                                                                                      |
| `off_peak_tasks.workspace_key/workspace_identity`           | Off-peak task records                                                                             | Retain records and rewrite identities                                                                                          | Same-session active binding conflicts cancel source rows under the adjudication below; R3 does not expand remote off-peak scheduling                              |
| `session_creation_commands.workspace_key`                   | Persistent allocation receipts for creation commands (including post-deletion protection records) | Rekey in the same transactions as tasks; identical receipts merge, different session ID conflicts roll back whole transactions | Retrying original commands under new keys still returns original IDs; receipts alone must also migrate                                                            |
| `workspace_alias` / `workspace_migration_*`                 | Remote Server-specific canonical/ledger                                                           | Control ends neither create nor read them                                                                                      | These tables belong only to Source Server tasks-index and must not be mixed with control-end migration                                                            |

No rewriting needed: `task_groups` (not located by workspace keys), `task_group_view_node_orders` `node_type='group'` rows, local workspace rows and remote local path-key rows, CLI `db.sqlite` `session/message/part` (handled by Source Server-side canonical migration), Controller in-memory projections (atomically replaced with new source snapshots at first handshake / reconnection).

Transactions and rollback: each workspace rewrites in single transactions, writing `controller_remote_identity_migrations` ledgers (old/new keys, per-table before/after row counts, states, errors); any table failure rolls back whole transactions. After migration, mechanically reconcile that `tasks` membership, group member, automation, automation run, and off-peak counts match before and after, with old-key corresponding row counts required to be 0.

Failure closure must retain original migration errors. After SQLite automatically rolls back due to FULL/IOERR, cleanup must not overwrite original errors with "no active transactions"; control-end failed audit writes execute best-effort, returning failed reports with original errors even when audit databases are unwritable, without interrupting handshakes through secondary audit failures. Remote alias merge transaction rollbacks likewise follow this rule.

Off-peak binding conflict adjudication (CR-03, shared by control ends and remote canonical merges): in the same database, source keys and target keys
with the same non-empty `session_id`, where both sides' `status` belong to none of `completed/failed/cancelled`, retain
target active rows; source conflict rows first convert to `cancelled`, then rewrite identities with other source rows, without deleting history.
Cancellation retains terminal-state persistence semantics: write migration-time `ended_at/updated_at`, clear `failure_reason`, set
`schedulable=0`, `claim_running=0`, `claimed_at=NULL`; object ids, session/conversation references,
tickets, and existing write-off states remain unchanged, with unwritten-off terminal states handed to existing outboxes. Target rows, existing terminal-state rows, empty sessions,
different sessions, and other workspaces' running states remain unchanged. Conflict adjudication and rekey must occur in the same
`BEGIN IMMEDIATE` transactions, rolling back together with cancellations on later failures; retries do not repeatedly modify already-migrated rows.
Multiple source variants are processed in frozen plans' established order; when targets originally have no active rows for that session, first-migrated
rows become retained targets for later conflicts. Source Servers' existing task identity conflicts are still rejected by prechecks and cannot be bypassed through this.

### 9.2 Remote Canonical Key Resolution and Merging (Server Core Autonomy)

R3's principle for existing remote data: **do not move what need not move**. Old-version Desktops (old main chains running old code) recognize only old route-derived keys, and any compatibility layer requiring old-code cooperation is ineffective, so compatibility can occur only at data-shape layers—R3 lets new main chains **continue reading and writing old-format keys**, obtaining route independence through alias resolution:

```text
Core workspace location layers receive { workspacePath, legacyRouteHint? }
  │
  ├─ alias tables already have records for that path ──────────────► use recorded canonical keys (zero data changes)
  │
  ├─ no records: scan both databases for that path's remote:* variants
  │    ├─ exactly one key (single-route users, the vast majority) ─► that key is canonical, write alias tables (zero data changes)
  │    ├─ multiple keys (multi-route history) ──► select most recently active keys as canonical, merge other variant rows once into canonical
  │    │                            (backup first + migration ledger + conflict reports, see below)
  │    └─ local path-key history also exists ──► do not merge (remote local history remains independent, unified in R4)
  │
  └─ no history at all (new workspaces) ──► use legacyRouteHint as canonical and write alias tables
                                    (ensuring new tasks are likewise visible when old versions connect from the same route)
```

- Alias tables land in remote `tasks-index.sqlite` (`workspace_alias(path, canonical_key, created_at)`), small attached tables dedicated to new code that old code neither perceives nor is affected by.
- **Single-route users (the vast majority): task rows, session rows, and `sessions/<hash>` configuration directories all have zero changes**. Old and new versions read and write the same rows: after rollback existing sessions are visible and continuable; messages new versions append in the same sessions are likewise visible to old versions (messages/parts associated by session_id); and vice versa.
- Multi-route merging handles only "multiple remote:\* variants for the same path", with migration objects and adjudication fixed as follows:

  | Object                                                   | Merge rules                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
  | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | `tasks`                                                  | Unique tasks migrate to canonical; same `taskId` merges shell metadata; meta fields prefer newer `updated_at` (equal times retain source priority), with status/provider/mode/model/migration/fork/cron/off-peak projections consistent with merged meta; `createdAt` takes earliest, `updatedAt` latest, titles prefer user-manual versions, pinned/archived/deleted follow `deleted > archived > pinned > normal`; body indexes retain canonical non-empty values, otherwise take source; `unreadAt` takes both sides' non-empty maximum, `lastUnreadAt` takes the maximum of both sides' historical markers and merged unread; incompatible cron/off-peak/fork identities conflict whole workspaces |
  | `task_group_members` / `task_group_workspace_bootstraps` | Rekey with tasks/workspaces; when canonical already has the same task/bootstrap, retain canonical rows and delete source duplicate rows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
  | `task_group_view_node_orders`                            | Change only structured keys with `node_type='task'` and `node_key=[workspaceKey,taskId]`; when canonical already has the same key, retain canonical ordering                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
  | `automations` / `automation_runs`                        | Fully rekey `workspace_key`; when `workspace_identity` exists, synchronously change it to canonical; object ids, task/session references, and running states are not rewritten                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
  | `off_peak_tasks`                                         | Under §9.1 off-peak binding conflict adjudication, retain canonical active rows and cancel source conflict rows, then fully rekey; retain all history and object references, with non-conflict rows' running states unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
  | `~/.pixcode/cli/db/db.sqlite#session`                    | Change only same-path variants' `workspace_id` to canonical; messages/parts bodies are not rewritten                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
  | `~/.pixcode/v2/sessions/<hash>`                          | Recursively merge source hash directories: move when targets do not exist; deduplicate same relative paths with identical bytes; different types or bytes fail whole workspaces closed before any backup/moving                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

- Duplicate task meta merging still proceeds by field: when newer records lack a field, retain older records' values, without using newer rows'
  NULL projections to overwrite that value. When old meta does not carry fields, retain non-empty projections from both indexes with newer-row priority, compatible with historical
  cron/off-peak records that backfill only index columns. Projection repair, meta writes, and source deletion complete in the same task DB transactions;
  cron/off-peak/fork still follow meta fields, with historical index columns as sources for missing fields, then execute identity-conflict prechecks;
  even if two meta JSONs are identical, different effective identities on both sides must be rejected, without overwriting identities by recency.
- Projectized task indexes project titles, creation/update times, and states from `cli_*` columns, and merging must synchronize these CLI facts,
  with rules consistent with `TaskIndexRepo.applyCliFacts`: `cli_created_at` takes earliest, `cli_updated_at` latest;
  when newer rows' `cli_last_outcome` is empty, retain older values; custom title sources are not overwritten by non-custom;
  `cli_deleted` takes maximum, `handoff_pending` takes unions. Source Server rows share the same owner host,
  with `host_id`/`root_path`/`project_id` retaining canonical rows; databases that have run only tasks schema migrations without these columns merge by old columns.
- CLI facts' "newer rows" are judged only by both sides' `cli_updated_at`, independent of shell fields' adjudication by `updated_at`;
  sides without CLI facts (empty `cli_updated_at`) do not win, and equal times retain source priority. Old ACP ID migration
  raises only `updated_at` without changing `cli_*`; the two columns can diverge in existing databases, and `updated_at` cannot substitute.

  ```text
  Older meta + newer meta → merge meta → update index projections in the same transaction → delete source rows
                                      └─ failure → whole task DB transaction rollback
  ```

- Conflict prechecks cover task identity and `sessions/<hash>` file collisions. Conflicts by default keep workspaces failing closed, with both sides' data
  unmoved in place; conflict detection here precedes backup, so "backups exist" must not be claimed. Repeated openings of identical unchanged conflicts update only the same failure
  ledger/conflict set, without creating new ledgers or backups. Identity conflicts are deterministic user decisions, and `migrate retry`, while conflicts remain unresolved,
  return structured `workspace-task-identity-conflict` with `retryable:false`, without spinning and then claiming retries occurred.
  Write transactions merge into canonical one by one in source order, with later sources compared against accumulated merge results; task identity prechecks
  must accumulate each `taskId`'s merge results in the same order and cannot compare only canonical snapshots. When canonical lacks that task or corresponding
  identity fields, identity conflicts among sources are likewise discovered before ledger creation and backup:

  ```text
  canonical A has no T (or T has no cron); source B.T cron=b, source C.T cron=c
    precheck: merged[T] ← B.T → C.T vs merged[T] → conflict → reuse failure ledger, no backup
  ```

- Management surfaces provide explicit **whole-directory-granularity** "conservatively abandon merging": most recently active variants become canonical, and other variants are sealed in place without moving;
  task-granularity skipping is forbidden. Ledgers use `status='abandoned'`, recording canonical, times, trigger methods, and activity digests covering all the above migration
  objects. When later queries discover digest changes, project `abandoned-diverged` and provide merge retries;
  `failedPathCount` counts only `failed`, `abandonedPathCount` counts independently, and the two must not infer each other.
- Abandon, after reading configuration snapshots, obtains task DB write locks and rechecks within transactions that the same migration's `status='failed'`, `phase IS NULL`, canonical, and variants are all unchanged. When already completed, recovered, deleted, or plans have changed, reject and return retryable errors while retaining current ledger/alias; millisecond `updated_at` cannot substitute for plan comparison. Within the same Source Server Repo, resolve, retry, and abandon share one serial queue by trimmed workspacePath, covering plan reads, asynchronous backups, directory moving, alias publication, and connection closing; retry reuses internal resolve within queues without requeueing. Previous failures still release queues, and the next run recovers from committed ledgers; different paths queue independently. That queue does not replace SQLite write transactions and does not promise cross-process serialization.
- Resolve entries query current paths' `abandoned` ledgers before alias/variant scanning. When users have not explicitly chosen "retry merging",
  regardless of digest changes, directly return frozen canonical and `mergedKeys=[]`, allowing workspaces to open; digest changes only project reports
  as `abandoned-diverged`. Only explicit retry reactivates ledgers and enters conflict preflight.
- Without conflicts, first create two-database backups, then advance phase forward-only; backups serve only manual disaster recovery and do not automatically roll back committed stages:

  ```text
  resolve(path)
    ├─ active ledgers with running/failed + phase exist
    │    └─ freeze migrationId + canonical + variants, continue from recorded phases
    └─ no active ledgers
         └─ scan variants + elect canonical + conflict preflight
                │
                ▼
            phase=preflight
                -> backups-created
                -> task-db-merged
                -> session-db-merged
                -> config-dirs-merged
                -> alias-published
                -> completed
  ```

  Each stage's writes must be idempotent, and ledgers advance only after stages complete; when stage work is complete but ledgers have not advanced, replaying the same stage must also
  converge. Active ledgers take priority over alias/variant scanning, and during recovery reselecting canonical or creating second ledgers is forbidden;
  new variants appearing after migration starts are left for the next incremental migration after this round completes.

- Resume cannot skip conflict conditions that may still change. Before entering `task-db-merged`, frozen variants' task identities must be revalidated within the same task DB write transactions;
  when new conflicts are discovered, whole stages roll back and ledgers remain failed, forbidding "retain conflict tasks
  but continue rekeying membership/automation/session" and then marking completed. When config directories discover post-preflight
  new conflicts during actual moving, current phases also remain failed without publishing alias/completed.
- Ledger schemas must be rebuilt versioned, retaining existing rows and adding phase and `abandoned` audit fields at once; they must not rely on
  `CREATE TABLE IF NOT EXISTS` to rewrite existing CHECK constraints.
- Merging is idempotent and incremental: new variant rows written from "non-canonical routes" during old-version Desktop mixed connections merge in the next time Cores resolve that path.
- `legacyRouteHint` source priority: Hosts preferentially take old identities retained on that workspace's history entries (pointing more precisely to history),
  otherwise construct by current SSH/WSL/Docker routes; stable identities passed by Renderers cannot serve as hints.
- `sourceServerWorkspaceHistory.legacyWorkspaceIdentity` is the sole source of rollback identities. When `recordWorkspaceOpen`
  receives no new legacy hints, old values must be retained; all `lastWorkspaceSession` writers must generate legacy-compatible snapshots based on the same latest history,
  forbidding default empty history from rewriting frozen legacy identities into current routes.
- Conflict ledgers use `path + conflict kind` as unresolved-event identities; canonical candidate changes may only atomically update the same ledger
  and current conflict sets, without duplicate ledger creation. Resolved ledgers' conflict details are retained as audit records; current-state queries must join ledgers
  and filter `status='failed'`, without mistakenly displaying historical details as unresolved conflicts.
- `kind:"server"` is only a local development direct-connection entry and does not participate in SSH/WSL/Docker R3 route compatibility. It must use
  stable identities as dev storage keys, or assemble alias mappers identical to Source Server Cores; sending
  `remote:server:*` into `legacyRouteHint` that accepts only legacy route keys is forbidden.

### 9.3 Old/New Version Compatibility Boundaries (Mixed Connections and Rollback)

| Scenario                                                           | Behavior                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Single-route users roll back after upgrading to R3                 | Zero data changes; old main chains read and write the same rows by original keys: history complete and continuable, with new tasks/new messages produced during R3 likewise visible                                                                                                                                                                              |
| Old and new Desktops mixed-connect to the same remote (same route) | Both sides read and write rows under the same canonical key: tasks and sessions are visible both ways and continuations interoperate. Differences are only architectural (old ends start temporary stdio servers, new ends connect to daemons), without mutual interference                                                                                      |
| Multi-route users: rollback/mixed connections from merged routes   | That route's old-key rows have merged into canonical, and old ends from this route cannot see merged history (data not deleted; backups and ledgers are reconcilable); access from canonical routes is complete. This is a narrow edge covered by grayscale copy                                                                                                 |
| Workspaces created by R3 on newly installed servers                | Canonical = current routes' old-format keys: old versions connecting from the same route can see and continue them                                                                                                                                                                                                                                               |
| After Desktop rollback, switch remotes back to old versions        | Only program releases switch; user data does not roll back. SQLite migrations only add without deleting, old versions ignore unknown migration IDs; new content structures written by new versions may display incompletely. If old Servers do not recognize newer workspace-migration schema versions, they refuse startup (fail-closed) without rewriting data |

### 9.4 Rollback Safety

- Remotes: single-route users are naturally lossless (no data changes); multi-route merges have backups + ledgers + reports and can be manually recovered in extreme cases; session bodies (messages/parts) are never rewritten under any circumstances. Alias tables and ledgers are pure additions ignored by old code.
- Control ends: remote entries in `lastWorkspaceSession` continue saving legacy route-compatible
  representations in R3, forbidding writes of `remote:server:*`; after rolling back old versions, old fields remain usable. R3 runtime tab/history/credential/UI stores
  must project through `sourceServerWorkspaceHistory.legacyWorkspaceIdentity -> workspaceIdentity` to sole stable
  workspaceKeys, without restoring both legacy and stable entries simultaneously in UI.
- When Desktops first bind Source workspaces, Host bind responses may carry one-time
  `previousWorkspaceIdentity` rekey hints; Renderers must reuse existing `ensureWorkspaceTab()` to in-place change
  legacy tabs into stable tabs, without producing second workspaces through `addTab()`. That field is not task-routing identity,
  used only for Desktop `continuous` tab rekey, with phone `replayable` attachments ignoring it.
- Grayscale order: internal verification → small-proportion grayscale (focusing on alias hit rates, multi-route merge ledgers, and task reconciliation) → expansion → full rollout; all three connection methods switch in the same version without splitting by transport.
- R4 (after migration windows end and old versions leave support scope) has two decoupled steps: ① delete compatibility code (old connection-record reads, `legacyRouteHint`, old-format parsing, old loose-file cleanup)—pure code, low risk; ② canonical key cleanup—R4 Server CLIs at startup rewrite canonical keys once to server-local keys, merge remote local history, and delete alias layers. Cleanup is completely transparent to Desktop: R3 Source Server workspace location wires pass only `{ workspacePath, legacyRouteHint? }`, stable `workspaceIdentity` is used only for Desktop/Host-side isolation, and canonical is always Core-internal storage detail. Cleanup is therefore only one remote Server version upgrade, without requiring coordinated control-end releases; under tight schedules it may be deferred beyond R4.

## 10. Controller Projection and Multi-Source Product Surface (D11)

### 10.1 Projection Evolution

Source management state and commands are owned solely by Window Hosts:

```text
Desktop Renderer ── SourceServerManagementService ──► Directory + ConnectionManager
Desktop Renderer ── source-settings attachment ─────► online Source configuration channels
Mobile /remote   ── existing workspace attachment ──► management/source-settings forbidden
```

- `getRecentOperationLogs(profileId)` queries at most 100 log lines from owning devices' most recent connection or update; `onDidAppendOperationLog` notifies interfaces to re-read. Sole records belong to Host ConnectionManager runtime memory; internal reconnections after updates belong to the same operation, and new operations replace old records; concurrent late output cannot overwrite, identity generation changes migrate to new Sources/Profiles, and old devices retain prior history. Closing panels does not clear them; corresponding records are cleaned on deletion and Host exit, without writing settings.
- `SourceServerManagementService` provides initial directory/state snapshots, monotonic generation state deltas,
  connect/disconnect/update/rename/preferred/remove, and migration counts; Directory changes must refresh `servers/profiles/history` through complete snapshots or typed
  directory deltas, not update only `states`. Migration counts express by Source
  `available | requires-connection | value`, and offline cannot masquerade as 0. Renderers no longer directly overwrite settings with whole arrays.
- `source-settings` attachments bind no workspaces and start no Agent runtimes, exposing only
  non-Provider configuration channels such as MCP/skills/plugins/commands/hooks/subagents/memory/output/settings-sync; they are destroyed when Sources go offline.
  Provider configuration surfaces are not among them: model settings pages bind locally (§8.2), and remote configuration is delivered by Provisioning (§8.3).
- Both capabilities register only in `desktop-continuous` attachments; `web-remote-replayable`, even constructing scopes, is rejected by Hosts.
  Phones continue consuming only existing workspace/task projections.

- `ControllerProjection` source scopes upgrade from `remote\0remoteSessionId\0workspaceKey` to `sourceServerId` as first-level dimensions (local sources retain `local\0workspaceKey`); `controller/workspaces` workspace facts add `sourceServerId`, `serverDisplayName`, online states, and "last online times".
- R1 subscription/seq/gap/resync, query-level invalidation, single-flight, and offline-freeze semantics are all unchanged.
- Workspace, timeline, grouped, archived, and pinned entries retain tasks' Source ownership; project lists are flat,
  with device information, offline placeholders, ordering, and actions following [Project Navigation Specifications](../remote/project-first-remote-navigation-spec.md).
  Display names do not participate in identity, deduplication, or persistence isolation, and device online does not substitute for attachment ready.
- Write operations (open/pin/archive/continue) always route to tasks' owning Source Servers; offline cases fail explicitly and roll back optimistic states (R1 fail-closed semantics).

### 10.2 Product Surface List

- [Connection UX](remote-device-connection-ux-spec.md) maintains unified five states, three-screen wizards, installation confirmation, device cards, logs, read-only task lists, and update prompts; old three-tab/five-step schemes are no longer used.
- [Project Navigation](../remote/project-first-remote-navigation-spec.md) maintains flat projects, post-connection directory selection, original-project continuation, and disconnect/restart recovery; remote projectless chat UI is disabled with data retained.
- First continuous-running explanations are on directory pages, one-time and non-blocking, retaining versioned onboarding records; confirmation-requiring boundary modals no longer pop up.
- [Projection and Persistence Compatibility](remote-domain-simplification-and-conversation-workspace-spec.md) maintains open sets, explicit closing, strict schemas, and R4 remaining migration.
- [Renderer Reattachment](../remote/desktop-remote-session-renderer-reattach.md) maintains project reattachment after devices come online; underlying connection lifecycles still follow §7.
- Model settings bind locally (§8.2), Providers deliver automatically (§8.3); other capability pages follow device-grouped Scope menus (§8.2).
- Deleting Profiles used by current physical connections or recovery owners equals explicitly disconnecting whole Sources in current windows: cancel timers/flights, release connections, clear targets/secrets, and publish terminal offline. Even with other active Profiles there is no automatic switching; deleting non-current Profiles does not interrupt other connections.
- After uninstall, users decide whether to remove local records; identity continuity for data-retaining uninstall/reinstall follows §3.

## 11. Old Main-Chain Removal and Retention List

Runnable paths deleted or disabled within R3:

| Handling item                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | R3 landing                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `desktop-attached-remote` provider delivery main chains and local-authority mixed service collections                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Delete `createRemoteWorkspaceServiceCollection` and tests validating only old branches; uniformly retain only full-forwarding collections                                                                                                                                                                                                                                                                                        |
| Web/Lite old remote connection entries `POST /api/connect-remote` + `/ws/remote/:id`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Delete both paired routes together and lock with 404 unreachable tests; Servers can no longer start temporary stdio main chains                                                                                                                                                                                                                                                                                                  |
| Callers treating route-derived identity as formal Controller/workspace identity                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Delete zero-callers; stable identities continue to be constructed from `sourceServerId + workspacePath`                                                                                                                                                                                                                                                                                                                          |
| Early R3 Provider "one-click sync" and model-settings-page device selectors: `provider-sync` channels, `IProviderSyncService`, `packages/services/src/provider-sync/*`, `shared/src/source-server/contracts.ts` `encryptedProviderSyncSnapshotSchema` / `providerSync*` schemas, `ModelProviderSourceControls.tsx`, `useSourceSettingsAttachment.ts`, `providerSyncSnapshot.ts`, `packages/ui/src/lib/remoteWorkspaceProviderSync.ts`, `packages/ui/src/lib/pixcodeModelSelectionResolution.ts`, `AppSettings.lastAgentSettingsSourceServerId\|providerSyncDefaultModel\|providerSyncRuntimeCredentialBindings`, `ServiceChannels.ModelProvider\|ProviderSync`, `oauthService.exportSessionForSync\|replaceSessionForSync`, conversation-banner "go sync" actions | Deleted together with route A when merging Provider refactoring M2 on 2026-09-07 (for details see [r3-provider-refactor-merge.md (archived)](../archive/remote-r3/r3-provider-refactor-merge.md)); replacements are Provider Provisioning (§8.3) and locally bound model settings pages (§8.2). `source-settings` scopes and `sourceSettingsServiceCollection.ts` are retained, serving only non-Provider configuration surfaces |

2026-09-29 visual closure: after flat project navigation launched, delete production-unreferenced `WorkspaceSourceGroupHeader` and device grouping/collapse preference helpers and old dedicated tests; `getWorkspaceSourceServerId` and precise legacy alias parsing continue to be retained. This cleanup does not touch the R4 compatibility chains below.

Retained in R3 source but unreachable from production entries, physically deleted in R4:

- `packages/server/src/remote/connect.ts` (and `handshake.ts`, `stdio-socket.ts` direct old-chain dependencies), `deploy.ts` (and `remoteAssetDeployDecision.ts`, `pixcodeAgentDeploy.ts` still statically called by it), and `packages/server/src/entry-stdio.ts`. R3 first cuts runtime paths by deleting `/api/connect-remote` and Desktop old callers, retaining one migration window for R2 rollback/upgrade troubleshooting and avoiding large historical module deletions during main-chain stabilization; `pnpm dep:refs` has confirmed the latter two still have production callers and cannot be deleted as dead code;
- `buildRemoteWorkspaceIdentity` SSH/WSL/Docker construction. Hosts still use it to generate `legacyRouteHint` when no historical precise values exist; it is not formal stable identity and is deleted together when R4 deletes hints;
- Reads and parsing of old connection records (`lastWorkspaceSession` remote entries, `remote-workspace:*` credential keys);
- `parseRemoteWorkspaceIdentity` parsing of `remote:ssh/wsl/docker:*` (used by remote migration scanning);
- Remote `~/.pixcode/server` old loose files (rollback dependencies for unupgraded Desktops);
- Compatibility reads of migration ledgers/reports.

Long-term retention: `IRemoteBackend` three implementations' exec/upload/detect primitives (Adapter base), `kind:"server"` dev direct connections, and full phone attachment chains.

## 12. Implementation Record

Original implementation slices are complete, with processes preserved in Git history. Release remaining items still follow the [issue ledger](r3-source-server-remote-open-issues.md);
marking this specification implemented does not mean current candidates have completed all-platform release verification.

## 13. Acceptance Mapping and Test Strategy

- Overall-proposal acceptance matrix REMOTE-01—15 is entirely closed by R3 (REMOTE-01 already covered by R1, regressed here). Key mappings: REMOTE-02→§5.3; REMOTE-03→§4/§7; REMOTE-04/05→§7; REMOTE-06→§10; REMOTE-07 (Agent settings switching Source) and REMOTE-11 (one-click sync) are voided by the 2026-09-07 decision, with replacement acceptance being §8.2 model settings pages binding locally + §8.3 Provisioning first-connection barriers / reconnection re-registration / `unsupported` connection rejection / phone replayable rejection stubs / Secrets not entering logs (E2E landing in `SSH-P0-TASK-01`'s `provider-provisioning-state.json` assertions); REMOTE-08→§6.3; REMOTE-09/10→§3.2; REMOTE-12→R2 regression+§7 recovery; REMOTE-13→§5.3 uninstall and §10.2 uninstall awareness; REMOTE-14→§10.2; REMOTE-15→§5.1 contract tests.
- Evidence layers follow overall proposal 5.3: UI / Process (one Host per window, one daemon per remote root, ≤1 Agent per workspace) / Protocol (handshakes return versions and `sourceServerId`, write routes carry Source) / Network (three transports carry the same RPC, disconnection does not kill remotes, secrets do not enter logs) / Persistence (migration ledgers, Profiles, sync results reconcilable) / Recovery (reconnection, Core crashes, post-upgrade states follow rules).
- Contract tests are the sole proof of "connection-method independence": the same case set runs separately with three Adapters + fake Cores; business-layer tests are all transport-unaware.

## 14. Observability

- Connection state-machine transitions, bootstrap stages, and migration saga stages use production `info`; automatic retry/probe failures use `warn`; irrecoverable handshake/migration failures use `error`; high-frequency details such as WS frames and probe heartbeats uniformly use `debug`.
- `RemoteWorkspaceConnectionLog` continues to be attributed by `windowId + requestId`, with structured reporting across all bootstrap stages (detection/upload progress/installation/daemon/handshake/migration gates).
- Process Monitor adds Source Server dimensions: connection states, `sourceServerId`, daemon versions, attachment counts.
- SSH timeout copy distinguishes by connection stage. ssh2 handshake timeouts and Keepalive timeouts both use `client-timeout` levels, differing only in message. `client-timeout` before connections are ready is "handshake timeout"; `client-timeout` after connections are ready can come only from Keepalive (one heartbeat every 15 seconds, still no response about 60 seconds after last data received), with copy "connection unresponsive". Established-connection disconnections must not be recorded as handshake failures.
- Ingress tokens, capabilities, Provisioning Envelopes (Personal Layers and allowlist credentials), and SSH credentials must not appear in any logs/telemetry; Provisioning result logs record only `environmentKey`, trigger, status, durations, and counts.

## 15. Decided Items and Leftover Confirmations

The following items were finalized with review feedback (2026-08-18):

1. **Rollback and mixed-connection compatibility**: remotes perform no destructive key rewrites, adopting canonical keys + alias resolution (§3.2/§9.2). Single-route users rolling back old versions retain complete history and continuations, with old/new mixed connections reading and writing the same rows; server-local cleanup is left for R4.
2. **WSL channels**: phase one unifies on stdio bridges without host localhost direct connections (left for later performance optimization).
3. **Remote automation**: not supported in phase one (schedulers are inside window Hosts, porting costs are independent and not small; proposals already list missed-run catch-up as later capability); resident daemons pave the way for later implementation, and architecture sets no obstacle.
4. **Encryption boundaries for model configuration delivery** (originally "one-click sync encryption", taken over by Provisioning with route A on 2026-09-07): wires perform no application-layer secondary encryption (credential ciphers are local fingerprint keys, cross-machine infeasible with trusted channels); Source ends decrypt allowlist values, target ends re-encrypt and persist with their own Credential Stores; secrets do not land in logs (§8.3, provider-provisioning.md).
5. **`kind:"server"` dev entries**: integrate ingress tokens (same client code paths).
6. **Window semantics**: phase one is designed and accepted around single windows, with startup automatic reconnection executed by main-window Hosts.

Leftover confirmations (non-blocking):

- Grayscale copy wording for multi-route history merging's narrow edge (§9.3: after rolling back from merged routes, those routes' views cannot see merged history).
- The following five items come from Provider refactoring merges (merged 2026-09-13 from [r3-provider-refactor-merge.md (archived)](../archive/remote-r3/r3-provider-refactor-merge.md) §7):
  - If products still need "view / manually sync a remote's model configuration", rebuild read-only device views + explicit "deliver now" buttons above `IProviderSettingsService` (reusing `coordinator.requestAll("personal-config")`), without reviving `provider-sync` / journal systems.
  - Provisioning lanes' Environment keys are derived by `buildRemoteEnvironmentKey(target)` by transport and are not integrated with `sourceServerId`; the same Source connected through different routes forms two lanes (idempotent results, but repeated first-connection sync). Evaluate using it as keys when descriptors carry `sourceServerId`.
  - `REMOTE_WORKSPACE_RPC_CONTRACT_VERSION` remains v1, but channel sets have changed; currently backed by "compatibility gates default to same versions", and if `pixcodeCompatibility.minCompatibleVersion` is relaxed later, first decide whether to raise to v2 and negotiate in handshakes.
  - `pixcode uninstall` allowlists exclude `config/`, and `config/provider/pixcode-builtin-*.json` remains in `preservedPaths` after uninstall; whether to include it in allowlists is pending.
  - R3-ISSUE-012 (API Key plaintext persistence specification conflict) has been closed as won't-fix under the new plaintext Personal Config baseline; see the issue ledger.
