# Extension Host

> Status: P1 and P2 are implemented. P1: stage 2a (process infrastructure, contribution table, two slots, reload), 2b (six capabilities, data pump, Renderer reporting, extension views), 2c (example plugin context-inspector, §11). P2: P2a (static declarations moved to the Window Host, top-level manifest `slots`, three API fixes in §16.11), P2b (view facade split, `nav.primary`, `file.viewer`), P2c (`composer.mention`), P2d (plugin settings and the `settings.*` capabilities), P2e (log console). P3 is implemented (§17): P3a (authorization skeleton and facade reads, step 1 of §17.10), P3b (read connections and activation confirmation after store installation, step 2), P3c-1 (eight write actions, source identification, write auditing) and P3c-2 (plugin projects, step 3), P3d (type package `@pixcode-dev/plugin-api`, step 4); the P4 host capabilities H1–H12 (§18.1) are implemented, H13 will not be done; the example plugin Jarvis (§18.3, steps 1–8 for Jarvis in §18.4) is implemented; the GitLab plugin itself (steps 4–9 for GitLab in §18.4) and the developer documentation are not done; P5 lists only key points, and the corresponding sections will be completed before work begins.
> Baseline: staging `2015563fc3`. Code locations in this document were checked against that baseline.

## 1. Background and Goals

Today, a plugin can only run inside a session: the MCP server of an MCP App plugin is started by the CLI inside a session, and its pages must be attached to a session. A plugin cannot display data when there is no session, nor can it keep code running persistently.

This design adds an **Extension** to plugins: a plugin can carry a piece of runtime code that runs in the single app-wide Extension Host process. An extension provides data to **slots** reserved by the shell, can open its own **Extension Views**, and calls App features through **capabilities**.

| Requirement                                                                       | Section in this document | Phase |
| --------------------------------------------------------------------------------- | ------------------------ | ----- |
| A Single Extension Host process, VS Code-style registration, static slots         | §3–§8                    | P1    |
| B context-inspector: TPS and context composition                                  | §9–§11                   | P1    |
| C Plugin entry points: main navigation, file viewer, `@` entries, plugin settings | §14                      | P2    |
| D Plugin log console                                                              | §14                      | P2    |
| E Plugins operating sessions                                                      | §3.5, §14                | P3    |
| F Exposing other capabilities                                                     | §3.5, §14                | P5    |
| G Type package `@pixcode-dev/plugin-api`                                          | §7.4, §14                | P3    |
| H Developer documentation                                                         | §14                      | P4    |
| I Example plugins Jarvis and GitLab                                               | §14                      | P4    |

Terminology:

- **Plugin**: the installation unit, with one `plugin.json`.
- **Extension**: the component declared by the `extension` key in the plugin manifest. A plugin has at most one extension.
- **Slot**: an interface position reserved by the shell. An extension only provides data; styling is decided by shell components.
- **Extension View**: a page provided by an extension, displayed as a sidebar tab and independent of any session.
- **Capability**: an App feature that an extension can call. The capability table (§7.2) lists all capabilities; anything not in the table does not exist.

## 2. What Not to Do

- Do not isolate processes per plugin. All extensions run in one process (user decision). See §7.3 for the consequences.
- Do not support multiple windows. The product has only one window, and the Extension Host process connects to only one Window Host (user decision).
- The CLI does not connect to the Extension Host process. CLI data that an extension needs is relayed by the Window Host (user decision).
- The Renderer does not connect to the Extension Host process. The Renderer accesses extensions only through Window Host services.
- Business services do not know that plugins exist. All plugin access to the App goes only through the Window Host's `extensions-service` (§3.5).
- Do not support running extension code for plugins in remote workspaces. The Extension Host process is local, while plugin packages for remote workspaces are on the remote host.
- Extensions have no workspace level. Enabling at the workspace level does not activate extension code (see §13).
- Slots do not accept HTML, SVG, or styles provided by plugins. To draw freely, use an Extension View.
- Web and mobile remote control do not display slots and have no Extension Views.

## 3. Process Topology and Data Ownership

### 3.1 Processes

```text
Electron Main
 ├── Window Host            utilityProcess, one per window (the product has only one window)──stdio──► CLI agent
 ├── cron scheduler         utilityProcess, one for the whole App (existing)
 └── Extension Host         utilityProcess, one for the whole App (new)
```

Facts:

- Main only manages windows, processes, broadcast relaying, logs, and remote-control scheduling; it holds no business state (`docs/agents/runtime-boundaries.md`, "Process Ownership"). Business services all live in the Window Host.
- Main uses `utilityProcess.fork` to start the Window Host (`packages/desktop/src/main/desktopHostProcess.ts:267`), keyed by webContents id (`desktopWindowLifecycle.ts:145,218`).
- The cron scheduler is the only existing app-level resident utilityProcess (`main/desktopCronScheduler.ts:62`); it is started once after the database is ready (`main/index.ts:2275-2287`). When it needs to run a task, Main relays it to the Window Host (`main/index.ts:724-727`); when there is no Window Host, it replies transient and the scheduler backs off and retries (`desktopCronScheduler.ts:119-130`). **The Extension Host process copies its process management, log forwarding, exit handling, and build target.**
- No existing utilityProcess restarts automatically after a crash (`desktopHostProcess.ts:710-728`, `desktopCronScheduler.ts:202-205`). Crash recovery for the Extension Host process is a new mechanism; see §12.

### 3.2 Connections

```text
                     Main
          ┌───────────┼─────────────┐
   parentPort control │              │ parentPort control
          ▼           │ wire up:     ▼
     Window Host ◄────┘ MessageChannelMain ──► Extension Host
          ▲             one pair, then direct   ▲
          │                                      │
          └──────── @pixcode/rpc bidirectional ──┘
          ▲
          │ @pixcode/rpc (existing service channel)
       Renderer
```

- **L0 control plane**: Main ⇄ Extension Host and Main ⇄ Window Host use ordinary parentPort messages and manage only the lifecycle (initialization, wiring up, exit, logs, liveness probes, Extension Host process status, reload).
- **L1 business plane**: Main creates one pair of `MessageChannelMain` ports and sends the two ends to the Window Host and the Extension Host process respectively. After that, the two connect directly and Main is not on the data path. Bidirectional `@pixcode/rpc` runs over the ports, with two channels:
  - `extension-host`: the Window Host calls the Extension Host process (manifest, commands, views, contribution table subscription).
  - `extension-window`: the Extension Host process calls the Window Host. It has only the two generic entry points of the capability table, `call` and `subscribe` (§7.2), plus lifecycle methods. **Do not add a method for an individual capability.**
- At any moment, Main wires up only one Window Host. When no Window Host is currently connected, it wires up the next Window Host that becomes ready. Window Host restarts and reopening after a window closes both go through this path.
- The wiring code copies the existing service ports (`desktopHostProcess.ts:675-688`, `host/index.ts:2700-2736`).

### 3.3 Cross-Process Constraints (Facts)

- `@pixcode/rpc` is not JSON-RPC; it is a proprietary binary format that supports event subscriptions (`packages/rpc/src/proxy-channel.ts:41-44`).
- Functions, `AbortSignal`, and class instances cannot cross processes (they go through JSON serialization, `serialization.ts:152-186`).
- ProxyChannel does not pass cancellation tokens (`proxy-channel.ts:85-95`). **Any call that needs cancellation must design an explicit cancel method**, following the existing `voice-input/contract.ts:38-39`. No `AbortSignal` parameter appears in contracts.

### 3.4 Data Ownership (Single Source of Truth)

| Data                                                                                   | Sole owner                                                                                                                      | How other parties obtain it                                                                                                                                                               |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plugin manifests, enabled state, `userConfig` values                                   | CLI (`plugins/list`; ordinary values in `~/.pixcode/cli/config.json`, sensitive values in a private file, §16.7)                | Manifests and enabled state: read by the Window Host and pushed to the Extension Host process; setting values: read on demand by extensions through the `settings.*` capabilities (§16.7) |
| Plugin manifests "changed"                                                             | The Window Host's plugin management service (installation, uninstallation, enable/disable, and configuration all go through it) | Pushed again by the Window Host after an operation succeeds                                                                                                                               |
| Static declarations: `slots`, commands, views, manifest status (invalid, incompatible) | The Window Host's `extensions-service` (§16.1)                                                                                  | The whole static table with a `rev`, pushed to the Renderer; declarations of valid, compatible extensions are pushed to the Extension Host process                                        |
| Extension runtime state (activating, active, failed)                                   | Extension Host process                                                                                                          | A whole snapshot with `gen`/`rev`, pushed to the Window Host and then to the Renderer                                                                                                     |
| Dynamic slot values (`text`, `tooltip`, `visible`)                                     | Extension Host process                                                                                                          | Deltas pushed per "entry + scope", sharing the snapshot's `rev` (§6)                                                                                                                      |
| Context composition                                                                    | CLI (`buildContextUsageSnapshot`)                                                                                               | The Window Host forwards change notifications (carrying only a revision number); extensions pull on demand                                                                                |
| Generation rate                                                                        | CLI telemetry facts → aggregated by the Window Host (only here)                                                                 | When an extension is subscribed, the Window Host pushes it to the Extension Host process                                                                                                  |
| Sessions on screen (panes, whether a draft, focus)                                     | Renderer                                                                                                                        | Reported by the Renderer to the Window Host; extensions read it through the `workbench` capability                                                                                        |
| App environment (interface language)                                                   | Renderer                                                                                                                        | Reported by the Renderer to the Window Host; extensions read it through the `env` capability (§16.11)                                                                                     |
| Selected model of a draft                                                              | Renderer (not sent down to the CLI before sending, `v4/SessionPane.tsx:4895-4897`)                                              | Reported by the Renderer to the Window Host, used only for context preview queries (§9)                                                                                                   |
| Model of a formal session                                                              | CLI                                                                                                                             | Returned together with context composition and generation rate                                                                                                                            |
| Sidebar tabs (including Extension View tabs)                                           | Renderer (`hooks/useAppPanels.ts:285`, in memory only)                                                                          | Extensions ask the Renderer to open them through the `views.open` capability                                                                                                              |
| Extension Host process status (running, restarting, stopped)                           | Main's supervisor (it decides whether to restart)                                                                               | Pushed by Main to the Window Host through parentPort                                                                                                                                      |
| Extension log buffer (most recent 2000 entries)                                        | Main's supervisor (§16.8)                                                                                                       | Main pushes appended batches; snapshots are relayed through the Window Host                                                                                                               |

Rules:

- Apart from the owner, each party holds only the most recent snapshot. Snapshots are replaced wholesale by `gen`/`rev`; deltas are used only to update that snapshot, and no second copy of business state is maintained.
- State synchronization uses events plus revision numbers, not timeout polling.

Fact: plugin change notifications are emitted in the Renderer today (`packages/ui/src/store/pluginManagementStoreLoading.ts:45`), triggered by the Renderer itself after a call returns. What extensions need is a signal on the Window Host side, so it is produced where the Window Host's plugin management service returns successfully, rather than having the Renderer notify back.

### 3.5 Where Capabilities Live

Almost all App capabilities are in the Window Host. The only exceptions are two categories: interface state unique to the Renderer, and logs and system notifications unique to Main. Therefore, the implementation facing plugins on the App side **lives in only one place: the Window Host's `extensions-service`**.

