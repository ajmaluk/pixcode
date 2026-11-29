# Product Capability Map: Office and Computer Use Incubation Capabilities

## Feature Summary

| Field            | Value                                                                                                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Developer intent | Add Office suite preview/editing and Computer Use to the capability map, distinguishing the current foundation from future productized capabilities                                  |
| Capability       | Office Suite & Computer Use Incubation                                                                                                                                               |
| Change layer     | presentation                                                                                                                                                                         |
| Operating mode   | planning                                                                                                                                                                             |
| Primary seeds    | `packages/ui/src/PreviewPane.tsx`, `packages/ui/src/components/ui/pdf-viewer.tsx`, `apps/pixcode-cli/packages/document-skills-plugin`, `packages/services/src/cua-permission-broker` |
| Out of scope     | Implementing native DOCX/XLSX/PPTX editors, changing the CUA permission model, or enabling CUA by default                                                                            |

## Current Fact Versus Roadmap

| Domain              | Current                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Incubating / Planned                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Office preview      | Workspace file preview, PDF paging/zoom preview, DOCX/DOC and XLSX read-only preview                                                                                                                                                                                                                                                                                                                                                                                                                                                        | High-fidelity PPTX preview, thumbnails, and cross-page navigation; the Office native editor is still planned           |
| Office editing      | The Agent can create, edit, and validate workspace artifacts through the official DOCX/PDF/PPTX/XLSX Skills                                                                                                                                                                                                                                                                                                                                                                                                                                 | Native document/spreadsheet/presentation editing, comments, revisions, incremental saving, and export                  |
| Computer Use        | The CUA Helper enabled by default locally on macOS/Windows, permission guidance, screen reading, and native input; the model calls the `agent.computerUse` SDK through the shared-host `node_repl`, and CUA runtime/Helper state stays in the shared host; the macOS PiP session coordinator is held by the producer, and PixCode only publishes foreground session and turn facts; on Windows the top operation indicator is shown during CUA turns through the `computer-use/operation-event` runtime sideband, with a 30-second fallback | Pause/takeover, step-by-step confirmation, and Linux platform capability                                               |
| Multi-device/remote | The Desktop local Host is the CUA permission principal; the workspace file service supports local/remote                                                                                                                                                                                                                                                                                                                                                                                                                                    | Web/Mobile only consume projections or attach to an existing Desktop Host; remote Computer Use needs a separate design |

"Planned" nodes in the capability map indicate maintenance boundaries and roadmap; they do not mean a callable product interface exists today. Group-level LOC counts only code that has landed, and no code size is pre-filled for planned capabilities.

## UI Surface Matrix

| User scenario                    | UI entry                                                                                   | Shared implementation                                                                 | Display/draft owner                                                                 | Default/inherit source            | Validation/gating                                                               | Commit action                    | Authority/persistence                                         | Mode boundary                                                            | Must remain isolated from                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Preview Office/PDF files         | Workspace File Tree → Preview Pane                                                         | Preview Pane, PDF Viewer, future Office renderer                                      | Renderer preview state                                                              | workspace file metadata           | MIME/extension, size, conversion capability                                     | Read-only open/page/zoom         | Host file/document service; workspace file                    | Desktop/Web/Mobile UI can be reused; local/remote service sources differ | Agent document generation and native editing commits                                         |
| Edit Office files                | Future Office Editor                                                                       | Future document/spreadsheet/presentation editing shell                                | Renderer editor draft                                                               | Current workspace file version    | File type, write permission, version conflicts                                  | save/export/comment/revision     | Planned Host Office Document Service                          | Must support workspaceIdentity; path IO uses workspacePath               | Direct workspace execution by CLI Document Skills                                            |
| Agent creates or edits documents | Conversation + DOCX/PDF/PPTX/XLSX Skill                                                    | CLI Skill runtime, built-in tools and scripts                                         | Agent turn                                                                          | Official document-skills plugin   | Skill enabled, dependencies available, tool permissions                         | Write/modify workspace artifacts | PixCode CLI tool execution + workspace files                  | local/SSH/WSL/Docker execute in their own CLI workspaces                 | Native Office Editor draft state                                                             |
| Use Computer Use                 | Generic `node_repl` tool results, CUA permission guidance; Windows top operation indicator | shared-host node_repl runtime, CuaControlPort, Helper, Desktop Main native projection | CLI runtime lifecycle; Host CUA turn tracker; Renderer generic node_repl projection | MCP config + explicit kill switch | macOS/Windows, local Host, trusted Helper/broker token and platform permissions | observe/click/type/open app      | Desktop-local CUA Helper + shared-host CUA runtime            | macOS/Windows desktop-local; mobile uses shared-host attachment          | A remote host building its own Helper, or other MCP/subprocesses inheriting the broker token |
| Pause or human takeover          | Future Computer Use control surface                                                        | Future step projection / takeover protocol                                            | Renderer control intent                                                             | active CUA operation              | Operation stage, permissions, high-risk actions                                 | pause/confirm/take over/resume   | Not yet defined; the capability map keeps only a planned node | Control semantics for Desktop and mobile need a separate spec            | Ordinary conversation stop/permission semantics                                              |

