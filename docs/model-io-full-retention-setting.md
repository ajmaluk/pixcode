# ModelIO Full Retention Setting

## Status

- This document defines product and implementation boundaries for the ModelIO full-retention switch in Settings.
- This is an App-global diagnostic preference and does not belong to conversation/session recovery state.
- Off by default; historical `setting.json` files without this field are treated as off.

## User Semantics

Settings / Agent Capabilities / Behavior and Tools provides a "Retain full model I/O" switch:

- Off: keep the current bounded mode. Production retains at most 3 session files, resetting a single session at 64 MiB; development resets a single session at 256 MiB; request messages use `full` / `delta` / `tail` compaction, with production pruning duplicate large fields.
- On: from the next model attempt, write complete records, without evicting old session files, resetting by single-session capacity, generating `delta` / `tail`, or performing production field pruning.
- Switching does not rewrite, restore, or delete existing records. After turning off again, bounded policy resumes from the next write.
- When on, prompts, tool inputs/results, and model outputs save completely; this setting changes only retention policy, not security redaction boundaries.
- Credential redaction for Headers and Anthropic request metadata is a security boundary that no mode can disable.

## State and Sync Path

```text
Settings Switch
  |
  | ISettingService.update({ modelIoFullRetentionEnabled })
  v
~/.pixcode/v2/setting.json                    authoritative app preference
  |
  +--> current Local Host ------------------+
  |                                         |
  +--> active Remote/Bot Host --------------+ App runtime preference sync
                                            |
                                            v
                              workspace/updateModelIoPreferences
                                            |
                                            v
                              workspace-scoped pixcode-cli process
                                            |
                          +-----------------+-----------------+
                          |                                   |
                    resident apps                      future apps
                    update adapter                     inherit snapshot
                          |                                   |
                          +-----------------+-----------------+
                                            v
                                  ModelIO write boundary
```

Sync constraints:

- Local, SSH, WSL, Docker, and Server remote all use the same desktop App global preference; remote workspaces do not read remote-side `setting.json` as the authoritative value.
- Hosts cache the latest preference and resend it after creating or restarting workspace CLIs, before allowing session work.
- New protocol methods use method-not-found compatibility for old CLIs: settings still persist, old CLIs continue bounded mode; existing AskUserQuestion preference sync must not be affected.
- Mobile `/remote` still attaches to existing Hosts/CLIs, without new standalone runtimes or changes to `desktop-continuous` / `web-remote-replayable` delivery semantics.

## Writer Behavior

```text
write model_io record
  |
  v
sanitize headers / request metadata       always
  |
  +-- fullRetention = true --> append complete sanitized record
  |
  `-- fullRetention = false
         |
         +--> production duplicate-field pruning
         +--> full / delta / tail compaction
         +--> session-count rotation
         `--> per-session size reset
```

Switch values snapshot at the start of each model attempt; when switching occurs mid-request, the current attempt keeps its start-time mode and the next attempt takes effect, avoiding uncertain semantics within one record.

## Impact Brief

### Feature Summary

| Field            | Value                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Developer intent | Add a default-off ModelIO full-retention switch                                                                                 |
| Capability       | ModelIO diagnostics retention                                                                                                   |
| Change layer     | presentation / draft-default / commit-effect / persistence                                                                      |
| Operating mode   | planning                                                                                                                        |
| Primary seeds    | `AgentBehaviorSectionContent`, `appSettingsSchema`, `syncAppRuntimePreferences`, `AiSdkModelAdapter`, `writeModelIODebugRecord` |
| Out of scope     | Conversation content, task snapshots, queues, stream replay, ModelIO reading UI, log export policy                              |

### UI Surface Matrix

| User scenario                           | UI entry                                           | Shared implementation                    | Display/draft owner           | Default/inherit source              | Validation/gating | Commit action                                      | Authority/persistence                                      | Mode boundary                                 | Must remain isolated from                                            |
| --------------------------------------- | -------------------------------------------------- | ---------------------------------------- | ----------------------------- | ----------------------------------- | ----------------- | -------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------- |
| Retain complete model diagnostic traces | Settings / Agent Capabilities / Behavior and Tools | `AgentBehaviorSectionContent` + `Switch` | `useSettings` shared snapshot | `appSettingsSchema` default `false` | boolean schema    | `ISettingService.update` + runtime preference sync | `~/.pixcode/v2/setting.json` + active CLI runtime snapshot | Desktop/web UI shared; local/remote Host sync | Conversation/session recovery, provider configuration, log redaction |

### Shared And Divergent Behavior

| Concern              | Shared across surfaces                                   | Deliberately different                               | Why it matters for this change                        |
| -------------------- | -------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------- |
| UI/component         | Reuse SettingsRow/Switch                                 | No second entry                                      | Avoid multiple draft owners                           |
| Default/inheritance  | All workspaces read the App-global default false         | Old CLIs without hot-sync support continue bounded   | Preserve backward compatibility                       |
| Commit effect        | Local and remote active CLIs both receive the preference | Standalone CLI has no UI and continues default false | Do not expand CLI config contracts                    |
| Persistence/recovery | App setting persists                                     | Does not enter session/task snapshots                | Avoid diagnostic preferences polluting recovery state |

### Feature Relationships