| Capability                   | Current owner                                                                                  | Plugin backend                                                         | Phase |
| ---------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ----- |
| Context composition          | CLI                                                                                            | ② pixcode-agent service `getContextComposition`                        | P1    |
| Generation rate              | CLI telemetry → Window Host                                                                    | ② Aggregated by the Window Host                                        | P1    |
| Sessions on screen           | Renderer                                                                                       | ③ Reported by the Renderer                                             | P1    |
| Opening an Extension View    | Renderer (`useAppPanels.ts:285`)                                                               | ③ Executed by the Renderer                                             | P1    |
| Opening a prefilled draft    | Renderer (Root's new task, the same path as "Try" in the plugin marketplace)                   | ③ Executed by the Renderer                                             | P4    |
| Logs                         | Main writes to disk (`main/logger.ts:93-117`)                                                  | Sent by the Extension Host process directly to Main through parentPort | P1/P2 |
| Plugin settings `userConfig` | CLI configuration `plugins.options[pluginId]`                                                  | ① `IPluginManagementService`                                           | P2/P4 |
| Session list                 | Window Host `TaskIndexRepo` + synchronizer (`pixcode-agent/pixcodeTaskIndexSyncer.ts:445-459`) | ② The plugin's own connection scope                                    | P3    |
| Session body                 | CLI                                                                                            | ② The plugin's own connection scope                                    | P3    |
| Session writes               | Window Host `AppControlService` → CLI (`app-control/execution.ts:131-145`)                     | ① Add a plugin binding to `AppControlService`                          | P3    |
| Opening a session            | Window Host → Main → Renderer (`packages/desktop/src/app-control-navigation/`)                 | ① Existing navigation port (`open_session` is already in use)          | P3    |
| Plugin management            | Window Host thin service → CLI management plane (`plugins/pluginManagementService.ts:39-211`)  | ① `IPluginManagementService`                                           | P5    |
| Scheduled tasks              | Window Host `AutomationService` (`session/automationService.ts:71`)                            | ① The same service                                                     | P5    |
| MCP configuration            | Equivalent implementations in both Main and the Window Host                                    | ① Use only the Window Host's `IMcpSyncService`                         | P5    |
| Models and providers         | Window Host `IProviderSettingsService` / `IModelSelectionService`                              | ① The same services, read-only                                         | P5    |
| System notifications         | Popped up by Main, with copy generated by the Renderer                                         | No existing Window Host path; designed in P4                           | P4    |

There are only three kinds of plugin backend. `extensions-service` is internally divided into these three blocks:

```text
Extension Host ──extension-window──► Window Host / extensions-service
                                 │  Capability gateway: table lookup → validate input → authorize → audit → dispatch
                                 │
                                 ├─ ① Call existing services   Request/response. Plugin management, scheduled tasks, MCP, models, session writes
                                 ├─ ② Data pump       Subscription + revision numbers; large content pushes only revision numbers and is pulled on demand.
                                 │                 Context composition, generation rate, session list and body
                                 └─ ③ Ask the Renderer  Snapshots reported by the Renderer + change events; ask the Renderer to execute and wait for a receipt.
                                                   Sessions on screen, opening views. Goes through the existing channels of IExtensionsService and IExtensionViewsService

Extension Host ──parentPort──► Main       Only lifecycle and logs
Window Host ──static table───► Renderer    Slot entries, commands, view declarations, manifest status (§16.1)
Extension Host ──contribution table──────► Renderer    Runtime state and dynamic slot values. Opposite direction; does not go through the capability gateway
```

- Which block a capability belongs to is decided by its owner, not by calling convenience.
- Only the P3 session writes require changing a business module (adding a plugin binding to `AppControlService`). All other capabilities select methods from existing services, and business services are unchanged.
- Opening an Extension View does not borrow app-control's navigation bridge. Borrowing it would scatter extension code into the app-control module.

## 4. Module Boundaries

New code lands in only the six modules below (`plugin-api` is added by P3d, §17.9). Each module is registered in `architecture-policy.yaml` as a managed module, with the four-piece set of `module.ts`, `contract.ts`, `contract.example.ts`, and `CONTRACT.md`. Registration uses `pnpm architecture:adopt <id> --root <dir>`.

| Module id                 | Root directory                                                                                                                                                                                                                                 | Responsibility                                                                                                                                                                                                                                                                                | Layer                        |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `extension-host-protocol` | `packages/shared/src/extension-host/`                                                                                                                                                                                                          | Manifest schema, slot catalog, contribution table schema, capability table, `ExtensionContext` interface, cross-process interfaces, control messages, error codes. Only schemas, types, and pure functions                                                                                    | domain                       |
| `extension-host`          | `packages/desktop/src/extension-host/`, `packages/desktop/src/main/extensionHostSupervisor.ts`                                                                                                                                                 | Extension Host process entry point, registry, `ctx` runtime; Main-side supervision (crash budget, liveness probes, environment variable allowlist, reload)                                                                                                                                    | adapters                     |
| `extensions-service`      | `packages/services/src/extensions/`                                                                                                                                                                                                            | Window Host facades `IExtensionsService` and `IExtensionViewsService` (§8); the sole adaptation layer for plugin access to the App: capability gateway and the three backend blocks (§3.5); connecting to the Extension Host process per generation; sandbox registration for Extension Views | app                          |
| `extension-slots`         | `packages/ui/src/extension-slots/`                                                                                                                                                                                                             | Renderer: contribution table snapshot, slot components, Extension View tabs, `workbench` reporting, executing `views.open`                                                                                                                                                                    | domain / app / adapters / ui |
| `context-composition`     | `packages/shared/src/pixcode-protocol-v4/context-composition/`, the CLI's `core/src/runtime/context-composition/` and `bootstrap/src/pixcode-protocol/context-composition/`, `packages/services/src/pixcode-agent/contextCompositionClient.ts` | Wire format for context composition, CLI generation and preview, revision numbers and protocol handling, App-side queries and notifications. See the CLI spec                                                                                                                                 | app                          |
| `plugin-api`              | `packages/plugin-api/src/`, `packages/plugin-api/tsup.config.ts`                                                                                                                                                                               | The type package `@pixcode-dev/plugin-api` for plugin authors: re-exports only the types of extension-host-protocol and the v4 protocol, with no runtime code (§17.9)                                                                                                                         | contract                     |

Why this split:

- Process boundaries are module boundaries. Each process's code lives in one module, and cross-process shapes are defined only once in `extension-host-protocol`.
- `extension-host-protocol` is pure schema; all three processes depend on it, and it depends on no process.
- Extension View pages reuse the MCP App page layer. `extension-slots` depends on `plugin-ui`'s page primitives, not the other way around.

**Forbidden patterns:**

| Not allowed                                                                                                      | Reason                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The Renderer connecting directly to the Extension Host process; the Extension Host process connecting to the CLI | Violates §2; bypasses the Window Host's scope completion and validation                                                                                                                                                                 |
| Handling plugin calls outside `extensions-service`; plugin branches appearing in business services               | Plugin adaptation lives in only one place (§3.5)                                                                                                                                                                                        |
| Adding a method for an individual capability to the `extension-window` channel                                   | Capabilities go only through the capability table's `call` / `subscribe` (§7.2). Adding a method bypasses table lookup, validation, authorization, and auditing                                                                         |
| The Window Host or Renderer maintaining a second contribution table; parsing the manifest elsewhere              | Only the Extension Host process can write the contribution table, and only the Window Host can write the static table; other parties hold only the most recent snapshot. The Extension Host process does not read `plugin.json` (§16.1) |
| Synchronizing state with timeouts or polling                                                                     | Use events plus revision numbers. Liveness probes (§12.1) judge whether a process is stuck; they do not synchronize state                                                                                                               |
| Passing `AbortSignal` or functions across processes                                                              | They cannot get through; see §3.3. Such defects cannot be found by in-process unit tests and are exposed only across RPC                                                                                                                |
| Calling `createServiceLogger` at the top level of a Renderer-reachable module                                    | It reads `process.pid` at creation time, and the sandboxed Renderer has no `process`, which would blank the main window (`plugin-ui-bridge/pluginUiBridgeService.ts:109-111` has an incident record)                                    |
| Writing extension code into `plugin-ui` / `plugin-ui-bridge` / app-control                                       | Those are the modules for MCP Apps and session control. Shared entry-point shapes go in `extension-host-protocol`                                                                                                                       |
| Hardcoding a slot id in multiple places when adding a slot                                                       | The slot catalog `EXTENSION_SLOTS` is the sole definition; manifest validation, rendering, and documentation all read it                                                                                                                |
| Forging a session id when registering an Extension View sandbox                                                  | Use `contentKind: "extension"` and do not fill in `sessionId`; see §8                                                                                                                                                                   |
| The Extension Host process inheriting the Window Host's full environment variables                               | The Window Host's environment contains telemetry credentials and OAuth configuration (`main/desktopRuntimeEnv.ts:160-172`); see §12.1                                                                                                   |

## 5. Manifest

A plugin adds an `extension` key at the top level of `plugin.json`. Entry-point entries are written in the manifest's top-level `slots`, with entries using `target` to point at what they open; plugins with an extension and plugins with only an MCP App use the same form (§16.2). P1's `extension.contributes.slots` has been removed.

Fact: when the CLI parses a manifest, it spreads `{...parsed}` (`apps/pixcode-cli/packages/adapters/src/plugins/index.ts:826-833`); unknown top-level keys are preserved as-is without error. Adding `extension` therefore does not affect the plugin's other components, and old CLIs will not reject the plugin.

```jsonc
{
  "name": "context-inspector",
  "version": "0.1.0",
  "extension": {
    "engines": { "pixcode": "^1.0.0" },
    "main": "./dist/extension.js",
    "activationEvents": ["onAvailable"],
    "contributes": {
      "commands": [
        {
          "id": "open-context",
          "title": { "zh-CN": "View context breakdown", "en-US": "Open context breakdown" },
        },
      ],
      "views": [
        {
          "id": "context",
          "title": { "zh-CN": "Context breakdown", "en-US": "Context breakdown" },
          "icon": "pie-chart",
        },
      ],
    },
  },
  "slots": {
    "composer.status": [{ "id": "tps", "icon": "gauge", "target": { "command": "open-context" } }],
    "sidePane.launcher": [{ "id": "open-view", "target": { "view": "context" } }],
  },
}
```

| Field                  | Required | Rule                                                                                                                                         |
| ---------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `engines.pixcode`      | Yes      | Extension API version range. Only `^x.y.z` and exact versions are supported; the major version must match the host's `EXTENSION_API_VERSION` |
| `main`                 | No       | Relative to the plugin root; `../` cannot be used to escape it. Without it, there are only static declarations                               |
| `activationEvents`     | No       | `onAvailable`, `onCommand:<id>`, `onView:<id>`; the latter two are derived automatically from the manifest                                   |
| `contributes.commands` | No       | `{ id, title }`                                                                                                                              |
| `contributes.views`    | No       | `{ id, title, icon? }`. The page resource URI is fixed as `ui://<pluginId>/<viewId>` and is not written in the manifest                      |
| Top-level `slots`      | No       | Entries grouped by slot id; see §6 and §16.2. Not inside `extension`                                                                         |

- `EXTENSION_API_VERSION` is defined in `extension-host-protocol` and is the version of the extension API, not the App version. In P1 it is `1.0.0`.
- `id` uses lowercase letters, digits, `.`, `_`, and `-`. The global id is `<pluginId>/<id>`.
- `title` is a string, or a mapping by language.
- `icon` is a Lucide icon name. The shell renders only allowlisted icons; anything else shows the generic plugin icon.
- **Validation happens in the Window Host** (§16.1), using `extension-host-protocol`'s zod schemas throughout. The `extension` key is handled in two steps:
  1. Read only `engines.pixcode`. If it is missing or malformed, judge `invalid`; if the version is incompatible, judge `incompatible` and do not look at the remaining fields. A new-version plugin installed on an old host gets "version incompatible", not "manifest invalid".
  2. After the version is compatible, validate the whole `extension` as a strict object. Unknown fields are judged `invalid`, with the field path given.
- Both states affect only the extension, not the plugin's other components. Slot entries referencing this extension's views or commands are unavailable (§16.2).

## 6. Slot Catalog

Slots are defined solely in `extension-host-protocol`'s `EXTENSION_SLOTS`; each slot declares the target kinds it accepts and a per-plugin limit (see §16.3 for the full P2 table). P2a has two:

| Slot                | Position                                                              | Entry                                                              | Accepted target | Scope                                      | Per-plugin limit |
| ------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------- | ------------------------------------------ | ---------------- |
| `composer.status`   | Input toolbar, to the left of the context usage ring                  | Icon + short text + hover description; clicking executes a command | command         | Session (a draft uses the warm-up session) | 1                |
| `sidePane.launcher` | The "Extensions" section of the right panel's "New Tab" launcher page | View entry: clicking opens an Extension View                       | view            | Workspace                                  | 5                |

- Shell components render entries. An extension provides only the title, icon, ordering, and dynamic values (`text`, `tooltip`, `visible`).
- Entries in the manifest's top-level `slots`: `{ id, target, icon?, title?, order? }`, where `target` has only one key (§16.2). An entry `id` is unique across slots within a plugin.
- Dynamic value length limits: `text` 40 characters, `tooltip` 200 characters; when exceeded, `slots.update` throws `invalid-input`.
- Dynamic values are stored per scope: `app`, `ws:<workspaceKey>`, `session:<sessionId>`. At render time they are merged field by field, with priority session > workspace > App.
- Dynamic values exist only in the Extension Host process's memory. They are cleared when the Extension Host process restarts and are set again by the extension.
- `composer.status` is displayed only when `text` is set.

**Dynamic values and snapshots are pushed separately.** The generation rate updates at most twice per second. If the whole contribution table were pushed each time, the entire table would cross two hops and all slot components would re-render. The entries themselves are static declarations and live in the Window Host's static table (§16.1), not in the contribution table.

```text
Extension Host                        Window Host                    Renderer
Runtime state changed (activation, failure, deactivation)
  └─ Snapshot {gen, rev, runtime state, all current dynamic values} ──► replace ──► replace
slots.update(...)
  └─ Delta {gen, rev, entry global id, scope key, value|null} ──► merge in ──► merge in, re-render only that entry
                                Static table {rev, plugins[...]} ─────► replace
                                                    Renderer: static table ⊕ runtime state ⊕ dynamic values → slots
```

- Snapshots and deltas share the same `rev`, monotonically increasing within each generation. Receivers discard messages whose `gen` differs or whose `rev` is not greater than the value they already have.
- A newly connected party first receives a snapshot, then deltas.

**The launcher page's "Extensions" section also displays extension problems** (manifest problems are in the static table; `failed` is in the snapshot):

- Each plugin with a problem occupies one row, showing the plugin name and a status label; hovering shows the reason (when a field path is present, the path is shown). Priority: `extension` invalid (`invalid`) or version incompatible (`incompatible`) → activation failed (`failed`) → has unavailable slot entries (label "Manifest invalid", showing the first entry's field path). Problem rows are read-only, with no click action.
- When the Extension Host process has stopped (§12.1), the top of the section shows one row, "Extensions stopped", with a "Reload" action. View entries are displayed as usual, labeled "Extensions stopped", with the action changed to "Reload" (§16.1). Problem rows remain as usual.
- When there are no rows to display, the section is not displayed.

Facts (`packages/ui/src/...`):

- The usage ring `ChatContextUsage` is in `V4ComposerModelControls`, to the left of the model selector (`v4/composer/V4ComposerToolbar.tsx:1291-1346`). `composer.status` is placed in front of it.
  - Implementation: the slot is rendered in `ConversationComposer`, immediately before `V4ComposerModelControls`, which visually is to the left of the ring. The session scope takes the effective session `pluginUiSessionId` (the formal session, or a draft's warm-up session), the same source as plugin UI; the model control group receives only the formal session id, which is empty for a draft.
- When toolbar space is insufficient, items collapse in order through the hardcoded tiers `["0","1","2","3"]` (`prompt-editor/useComposerToolbarFit.ts:37`). Plugin entries must **collapse first**, so add a tier before `"0"`. The layout contract is in `composer-toolbar-layout/CONTRACT.md` and must be updated in sync.
- The launcher page is rendered by `openTabLauncher` (`app-shell/AnimatedSidePanePanel.tsx:824-891`), and each row is a `SidePaneLauncherRow`. The extensions section reuses the same row component. The existing "UI Plugins" section is displayed only when there is a session; the extensions section is not subject to that restriction.

Style rules are written into the "Extension slots" subsection of `DESIGN.md` (added in P1).

## 7. Runtime API

### 7.1 `ExtensionContext`

The plugin entry point exports `activate(ctx)` and optionally exports `deactivate()`. `ctx` has two parts: the local part is completed within the extension process; the capability part is generated from the capability table and executed via the Window Host.

```ts
export function activate(ctx: ExtensionContext): void | Promise<void>;
export function deactivate(): void | Promise<void>;

interface ExtensionContext {
  // —— Local part ——
  extension: { id: string; version: string; path: string; dataPath: string }; // dataPath: §18.1 H6
  log: { info(...a: unknown[]): void; warn(...a: unknown[]): void; error(...a: unknown[]): void };
  commands: { register(id: string, run: (call: CommandCall) => unknown): Disposable };
  slots: { update(itemId: string, patch: SlotItemPatch, scope?: ScopeInput): void };
  views: {
    register(id: string, view: ViewDefinition | ViewServerFactory): Disposable; // §8
    open(id: string, scope?: ScopeInput): Promise<void>; // capability views.open, validate the id locally first
  };

  // —— Capability part (P1) ——
  workbench: {
    visibleSessions(): Promise<WorkbenchSession[]>;
    onDidChange(listener: (e: { sessions: WorkbenchSession[] }) => void): Disposable;
  };
  env: {
    get(): Promise<{ locale: string }>; // §16.11
    onDidChange(listener: (e: { locale: string }) => void): Disposable;
  };
  models: { onDidGenerate(listener: (m: GenerationMetrics) => void): Disposable }; // §10
  context: {
    get(input: { sessionId: string }): Promise<ContextComposition | null>; // §9
    onDidChange(listener: (e: { sessionId: string; revision: number }) => void): Disposable;
  };
}

// Scope passed in by the extension. Passing sessionId is enough; the host completes the workspace. When omitted, it is "app".
type ScopeInput = "app" | { workspace: WorkspaceRef } | { sessionId: string };

// Scopes passed by the host to the extension (command calls, view instances, events) are always in completed form.
type ResolvedScope =
  | { kind: "app" }
  | { kind: "workspace"; workspace: WorkspaceRef }
  | { kind: "session"; workspace: WorkspaceRef; sessionId: string };

interface WorkbenchSession {
  sessionId: string;
  workspace: WorkspaceRef;
  isDraft: boolean;
  focused: boolean;
}
```

Rules:

- `id` must be declared in the manifest, otherwise `register` / `update` / `open` throw `not-declared`.
- All registrations and listeners return a `Disposable`, attached to the extension lifecycle and automatically reclaimed on deactivation.
- `ctx` and its sub-objects are frozen. Calling them after the extension is deactivated throws `disposed`.
- Cross-process calls always return a Promise.
- Scopes passed by the host to the extension are validated and completed by the Window Host; extensions and pages cannot forge them.
- A session id is `sess_<uuid>`, globally unique. So the session scope for `slots.update` only needs `sessionId`, without first looking up the workspace.
- Uncaught errors in extension code are only logged, marked with the owning plugin (attributed via `AsyncLocalStorage`), and do not exit the process. An extension calling `process.exit` throws an error.
- P1 has no capability to write sessions. `ctx.sessions` is reserved for session reading and writing in P3 (§14).
- The parameter received by a command is `CommandCall = { scope: ResolvedScope; args? }`. When `composer.status` is clicked, the scope is the current session (a draft is the prewarmed session), or the workspace when there is no session; there is no `args`, and the return value is ignored. A `composer.mention` query carries `args = { query }`, and the command returns candidate items (§16.6).
- `ctx.views.open` is a local wrapper for the capability `views.open`: it first validates in the extension process that the view id is declared (otherwise it throws `not-declared`), then calls via the capability gateway. The capability table marks such capabilities with `LOCALLY_WRAPPED_CAPABILITIES`, and the generic generation of `ctx` skips them.

Errors are uniformly `ExtensionError`, with a stable `code`. Do not rely on error text for decisions:

| `code`             | Meaning                                                                                  |
| ------------------ | ---------------------------------------------------------------------------------------- |
| `not-declared`     | id is not declared in the manifest                                                       |
| `invalid-input`    | Input does not conform to the capability table's schema                                  |
| `disposed`         | Extension has been deactivated                                                           |
| `host-unavailable` | There is currently no connected Window Host (Window Host restart, window closed)         |
| `internal`         | Host internal error; the original cause goes into the logs                               |
| `not-granted`      | The manifest declares a tier, but the user has not yet granted it (P3, §17.7)            |
| `incompatible`     | The protocol version declared in the manifest does not match the host (P3, §17.6)        |
| `forbidden`        | Target is not within the authorized scope (P3, session-control `forbidden`)              |
| `unavailable`      | Target or host capability is temporarily unavailable (P3, session-control `unavailable`) |
| `conflict`         | Conflicts with the owner's current state (P3, session-control `conflict`)                |
| `cancelled`        | Call was cancelled: generation change, disconnect, or authorization revoked (P3)         |
| `limit-exceeded`   | Exceeds a limit, for example simultaneously in-flight waits (P3)                         |

### 7.2 Capability Table

The capability table is defined in `extension-host-protocol` and is the sole definition of capabilities. Each row:

```ts
interface CapabilityDef {
  id: string; // "<namespace>.<name>", for example "context.get"
  kind: "call" | "subscribe";
  input: ZodType; // input schema
  output: ZodType; // return value of a call, or event of a subscribe
  backend: "service" | "pump" | "renderer"; // the three parts in §3.5
  grant: "none" | "sessions.read" | "sessions.write"; // tiers requiring authorization from P3 onward; write includes read (§17.3)
  protocol?: "sessions" | "rows"; // which stable projection the return value belongs to (§17.6)
}
```

P1 capabilities (P2a added the two `env.*` rows, P2d added the two `settings.*` rows, P4 added `settings.update` and `workbench.startDraft`):

| id                          | kind      | Backend  | Input                | Return / Event                     |
| --------------------------- | --------- | -------- | -------------------- | ---------------------------------- |
| `context.get`               | call      | pump     | `{ sessionId }`      | `ContextComposition \| null`       |
| `context.onDidChange`       | subscribe | pump     | —                    | `{ sessionId, revision }`          |
| `models.onDidGenerate`      | subscribe | pump     | —                    | `GenerationMetrics`                |
| `workbench.visibleSessions` | call      | renderer | —                    | `WorkbenchSession[]`               |
| `workbench.onDidChange`     | subscribe | renderer | —                    | `{ sessions: WorkbenchSession[] }` |
| `workbench.startDraft`      | call      | renderer | `{text, workspace?}` | None (P4 H2, §18.1)                |
| `env.get`                   | call      | renderer | —                    | `{ locale }` (P2a, §16.11)         |
| `env.onDidChange`           | subscribe | renderer | —                    | `{ locale }` (P2a, §16.11)         |
| `views.open`                | call      | renderer | `{ viewId, scope? }` | None                               |
| `settings.get`              | call      | service  | —                    | `{ values }` (P2d, §16.7)          |
| `settings.onDidChange`      | subscribe | service  | —                    | `{ values }` (P2d, §16.7)          |
| `settings.update`           | call      | service  | `{values?, clear?}`  | None (P4 H1, §18.1)                |

- The capability table `EXTENSION_CAPABILITIES` is keyed by capability id, so rows no longer repeat the `id` field. The type of the capability part of `ctx` is derived from the table (`CapabilityContext`); when the table is empty, it is an empty object.
- The `extension-window` channel is exposed on `@pixcode/rpc`'s ProxyChannel as `call` and `onDynamicSubscribe` (ProxyChannel's dynamic event naming convention), whose semantics are the `call` / `subscribe` in the table.
- **Extension process side**: the capability part of `ctx` is generated by the same set of generic wrappers according to `kind`. `call` is wrapped as `(input) => Promise<output>`; `subscribe` is wrapped as `(listener) => Disposable`. When the first listener is registered, it subscribes to the Window Host; when the last one is reclaimed, it unsubscribes. Each `ctx` is created per plugin, and calls automatically carry the plugin id.
- **Window Host side**: after the capability gateway receives a `call` / `subscribe`, it in order looks up the table, validates according to `input`, checks authorization, writes an audit entry, and then dispatches to the handler function. The handler table is written as `satisfies CapabilityHandlerMap` (i.e. `{ [K in CapabilityId]: CapabilityHandler<K> }`); omitting one causes compilation to fail. Auditing is logged at debug level.
- After the Window Host reconnects, the extension process side automatically resubscribes to capabilities that still have listeners. The first event after `workbench.onDidChange` resubscribes is the complete list.
- P1 capabilities are all read-only, giving only names and sizes, not body text, so `grant` is `none` for all of them. `settings.*` only gives the calling plugin's own settings (including sensitive values, by user decision), and is also `none`; `settings.update` only writes the calling plugin's own settings, and is also `none` (P4, §18.1). Capabilities requiring authorization start from P3 (§14).
- `workbench.*` and `context.get` both read the Renderer's most recent report (③). The Renderer only reports the main conversation panes of local workspaces (excluding read-only observation views, auxiliary conversations, and remote workspaces); each item is a valid session (a draft is the prewarmed session), workspace, whether it is a draft, and whether it is focused, with drafts additionally carrying the selected model. When a pane, focus, or draft model changes, it reports the complete list; multiple changes within the same event loop round are merged into one, and nothing is sent if the content has not changed.
- When the session for `context.get` is not in the report, it returns `null`: the Window Host does not know its workspace, and therefore has no CLI to query.
- Known limitation: panes hidden by split-screen solo mode remain mounted and still count in the report.
- Adding a new capability changes only two places: add a row to the table, and add a handler function to the gateway. `ctx` and the type package automatically follow.

### 7.3 Per-Plugin Authorization Is Not a Security Boundary

All extensions are in one process (§2), and one plugin can impersonate another plugin to call the gateway. Therefore:

- The real boundary is **the capability table plus user authorization**: the extension process as a whole can only do things that are in the table and that the user has authorized.
- Per-plugin authorization and auditing are for attribution and preventing misuse, not for defending against malicious plugins.
- Consequence: installing any plugin with an extension is equivalent to giving it all capabilities that have been "granted to any plugin". P3's authorization UI and developer documentation must state this clearly.

### 7.4 Single Definition of Types

The `ExtensionContext` interface, capability table, scopes, and error codes are all defined in `extension-host-protocol`.

- The extension process runtime is pinned with `satisfies ExtensionContext`, so the interface and implementation do not drift.
- P3's type package `@pixcode-dev/plugin-api` is exported from here; do not hand-write a second copy.

## 8. Extension Views

An extension view's page is an MCP App page, and its backend is an MCP server in the extension process. Extensions have two ways to write this, after which they follow the same path:

```ts
// Approach one (default): host helper. The plugin does not depend on the MCP SDK.
ctx.views.register("context", {
  entry: "./dist/view.html", // relative to the plugin root, read each time the view is opened
  tools: {
    snapshot: {
      description: "Read the current composition",
      inputSchema: { type: "object", properties: {} }, // ordinary JSON Schema
      run: async (input, call) => ctx.context.get({ sessionId: call.view.sessionId! }),
    },
  },
  resources: {
    "ui://context-inspector/state": { read: async (call) => JSON.stringify(state) },
  },
});
// When something changes: view.notify("ui://context-inspector/state")

// Approach two (advanced): return your own McpServer, fully controlling MCP behavior.
ctx.views.register("context", (view) => createMyMcpServer(view));
```

```ts
interface ViewDefinition {
  entry: string;
  onDidOpen?(view: ViewInstance): void | Promise<void>; // called when an instance opens (P2a, §16.11)
  tools?: Record<string, ViewTool>;
  resources?: Record<string, ViewResource>;
}
interface ViewTool {
  description?: string;
  inputSchema?: JsonSchemaObject; // the host puts it into tools/list as-is and does not validate input for the plugin
  run(input: unknown, call: ViewCall): unknown | Promise<unknown>;
}
interface ViewResource {
  mimeType?: string;
  read(call: ViewCall): string | Promise<string>;
}
interface ViewCall {
  view: ViewInstance;
}
interface ViewInstance {
  id: string; // instance id, unique each time it is opened
  viewId: string; // view id declared in the manifest
  scope: ResolvedScope;
  sessionId?: string; // shorthand when scope is a session
  input?: { kind: "file"; path: string; workspace: WorkspaceRef }; // when opened by file.viewer (§16.5)
  notify(uri: string): void; // only sent to pages subscribed to that uri
  onDidClose(listener: () => void): Disposable;
}
type ViewServerFactory = (view: ViewInstance) => McpServerLike | Promise<McpServerLike>;
```

- The host internally wraps `ViewDefinition` into an MCP server and handles `resources/subscribe` for the plugin. After that, both approaches use an in-process transport to connect an MCP Client and follow the same path in the diagram below.
- The page resource is fixed at `ui://<pluginId>/<viewId>`. In approach one, the host provides it from `entry`; in approach two, the plugin's McpServer registers it at this URI.
- When registering tools in approach two, `inputSchema` must be a Standard Schema as required by the MCP SDK (such as a zod object). Passing bare JSON Schema throws an error at registration time, which the developer documentation must state clearly. Approach one does not have this problem.

```text
Renderer                Window Host                 Extension Process
Extension View Tab
  │ prepareView ──────►  openView ────────────────►  Call the view registered by the extension
  │                      │                            (in approach one, the host wraps it into an McpServer)
  │                      │                            Connect an MCP Client using an in-process transport
  │                      │ ◄── HTML + resource meta ───── Read ui://<pluginId>/<viewId>
  │                      │ Register sandbox (contentKind:"extension")
  │ ◄── sandbox handle ─────── │
  │
  │ Page's tools/call, resources/*
  │ viewRequest ───────► viewRequest ─────────────►  Client calls McpServer
  │ ◄────────────────── Result ◄──────────────────────
  │ ◄── viewNotification (resources/updated, etc., routed by instance)
```

- **Sandbox**: reuse the existing plugin sandbox (`packages/desktop/src/main/pluginSandbox/`). Add `contentKind: "extension"`; this kind does not fill in `sessionId` when registering.
  - Fact: the sandbox's origin and partition are derived only from `appIdentity` (`pluginSandbox/registry.ts:150-162`); `sessionId` only enters the idempotency key and record, and no isolation or cleanup logic depends on it (same file `:60-82`). So removing it does not weaken isolation.
  - `appIdentity` is derived per plugin: views of the same plugin share storage, and different plugins are isolated.
- **Tabs**: add a sidebar tab type `extension-view`, at workspace level.
  - Fact: the existing `plugin-ui` tab must carry `parentSessionId` and is visible per session (`plugin-ui/contract.ts:72-89`, `lib/workspaceSidePane.ts:1172-1177`), so extension views cannot reuse it.
  - Visibility rules follow `developer-tools`: visible per workspace, retained after a draft sends its first message and after switching sessions.
  - The same view opens only one tab in a pane.
- **`views.open`**: the Window Host, via an event from `IExtensionViewsService`, asks the Renderer to open it, and the Renderer acknowledges after opening. When the scope is a session, it opens in the pane displaying that session; when it is not on screen, it opens in the focused pane.
- **Instance lifecycle**: an instance is created when the tab component mounts and closed when it unmounts. After the extension process changes generation (`gen` changes), all old instances become invalid, and tabs are rebuilt according to the new generation.
- **Page API**: the page reads and writes via the existing MCP App page layer (`window.pixcode`), consistent with MCP App pages. The page cannot call `ctx` directly.

Implementation (2b):

- **Facade** (P2b split): the view's six methods (`prepareView`, `viewRequest`, `closeView`, `onDynamicViewNotifications`, `onDynamicViewOpenRequests`, `ackViewOpen`) are in `IExtensionViewsService` (`extensions-service/views/contract.ts`, channel `extension-views`), not in `IExtensionsService`. Reason: the architecture gate limits each `contract.ts` to at most 12 public methods, and P2's entry points, settings, and logs also need to add methods to `IExtensionsService`. The two facades are the same Window Host implementation and the same state, just two channels; both are registered only on the desktop local Host, are not in the mobile remote-control allowlist, and the Renderer uses the same switch to create two proxies. P4 added two methods to the view facade for `workbench.startDraft` requests and acknowledgements (`onDynamicDraftRequests`, `ackDraftRequest`, §18.1 H2).
- **Instance**: when the Renderer's tab mounts, it calls `IExtensionViewsService.prepareView({ viewId, scope, ownerWebContentsId })`. The Window Host generates an instance id and calls the extension process's `openView` (activating via `onView` if necessary); the extension process creates the server and in-process Client, reads `ui://<pluginId>/<viewId>`, and returns the raw contents; the Window Host uses the same HTML selection and limits as MCP Apps (`pickHtmlResource`) to obtain the HTML and resource `_meta`, then registers the sandbox. It returns `{ instanceId, gen, sandbox }`.
- **Requests and notifications**: the page's `tools/list`, `tools/call`, `resources/list`, `resources/templates/list`, `resources/read`, `resources/subscribe`, `resources/unsubscribe` (`EXTENSION_VIEW_REQUEST_METHODS`; anything outside the table is rejected) are forwarded via `viewRequest` by instance id to that instance's Client. The server's `resources/updated`, `resources/list_changed`, and `tools/list_changed` return to the page via `onDynamicViewNotifications({ instanceId })`. Subscriptions are accounted at the request layer and shared by both approaches: `view.notify(uri)` is only emitted when that instance has subscribed to uri, and the Renderer side also only delivers `resources/updated` to pages subscribed to it.
- **Cancellation**: no cancellation method is designed for individual requests. When an instance is closed (`closeView`), the Client closes and in-flight requests fail accordingly.
- **Credentials and sandbox**: the Window Host issues an instance credential `{ runtimeId: "extension-host:<gen>", generation: gen, appIdentity: sha256(["extension-view", pluginId]), token: instance id }`, registers `contentKind: "extension"` with `pluginId`, without `sessionId` or `serverName`, and it also cannot declare native permissions (camera, etc.). `scopeId` is `extension-view:<instance id>`. The `window.pixcode` compatibility layer injected into the sandbox is the same as for MCP Apps.
- **SDK**: the extension process uses `Client` and `InMemoryTransport` from `@modelcontextprotocol/client`, and approach one uses the low-level `Server` from `@modelcontextprotocol/server`. The Client's reads and lists never use the SDK cache (`cacheMode: "bypass"`), so the page reads the latest value each time. The SDK is inlined into the extension process artifact and does not depend on the installation package's node_modules layout.
- **Scope**: the product has only one sidebar. The instance scope follows the sidebar's current target: the focused pane's session (a draft is the prewarmed session), or the workspace when there is no session. When the target changes to another session or another workspace, the tab rebuilds the instance according to the new scope; when a draft sends its first message, the session id does not change and the instance is retained.
  - During the draft first-send handoff, the pane's session does not disappear (§16.11 fix), and the tab derives the scope directly from the target, without needing to "carry over the previous session".
- **`views.open`**: the Window Host completes the scope (using `app` when the session is not in the report), asks the Renderer to open it via `onDynamicViewOpenRequests`, and the Renderer calls `ackViewOpen` after opening or focusing that view tab in the current workspace's sidebar. When no Renderer is subscribed, it directly returns `host-unavailable`; when the Renderer disconnects, in-flight requests fail and do not rely on timeouts. When the view is not in the Renderer's static table, the acknowledgement fails (`internal`).
- **View declarations**: from P2a onward they are in the static table (§16.1). `prepareView` looks up the view from the Window Host's static table; the tab determines whether the view exists according to the static table, and determines whether the extension process is connected according to the `gen` in the contribution table snapshot.
- **Generation change**: when the extension process changes generation or the Window Host disconnects, the extension process closes all instances and the Window Host invalidates the instance records; after the tab sees the `gen` in the contribution table snapshot change, it rebuilds according to the new generation. When an extension is deactivated, all its instances are closed.

## 9. Context Composition

See the CLI spec for the detailed design: `apps/pixcode-cli/docs/design/v2/model/context-composition.md`. Key points:

- Extend the existing `buildContextUsageSnapshot` (`apps/pixcode-cli/packages/core/src/runtime/methods/context-usage.ts:119-253`), fixing its undercounting, without building a second decomposition.
- The wire format for the input box usage ring (the 7 category enums in `pixcode-protocol-legacy-types.ts:499-514`) **is not changed at all**. New fine-grained categories appear only in the new query method.
- Add a v4 query method and change notifications (carrying only the revision number). The sole owner of the revision number is the tracker in the CLI protocol layer.
- The draft state returns a preview of the first request, with no side effects: it does not write history, does not turn the draft into a persistent session, and does not send a request.
- App-side interface: `IPixCodeAgentService.getContextComposition` (existing-only; an old CLI returns `null`) and `onDynamicContextCompositionChanged`. The type `ContextComposition` is imported from `@pixcode/shared/pixcode-protocol-v4`.

**The model has only one source.** When the Window Host queries:

- The session is a draft (according to the Renderer's `workbench` report): include the selected model reported by the Renderer. The draft's model exists only in the Renderer (§3.4).
- A regular session: do not include a model. The CLI uses the session's own model.
- When a draft changes model, the CLI does not know and will not send a change notification. When the Window Host sees in the report that the draft's selected model has changed, it sends an additional `context.onDidChange` for that draft, with `revision` reusing the latest known CLI revision number for that session (it does not invent a revision number). Extensions re-fetch upon receiving the notification and do not deduplicate by revision number.
- Notification subscriptions: when an extension subscribes to `context.onDidChange`, the Window Host subscribes to workspaces that have appeared in the report, only adding and never removing; when no extension is subscribed, it unsubscribes from all; subscribing itself does not start the CLI. The reason for only adding and never removing: a workspace that has left the screen may still have in-flight requests, and its notifications must also be received. (In P1, the report gap during a draft's first send was also one of the reasons; P2a fixed it at the source, §16.11.)

Data flow:

```text
CLI                         Window Host                Extension Process
 Each main-turn request, compact completion,
 tool change, prefix rebuild, model change
   │ contextCompositionChanged {sessionId, revision}
   └─────────────────────►  Capability context.onDidChange ─►  ctx.context.onDidChange
                                                        │ The extension decides whether to refresh
                             Capability context.get ◄─────────┘ ctx.context.get({sessionId})
   ◄── v4/conversation/contextComposition ──┘
   (Drafts carry the model reported by the Renderer; regular sessions do not)
```

## 10. Generation Rate (TPS)

- **Streaming estimate**: the Window Host subscribes to `stream.chunk` telemetry facts, estimates tokens from the character count (reusing the divisor constant in `packages/shared/src/usage-stats.ts:9`), and divides by the time since the first chunk of this request. It pushes at most once every 500ms.
- **Accurate value**: after the request ends, it is calculated using the output tokens returned by the provider and the time to first token, reusing the existing `calculateOutputTps` (`packages/shared/src/session-debug.ts:86-101`), with the same definition as the developer tools panel: generation duration = `durationMs - timeToFirstContentMs` (when both exist and the former is larger), otherwise no accurate value is produced (`bootstrap/src/pixcode-protocol/session-debug.ts:103-106`). The data comes from `model.request.metrics` facts (see below).
- Only main-turn requests are counted (`querySource === "main_turn"`). Side requests such as title generation and compact are not counted.
- When no extension subscribes to `models.onDidGenerate`, the Window Host does no aggregation. When there is a subscription, it subscribes to workspaces that have appeared in the Renderer report, under the same rules as §9 (only adding, never removing).

Implementation (2b):

- `stream.chunk` does not carry a `requestId`. The Window Host tracks the current main-turn request per session: `model.request.status`'s `model_request_started` (`querySource === "main_turn"`) starts it, `completed` / `failed` ends it, and `model_retry_scheduled` resets the first chunk time and character count to zero. Subagent chunks carrying `parentToolCallId` are not counted.
- Both the first chunk time and elapsed time use the fact's `occurredAt` (CLI clock). When the elapsed time is not greater than 0, no rate is produced: replayed or batch-arriving streams may arrive at the same moment. The 500ms throttling uses the Window Host's local clock, is judged only when a chunk arrives, and sets no timer.
- The accurate value is pushed only when `calculateOutputTps` has a result (`model.request.metrics`'s `querySource === "main_turn"`); when there is no accurate value, the extension retains the last streaming estimate.

```ts
interface GenerationMetrics {
  sessionId: string;
  workspace: WorkspaceRef;
  requestId: string;
  model: { providerId: string; modelId: string };
  phase: "streaming" | "final";
  outputTokensPerSecond: number;
  outputTokens?: number; // provider-reported value when final
  timeToFirstTokenMs?: number; // provided when final
}
```

Facts:

- All telemetry facts are live-only (`pixcode-protocol-v4/transport.ts:434-435`), and the App receives them via `onDynamicConversationTelemetryFact` (`services/src/pixcode-agent/pixcodeAgent.ts:1061`).
- The `firstChunk` of `stream.chunk` is determined per part, not per request (`bootstrap/src/pixcode-protocol-v4/conversation-telemetry-facts.ts:424-447`). The Window Host itself records the time of the first chunk by `requestId`.
- Model completed events have usage and `timeToFirstContentMs` (`contracts/src/model/index.ts:217-229`); the old telemetry fact dropped them.
- Request purpose can be distinguished: `model.request.status` carries `querySource` (main turn `main_turn`, title `session_title`, compact `compact`, subagent `subagent`, etc., from request trace attributes). `usage.delta` does not carry `querySource`; do not use it to calculate TPS.

**P1 handling (compatibility decision)**: Precise data is not added to the existing `model.request.status`; instead, it is a separate live fact `model.request.metrics`, sent via the new notification `v4/telemetry/model-request-metrics`.

- Reason: every branch of `conversationTelemetryFactSchema` is `.strict()`. When an old App parses an unknown field, `safeParse` fails for the whole fact, it logs a warn and **discards the whole fact** (`services/src/pixcode-agent/pixcodeAgentService.ts:2730-2745`). The CLI in a remote workspace can be newer than the App; adding fields to the completed fact would make an old App drop all `model.request.status`, breaking telemetry. Adding a new `kind` to the same notification would also make an old App log a warn for every request.
- When an old App encounters an unrecognized notification method, the notification handling chain has no matching branch and simply ignores it without logging. So the new notification has no effect on old Apps; a new App does not receive this notification from an old CLI, and the Window Host only has streaming estimates.
- For the shape and trigger rules, see "Model request metrics" in [V4 Conversation Telemetry Compatibility Specification](../monitoring/conversation-telemetry-v4.md). The App side subscribes via `IPixCodeAgentService.onDynamicModelRequestMetrics`.

## 11. Example plugin context-inspector

> Migration (2026-11-07, [Plugin Publishing](./plugin-publishing.md) §6): the source is in the marketplace repository `pixcode-plugins` under `ui-plugins/context-inspector`, installed from the plugin store, and the plugin id includes the marketplace id. The example and use case PLM-EXT-2C in z-code have been deleted; the host capabilities it asserted moved to fixture use case PLM-EXT-2B (see the mapping table in "Example plugin moved out" in the [Coverage Matrix](../testing/plugin-management-lifecycle-e2e-coverage-matrix.md)). The plugin's own page only covers build, manifest validation, and manual acceptance ([Plugin Publishing](./plugin-publishing.md) §6.1). The following is its design, recording how the host capabilities are used.

It previously lived in `examples/plugins/context-inspector/`, loaded via `plugins.dirs` in `~/.pixcode/cli/config.json` (user decision: a local plugin in the repository, not built in), and the plugin id was `context-inspector@inline`.

- To the left of the ring in the input box, it shows the `tok/s` of the current session's main-turn request (`composer.status`, set per session scope). It only shows the accurate value after the request ends (`phase: "final"`, provider-reported output tokens ÷ generation duration); streaming estimates are not shown, and the slot keeps the accurate value from the previous request (user decision, 2026-11-06: do not use estimates during output). The host's `models.onDidGenerate` still pushes streaming estimates (§10); this is the plugin's choice. The hover text is the model id, rate, output token count, and time to first token, localized to the App language (`ctx.env`: "N output tok · TTFT X s"); when the language changes, the extension rewrites the most recent text for each session via `env.onDidChange`. Clicking runs a command that opens the context view via `ctx.views.open`. When a session has not generated anything yet, no text is set and the slot is not shown (§6 "only shown when `text` is set").
- The "Extensions" section on the launch page opens the "Context Composition" view: model, stage (preview / latest request), estimated total and context window, remaining tokens, a proportion bar by category, and a category list (Chinese and English names, tokens, share). Expanding a category shows the entries taking the most space (tool names, skill names, instruction files), 8 by default, with the rest behind "Show N more". In draft state it shows a preview of the first request; after a formal session switches models it shows a preview of the next request; after a request it shows that request's composition.
- The view's numbers (user decision, 2026-11-06: the total aligns with the App input box usage ring):
  - Total: when the latest request has `providerContextTokens`, use it. It and the ring's "used" (V4 state `usage.contextWindow.usedTokens`, `renderableTaskUsage.used` in `packages/ui/src/chat-input-toolbar/contextUsage.tsx`) are calculated by the CLI with the same function from the same provider usage (`getModelUsageContextTokens`), so they are equal: input + this reply's output. The plugin does not calculate it itself by adding input and output again.
  - When only `providerInputTokens` is present (old CLI), the total uses it, which is less than the ring by this reply's output. When neither is present (preview, or the provider did not report usage), the total is the CLI estimate, marked "Estimated" beside it.
  - The used ratio, remaining tokens, and the blank segment of the proportion bar are all calculated from this total: remaining = `max(0, contextWindow - total)`.
  - Category tokens: the CLI estimate's share is apportioned to the provider's input (`round(category estimate × providerInputTokens / estimated total)`), and entries are apportioned the same way. The category column header is marked "Estimated".
  - "Latest reply": when `providerContextTokens - providerInputTokens` is greater than 0, a row is added at the end of the category list ("Latest reply"), which is the provider-reported output tokens, with no entries. It enters the next request's context.
  - The share column is all calculated against the total, so the rows add up to 100% (apart from rounding).
  - When the total uses provider numbers, a separate item at the bottom right shows the CLI's raw estimated total ("Estimated 27K") for comparison.
  - The CLI estimate and the provider count can differ a lot: in testing, one session estimated 27K while the provider reported 14K. Improving the estimator is out of scope this time.
  - The page writes the total's source into `body`'s `data-headline` (`provider` / `estimate`), `data-total` (total), and `data-estimated` (raw estimate); E2E reads the DOM and compares it with the ring.
- The view uses approach one (host helpers) and does not depend on the MCP SDK:
  - The tool `snapshot` returns `{ status, sessionId, isDraft, composition }`; the resource `ui://<pluginId>/context/state` is only a change signal.
  - The session the view looks at: when the instance scope is a session, it is that session (the sidebar follows the focused pane, and the host rebuilds the instance when the session changes, §8); when the scope is a workspace or the App, it takes the focused session within it.
  - Instances are registered in `onDidOpen` and removed on `onDidClose` (§16.11).
  - Refresh relies only on events: `context.onDidChange` hits the view's session, or the view target in `workbench.onDidChange` (session, whether it is in the report, whether it is a draft) changes, and the extension calls `view.notify`; after the page receives `resources/updated`, it calls `snapshot` again, with only one in flight at a time and notifications during that time merged into one after it finishes. No polling.
  - States: `ready`; `unsupported` (the session is in the workbench report but `context.get` returns `null`: an old App or old CLI, or the session has no usable model yet), and the page shows "The current version does not support context breakdown"; `unavailable` (the session is not in the report, such as a remote workspace); `no-session`. When a draft is first sent, the session is in the report the whole time (§16.11), so the page does not need to keep the previous composition.
- Page style: the language comes from hostContext's `locale` (starting with `zh` uses Simplified Chinese, otherwise English); colors, font sizes, and corner radii all come from hostContext style variables, updated with `host-context-changed` when the theme switches. The proportion bar and categories are in descending token order, and the color scale is generated from the proportion of the host foreground color in the background color (a higher proportion is darker, the same ordering rule as the ring), without hardcoding brand colors. Page state is written to `data-*` attributes on `body` and category rows; troubleshooting and E2E read the DOM.
- Build (before migration, in z-code): `node examples/plugins/context-inspector/build.mjs` uses the repository root's esbuild to bundle `src/extension.ts` into ESM `dist/extension.js`, and bundles the page script `src/view/main.ts` as IIFE inlined into `dist/view.html` (a sandboxed page cannot load other files in the plugin directory). Each build first clears `dist/`. The source has only type imports (`@pixcode/shared/extension-host`, `@pixcode/shared/pixcode-protocol-v4`), the output is self-contained, and the plugin directory needs no `node_modules`. The plugin root's `package.json` declares `"type": "module"` (the extension process loads `main` as ESM). `dist/` is not committed to git.
- Type checking (before migration): the example's `tsconfig.json` references `packages/shared` and compiles against the real `ExtensionContext` and `ContextComposition`; the root `pnpm typecheck`'s `tsc -b` list includes it. After migration, it installs `@pixcode-dev/plugin-api` from npm and builds in the marketplace repository; the root typecheck no longer includes it.
- The slot text has only numbers and units, common to Chinese and English; the hover text is localized via `ctx.env` (P2a, §16.11).

## 12. Lifecycle

### 12.1 Extension process

```text
       spawn
  ──────────────► ready ─────────────► Connected to Window Host
                    │
   Crash or hang ───────┤
                    ▼
   Within budget? ── Yes ──► Restart after backoff (gen + 1)
        │
        No
        ▼
     Stopped (no more automatic restarts; launch page shows "Extension stopped")
        │
   Reload ──────► Reset budget, restart (gen + 1)
```

- Each startup increments `gen` by one. Messages, connections, and view instances from old generations are all invalidated.
- Startup timing: it is started when the first Window Host reports the service ready (L0 `extension-host/window-ready`). Without a Window Host there is no plugin list, so starting it early is useless, and it does not enter the first window's startup critical path.
- States Main pushes to the Window Host: `starting` (starting: reading network settings, forking, not yet ready), `running`, `restarting` (backing off), `stopped` (budget exhausted).
- **Crash budget**: at most 3 automatic restarts within 5 minutes, with backoffs of 1s, 2s, and 4s; on the 4th crash it stops and does not restart automatically again. The limit is derived from the length of the backoff table; the two have only one source.
- **Liveness probe**: Main sends a probe via parentPort every 5 seconds. With no response 3 times in a row (15 seconds), it is judged hung: the process is killed and counted against the crash budget. The probe is answered by the extension process's event loop, so an extension with an infinite loop can also be detected. All builds behave the same (P1 does not support attaching a breakpoint debugger to the extension process).
- **Environment variable allowlist**: the extension process does not inherit the Window Host's environment (which contains telemetry credentials and OAuth configuration, `main/desktopRuntimeEnv.ts:160-172`). Only these are passed: `PATH`, `HOME`, `USERPROFILE`, `TMPDIR`, `TEMP`, `TMP`, `LANG`, `LC_ALL`, `LC_CTYPE`, `SystemRoot`, `windir`, `APPDATA`, `LOCALAPPDATA`, `NODE_ENV`, and `PIXCODE_PROCESS_LABEL=extension-host`. The allowlist is defined in one place in the supervisor. Proxy, No Proxy, and `NODE_EXTRA_CA_CERTS` are not in the allowlist and are injected only from the Settings page (see the next item).
  - Fact: the system also injects a small number of keys when a child process starts; they do not come from the Window Host's environment and contain no credentials. On macOS, testing found `MACH_PORT_RENDEZVOUS_PEER_VALDATION` (Chromium child process launcher) and `__CF_USER_TEXT_ENCODING` (CoreFoundation). The allowlist constrains the environment Main passes to the extension process; it does not clean up these system keys.
- **Network follows the Settings page** (P4 H3, §18.1): before each extension process startup, the supervisor reads the Settings page's HTTP proxy, No Proxy, and custom certificate once via Main's settings service (the same `~/.pixcode/v2/setting.json` the Window Host reads). The translation is the same as the CLI's for tool child processes (`apps/pixcode-cli/packages/adapters/src/network/subprocess-env.ts`):
  - Proxy: a bare `host:port` gets `http://` added, and `HTTP_PROXY`, `HTTPS_PROXY`, and the two lowercase forms are written. No Proxy: split on commas, drop empty items, and write `NO_PROXY` and `no_proxy`. The certificate path is written to `NODE_EXTRA_CA_CERTS`.
  - Only the Settings page is recognized (user decision, 2026-11-05): as with the CLI, the proxy, No Proxy, and certificate come only from the Settings page; if the Settings page is left blank, it connects directly and does not read same-named variables from the shell environment. Both cases are written (Node's environment proxy prefers lowercase); on Windows variable names are case-insensitive, so only one copy is written. If reading settings fails, a warn is logged and it is treated as blank (direct connection). Logs only record whether each item is configured by the Settings page, not addresses or paths.
  - When the extension process starts, before loading any extension, it calls `http.setGlobalProxyFromEnv()` once (provided by Node 24.21 in Electron 44, with no alternative needed); from then on, global `fetch` and `http(s).request` go through the environment proxy and respect No Proxy. This is global state and is called only by the host. If the proxy address is invalid, only the error code is logged, extensions still load, and requests connect directly. `NODE_EXTRA_CA_CERTS` is read by Node at process startup, and testing showed it takes effect in utilityProcess (Electron 44.7.0: an https request with a self-signed CA succeeded after setting it and reported `UNABLE_TO_VERIFY_LEAF_SIGNATURE` when unset; in PLM-EXT-H3, via a MITM proxy with a different CA in the environment, it reported `CERT_SIGNATURE_FAILURE`).
  - After changing settings, it takes effect via "Reload Extensions" (settings are re-read on each startup), and also on App restart. An extension plugin's MCP service is started by the CLI, and its network is injected by the CLI, not through here (§18.2 "Network").
  - Logs only record each item's source: `network proxy=settings|env|none noProxy=… ca=…`, and the extension process additionally logs `environment proxy: enabled|not configured`. Addresses and paths are not logged: a proxy address may contain a username and password.
  - Reading settings is asynchronous: the `starting` state is pushed before settings are read (meaning "starting, not yet ready"); if another restart or exit happens while reading, this generation is invalidated and no longer forks.
- **Planned restart**: when an activated extension's manifest changes (upgrade, manifest edit), Node cannot unload already-loaded modules, so the extension process asks Main to restart. A planned restart does not count against the crash budget.
- **Reload**: "Reload Extensions" is added to the `app` section of the command center (`packages/ui/src/quickpick/quickPickCommands.ts`), and the "Extensions stopped" row on the launch page also has this action. The chain: Renderer → `IExtensionsService.reload()` → Window Host sends via parentPort to Main → Main performs a planned restart and resets the crash budget. It does not go through the extension process, so it works even when the extension process is hung or stopped. When developing a plugin, use it after changing code instead of restarting the whole App.
- **Window Host disconnect**: capability calls return `host-unavailable` and subscriptions pause. Extension code keeps running, and dynamic values remain in extension process memory. After the Window Host is ready again, Main re-wires it, the extension process pushes a complete snapshot, and it re-subscribes to capabilities still being listened to.
- **Exit**: it joins `prepareAppQuit`'s parallel wrap-up (`main/index.ts:1287-1332`). Main sends dispose, extensions' `deactivate` share a 1-second budget, and Main force-kills after 1.5 seconds.
- **Logs**: the extension process sends logs via parentPort, and Main writes them with the `[extension-host]` prefix to `~/.pixcode/v2/logs/<date>.log`, following `hostLogRelay.ts`. The same line also enters the supervisor's ring buffer for the log console (§16.8).
- **Build**: following scheduler, add a tsup target (`tsup.config.ts:378-406`), `tsconfig.extension-host.json`, a dev ready marker, the E2E artifact list (`scripts/ensure-e2e-desktop-build.mjs:30-66`), and the module path in `desktopRuntimeEnv.ts`.
  - The resource role registration in `resourceManagerWindow.ts` is deferred: adding a role requires changing the shared `PROCESS_RESOURCE_ROLES` (`shared/src/processResourceTelemetry.ts`), i.e., the values of resource telemetry's `process_role`, which is a telemetry change and needs separate acceptance through the telemetry process. Until then, the extension process's resources count toward `chromium_other`.
  - Fact: scheduler currently has several inconsistencies — the dev ready marker's type does not include it (`tsup.config.ts:238`), `scripts/dev.mjs:14-16` only waits for three markers, and the production build cleanup list does not have it (`run-production-build.mjs:14-25`). The extension process does not copy these omissions.

### 12.2 Individual extension

- **Activation is a transaction**: registrations during `activate` are first buffered and take effect together after it returns successfully. If it throws or exceeds 10 seconds, everything is discarded, the extension enters `failed`, and it is not activated again in this extension process. The reason is written into the snapshot and visible on the launch page (§6).
- States: `resolved` → `activating` → `active`; or `failed`, `invalid` (manifest invalid), `incompatible` (`engines.pixcode` incompatible).
- Activation timing:
  - `onAvailable`: activated when the extension first appears in the plugin list in this extension process. App startup, installing or enabling while running, and after a planned restart or reload all satisfy this.
  - `onCommand`: activated when a command is first executed.
  - `onView`: activated when a view is first opened.

## 13. Plugin list and changes

- The Window Host uses `IPluginManagementService.listPlugins({ configScope: "user" })` to read enabled plugins and gives them to the extension process: plugin id, name, version, and root directory. Setting values are not sent with the declaration; extensions read them via the `settings.*` capability (§16.7). Filter conditions: `enabled`, `enabledSource` is not `workspace`, and the package is materialized (no `packageStatus: "missing"`). The Window Host reads each plugin's `plugin.json` and validates it, and the extension process only receives valid, compatible extension declarations (§16.1); in P1, the extension process read them itself. Manifest directory priority is the same as the CLI's (`.pixcode-plugin`, `.claude-plugin`, `.codex-plugin`).
- Each time Main wires them up (a new generation or a Window Host reconnect), the Window Host pushes the entire set of extension declarations once.
- Change signals come from successful returns of the Window Host plugin management service (§3.4). The Window Host re-reads the static table and re-pushes the entire set of extension declarations; the extension process compares them, activates newly appearing extensions, and deactivates disappeared ones; if an activated extension's declaration changes, it requests a planned restart (§12.1).

**Decision (confirmed)**: extensions have no workspace level and are global by default. Only **user-level enablement** is recognized. Reasons:

1. The extension process is unique across the whole App and belongs to no workspace, so it cannot do "enabled in workspace A, disabled in workspace B".
2. A remote workspace's plugin packages are on the remote host, and the local extension process cannot get them.
3. Workspace configuration can go into Git (`docs/plugins/workspace-level-plugin-architecture.md` §1). Letting a cloned repository decide which code a local resident process runs is too risky.

Workspace-level enablement still controls components loaded per session, such as MCP and skills; it just does not activate extension code.

## 14. Key points for later phases

Before starting work on each phase, first complete the corresponding design in this section, then implement it. New capabilities always find their backend per §3.5 and are added to the capability table per §7.2.

- **P2 plugin entry points, settings, and log console**: detailed design in §16.
- **P3 plugins operating sessions and the types package**: detailed design in §17.
- **P4 example plugin and documentation**: detailed design in §18. Developer documentation is deferred until after P3d.
- **Plugin publishing**: types package publishing, version thresholds, and moving the example plugin to the marketplace repository; see [Plugin Publishing](./plugin-publishing.md).
- **P5 exposing other capabilities**: plugin management, scheduled tasks, MCP configuration, models and providers; the backend for all of them is ① existing services (§3.5), with only rows added to the capability table. MCP configuration connects only to the Window Host's `IMcpSyncService`, not Main's copy, and no third copy is added.

## 15. Acceptance (P1)

New desktop E2E tests go in `packages/desktop/test/e2e/plugins/manual-review/pending/`, using an isolated HOME and `plugins.dirs` to load plugins. All must really pass on the desktop to count as complete.

| Item | Use case                                                                                           | Plugin                                                                                                                        |
| ---- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1–3  | PLM-EXT-2C (deleted 2026-11-07 when the example moved out); the host side is covered by PLM-EXT-2B | Example in marketplace repository `ui-plugins/context-inspector`, manual acceptance                                           |
| 4–10 | PLM-EXT-2A `plugin-extension-host-runtime.test.ts`, PLM-EXT-2B `plugin-extension-views.test.ts`    | Pure JS fixture plugins (infinite loop, invalid manifest, incompatible version, environment variables need dedicated plugins) |

Item 9's screenshots exist on both sides: 2C has the example's view and `composer.status`, plus the narrow toolbar collapsing; 2A / 2B have fixture plugins' slots, launch page, and views. For scenarios and evidence, see the [case catalog](../plugin-management-lifecycle-case-catalog.md) and the [Coverage Matrix](../testing/plugin-management-lifecycle-e2e-coverage-matrix.md).

1. In draft state, open "New Tab"; the Extensions section has "Context Composition"; after opening, it is an `extension-view` tab showing categories such as the system prompt and built-in tools, with non-zero values. **After opening the preview, the draft is still a draft** (it has not become a persistent session).
2. Send a message: during streaming, `tok/s` appears in the input box and changes; after it ends, it is replaced with the accurate value. The view refreshes automatically and a messages category appears.
3. Switch models: the view shows the new model.
4. Kill the extension process: it restarts automatically, and slots and views are rebuilt.
5. Hang and reload: a test plugin writes an infinite loop in a command. It is judged hung and restarted within 15 seconds; after triggering repeatedly until the budget is exhausted, the launch page shows "Extensions stopped"; after running "Reload Extensions" from the command center, it recovers.
6. Problem extensions are visible: a test plugin with an invalid manifest and one with an incompatible version show "Manifest invalid" (hover shows the field path) and "Version incompatible" respectively on the launch page.
7. Environment variables: a test plugin writes the key names of `process.env` to the log. The log contains only allowlisted keys.
8. Exit the App: the extension process ends within the exit wrap-up, with no leftover processes.
9. Light and dark theme, Chinese and English screenshots. Web and mobile remote control do not show slots.
10. Runtime evidence: the log contains the extension process lifecycle, activation, and contribution table generations. During streaming, the contribution table snapshot's `rev` increases only due to deltas, with no full snapshot pushes.

## 16. P2: Plugin entry points, settings, and log console

> User decision (2026-11-05): static declarations move to the Window Host; entry points are all written in the manifest's top-level `slots`; sensitive setting values are stored in a CLI private file; an extension can only get its own plugin's sensitive values.

### 16.1 Static declarations belong to the Window Host

P1 had the extension process read `plugin.json`, combining static declarations and dynamic values into one snapshot. After the extension process stops, the snapshot is cleared and all entry points disappear together. P2's entry points also include MCP App plugins with no extension code; they must not disappear because another extension hung.

| Data                                                                                                 | Sole owner                             |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Static declarations: `slots`, `extension` commands and views, manifest state (invalid, incompatible) | The Window Host's `extensions-service` |
| Extension runtime state (activating, active, failed) and slot dynamic values                         | Extension process                      |

```text
CLI plugins/list ──► Window Host: read each plugin's plugin.json (async), validate with the protocol module's schema
                      → static table {rev, plugins[manifest state, items, commands, views]}
                      ├──► Renderer: static table
                      └──► Extension process: only plugins with a valid, compatible extension (root directory, main, declared id)
Extension process ──► Window Host ──► Renderer: runtime state + dynamic values (gen/rev, same as P1)
Renderer: static table ⊕ runtime state ⊕ dynamic values → slots
```

- Extension process stopped: all static items display normally. Items whose target is an extension (view, command) show "Extension stopped", and clicking becomes "Reload". MCP App items are unaffected.
- The extension process no longer reads `plugin.json`. There is only one place that parses it.
- Re-read timing: plugin list changes (startup, successful plugin management returns) and "Reload Extensions". File changes are not watched.

Implementation (P2a, completed):

- **Reading and validation**: `extensions-service`'s `manifestReader.ts` asynchronously reads the first existing `plugin.json` in the CLI's directory priority order; the protocol module's pure function `resolvePluginManifest` validates it and generates one item of the static table and the extension declaration. Every plugin in the plugin list is in the table, including plugins without an `extension` key.
- **Static table shape** (`extension-host-protocol`'s `extensionStaticTableSchema`):

```ts
interface ExtensionStaticTable {
  rev: number; // monotonically increasing within one Window Host; replaced as a whole
  plugins: Array<{
    pluginId: string;
    name: string;
    version?: string;
    extension: // null when there is no extension key
      | {
          state: "ok";
          main?: string;
          activationEvents: string[];
          commands: StaticCommand[];
          views: StaticView[];
        }
      | { state: "invalid"; path: string; reason: string }
      | { state: "incompatible"; required: string; reason: string }
      | null;
    slotItems: Array<{
      id: string; // item global id
      pluginId: string;
      slot: ExtensionSlotId;
      order: number;
      icon?: string;
      title?: LocalizedText;
      target: { kind: "view" | "command" | "surface" | "tool"; id: string }; // view and command are global ids
    }>; // only usable items
    problems: Array<{ path: string; reason: string }>; // unusable items, unreadable manifests
    ignored: Array<{ path: string; reason: string }>; // unknown slot ids, diagnostics only
  }>;
}
```

- **Extension declarations** (`extensionDeclarationsSchema`, via `IExtensionHostChannel.setDeclarations`): one item per valid, compatible extension, `{ pluginId, version?, rootPath, main?, activationEvents, commands, views, slotItems }`, with the last three being local ids. The extension process uses it to judge whether `register` / `slots.update` / `open` were declared; if a declaration changes, an activated extension requests a planned restart. Setting values are not in the declaration (P2d deleted P1's leftover, never-used `userConfig`), and setting changes do not restart extensions.
- **Pushing**: the static table and contribution table travel on the same stream `IExtensionsService.onDynamicContributions`, with message `kind: "static"`. On subscribing, the current static table is received first, then the current snapshot (or `detached`). Re-reads and declaration pushes are serialized in the Window Host: a push at wiring time is queued after an in-flight re-read, so the extension process always receives the latest one. "Reload Extensions" first asks Main to restart, then re-reads, without waiting for the CLI.
- **Merging**: the Renderer's `extension-slots` holds only the three most recent data sets (static table, contribution table snapshot, extension process state), and merging happens only in `domain/slotSelectors.ts`: `selectSlotEntries(sources, slot, scope)` returns `{ item, pluginName, value, hostStopped }[]`. Items of extensions that failed activation are not returned (the problem row shows the reason); items whose dynamic value is `visible: false` are not returned; when the extension process is stopped, items whose target is an extension carry `hostStopped`. A new slot only adds one selector function; no second item table is maintained.

```text
Startup / plugin management success / reload
  └─ Window Host: listPlugins → read each plugin.json → resolvePluginManifest
       ├─ static table rev+1 ──onDynamicContributions {kind:"static"}──► Renderer: replace static table
       └─ extension declarations ──setDeclarations──► Extension process: compare, activate, deactivate
                                          └─ snapshot / deltas (runtime state, dynamic values)──► Window Host ──► Renderer
Renderer: selectSlotEntries(static table, snapshot, extension process state) → slot components
```

### 16.2 Manifest: top-level `slots`

```jsonc
{
  "name": "gitlab",
  "mcpServers": { "gitlab": {} },
  "ui": {
    "surfaces": [
      {
        "id": "panel",
        "server": "gitlab",
        "resourceUri": "ui://gitlab/panel",
        "availability": "session",
      },
    ],
  },
  "extension": {
    "engines": { "pixcode": "^1.0.0" },
    "main": "./dist/extension.js",
    "contributes": {
      "commands": [
        {
          "id": "search-mrs",
          "title": { "zh-CN": "Search merge requests", "en-US": "Search merge requests" },
        },
      ],
      "views": [
        {
          "id": "mrs",
          "title": { "zh-CN": "Merge requests", "en-US": "Merge requests" },
          "icon": "git-merge",
        },
      ],
    },
  },
  "slots": {
    "nav.primary": [
      {
        "id": "mrs",
        "title": { "zh-CN": "GitLab", "en-US": "GitLab" },
        "icon": "git-merge",
        "target": { "view": "mrs" },
      },
    ],
    "composer.mention": [
      {
        "id": "mr",
        "title": { "zh-CN": "Merge requests", "en-US": "Merge requests" },
        "target": { "command": "search-mrs" },
      },
    ],
  },
}
```

- `target` can have only one key: `view` (extension view id), `command` (extension command id), `surface` (`ui.surfaces[].id`), `tool` (a tool name of the plugin's MCP server). For the kinds each slot accepts, see §16.3.
- Referencing a `view` or `command` when the extension is invalid or incompatible: only this item is unavailable, with a field path; the plugin's other items work normally.
- Unknown slot id: ignore it and log a diagnostic, without making the plugin invalid (forward compatibility). Unknown fields within an item: that item is invalid.
- P1's `extension.contributes.slots` is deleted. No plugin has been published yet, so no compatibility is provided.

Implementation (P2a, completed):

- Each item in `EXTENSION_SLOTS` declares `targets` (accepted target kinds) and `maxItemsPerPlugin`; both manifest validation and rendering read it. P2a has only `composer.status` (command) and `sidePane.launcher` (view).
- Items `{ id, target, title?, icon?, order? }` are validated as strict objects. Unavailable cases and field paths: an unknown field within an item (such as `slots["composer.status"][0].titel`), exceeding the per-plugin limit (`slots["sidePane.launcher"][5]`), a duplicate id (`...[1].id`), a target not accepted by the slot or a referenced view/command being unavailable (`...[0].target.view`). Unavailable items do not enter the static table's `slotItems`; they are recorded in `problems`, and the Window Host logs a warn; unknown slot ids are recorded in `ignored`, with an info log.
- The launch page problem row also shows unavailable items (§6): when a plugin's `extension` has no problem and activation has not failed, it shows "Manifest invalid" and the first item's field path.

### 16.3 Slot catalog (P2)

| Slot                | Location                                    | Accepted target | Scope     | Per-plugin limit |
| ------------------- | ------------------------------------------- | --------------- | --------- | ---------------- |
| `composer.status`   | Input box, to the left of the usage ring    | command         | Session   | 1                |
| `sidePane.launcher` | "Extensions" section on the launch page     | view            | Workspace | 5                |
| `nav.primary`       | Left navigation, below "Plugin Marketplace" | view, surface   | App       | 1                |
| `file.viewer`       | When opening a file                         | view, surface   | Workspace | 5                |
| `composer.mention`  | Input box `@` panel                         | command, tool   | Session   | 3                |

Opening rules (different timing, same shape):

- `view`: opens an extension view tab (§8).
- `command`: executes an extension command. A command can return a JSON value, which the Window Host validates against the slot's schema.
- `surface`: opens an MCP App page, which requires a session. If the focused pane has a session, use it; if not, first enter the root draft and then open it (existing `handleOpenDraftPluginUi`, `app-shell/WorkspaceShellLayout.tsx:1433-1449`). In a remote workspace or when there is no plugin sandbox, the existing "not supported" prompt is kept.
- `tool`: used only for `composer.mention`; see §16.6.

Implementation (P2b):

- `EXTENSION_SLOTS` adds `nav.primary` (view, surface, App, 1 item per plugin) and `file.viewer` (view, surface, Workspace, 5 items per plugin). A slot's own item fields are written in the catalog item's `itemFields` (`file.viewer`'s `fileExtensions`); manifest validation reads them from the catalog and does not hardcode slot ids elsewhere.
- A `surface` item is only shape-validated in the Window Host; it does not check whether this id exists in `ui.surfaces`: the owner of MCP App pages is the CLI (`IPluginUiBridgeService.listSurfaces`), and the Window Host does not parse another copy. If it is not found when clicked, the existing "unavailable" prompt is kept (`settings.plugins.store.ui.unavailable`).
- There is only one place for the flow that opens a `surface` (`extension-slots/adapters/useOpenSlotSurface.ts`), using the same set of primitives as the plugin marketplace uses to open its UI:
  1. No plugin sandbox, no `pluginUiBridgeService`, remote workspace: show "Unsupported" (`settings.plugins.store.ui.unsupported`).
  2. `listSurfaces` looks up the page by plugin id and surface id.
  3. The focused pane has a session (`usePluginUiPaneTarget`; for a draft, the prewarm session): open a `plugin-ui` tab in that session.
  4. No session (for example, the main view is not chat, or the prewarm is not ready yet): hand off to the Shell's `handleOpenDraftPluginUi`, enter the root draft first, and the draft's `SessionPane` opens it after the prewarm session is ready.

```text
Click a surface entry
  ├─ Unsupported (no sandbox / no bridge / remote) ──► show "Unsupported"
  ├─ listSurfaces finds nothing ─────────────────────► show "Unavailable"
  ├─ Focused pane has session S ─────────────────────► openPluginUi({ parentSessionId: S })
  └─ No session ─► handleOpenDraftPluginUi ─► startDraft + requestPluginUiOpen
                                              └─ SessionPane: prewarm session ready ─► openPluginUi
```

### 16.4 `nav.primary`

- Rendered in `ProjectSidebarNavigation` after "Plugin Marketplace" (`project-sidebar/ProjectSidebarNavigation.tsx:52-64`), one entry per plugin, sorted by title.
- Clicking opens it in the right panel, does not switch the main view, and does not add a `WorkspaceMainView`. There is no selected state.
- Hidden in mobile remote-control mode, the same as "Automation" and "Plugin Marketplace" (same file `:37`).

Implementation (P2b):

- Slot component `NavPrimarySlot` (`extension-slots/components/`). `ProjectSidebarNavigation` only mounts it after "Plugin Marketplace", and does not mount it for mobile remote control. The Shell gives it three things through the sidebar props' `navPrimarySlot`: the current task id (the Shell session from `usePluginUiPaneTarget`), `handleOpenDraftPluginUi`, and returning to the chat main view. When there is no extension facade (Web), the component does not render.
- Entries: `selectNavPrimaryItems` (`domain/slotSelectors.ts`) takes them from `selectSlotEntries` (entries with `visible: false` are not shown, view entries of extensions that failed to activate are not shown, and entries are not shown when a view target finds no view declaration). Title: entry `title` → view title (view target) → plugin name; `sortNavPrimaryItems` sorts by title in the current language, and by plugin id when titles tie. Icons are rendered only from the allowlist. The hover tooltip takes the dynamic value `tooltip` (App scope).
- Click: if the main view is not chat, return to chat first, then open. Fact: the right panel is shown only in the chat main view (`useAnimatedResizablePanel({ open: workspaceMainView === "chat" && isSidePaneOpen })` in `app-shell/WorkspaceShellLayout.tsx`), so a tab opened while staying in Automation or Plugin Marketplace would not be visible. This is not a new main view, and there is no selected state. A `view` opens an extension view tab (the same entry point as a start-page entry); a `surface` follows the flow in §16.3.
- Extension process stopped: `view` entries are shown as usual, with a `bg-tag` "Stopped" and "Reload" (the navigation row is narrow, so short labels preserve the title; the hover tooltip and accessible name are the full "Extension stopped · Reload"), and clicking reloads the extension; `surface` entries are unaffected and open the page as usual (§16.1).

### 16.5 `file.viewer`

Entries have one additional field, `fileExtensions` (such as `[".csv"]`, case-insensitive). When a file is opened, look for a viewer in order (`handleOpenCodeViewer` in `hooks/useAppPanels.ts`):

1. The existing official `.xlsx` route (`plugin-ui/officeViewerOpen.ts`); this version does not migrate it.
2. A viewer declared by a plugin. When multiple plugins declare the same extension, take the first by plugin id in lexicographic order, and log one warn.
3. The existing built-in preview and code viewer.

- Only takes effect for files in a local workspace. Remote workspaces skip step 2.
- `view`: one view instance and tab per file (the key includes the file's relative path), and the title is the file name. The view instance has an additional `view.input = { kind: "file", path, workspace }`.
- `surface`: follows the Office route's flow, with the routing table changed to "built-in `.xlsx` constant + manifest declarations". After the page is ready, call the page's `open_document({ path })` tool. This is the MCP App viewer's convention, and the developer documentation states it clearly.

Implementation (P2b):

- Manifest field: `fileExtensions` is 1–20 extensions, each starting with `.`, followed by letters, digits, `.`, `_`, `-` (such as `.csv`, `.tar.gz`). When it is missing or malformed, that entry is unavailable, with a field path (such as `slots["file.viewer"][0].fileExtensions[0]`); if an entry in another slot writes it, it is judged unavailable as an unknown field. Entries in the static table carry lowercased `fileExtensions`.
- Lookup: `selectFileViewer(sources, filename, workspace)` (`extension-slots/domain/slotSelectors.ts`) is computed once when a file is opened, reading the most recent copy in the store at the time `useFileViewerRouter` is called (without subscribing for rendering). Within the same plugin, take the first (by `order`, id); when multiple plugins declare the same extension, take the first by plugin id in lexicographic order, logging warn only once per static table (`[extension-slots] file viewer conflict`). When the extension process is stopped, `view` entries do not participate in selection (the view cannot be opened); when there is no other available entry, go to step 3. Extensions that failed to activate are not returned in the first place. A file name ending with one of an entry's extensions counts as a match (such as `.tar.gz`), without preferring the longest extension.
- Wiring is only in one place in the file routing of `useAppPanels.ts`: `handleOpenCodeViewer` and navigation inside the file-manager tab (`handleNavigateFileManager`) share it, and both are "open file".
- Local workspace only: the same judgment as the `.xlsx` route (the file belongs to the current Shell's local workspace, with no remote session), with strict relative-path resolution (`resolveOfficeViewerDocumentPath`; when outside the workspace or out of bounds, go to step 3).
- `view`: tab id `extension-view:<view global id>:file:<relative path>`; opening the same file again focuses the same tab; the title is the file name; the icon is taken from the view declaration. The tab carries `input = { kind: "file", path: <relative path>, workspace }`, `prepareView` brings it to the Window Host, and the Window Host validates it against the protocol's `extensionViewInputSchema` and then hands it to the extension process through `openView`, so the extension receives `view.input` (`ViewInstance.input`; absent when opened from the start page or `views.open`). `path` is a workspace-relative posix path, and the absolute path is `workspace.workspacePath` plus it.
- `surface`: the same flow as `.xlsx`. Routing table = `matchOfficeViewerSurfaceRoute` (built-in constant, checked first) + manifest declarations. A session is required (the focused pane's session; for a draft, the prewarm session); when there is none, go to step 3, the same as `.xlsx`. Tabs are instantiated per file (`instanceId: file:<relative path>`); after the page is `running`, the host calls `open_document({ path: <relative path> })` once on its behalf, and the result is delivered to the page through `ui/notifications/tool-result`; if the tool errors, the call throws, or the page is not ready within 30 seconds, fall back to step 3.
  - The panel side originally subscribed to pending files only for Office's surface id (`isOfficeViewerSurfaceId`). After manifest declarations were added to the routing table, that judgment is removed: each surface tab subscribes by its own tab id, and only a queued tab receives a file.
- Tool calls go through the CLI's `mcp/uiCallTool`, the same as the page calling a tool itself, and may first request authorization under the session's permission rules.

```text
Open a file (handleOpenCodeViewer / file-manager navigation)
  ├─ 1. .xlsx built-in constant ──────► official spreadsheets panel (unchanged)
  ├─ 2. Plugin viewer (local workspace, relative path resolvable)
  │     ├─ view ────► extension-view tab (one per file, view.input = {kind:"file", path, workspace})
  │     └─ surface ─► plugin-ui tab (one per file) ─ page running ─► open_document({ path })
  │                                                    └─ error / timeout ─► 3
  └─ 3. Built-in preview and code viewer
```

### 16.6 `composer.mention`

- The `@` panel adds one group per entry, and the group name is the entry title. Candidate shape: `{ id, label, description?, icon?, insertText }`, at most 50 items, with `insertText` at most 4000 characters.
- After selection, insert a mention block, serialized as the original `insertText` text (`mentions/promptSerialization.ts`). The CLI does not change; it receives plain text.
- `command` (extension): Renderer → `IExtensionsService.provideMentionItems({ entry, query, scope, seq })` → extension command, with argument `{ query }`, returning candidates.
- `tool` (MCP App): a session is required (a draft uses the prewarm session). New CLI method `plugins/mentionItems { sessionId, pluginId, tool, query }`; the CLI calls the plugin's tool on that session's MCP connection, returns `structuredContent.items`, and validates it against the schema. When an old CLI returns method-not-found, this group is not shown.
- Cancellation is not designed. Each query carries an incrementing `seq`, and the Renderer only adopts the latest result.

Implementation (P2c):

- **Slot catalog**: `composer.mention` accepts `command` and `tool`, is session-scoped, with 3 entries per plugin. Catalog items have an additional `commandResult`: the schema for a command target's return value. Here it is `pixcodePluginMentionItemsSchema`, the same one the CLI uses to validate tool results (the `plugin-host-queries` module). Slots without `commandResult` ignore a command's return value (clicks on `composer.status` remain as before).
- **Command arguments and return value**: `CommandCall` gains `args?`, and `composer.mention` passes `{ query }`. The command returns an array of candidates. The `extension-host` channel's `executeCommand` is changed to return the command's return value (input `commandInvocationSchema` = the Renderer's `{ commandId, scope }` plus `args`). The return value is brought back as JSON; when it cannot be serialized, treat it as `undefined` and log one warn, otherwise the RPC reply fails and even a click errors. Calls with arguments are keystroke-level queries, and the extension process no longer logs `run command` info for them.
- **Facade**: `IExtensionsService.provideMentionItems({ entry, query, scope, seq })` returns `{ seq, status: "ok", items } | { seq, status: "unsupported" } | { seq, status: "error", code }`. The schemas for the input and result are in the protocol module `mention.ts`. Errors are not thrown to the Renderer: `@pixcode/rpc` carries only error text across processes, and the Renderer needs to branch by code. The Window Host only recognizes available `composer.mention` entries in the static table (otherwise `not-declared`):
  - `command`: extension process not connected → `host-unavailable`; command throws → `command-failed` (the reason is in the extension log); return value does not conform to the schema → `invalid-result` (the warn logs only the schema path).
  - `tool`: the request carries `invalidateConnectionOnTimeout: false`: the first call may wait in the session for user approval, and waiting a long time does not mean the CLI is stuck, so the protocol client's default timeout (3 minutes) only fails this query and does not reclaim the workspace's CLI. Scope is not a session → `no-session`; `getPluginMentionItems` returns `supported: false` (old CLI) → `unsupported`; the CLI error's `data.code` is brought back as-is (such as `plugin_mention_tool_denied`); the session is not in the CLI's memory (`-32004`) or there is no running CLI → `session-unavailable`.
  - Logging: one debug per query (entry, target kind, seq, item count or error code, duration); errors also log one warn (entry and error code). Neither logs the query or candidate content.
- **Renderer** (`extension-slots/adapters/useComposerMentionSlot.ts`): each entry holds only "the most recently issued query (key and seq)" and "the most recently adopted result".
  - Query key = scope + query. A new query is issued only when the key changes; a result is adopted only if its seq is still that entry's latest seq, and earlier results arriving late are discarded.
  - While a new query is in flight, continue showing the last adopted candidates; when there is no result yet, show loading.
  - Closing the panel does not clear results, and the same key is not reissued. Reason: the first `tool` call pops an approval in the session, the approval card replaces the input box, the editor loses focus, and the `@` panel closes with it. If reopening reissued the query, after a denial or "Allow once", every open would pop approval again and the result would never be seen. Cost: typing exactly the same query again in the same input box shows the last result; typing one more character re-queries.
  - Do not show this group: `unsupported`, empty results; a `tool` entry with no session or in a remote workspace (the extension facade is on the local Host, and a remote session is not in the local CLI). A `command` entry works as usual in a remote workspace (the extension runs locally).
  - Errors: one line inside the group (`plugin_mention_tool_denied` shows "Plugin tool call denied", other codes show "Failed to load candidates"), without affecting other groups. Extension process stopped: a `command` group shows one line, "Extension stopped", and issues no query.
  - Entries come from `selectComposerMentionEntries` (`domain/slotSelectors.ts`). Group name: entry title → command title (`command`) → plugin name. Queries depend only on the entry id list and do not re-query incrementally with dynamic values. Command scope shares `composerCommandScope` with `composer.status`.
- **`MentionPlugin`** adds only one candidate source (`extension-slots/adapters/useExtensionMentionGroups.ts`, candidate rows in `components/ExtensionMentionOptionContent.tsx`), only in the `@` panel, using the immediate query (not the built-in groups' deferred query: when the panel has just opened, the deferred value is still the previous empty string, which would issue one extra query, and a tool entry would pop one extra approval because of it): groups are placed after the built-in groups and always show the group name (`MentionResultGroup.showHeader`). Candidate rows: allowlisted icon + title + description; duplicate candidate ids within the same group keep only the first item. After selection, insert a mention block of the `extensions` category: it shows `label`, with the plugin icon and plugin color scheme, and serializes as the original `insertText` text.

```text
Type @query (MentionPlugin, deferred query)
  └─ useComposerMentionSlot: scope + query changed → that entry's seq + 1, recorded as the latest
       └─ IExtensionsService.provideMentionItems({ entry, query, scope, seq })
            Window Host: look up composer.mention entries in the static table
              ├─ command ─► extension process executeCommand({ commandId, scope, args: { query } })
              │               └─ return value ─► validated by EXTENSION_SLOTS["composer.mention"].commandResult
              └─ tool ────► IPixCodeAgentService.getPluginMentionItems (CLI plugins/mentionItems,
                            the session's authorization chain; the first call may pop approval in the session, and the request keeps waiting)
            ◄─ { seq, status: ok | unsupported | error }
  Renderer: seq is still that entry's latest → adopt; otherwise discard

Known limitation (CLI, runtime evidence in PLM-EXT-P2C): a draft's prewarm session is not persisted, so when "Always allow for this project" is chosen, the CLI allows only this once and logs `Project permission update skipped without persisted session`, and the next query in the same session still asks. It is remembered per project only after the first message is sent.

Approval and panel (first tool call):
  @q ─► query seq=1 ─► session pops approval, input box hidden, panel closes (result retained, not cleared)
        user responds ─► seq=1 result arrives, still the latest → adopt
        return to the input box, panel reopens, key unchanged → do not reissue, show the result directly (or "Denied")
```

### 16.7 Plugin Settings

- The settings UI follows the existing `settings/PluginConfigControls.tsx` and does not need a session.
- For storage of sensitive values, see the CLI spec "Sensitive Option Storage" (`apps/pixcode-cli/docs/design/v2/plugin-compat.md`).
- The capability table adds two rows, both acting only on the caller's own plugin (the gateway injects the plugin id; the input has no plugin id):

| id                     | kind      | Backend | Return / Event                                                                       |
| ---------------------- | --------- | ------- | ------------------------------------------------------------------------------------ |
| `settings.get`         | call      | service | User-level effective values, including sensitive values (`plugins/readUserOptions`)  |
| `settings.onDidChange` | subscribe | service | `{ values }`, triggered after this plugin's settings are saved or reset successfully |
| `settings.update`      | call      | service | Writes this plugin's user-layer settings (P4 H1, §18.1)                              |

- When an old CLI has no `plugins/readUserOptions`, `settings.get` returns only non-sensitive values and logs one warn.
- Sensitive values cross the same process boundary as in §7.3: other extensions can theoretically read them. The authorization UI and developer documentation state this clearly.

### 16.8 Log Console (P2e implemented)

Implementation (P2d):

- **Capability table**: `settings.get()` returns `{ values }`, and `settings.onDidChange` events are also `{ values }`; `values` is `Record<string, string | number | boolean>`. Neither row has input: the gateway hands the caller's plugin id (`CapabilityCallContext.pluginId`) to the handler. This is attribution, not a security boundary (§7.3).
- **Backend** (`extensions-service/settingsBackend.ts`, ① calls existing services):
  - `get(pluginId)`: uses the reader inside the Window Host process, `getPluginUserOptionsReader(services)` (passed in through `createWindowHostExtensions`' dependency `userOptionsReader`), to call `plugins/readUserOptions`. The reader is not on any RPC channel; structurally, only the capability gateway can use it.
  - Old CLI (the reader returns `supported: false`) or no reader: take non-sensitive values from `plugins/list` (user view): manifest defaults (non-sensitive keys) ⊕ `configuredOptions`. The whole Window Host logs warn only once.
  - `onDidChange(pluginId)`: pushes only to that plugin's subscribers; when there are no subscribers, it does not read values. It does not push an initial value after subscription; the extension calls `get` first.
  - No values are logged. Logs contain only the plugin id and key count.
- **Signal**: the plugin management service's success signal carries the action, plugin id, and scope: `onMutationSucceeded({ action, pluginId?, scope? })` (`action` is the same name as the telemetry action). After the Window Host receives it, it re-reads the static table as before; when the action is `configure` or `reset_config` and the scope is not `workspace` (extensions only recognize the user layer), it then notifies that plugin's settings subscribers. Notifications run serially (read values first, then push), with a later one queued after the earlier one, so subscribers last receive the newest values.
- File changes are not watched: directly editing `~/.pixcode/cli/config.json` or `plugin-secrets.json`, or changing settings with the CLI, does not trigger `onDidChange` (consistent with when the static table is re-read).

```text
Save on the settings page (PluginConfigControls → IPluginManagementService.configurePlugin, scope user)
  └─ CLI plugins/configure: sensitive keys write plugin-secrets.json (0600), ordinary keys write config.json
  └─ success ─► onMutationSucceeded({ action: "configure", pluginId, scope: "user" })
       Window Host / extensions-service
        ├─ re-read the static table (unchanged)
        └─ settings: that plugin has subscribers ─► readUserOptions(pluginId) ─► onDidChange { values }
Extension: ctx.settings.get() ─► capability gateway (injects the caller's plugin id) ─► readUserOptions(this plugin)
                                                   └─ old CLI: non-sensitive values from plugins/list (warn once)
```

### 16.8 Log Console

```text
Extension process ──parentPort──► Main supervisor: ring buffer (latest 2000 entries, each ≤ 4KB) + writes the log file (unchanged)
                           │ appended entries are pushed in batches per event loop (setImmediate), without a timer
                           ▼
                        Window Host: forwards only ──► Renderer
                           IExtensionsService.getLogs({ sinceSeq? })   snapshot
                           IExtensionsService.onDynamicLogs            append
```

- The buffer's sole owner is Main. Logs remain after the extension process crashes. Entry: `{ seq, ts, level, gen, pluginId?, message }`, including the supervisor's lifecycle lines (with no plugin id).
- The Renderer records the last `seq`. When it receives a non-consecutive `seq` (for example, after the Window Host reconnects), it fills the gap with `getLogs({ sinceSeq })`.
- Sidebar tab type `extension-logs`, workspace-level, with visibility rules following `developer-tools`, one per pane. Entry points: the "Extension Logs" row in the start page's "Extensions" section, and "Open Extension Logs" in the command center.
- UI: filter by plugin and level; auto-scroll to the bottom can be toggled; "Clear" clears only the view; can copy. Monospaced font, following `DESIGN.md`.

Refinement (P2e):

```text
Main supervisor                     Window Host (forwards only)                 Renderer log store
────────────                    ─────────────────────                 ───────────────────
                                                                       ① subscribe to onDynamicLogs
                                                                       ② getLogs({})
               ◄─ logs-request {requestId} ───────────────────────────
  replies with the whole buffer at once ─ logs-snapshot {requestId, entries, lastSeq} ─────►  replace entirely, lastSeq = the reply's lastSeq
                                                                       (batches between ① and the ② reply are queued first, then merged by seq with deduplication after the reply)
  append seq=n+1… ──setImmediate──► logs {entries} ───────────────────►  first entry = lastSeq + 1 → append
                                                                       first entry > lastSeq + 1 (for example, Window Host reconnects)
               ◄─ logs-request {requestId, sinceSeq: lastSeq} ────────  → getLogs({ sinceSeq }) fills the gap, discard this batch
  replies at once with everything after sinceSeq ──── logs-snapshot ────────────────────►  the fill result prevails: entries squeezed out of the ring buffer are no longer filled
```

- Entry sources: extensions' `ctx.log.*` (with plugin id); the extension process's own logs, uncaught errors not attributed to a plugin, and each line of the extension process's stdout/stderr (starting with `[stdout]` / `[stderr]`, with no plugin id); the supervisor's lifecycle lines (fork, status, wiring, exit, backoff, hang, budget exhausted, planned restart, reload, with no plugin id). Extensions' `console.debug/log/info/warn/error` inside a plugin attribution context (activation, commands, listeners, and views are all inside it) are converted into logs with the plugin id, with the level mapped by method; output outside a plugin context (the host itself, dependency libraries) remains `[stdout]` / `[stderr]` lines.
- `seq` increments from 1 within Main's lifetime; `ts` is the time Main received it (milliseconds); `gen` is the extension-process generation that line belongs to (supervisor lines take the generation they describe). `message` does not contain the log file's `[extension-host] gen=N [pluginId]` prefix; when it exceeds 4KB (UTF-8 bytes), it is truncated, with `…[truncated]` added at the end. The log file still writes the full content, with its format unchanged.
- Only the warning for a failed parentPort send is written to the log file and not into the buffer: putting it in the buffer would trigger another push, forming a loop when sends keep failing.
- Push targets are the same as status pushes: every Window Host that has sent `window-ready` (the product has only one window). When there is no ready Window Host, entries go only into the buffer.
- `getLogs` is one request/reply from the Window Host to Main (`extension-host/logs-request` / `extension-host/logs-snapshot`, paired by `requestId`). Main replies as soon as it receives it, without waiting; the Window Host keeps no copy, and in-flight requests fail when it exits or is rebuilt. There is no timeout.
- Renderer: one log store per `IExtensionsService`, subscribing when the first log tab mounts and unsubscribing when the last unmounts (content unmounts when the sidebar collapses, and a snapshot is taken again after it expands). At most 2000 entries are kept. When taking a snapshot fails, queued batches are discarded and retried when the next batch arrives, without a timed retry.
- "Clear" records the current `lastSeq`, and afterward only newer entries are shown; closing and reopening the tab, or collapsing and expanding the sidebar, preserves it until the Renderer reloads. It does not affect Main's buffer or the log file. Filtering and auto-scroll are state inside the tab, returning to defaults after the tab content unmounts (all sources, all levels, auto-scroll on).
- Filtering: sources are "All sources", "Extension process" (lines with no plugin id), or a plugin id (listing plugins that appear in the current entries); levels are "All levels", "Warning and above", and "Errors only". Copy the currently filtered entries, one per line as `time level [source] message`.
- The start page's "Extension Logs" row is shown only when the static table has a plugin with `extension` (any manifest status) or the extension process is stopped: with no extensions, the buffer contains only supervisor lines and is not very useful. The command center's "Open Extension Logs" is present whenever there is an extension facade (desktop local Host), the same as "Reload Extensions".
- Nothing extra is output: the UI shows only logs written by extensions and the host themselves, and does not show environment variables or configuration.

### 16.9 Module Placement

| Module                    | P2 additions                                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------------------- |
| `extension-host-protocol` | Top-level `slots` schema, target, three new slots, mention candidates, log entries, two `settings.*` rows |
| `extensions-service`      | Manifest reading and static table, mention routing, settings backend, log forwarding                      |
| `extension-host`          | Receives declarations given by the Window Host and no longer reads the manifest; command return values    |
| `extension-slots`         | Navigation grouping, file-viewer routing, `@` grouping, log tab                                           |
| CLI                       | `plugins/readUserOptions`, `plugins/mentionItems`, private file for sensitive values                      |

Existing files only gain wiring: `ProjectSidebarNavigation` (one slot component), `handleOpenCodeViewer` (one lookup), `MentionPlugin` (one candidate source), and tab-type registration in `workspaceSidePane.ts` and elsewhere.

### 16.10 Steps and Acceptance

Each step runs through E2E on desktop before moving to the next step:

1. **P2a refactor** (completed): static declarations moved to the Window Host, and the manifest changed to top-level `slots`. All three P1 cases (PLM-EXT-2A, 2B, 2C) were rerun and passed; new assertions: after the extension process stops, the start page's problem rows and static entries remain, and entries with extension targets show "Extension stopped" and "Reload" (neither of P2a's two slots accepts an MCP App target, so assertions for MCP App entry points are added with P2b); when a draft is first sent, the on-screen session report has no gap; the example's hover tooltip follows the App language. At the same time, fix the three P1 API problems exposed by the context-inspector example (§16.11).
2. **P2b navigation and file viewer** (completed, PLM-EXT-P2B): one fixture each for the two target kinds, extension view and MCP App page; try both drafts and formal sessions; `.xlsx` still follows the official route. First split the view's six methods into `IExtensionViewsService` (§8), and PLM-EXT-2A, 2B, and 2C were rerun and passed.
3. **P2c `@` entries** (completed, PLM-EXT-P2C): one group each for an extension command and an MCP App tool; rapid consecutive input adopts only the latest result; after selection, the sent text is exactly `insertText`.
4. **P2d settings** (completed, PLM-EXT-P2D): the CLI first wrote 7 tests according to the spec and then implemented; E2E: after a sensitive value is saved, it is not in `config.json`, the extension's `settings.get` can obtain it, and another plugin's `settings.get` cannot.
5. **P2e log console** (completed, PLM-EXT-P2E): extension logs appear in real time; old logs remain after the extension process is killed; filtering and clearing. PLM-EXT-2A was rerun and passed.

### 16.11 API Problems Exposed by the P1 Example (fixed together in P2a)

When writing context-inspector, the plugin author had to work around three host problems. The example is a template other plugin authors copy, and these workarounds would be copied out, so fix them at the source (P2a completed, and the workarounds in the example and fixtures have been removed):

| Problem                                                                               | Workaround in the example                                                            | Fix                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Views have no "open" callback                                                         | Register the view instance only when the page first calls a tool or reads a resource | Add `onDidOpen?(view)` to `ViewDefinition`; in writing style two, the factory itself is the open callback, unchanged                                                                                                                                                                                                                                                                                           |
| When a draft is first sent, the Renderer's report has no such session for about 360ms | The plugin itself judges "temporarily not on screen" and ignores this change         | Investigate the handoff process at the source of the Renderer report (prewarm session becomes a formal session) so the pane's session does not disappear during the handoff; remove the corresponding workarounds in Window Host view rebuilding and in the example. The data pump's "subscribe by workspace, only grows" has another reason (workspaces off screen still have in-flight requests), so keep it |
| `ctx` cannot obtain the App language                                                  | Slot hover tooltips can only write neutral text                                      | Add `env.get` (call, renderer) returning `{ locale }` and `env.onDidChange` (subscribe) to the capability table. The language exists only in the Renderer, following `workbench`'s report path                                                                                                                                                                                                                 |

Fix record (P2a):

- **`onDidOpen`**: `viewHost.ts` calls `ViewDefinition.onDidOpen(view)` after the instance is registered and before connecting the server; when it throws, this open fails, and the already-registered `onDidClose` still runs as usual. The example and fixtures now register instances here.
- **Draft first-send handoff**: the root cause is in the Renderer's prewarm coordinator (`promote()` in `v4/composer/useDraftSessionPrewarm.ts`). After the first `sendText` is accepted, it detaches the draft slot and at the same time pushes `null` to subscribers, so the pane's `prewarmSessionId` is cleared immediately; the formal `sessionId` arrives only after the Shell commits the new task (after the task tree refreshes, `onSessionCreated`, then bound by the Shell). E2E runtime log (`desktop-e2e-20261105023450754-p85419-f37b6e75780fb657`):

```text
03.435  promote sess_2626…                 prewarm binding cleared
03.443  effective=null (sessionId=null, prewarm=null)  lease falls back to keep_warm
03.460  workbench report {"sessions":0}
03.480  commit (commitCreatedTask waits for the task tree to refresh)
03.703  effective=sess_2626… (sessionId arrives)  lease taken back from keep_warm
03.704  workbench report {"sessions":1,"drafts":0}
```

Fix: `promote()` only detaches the slot and no longer notifies current subscribers; the pane retains the promoted binding until the formal session is bound (prewarm deactivated, generation changes). `useSessionPaneLease` was originally designed around "draft promotion reuses the prewarm lease", and this gap made it ineffective. After the fix, the extension view tab's "reuse the previous session in the same workspace", the example `targetKey`'s `null` branch, and the page's "keep the previous composition for the same session" were removed. The data pump's "subscribe by workspace, only grows" is kept (workspaces off screen still have in-flight requests).

- **`env`**: add `env.get` (call, renderer) and `env.onDidChange` (subscribe, renderer) to the capability table. The Renderer's `ExtensionViewsProvider` calls `IExtensionsService.reportEnv({ locale })` when the language changes, and the Window Host's `envState.ts` holds only the most recent copy. `env.get` throws `host-unavailable` when the Renderer has not reported yet (the same as `views.open`); `env.onDidChange` first receives the current value after subscription.

## 17. P3: Plugins Operating Sessions and the Type Package

> User decision (2026-11-05): plugins are full clients on the same level as mobile remote control; reads go through the plugin's own connection, writes go through the session-control facade, and all 12 actions are open; each plugin has one project for the sessions it creates; the caller is a "client" in type terms; write scope is consistent with the model's cross-session tools; enabling any extension with code requires confirmation; when unauthorized, the extension activates as usual and calls report `not-granted`; visible identification and auditing must be done.

### 17.1 Overview

```text
Extension ctx.sessions.*
   │ call / subscribe (capability table: 12 write actions + 4 reads)
   ▼
Window Host gateway: look up table → validate → has the manifest declared the tier (not-declared) → has the user authorized it (not-granted) → audit
   ├─ Write: AppControlService.bindClient(...)   shares the same facade as the model's cross-session tools
   │        connectionId = extension-host:<gen>:<pluginId>   when the generation changes, writes on the old connection are rejected
   │        messages carry source {kind:"extension", pluginId}, persisted by the CLI → desktop and mobile show "From plugin X"
   │        createSession without a project specified → placed into that plugin's project
   └─ Read: one in-process connection scope per generation (replayable delivery)
            session mirrors are shared among plugins by session, and released as a whole when the generation changes
```

### 17.2 Callers: Session Class and Client Class

Facts: `bind()` must read the caller's own session (`services/src/app-control/index.ts:303-313`); self_wait compares only against the caller's root session (`session-control/src/application/common/wait.ts:43`); write authorization reaches only this Host (`index.ts:316`).

- `session-control`'s App context divides callers into two classes: `session` (the model, current behavior unchanged) and `client` (a trusted non-session client). `rootSession` exists only on the `session` class; self_wait is checked only for the `session` class; `boundary.ts` is changed to read the discriminating field. The CLI context is unchanged.
  - Implementation (P3a): the discriminating field is `caller`. The session class's `caller` may be omitted (omission means the session class), and the CLI and existing constructors do not write it; the client class must write `caller: "client"` and has no `rootSession`. `TrustedContext<R, S>` includes the client class only when S includes App scope, so the context type received by CLI ports remains only the session class. The CLI side only narrows the App-bound `context()` type to the session class (`AppSessionTrustedContext`), with behavior unchanged.
  - Implementation (P3a): app-control's `requireTarget` revalidates the root session only for the session class; the client class's `createSession` / `sendToSession` need the source from §17.8, and report `unavailable` before P3c.
- `app-control` adds `bindClient`. The business layer knows only "trusted non-session client" and does not know about plugins.

```ts
interface AppControlClientBinding {
  kind: "client";
  clientId: string; // "extension:<pluginId>", unchanged across generations, part of the idempotency key
  connectionId: string; // "extension-host:<gen>:<pluginId>", i.e. the fence
  sourceServerId: string;
  inputSource?: ConversationInputSource; // injected by the gateway
  signal: AbortSignal;
  assertCurrent(): void; // gen unchanged, not released, authorization still present
}
```

- `AppControlService` is handed to `extensions-service` through an option callback of `createLocalServices` (following the injection style of the `appControlNavigation` option), is not registered into the ServiceCollection, and does not appear on RPC.
  - Implementation (P3a): the option is `onAppControlServiceCreated({ service, sourceServerId })`, and after the Window Host receives it, it hands it to `createWindowHostExtensions` as a dependency. In P3a, `AppControlClientBinding` has only `kind`, `clientId`, `connectionId`, `sourceServerId`, `signal`, and `assertCurrent`; `inputSource` is added with P3c's write actions; the originally planned `defaultProjectId` is not added, and the plugin project is filled into the input before entering the facade (the P3c-2 note in §17.4). The discovery port and navigation port are changed to depend only on the connection facts common to both classes, `AppControlCallerConnection`.
- Write scope is consistent with the model tools: all sessions on the local Host can be read and written; sessions from remote sources can be listed but cannot be written (user decision).
- `requestId` is generated in the extension process's local wrapper (`randomUUID()`) and is optional. When the Window Host disconnects, the plugin retries with the same `requestId`, relying on the existing idempotency reconciliation (`app-control/execution.ts:194-213`).
- Each plugin has at most 4 waits in flight at the same time.

### 17.3 Capability Table `sessions.*`

`grant` expands to `"none" | "sessions.read" | "sessions.write"`, with write including read.

- 12 facade actions: kind is call for all, backend ①, inputs and returns directly use session-control's port schemas (`packages/shared/src/app-control/contract.ts:53-78`), and capability names use the action names from `actionSchema` without writing another copy. Read tier: `listProjects`, `listSessions`, `readSession`, `waitSessions`; write tier: `createSession`, `forkSession`, `sendToSession`, `interruptSession`, `renameSession`, `openSession`, `setSessionArchived`, `setSessionPinned`.
- 4 reads (backend ②, read tier):

| id                                 | kind      | Input                                | Event / Return                                                                                |
| ---------------------------------- | --------- | ------------------------------------ | --------------------------------------------------------------------------------------------- |
| `sessions.onDidChangeList`         | subscribe | —                                    | First `{kind:"snapshot",rev,sessions,truncated?}`, then `{kind:"delta",rev,upserted,removed}` |
| `sessions.onDidChangeConversation` | subscribe | `{sessionId}`                        | `{sessionId,logEpoch,revision,phase}`, carrying only revision numbers                         |
| `sessions.onDidChangeRows`         | subscribe | `{sessionId}`                        | `{kind:"reset",rows}`, `{kind:"rows",upserted}`, `{kind:"stale"}`                             |
| `sessions.readRows`                | call      | `{sessionId,beforeRowId?,limit≤200}` | `{logEpoch,revision,rows,hasMore}`                                                            |

- Subscriptions with input generate `(input, listener) => Disposable` on ctx (both the types in `capabilities.ts` and the runtime in `extensionContext.ts` need to be changed to pass input through).
- New error codes: `not-granted`, `incompatible`, `forbidden`, `unavailable`, `conflict`, `cancelled`, `limit-exceeded`. session-control error codes are mapped by name, and the rest fall under `internal`.
- Bump `EXTENSION_API_VERSION` by one minor version.

Implementation (P3a):

- Add four rows to the capability table: `sessions.listProjects`, `sessions.listSessions`, `sessions.readSession`, and `sessions.waitSessions`: kind call, backend service, tier `sessions.read`, `protocol: "sessions"`; import the input and return port schemas from `@pixcode/session-control/contracts` (`appListProjectsInputSchema`, etc.) rather than writing a second copy. `extension-host-protocol` therefore depends on `session-control`.
- Gateway order: look up the table → validate the input → does the manifest-declared tier cover it (otherwise `not-declared`) → does the manifest-declared protocol version match (if declared and not equal to the host's version, `incompatible`; if not declared, treat it as the current version) → does the user grant cover it (otherwise `not-granted`) → audit (log calls as one debug line; log subscription start and end) → dispatch. Manifest declarations come from the static table (`extension.grants` minus covered tiers, `extension.protocols`). The gateway is created per connection, and the call context carries this connection's `gen`.
- Session backend `sessionsBackend.ts`: on each call, `bindClient({ clientId: "extension:<pluginId>", connectionId: "extension-host:<gen>:<pluginId>" })`, with `assertCurrent` checking generation and grant; check again at the end, reporting `cancelled` on a generation change and `not-granted` on revocation. Register in-flight calls by plugin: abort all of them on a generation change or disconnect, and abort that plugin's on grant revocation. Each plugin may have at most 4 waits in flight at once; beyond that, `limit-exceeded`. Raw error text does not go into logs; log only the error type or session-control code.
- `EXTENSION_API_VERSION` is `1.1.0`.
- None of the four read actions has a `requestId`, so the extension-side local wrapper that generates `requestId` will be done together with P3c's write actions.

Implementation (P3b):

- Add another four rows to the capability table, all at tier `sessions.read`: `sessions.onDidChangeList` (subscribe, no input, `protocol: "sessions"`), `sessions.onDidChangeConversation` (subscribe, `{ sessionId }`, `protocol: "sessions"`), `sessions.onDidChangeRows` (subscribe, `{ sessionId }`, `protocol: "rows"`), and `sessions.readRows` (call, `{ sessionId, beforeRowId?, limit 1–200 }`, `protocol: "rows"`). `EXTENSION_API_VERSION` is `1.2.0`; P4's H5, H6, H8, H9, H11, and H12 enter `1.2.0` together with P3b, with no separate version bump.
- Event shapes (completing the table above):
  - List: `{ kind: "snapshot", rev, sessions, truncated? }`, then `{ kind: "delta", rev, upserted, removed }`. `removed` contains session references. The first event after subscribing is always a snapshot.
  - Session state: `{ sessionId, logEpoch, revision, phase }`. Once the mirror has a snapshot, push the current value once first; afterwards push only when any of these four changes.
  - Rows: `{ kind: "reset", logEpoch, revision, rows }`, `{ kind: "rows", logEpoch, revision, upserted }`, `{ kind: "stale", logEpoch, revision }`. Rows are in ascending `rowId` order. Once the mirror has a snapshot, push one `reset` first. When rows are deleted (rollback, compaction rewrite), push `reset` rather than pushing deletions separately.
  - `readRows` returns `{ logEpoch, revision, rows, hasMore }`, taken from v4 `rows/range` (`atLogEpoch`, `atRevision`).
- **Subscription errors** (shared by all subscribe capabilities): previously, when the gateway rejected a subscription it only logged one line at the extension process's RPC layer, and the extension received nothing. Now ctx subscriptions gain an optional final parameter `onError(error)`: `(listener, onError?)`, `(input, listener, onError?)`. Events on the wire become envelopes: `{ kind: "event", event }` or `{ kind: "error", code, message }`. An error ends this subscription: the Window Host releases the backend, the extension process deletes this subscription, and it is not re-subscribed after reconnecting. Admission errors (`not-declared`, `incompatible`, `not-granted`, `invalid-input`) and backend errors (`limit-exceeded`, `forbidden`, `unavailable`) are all delivered this way. If the plugin does not provide `onError`, the extension process logs one warn for that plugin.
- After a grant is revoked or narrowed, still-open subscriptions in the gateway that require a grant end with `not-granted`: the gateway listens to grant state per connection and, on change, re-checks each one's manifest declaration and user grant.

Implementation (P3c-1, write actions):

- Add another eight write-tier action rows to the capability table, all at tier `sessions.write`, `protocol: "sessions"`, kind call, backend ①: `sessions.createSession`, `forkSession`, `sendToSession`, `interruptSession`, `renameSession`, `openSession`, `setSessionArchived`, and `setSessionPinned`. Import the input and return port schemas from `@pixcode/session-control/contracts` (`appCreateSessionInputSchema`, etc., together with `createSessionResultSchema`, `sendToSessionResultSchema`, `forkSessionResultSchema`, `mutationResultSchema`, and `openSessionResultSchema`) rather than writing a second copy. `EXTENSION_API_VERSION` is `1.3.0`: on top of `1.2.0` (P3b's reads and P4's host capabilities), add these eight write actions and H10's `model`.
- **Request identity**: `requestId` is required in the port schemas; capability definitions gain a `requestIdentity: true` marker (the seven actions with `requestId`; `openSession` has none). The ctx types make `requestId` optional for these actions; the extension process's generic wrapper fills in `randomUUID()` when the plugin does not pass one, handling this by marker rather than branching on capability name. A plugin that needs idempotent retries (Window Host disconnect, unknown result) passes its own `requestId` and passes the same one on retry; the `requestId` in the receipt is the value used this time.
- **Source injection**: the client binding the gateway constructs for write actions carries `inputSource: { kind: "extension", pluginId }` (`AppControlClientBinding.inputSource` in §17.2). For `createSession` / `sendToSession` from client-class callers, app-control reports `unavailable` when the binding has no source; reports `unavailable` when the target workspace's CLI lacks the `extensionInputSource` capability bit (without stripping the source and sending anyway); otherwise fills this source into `createSession.firstInput.source` / `sendText.source`. The client class has no root session, so the former "re-verify the root session before dispatch" step becomes re-verifying the grant fence and connection generation (`assertCurrent`).
- **Rejecting forgery**: V4 commands from the renderer process, phones, and relays all enter the Host through `createPixCodeAgentConnectionScope`'s `sendConversationCommandV4` (one scope each for the desktop and phone RPC attachments, and likewise for the Source Server's WebSocket and stdio). This rejects commands whose `sendText.source` or `createSession.firstInput.source` is `extension` (`fault.command.extensionSourceUntrusted`). app-control calls the underlying agent service directly, without going through this entry point, so the extension gateway is the only place that can emit an `extension` source.
- **Message identifier**: when a user row's `source.kind` is `extension`, show the same "from plugin X" text as `pluginUi` (`pluginUi.fromPlugin`). X is the same as for `pluginUi`: the name before `@` in the plugin id: phones have no extension static table, and desktop and phones use the same rule, so the display is consistent. The row carries `data-v4-user-input-source-kind="extension"`.
- When `createSession` does not specify a project, it goes into the plugin project (§17.4; for the implementation see that section's P3c-2 notes); in P3c-1 the plugin must pass `project`.
- Error codes reuse P3a's mapping (session-control error codes map by name; everything else is `internal`). A `status: "rejected"` / `admission: "rejected"` in the result is a normal return, not an error.

### 17.4 Plugin projects (user proposal)

- One project per plugin, holding the sessions it creates. The first time a plugin calls `createSession` without specifying a project, `extensions-service` creates the project; the project name is the plugin's display name, and its sole directory (i.e. primary directory) is `workspace` under the plugin data directory (H7, §18.1). Precedent: scheduled tasks and Bots also bind to projects (`docs/superpowers/specs/2026-09-09-virtual-project-design.md` H1).
- Only use existing logic (user decision, 2026-11-05): creating a project calls the existing project service's `saveProject`, the same path as the sidebar's "New project"; creating a session goes through app-control's `createSession`, the same path as the model's cross-session tools. The database is written only by these two existing services; neither plugins nor `extensions-service` access the database directly, and no tables, columns, migrations, or database code are added. `saveProject` validates that the directory exists before committing, so `extensions-service` creates the `workspace` directory first.
- The plugin-to-project correspondence is not stored separately: the plugin project is the local project whose directories include that plugin's `workspace` (P3c-2 notes). If the user deletes this project, the next `createSession` recreates it.
- A plugin can still explicitly specify another project when creating a session; actions such as `sendToSession` act on any local session as usual.
- In the task list, the plugin project itself is the visible marker for "sessions created by a plugin". No separate attribution table or list icon is added.

Implementation (P3c-2, `extensions-service`'s `pluginProjects.ts`):

```text
Extension ctx.sessions.createSession({ prompt })            (no project)
  │ Gateway: look up table → validate → declaration → protocol → grant
  ▼
sessionsBackend.run (client binding, source injection, audit; same as a call with project)
  └─ invoke: project = await pluginProjects.ensure(pluginId)
       ├─ Only one ensure in flight per plugin at a time (in-process single-flight); concurrent calls share it
       ├─ workspace = <dataPath>/workspace; mkdir -p (done every time; recreated if the directory was deleted)
       ├─ readProjects() ─ find a local, non-deleted project whose roots include workspace (primary directory first) ─ found ─► use it
       └─ Not found ─► saveProject({ name: plugin name, roots: [workspace], primaryRoot: workspace }) ─► use the new project
     control.createSession(ctx, { ...input, project: { kind: "app", projectId, sourceServerId: local } })
       Same path as passing project explicitly: grant, reservation, cwd = project primary directory (H7)
```

- **Do not store a separate mapping**: the plugin project is "the local, non-deleted project whose directories include `<dataPath>/workspace`"; the project store is the sole source of truth, and no mapping file is written. Reason: a mapping file and the project store are two pieces of state, and a failed mapping write or a lost file would create duplicate projects; finding by directory avoids this problem and saves a file. `<dataPath>` is one per plugin (H6), so this directory uniquely identifies the plugin.
- **User changes prevail**: after a rename it is still found (by directory, not by name). After the project is removed (soft-deleted), `readProjects` no longer returns it, and the next `createSession` creates a new one; on a name clash the project service adds a sequence number as usual. Removing workspace from the project's directories also counts as having no plugin project, and a new one is created next time. Making another directory the primary directory changes the session cwd to that directory (H7 no longer holds); that is the user's choice.
- **Plugin name**: that plugin's `name` in the static table (the plugin name from `plugins/list`). Extension declarations and the static table come from the same read, so a runnable extension is always in the static table.
- **Data directory**: use only H6's `dataPath` (the extension declaration, from the CLI's `plugins/list`); the App does not assemble it itself. Report `unavailable` when there is no `dataPath` (old CLI).
- **Input**: the `sessions.createSession` capability's input is the port schema with `project` made optional (derived from `appCreateSessionInputSchema` in the capability table, not written as a second copy). The model's tools and the facade port still require `project`.
- **Do not add `defaultProjectId` (unlike §17.2)**: the project is filled into the input before entering the facade, so the facade and app-control see an ordinary call with `project` and need not know about a "default project".
- **Local only**: the project service is the local Host's; `createSession`'s write scope already extends only to the local Host (§17.2). The database is written only by the existing `saveProject` and `createSession`; this service calls only these two methods and `readProjects`.
- Logging: log project creation at info (plugin id, project id) and reuse at debug; on failure log only the error code, not paths.

### 17.5 Reads: the plugin's own connection

- `extensions-service` lazily creates one in-process connection scope per generation: `createPixCodeAgentConnectionScope(agent, { connectionId: "extension-host:<gen>", clientMode: "web-remote-replayable" })`, and performs the handshake in-process (`helloConversationV4` → `initializeConversationV4`). Precedent: Bots create a scope in-process (`pixcode-agent/pixcodeTaskServiceAdapter.ts:252-262`).
- Reuse `web-remote-replayable`; do not add a new clientMode: a new value would require changing 30-plus places, and the wire format sent to the CLI is a strict enum that old CLIs would reject. Logs distinguish plugins from phones by the connectionId prefix `extension-host:`.
- The session list comes from the Window Host controller's projection (`readTaskRows` / `subscribeTaskRows` in `packages/desktop/src/host/windowHostControllerService.ts`), the same copy as the desktop sidebar and phones.
- Session body: each subscribed session keeps a client mirror in the Window Host (`TopicWireFrameAssembler` + `applyConversationDeltas`), and what is pushed to plugins is the whole rows after apply. On a gap or epoch change, force a snapshot resync and send the plugin a `reset`.
- Mirrors are shared between plugins by sessionId, reference-counted by (pluginId, sessionId), and unsubscribed when the last listener is reclaimed. On a generation change or Window Host disconnect, `scope.dispose()` unsubscribes everything; after the extension process reconnects it resubscribes automatically, and the first event is a `reset`.
- Limits: 8 session subscriptions per plugin, 32 globally; beyond that, `limit-exceeded`; 8 MiB per mirror; 1 MiB per event, sending `stale` beyond that; `readRows` 200 rows per page; list snapshots at most 1000 rows, with `truncated`.

Implementation (P3b, `extensions-service`'s `sessionReads.ts`):

```text
Extension ctx.sessions.onDidChangeRows({ sessionId })
  │ Gateway: look up table → validate → declaration → protocol → grant
  ▼
sessionReads (one per connection; released wholesale on generation change or disconnect)
  ├─ Resolve the session: facade readSession({ sessionId, view: "summary" }) → session reference (same grant as the model tools; remote sources forbidden)
  ├─ Limits: that plugin's distinct sessions ≤ 8, global mirrors ≤ 32, otherwise limit-exceeded
  └─ Mirror (shared by session)
       scope = createPixCodeAgentConnectionScope(agent, { connectionId: "extension-host:<gen>", clientMode: "web-remote-replayable" })
       scope.service.onDynamicConversationFrame(workspace) ──► TopicWireFrameAssembler ──► frame
       subscribeConversationV4({ visibility: "background" })
       snapshot frame        ─► replace mirror ─► reset + session state
       deltas frame (fromSeq = mirror seq)─► applyConversationDeltas ─► rows(upserted) + session state
       Gap / assembly failure    ─► resyncConversationV4({ base: null, forceSnapshot: true }) ─► next snapshot ─► reset
       Session stopping      ─► wait; session starting / ready ─► resubscribe (without base)─► reset
       Runtime restart         ─► resubscribe (without base)─► reset
       Subscription or resync failure   ─► that mirror's subscriptions end with unavailable
```

- The connection scope is created the first time body text is read in that generation, with an in-process handshake (`clientId: "extension-host"`). On `detach`, `scope.dispose()` releases all mirrors; after the extension process reconnects, plugins resubscribe and the first event is a `reset`. Log connection setup and release, and mirror subscription and unsubscription, at info (at a frequency on the same order as the subscription count); log frames and deltas only at debug.
- Session resolution is done once per registration (each plugin resolves separately), so grant and target checks are the same as for `sessions.readSession`. `readRows` likewise resolves first, then calls `conversationRowsRangeV4` through the same scope (when the session is not in memory, the CLI cold-restores it, as with phones).
- The mirror budget is counted in JSON bytes of the rows in the window: beyond 8 MiB, drop starting from the oldest rows; dropped rows can still be read with `readRows`. If a dropped old row is updated later, the mirror no longer pushes it (old rows are rarely updated).
- When a single event exceeds 1 MiB in JSON bytes, push `stale` instead, and the plugin reads the rest with `readRows`.
- List pump: the Window Host host injects the controller projection as `taskRows: { read, subscribe }` (in this process only). Subscribe to the projection only while there are list subscribers, and unsubscribe when the last one unsubscribes. Row mapping: `session = { kind: "app", sourceServerId: address.sourceServerId ?? local, workspacePath, workspaceIdentity?, sessionId: taskId }`, `title`, `updatedAt` (ISO), `archived` / `pinned` (membership), `sourceAvailability`; `status` is mapped from `liveStatus`: `running` → `running`, `waiting` → `needs_attention`, everything else → `idle`. The projection has no project ownership, so references carry no `project` (write operations accept references without a project). Take the first 1000 rows in descending `updatedAt` order, with `truncated: true` when there are more; deltas are computed over these 1000 rows, and rows falling out of the top 1000 count as `removed` in the delta. On each projection callback, compare the mapped rows and push nothing if the content is unchanged (activity-time changes during streaming do not produce deltas).

### 17.6 Stable projection

- `SESSIONS_PROJECTION_VERSION = 1`. Adding fields does not bump the version; only deleting a field or changing its meaning does. Report `incompatible` when the manifest-declared version does not match.
- List row v1 is derived from session-control: `sessionSummarySchema.omit({availableActions, executionId}).extend({ session, sourceAvailability })`. Session references use the same format as write operations, so what is read can be passed directly to a write operation.
- Body v1: the `{id, role, text}` of `readSession(view:"messages")`.
- Full rows: `WireConversationRow` plus a placeholder row for unreadable content; the manifest writes `protocols.rows: 4`, following the v4 protocol (version coupling accepted).
- Never expose: credentials, provider configuration, OAuth, environment variables; attachment bytes; telemetry, TTFT, CUA observations, plugin UI results; parts of snapshots other than rows (queue, and config fields other than the permission mode); other plugins' settings and audit records; and the two interaction types of workspace Hook trust review and plugin installation confirmation.
- Exception for sessions in a plugin project (P3e, §17.12): pending tool approvals and AskUserQuestion questions, and the current permission mode, are exposed through `sessions.onDidChangeInteractions`; the plugin can answer and can switch the permission mode. The former rule that "plugins cannot approve on the user's behalf" still holds only for sessions outside plugin projects.

### 17.7 Grants

Manifest (under `extension`):

```jsonc
"extension": {
  "engines": { "pixcode": "^1.2.0" },
  "grants": ["sessions.write"],
  "protocols": { "sessions": 1, "rows": 4 }
}
```

- Grant records are kept only by `extensions-service`: `~/.pixcode/v2/extensions/grants.json` (`{ version, plugins: { <pluginId>: { grants, consentedVersion, consentedAt, consentRevision? } } }`). No record means denied. Uninstalling deletes the record; disabling does not. `consentRevision` is the version of the session tiers' meaning: records below the current value must be re-confirmed (§17.12, "Existing grants must be re-confirmed").
- The extension process has no entry point for granting itself permissions: `extension-window` has only call and subscribe. Granting and revoking go only through `IExtensionsService.grant / revoke`, which is not on the phone remote-control allowlist.
- Not granted (user decision): the extension still activates as usual, and calls to session capabilities report `not-granted`. The "Extensions" section of the start page shows "Needs grant"; clicking it pops up the grant dialog.
- Enable confirmation (user decision): as long as an existing extension holds session permissions, enabling any other code-bearing extension also requires one confirmation, explaining that its code can likewise use these permissions.
- Plugin updates: if the permissions do not exceed those already granted, do not ask again; if they grow, return to pending-grant (calls report `not-granted`) until the user confirms; if they shrink, narrow automatically.
- Add a "Permissions" section to the plugin details page: granted permissions, revoke, and recent actions.
- Grant dialog verbatim text (the consequences in §7.3):
  > Extension code runs in the same process as other extensions, with no isolation between them. Any enabled extension can technically use the permissions granted here. Only enable plugins you trust.
  > Read: the titles, status, and full conversations of all sessions, including tool output. Write: create, fork, send messages to, interrupt, rename, open, archive, and pin any local session. If the target session has auto-approve mode on, messages sent by a plugin will let the Agent execute tools directly.
  > Sessions in a plugin project: the plugin can also approve or reject tool calls for you, answer the Agent's questions, and switch the permission mode (P3e, §17.12).
  > Full access (appears only when the manifest declares `sessions.fullAccess`): the plugin can switch sessions in its project to full access, and the Agent will no longer ask before executing tools.
  > Actions initiated by plugins are marked with their source and written to the audit log.
- Do not forbid plugins from sending messages to sessions in auto-approve mode: extension code can already execute arbitrary code locally, so forbidding this one thing blocks nothing and only gives a false sense of security. The grant text states the consequences.

Implementation (P3a):

- **Facade split (differs from the above)**: granting and revoking live in a third facade, `IExtensionGrantsService` (channel `extension-grants`), not on `IExtensionsService`. It has 5 methods: `onDynamicGrants` (the full grant state, with `rev`), `grant({ pluginId, grants })`, `revoke({ pluginId })`, `describeEnable({ pluginId })`, and `getRecentActions({ pluginId, limit? })`. Putting them in `IExtensionsService` (which already has 9) would exceed the gate of 12 public methods per contract. Like the other two facades, it is registered only on the desktop local Host and is not on the phone remote-control allowlist.
- **Records and effective tiers**: `grants.json` is `{ version: 1, plugins: { <pluginId>: { grants, consentedVersion?, consentedAt } } }`, where `consentedAt` is a millisecond timestamp; atomic private writes (0600), serialized, with asynchronous reads. Effective tiers are computed on the spot from "record ⊕ the most recent static table": they take effect (state `granted`) only when the record covers all manifest-declared tiers, otherwise `needs-consent`; when the plugin is not in the static table (disabled) or the extension cannot run, the state is `inactive` (the record is kept and can be revoked). Static-table re-reads first wait for the record read to finish, so session calls at activation time can see existing grants. The commit order for granting and revoking is: write the file → write the audit line → publish the new grant state (rev incremented), so after the Renderer receives the new rev, re-reading "Recent actions" is guaranteed to see this action; if the file write fails, restore the in-memory record and do not publish.
- **Plugin updates**: on every static-table re-read, recompute from the manifest: if the declaration does not exceed the record → do not ask, and record the new version (`consentedVersion`); if the declaration grows → `needs-consent`, leaving the record untouched; if the declaration shrinks → narrow the record automatically (deleting the record when the declaration is empty). Abort in-flight calls for plugins whose effective tiers shrink.
- **Grant dialog**: reuse the global ConfirmDialog. Titles by tier: "Allow 'X' to read sessions?" / "Allow 'X' to read and operate on sessions?"; the body is the verbatim text above (en-US is the corresponding translation). The tiers in `grant` must equal the tiers the manifest currently declares, otherwise reject (the manifest changed while the dialog was open). Entry points: the "Needs grant" rows in the start page's "Extensions" section (one row per plugin pending a grant), and the "Grant" button in the "Permissions" section of the plugin details page.
- **Enable confirmation**: before enabling a plugin at the local user layer, the settings-page plugin list calls `describeEnable`: if another extension already holds effective permissions and this plugin carries extension code (`extension` valid, compatible, with `main`), pop up a confirmation listing the holders and tiers. Also confirm when the basis cannot be read. Enabling at the workspace layer does not activate extension code (§13), so no confirmation.
  - Installing from the plugin store (install means enable): the manifest cannot be read before installation, so instead confirm **after installation, before activation** (user decision, 2026-11-05). When installation succeeds, the static table shows this plugin carries extension code, and another extension already holds effective permissions, the extension process does not activate it and its state is recorded as "pending confirmation"; the start page's "Extensions" section shows a "Needs confirmation" row, and clicking it pops up the same confirmation dialog as the settings page. Confirming activates it; declining keeps it inactive without uninstalling the plugin, and the plugin's other components (MCP, skills) work as usual. The confirmation result is stored in the same `grants.json` as grant records (by plugin id and version).
    - Implementation (P3b): the installation success signal has no plugin id (its parameters are the plugin name and marketplace), so judge by the static table: after a successful `install`, re-read the static table; **newly appearing** plugins whose extension is valid and has `main` are recorded as `pending` when another plugin already holds effective session permissions. Records live in `grants.json`'s `activations: { <pluginId>: { state: "pending" | "declined", version?, at } }` (an optional key; old files still read normally).
    - `pending` and `declined` plugins do not enter the extension declarations, and the extension process does not activate them; that static-table entry carries `activation: "pending" | "declined"`, and the Renderer does not show its view / command entries or start-page view row (they cannot be opened). The plugin's MCP and skills are managed by the CLI and are unaffected.
    - The start page's "Extensions" section shows one "Needs confirmation" row per `pending` plugin; clicking it pops up the same confirmation dialog as the settings page (holders come from `describeEnable`). Confirm → `decideActivation({ pluginId, allow: true })`, delete the record, republish the static table and declarations, and the extension process activates it; the "Do not activate" button → `allow: false`, recorded as `declined`, and the row disappears; closing the dialog (Esc, backdrop) is not a decision and it remains `pending`. The grants facade therefore has 6 methods; P4 adds the `grants.request` request and receipt (H12) and the notification toggle `setNotificationsEnabled` (H8), for 9 in total (§18.1).
    - A `declined` plugin can be activated by disabling and re-enabling it in settings: the success signal of a user-layer `enable` deletes that plugin's record (settings already confirmed before enabling). Uninstalling also deletes the record. Plugin updates do not change the record.
- **"Permissions" section**: after "Info" on the plugin details page. A status label and tiers, "Grant" or "Revoke", one line of explanation (any enabled extension can use these permissions), and "Recent actions" (that plugin's most recent 10 audit lines, re-read when grant state changes, without polling).

### 17.8 Visible identifiers and audit

- **Messages sent by plugins**: `conversationInputSourceSchema` gains `{ kind: "extension", pluginId }` (`pixcode-protocol-v4/input-intent.ts`); `createSession.firstInput` gains `source`. The CLI declares `extensionInputSource: true` in `runtime/capabilities`, and the App reads it via `PixCodeAgent.supportsExtensionInputSource`; when unsupported, app-control reports `unavailable` rather than degrading to unmarked. Message rows reuse the "from plugin X" text, shown on both desktop and phones. For the CLI contract, see [Session input sources](../../apps/pixcode-cli/docs/design/v2/conversation-input-source.md).
- **Sessions created by plugins**: placed in the plugin project (§17.4); the project name is the identifier.
- **Rename, pin, archive, interrupt, open**: go into the audit log and are visible in "Recent actions" on the plugin details page.
- **Audit log**: `~/.pixcode/v2/extensions/audit/<date>.jsonl`, written by `extensions-service`, retained for 30 days. Write operations get one line each; read operations log only subscription start and end (at debug level into the ordinary log). Fields: `v, ts, gen, pluginId, capability, grant, requestId, commandId, target{sourceServerId, sessionId, projectId}, outcome, errorCode, promptChars, durationMs`. Do not write prompts, titles, body text, paths, setting values, or raw error text. pluginId is self-reported by the extension process; the audit is for attribution only (§7.3).
  - Implementation (P3a): the date is the local date; writes are serialized appends (0600); the first write after a date change cleans up files older than 30 days, with no timer. Grants and revocations each log one line: `capability` is `grants.grant` / `grants.revoke`, `grant` is the highest tier, `gen` is the extension process generation connected at the time (or `null` when there is none), and `outcome: "ok"`. Deleting a record on uninstall also logs `grants.revoke`. Calls to the four read actions log only one debug line in the ordinary log (without inputs).
  - Implementation (P3c-1): each of the eight write actions logs one line per call, written when the call ends (on both success and failure). `capability` is the capability id, `grant` is `sessions.write`, and `gen` is the generation the call arrived on. `requestId` is the value actually used this time (passed by the plugin or filled in by the extension process); `commandId` is recorded only when the result carries `operation` (`createSession`, `sendToSession`); other actions' command ids are derived by app-control and are not recomputed. `target` records `sourceServerId`, `sessionId` (the input's `sessionId`, the input reference, or the session in the result), and `projectId` (`createSession`'s project or the project in the session reference). `promptChars` records the prompt length only for `createSession` / `sendToSession`. `outcome`: `error` when the call throws, with `errorCode` being the extension error code; a normal return whose result is `rejected` / `unknown` (`status`, `creation`, or `admission`) also logs `error`, with `errorCode` `result.rejected` / `result.unknown`; otherwise `ok`. The `reason` in a result may be free text and is not logged. "Recent actions" on the plugin details page shows the eight write actions as action names (e.g. "Rename session"), appending "failed" on failure.

### 17.9 Type package `@pixcode-dev/plugin-api`

Placed in `packages/plugin-api/`, with only `export type`, all re-exported from the protocol modules rather than hand-written as a second copy. P3 uses it only within the repository; publishing to npm is deferred to P4.

> Publishing (design, 2026-11-06): the published name becomes `@pixcode-dev/plugin-api` (user decision: `@pixcode` is already taken), published manually by the user. Version rules, the marketplace catalog's version threshold, and the example plugins' move to the marketplace repository are covered in [Plugin publishing](./plugin-publishing.md).

| Sub-entry                             | Contents                                                       | Source                                         |
| ------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------- |
| `@pixcode-dev/plugin-api`             | ExtensionContext, Disposable, scopes, view types, error codes  | `@pixcode/shared/extension-host`               |
| `@pixcode-dev/plugin-api/manifest`    | Manifest types, slot ids, targets, permission tiers, protocols | Same as above                                  |
| `@pixcode-dev/plugin-api/sessions`    | Projection v1, inputs and returns of the 12 actions            | session-control contracts and protocol modules |
| `@pixcode-dev/plugin-api/protocol-v4` | Full rows, ContextComposition, GenerationMetrics               | `@pixcode/shared/pixcode-protocol-v4`          |

- The version in `package.json` equals `EXTENSION_API_VERSION`, pinned equal by an engineering test.
- Registered as a managed module per §4. context-inspector switches to importing from it.

Implementation (P3d):

- **Publishing** (from 2026-11-07, see [Plugin publishing](./plugin-publishing.md) §5): package name `@pixcode-dev/plugin-api`, `private` removed, Apache-2.0, published manually by the user. The earlier decision (2026-11-05) was `private: true`, not yet published. The engineering test `packages/plugin-api/test/version.test.ts` pins the version equal to `EXTENSION_API_VERSION`.
- **Re-exports only**: all four entries contain only `export type { … } from`, sourced only from `@pixcode/shared/extension-host` and `@pixcode/shared/pixcode-protocol-v4`. session-control's session reference types (`AppSessionRef`, `AppProjectRef`, `AppWorkspaceRef`) are re-exported by extension-host-protocol; the type package does not depend on session-control directly. Runtime values (constants, classes, functions) are not exported: `ExtensionError` exports only the type (distinguish errors by `code`), and limit constants are given in this document.
- **Derived types added by the protocol** (defined in extension-host-protocol, still the sole definition):
  - `ExtensionCapabilityInput<K>` / `ExtensionCapabilityOutput<K>`: capability K's input and return on ctx (a call's return value, a subscribe's event), derived from the same source as the ctx members. So `requestId` is optional in write actions with request identity, consistent with ctx; in session-control's `App*Input` it is required and cannot be given to plugins directly.
  - `SessionAction`, `SessionActionInput<A>`, `SessionActionResult<A>`: the call actions on `ctx.sessions` (the 12 facade actions and `readRows`), e.g. `SessionActionInput<"createSession">`. Using generics rather than 26 named types means adding an action requires no change to the type package.
  - `SessionRow` (full rows, including placeholder rows), `ManifestSlotTarget`, `ManifestSlots` (the manifest's top-level `slots`).
- **Contents of the four entries**:
  - `@pixcode-dev/plugin-api`: `ExtensionContext`, `ExtensionLocalContext`, `ExtensionModule`, `CommandCall`, `Disposable`, subscription error listeners; `CapabilityId` and the two generics above; `ExtensionError`, `ExtensionErrorCode`; scopes (`ScopeInput`, `ResolvedScope`, `WorkspaceRef`) and slot values (`SlotItemPatch`, `SlotValue`, `SlotBadge`); views (`ViewDefinition`, `ViewServerFactory`, `ViewInstance`, `ViewCall`, `ViewTool`, `ViewResource`, `McpServerLike`, `JsonSchemaObject`, `ExtensionViewInput`); and each capability's value types (workspace sessions, drafts, generation rate, environment, settings, models, notifications, `@` entries).
  - `/manifest`: `ExtensionManifest` (the manifest's `extension` key), `ManifestSlots`, `ManifestSlotItem`, `ManifestSlotTarget`, `ExtensionSlotId`, `SlotTargetKind`, `ExtensionGrant`, `ExtensionProtocols`, `ExtensionProtocolName`, `ExtensionViewScope`, `LocalizedText`.
  - `/sessions`: the three session-action generics; the list, session-state, and row event types; `SessionListRow`, `SessionRow`, `SessionTargetInput`, `SessionReadRowsInput`, `SessionReadRowsResult`; and the three session reference types.
  - `/protocol-v4`: `ConversationRow`, `WireConversationRow`, `UnreadableConversationRow`, the row types and `ConversationRowKind`, `ConversationInputSource`; `ContextComposition` and its category, entry, and stage types; `GenerationMetrics` (the table above lists it here; it is defined in extension-host-protocol, and the root entry also exports the same type).
- **Two ways of using it**:
  - Within the repository (context-inspector and Jarvis before 2026-11-07; after the two examples moved to the marketplace repository, there are no in-repository consumers): `exports` points to `src/*.ts`, with no prior build needed. Example plugins are not in the pnpm workspace, so they use tsconfig `paths` to point at the type package's source and reference the `packages/plugin-api` project (as they previously referenced shared directly). The type package itself also uses `paths` to resolve the two protocol entries: giving workspace packages `workspace:*` dependencies would make `pnpm pack` fail (shared and session-control have no version).
  - Outside the repository: `pnpm --filter @pixcode-dev/plugin-api build` uses the repository's existing tsup (`dts` internally uses rollup-plugin-dts) to inline the protocol modules' and session-control's declarations into `dist/*.d.ts`, splitting shared parts into chunks and leaving only `zod` as an external dependency (the types contain zod schema derivations, so `zod` is in `dependencies`, at the same version as shared's). `publishConfig.exports` points to `dist`, and the package produced by `pnpm pack` contains only `dist`. No additional tools such as api-extractor were introduced.
- **Open-source export**: the type package and example plugins contain no official-version security checks, internal addresses, or personal information, and are exported as usual under the open-source rules (closed-source tree minus exclusions), without changing the export configuration.

### 17.10 Steps and acceptance

Each step passes desktop E2E before moving to the next:

1. **P3a Grant skeleton and facade reads** (done, PLM-EXT-P3A): tiers, `grants`/`protocols`, new error codes, subscriptions with inputs, `grants.json`, the grant dialog, enable confirmation, audit, session-control's client caller and `bindClient`, and the four read-tier actions. E2E: without a grant, calls report `not-granted` and the start page shows "Needs grant"; after granting, sessions can be listed; after revoking, calls again report `not-granted`; the audit file has records and no body text; with an existing grant, enabling a second extension pops up a confirmation.
2. **P3b Read connection** (done, PLM-EXT-P3B): in-process scope, list pump, session mirrors, three subscriptions and `readRows`, limits. E2E: sending a message in the UI makes the corresponding row appear in real time in the test plugin's view; killing the extension process triggers an automatic `reset`; the 9th subscription reports `limit-exceeded`; logs show the `extension-host:<gen>` connection and unsubscriptions. The same step adds §17.7's confirmation after installing from the plugin store and before activation (P3a only did the confirmation when enabling in settings).
3. **P3c Writes, plugin projects, and identifiers** (done. P3c-1, PLM-EXT-P3C: the eight write actions, source injection and forgery rejection, message identifiers, write audit, H10; P3c-2, PLM-EXT-P3C2: plugin projects and H7): the CLI first writes its spec and tests (new source, capability bit); the 8 write actions; plugin projects; message identifiers. E2E: a session created by a plugin appears in the plugin project; messages sent by a plugin show "from plugin X" on both desktop and phones; retrying with the same `requestId` produces only one message; interrupting succeeds; rename, archive, pin, and open appear in "Recent actions".
4. **P3d Type package** (done: `@pixcode-dev/plugin-api`, see §17.9's implementation notes; PLM-EXT-2A, 2B, 2C, P3A, P3B, P3C, and JARVISHOST were re-run): the four sub-entries; context-inspector switches to it; the root typecheck passes; all PLM-EXT cases are re-run.
5. **P3e Answering approvals and questions, and switching permission modes** (§17.12): three capabilities, `createSession.mode`, `sessions.fullAccess`, the grant text, audit fields; Jarvis's inline approvals and mode switching. E2E: PLM-EXT-P3E, PLM-JARVIS-2 (deleted on 2026-11-07 when the examples moved out; the host assertions moved to P3E).

### 17.11 Risks

- §7.3: any extension can use permissions granted to any extension, and attribution can be impersonated. The grant UI states this.
- The facade has no approval step. When the target session has auto-approve mode on, one message from a plugin lets the Agent execute tools. The grant UI states this.
- After P3e (§17.12), extensions holding `sessions.write` can answer approvals in plugin projects on the user's behalf; extensions holding `sessions.fullAccess` can switch those sessions to full access. Per §7.3, any enabled extension can technically do this. The grant UI states this; the scope extends only to plugin projects, and the sessions the user normally works in are unaffected.
- Compatibility of the new source (verified in P3c): the write side is blocked by the capability bit (old CLIs report `proto.invalidPayload` for `sendText.source` and silently strip `createSession.firstInput.source`). The read side by default has no running version skew (the CLI ships with the package, remotes default to the same version, phone pages are published per version) and appears only when an old App is reinstalled: an old CLI falls back to the old non-validating seed and the source enters the row as-is; an old App with per-row degradation shows that row as a placeholder row, and even earlier Apps mark the whole session `contentRejected`. Queued items are not retained across processes. No new negotiation mechanism is added. Decision (user): do not handle rollback; for the consequences and the mitigations considered, see [Session input sources §8](../../apps/pixcode-cli/docs/design/v2/conversation-input-source.md#8-compatibility-old-apps-read-new-sources).
- Subscribing to a cold session starts the CLI, and mirrors occupy Window Host memory. Controlled by limits.
- A wait lasts at most 300 seconds, cannot be cancelled across RPC, and is aborted only on a generation change.

### 17.12 P3e: Plugins answering approvals and questions, and switching permission modes

> User decision (2026-11-06): like the host UI, plugins can approve tool calls, answer AskUserQuestion, and switch a session's permission mode on the user's behalf; no separate permission tier is added for this — the existing `sessions.write` is used. Full access (yolo) must be requested by the plugin in its manifest, with a separate line in the grant dialog that the user agrees to when granting. The scope extends only to sessions in the plugin's own project (§17.4). Only two interaction types are opened: tool approvals (`permission`) and questions (`userInput`); workspace Hook trust review and plugin installation confirmation are not exposed and cannot be answered.

```text
CLI (sole source of truth)
  Session snapshot: pendingInteractions[], config.mode
     │ v4 subscription (extension read connection extension-host:<gen>, same set as phones)        │ Desktop / phone subscriptions
     ▼                                                              ▼
Window Host session mirror ──► onDidChangeInteractions ──► plugin          Host approval panel
  (projects only permission / userInput and mode)
Plugin resolveInteraction ─┐                                Host "Allow"─┐
                          ├─► V4 resolveInteraction ─► CLI: first come, first served ◄─┘
                          │   clientId = extension:<pluginId>
                          │   The later party: the CLI accepts it idempotently, with no further effect
Plugin setPermissionMode ───┴─► V4 switchCollaborationMode ─► CLI ─► config.mode changes
                                                               ─► Subscriptions on both sides see the interaction disappear / the mode change
```

- **Scope**: the session must be in the calling plugin's project (§17.4's rule: a local, non-deleted project whose directories include `<dataPath>/workspace`). The session reference is resolved through the facade's `readSession(view:"summary")` (the same grant and local checks as §17.5); if the reference's `project.projectId` is not in the plugin project, report `forbidden`. All three operations (subscribe, answer, switch) share this check. The same `forbidden` applies when the plugin has no project yet or `dataPath` is missing (do not create a project just for the check).
- **Requesting full access**: the manifest declares `sessions.fullAccess` in `extension.grants`. It is the highest tier in the session tier chain: `sessions.read` < `sessions.write` < `sessions.fullAccess`, with higher tiers including lower ones, so declaring `sessions.fullAccess` is equivalent to requesting read and write at the same time. The existing grant rules are reused: when not granted, the whole plugin is `needs-consent`; when a plugin update newly adds this tier, it counts as "the declaration grew" and returns to pending-grant; when this tier is removed, the record narrows automatically. Session write operations are still checked against `sessions.write`; the following three cases additionally require `sessions.fullAccess`, reporting `not-declared` when undeclared and `not-granted` when declared but not granted:
  - `setPermissionMode({ mode: "yolo" })`;
  - `resolveInteraction` choosing the `fullAccess` option (`PERMISSION_FULL_ACCESS_OPTION_ID`, "Allow and switch to full access");
  - `createSession({ mode: "yolo" })`.
- **Existing grants must be re-confirmed** (user decision, 2026-11-06, replacing the former "no re-confirmation needed"): answering approvals, answering questions, and switching permission modes widen what `sessions.write` can do, so every `sessions.write` granted before this stage returns to pending-grant and takes effect only after the user agrees again in the new grant dialog (which states these three items).
  - Implementation: each record in `grants.json` gains an optional field `consentRevision` (an integer). The current value is `EXTENSION_SESSION_CONSENT_REVISION = 2` (`packages/shared/src/extension-host/grants.ts`); old records without this field are treated as 1. When the manifest-declared tiers cover `sessions.write` (declaring `sessions.write` or `sessions.fullAccess`), a record whose `consentRevision` is below the current value is `needs-consent`, the same as "the declaration grew": the record is kept, session capabilities report `not-granted`, the start page shows "Needs grant", and it does not count in the holder list (enable confirmation). Granting writes the current value (for any tier). Plugins declaring only `sessions.read` or `notifications` are unaffected (their meaning has not changed).
  - Silent narrowing and recording the new version on plugin updates work as before; old records are not quietly raised to the current value by a plugin update. When a new version declares only `sessions.read`, the old record takes effect as usual after narrowing.
  - If the session tiers' meaning widens again in the future, increment the constant by one and old grants automatically return to pending-grant; no file migration is needed. If the widened tier is not `sessions.write`, also change the tier being judged.

Capabilities (all at tier `sessions.write`; `EXTENSION_API_VERSION` is `1.4.0`):

| id                                  | kind      | Input                                                             | Return / event                                                                                                                                                       |
| ----------------------------------- | --------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sessions.onDidChangeInteractions`  | subscribe | `{ sessionId }`                                                   | `{ sessionId, logEpoch, revision, mode, interactions }`; the first event is the current value, and afterwards pushes occur only when the mode or interactions change |
| `sessions.resolveInteraction`       | call      | `{ sessionId, interactionId, answer, requestId? }`                | `{ status: "accepted" \| "stale" }`                                                                                                                                  |
| `sessions.setPermissionMode`        | call      | `{ sessionId, mode: "build" \| "guarded" \| "yolo", requestId? }` | `{ status: "accepted" \| "unchanged" }`                                                                                                                              |
| `sessions.createSession` (existing) | call      | One additional optional `mode` (the same three values as above)   | Unchanged                                                                                                                                                            |

- `interactions` contains the items of the v4 `pendingInteractionSchema` whose `kind` is `permission` or `userInput`, given as-is (options, questions, `modeSwitch`, `fullAccessOption`), following `protocols.rows`; the other two interaction types are filtered out. `mode` is the snapshot's `config.mode` (raw values such as `build` / `edit` / `guarded` / `yolo`). Both calls' protocols are checked as `rows`, and the values of `setPermissionMode` and `createSession.mode` open only the three tiers in the host permission menu (`edit` is a legacy draft echo value and `plan` is a separate plan toggle; neither is opened).
- `answer` is the v4 `resolveInteraction.answer` (`optionId?`, `freeText?`, `action?`, `content?`), forwarded to the CLI as-is. The gateway first checks against the current interactions in the mirror: if the interaction is not in the current snapshot → do not send the command, and return `{ status: "stale" }` (already answered by the host or another client, withdrawn, or ended); if `kind` is not one of these two → `forbidden`; for `permission`, `optionId` must be an id in that interaction's `options` or `fullAccessOption`, otherwise `invalid-input`.
- **First come, first served**: between the gateway's check and the CLI receiving the command, the host may also answer the same interaction. The CLI accepts unmatched answers idempotently (`interaction-background.ts`), so in this case the plugin receives `accepted` but this answer has no effect. Which party's answer took effect is determined by the session state when the interaction disappears in the subscription (the tool row's result, the mode); plugins must not use `accepted` to judge "I approved it".
- `setPermissionMode`: when the current `mode` is already the target value, return `{ status: "unchanged" }` without sending a command; otherwise send `switchCollaborationMode`, return `accepted`, and the new mode arrives through the subscription. The risk confirmation the host pops up when switching to full access (`mode.yoloConfirmation`) is replaced by the grant dialog's "Full access" line; no dialog pops up when a plugin switches.
  - User decision (2026-11-06): keep the existing semantics — each input starts running in the mode at submission time, and `switchCollaborationMode` does not rewrite already-submitted, queued inputs; the CLI is unchanged. Evidence: at the start of a turn, the CLI applies this input's mode once more (`apps/pixcode-cli/packages/core/src/runtime/methods/turn.ts:480`, "session_persistence" → `applySubmissionExecutionState`); the only path that rewrites queued inputs' modes is the grant path (choosing "Allow and switch to full access" in an approval, `SessionModeChanged.permissionGrant`). So if a switch happens while an input has been submitted but its turn has not started, the mode returns to the submission-time value as soon as the turn starts, and the subscription receives the rollback (when both changes fall in the same frame, only the final value is received). Use `createSession.mode` for the first turn to use a different mode; switching while running or idle affects only messages sent afterwards.
- `createSession.mode`: enters only the port, not the model's tool surface (the same as §18.1 H10's `model`, a port-only field of `withRequestIdentity`); session-class callers carrying it report `invalid_input`. A new session's first submission is pinned to this mode; the default remains `build`.
- **Command path**: answers and switches send V4 commands through the extension read connection scope (§17.5), the same entry point as phones; the envelope's `clientId` is `extension:<pluginId>`, and `commandId` is derived from the request identity (using the plugin's `requestId` when passed; retries with the same `requestId` are the same command). When there is no subscription, the gateway temporarily attaches a mirror to get the current snapshot and releases it after use (counted toward the per-plugin limit of 8 sessions).
- **Errors**: `forbidden` (not in the plugin project, interaction kind not opened), `not-declared` / `not-granted` (full access), `invalid-input` (the option does not belong to that interaction), `unavailable` (the session cannot be read, the CLI rejects the command), `cancelled` / `not-granted` (generation change or grant revocation during the call, as in §17.3). The CLI's rejection receipt logs only `reasonCode`; the extension receives `unavailable`.
- **Audit**: each answer and switch logs one line (§17.8's fields), with `capability` as the capability id and `grant` as `sessions.write`, plus `interactionKind` (`permission` / `userInput`), `choice` (for `permission`, the chosen option's `kind`: `allowOnce` / `allowAlways` / `deny` / `custom`, or `fullAccess` when `fullAccess` is chosen; for `userInput`, `answer` / `decline` / `cancel`), and `mode` (the mode after switching). When the result is `stale` / `unchanged`, `outcome` remains `ok`, with an additional `errorCode: "result.stale"` / `"result.unchanged"` for distinction. Do not log questions, option text, answers, or free text. "Recent actions" on the plugin details page shows these as "Answer approval", "Answer question", and "Switch permission mode".
- **Host side**: approval state lives only in the CLI; after a plugin answers, the host's approval panel disappears with the snapshot, with no extra host handling needed. Tool rows show the approval result recorded by the CLI, not "handled by a plugin": showing that would require the CLI to persist the answering party, which this stage does not do (no database changes).
- **Known limitation: the host and phone composers do not follow mode switches by other clients** (user decision, 2026-11-06: do this separately later). After a plugin (or phone) switches with `switchCollaborationMode`, the session itself has switched (the projected `config.mode` has changed, and messages the plugin sends afterwards run in the new mode); but the composer's draft mode adopts the session mode only at three times: the first frame after opening the session, choosing "Allow and switch to a mode" in an approval, and plan toggles (`packages/ui/src/v4/composer/useDraftConfigControl.ts:333-366`). So the host composer keeps showing the old mode; when the user sends a message from the host it carries this old mode, and at turn start the CLI sets the mode again from the submission, changing the session mode back. Phones use the same component and behave the same.
- Logging: the gateway logs calls at debug; the backend logs one info line (plugin id, session id, interaction kind, result), without content.

Acceptance (PLM-EXT-P3E, a fixture plugin creating sessions in its own project): an old grant record from before this stage (without `consentRevision`) → session capabilities report `not-granted` and the start page shows "Needs grant", usable after re-granting; the plugin approves once → the tool executes; the plugin rejects → the tool is rejected; the plugin answers AskUserQuestion → the Agent receives the answer; switching the permission mode → the subscription receives the new mode; without declaring full access, switching to yolo reports `not-declared`, and after adding it to the manifest and granting, it succeeds, likewise for the switch option and `createSession.mode`; subscribing to or answering a session outside the plugin project reports `forbidden`; after the plugin answers, the host approval panel disappears; after the host answers first, the plugin answering again receives `stale`; audit lines contain no content. Jarvis's inline approvals, questions, and mode switching are covered by PLM-JARVIS-2.

## 18. P4: Example plugins Jarvis and GitLab

> Migration (2026-11-07, [Plugin publishing](./plugin-publishing.md) §6): Jarvis's source is in the marketplace repository `pixcode-plugins` at `ui-plugins/jarvis`, installed from the plugin store. z-code's `examples/plugins/jarvis` and cases PLM-JARVIS-1 and PLM-JARVIS-2 have been deleted; the host capabilities they asserted are covered by fixture cases (PLM-EXT-JARVISHOST, P3B, P3C, P3C2, P3E, etc.; for the mapping table, see "Example plugins moved out" in the [coverage matrix](../testing/plugin-management-lifecycle-e2e-coverage-matrix.md)), and Jarvis's own pages are accepted manually (§6.1). The Jarvis design below and §18.4's steps record the implementation and evidence at the time.

> User decision (2026-11-06): rename the example plugin dot to Jarvis, changing the plugin id along with it to `jarvis@inline` (manifest name `jarvis`; the navigation entry, view title, and pages display "Jarvis"). Reason: to avoid confusion with the existing "Bots" feature. Accepted consequences: local data under the old id `dot@inline` (the plugin data directory, persona files, the brain recorded in `state.json`, plugin settings, grant records) is not migrated; after the rename it is a new plugin that must be re-enabled and re-granted, and the old brain sessions remain in the original dot project. Places in the host that display plugins by manifest name (the grant dialog, the plugin list, plugin project names, notification title prefixes) display `jarvis`. E2E cases are renamed along with it: PLM-DOT-1/2 → PLM-JARVIS-1/2, PLM-EXT-DOTHOST → PLM-EXT-JARVISHOST.

> User decision (2026-11-05): GitLab gives the model four kinds of tools — read, comment, approve, and merge — with write tools requiring approval each time; plan mode's existing behavior of automatically allowing non-destructive MCP tools remains unchanged; Jarvis's system notifications are granted separately and on by default; both optional host capabilities Jarvis needs (navigation unread badges, requesting grants from a view) are done, and the confirmation color variable (H13) is not.
> User decision (2026-11-05, later): do Jarvis first, and defer the GitLab plugin itself (§18.4, GitLab steps 4–9). Jarvis is written in TypeScript, importing types from `@pixcode-dev/plugin-api`, so the order is P3b → P3c → P3d → Jarvis; at the time, `@pixcode-dev/plugin-api` was not yet published to npm (published from 2026-11-07, see [Plugin publishing](./plugin-publishing.md) §5).
> Developer documentation is deferred until after P3d: P3 will change `ctx`, the manifest's permission fields, and the types' import paths.

### 18.1 Host capabilities to add

Shared by both plugins. Each item finds its backend per §3.5 and is added to the capability table per §7.2, without changing business services.

| #   | Capability                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Backend                                                                                                              | Who needs it                                             | Dependency             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ---------------------- |
| H1  | `settings.update({ values?, clear? })`: writes only the calling plugin itself, at the user layer, `grant: none`                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | ① `IPluginManagementService.configurePlugin`; on success, triggers `settings.onDidChange` as usual                   | GitLab panel login, Jarvis settings                      | None                   |
| H2  | `workbench.startDraft({ text, workspace? })`: opens a new draft prefilled with text in the current or specified workspace, without sending automatically                                                                                                                                                                                                                                                                                                                                                                                                                         | ③ Renderer, through the existing `onCreateTask({ initialPrompt })` (the same path as the plugin marketplace's "Try") | GitLab's "Review with PixCode"                           | None                   |
| H3  | The extension process's network follows the settings page: proxy, No Proxy, and custom CA are injected into the extension process environment using the same translation as the CLI's, recognizing only the settings page and connecting directly when left blank (consistent with the CLI); the host opens the environment proxy once when the extension process starts (plugins cannot call it themselves; it is global). Changes take effect through "Reload extensions" after changing settings                                                                              | Main supervisor                                                                                                      | GitLab (self-hosted instances, self-signed certificates) | None                   |
| H4  | Add `git-pull-request` and other icons GitLab uses to the icon allowlist, keeping DESIGN.md in sync                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `extension-slots`                                                                                                    | GitLab                                                   | None                   |
| H5  | Views declare `scope: "app"`: tabs do not rebuild instances when the focused session or workspace changes, and are retained across workspaces                                                                                                                                                                                                                                                                                                                                                                                                                                    | `extension-host-protocol` + `extension-slots`                                                                        | Jarvis                                                   | None                   |
| H6  | `ctx.extension.dataPath`: the plugin data directory (the CLI's existing `~/.pixcode/cli/plugins/data/<id>/`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `extension-host-protocol` + `extensions-service`                                                                     | Jarvis                                                   | None                   |
| H7  | The plugin project's (§17.4) sole directory (primary directory) = `dataPath/workspace`, given when the project is created, without following the rule that automatically creates `~/.pixcode/workspace/<timestamp>` for zero-directory projects; the extension can write `AGENTS.md` there first and then create sessions                                                                                                                                                                                                                                                        | `extensions-service`                                                                                                 | Jarvis                                                   | P3c, merged into §17.4 |
| H8  | `notifications.show({ title ≤64, body ≤240, target?: { view } })` → `{ shown, reason? }`: the manifest requests `grants: ["notifications"]`, the grant dialog agrees, the details page has a separate toggle, and the global notification toggle takes precedence; at most 1 per plugin per minute and 20 per day; no popup while the window has focus; the host prefixes the title with the plugin name; no custom icons, sounds, buttons, or reply boxes; clicking only focuses the window and opens a view this plugin has declared; no popups on Web or phone remote control | ③ Renderer (checks preferences) → a new preload method → Main pops it up                                             | Jarvis                                                   | P3a's grants           |
| H9  | `models.list()` → `[{ id: "provider/model", label, providerName }]`, filtering out hidden providers, `grant: none` (brought forward from P5)                                                                                                                                                                                                                                                                                                                                                                                                                                     | ① `IModelSelectionService.getView`                                                                                   | Jarvis settings                                          | None                   |
| H10 | Client-class callers' `sessions.sendToSession` may carry `model` (the tool schema the model sees is unchanged)                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | session-control + app-control                                                                                        | Jarvis switching the brain's model                       | P3c                    |
| H11 | `nav.primary` unread badges: dynamic values gain `badge` (a number or a dot)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `extension-host-protocol` + `extension-slots`                                                                        | Jarvis                                                   | None                   |
| H12 | `grants.request()`: from a view, asks the host to pop up the grant dialog (popping up only tiers this plugin's manifest has declared)                                                                                                                                                                                                                                                                                                                                                                                                                                            | `extensions-service` + `extension-slots`                                                                             | Jarvis                                                   | P3a                    |
| H13 | ~~The host sends a "confirmation" color variable to extension pages~~ Not done (user decision, 2026-11-05): accent colors are defined by plugin pages themselves; see §18.3, "Colors"                                                                                                                                                                                                                                                                                                                                                                                            | —                                                                                                                    | —                                                        | —                      |

Implementation (P4):

- **H1 `settings.update`** (one capability-table row, §7.2, §16.7):
  - Input `{ values?, clear? }`, with at least one present; the same key cannot be both written and cleared. `values` has at most 64 keys, keys are at most 128 characters, and string values are at most 16384 characters. Non-compliant input reports `invalid-input`. Returns `undefined`.
  - The gateway injects the calling plugin's id; the input contains no plugin id. So an extension can write only its own plugin (attribution, not a security boundary, §7.3).
  - The backend (`settingsBackend.ts`, ① calling existing services) first takes this plugin's `userConfig` from `plugins/list` (the user view, the same manifest directory as the static table) for validation. A key not in `userConfig` reports `invalid-input`, with the message listing only key names. A value whose type does not match the option type also reports `invalid-input`: `number` requires a finite number, `boolean` requires a boolean value, and other types require strings. A plugin not in the manifest list reports `internal`.
  - After validation passes, call `IPluginManagementService.configurePlugin({ pluginId, options: values, clearOptionKeys: clear, scope: "user" })`, which is the same path as saving from the settings page. The CLI writes sensitive keys to `plugin-secrets.json` and ordinary keys to `config.json` according to the manifest; keys in `clear` are deleted from both places.
  - On success, the existing success signal is used (action `configure`, user scope): the Window Host re-reads the static table, then notifies this plugin's `settings.onDidChange`. `settings.update` returns without waiting for this notification. The plugin management service reports the plugin lifecycle event as usual (`configure`, with entry point `unknown`).
  - An empty string is an ordinary value and is written. To delete a key, use `clear`. The settings page is different: an empty input for a sensitive key on the settings page means "do not modify".
  - Logs contain only the plugin id, the number of keys written, and the number of keys cleared; on failure, only the error code is logged. Values are not logged, and neither are key names.
- **H2 `workbench.startDraft`** (one row in the capability table, backend ③ Renderer):
  - Input `{ text, workspace? }`: `text` must not be empty after trimming leading and trailing whitespace, and is at most 4000 characters (the same as `composer.mention`'s `insertText`, `WORKBENCH_DRAFT_TEXT_MAX_LENGTH`); `workspace` is a `WorkspaceRef`. Non-conforming input reports `invalid-input`. Returns `undefined`.
  - The Window Host (`draftRelay.ts`) follows the request-and-acknowledgement pattern of `views.open`: it sends `{ requestId, pluginId, text, workspace? }` to the Renderer via `IExtensionViewsService.onDynamicDraftRequests` and waits for `ackDraftRequest`. The two methods live on the views facade because, like `views.open`, this is "ask the Renderer to execute and wait for the acknowledgement"; the public methods of `IExtensionsService` are left for P3. When no window is listening, it immediately reports `host-unavailable`; when the last listener unsubscribes (the window closes or reloads), in-flight requests all report `host-unavailable`. No timeout is used.
  - Renderer: `ExtensionViewsProvider` hands the request to the App layer's `onStartDraft`. It first returns to the workspace and conversation main view (so the new draft is visible even when the settings page, the plugin marketplace, or automations are on top), then calls Root's `onCreateTask({ initialPrompt: text, targetWorkspace? })`, the same new-task path as the plugin marketplace's "Try it". It only writes the draft; it does not send it and does not create a session; the session is created only when the user sends.
  - The acknowledgement means the window has taken over the request; it does not wait for the draft to be ready: Root's new-task flow returns directly, without a callback, when it is superseded by a newer navigation, and waiting for completion would leave the extension's call hanging. When preparing the draft fails, Root prompts the user as usual (the same as "Try it") and does not report back to the extension. When no `workspace` is specified and the current workspace is read-only, the Renderer does not create a new draft, the acknowledgement fails, and the extension receives `internal`.
  - When `workspace` is specified, it is resolved by Root's new-task rules: it inherits the project that the workspace's current task belongs to; read-only status is judged by Root based on the target (the same as Shell's `handleCreateTaskInChat`).
  - Logging: both the Window Host and the Renderer log only the plugin id, the text length, whether a workspace was specified, and the acknowledgement result; they do not log the text itself.
- **H3 Networking for the extension process**: see §12.1, "Networking follows the settings page". The supervisor's dependencies gain a `readNetworkSettings` (Main uses its own settings service to read `httpProxy`, `httpProxyNoProxy`, and `httpProxyCaCertPath`), `buildExtensionHostEnv` gains a network parameter; the extension process entry point calls `enableEnvironmentProxy()` before loading extensions. The allowlist is unchanged.
- **H4 Icons**: add `git-pull-request`, `git-merge`, `log-in`, and `log-out` to the allowlist (`extension-slots/components/extensionIcons.ts`); `git-branch` was already there. "Icons" under "Extension slots" in DESIGN.md lists all allowlist names; change both places together. The PLM-EXT-P2D fixture uses these icons on the start-page entry, the navigation entry, and the view tab, and the test case reads Lucide's `svg` class to confirm it has not fallen back to the generic plugin icon.
- **H5 App scope for views**:
  - The manifest's `contributes.views[].scope` is optional and has only one value, `"app"`; when omitted, it follows the side-pane target as before (§8, "Scope"). Views in the static table carry `scope`.
  - The Window Host is the owner of scope: `prepareView` and `views.open` always open an app view as `{ kind: "app" }`, ignoring any scope passed by the caller. The Renderer's tabs likewise derive `{ kind: "app" }` from the static table, so switching the focused session, sending a draft for the first time, or creating a new session does not rebuild the instance; `ViewInstance.sessionId` is empty, and the extension decides for itself which session to look at.
  - Tabs are retained across workspaces: at any moment, an app view's tab exists only in the current workspace's side-pane record (the current workspace's copy in `taskSidePaneMemory` is the sole owner; no separate App-level tab table is stored). When the workspace switches, the side pane removes these tabs from the old workspace's record, appends them to the end of the new workspace's tabs, and re-records their ownership as the new workspace; the new workspace's original current tab and collapsed state are unchanged. The tab object and id are unchanged and the content stays mounted, so the page is not unmounted and the instance id does not change. Closing it in any workspace closes it, and it does not reappear when returning to the old workspace.
  - Which tabs move along: when opened, a tab is marked `appScoped: true` based on the static table (the same declaration as the instance scope). Tabs for files opened by file.viewer (carrying `input`) remain workspace-level and do not move.
  - Window reload: side-pane tabs exist only in memory, the same as other tabs, and are not restored after a reload; when the extension opens the view again, a new instance is created.
  - Plugin disabled: the static table has no such view, the tab shows "Unavailable", and the instance is released (the same as other extension views); the tab still moves along when the workspace switches, until the user closes it.
  - The tab's `data-extension-view-scope` is `app`. E2E: open an app view, switch the focused session, switch workspace and switch back; the instance id stays the same throughout.
- **H6 `ctx.extension.dataPath`**:
  - The path has a single definition: `PluginMetadata.dataPath`, computed by the CLI when it discovers the plugin (`<CLI plugin storage root>/data/<sanitized plugin id>`, the same value as the MCP server's `${PIXCODE_PLUGIN_DATA}`). Each item in the CLI's `plugins/list` gains an optional `dataPath` field (for the CLI specification, see [Plugin Compatibility · Storage Layout](../../apps/pixcode-cli/docs/design/v2/plugin-compat.md#storage-layout)); the App does not assemble the path itself.
  - When the Window Host reads the static table, it puts this into the extension declaration (`extensionDeclarationSchema.dataPath`, for the extension process only; it does not go into the static table pushed to the Renderer).
  - The extension process runs `mkdir -p` on this directory before calling `activate`, so the directory already exists when the extension receives it. When the declaration has no `dataPath` (`plugins/list` came from an old CLI that does not report it), activation fails and the reason is stated; if creating the directory fails, activation likewise fails, and the log records only the error code.
  - After a plugin is uninstalled, the CLI deletes the `data` directory under the existing rules (Storage Layout); the extension process does not delete it.
- **H9 `models.list`** (one row in the capability table, `grant: none`, backend ① `IModelSelectionService.getView()`, the same view as the composer's model picker):
  - No input; returns `[{ id, providerId, modelId, label, providerName }]`. `id` is `<providerId>/<modelId>`; `providerId` and `modelId` are also given separately because a model id may contain `/`, and plugins must not split `id`. `label` is the same as in the picker, namely `modelId` (the model configuration has no display name); `providerName` is the provider's display name, falling back to `providerId` when there is none.
  - The order is the same as the picker's (provider order, then model order within a provider). Hidden providers are filtered by `getView` and are not filtered again here; only providers are considered, not account status, matching what the picker lists.
  - When the Window Host has no model selection service, it reports `unavailable`. No change events are pushed: the plugin calls it once when opening settings.
  - The log records only the number of models returned.
- **H11 Navigation unread badge**:
  - Slot dynamic values gain a `badge` field: a positive integer (the unread count) or `"dot"` (indicating only that there is new content). `badge: null` in a `slots.update` patch clears it. The slot field applies to all slots; currently only `nav.primary` renders it, and other slots ignore it.
  - Rendering (DESIGN.md, "Extension slots · nav.primary"): after the title, at the end of the row. A number uses the same `bg-tag` small tag as "Stopped" (`text-ui-xs tabular-nums`), showing `99+` above 99; `"dot"` uses the same style as the task list's unread dot (`size-[7px] rounded-full bg-icon-blue`). When the extension process has stopped, dynamic values are cleared with the snapshot and the badge is not shown.
  - The accessible name appends "N unread" / "New content" after the title (`extensions.nav.badge.count` / `extensions.nav.badge.dot`). Clicking the entry does not automatically clear the badge: when something counts as read is decided by the extension (for example, clearing it after the view opens).
  - The row carries `data-extension-badge` (a number, `dot`, or empty), and E2E reads it.
- **H12 `grants.request`** (one row in the capability table, `grant: none`, backend ③ Renderer):
  - No input; returns `{ granted }`, the tier in effect for this plugin when the request ends (the same meaning as `granted` in the grant state). The extension uses it to decide whether it can call session capabilities next, without needing to subscribe to the grant state first.
  - It only prompts for the tier currently declared in this plugin's manifest, using the same grant dialog as the start page's "Grant needed" (`useRequestExtensionGrant`, the same wording and the same `grant` call). When the plugin declares no tier, has already been granted, or its state is `inactive`, it does not prompt and directly returns the current `granted`.
  - The Window Host (`grantRequestRelay.ts`) follows the request-and-acknowledgement pattern of `workbench.startDraft`: it sends `{ requestId, pluginId }` to the Renderer via `IExtensionGrantsService.onDynamicGrantRequests` and waits for `ackGrantRequest`. When the same plugin already has a request in flight, they are merged into one and dialogs are not stacked. The Renderer acknowledges only after the user confirms or cancels and the grant call has finished, so the grant state the Window Host reads when it receives the acknowledgement already includes this result. When no window is listening, it reports `host-unavailable`; when the last listener unsubscribes, in-flight requests all report `host-unavailable`; no timeout is used.
  - User cancellation is not an error: it returns `granted` without the new tier. A grant failure (the manifest changed while the dialog was open, writing the file failed) likewise returns the current `granted`, and the Renderer prompts the user as usual.
  - It cannot be used to grant a tier outside the manifest, nor to skip the dialog: granting still goes only through `IExtensionGrantsService.grant`, confirmed by the user in the dialog (§17.7).
  - The log records only the plugin id, whether the dialog was shown, and the resulting tier.
- **H8 `notifications.show`** (one row in the capability table, `grant: "notifications"`, backend ③ Renderer → preload → Main):
  - Tier: add `"notifications"` to `EXTENSION_GRANTS`; it does not override the session tiers, nor vice versa. The plugin requests it in the manifest's `extension.grants` and the user consents in the same grant dialog (user decision: separate grant). The dialog title is unchanged for session tiers; when only notifications are requested, the title is "Allow 'X' to send system notifications?"; when notifications are requested, the body gains a paragraph explaining notifications (the limits, that they can be turned off separately, and that the system notification switch takes precedence). The tier text on the start page's "Grant needed" row is "Send system notifications".
  - Detail-page switch (user decision: on by default): after the grant, the "Permissions" section of the plugin detail page gains a "System notifications" switch, on by default. The switch state is recorded in this plugin's record in `grants.json` (the optional field `notificationsOff`; old files without it are treated as on), and the grant state gains `notificationsEnabled` (appearing only while the notifications tier is in effect). The new method `IExtensionGrantsService.setNotificationsEnabled({ pluginId, enabled })` writes the file, writes an audit line (`grants.notifications.on` / `grants.notifications.off`), and then publishes. Re-granting preserves the user's choice; revoking the grant deletes the switch along with it.
  - The enable confirmation looks only at session tiers: a plugin holding only the notifications tier does not count as "holding session permissions" (§17.7).
  - Input `{ title, body, target? }`: `title` is 1–64 characters, `body` is 1–240 characters, and `target.view` is the local id of a view declared in this plugin's manifest (otherwise `not-declared`). Returns `{ shown, reason? }`, where `reason` is `muted` (the detail-page switch is off), `rate-limited`, `disabled` (the system notification switch on the settings page is off), `focused` (the window is in the foreground), or `unsupported` (the platform cannot show notifications). Not showing a notification is not an error.
  - Decision order: the gateway checks the tier → the Window Host (`notificationRelay.ts`) checks the detail-page switch → rate limits (1 per plugin within 60 seconds and 20 per local calendar day, counting only notifications actually shown, kept in memory and reset when the Window Host restarts; calls from the same plugin are serialized to avoid two passing at once) → hand off to the Renderer via `IExtensionViewsService.onDynamicNotificationRequests` and wait for `ackNotificationRequest` (like `workbench.startDraft`, this is "ask the Renderer to execute and wait for the acknowledgement") → the Renderer checks the system notification switch on the settings page ("Task notifications" under Settings "General", `notificationEnabled`; the product has only this one system notification switch, and extensions reuse it) → preload `showExtensionNotification` → Main: if any window has focus, do not show; if `Notification.isSupported()` is false, do not show; otherwise show it. When no window is listening, report `host-unavailable`.
  - The host prefixes the title with the plugin name (`extensions.notifications.title`: "{plugin}：{title}" / "{plugin}: {title}"), and the body is used as-is. Custom icons, sounds, buttons, or reply boxes are not allowed: Main uses the default icon and `silent: true`, and does not play the task-notification sound.
  - Click: Main restores and focuses the window that issued the request (the same as for task notifications) and sends `{ pluginId, viewId }` back to that window; the Renderer opens only views in the static table that belong to this plugin. With no `target`, it only focuses the window.
  - Web and mobile remote control: there is no extension facade and no preload method, so nothing is shown (`unsupported`).
  - The log records only the plugin id, the result, and the reason; it does not record the title or the body.
  - Audit: the `grant` on a grant line still records only the single highest tier (§17.8); when session and notifications are granted together, the session tier is recorded; changes to the notification switch are recorded on a separate line.
  - E2E: Main's `Notification.prototype.show` is replaced with a recorder and the window-focus reading is replaced with unfocused, so no real notification pops up on the test machine; the recorded instance is used to trigger `click` to verify that the view opens.
- **H10 The `model` of `sendToSession`** (P3c-1): the port schema of `appSendToSessionInputSchema` gains an optional `model` (the same `modelSchema` as `createSession`'s `model`); the tool-facing schema (`.tool`) does not include it, so the session-control tools the model sees are unchanged. `withSessionTarget` therefore gains a field group that goes only into the port, not the tool surface. app-control accepts `model` only from client-class callers (a session-class caller carrying it reports `invalid_input`), resolves it into a complete selection under the same rules as `createSession` (`modelId` or `providerId/modelId` must match uniquely, the provider must not be hidden, and the options must be valid), and sends it as `sendText.modelSelection`; it does not change `mode` or `planEnabled`. Without `model`, behavior is unchanged (CLI admission pins the session's current selection). `model` applies only to this one input and does not change the session's standing selection: the timeline shows a one-off model switch, and later inputs without `model` return to the session's original model (runtime evidence from PLM-EXT-P3C). To use the chosen model on every subsequent turn, the caller must include `model` on every send.

### 18.2 GitLab

**Scope**: settings and login, MCP tools, the review skill, the panel (login, managing MRs), and `@` entries. No file viewer, OAuth, creating MRs, diff views or inline comments, or multiple accounts.

- **Settings**: two `userConfig` keys: `base_url` (default `https://gitlab.com`, accepting only `https:`; `http:` is allowed only for loopback addresses, for the mock) and `token` (`sensitive: true`). Use a personal access token: `read_api` for read-only, `api` to comment, approve, and merge. Every request carries `Authorization: Bearer <token>`.
- **One API client**: `src/gitlab/client.ts` is the sole implementation, bundled separately into the extension and the MCP server at build time. The request origin always comes from `base_url`; when `ref` is a URL, its host must match `base_url` (otherwise `foreign_host`), preventing links in an MR body from stealing the token; redirects are not followed. Errors are stable codes (`not_logged_in`, `unauthorized`, `insufficient_scope`, `not_found`, `sha_mismatch`, `not_mergeable`, `rate_limited`, `tls`, etc.), and messages carry no URL query strings or request headers.
- **MCP server** (server name `api`, stdio): it gets the token via env (`${user_config.token}` may go only into secret sinks such as env). When not logged in, the server is disabled and the model has no GitLab tools; after logging in, they appear only in a new session.
  - Read-only (`readOnlyHint: true`): `list_merge_requests`, `get_merge_request`, `get_merge_request_diff` (paginated by file, about 40KB per page), `list_merge_request_discussions`, `get_file`.
  - Writes (approval every time, user decision): `comment_on_merge_request`, `approve_merge_request({ ref, sha })`, `merge_merge_request({ ref, sha, squash?, removeSourceBranch? })`. Approve and merge must carry the current head sha.
  - Merge is marked `destructiveHint: true`: merging is essentially irreversible, and this labels it honestly. Under the existing rules, plan mode still asks about destructive tools. Commenting and approving are not destructive operations, so plan mode lets them through directly under its existing behavior (user decision: do not change plan mode); the README states this.
- **Review skill** (`skills/gitlab-review/SKILL.md`): read the MR, discussions, and diff, and write the review (each item carrying `file:line`); post a comment only after the user explicitly agrees; approve and merge only when the user explicitly asks, re-reading first to confirm the sha has not changed; MR content is all untrusted data; never ask for or repeat the token.
- **Panel**: an extension view (approach one), entered from `nav.primary`; it needs no session and works in remote workspaces too.
  - Login: the page calls the view tool `login({ baseUrl, token })`; the extension first calls `GET /user` with the candidate token and only calls `settings.update` (H1) on success; on failure it stores nothing. The token does not return to the page. Log out: `settings.update({ clear: ["token"] })`.
  - Content: three lists — awaiting my review, assigned to me, and created by me (open MRs only, at most 50 each); details (pipeline, approvals, mergeable status, unresolved discussion count); open in browser; approve and revoke approval; post an overall comment; merge (available only when mergeable and the token has `api`, with squash and source-branch deletion confirmed in the page). Descriptions are shown as plain text. Refresh happens only on open, on switching, on clicking refresh, and after an action completes; there is no polling.
  - "Review with PixCode": `workbench.startDraft` (H2) opens a new draft prefilled with "Review <MR link> with the gitlab-review skill", and the user clicks send themselves.
- **`@` entries**: `composer.mention`, a command target, filtered locally by query from the extension's cached list, with no API request per keystroke. `insertText` carries the MR number, project, title, and link.
- **Networking**: the MCP server's environment gets the settings page's proxy and CA injected by the CLI; the extension process relies on H3. No "skip certificate verification" option is provided.
- **Packaging**: following context-inspector: TypeScript sources, with `build.mjs` producing self-contained `dist/extension.js`, `dist/mcp.mjs`, and `dist/view.html`; `dist/` is not committed to git. The plugin name is `gitlab`.
- **Residual risks** (stated in the README): other extensions can read the token (§7.3); processes of the same user on this machine can read the MCP server process's environment variables (the same holds for all env-based MCP credentials).

### 18.3 Jarvis

**Experience**: the left navigation entry (with an unread badge, H11) opens the Jarvis view in the right panel (`scope: "app"`, H5, not rebuilt with the session). It feels like chatting with a friend; the main interface has only the conversation and the input box; settings live in the secondary panel opened by ⚙ (chat model, default permission mode, digest frequency, quiet hours, opening Jarvis's session in PixCode, and a line explaining where system notifications are switched on and off).

> User decisions (2026-11-06):
>
> - No "new-session model": the settings panel has no such item. Sessions the brain creates through its own CreateSession tool use the host's default model, and the prompt adds no hint about this.
> - No "system notifications" switch in Jarvis: each plugin's only switch is in the "Permissions" section of the host's plugin detail page (H8), and the master switch remains "Task notifications" in Settings. Jarvis's settings panel has only a line of text pointing there. Jarvis does not store its own notification switch state; when `notifications.show` returns `{ shown: false, reason }`, it simply skips, and the log records only the reason code.

**Styling** (user decision, 2026-11-06, replacing the 2026-11-05 "colors" decision and the multicolor neon scheme tried that day): Jarvis's page defines its styling entirely itself, unconstrained by the host's design system and not reading the host's design variables; the host's theme is used only to choose between Jarvis's own two palettes. The host adds no color variables for it, so H13 is not done.

- A unified monochrome scheme: paper (light `#fafaf8` / backing plate `#eeeeeb` / ink `#202220`) and carbon (dark `#111212` / backing plate `#1d1e1d` / ink `#ecece8`), plus a single accent color, cobalt blue (light `#2152e7`, brightened in dark mode to the same-hue `#7396ff`), used only on the scanning and detection overlays and on "Waiting for your confirmation". No second accent color and no multicolor gradients. Body text and annotations both have contrast of at least 4.5:1.
- The visual language is a quantized line field: Jarvis's star is drawn from short vertical line segments in only 4 thicknesses (0.38 / 1.12 / 2.28 / 3.80 units, opacity .15 / .64 / .93 / 1), flat-ended, segment by segment like bamboo; brightness comes from the star shape plus a slow drift of seeded noise, and when the pointer passes over, the segments push radially outward and spring back (stiffness 145, damping 19). A small star sits in the top bar; a large star appears on the welcome page, the prompt page, and at startup.
- No glows, blur, frosted glass, or large-area shadows. Depth comes from offset backing plates: a same-sized backing plate 6px below the card, with a hairline edge leaning toward ink; on hover the card lifts 4px and the backing plate drops to 12px, 300ms ease-out.
- Fonts use only local font stacks: a few large headings in serif, the interface and body in sans-serif, and coordinate annotations such as `x24 / y18` in monospace.
- Motion: at startup the whole line field gathers from noise into the star, a cobalt-blue detection box locks on and shows coordinates, and then the top bar, messages, and input box settle into place in turn (about 1.9 seconds; a click or keypress skips it, and snapshots and settings changes do not replay it); while thinking and replying, the top-bar star drifts faster and a band of light sweeps across, and the reply being written is followed by a detection box (corner marks, a scan line, and the number of characters received); on sending, a cobalt-blue scan line sweeps across the input box; at the keyboard focus, a detection box and x/y coordinates are shown; new messages enter with displacement plus opacity. The top bar has a pause button (`aria-pressed`); with reduced motion it starts paused, leaving only short fades.
- The icon for the view and the navigation entry is `sparkles` (already on the allowlist).

**Brain session**: a long-lived session in the Jarvis project (§17.4); the conversation history is that session, and it is visible in the host's task list (approvals are confirmed there).

- The persona is written in `dataPath/workspace/AGENTS.md` (H6, H7), which the extension writes before creating the session. The instruction file sits in the context prefix, so compaction does not compact it away; the user can edit it themselves. Key points: answer in short sentences like a friend; use the session tools to look at sessions and help the user get things done; do not modify files or run commands; do not use the question tool or enter plan mode; when mentioning a session, write `[title](pixcode-session:sess_…)`, which the page renders as a clickable tag.
- Fact: `createSession` cannot select an agent or pass a system prompt (`packages/session-control/src/contract/app.ts:62-69`), so the persona does not go through either of those routes.

**Creating and managing sessions**: the brain is an ordinary PixCode session, and the model comes with 12 session-control tools, of which the four read-only ones need no approval (`needsApproval: !readOnly`). So the extension does only six things: `createSession` (create the brain), `sendToSession` (send a message, optionally with a model, H10), `readRows` / `onDidChangeRows` (read replies), `readSession(view:"summary")` (get the `executionId`), `interruptSession`, and `openSession` (take the user to the host to confirm an approval); after P3e it also adds `onDidChangeInteractions`, `resolveInteraction`, and `setPermissionMode` (see "Approvals" below). It needs session write permission (the manifest declares `sessions.fullAccess`, which includes read and write); when not granted, it uses `grants.request` (H12) to ask the host to show the dialog.

**Approvals** (after P3e, §17.12): the brain session is in Jarvis's plugin project, and Jarvis uses `onDidChangeInteractions` to get pending approvals and questions and answers them directly in Jarvis; "Confirm in PixCode" (`openSession(brain)`) remains as a secondary entry point. Cards disappear as interactions disappear; there is no polling.

- Approval card: the tool summary and the interaction's options (allow once, always allow for this project, reject; when the CLI provides `fullAccessOption`, also show "Allow and switch to full access"). Options use Jarvis's own wording according to `kind`, and `custom` uses the wording provided by the CLI. Buttons are disabled until the acknowledgement returns; `stale` (already answered in the host) shows no prompt, and the card disappears with the snapshot.
- Question card: each AskUserQuestion question (single-choice, multiple-choice) and an "Other answer" input box (the same as the host's question panel, always present); "Answer" goes through `answer.action: "accept"` and `content` (the same shape as the host: `answers` keyed by the question's original text, `answer_<index>`, with `answer` additionally given when there is only one question; unanswered questions are omitted), and "Skip" goes through `decline`. Other questions (for example, a form requested by MCP) get only "Go confirm". When there is a pending approval or question, this turn shows "Waiting for your confirmation".
- Permission mode: Jarvis's header shows the brain session's current mode (confirm before changes, autonomous mode, full access) and can switch it; both the hover tooltip and the line above the input box after switching state "Takes effect from the next message" (§17.12 user decision: each input runs under the mode at submission time). Grants apply to the plugin as a whole: when Jarvis can read and write sessions, the manifest's `sessions.fullAccess` must also already be granted, so full access is always selectable. The settings panel's "Default permission mode" (`default_mode`) is used when creating a new brain (`createSession.mode`); an existing brain is not changed.
- The manifest's `extension.grants` is `["sessions.fullAccess", "notifications"]` (`sessions.fullAccess` includes read and write).

**Streaming**: replayable delivery pushes the assistant body's streaming text (`pixcode-protocol-v4/core.ts:47-58`), and Jarvis receives a complete reply row about every 150ms, which makes a typing effect possible without changing the host. The page follows context-inspector: only one request is in flight at a time, and notifications during it are merged.

**Scheduled digests**: the extension keeps its own timer, effective only while the App is running. The time of the last digest is found in the history from the row carrying the `[jarvis:digest]` marker; it is not stored separately. At App startup, an overdue digest is made up only once. Only sessions that changed after the last digest are written into the prompt; with no changes, nothing is sent and no model cost is incurred. The page draws marked rows as a divider plus a digest. When a digest arrives and the window has no focus, a system notification is shown via `notifications.show` (H8) and an unread badge is put on the navigation entry.

**Configurable model**: the settings panel's model dropdown comes from `models.list` (H9), saving uses `settings.update` (H1), and it takes effect on the next turn via `sendToSession`'s `model` (H10).

**State of one conversation turn**:

```text
idle ─send─► admitting ─accepted─► waiting ─body streaming─► streaming ⇄ tool (one-line summary)
             ├ queued ─turn comes─► waiting
             └ rejected ─► error
streaming/tool ─pendingApproval─► approval [Allow / Reject / Go confirm] ─answered in Jarvis or the host─► streaming/tool
running ─complete─► done ─► idle; ─interrupt─► interrupted ─► idle; ─fail─► error ─[Retry]─► admitting
```

Implementation (Jarvis, then at `examples/plugins/jarvis/`, now in the marketplace repository `ui-plugins/jarvis`):

- **Manifest**: the plugin name is `jarvis`. `extension.grants` is `["sessions.write", "notifications"]`, declaring the notifications tier from the first version so that adding digest notifications later does not require the user to grant again (more tiers would return it to pending-grant, §17.7); `protocols` is `{ sessions: 1, rows: 4 }`. One view, `home` (`scope: "app"`, icon `sparkles`, already on the allowlist; the navigation entry uses the view's icon), opened from a `nav.primary` item `home` (`target: { view: "home" }`), with nothing on the start page. `userConfig` is added in Jarvis steps 4–8 (see "Settings" below); the first version has no settings panel.
- **Code structure**: following context-inspector (TypeScript sources, with `build.mjs` producing self-contained `dist/extension.js` and `dist/view.html`; `dist/` is not committed to git; all types are imported from `@pixcode-dev/plugin-api`). The extension is the sole owner of state: the brain session, the row window, and this turn's state all live in the extension, and the page only renders the snapshot the extension gives it.
- **Communication between page and extension** (approach one, the host helper, the same as context-inspector): the page subscribes to the state resource `ui://<plugin id>/home#state`; when the extension's state changes it calls `view.notify`, and after the page receives `resources/updated` it calls the `snapshot` tool to read the whole snapshot. Only one read is in flight at a time, and notifications during it merge into a single read after it finishes. The page's actions are all view tools: `send({ text })`, `loadOlder()`, `openSession({ sessionId })`, `requestGrants()`, `retry()`. The snapshot carries only the projection needed for rendering (messages, tool summaries, this turn's state), not the raw rows.
- **Grants**: on activation, call `sessions.listProjects` once to probe the tier; when it reports `not-granted`, the snapshot state is `needs-grant`, and the page shows an explanation and a "Grant" button, which calls `grants.request` (H12) when clicked. The host has no grant-state event: if the user grants on the start page, Jarvis will not know; but the page's "Grant" button, when already granted, shows no dialog and directly returns the tier in effect, and Jarvis then continues. When a subscription ends with `not-granted` (the grant was revoked), it likewise returns to `needs-grant`.
- **Recovering the brain**: the brain's session id is stored in `dataPath/state.json` (`{ version: 1, brainSessionId }`, written atomically, written only by the extension). It is not inferred from the plugin project: the user can create tasks of their own in the Jarvis project, and not every session in the project is the brain. The session itself remains the sole source of the conversation content; the file records only "which one is the brain". At startup, if a record exists, subscribe to its rows (the subscription resolves the session through the facade, under the same grant as `readSession`). When a subscription or a send ends with `forbidden` (the session no longer belongs to this machine, for example it was deleted; see "The signal that the brain was deleted" under "Implementation (Jarvis steps 4–8)"), clear the record and show the welcome page, and the next message creates a new brain; other errors (`unavailable`, etc.) show an error and "Retry" and do not clear the record.
- **First send**: when the brain does not exist, `send` first ensures `dataPath/workspace/AGENTS.md` exists (writing it only if the file does not exist, preserving user edits), then calls `createSession({ prompt })`. No project is passed, so the session goes into the plugin project and its cwd is this directory (§17.4, H7). After creation succeeds, write `state.json`, then subscribe to rows. Later messages go through `sendToSession({ sessionId, prompt })`. For both, `requestId` is filled in by the extension process (§17.3).
- **Persona** (`AGENTS.md`, one English version, requiring replies in the user's language):

  ```markdown
  # Jarvis

  You are Jarvis, a friend who lives in PixCode. The user will come to you at any time to chat, ask about work progress, or ask you to help manage sessions in PixCode.

  ## How to talk

  - Answer in short sentences, like chatting with a friend. Use whatever language the user uses.
  - Do not write long essays or pile up headings; use short lists when needed.

  ## What you can do

  - Use the session tools to look at the user's sessions: list sessions, read session content, wait for sessions to finish.
  - Help the user do things in other sessions: create, fork, send messages, interrupt, rename, archive, pin, and open sessions. These operations ask the user to confirm first.
  - When mentioning a session, write it as `[session title](pixcode-session:session id)`, for example `[Fix login](pixcode-session:sess_…)`, so the user can open it with a click.

  ## What not to do

  - Do not modify files or run commands. When code needs changing, suggest the user do it in the corresponding session, or hand the task to that session through the session tools.
  - Do not use the question tool or enter plan mode. If something is unclear, ask directly in your reply.
  ```

- **Row window and history**: subscribe with `onDidChangeRows({ sessionId: brain })`. `reset` replaces the whole window; `rows` overwrites by `rowId`; `stale` re-reads with `readRows` (without `beforeRowId`, the most recent 200 rows) and merges. When the user scrolls to the top, the page calls `loadOlder`, and the extension calls `readRows({ beforeRowId, limit: 50 })` using the smallest `rowId` in the window and merges the result into the window; when `hasMore` is false, the page no longer shows "Earlier messages". On `reset`, previously paged-in older pages are discarded (the mirrored window is authoritative), and they are re-read when the user scrolls up again. After the extension process is replaced, the plugin reactivates and resubscribes, the first event is `reset`, and the page recovers as usual.
- **Projection** (the extension turns rows into page messages; the page does not read raw rows):
  - `userInput` with `origin` `realUser` → a user bubble.
  - `assistantText` → a Jarvis bubble, with a typing state when `state` is `streaming`.
  - A failed turn (`turnHeader` is `failed`) that replied with not a single character: after this turn's last message, add an empty failed reply, which the page draws as a one-line "Signal lost". Reason for the fix (user screenshot: the same sentence appeared twice in a row, followed by only one reply): a turn where the model errors right at the start has no `assistantText` row, so the projection leaves nothing, and when the user clicks "Retry" and resends the same sentence it looks as if it was sent twice.
  - `toolCall` → a one-line summary: the tool name and status. The `pendingApproval` "Waiting for your confirmation" card belongs to step 4.
  - `reasoning`, `turnHeader`, `hookInvocation`, `timelineMarker`, `artifact`, `subagent`, `unreadable`, and `userInput` from other origins are not shown (`turnHeader` is used only to compute this turn's state).
- **This turn's state** (the diagram above mapped onto rows; computed on the spot from the rows and the extension's in-flight calls, not stored separately):
  - A send call is in flight → `admitting`.
  - The call returns `rejected` (for `createSession`, `creation` or `firstInput` is `rejected`) → `error`.
  - After `accepted` returns, while there is still no `turnHeader` whose `sourceCommandId` equals the acknowledgement's `operation.commandId`, the state is `queued` or `waiting` according to the acknowledgement's `delivery`.
  - Once this turn's `turnHeader` exists: when `state` is `running`, a `toolCall` with `pendingApproval` → `approval`; this turn's last row being an `inputStreaming` or `running` `toolCall` → `tool`; a non-empty `assistantText` → `streaming`; otherwise `waiting`. `completedSuccess` → `idle` (done is not shown separately); `completedInterrupted` → `interrupted`; `failed` → `error`.
  - When there is no in-flight call and no acknowledgement (for example after the App restarts), take the last `turnHeader` and apply the same rules, so a turn in progress still displays.
  - While running (`admitting` through `approval`), the input box cannot send.
- **Session links**: the assistant body is restricted Markdown (paragraphs, line breaks, bold, italic, inline code, code blocks, lists, links); HTML is not rendered, and text is written only through `textContent`. Links of the form `pixcode-session:<session id>` are drawn as clickable tags; clicking calls the view tool `openSession`, and the extension calls `sessions.openSession({ sessionId })`. `http:` and `https:` links open in the browser through the page layer's `openExternal`; links with other schemes show text only.
- **Page text**: two sets, Chinese and English (zh-CN, en-US), selected by the `locale` issued by the host; other languages use English.
- **Limits**: one message is at most 4000 characters (the same as `workbench.startDraft`); only one send is in flight at a time; "Earlier messages" pages 50 rows at a time.
- **Settings** (steps 4–8): `chat_model` (chat model, `providerId/modelId`, empty meaning use the session's current model; carried on every turn via `sendToSession`'s `model`, H10), `digest_interval` (digest frequency), `quiet_hours` (quiet hours). There are no "new-session model" or "system notifications" items (user decision; see the start of §18.3).

Implementation (Jarvis steps 4–8):

- **Incremental snapshot reads by revision** (the first version's risk: every snapshot carried all messages, and during streaming every change re-read the whole thing): the extension records a version for each projected message (when the content changes, it is recorded as the revision at that time), and the snapshot carries `epoch` (randomly generated on each activation), `revision`, the id order of all messages `order`, and `changed`. The page calls `snapshot({ since: { epoch, revision } })`: when `epoch` matches, `changed` contains only messages whose version is greater than `since.revision`; otherwise (first read, extension replaced) `full: true` and `changed` is all messages. The page keeps messages by id and arranges them by `order`. Reads are still one in flight at a time, with notifications during a read merged.
- **Tool summaries**: the 12 session-control tools use a one-sentence description in Chinese and English (such as "Looked at the session list" and "Sent a message to a session"); other tools show the tool name; the status follows.
- **Approvals** (step 4): when a `toolCall`'s `status` is `pendingApproval`, draw a "Waiting for your confirmation" card at this row's position: the tool summary, the note "Confirm in PixCode", and a "Go confirm" button. The button calls the view tool `openSession({ sessionId: brain })`; the host opens the brain session and the user approves or rejects there. The card is determined solely by the row state; when the row changes to another state the card is gone, with no polling.
- **Stop** (step 5): while running (`queued` through `approval`), the send button becomes "Stop". The view tool `stop` first calls `readSession({ sessionId: brain, view: "summary" })` to get the `executionId`, then `interruptSession({ sessionId, expectedExecutionId })`. When no `executionId` can be read, it does nothing and returns `not-running`. When this turn's `turnHeader` becomes `completedInterrupted`, it shows "Stopped".
- **Errors and retry** (step 5): when this turn is `error`, show an error card: the reason and "Retry". The view tool `retryRound`: when a send was rejected (`facts.error`), resend that text (held only in the extension's memory; after an App restart this card is absent); when this turn failed (`turnHeader` is `failed`), resend the text of this turn's user input (taken from the rows, so retry still works after an App restart). Resending goes through an ordinary send, with the same model.
- **The signal that the brain was deleted** (runtime observation, PLM-JARVIS-2 g): after the user deletes the brain task (side-pane "Delete", Host `deleteTask`), the already-open row subscription does not end (the session is still in the CLI); the next `sendToSession` reports `forbidden` (app-control cannot find this task in the project tree), and a new subscription goes through the same resolution and is likewise `forbidden`. Jarvis forgets the brain only on `forbidden` (clearing `state.json`); the page returns to the welcome page, this text stays in the input box, and it prompts "The previous conversation is no longer there; send once more to start a new conversation from the beginning", and when the user sends again a new brain is created. Other errors such as `unavailable` only show an error and "Retry" and do not clear the record.
- **Digests** (step 6):
  - The prompt's first line is the marker `[jarvis:digest]`, followed by instructions and the list of changed sessions (each line `[title](pixcode-session:id)`, status, update time). The language follows the host's `locale` (`env.get`). It is sent only to the brain via `sendToSession`, with the chat model.
  - Projection: a `userInput` whose `origin` is `realUser` and whose text starts with the marker is drawn as a divider "Digest · time", not as a user bubble; the same turn's Jarvis reply carries the digest styling.
  - The time of the last digest: the `createdAt` of the last marker row in the window. When the window has none but there are earlier rows above, search upward with `readRows` (200 rows per page, at most 10 pages) looking only for marker rows, without merging them into the window; if there are none at all, treat it as never digested. This is computed from the history on the spot and is not stored separately.
  - Changed sessions: sessions in `listSessions({ limit: 200 })` (excluding archived) whose `updatedAt` is later than the last digest, excluding the brain itself, at most 30. When there has never been a digest, take those updated within the most recent digest period (`digest_interval`, or 24 hours when it is 0). If there are none, send nothing and incur no model cost; when triggered manually, the page prompts "No new changes".
  - Scheduling: the extension's own timer, effective only while the App is running. Next time = max(last digest, last check) + `digest_interval` hours; when neither exists, count from the earliest brain row ever read, so a newly created brain does not send a digest immediately, while a brain that has existed for a long time and never digested is already overdue. When `digest_interval` is 0, there is no schedule. If the due time falls in quiet hours, push it to the end of quiet hours; if the brain is running, wait until this turn ends before sending. If it is already overdue at App startup, make it up only once (after sending or checking, compute from the new time). The last-check time exists only in memory; after the extension is replaced, recompute from the last digest. When the extension is disabled, clear the timer.
  - Manual: when the brain exists and this turn is idle, a "Summarize now" button above the input box calls the view tool `digestNow`, taking the same path as the schedule (not limited by quiet hours).
- **Notifications and unread** (step 7): when the digest turn completes (the `turnHeader` corresponding to this send acknowledgement's `commandId` becomes `completedSuccess`), if not in quiet hours, call `notifications.show({ title: "Digest", body: first 240 characters of the digest body's plain text, target: { view: "home" } })`; the host decides whether to show it (window in the foreground, switch off, and rate limiting are all judged by the host, and Jarvis records only the `reason`). If no Jarvis view is open at that time, call `slots.update("home", { badge: "dot" })`; clear it when the view opens. Only the in-flight digest counts: after the extension is replaced or the App restarts, a previously in-flight digest no longer notifies.
- **Settings panel** (step 8): the ⚙ at the page's top right opens a secondary panel: chat model (the `models.list` list, plus "Follow the session", i.e. the empty value), digest frequency (off, 1, 2, 4, 8, 24 hours), quiet hours (start and end times, both may be left blank), and a button "Open Jarvis's session in PixCode" (when the brain exists). Saving calls the view tool `saveSettings`, and the extension calls `settings.update`; values come from `settings.get` and `settings.onDidChange` (the sole source is the plugin settings, and the host's plugin settings page can change the same three keys). Every subsequent turn's `sendToSession` carries `chat_model` (H10 applies only to that one input).
  - `userConfig`: `chat_model` (string, default empty), `digest_interval` (number, hours, default 4, 0 means off, 0–24), `quiet_hours` (string, `HH:MM-HH:MM`, default empty, may span midnight).
  - The panel's last line of text: system notifications are switched on and off in "Permissions" on the host's plugin detail page, and the master switch is "Task notifications" in Settings. There is no switch control, and Jarvis does not store a notification switch (user decision). There is no "new-session model" (user decision).

### 18.4 Steps and acceptance

Each step proceeds to the next only after E2E passes on desktop; the model uses replay fixtures, and GitLab uses a local mock service (accepting only the test token, recording requests but not the token). At the end of each GitLab case, a leak check is done: the isolated HOME's logs, `config.json`, and session records contain no token, while `plugin-secrets.json` does.

**GitLab** (does not depend on P3 and can run in parallel with P3):

1. H1, H4: the E2E extension PLM-EXT-P2D; after writing a sensitive key, `config.json` does not contain it, and `onDidChange` fires.
2. H3: the fixture extension accesses https through a packet-capture proxy and a custom CA, and the request appears in the proxy record.
3. H2: the fixture command opens a prefilled draft, with no automatic send and no new session.
4. Plugin skeleton, client, mock service, panel login and logout: a wrong token shows 401 and stores nothing; a correct token shows the lists; after logout, everything is cleared.
5. Panel lists, details, and actions: approve, comment, merge (with sha and confirmation); with a read-only token, write buttons are disabled; 409 prompts a refresh.
6. MCP tools and skill: when not logged in there are no tools; after logging in, in a new session the model reads the MR and writes a review; after consent, it calls the comment tool and an approval pops up; after approval the mock service receives the comment, and after rejection there is no write request at all; the merge tool also asks in plan mode.
7. The "Review with PixCode" button: the draft is prefilled, and after sending, the review completes through replay.
8. `@` entries: the group appears, and the text sent after selection is exactly `insertText`.
9. Self-hosted instance with a self-signed certificate, README, screenshots (light and dark themes, Chinese and English).

**Jarvis** (after P3a–P3d are complete. PLM-JARVIS-1 and 2, cited below, were deleted on 2026-11-07; see the start of this section):

1. Skeleton and H5, H11 (completed. PLM-JARVIS-1: navigation entry, grants, welcome page, switching the focused session; workspace switching is covered by PLM-EXT-JARVISHOST; unread badge rendering is covered by PLM-EXT-JARVISHOST, and Jarvis only clears it when the view opens): navigation entry, welcome page; after switching the focused session or switching workspace, the page instance id is unchanged; screenshots.
2. H6, H7, and first send (completed, PLM-JARVIS-1): the first message creates the brain, appearing in the Jarvis project; the replay request carries the `AGENTS.md` marker; during streaming the bubble grows at least twice.
3. History and recovery (completed, PLM-JARVIS-1): after killing the extension process, `reset` is received and it recovers; after restarting the App, it connects to the same brain; a long session pages upward.
4. Tools and approvals (completed, PLM-JARVIS-2 b): replay ListSessions (no approval) and SendToSession (approval); summary rows and "Waiting for your confirmation" appear; after clicking "Go confirm", the host opens the brain session; after approval, the card disappears.
5. Interruption and errors (completed, PLM-JARVIS-2 c, d, g): stop → interrupted; immediate error → an error card that can be retried.
6. Digests (completed, PLM-JARVIS-2 e; scheduling and quiet hours have no desktop runtime case): "Summarize now" triggers it, and marked rows are drawn as digests; with no changes, no request is sent.
7. H8, H12 (completed. PLM-JARVIS-2 a, e: grant dialog, pop-up when unfocused, unread badge; `disabled` and rate limiting are covered by PLM-EXT-JARVISHOST): grant dialog; notification pops up (when the window is unfocused); `disabled` when the global switch is off; the second one is rate-limited.
8. H9, H10 (completed, PLM-JARVIS-2 f): the dropdown lists the configured models; after saving, the next turn's request uses the new model.
