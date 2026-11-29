# SSH Remote Workspace State Authority Boundary

> Current-facts document. The old Desktop Provider Registry snapshot distribution scheme has been retired; historical schemes and incident trails are retained only in working-memory, old plans/specs, and incident reviews.

## Core Conclusion

Desktop-attached SSH/Docker/WSL describes only a connection and operation relationship; it does not mean the Desktop Environment extends to the remote side. The Remote Environment to which the executing Agent belongs owns Provider Config, account facts, Credential Store, Registry, and ModelFactory.

```text
Desktop Environment                     Remote Environment
===================                     ==================
Desktop app-global settings             Remote PixCode Built-in Config
Desktop OAuth / UI state                Remote Personal Provider Config
Local Provider Runtime                  Remote Account Provider Config
Local Registry                          Remote Credential Store
                                        Remote Registry
        |                                     |
        | remote settings/selection/task RPC  |
        +------------------------------------>|
                                              v
                                      Remote ModelFactory
                                              |
                                              v
                                      Remote model request
```

Desktop does not inject the following into the Remote Worker:

- A complete Provider Registry or its serialized snapshot;
- Runtime Models or Provider/Model static configuration snapshots;
- Desktop Account Provider Config;
- Desktop API Keys, JWTs, Team Runtime Keys, or dynamic request Headers.

The old `workspace/updateProviderRegistry`, `PixCodeProviderRegistrySnapshot`, and `remoteWorkspaceProviderSync` no longer belong to the production protocol or runtime path.

## State Ownership

| State                                         | Authority location           | How Desktop-attached remote reads it                    |
| --------------------------------------------- | ---------------------------- | ------------------------------------------------------- |
| Workspace files, Git, Terminal                | Remote Environment           | Remote Service                                          |
| Task, Session, Agent execution                | Remote Environment           | Remote Service                                          |
| Provider Settings View (remote runtime)       | Remote Environment           | Remote `provider-settings` Facade                       |
| Desktop model configuration page (app-global) | Desktop Environment          | Local `IProviderSettingsService`                        |
| Model Selection View (remote runtime)         | Remote Environment           | Remote `model-selection` Facade                         |
| Provider Config / Registry                    | Remote Environment           | Registry objects or snapshots do not cross Environments |
| Provider Credential / Request Auth            | Remote Environment           | Not injected from the Desktop Credential Store          |
| Desktop theme, windows, and local UI state    | Desktop Environment          | Local Service                                           |
| Desktop continuous / Mobile replayable        | Each existing delivery owner | Unaffected by Provider boundary changes                 |

The remote workspace ServiceCollection facing the Renderer may mix local UI Services with remote business Services, but the mixing is only a Facade assembly method and does not change the fact ownership in the table above. A remote workspace's runtime, Session, and model execution must still use the target Environment's Provider Settings and Model Selection; app-global model configuration editing on the Desktop settings page is an explicit exception, reading and writing only the Desktop Local Environment, without implicitly routing edit actions to the remote side.

## Synchronization Within an Environment

The Host and Core Worker of the same Environment each hold a Registry instance and share that Environment's configuration facts:

```text
Environment Provider Sources
├─ PixCode Built-in Config
├─ Personal Provider Config
└─ Account Provider Config
          |
          +-------------------+
          |                   |
          v                   v
     Host Registry       Worker Registry
          |                   |
     Settings/View       ModelFactory/Execution
```

The Host may send its own Environment's secret-free Account Overlay to its own Core Worker via `provider/updateAccountConfig`. That protocol carries only `revision + basedOnPixCodeBuiltinRevision + ProviderConfigMap`, not API Keys, JWTs, or dynamic Headers. It is an inter-process consistency mechanism, not Desktop-to-remote Provider synchronization.

Both Host and Worker Registries rebuild themselves after Source changes; Registry Views are not shared across processes. Already-created Active Models keep the facts frozen at creation time; a new View affects only subsequently created Models.

## Startup and Recovery

```text
Remote Host starts
      |
      v
Read Remote Built-in / Personal / Account Sources
      |
      v
Remote Host Registry ready
      |
      +--> Expose Provider Settings / Model Selection
      |
      v
Remote Worker starts and reads the same Environment's Sources
      |
      v
Remote Worker Registry ready -> create Session / Model
```

When the remote Provider Runtime is not ready, callers wait on the target Environment's own ready barrier. A Desktop Registry snapshot must not be used as bootstrap, fallback, or retry material. Remote reconnection and Worker generation changes rebuild only the remote side's own Runtime and do not trigger local Registry replay.

When the connection drops, the RPC client must still reject all pending requests and clean up the old generation; this is a general transport lifecycle invariant, unrelated to the retired Provider synchronization feature.

## Configuration and Credential Provisioning

Copying configuration or credentials to another Environment is a standalone Provisioning product capability and does not belong to remote workspace runtime attachment; for the current implementation and scope, see `docs/remote/provider-provisioning.md`:

```text
Source Environment Config / Credential
                 |
                 | explicit provisioning
                 v
Target Environment Config / Credential Store
                 |
                 v
Target Sources publish change
                 |
                 v
Target Registry rebuilds itself
```

