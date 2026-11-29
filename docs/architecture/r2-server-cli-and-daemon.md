# R2 Standalone Server CLI and Daemon Specification

## 1. Status and Scope

- Status: P0/P1 implemented; this hardening round has completed Core parent-process disconnection, update-pointer cleanup, and stable Server identity; Linux x64 has completed SSH real-machine verification
- Phase: unified multi-end remote architecture R2 / D4
- This phase's goal: deliver an independently installable PixCode Server CLI that can run in the background and is decoupled from UI lifecycles
- This document's positioning: R2's implementation specification and boundaries; for the executable test supplement see the [R2 lifecycle test plan](./r2-server-cli-and-daemon-test-plan.md)
- R2 does not switch Desktop's production remote-connection main chain

This document is based on:

- [PixCode unified multi-end remote connection architecture and product proposal (review draft)](https://internal-docs.example.invalid/redacted)
- [R1 window-level single Host process refactor specification](./r1-single-window-host-refactor.md)
- [Agent Electron/Node runtime facts](../runtime-tools/agent-electron-node-runtime.md)
- [PixCode Lite / Server unified multi-end architecture implementation plan](./unified-pixcode-lite-server-multi-server-plan.md)

R2 delivers:

- An independently installed `pixcode` Server CLI;
- `serve`, `serve --daemon`, `status`, `stop`, `restart`, `update`, `uninstall`;
- Process boundaries for Supervisor, Server Core, and Agent;
- User-level autostart services for macOS, Linux, and Windows;
- Single-instance, crash-backoff, and task-interruption semantics;
- HTTP/WebSocket ingress boundaries and R1 Host RPC compatibility verification;
- An independent Node runtime consistent with existing remote asset flows.

R2 does not deliver:

- Transport Adapters for SSH, WSL, Docker, Direct URL, and WS/WSS;
- Connection discovery, installation, and connection management from Desktop Hosts to Server daemons;
- Web multi-Server Controllers;
- Mobile independently creating Server, Host, or Agent runtimes;
- `sourceServerId`, Connection Profiles, Resource Stores, and complete compatibility manifests;
- Switching Desktop's new remote production chain.

## 2. Core Decisions

| Decision item                 | R2 conclusion                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New code directory            | Create `packages/pixcode-server-cli`; R2 adds no code in `packages/server`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Old `packages/server`         | Serves only as a reference for existing HTTP/WS, stdio, remote deployment, and protocol behavior; its current entries remain compatible                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| User entry                    | The standalone release package provides `pixcode`; no arguments continue into the existing TUI                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Server Core                   | Implement new Core entries and lifecycle contracts in the new directory, without inheriting old `entry-http` / `entry-stdio` process semantics                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Business services             | After review, reuse underlying capabilities such as `@pixcode/services`, `@pixcode/shared`, and `@pixcode/rpc`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Supervisor                    | Owns only lifecycle state, not task/session/stream/queue/snapshot business state                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Listen addresses              | Loopback addresses and dynamic ports by default; non-loopback listening must enable authentication                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Web / WS                      | R2 implements and verifies the Core's HTTP/WS ingress; concrete remote Transports are left to later phases                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Data directories              | Reuse `getPixCodeDataRootDir()` and `PIXCODE_DATA_BASE_DIR`; the standard directory is `<dataRoot>/server`. OS services must carry the internal parameter `--server-root <absolute-path>` and must not depend on the registration shell's environment                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Node runtime                  | Follow the existing remote asset flow's Node `v22.16.0`; the Server CLI depends on neither system Node nor Electron Node                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Crash policy                  | A budget of 5 per 5 minutes, with backoff of 1, 2, 4, 8, and 16 seconds; exceeding it enters `crash-loop-stopped`. Ready Cores with no IPC messages for 6 consecutive heartbeat cycles are SIGKILLed by the Supervisor and handled as crashes (§4.2 Core liveness)                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Task recovery                 | After Core crashes or updates, running Tasks are interrupted, without automatic resumption or input replay                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| stop                          | Stops the current instance while retaining autostart registration                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| uninstall                     | Stops instances, removes service registrations, and deletes PixCode-owned data; Workspaces/Repos/user files are not deleted                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| update                        | Downloads online from the configured release catalog and validates by default; without network, local pending can be applied; uses atomic switching and failure rollback                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Component updates             | Content-addressed caching across five coarse-grained components — Node, server, agent, official-plugins, and native-search-tools; complete releases remain the atomic runtime unit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Platform service registration | First probe the current user's launchctl / systemctl --user / schtasks capabilities; Linux non-interactive sessions can recover user bus environments from `/run/user/<uid>/bus`. When service managers are inaccessible or systemd fails at the load stage (`daemon-reload`, `enable`), a detached Supervisor starts automatically and reports `serviceRegistered=false`; systemd startup-stage (`start`) failures and launchd / Task Scheduler registration failures still return diagnosable errors without disguised fallbacks. Selection is redone at each cold start and is not persisted. Either the OS service or the detached Supervisor becomes the daemon startup owner |

## 3. Process and Responsibility Model

```text
Installed pixcode
└── bin/pixcode
    ├── serve
    │   └── Supervisor
    │       └── Server Core
    │           └── Agent CLI
    ├── serve --daemon
    │   └── OS Service Manager
    │       └── Supervisor
    │           └── Server Core
    │               └── Agent CLI
    ├── status / stop / restart / update / uninstall
    │   └── Local Unix Socket / Windows Named Pipe
    │       └── Supervisor
    └── No arguments and other existing CLI commands
        └── Existing CLI/TUI bundle in the release package
```

### 3.1 Server CLI

The Server CLI is responsible for:

- Parsing Server lifecycle commands;
- Issuing local control requests to the Supervisor;
- Outputting human-readable or `--json` status;
- Performing interactive confirmations for update/uninstall;
- Keeping the TUI startup path without loading the Server Core;
- Forwarding no-argument and non-Server-lifecycle commands to the existing CLI/TUI bundle in the release package.

The CLI does not directly hold Server business state, nor directly kill bare Core or Agent PIDs.

### 3.2 Supervisor

The Supervisor is responsible for:

- Acquiring and maintaining data-root-level single-instance locks;
- Starting, stopping, and restarting the Server Core;
- Receiving Core ready, heartbeat, running-task counts, and exit reasons through private child IPC;
- Performing crash backoff and crash-loop circuit breaking;
- Handling running-task protection before update/uninstall;
- Managing platform service registration, startup, stopping, and removal.

The Supervisor does not hold:

- Session bodies;
- Task conversations or streams;
- CommandInbox, queued prompts, or permission payloads;
- Workspace, Repo, or user file contents.

### 3.3 Server Core

The Server Core is a headless business service process responsible for:

- Assembling services with `standalone-server` authority;
- Managing multiple Workspaces and Workspace Agents;
- Providing HTTP APIs and WebSocket APIs;
- Maintaining authoritative task/session/runtime state;
- Providing running-task counts to the Supervisor as read-only lifecycle snapshots;
- Responding to SIGINT and SIGTERM and releasing service resources within bounds.

After Core crashes, the Supervisor starts new Cores. Tasks running in old Cores do not automatically continue, following existing CLI/runtime cold-recovery semantics.

### 3.4 Agent CLI

The Agent CLI continues to run as an independent child process for each Workspace:

- Agents handle command queues, Sessions, model calls, and tool execution;
- The Server Core handles Workspace-to-Agent lifecycles and routing;
- The Supervisor does not directly manage Agents' business state;
- Agent restarts, Core restarts, and Desktop attachment disconnections must not automatically replay accepted inputs.

## 4. Inter-Process Communication

```text
CLI control requests ── Unix Socket / Windows Named Pipe ──> Supervisor
Supervisor ── private child IPC ──> Server Core
Server Core ── stdio/RPC ──> Agent CLI
Server Core ── HTTP/WS ──> Desktop Host / Browser / future Transport
```

### 4.1 CLI ↔ Supervisor

The local control protocol is owned by `packages/pixcode-server-cli` itself, using strict runtime schemas and JSONL framing, including at least:

- `status`;
- `stop`;
- `prepare-update` / `apply-update`;
- `prepare-uninstall` / `confirm-uninstall`;
- `ping`.

Control sockets/pipes must reside under the current data root and use permission-tightened runtime paths. Responses must not leak tokens, credentials, or sensitive content beyond complete user paths.

### 4.2 Supervisor ↔ Core

Cores send through private child IPC:

- `ready`: listen addresses, ports, Core versions, and instance generations;
- `heartbeat`: monotonically increasing timestamps and running-task counts; after ready, once every `CORE_HEARTBEAT_INTERVAL_MS` (10 seconds), the liveness message Cores emit periodically (for determination rules see [Core liveness](#core-liveness));
- `task-activity`: read-only updates when running-task counts change;
- `shutdown-ack`: resource release completion;
- `fatal`: unrecoverable error summaries; when Cores subsequently exit, Supervisors retain them in `lastExitReason` (see §7.1 `serve --daemon` failure details);
- `exit`: reasons for proactive or abnormal Core exits.

#### Core Liveness

A live Core process does not equal an available Core. When a Core's event loop is saturated by synchronous work, the process remains but sends no heartbeats,
does not respond to handshakes, and cannot execute JS-layer SIGTERM handling. The Supervisor is responsible for detecting this state and recovering
(ZCT-2113570821476302848: after a remote Core hung, status remained ready and only manual `kill -9` worked):

- Checks only in the `ready` state. Check once per heartbeat cycle; any IPC message from the current Core resets the count to zero.
- After `CORE_UNRESPONSIVE_HEARTBEAT_PERIODS` (6) consecutive cycles without messages, the Core is judged unresponsive. The Supervisor directly
  SIGKILLs the current Core, with `lastExitReason` carrying a `core unresponsive` summary. It does not send SIGTERM, because a stuck event loop cannot execute it.
- After Core exit, handle as an ordinary crash: count into the crash budget and restart with 1/2/4/8/16-second backoff; running Tasks are interrupted (R2-CLI-07).
- Count by cycles, without comparing clocks. When the Supervisor itself is suspended (host sleep, SIGSTOP, VM pause), checks do not execute,
  and after resumption the suspension duration is not counted as Core unresponsiveness.
- `starting`, `stopping`, `updating`, and `stop-failed` perform no liveness checks and are still handled by their own timeout and terminal-state rules.
- Sending Cores and Supervisors share the same constants (`contracts.ts`), without hardcoding separately.

```text
Core event loop stuck ──X── heartbeat
Supervisor (ready): check every 10 seconds, count +1 with no messages ── 6 consecutive ──> SIGKILL Core
  Core exit ──> crashed ──> crash budget backoff ──> new Core ready ──> status carries the new port
Desktop probe / serve --daemon reads the new port ──> handshake succeeds
```

Running-task counts must come from authoritative turn lifecycle facts published by Agent runtimes inside Cores, not from Supervisors
maintaining second task registries. Core-local `TaskActivityTracker` subscribes to all connected workspaces'
`turn.started` / `turn.terminal`, retaining only activity keys deduplicated by `workspaceKey + sessionId` and sending counts as
lifecycle snapshots to Supervisors. It is not a public RPC interface and holds no bodies, streams, queues, or snapshots.
Task facades and `desktop-continuous` paths directly calling `IPixCodeAgentService` v4 must converge into the same tracker;
`web-remote-replayable` still recovers to clients only by its own gap/snapshot boundaries, and activity counts must not change the two delivery
semantics.

```text
desktop-continuous ── sendConversationCommandV4 ─┐
                                                 ├─> Agent runtime turn facts
web-remote-replayable ─ Task/Agent command ──────┘             │
                                                               ▼
                                         Core-local TaskActivityTracker
                                         key = workspaceKey + sessionId
                                                               │ count only
                                                               ▼
                                                         Supervisor guard
```

## 5. HTTP / WebSocket Ingress

R2 does not design the Server Core as an SSH-specific service. Web, WS, WSS, SSH, WSL, and Docker should all later be merely different Transports reaching the same Core.

```text
Desktop Host / Browser Web / Mobile Controller
                  │
                  ▼
       SSH / WSL / Docker / WS / WSS
                  │
                  ▼
              Server Core
```

The R2 Core implements and verifies:

- HTTP server-info capabilities;
- Web replayable WebSocket contracts;
- Capability-gated desktop continuous WebSocket contracts;
- Delivery boundaries for `desktop-continuous` and `web-remote-replayable`;
- Passing and isolation of `workspaceIdentity` and `workspacePath`; `remoteSessionId` does not belong to the R2 Core ingress contract and remains passed through by the R3 Transport/Host connection layer.

The R2 Core is the Supervisor's child process. Beyond explicit `shutdown`, Cores must also listen for IPC
`disconnect`: when Supervisors are force-killed, crash, or IPC channels disconnect, Cores must close HTTP/WebSocket themselves, release
Agent/SQLite and other resources, and exit, without becoming orphan processes bypassing data-root locks. Supervisors judge instance liveness only by their own
lock ownership and cannot treat Core orphan states as safely reusable.

```text
Supervisor ── SIGKILL/crash ──X IPC ──disconnect──> Core
                                                    │
                                                    ├─ close HTTP/WebSocket
                                                    ├─ dispose Agent/SQLite
                                                    └─ exit; ports no longer available
```

When the online catalog has confirmed the current release matches `current.json` on disk, `prepareOnlineUpdate` deletes
legacy `pending.json` files that cannot be higher than the current version. Thus offline updates will not, after an "already latest" online check,
accidentally downgrade to old releases; if pending explicitly points to a higher future version, retain it as an explicit offline candidate.

`/api/server-info.serverId` uses `install.json.installationId` as the persistent user data environment's stable identity. Only tests/embedded scenarios directly calling
Core HTTP factories without server roots fall back to hostnames; Cores started by real Supervisors
must validate ownership markers through `PIXCODE_SERVER_ROOT` before injecting installationId.

Behaviors such as `/api/server-info`, `/api/rpc-host-capability`, `/ws`, and `/ws/host` in the existing `packages/server` serve as compatibility references; new Cores do not directly import old entries but decide boundaries to retain through contract tests.

R2 listens only on loopback addresses and dynamic ports by default and writes actual ports to `status.json`. Non-loopback listening must explicitly configure authentication. R2 implements no public exposure, Relay, pairing, Direct URL discovery, or Transport Adapters.

The current loopback-only ingress security boundary is a network-position boundary, not a process-identity boundary: other processes on the same machine able to discover the dynamic port could theoretically access ordinary `/ws` replayable RPC and request host capabilities. R2's `authRequired: false` therefore means only "caller authentication not enabled" and must not be interpreted as cross-user or public-network security guarantees. This phase temporarily accepts the controlled local/SSH-tunnel threat model; before enabling Direct URL, WSS, Relay, or other non-loopback Transports, caller authentication such as tokens, Unix socket peer credentials, or Windows named-pipe ACLs must be added and corresponding connection contracts updated.

Mobile `/remote` can still attach only to already-existing Desktop Hosts; R2 daemons must not become creation entries for independent mobile Agents.

## 6. New Code Directory and Dependency Boundaries

```text
packages/pixcode-server-cli/
├── src/
│   ├── main.ts
│   ├── supervisor/
│   ├── server-core/
│   ├── ipc/
│   ├── platform/
│   ├── runtime/
│   └── packaging/
└── package.json
```

Dependency rules:

- New Cores do not depend on `@pixcode/server` entry implementations;
- Do not modify `packages/server`'s `entry-http`, `entry-stdio`, or `build:remote`;
- Reuse only reviewed `@pixcode/services`, `@pixcode/shared`, `@pixcode/rpc`, and service types;
- Do not package Electron, Renderer, Desktop Main, or Window Host into Server CLI packages;
- Add no App ↔ Agent protocols; if that protocol must change in the future, separately modify `packages/shared/src/pixcode-protocol` and add schema validation;
- New IO uses asynchronous APIs; locks, state, and release switching must be recoverable and auditable.

## 7. Installation Packages and Node Runtime

The R2 Server CLI does not use Electron's built-in Node, nor require target servers to preinstall Node.

Current facts:

- Desktop Host/Agent uses Electron 41's built-in Node 24.x;
- SSH/WSL/Docker remote assets use independent Node `v22.16.0`;
- CLI bundles currently target `node22` as the minimum runtime.

R2 follows the second remote asset chain and extends it into the standalone Server CLI's release runtime:

- The Node version is fixed at `v22.16.0`;
- CLI, Supervisor, Server Core, and Agent share the same Node;
- Each OS/architecture bundles its corresponding Node;
- Runtimes do not download Node over the network;
- Native dependencies such as `node-pty` are prepared per OS/architecture in packages;
- Root builds may still use Node 24+, but that does not mean release runtimes use Node 24.

Release package structure:

```text
pixcode-server-<os>-<arch>/
├── bin/
│   ├── pixcode
│   └── pixcode.cmd
├── runtime/
│   ├── node                 # node.exe on Windows
│   ├── package.json         # {"type":"module"}, making .js entries parse as ESM
│   ├── server-cli.js        # ESM bundle (tsup output, with __dirname banner)
│   ├── server-core.js       # ESM bundle, forked by server-cli via same-directory relative paths
│   ├── pixcode.cjs            # existing CLI/Agent bundle (self-contained CJS)
│   ├── node_modules/        # bundle external dependency closure (including node-pty platform prebuilds)
│   ├── tools/               # bfs/rg/ugrep (rg/ugrep on Windows)
│   └── packages/            # official plugins actually enabled by Agents
└── manifest.json
```

Entries use ESM `.js` rather than the originally envisaged `.cjs`: the `@pixcode/services` dependency chain is already organized as ESM,
and CJS-ified bundles carry higher risk; `server-cli.js` forks Cores through `new URL("./server-core.js", import.meta.url)`
and delegates existing CLIs through the same-directory `pixcode.cjs`, so all three entries must reside in the same `runtime/` directory.

### 7.1 Release Package Staging

Staging is implemented by `packages/pixcode-server-cli/src/packaging/stage.ts` and
triggered by `pnpm --filter @pixcode/server-cli stage --target <os>-<arch>`, performing only local assembly without uploading or publishing:

- Entry bundles come from this package's `tsup` outputs; `pixcode.cjs` comes from `apps/pixcode-cli/packages/cli/dist/pixcode.cjs`
  (built by `scripts/build-desktop-agent-cli.mjs`, from the same source as the remote asset chain);
- `runtime/node_modules` contents take **artifact scanning** as the source of truth: scan bundles' top-level bare module references,
  intersect with workspace `node_modules`, recursively collect production dependency closures, and copy from the workspace in flat layouts;
  do not use `tsup` external declaration lists as sources of truth, avoiding drift between declarations and actual references;
- Server CLI/Core ESM bundles must externalize `yazl`, still indirectly used by services,
  letting Node load its CommonJS implementation and built-in module dependencies; deleting the CLI's own direct calls does not justify deleting
  external configuration. Staging continues to collect `yazl`'s production dependency closure through bare module references in artifacts.
  `tsupConfig.test.ts` builds with actual tsup configuration and executes
  `server-cli.js --version --json` in independent Node processes, preventing entry loading errors from being missed by verifying only source or simulated release layouts.
- `@larksuiteoapi/node-sdk` must likewise be externalized: its internal CommonJS dependencies `require` Node built-in modules,
  and inlining into ESM bundles throws `Dynamic require ... is not supported` at first initialization; esbuild's lazy initialization
  wrapper executes only once, after which retries obtain half-initialized modules, manifesting as `EventDispatcher is not a constructor`.
  Artifacts retain bare `import("@larksuiteoapi/node-sdk")`, from which staging collects, from the workspace root `node_modules`,
  the SDK from the same source as Desktop and its closure. `tsupConfig.test.ts` asserts actual Core artifacts do not inline the SDK
  and that the package appears in artifact scan results.
- When copying `node-pty`, remove `build/` (local compilation outputs that loadNativeModule would load preferentially during cross-packaging, causing
  wrong-architecture crashes), retaining only the target platform's `prebuilds/<os>-<arch>/`; darwin retains the official `pty.node` and
  `spawn-helper`;
- In release packages, `node-pty`'s JS and native must come from the same package and same version. Linux targets' entire `node-pty`
  is always provided by the workspace `@lydell/node-pty-linux-<arch>` (that package is the same-version node-pty Linux subset, containing
  `lib/` and `prebuilds/<os>-<arch>/pty.node`); its `pty.node` alone cannot be stuffed into official JS: the two differ in resize
  parameter counts (3 / 5), and mixed installation inevitably reports `Usage` errors on terminal resize with sizes stuck at initial values. Existing
  Linux `pty.node` in official packages also cannot prove correct provenance: desktop Linux packaging's beforePack backfills platform packages' natives into the shared
  workspace `node-pty`, and subsequent staging in the same checkout copies that file, so Linux does not decide provenance by file existence.
  Staging fails when platform packages lack `lib/` or `pty.node`; before staging ends, compare `node-pty/package.json`'s version
  with the native source package's version, failing on mismatch;
- Node binaries are fixed at `v22.16.0`: prefer reusing downloaded caches in `packages/desktop/mock-cdn/releases/<version>/node/<platform>/`,
  downloading target formats from nodejs.org when missing (POSIX `tar.xz`, Windows `zip`) and caching them;
- Simultaneously produce directory forms and `pixcode-server-<os>-<arch>.tar.gz` (for scp to remotes for extraction verification);
- Staging implements six targets: `darwin-x64/arm64`, `linux-x64/arm64`, `win32-x64/arm64`; POSIX
  produces `tar.gz`, and Windows produces `zip` and `pixcode.cmd`. Windows does not package `bfs`, using `rg.exe`,
  `ugrep.exe`, and retaining system/Git Bash fallbacks.
- Agent bundle external dependencies take runtime entry scanning and official plugin definitions as sources of truth; no longer scanning only Server CLI/Core,
  so bundle runtime dependencies such as `@pixcode/tui` and `playwright-core` are not omitted.
- `runtime/tools` is prepared by `scripts/prepare-native-search-tools.mjs` per target release plans into
  `node_modules/.cache/pixcode-server-cli/tools/<target>` (downloading when internal dependency sources are configured, unpacking repository archives otherwise),
  without reusing mock-cdn or bundled-tools directories (remote macOS is fixed at rg13); each tool directory also carries
  `THIRD-PARTY-NOTICES.txt` and `SOURCES.json`. Runtimes resolve through
  `PIXCODE_SERVER_RUNTIME_ROOT`; `runtime/packages` contains the seven plugins requiring seeding in current official plugin definitions
  (browser-use, document-skills, skill-creator, pixcode-guide, android-emulator,
  ios-simulator, restore-legacy-sessions).
- Bundled skills package invariant: `stageRelease` publishes from the independent `bundledSkillsDir` parameter
  `runtime/packages/bundled-skills` (production entries pass `apps/pixcode-cli/packages/bundled-skills`),
  copying only `README.md` and `skills/` and excluding other top-level files. Agents read it in place
  beside `pixcode.cjs` through the same candidate directories as official plugins; the `dynamic-workflows` skill that `/workflow` depends on
  exists only here. It belongs only to the `agent-runtime` component and participates in its content hashing and archiving, without being written into manifests' `plugins`.
  Official plugin directories neither provide nor overwrite skills packages, and publishing does not depend on same-named directories existing in plugin caches.
  `stageRelease` validates fail-closed against Agents' required file lists, failing staging when any file is missing.
- Official plugin MCP runtime invariant: all files referenced by `plugin.json`'s `mcpServers` through `${PIXCODE_PLUGIN_ROOT}/...`
  (currently android-emulator, ios-simulator, and browser-use's `dist/mcp/server.js`) must be published with
  archives. These dists are not committed and are built before staging by the MCP runtime list in `scripts/build-desktop-agent-cli.mjs`;
  `stageRelease` validates fail-closed with plugin.json declarations as sources of truth, failing staging when manifests are missing or entry
  files do not exist, without producing incomplete plugins containing only skills and lacking MCP entries.

Agent wiring convention: Cores in release packages are not in the monorepo and have no Electron runtime. Each time Supervisors start Cores,
they must recompute wiring from the `runtime/` of the release that Core belongs to (`runtime/node pixcode.cjs app-server
--stdio`), without old `server-cli.js` permanently writing auto-derived results into global `process.env`. Explicitly configured
`PIXCODE_AGENT_SERVER_COMMAND` still always takes precedence; development states without release runtimes inject nothing.

Agent version identity: at startup Cores write their compile-time version `PIXCODE_VERSION` into `PIXCODE_APP_VERSION`, overwriting inherited values;
Agents launched by Cores inherit that env, and model requests' `User-Agent` / `X-PixCode-App-Version` and telemetry
productVersion report App versions rather than CLI package versions. The injection point can only be in Cores: during upgrades old Supervisors launch
new releases' Cores, and neither Supervisor nor SSH/WSL/Docker exec versions represent those Cores.

Installed programs and data are separated:

```text
~/.pixcode/server/
├── releases/<version>-<target>-<sha12>/   # after successful updates retain only current and the previous release
│   ├── runtime/
│   ├── bin/
│   └── manifest.json
├── current.json
├── pending.json
├── downgrade.json                 # explicit downgrade marker { releaseId, fromVersion }; valid only when releaseId equals current.json
├── bin/pixcode                       # pixcode.cmd on Windows; OS service stable entry
├── service/<root-hash>.<platform>  # generated at runtime by canonical root, explicitly carrying --server-root
├── cache/components/<target>/<component>/<sha256>/
├── config/provider/pixcode-builtin-<sha256>.json   # PixCode Built-in Provider Config materialized by content hash at Core startup (from 2026-09-07)
└── run/
    ├── server.lock
    ├── update.lock                  # single owner for CLI update/uninstall/restart across Supervisor handoffs
    ├── status.json
    ├── ingress-token                # R3: 0600, rotated at each daemon startup
    └── control.sock / named pipe
```

`config/provider/pixcode-builtin-<sha256>.json` is materialized by Cores (`server-core/core.ts`) at startup from the build-time define
`__PIXCODE_BUILTIN_PROVIDER_CONFIG_JSON__` (tmp + rename; idempotent for identical hashes, startup failure on content mismatch),
skipping materialization when `PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE` is explicitly specified. It resides in server roots rather than releases' bundled
`runtime/`: release directories are immutable, and reinstalling the same releaseId recomputes whole-tree content hashes, so extra materialized files would make that directory
be judged a damaged copy and wholly replaced on reinstall; filenames contain content hashes and are safe to share across releases. The current `pixcode uninstall`
allowlist excludes `config/`, so after uninstall that directory is retained and listed in `uninstalled.json.preservedPaths`.

Descriptors are not packaged with release archives but dynamically written into `service/` at `serve --daemon` registration by
`platform/serviceManager.ts`. When nonstandard `--server-root` values are explicitly passed, the Server CLI
also uses that directory as `dataBaseDir`, so local state such as Agent/SQLite resides in that root's `.pixcode/` isolation directory;
uninstall still deletes only the PixCode allowlist, with unknown files retained and listed in `uninstalled.json.preservedPaths`.

`current.json` and `pending.json` update only through temporary files plus rename. Release directories are content-addressed by archive SHA
and immutable: installers may atomically promote complete temporary directories only to nonexistent `releases/<releaseId>`; when targets already exist,
validate archive identities and runtime manifests before reuse, failing on identity mismatch and forbidding deletion,
overwriting, or renaming away release directories possibly in use by Cores to publish other content. The sole exception is repairing same-identity damaged copies, see below.
On component cache hits, download only changed components and assemble new releases, finally still switching `current.json` only once. Any startup failure
restores old pointers, with temporary directories and half-finished caches cleaned up.

Complete archive installs and component incremental assembly must reuse the same immutable promote semantics: `incoming` may rename only to
nonexistent targets; when targets already exist, three conclusions are determined by that directory's own `.release-integrity.json` (2026-10-24, A2):

| Existing target                                                                                                        | Conclusion   | Handling                                                                                                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The integrity record's archive SHA, content hash, target, and version match this run, and whole-tree hashes also match | Reuse        | Do not move or overwrite (inodes unchanged)                                                                                                                                                                                |
| The integrity record matches this run, but whole-tree hashes, `manifest.json`, or read results deviate from the record | Damaged copy | First rename to `.damaged-<releaseId>-<pid>-<uuid>` in the same directory, then rename the validated incoming; if the second step fails, move it back and report the original error; finally clean the isolation directory |
| The integrity record is missing, unparsable, or points to another identity (including umask-caused mode differences)   | Conflict     | Fail, leaving directories unchanged                                                                                                                                                                                        |

The basis for judging damaged copies is: directories' own records share identity with this run's validated archives, showing they should have been byte-identical to incoming;
replaced content is exactly what records describe, not "publishing other content". All promote callers hold
`run/update.lock`, so the same server root never repairs concurrently. On POSIX, processes with open files are unaffected by directory renames;
on Windows, renames of occupied directories error and results remain failures. When targets are found created by concurrent publishers after rename (race branches),
only reuse is allowed, without repair. Whether reuse, repair, or failure, unpromoted `incoming` must be cleaned. Publishing new
content by moving existing targets to backups is forbidden; those targets may already have become active releases after another concurrent update completed.

Between the two renames there is no cross-platform atomic directory exchange; the invariant repair guarantees is "after any interruption, reinstalling the same archive can
recover", not "old directories certainly remain in place after failures". When the second step fails and moving back also fails (e.g. Windows antivirus or handle occupation),
`releases/<releaseId>` is missing while `current.json` still points to it, with damaged copies retained in `.damaged-*`: errors must simultaneously carry
both steps' reasons and isolation paths, without swallowing move-back failures and reporting only second-step errors. Processes exiting between the two steps fall into the same state; on reinstall,
targets do not exist and recover through ordinary promote.

Repair can be triggered only by installs of the same archive (Desktop "Reinstall remote service", see
[remote device experience specification](remote-device-connection-ux-spec.md#reinstall-remote-service-rdri-01-2026-10-24)); no integrity validation runs during operation,
and probes do not read release contents. Repair logic takes effect with archives' bootstrap CLIs and can repair only damaged copies of that version and later;
damaged copies of earlier versions recover by upgrading to different versions (new releaseIds do not conflict with old directories).

**Old release reclamation (2026-11-03)**: each generation change adds a complete release (over roughly 300MB extracted) and previously never reclaimed them,
so remote disks grew linearly with versions. After successful `pixcode update`, `releases/` retains only two releases: the release `current.json` points to
and the previous release replaced this time (the reuse target for failure rollback and "switching remotes to old versions"); directories still referenced by `pending.json`
are likewise retained.

- Timing: only when `pixcode update` holds `run/update.lock`, `current.json` has switched, and daemon handoff has converged
  (pointer switched when daemons are offline). Running-task guards, install failures, handoff rollbacks, first installs, and reinstalls of the same
  release (no generation change) do not reclaim.
- Scope: handle only non-hidden directories under `releases/`. `.incoming-*`, `.damaged-*`, and unknown files are untouched. If any retained item cannot
  be parsed as a direct child of `releases/`, skip the entire reclamation.
- Deletion: first rename directories to `.pruning-<releaseId>-<uuid>` in the same directory, then delete recursively. Interruptions leave only hidden directories,
  without same-named half-directories for releaseIds, so later reinstalls of the same release are not misjudged as conflicts. The next reclamation also deletes residual
  `.pruning-*`.
- Failure: reclamation is a finishing action. Single-item failures (e.g. occupied Windows directories) write only warn logs, and updates still return success.

```text
update.lock ─ install ─ switch current ─ handoff convergence ─┬─ failure/rollback/no generation change → no reclamation
                                                     └─ successful generation change → retain {current, previous, pending}
                                                                   other releases/<id> → rename .pruning-* → rm
```

Update rollback must first close out unready new Cores, then restore old pointers and start old releases; timed-out but still-live Cores
must not coexist with rolled-back old Cores:

```text
apply pending
    │
    ▼
new Core ── ready ───────────────────────────────> commit
    │
    ├─ spawn error + close (no exit) ─┐
    └─ timeout / fatal / exit ────────┴─> stop if alive ─> restore current ─> old Core ready
```

`fork()`'s `error`, `exit`, and `close` must converge to the same Core terminal-state entry executing at most once. Spawn errors
are also rollback-capable startup failures and must be consumed by Supervisors into crash budgets, without becoming unhandled events that crash Supervisors;
running ChildProcesses' `error` itself is not equivalent to processes having exited. Stop flows release data-root locks only after observing `exit`/`close`;
if still unclosed after SIGKILL, enter `stop-failed`, retain Core references and locks, and forbid starting replacement Cores.

Stop budgets are uniformly defined by `contracts.ts` constants: 5 seconds of Core graceful-exit grace, then at most 10 more seconds waiting for terminal states after SIGKILL.
SIGKILL can be delayed only by uninterruptible waits; remotes with Rosetta translation plus swap need roughly 3.5–5.4 seconds to reclaim by incident timing, and the old 2-second
budget would misjudge "slow but inevitably ending" exits as `stop-failed`. All callers waiting for Supervisor stops (update
handoffs, old-identity service migrations, uninstalls) share the 20-second limit derived from grace + forced-kill waiting + control socket closure
and must not hardcode times shorter than Supervisor stop flows; `apply-update` client timeouts are likewise derived from three stops and two
ready waits. The limit for `serve --daemon` (including `restart`'s startup segment) waiting for new Supervisors to report ready is derived from the 15-second Core ready
budget plus 10 seconds of Supervisor cold-start margin (process launch, module loading, lock acquisition, startup recovery, control listening) as
25 seconds and must not be shorter than Supervisors' own ready budgets; otherwise busy machines make CLIs report timeouts first while daemons then become ready as usual.
When reusing existing Supervisors, `serve --daemon` returns immediately only when they are already ready; in `starting` it polls under the same limit
control real-time status, returning success with ported status only at ready and failing on timeout. Must not return `starting` with exit 0,
`port:null`, nor judge by status.json: it may be a ready snapshot left by an old Supervisor.
Supervisors reported ready or `starting` by control are always reused, whether OS services or detached fallbacks,
and regardless of current service-manager availability; reuse likewise with running tasks, without errors (2026-10-23). The sole exception is accessible service managers with
old-identity service registrations remaining for the same root: without running tasks, first stop existing Supervisors, then register root-scoped identities;
with running tasks, return errors. The old "stop idle fallbacks then migrate to OS services" is deleted: fallbacks may now be normal outcomes of systemd
load failures, and migration would only stop fallbacks at each reconnection, fail registration again, and relaunch them; with running tasks it would also block connections.
Detached-fallback Supervisors are forked by CLIs, which are their sole owners: on wait failures, first force-kill those children and wait for
`exit` before reporting failure, guaranteeing "failure" means "the Supervisor launched this time is no longer running" (Cores close out themselves via IPC disconnection, and residual locks are taken over as
stale by successors); otherwise late Supervisors contend for locks with subsequent starts such as update rollbacks. In OS service mode service managers
hold Supervisors, and CLIs do not stop them beyond their authority.

When `serve --daemon` fails, it must surface startup-failure facts known to Supervisors (2026-10-22; the 3.16.2 remote timeout ticket had only
`Timed out waiting for Server ready`, and remotes could not find why Cores failed to start):

- When Cores exit, Supervisors append those Cores' previously sent `fatal` summaries after exit codes into `lastExitReason`
  (`core exited code=1 signal=none: <fatal>`, truncated to 500 characters), without exit codes overwriting `fatal`.
- On wait failures (ready timeouts, fallback Supervisor early exits, reused `starting` timeouts), if state written by this startup
  (status.json `updatedAt` later than the pre-startup baseline, or control real-time state on reuse) exists, errors append after the original sentence
  `(state=<state>, last exit: <lastExitReason>)`. Pre-startup old snapshots cannot impersonate this run's causes.
- When this startup wrote no state (the previous item has no details to append), append in order the following facts CLIs already hold, separated by `; ` and placed wholly in
  parentheses after the original sentence; each item comes only from this startup or real-time state, unfindable items are omitted, and with none of the three the original wording is retained (2026-11-03;
  ZCT-2117253090228297728 and ZCT-2117275161536565248: Group A each time had only `Timed out waiting for Server ready`, Group C only
  `exited before ready (code=1)`, with real causes on remotes whose materials were unavailable):
  1. `running supervisor: state=<state>[, last exit: <lastExitReason>]`: at start control reported an existing Supervisor,
     but this run did not reuse it (e.g. `crash-loop-stopped`; see R3-ISSUE-031). This is control real-time state, not an old snapshot.
  2. `supervisor: <message>`: when Supervisors fail before writing their first state (reading current, installation ownership checks, acquiring data-root locks),
     first write error summaries to `run/supervisor-startup-failure.json` (`{pid, version, at, message}`, with `message` truncated to
     300 characters) and then exit; CLIs adopt only records whose `at` is no earlier than this `serve --daemon` start time. Failed instances hold no locks
     and cannot write `status.json`, so independent files are used; those files serve diagnostics only, no state determination reads them, and write failures do not change exit codes.
     Supervisors launched by fallback still start with `stdio: ignore`: connecting their output to CLI pipes would make resident processes
     encounter EPIPE on their next log write after CLIs exit and exit.
  3. `service: <status>`: OS service mode only; query once after wait failures with a 2-second timeout, appending nothing on query failure. For systemd,
     results of `systemctl --user show <unit> --property=ActiveState,SubState,Result,ExecMainStatus,NRestarts`
     (e.g. `ActiveState=failed SubState=failed Result=exit-code ExecMainStatus=1 NRestarts=5`), distinguishing inability to execute,
     termination by signals or OOM, exhausted restart counts, and processes still present but unresponsive; for launchd, `PID` and
     `LastExitStatus` in `launchctl list <label>`. Journals are not read: on many systems current users lack permission to read user-service journals, whose contents are also harder to redact.
- Only error details are added: error first sentences, wait budgets, exit codes, retry and reclamation behavior are all unchanged.
- Error categories do not change with details: CLI `--json` results carry public codes by original first sentences (timeouts `remote-connection-timeout`, early exits
  `remote-connection-unknown`, consistent with Desktop's text-based determination before details were appended), and Desktop `ensureDaemon` preferentially uses those codes.
  Otherwise text in details such as `permission denied` and `ECONNREFUSED` would make connection errors report other categories.

```text
Core ── fatal ──> Supervisor.lastExitReason = <fatal>
Core ── exit ───> Old: lastExitReason = "core exited code=1 signal=none" (fatal overwritten)
                  New: lastExitReason = "core exited code=1 signal=none: <fatal>"
CLI wait failure ──> Old: "Timed out waiting for Server ready"
                New: "Timed out waiting for Server ready (state=crashed, last exit: core exited …: <fatal>)"

No state written this run ──> New: "Timed out waiting for Server ready (running supervisor: state=crash-loop-stopped, last exit: …)"
                    "PixCode Server daemon exited before ready (code=1 signal=none) (supervisor: Another PixCode Server
                     instance is already running)"
                    "Timed out waiting for Server ready (supervisor: …; service: ActiveState=failed … NRestarts=5)"
```

In `stop-failed`, Supervisors retain locks and control sockets until the next `stop` is received. Late `exit`/`close`
only clear Core references (status `pid:null`) without automatically releasing locks. When `serve --daemon` finds existing Supervisors in
`stop-failed` with `pid:null` (no live Cores remain), first send them `stop` and wait for stopped and lock release, then proceed with normal
startup; leftover update transactions are still handled by new Supervisors' startup recovery under existing rules. While `pid` still exists, replacement stops must not be sent or
locks bypassed to start new instances.

```text
Supervisor ── shutdown ──> Core
    │ not exited within 5s
    ├── SIGKILL ──> Core ── ≤10s exit/close ──> continue stop / update
    └── still no terminal state at 10s ──> stop-failed (retain Core references, locks, control)
                             └── late exit ──> pid:null, still stop-failed
serve --daemon ── status ──> stop-failed + pid:null ── stop ──> stopped + release locks ──> normal startup
                          └> stop-failed + pid≠null ──────────────────────────────> retain lock-conflict failure
```

Supervisors' `stop`, `apply-update`, and `confirm-uninstall` share one lifecycle operation gate.
Same-kind idempotent stops may reuse current Promises; other concurrent write operations immediately return retryable `operation-in-progress` without queueing.
Core IPC listeners must bind specific children and generations, discarding all messages from non-current children; on Core termination or generation changes,
clear host, port, startedAt, and runningTaskCount, without letting interrupted tasks continue polluting next-generation guards.

`serve --daemon`'s startup owner is only the OS service. Descriptor commands must point to stable entries under data roots,
`<serverRoot>/bin/pixcode` (`pixcode.cmd` on Windows), with parameters fixedly including `serve --supervisor --service-entry
--server-root <absolute-path>`; registration-time releases' `server-cli.js` absolute paths must not be recorded. After CLIs register and start
services, they wait for existing Supervisors to report ready; service entries cannot register themselves again or fork second Supervisors.
Only OS service entries report `serviceRegistered=true`; detached fallbacks (explicitly skipped service
registration, inaccessible service managers, systemd load-stage failures) must report false. systemd registration executes in order
`systemctl --user daemon-reload`, `enable <descriptor path>`, `start <unit name>`; the first two steps are the load stage and the third
is the startup stage. Registration errors carry failure stages; launchd and Task Scheduler errors carry no stages. On load-stage failures this run started
no units: retain descriptors, do not stop or disable units, and switch to detached fallback; successful outputs carry the optional field
`serviceFallbackReason` (the original registration-failure error), non-`--json` modes write a one-line hint to stderr, and reasons are not written to
`status.json`. On startup-stage failures or stageless errors, retain descriptors and return diagnosable errors without falling back. Under no circumstances may
fallbacks be disguised as registration success. Updates may first have current Supervisors verify candidate Core readiness, but update commands may return success only after old Supervisors
exit, target releases' new Supervisors and Cores are both ready, and runtime identity validation completes.
Handoffs are coordinated by independent target-version CLIs, without bootstrapping inside Supervisor processes holding data-root locks/control sockets;
both OS services and detached fallbacks must pass the same convergence gate. Normal exits caused by `stop` requests must not be automatically
restarted by launchd, but update handoffs explicitly re-execute `serve --daemon` from target immutable releases via coordinating CLIs.

OS service identities must be isolated by canonical server root, using stable root hashes to derive launchd Labels, systemd
unit names, Windows task names, and descriptor filenames. When compatibly cleaning old fixed service ids, uninstall is allowed only when old descriptors'
canonical `--server-root` matches the current root, forbidding mistaken deletion of another root's services.

`--server-root` is an internal global parameter used by service/fallback daemons, whose values must be absolute paths. CLI control
endpoints, status, releases, service descriptors, and uninstall all resolve the same layout from that parameter; Core/Agent
simultaneously obtain corresponding `PIXCODE_DATA_BASE_DIR`. Custom-data-root daemons therefore must not create second copies of
status, locks, Cores, or SQLite in default roots.

POSIX stable entries `bin/pixcode` read `current.json.releaseDir` and execute only releases under `<root>/releases/`;
out-of-bounds cases output `Invalid current PixCode Server release` and exit with 1. That boundary must compare the same path kind as writers:
lifecycle commands converge server roots to canonical (`realpath`) paths before writing `current.json`, and launchers must also
compute roots from physical paths (`cd -P` + `pwd -P`). Remotes invoke entries as `"$HOME/.pixcode/server/bin/pixcode"`, and
`$HOME` may pass through symlinks (e.g. NAS `/var/services/homes -> /volume1/homes`, `/home -> /var/home`);
such aliases must not cause legal releases to be judged out of bounds.

Component incremental assembly first copies from old releases, then deletes old paths declared by all changed or removed components, then extracts new components and
validates new manifests; thus when new manifests remove components such as plugins/tools, old files are not carried into new releases.

R2 prepares at least the following platform assets:

- `darwin-x64`, `darwin-arm64`;
- `linux-x64`, `linux-arm64`;
- `win32-x64`, `win32-arm64`.

## 8. CLI Command Semantics

```bash
pixcode                  # no arguments still enter the TUI
pixcode serve            # foreground Server Core
pixcode serve --daemon   # register and start the daemon
pixcode status
pixcode stop
pixcode stop --wait
pixcode restart
pixcode update
pixcode update --force
pixcode uninstall
```

| Command                                            | Behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `serve`                                            | Runs Supervisor/Core from the current CLI process; does not register OS autostart; exits within bounds after termination signals                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `serve --daemon`                                   | Installs/reuses the current user's service registration and starts or reuses Supervisor/Core                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `status`                                           | Returns registration status, Core status, PIDs, ports, versions, most recent exit reasons, and crash budgets                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `stop`                                             | Requests Supervisors to stop Cores and exit; retains autostart registration. Returns on ack by default; see below for `--wait`                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `restart`                                          | The initiating CLI coordinates whole process-tree restarts (see below); does not check running Tasks or automatically resume interrupted Tasks                                                                                                                                                                                                                                                                                                                                                                                                                |
| `update`                                           | Obtains new releases for the current target from catalogs (or uses existing pending), validates, installs, then applies; online daemons must complete whole Supervisor/Core/Agent process-tree generation changes and runtime identity validation before returning success; catalogs identical to current archives return successful `up-to-date` without continuing to request apply; unconfigured catalogs with no pending return explicit release source errors; with running Tasks, returns actionable guard errors by default without interrupting tasks |
| `update --force`                                   | Explicitly allows interrupting running Tasks before applying releases                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `update --from-archive <path> [--allow-downgrade]` | Validates and applies local archives; when archive versions are lower than `current.json` without `--allow-downgrade`, deletes this run's `pending.json`, fails with `source-server-downgrade-unconfirmed`, and does not switch releases; with that parameter, first writes `downgrade.json` then applies                                                                                                                                                                                                                                                     |
| `uninstall`                                        | Checks running Tasks (refusing and preserving original state when Tasks are running), requires entering `DELETE` twice, stops and removes services, and deletes PixCode data in allowlists                                                                                                                                                                                                                                                                                                                                                                    |

`uninstall` may delete:

- R2 program releases;
- Supervisor/Core runtime records;
- PixCode configuration, caches, and runtime records;
- PixCode-owned state databases and logs.

`uninstall` must not delete:

- Workspace files;
- Git repositories and worktrees;
- Other files under user homes;
- User-explicitly-specified external directories;
- Any paths failing canonical path and allowlist validation.

Initializing server roots must write strict-schema `install.json` ownership markers containing product, schema version,
canonical server roots, and installation ids. `uninstall` allows automatic cleanup only when roots after `realpath` match those markers;
without markers or with mismatched markers it refuses and prompts manual handling. Uninstall deletes only `releases/`, `run/`, `cache/`,
`bin/`, `service/`, `current.json`, `pending.json`, `downgrade.json`, and other allowlist items; `install.json` and user data
are retained together, and in-place reinstalls reuse original installation ids. Unknown files in server roots must also be retained; results'
`preservedPaths` include identity markers and other retained items. On completion, write `uninstalled.json` under retained roots, containing uninstall times
and versions; R2 implements no Controller UI.

### 8.1 `stop --wait` and Whole Process-Tree `restart` (2026-10-20)

Desktop device cards' stop and restart entries execute only these two commands, with all sequencing handled by CLIs; for the product contract see
[Stopping and restarting remote services](../issues/remote-daemon-lifecycle/01-stop-restart-remote-service.md).

- `stop --wait`: after issuing `stop`, wait for data-root lock release and status newer than baseline as `stopped`, reusing update handoff stop waiting and
  the unified 20-second limit. Succeeds immediately when daemons are not running; fails with public error code `source-server-stop-failed` when Supervisors enter `stop-failed`.
  When status is written as `stopped`, locks are not yet released, so status alone cannot determine stop completion.
  - Implementation (2026-10-20): missing or stale locks mean "not running", outputting stopped status (ready snapshots left before Supervisor deaths are not output verbatim);
    when control is unreachable, judge by current status (sharing the same fallback as `stop` without `--wait`): already `stopped` is treated as another stop
    finishing, waiting only for lock release; locks still held without status snapshots (Supervisors starting for the first time) fail with original errors; `stop-failed` newer than baseline appearing during waits
    fails immediately without waiting the full 20 seconds. These rules live in shared stop-wait functions and apply equally to update handoff and `serve --daemon` stop steps.
- `restart`: like update handoff, coordinated by the initiating CLI process without bootstrapping inside lock-holding Supervisor processes. When daemons are running, first
  stop existing Supervisors via `stop --wait`, skipping when not running; then execute `serve --daemon` with current releases and wait for ready.
- `restart` retains original startup methods: OS services remain hosted by service managers; WSL and Docker with service-registration-skip environment variables set continue with
  detached fallback, and callers must pass that variable as with `serve --daemon`.
- `restart` can recover from `crash-loop-stopped`, `stop-failed` with `pid:null`, and states where Supervisors are dead but locks or control sockets remain;
  new Supervisors reset crash budgets.
- Control request timeouts return public error code `source-server-control-unresponsive`, and CLIs do not force-kill Supervisors.
- Success outputs final ServerStatus JSON; failures retain `{ok:false,error,code?,retryable?}`.
- Supervisor control protocols no longer provide Core-only `restart`; standalone Core generation changes remain only inside `apply-update`.
  - Implementation (2026-10-21): `restart` first calls shared stop-wait functions in the initiating CLI process, then executes the same startup logic as `serve --daemon`
    and outputs new ready ServerStatus; desktops execute through stable launchers, and those processes are current releases.
    Startup methods are determined only by caller environment variables and service-manager probing, consistent with `serve --daemon`. Control requests carrying `restart` return
    `invalid-request` as illegal requests.
  - `restart` takes `run/update.lock` (confirmed 2026-10-21), mutually exclusive with `update`, `uninstall`, and other `restart`s: when locks are occupied,
    it does not wait or stop existing services and fails directly; output retains `uninstall`'s lock-conflict result `{ok:false,error:"A PixCode Server update is
already running"}`, without public error codes. Locks are held throughout stop waits and startup ready waits and released when commands end. Desktop Host per-device
    mutual exclusion is unchanged, and CLI locks cover concurrent scenarios across multiple computers or terminals.

```text
pixcode restart (coordinating CLI)
  ├─ take run/update.lock ── already occupied by update / uninstall / restart ──> fail directly without stopping existing services
  ├─ status ── ready / starting / crash-loop-stopped / stop-failed+pid:null ──> stop ──> wait for lock release + stopped
  │         └─ not running or Supervisor dead (residual locks reclaimed as stale) ─────────────────> skip stopping
  │         └─ stop-failed+pid≠null ──> stop still unclosed ──> source-server-stop-failed, do not start new instances
  ├─ serve --daemon (current release, retaining service / fallback methods) ──> wait for ready
  └─ output new ServerStatus
control unresponsive ──> source-server-control-unresponsive (no kill)
```

## 9. Data, State, and Invariants

```text
OS Service Manager
└── Supervisor lifecycle state
    ├── release / PID / port / registration
    ├── crash budget / backoff
    └── update / uninstall operation

Server Core
└── authoritative business state
    ├── workspace / task / session
    ├── command queue / stream
    └── Agent runtime lifecycle

Workspace / Repo / User files
└── user-owned state; R2 is not responsible for deletion
```

Must be maintained:

- Single-instance key = current OS user + data root;
- Stale lock reclamation must first atomically claim by ownership token to isolation paths; releases may delete only tokens still their own, forbidding direct deletion of current paths based on one stale PID judgment;
- Lock-holder liveness is judged by process identity, not PID alone (2026-10-21). After container, WSL distribution, or whole-machine restarts, processes all disappear but lock files remain on disk;
  PIDs are reallocated from small numbers, and identical startup orders let new Supervisors obtain old PIDs recorded in locks; PID-only judgment would judge residual locks alive,
  with startup permanently reporting `Another PixCode Server instance is already running`. Container restarts do not change kernels and `boot_id` is unchanged, so boot identifiers alone are insufficient.
  Locks record `processIdentity`, and lock-holding processes count as alive only with matching identities:

  | Lock record                                                                                      | Determination                                                                                                                                                             |
  | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | PID equals this process                                                                          | This process currently holds that `ownerToken` → active; otherwise stale (locks left by same-PID processes before restarts)                                               |
  | Has `processIdentity`                                                                            | Read that PID's current process identity: process nonexistent, exited-unreaped, or different identity → stale; same identity → active; identity unreadable → judge by PID |
  | No `processIdentity` (written by old versions, or lock-writing platforms cannot read identities) | Judge by PID                                                                                                                                                              |
  | Judge by PID                                                                                     | On Linux, exited-unreaped processes → stale; otherwise `kill(pid, 0)` success → active; ESRCH, EPERM, and other failures → stale                                          |
  - Exited-unreaped processes (zombies) do not count as alive (2026-11-03, ZCT-2117275161536565248). Docker containers' PID 1 is often
    programs like `sleep infinity` that do not reap child processes: after abnormal Supervisor and Core deaths, both become zombies under PID 1,
    with `/proc/<pid>/stat` still present, starttime unchanged, and `kill(pid, 0)` succeeding; old determinations treated zombies as lock holders, and new Supervisors
    reported `Another PixCode Server instance is already running` and exited 1 every time, leaving devices unable to connect before container restarts. Zombies have released
    all fds, ports, and memory and cannot still hold locks. Linux judges by `/proc/<pid>/stat` status fields: `Z` (zombie) and `X` (dead)
    count as nonexistent processes; this applies to locks with and without identities. Node main-thread exit means process end, so Supervisors never exhibit "main thread exited,
    other threads still running" states. Probes still use only `kill -0` to judge Core PIDs in snapshots; zombie Cores cause one extra failed handshake,
    then execute `serve --daemon` under existing fallbacks for new Supervisors to take over locks.
  - Process identities: on Linux, `/proc/sys/kernel/random/boot_id` plus `/proc/<pid>/stat` starttime (clock ticks since kernel boot);
    on macOS, start times from `LC_ALL=C TZ=UTC ps -o lstart= -p <pid>`; other platforms cannot read identities and judge by PID.
    `ps` formats start times by calling processes' timezones, so `TZ=UTC` must be fixed (2026-10-22). Otherwise identical processes have different identities across timezones:
    SSH processes with shell-set `TZ` versus launchd-launched Supervisors, or before/after system timezone changes, would judge live lock holders stale and take them over.
  - EPERM counts as stale: lock files are `0600`, `run/` directories `0700`, and Supervisors do not switch users. Readable locks show lock writers are current users,
    while PIDs belonging to other users can only mean PID reuse. Locks truly held by other users are unreadable to current users and take `unreadable`, not EPERM.
  - Upgrade compatibility: locks written by old Supervisors have no identity fields; while same-user processes live, `kill(pid, 0)` succeeds and they still count as active, without preemption by new versions.

- Running Supervisors write `status.json` only while still holding locks (2026-10-26, ZCT-2112854001415753728). During daemon operation,
  after server roots are deleted, moved, or replaced, old Supervisors' locks, control sockets, and Core-written `ingress-token`s disappear with old directories;
  old implementations still wrote ready and old ports by path into new roots, with probes and `serve --daemon` treating them as new roots' daemons, then failing token reads.
  OS service units remain active, `start` launches no new instances, and every reconnection fails.
  - Before each `status.json` write, read locks at paths. Missing lock files or content not this instance's `ownerToken` means server roots are judged lost;
    read errors (permissions, I/O) cannot determine and are handled as still held.
  - After losing server roots, no longer write `status.json`; stop Cores (running tasks end accordingly), then end processes. Do not take normal stop:
    closing control servers and releasing locks both clean by path, and sockets and locks at paths may already belong to new owners.
  - Exit codes are distinguished by locks at paths:
    - Lock files nonexistent (roots deleted, moved, or replaced, with no new owners yet): exit code 1, handed to service managers. systemd `Restart=on-failure` and
      launchd `KeepAlive.SuccessfulExit=false` relaunch by new roots' `bin/pixcode`; when `bin/pixcode` is absent, service managers rate-limit.
      Detached fallbacks are launched by the next `serve --daemon`.
    - Locks already belong to other owners (content not this instance's `ownerToken`): exit code 0. New owners are already running, and service managers do not restart these instances
      (2026-10-26). When multiple hosts share homes, both sides judge each other's live locks stale and take over (the specification does not support shared homes; see
      [Issue 04](../issues/remote-startup-failures-3-16/04-shared-home-across-hosts.md)); exiting with 1 would make both sides' service managers
      restart in turns and take over from each other, stopping Cores every 10–20 seconds. Exiting with 0 leaves only the last-started side, without automatic cycling.
  - Applies only to Supervisors started by fixed releases; already-running old-version Supervisors do not exit on their own.

  ```text
  root deleted/replaced or lock taken over ─> Core's next heartbeat ─> Supervisor reads locks before writing snapshots
                                                       ├─ still its own ──> write status.json as usual
                                                       ├─ lock nonexistent ──> do not write; stop Core; exit 1
                                                       │     ├─ OS service: service managers restart by new roots' bin/pixcode
                                                       │     └─ detached: launched by the next serve --daemon
                                                       └─ owner changed ─> do not write; stop Core; exit 0 (new owners already running, no restart)
  ```

- Workspace isolation uses `workspaceKey = workspaceIdentity?.trim() || workspacePath`;
- Path execution continues to use `workspacePath`;
- Remote identities must not use `workspacePath` alone;
- Supervisors create no second CommandInbox or Task queue;
- Desktop `continuous` does not splice Web `replayable` recovery messages;
- Mobile `replayable` does not bypass gap/snapshot recovery;
- Core crashes, updates, and uninstalls do not automatically resume interrupted inputs;
- Main, relays, and future Transports do not sink business state;
- Production logs use `createServiceLogger`, high-frequency heartbeat/RPC details use debug, and secrets are not recorded.

## 10. Implementation Order

1. Retain this document as the R2 spec and supplement the [R2 lifecycle test plan](./r2-server-cli-and-daemon-test-plan.md); cases involving conversation/session first update the case catalog and coverage matrix.
2. Build CLI, IPC, runtime layouts, and contract schemas in `packages/pixcode-server-cli`, writing tests first.
3. Implement single-instance locks, status files, canonical paths, and allowlist validation.
4. Implement new Server Core entries, integrate `standalone-server` services, and provide HTTP/WS ingress.
5. Implement Supervisors, Core private child IPC, crash budgets, and running-task guards.
6. Implement macOS launchd, Linux systemd --user, and Windows Task Scheduler adapters.
7. Implement Server CLI command routing, TUI/existing CLI lazy delegation, `--json`, and confirmation flows.
8. Implement staging for six-platform Node runtimes, node-pty, native search tools, and official plugins; do not change `packages/server` build entries.
9. Implement ReleaseCatalog/Downloader/Installer, component content-addressed caches, atomic current/pending switching, and failure rollback.
10. Complete real OS service manager adapters, online download contract tests, Windows contract tests, and R1 Host RPC compatibility.
11. Execute `pnpm typecheck`, `pnpm lint`, new-package tests, and conversation coverage audits.

## 11. Acceptance Cases

| Case      | Acceptance goal                                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------------------------------- |
| R2-CLI-01 | No arguments do not load Server Cores and still enter the TUI                                                             |
| R2-CLI-02 | Foreground `serve` starts Cores, listens on loopback dynamic ports, and completes ready                                   |
| R2-CLI-03 | `serve --daemon` registers platform services and starts Supervisors                                                       |
| R2-CLI-04 | Repeated starts reuse current instances without producing second Cores                                                    |
| R2-CLI-05 | `status`, `stop`, and `restart` states converge and are idempotent                                                        |
| R2-CLI-06 | Core crashes back off at 1/2/4/8/16 seconds and circuit-break beyond budgets                                              |
| R2-CLI-07 | Running Tasks are interrupted after Core crashes, without automatic resumption                                            |
| R2-CLI-08 | Without running Tasks, update atomically switches releases and completes ready                                            |
| R2-CLI-09 | With running Tasks, update returns guard errors by default without interrupting tasks; only `--force` allows interruption |
| R2-CLI-10 | Uninstall double `DELETE` confirmation and service-registration removal                                                   |
| R2-CLI-11 | Uninstall preserves Workspaces, Repos, and user files                                                                     |
| R2-CLI-12 | HTTP/WS ingress passes server-info, Web replayable, and Host continuous contract tests                                    |
| R2-CLI-13 | Different data roots are isolated from each other, and single-instance locks do not harm other roots                      |
| R2-CLI-14 | macOS/Linux/Windows service descriptors and Node runtimes can start                                                       |
| R2-CLI-15 | Cores with no messages for 6 heartbeat cycles are SIGKILLed and restarted as crashes, without false kills                 |

## 12. Release and Rollback

R2 verifies only in internal environments and does not change Desktop's current production remote connections. Before release, all of the following must hold simultaneously:

- Installation, startup, stopping, restarting, and uninstallation succeed;
- Single-instance and crash-loop behavior is stable;
- Node runtimes and native dependencies pass the three-platform matrix;
- R1 Host RPC boundaries pass contract tests;
- No mistaken deletion of Workspace/Repo/user files;
- Logs do not leak secrets;
- `pnpm typecheck` and `pnpm lint` pass.

On failure, roll back only current Server CLI releases or Desktop versions, without destructive database migrations and without switching or fixing existing `packages/server` remote chains.