## Shared And Divergent Behavior

| Concern              | Shared across surfaces                                                         | Deliberately different                                                                    | Why it matters for this change                                                     |
| -------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| UI/component         | Reuse the Preview Pane, Conversation Timeline, and permission-dialog framework | The Office editor and the Computer Use control panel have independent draft/control state | "Being able to see a tool card" must not be miswritten as complete Computer Use UX |
| Option source        | File types and Skill/MCP contributions all come from existing registries       | Office format capability and CUA platform capability are judged separately                | One capability being available does not mean the other is                          |
| Commit effect        | Both ultimately affect user-visible workspace or desktop state                 | Office saving writes files; CUA actions change external applications                      | The permission, undo, and recovery models are completely different                 |
| Persistence/recovery | Conversation only projects the tool lifecycle                                  | Editor draft/version and CUA live control do not share session recovery semantics         | Recovery protocols must be defined separately before future implementation         |

## Feature Relationships

| Rank           | From                              | Semantic edge                    | To                                            | Condition                                                                                                                     | Why inspect it                                                                                              | Evidence                                                                          |
| -------------- | --------------------------------- | -------------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| must-inspect   | Office preview/edit experience    | reads/writes through             | Host Office Document Service                  | When the native Office UI lands                                                                                               | The Renderer does not directly hold Node/LibreOffice file IO                                                | `IPlatformService` / Host layering constraints                                    |
| must-inspect   | Document Skills                   | produces workspace artifacts for | Office Preview                                | Current DOCX/PDF/PPTX/XLSX skill runs                                                                                         | Agent production and UI preview are two owners                                                              | `docs/document-skills-plugin.md`                                                  |
| must-inspect   | Computer Use SDK via node_repl    | executes through                 | shared-host CuaControlPort → Helper/Broker    | macOS/Windows desktop-local                                                                                                   | High-privilege actions must go through the signed Helper and fail closed                                    | `docs/cua-permission-broker/pixcode-cua-permission-broker.md`                     |
| should-inspect | Computer Use lifecycle projection | renders in                       | Conversation Timeline + Windows top indicator | Conversation uses the generic tool lifecycle; the Windows top indicator independently consumes `computer-use/operation-event` | The top indicator only expresses that the Agent is operating; it is not a live view or a takeover workbench | `packages/ui/src/v4`, `packages/desktop/src/main/windowsCuaOperationIndicator.ts` |
| invariant-only | Remote/Mobile Host                | must not create                  | Desktop CUA Helper                            | SSH/WSL/Docker/mobile remote                                                                                                  | The CUA authorization principal is the local desktop Helper                                                 | CUA broker fact spec                                                              |
| invariant-only | CUA broker credential             | must remain isolated from        | other MCP/hooks/Bash                          | All CUA runs                                                                                                                  | Prevent confused-deputy                                                                                     | CUA broker fact spec                                                              |

## State Owners And Commit Sinks

| State/fact                      | Draft/display owner                        | Authoritative owner                                     | Commit command/service                                           | Persistence/cache                                        | Evidence                          |
| ------------------------------- | ------------------------------------------ | ------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------- | --------------------------------- |
| Preview page/zoom               | Renderer                                   | Renderer preview component                              | read-only UI action                                              | ephemeral                                                | PDF Viewer                        |
| Office file bytes/version       | Renderer draft (planned)                   | Host workspace document service (planned)               | save/export                                                      | workspace file                                           | Layering constraints              |
| Agent document edit             | Conversation projection                    | CLI Tool/Skill runtime                                  | Read/Write/Edit/Bash/Skill                                       | workspace file + session event                           | document-skills plugin            |
| CUA permission subject          | Permission dialog                          | signed Computer Use Helper                              | request_access / system settings                                 | macOS TCC                                                | CUA broker docs                   |
| CUA observation/action          | Generic node_repl projection               | CuaControlPort + Helper broker                          | `agent.computerUse.<tool>` via `mcp__node_repl__js`              | tool result/session event                                | CUA broker implementation         |
| Windows CUA operation indicator | Desktop Main native projection             | CLI runtime lifecycle + desktop-local Host turn tracker | `computer-use/operation-event` → Host→Main `cua-operation-state` | ephemeral; does not enter snapshot/replayable            | `windowsCuaOperationIndicator.ts` |
| macOS CUA PiP session surface   | `@pixcode/pixcode-cua` native presentation | Desktop Main focus router + Host turn fact publisher    | typed `pip-session` presentation client                          | Helper process-local; does not enter snapshot/replayable | producer `PipSessionCoordinator`  |
| Human takeover                  | Future dedicated UI                        | Undefined                                               | Undefined                                                        | Undefined                                                | roadmap only                      |