Provisioning must first write to the target Environment's formal Store, after which the target Registry rebuilds itself. It cannot directly construct a Registry, Model, or Runtime Header, nor can it become an online dependency of every model request. Remote settings editing and remote login should likewise call the target Environment's formal Service, rather than treating the Desktop Credential Store as the remote authentication source. Current synchronization is explicit Local → Remote; current Provisioning triggers automatically after a local allowlist credential is saved or deleted successfully, and the next successful synchronization revokes same-named remote allowlist credentials under replace semantics, while non-allowlist credentials remain unchanged. During offline periods or synchronization failures, local deletion feedback cannot be taken as proof that the remote side has revoked anything; see the current Provisioning specification above for details.

## Invariants

- `workspaceIdentity` denotes identity isolation; `workspacePath` is used only for file and command execution.
- Desktop remote attachment does not create a second Agent Runtime or a second accepted-input queue.
- Desktop `desktop-continuous` does not splice in mobile replayable recovery messages; mobile `web-remote-replayable` does not bypass gap/snapshot recovery.
- Provider/Model static facts come only from the target Environment's Config and Registry.
- Dynamic request credentials do not enter Account Provider Config, Registry Views, or Session persistence.
- The retired complete Registry writer provides no compatibility fallback.

## Related Current Designs

- `docs/working-memory/provider-refactor/design/environment/environment.md`
- `docs/working-memory/provider-refactor/design/registry/runtime.md`
- `docs/working-memory/provider-refactor/design/registry/configuration.md`
- `docs/remote/pixcode-agent-remote-deployment.md`
- `docs/web-remote-control/web-remote-control-architecture.md`

## Settings Page Application Configuration Ownership (2026-09-16 Fix A2)

Activating a remote workspace changes only workspace services, not the owner of Desktop settings. The settings page must load and save separately by consumer:

| Setting                                                                           | Read/write owner                                     | Reason                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chromium hardware acceleration, Windows tray, built-in browser certificate policy | base Local Host                                      | Desktop Main reads only local bootstrap configuration at startup                                                                                                                                                                                                                                                                                                                                                                                               |
| Data storage directory                                                            | base Local Host                                      | The native picker returns a local path; copying and the bootstrap pointer must be on the same machine                                                                                                                                                                                                                                                                                                                                                          |
| Integrated terminal Shell selection                                               | base Local Host                                      | Candidates are enumerated by the local systemService; a local shell path cannot be written to Source                                                                                                                                                                                                                                                                                                                                                           |
| HTTP proxy, No Proxy, custom CA path                                              | base Local Host                                      | Startup configuration for the desktop rendering layer, built-in browser, and local subprocesses; does not implicitly configure another Environment                                                                                                                                                                                                                                                                                                             |
| Terminal Profile inheritance, terminal font                                       | Current workspace Environment                        | Read by the target terminalService when creating a PTY                                                                                                                                                                                                                                                                                                                                                                                                         |
| Task auto-archive switch and days                                                 | Current workspace Environment                        | Executed by the target taskService holding the tasks                                                                                                                                                                                                                                                                                                                                                                                                           |
| Workspace memory switch                                                           | Device selected on the memory page                   | Local reads/writes go to base Local Host, remote reads/writes go to the source-settings attachment; affects only newly created root Runtimes and does not synchronize switches on both ends. See [Memory Settings](remote/memory-settings.md)                                                                                                                                                                                                                  |
| Skills/MCP/Plugins/Commands/Hooks/Subagents                                       | Device selected in the Scope menu (`settings-scope`) | The menu is grouped by device: local "User" → base Local Host; remote device "User" → that device's source-settings attachment (no need to open a project); project → resolved by that project's own configuration-specific service. By default, "User" on the device hosting the current workspace is selected; if the selected device is offline, fail-closed with no fallback to local. See [Data Sync](remote/data-sync.md) "Scope menu grouped by device" |

```text
Desktop settings page (can be opened in a remote tab)
  ├─ App settings read/save ──> base Local Host ──> local setting.json ──> Main cold start
  └─ Runtime settings read/save ──> workspace Source ──> Source setting.json ──> target service
native picker ── local directory ──> Local Host.updateDataBaseDir ──> save pointer after local copy succeeds
```

- The fix's first misconnection point is SettingsPage; do not modify the remote ServiceCollection or switch the settings page Provider wholesale.
- Local and Source loading are independent of each other; after unmounting or target switching, ignore stale read results to prevent an old Source from overwriting the new page.
- Write/copy failures continue to propagate to existing feedback, without updating success state, falling back to the other end, or adding retries.
- Do not automatically migrate or delete fields previously written to Source in error: a field name alone cannot determine whether it was intentional remote user configuration.
- Desktop local flows reuse the same base service. Web/mobile keep existing base services and platform visibility; do not create new Hosts, connections, or Agents, and do not modify continuous/replayable, queue, snapshot, or login state.
- Verification: real SettingsPage callbacks with separated local/remote doubles; an SSH single-case verification of local saving, Source not being polluted, Source auto-archive comparison, native directory migration, and Electron cold restart. Windows Shell/tray are supplemented by contract tests and cannot be equated with real Windows device verification.
