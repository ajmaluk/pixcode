# Current PixCode Agent and App Integration

Updated: 2026-09-04

The PixCode App only starts the PixCode Agent (`pixcode app-server --stdio` from `apps/pixcode-cli`). The retired multi-Agent
process manager, third-party runtime installer, proxy traffic, and UI agent switch are not part of the current product path.

## Process and Service Boundaries

```text
Renderer / Web UI
  -> hooks / IServiceAccessor
  -> IPixCodeAgentService (V4 command/topic)
     IPixCodeSessionService (remaining lifecycle/workspace config facade)
     IPixCodeTaskService (list organization state, compatibility queries and remote wrapper)
  -> window-scoped Local Host Process
  -> PixCodeAgentProcessManager
  -> workspaceKey-scoped pixcode app-server --stdio
```

- The UI does not manage child processes, does not parse stdio frames, and does not directly call service concrete implementations.
- Each BrowserWindow has one Local Host; multiple local workspaces in the same window share that process through workspaceKey service scopes,
  without starting a separate Local Host for each workspace.
- Remote workspaces additionally create or reuse a window/target-scoped Remote Host. The Remote Host and the window Local Host are different processes,
  responsible for connecting to the corresponding SSH/WSL/Docker/Server environment; broadcast is still provided by desktop local services.
- Agent processes are isolated by `workspaceKey = workspaceIdentity?.trim() || workspacePath` and single-flight concurrent starts.
- Mobile `/remote` attaches to the desktop window's existing local/remote host and CLI, without creating a mobile-side Agent runtime.
- main/relay is only responsible for windows, pairing, authentication, heartbeats, and frame/app payload forwarding, and does not store conversation state.

## State Ownership

| State                                                                                           | Authority                                                                                                                                   |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| transcript, turn/row, phase, actions, queue, interaction, goal, background work, session config | CLI V4 projection/runtime                                                                                                                   |
| Provider Config, Registry and credentials                                                       | Current Environment; Host/Worker builds from that Environment's Config/Credential Source, without distributing Registry across Environments |
| pin/archive/group/unread, list search compatibility metadata                                    | host tasks-index                                                                                                                            |
| draft, scroll, focus, panel, optimistic pending overlay                                         | renderer/web local                                                                                                                          |

`pixcodeSessionStore` still carries the workspace shell, task list cache, unread/optimistic organization state, and some compatibility service projections, but no longer
owns the V4 conversation transcript or bound session config. The UI conversation read path is
`ConversationProjectionStore` / `SessionDataLayer`, and the list liveness read path is sessions-index.

## Protocol

stdio uses LF-separated NDJSON, with schema located at `packages/shared/src/pixcode-protocol-v4/`. The Host's
`pixcodeProtocolClient` and `pixcodeStdioTransport` are responsible for requests, notifications, and runtime generations; high-frequency raw frame/chunk logs must
use the service logger's `debug`.

Main paths:

- Read: `conversation/<sessionId>`, `sessions-index/<workspaceId>`,
  `workspace-config/<workspaceId>` topics;
- Write: V4 command envelope + command ACK/query;
- Recovery: desktop continuous and mobile replayable use independent subscription ownership and delivery kinds,
  ultimately converging to the same snapshot;
- The old `session/*` schema is only allowed to maintain remaining compatibility facades and cannot take on new conversation features.

See [PixCode Protocol](./pixcode-protocol.md) for details.

## Provider Readiness and Startup

Provider readiness only gates write paths that change session/workspace or execute models. The Service checks that the current Environment
Registry has at least one runnable Provider/Model and required access materials; the check only validates this Environment's structure and does no network probing. When not satisfied, write paths return a stable
`provider_not_ready`, do not create draft sessions, and the draft UI shows the existing model configuration missing entry.

The read-only control plane does not depend on models: `sessions-index`, existing `conversation/<sessionId>` and its resync/unsubscribe can start on demand and
reuse the workspace CLI, so that when there is no model or credential migration fails, the task list can still be shown and history read. After read-only startup, subsequent
`createSession` / commands must still pass through the readiness gate again; an active client cannot become a bypass condition. This fix adds no protocol fields,
and does not change desktop continuous, mobile replayable, connection ownership, or workspace identity boundaries.

`provider_not_ready` is a normal waiting state for new users who have not completed configuration, not a sessions-index subscription fault. When the Registry becomes ready,
the Agent Service reuses the Worker already started by read-only subscription, or starts it once by workspaceKey if not yet started; the Worker rebuilds the Registry from the current
Environment's Config Source; topic
subscriptions do not need to wait for model configuration, and must not require the user to restart the App.