## State And Delivery Boundary

```text
Office
Renderer Office Preview / Editor
          |
          | read / convert / save (Editor backend planned)
          v
Host File Service + Office Document Service
          |
          v
workspacePath files
          ^
          | DOCX/PDF Skill + CLI tools (current)
PixCode CLI Document Skills

Computer Use (current macOS/Windows desktop-local beta)
Renderer Conversation / Permission UI
          ^
          | ProductProjection / tool lifecycle
PixCode CLI MCP Runtime -- node_repl js / CUA SDK call -->
          |
          | shared-host bridge token + request context
          v
Local Host CUA Broker --> signed PixCode Computer Use.app --> AX / Screen / Input

CLI runtime lifecycle
        -> computer-use/operation-event sideband
        -> desktop-local Host turn tracker
        -> strict Host→Main cua-operation-state
        -> capture-excluded Windows BrowserWindow

The sideband is sent before legacy delivery filtering; it is not `session/event`, does not require
`deliveryKind`/subscription projection, and does not enter snapshot, replayable recovery, relay, or
Renderer state.

Mobile/Web -- shared-host attachment --> existing Local Host
Remote Host --------------------------X--> create/launch local Computer Use Helper
```

## Must-Preserve Invariants

| Invariant                                                       | Surfaces/modes                    | Proof needed                                                                                            | Evidence                       |
| --------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Planned nodes do not masquerade as delivered features           | Capability map                    | Node scope explicitly marks "current/planned", and group LOC counts only current code                   | map data + detail panel        |
| The Renderer does not directly own Office platform IO           | Desktop/Web/Mobile                | Future parsing/conversion/saving goes through an injectable Host service                                | architecture spec              |
| Document Skills are isolated from native Editor drafts          | Agent + UI                        | Skills can work independently; cancelling the Editor does not undo files already committed by the Agent | document skill boundary        |
| CUA is enabled by default and fails closed                      | macOS/Windows Desktop             | When explicitly disabled or when the broker/trusted runtime fails, `pixcode-cua` is not run bare        | CUA broker spec/tests          |
| Remote/Mobile do not start a separate CUA Helper                | remote/mobile                     | Only shared-host attachment reusing the local Host is allowed                                           | web remote + CUA spec          |
| The Windows indicator does not enter screenshots or replayables | Windows Desktop/Mobile attachment | `setContentProtection(true)`; state travels only via Host→Main ephemeral messages                       | operation indicator spec/tests |

## Codegraph Evidence

The current capability-map worktree has no codegraph index, so this pass used precise `rg`/file inventories to check the current implementation and does not claim a complete call graph for unindexed code.