| Rank           | From            | Semantic edge   | To                               | Condition           | Why inspect it                        | Evidence                                                                        |
| -------------- | --------------- | --------------- | -------------------------------- | ------------------- | ------------------------------------- | ------------------------------------------------------------------------------- |
| must-inspect   | Settings switch | persists-to     | App settings                     | always              | Defaults and historical compatibility | `validationAppSettings.ts`, `settingService.ts`                                 |
| must-inspect   | App settings    | syncs-to        | active local/remote CLI          | active workspace    | Switching needs immediate effect      | `useSettingService.ts`, `pixcodeAgentService.ts`, `botRemoteWorkspaceBridge.ts` |
| must-inspect   | CLI preference  | controls        | ModelIO writer                   | every model attempt | Defines full vs bounded branches      | `runner.ts`, `runner-debug.ts`                                                  |
| should-inspect | full retention  | increases       | retained diagnostic volume       | enabled             | Redaction cannot be disabled          | `runner-debug-redaction.ts`, i18n copy                                          |
| invariant-only | full retention  | must-not-mutate | conversation delivery/recovery   | all modes           | Only diagnostic persistence changes   | architecture docs                                                               |
| evidence-only  | capability      | covered-by      | schema/UI/protocol/adapter tests | implementation      | Proves end-to-end boundaries          | listed tests below                                                              |

### State Owners And Commit Sinks

| State/fact            | Draft/display owner             | Authoritative owner            | Commit command/service               | Persistence/cache   | Evidence               |
| --------------------- | ------------------------------- | ------------------------------ | ------------------------------------ | ------------------- | ---------------------- |
| User selection        | Settings React snapshot         | `ISettingService`              | `update()`                           | `setting.json`      | UI/service tests       |
| Active CLI preference | Host latest preference snapshot | workspace CLI protocol context | `workspace/updateModelIoPreferences` | process memory only | protocol/service tests |
| Single-write mode     | `AiSdkModelAdapter`             | adapter attempt snapshot       | runner input                         | none                | adapter tests          |

### Must-Preserve Invariants

| Invariant                                        | Surfaces/modes        | Proof needed                                        | Evidence                     |
| ------------------------------------------------ | --------------------- | --------------------------------------------------- | ---------------------------- |
| Default-off fully preserves old bounded behavior | all                   | existing rotation/size/delta tests continue passing | adapters tests               |
| Credential redaction always on                   | full + bounded        | full record headers remain redacted                 | adapters tests               |
| Do not start dormant workspaces                  | local/remote          | runtime preference sync only targets active clients | service implementation/tests |
| Do not change desktop/mobile delivery            | continuous/replayable | no realtime schema/state change                     | static boundary review       |

### Codegraph Evidence

| Seed                          | Query                           | Direct callers / key path                               | Depth | Interpretation                                         |
| ----------------------------- | ------------------------------- | ------------------------------------------------------- | ----- | ------------------------------------------------------ |
| repository root               | settings/runtime/modelIO impact | codegraph index unavailable; used focused `rg` fallback | 0     | graph drift must be checked by text/type/test evidence |
| `AgentBehaviorSectionContent` | callers                         | `SettingsPage`                                          | 1     | single UI entry                                        |
| `syncAppRuntimePreferences`   | callers                         | Root/useSettings/Bot remote bridge                      | 2     | local and remote runtime sync owner                    |
| `writeModelIODebugRecord`     | callers                         | generate/stream recorder                                | 2     | single persistence boundary                            |

### Graph Drift And Delta

The current graph has no ModelIO retention capability. Before implementation, add the capability, Settings surface, Host/CLI sync service, ModelIO JSONL persistence, test evidence, and their semantic edges; codegraph has no index established, so seed validity is verified through `rg`, typecheck, and tests.

## Case Planning

### Boundary Decisions

| Boundary                  | Decision                                                                          | Includes                                     | Excludes / prunes      | Source                           |
| ------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------- | ---------------------- | -------------------------------- |
| Full-retention definition | Prohibit all automatic deletion, resets, delta/tail, and production field pruning | Complete request/response diagnostic fields  | Security redaction     | user intent + security invariant |
| Effective scope           | App-global, immediate sync to active local/remote CLIs                            | future and resident apps                     | standalone CLI UI      | app settings architecture        |
| Historical handling       | No backfill, no rewriting                                                         | future attempts                              | Restoring evicted data | append-only boundary             |
| conversation E2E          | Add none                                                                          | schema/UI/protocol/adapter integration tests | session state matrix   | no conversation behavior change  |

### Candidate And Accepted Cases

| Case ID   | Setup                                                 | Action                                       | Assertions                                                                      | Evidence layers     |
| --------- | ----------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------- | ------------------- |
| MIO-FR-01 | empty historical settings                             | load settings                                | switch/default is false                                                         | schema              |
| MIO-FR-02 | bounded production writer                             | write multiple sessions and growing context  | max 3 files; delta/tail and size reset unchanged                                | adapter/files       |
| MIO-FR-03 | full retention enabled                                | write multiple sessions and repeated context | all files remain; each record is full; production duplicate fields remain       | adapter/files       |
| MIO-FR-04 | full retention enabled with oversized session file    | append next record                           | existing file is not reset and no `modelIOReset` marker is emitted              | adapter/files       |
| MIO-FR-05 | active local/remote services                          | toggle switch                                | setting persists, active Host ACKs, cross-window payload includes full snapshot | UI/service/protocol |
| MIO-FR-06 | full retention record contains credentials in headers | write record                                 | sensitive headers remain `[redacted]`                                           | adapter/files       |

### Pruning Decisions

| Decision ID | Pruned combinations                   | Guard/invariant                                                | Product reason                                   | Representative coverage |
| ----------- | ------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------ | ----------------------- |
| MIO-PR-01   | session phase × queue × delivery kind | writer mode does not read or write these states                | avoid false conversation coupling                | static review           |
| MIO-PR-02   | provider/model Cartesian product      | retention branch is provider-neutral after record construction | one generate/stream representative is sufficient | adapter unit tests      |
| MIO-PR-03   | theme × locale × viewport screenshots | standard SettingsRow/Switch only, no new layout primitive      | bilingual copy + component render test           | UI unit test            |