All topic retry reasons must use bounded enumerations; concatenating the previous round's log reason into the next round is prohibited. Non-readiness persistent faults may retain
automatic recovery, but production `warn` for the same error is at most once per minute; after a subscription is successfully established, clear that topic's backoff and rate-limit state, so subsequent
new faults can still immediately leave a first diagnostic log.

When the Registry later becomes ready, the Service enables model execution capability for registered workspaces once by workspaceKey.
When configuration subsequently becomes invalid, update the current Environment Registry, but do not proactively kill already-running processes. Read-only subscriptions for remote workspaces still start the target CLI along the existing desktop
shared-host attachment; mobile `/remote` must not start a separate Agent/runtime because of this.

Draft models are not "all decided by Agent defaults": V4 drafts read the workspace catalog and the global last selection under that workspace,
and establish CLI session initial values through preheated `createSession.config` / CAS. Existing sessions always follow snapshot config.

## Startup Workspace Unavailable

Desktop startup only uses the last active local workspace to decide whether the UI enters read-only recovery. When the path is missing, is not a directory, or is inaccessible:

- Still restore the original workspace tab, tasks-index, and historical sessions;
- Mark as `unavailable-local-directory` within the renderer lifecycle, without writing back to settings and without polling during runtime;
- Allow read-only browsing, searching, copying, switching/closing workspaces, and settings;
- Prohibit entries that would modify session/workspace, such as send, retry, fork, compact, list mutation, attachments, file tree, Git, and terminal;
- The local desktop recovery chain always ensures the app-managed conversation backing workspace exists, and uses it as the local Host's
  Agent spawn fallback; any restored local workspace (including non-active historical workspaces) degrades to that directory only when its own cwd
  is unavailable, while protocol workspacePath/identity retain original values.

Remote workspaces and non-active local workspaces do not participate in startup UI availability determination. Non-active historical workspaces, when
tasks-index establishes background subscriptions, have their real cwd dynamically checked by Agent spawn preflight; missing directories must not cause Helper `ENOENT`
or continuous restarts. If the active path recovers during runtime, it remains read-only, and is re-determined on next startup.

## Remote Resources and Packaging

Current default remote deployment/desktop packaging retains only the PixCode Agent and necessary tools/runtime (e.g., Node, node-pty, ripgrep, and per-platform
search runtime). Historical `resourcePackages.selectedPackageIds` is only read compatibly and cannot trim currently required resources. Build scripts,
signing, and Windows resource lock checks must not bring locally residual retired third-party runtimes back into artifacts.

- `@pixcode/desktop`'s `prepare:glm` is retained only as a manual fallback for downloading the old native Agent; default local packaging prepares `pixcode.cjs` through
  `prepare:agent-bundle`. `prepare:native-search` downloads `bfs`, `ugrep`, `ripgrep`
  precompiled archives by target platform; the old `prepare:rg` is no longer exposed as an independently maintained entry.
- `pnpm dev:desktop` local runtime self-check only fills in the current platform's native-search toolset and required platform helpers:
  the macOS/Linux toolset is `bfs`, `ugrep`, `ripgrep`, and Windows x64/arm64 is `ugrep`, `ripgrep`; the self-check no longer
  checks or downloads `glm/pixcode-agent`. The development Agent is built by `dev-desktop-env.mjs` calling
  `build-desktop-agent-cli.mjs` after `pre-dev`, preferring the workspace's `dist/pixcode.cjs` at runtime.
- Desktop installers carry `resources/glm/pixcode.cjs`, `resources/tools/ugrep`, and `resources/tools/ripgrep`;
  macOS/Linux additionally carry `resources/tools/bfs`.

The Agent runtime version source of truth is `packages/shared/src/pixcode-agent-runtime.ts`. Local development, desktop build, remote
manifest, and download logic should jointly read it, no longer inferring from old provider runtime inventories.

## Current Entries

- `packages/services/src/pixcode-agent/pixcodeAgentService.ts`
- `packages/services/src/pixcode-agent/pixcodeAgentProcessManager.ts`
- `packages/services/src/pixcode-agent/pixcodeProtocolClient.ts`
- `packages/services/src/pixcode-agent/pixcodeStdioTransport.ts`
- `packages/services/src/pixcode-agent/pixcodeAgentConnectionScope.ts`
- `packages/ui/src/v4/V4ConversationContext.tsx`
- `packages/ui/src/v4/SessionPane.tsx`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-entrypoint.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/v4-gateway.ts`