| Seed                            | Query               | Direct callers / key path                                                                                        | Depth | Interpretation                                                                                                                                       |
| ------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PdfViewer` / Office Preview    | file/symbol scan    | Preview Pane → lazy PDF/Office content → file service                                                            | 2     | PDF, DOCX/DOC, and XLSX read-only preview exist today; PPTX/native editor are still planned                                                          |
| `document-skills-plugin`        | package/assets scan | official plugin seed → Skill discovery → scripts/references                                                      | 2     | DOCX/PDF/PPTX/XLSX Agent production capability exists today; it is not a native editor                                                               |
| `createDefaultCuaProductHelper` | focused call scan   | local services → shared-host CUA control port → Helper Host → broker                                             | 2     | CUA is enabled by default but still limited to desktop-local, and is turned off by an explicit kill switch                                           |
| `WindowsCuaOperationIndicator`  | focused call scan   | CLI runtime lifecycle → `computer-use/operation-event` → desktop-local Host tracker → Host→Main → native overlay | 4     | On Windows a read-only operation indicator is shown per Computer Use cell, with a 30-second fallback; live view and takeover are not yet implemented |

## Graph Drift Candidates

| Candidate               | Live-code evidence                                                    | Missing/stale graph relation                                        | Proposed follow-up                                                                     |
| ----------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Document production     | The official DOCX/PDF plugin is already enabled by default            | The Extension Runtime has only a generic Skills node                | Add a dedicated Document Skills node                                                   |
| Computer Use foundation | The CUA broker/Helper/AX/Input already have extensive implementations | The existing single "CUA permission helper" node is over-compressed | Split it into Helper lifecycle, trusted broker, observation, and input-execution nodes |
| Native Office UX        | Only PDF preview exists today                                         | The map has no roadmap boundary                                     | Add an incubation group and explicitly mark DOCX/XLSX/PPTX native UX as planned        |

## Graph Delta

| Status    | Node/edge                                   | Semantic reason                                                     | Evidence      | Action         |
| --------- | ------------------------------------------- | ------------------------------------------------------------------- | ------------- | -------------- |
| confirmed | `capability.office-computer-use-incubation` | The user asked to add future Office and Computer Use capabilities   | user decision | Update the map |
| confirmed | Office preview/edit roadmap nodes           | Current PDF/Skills and future native Office UX need to be separated | code + user   | Update the map |
| confirmed | Computer Use Host/CLI support nodes         | The current CUA implementation spans the Host broker and CLI MCP    | code/docs     | Update the map |
| confirmed | remote/mobile isolation edges               | The current Helper is desktop-local only                            | CUA fact spec | Update the map |

## Unresolved Questions

| Question                                              | Candidate answers                                                          | Scope difference                                                     | Owner                     |
| ----------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------- |
| Parsing/rendering kernel for the Office native editor | Web/WASM; Host conversion; hybrid                                          | Affects Web offline capability, remote latency, and file consistency | Future Office owner       |
| Computer Use human-takeover protocol                  | Single-owner lease; step-by-step confirmation; pause first, then take over | Affects multi-device control, recovery, and auditing                 | Future Computer Use owner |
| Linux Computer Use                                    | Per-platform native backend; not supported for now                         | Affects the permission model, packaging, and the E2E matrix          | Platform owner            |

## Boundary Decisions

| Boundary       | Decision                                                                                                                                                                                                                                                      | Includes                                                                      | Excludes / prunes                                                                          | Source                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------- |
| Map ownership  | The Renderer adds an incubation experience group, and Host/CLI add supporting nodes in existing groups                                                                                                                                                        | Product entry points, platform foundation, Agent runtime                      | Creating a fourth product runtime layer                                                    | user + architecture                      |
| Current/future | Scope is explicitly marked, and LOC counts only the current state                                                                                                                                                                                             | PDF, DOCX/DOC/XLSX Preview, DOCX/PDF/PPTX/XLSX Skills, macOS/Windows CUA beta | Writing PPTX preview or the Office native editor as completed                              | user + code                              |
| CUA platform   | The local macOS/Windows Helper is the current product permission principal; the model calls it through the shared-host `node_repl` SDK; Windows Main additionally projects a top indicator triggered per Computer Use cell with a 30-second fallback deadline | shared-host attachment                                                        | A remote Host building its own Helper, or writing indicator state into replayable/snapshot | CUA fact spec + operation indicator spec |
| Office IO      | The future service boundary belongs to Host Workbench Services first                                                                                                                                                                                          | local/remote files, conversion, saving                                        | The Renderer doing Node/LibreOffice IO directly                                            | architecture                             |

## Accepted Cases

| Case ID        | Setup                             | Action                     | Assertions                                                                                    | Evidence layers | E2E status |
| -------------- | --------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------- | --------------- | ---------- |
| DOC-CUA-MAP-01 | Load the capability map           | Search Office              | Find the independent incubation group and the document/spreadsheet/presentation/editing nodes | data + DOM      | automated  |
| DOC-CUA-MAP-02 | Select an Office node             | View first-order relations | Traceable to the Host document service and CLI Document Skills                                | data + DOM      | automated  |
| DOC-CUA-MAP-03 | Search Computer Use               | Select a node              | Traceable to Renderer UX, Host CUA, and CLI MCP, with scope showing current/planned           | data + DOM      | automated  |
| DOC-CUA-MAP-04 | Desktop/Mobile, light/dark themes | Adapt to the global view   | The new group does not obscure anything and there is no horizontal page overflow              | screenshot      | manual     |

## Planning Handoff

| Item             | Destination                                | Status   |
| ---------------- | ------------------------------------------ | -------- |
| Spec update      | `docs/product-capability-map.md`           | complete |
| Case catalog     | Accepted Cases in this document            | complete |
| Coverage matrix  | Accepted Cases in this document            | complete |
| Decision backlog | Unresolved Questions in this document      | complete |
| E2E handoff      | dev-docs data/layout tests + browser smoke | ready    |
