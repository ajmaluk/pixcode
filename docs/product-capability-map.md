# PixCode Product Capability Map

## Goals

This document defines the maintenance criteria for the PixCode product capability map. The relationship map is neither a code directory map nor an organizational chart; it answers:

1. Whether product capabilities mainly run in Renderer, Host, or PixCode CLI, or belong to engineering infrastructure outside the product runtime;
2. Which capability groups compose each top-level area;
3. Which independently maintainable capability nodes each capability group contains;
4. Through what semantics different nodes depend on each other;
5. Which capability owners need to be invited to review together for cross-team changes.

The interactive relationship map is hosted by `apps/dev-docs`. After running `pnpm dev:docs`, visit
`http://localhost:5186/?view=capabilities`.

![PixCode product capability map preview](./product-capability-map-preview.png)

## Graph model

```text
Top-level Area
  └─ Capability Group
       ├─ Capability Node
       ├─ Capability Node
       └─ Capability Node

Capability Node ── semantic relationship ──> Capability Node
```

- **Top-level Area**: the first three areas are divided by real deployment and state boundaries into Renderer, Host, and PixCode CLI; the fourth area is engineering infrastructure outside the product runtime.
- **Group**: a capability collection within a top-level area suitable for assignment to one primary maintenance team or owner, such as Agent Core, account entitlements, build/release, and test automation.
- **Node**: a maintainable unit with independent product semantics, authoritative state, or commit side effects.
- **Edge**: records only dependencies with explicit product semantics, without drawing every static code reference as a product relationship.

## Naming rules

- Capability groups, nodes, and owners uniformly use "Chinese (English)", with Chinese as the primary identification text and existing English names retained in full-width parentheses.
- Product abbreviations such as MCP, OAuth, CLI, UI, CDP, CUA, and ARMS are not forcibly translated but should still have their Chinese semantics completed.
- Names in the map describe product capabilities and do not directly copy directory names, class names, or historical compatibility-layer names.

## Layout algorithm

The relationship map renders with React Flow and uses a "capability-group-first" two-stage deterministic layout. Node-level cross-group references affect only groups' adjacency order and no longer directly pull whole capability groups into different Layers:

```text
Intra-group nodes + intra-group relationships ──> independent ELK Layered per capability group
                              |
                              +──> compact node positions + intra-group orthogonal routing

Same-layer cross-group node relationships ──> aggregated into a weighted group relationship graph ──> relationship-degree-first traversal
                                           |
                                           v
                                 ELK Rectangle Packing
                                           |
                                           v
Renderer -> Host -> PixCode CLI fixed layer order
                  +
Engineering Infrastructure sits below the three layers
                  +
React Flow cross-group edges
```

- Top-level areas and capability groups both use React Flow parent nodes; a capability group sits inside a sole top-level area, and a capability node sits inside a sole primary capability group.
- Each capability group independently uses ELK Layered to compute node positions and intra-group orthogonal bend points, with intra-group relationships still participating in ordering and avoidance.
- Cross-group node relationships within the same top-level area are aggregated by source/target capability group into weighted undirected adjacency relationships; relationship degree and edge weight serve as the stable traversal order, letting strongly related groups sit adjacent first without allowing a single cross-group long edge to enlarge inter-group layering.
- Capability groups use ELK Rectangle Packing for compact packing; Renderer, Host, and PixCode CLI keep the fixed left-to-right runtime layer order, with engineering infrastructure as an independent area centered below the three layers.
- The layout uses a stable random seed, definition order as tie-breaker, and deterministic input, guaranteeing the same data yields the same layout for convenient review and screenshot comparison.
- The layout uses a compact spacing profile: compressing top-level area outer margins, capability-group spacing, intra-group node spacing, and node card widths; text still uses the original `text-ui-*` hierarchy without trading font-size reduction for density.
- Top-level area titles, capability-group titles, and their child elements' start positions use the same geometric constants; child elements must sit below the title separator line with at least 12px of canvas spacing, and bilingual titles, owners, and scale badges must not intrude into child-element areas.
- Cross-group relationships are drawn by React Flow from nodes' actual positions; they stay weakened by default, and selecting a node or group highlights related relationships and labels, avoiding full cross-group lines overwhelming the group hierarchy.
- React Flow is responsible for viewport, selection, keyboard reachability, and rendering only visible elements; ELK is responsible only for layout and owns no interaction state.

## Implementation boundaries

- The authoritative data for capability groups, nodes, and relationships lives in
  `apps/dev-docs/src/data/productCapabilityMap.ts` and cannot be embedded in static HTML again.
- The interactive page lives in `apps/dev-docs/src/capability-map/`, loading React Flow and ELK on demand through dynamic import
  to avoid affecting the stdio and protocol documentation first screens.
- `docs/product-capability-map-preview.png` is a document preview, not authoritative data or an interactive implementation.

## Visual encoding

- Top-level areas, capability groups, and nodes uniformly use neutral colors, with ownership expressed only through spatial containment and titles.
- Color is used only for edges, not for capability-group or node classification, avoiding one color expressing two semantics at once.
- Edges simultaneously use color, solid/dashed line styles, and text labels, and relationships cannot be identified by color alone.
- Layer order is fixed as "capability-group backgrounds → semantic edges → group titles and nodes → edge labels"; edge labels are the highest semantic layer and must completely overlay nodes and lines without being clipped or obscured by nodes.
- In the overview, same-group edges are more prominent than cross-group edges; after selecting a group, first-order relationships are highlighted but dense labels hide, and after selecting a node only that node's first-order relationship labels show.
- Selecting a capability group or node updates only highlighting and details, without changing the current viewport's zoom or position.
- The capability map records no concrete personnel assignments and provides no personnel selection or personnel-responsibility highlighting; a capability group's owner describes only the suggested maintenance role.
- The canvas wheel zooms in or out centered on the pointer position; panning the canvas uses pointer dragging, not wheel movement.
- Clicking a blank canvas area is equivalent to clicking "Reset": it clears search and selection, restores all relationship filters, and fits the global overview.

## Code volume estimation

Capability groups may carry "Estimated Production LOC" and an estimation confidence, used to help judge maintenance burden but not to substitute for dependency impact analysis:

- Product-runtime capability groups are estimated from tracked TypeScript/JavaScript files' non-empty physical lines including comments, excluding docs, dist, node_modules, generated, fixtures, and locale data.
- Engineering-infrastructure capability groups count their primary engineering source: beyond TypeScript/JavaScript they may include CI YAML, Shell, PowerShell, and build configuration; shared E2E harnesses, runners, and reporters count toward infrastructure, while concrete product features' E2E cases are not doubly attributed to the test platform.
- An incubation capability group's LOC counts only product code already landed; planned nodes may have no implementation, and estimated future code volume cannot inflate group scale.
- Each file belongs to only one primary capability group; cross-group shared infrastructure, Workflows, generic protocols, development tools, and code whose owner cannot be stably judged are not forcibly apportioned.
- Group titles use a neutral compact badge showing `≈23.6k LOC`; after selecting a group, the detail panel shows the complete estimated line count and confidence.
- LOC is metadata only and does not participate in ELK ordering, group area, node area, or edge routing calculations, avoiding large groups swallowing small groups under linear scaling.
- Code volume is a manual audit snapshot, not a real-time build metric. After capability boundaries, directory ownership, or large-scale refactors change, it should be re-audited and the authoritative data updated.
- Test code can be counted separately in a dedicated audit; because end-to-end tests often cover multiple groups, this map by default does not write test line counts into group titles.

## Capability group complexity metrics

Group titles simultaneously display three dimensions, `LOC · In · Out`, distinguishing code scale, degree of being depended on, and degree of external dependency:

- `LOC` follows the primary production code volume estimate.
- In-degree is the number of directed capability edges whose target node belongs to the current group and whose source node belongs to another group.
- Out-degree is the number of directed capability edges whose source node belongs to the current group and whose target node belongs to another group.
- Multiple node-level relationships between the same pair of capability groups are counted separately; intra-group relationships do not count toward group-level in-degree or out-degree.
- In-degree and out-degree are always computed from the complete authoritative relationship graph and do not change with relationship-type toggles or the "cross-group relationships only" filter, avoiding metrics drifting with browsing state.
- The three metrics stay independently displayed and are not combined into a single score. LOC represents maintenance scale, in-degree is closer to being depended on and change impact surface, and out-degree is closer to integration burden; the three have different dimensions, and direct weighting would manufacture unfounded precision.
- After selecting a capability group, the detail panel should explain the complete LOC, in-degree, and out-degree separately; title badges provide only a compact overview.

## Edge types

| Type        | Meaning                                                                                | Example                                                                        |
| ----------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `state`     | State projection, authoritative facts, or persistence relationships                    | ProductProjection projects to Conversation UI                                  |
| `runtime`   | Triggering execution, calls, or runtime hosting                                        | Automation Scheduler triggers Agent Turn Runtime                               |
| `shared`    | Sharing of candidates, components, configuration, or extension resources               | Provider Registry provides candidates to Model Selector                        |
| `delivery`  | Cross-process, cross-device delivery or recovery paths                                 | Mobile Replayable enters the same Host through Shared Host Attachment          |
| `invariant` | Boundaries that must stay isolated, must not overstep authority, or must not be shared | Task Index must not become the authoritative source for conversation body text |

## Three-layer runtime boundaries and engineering infrastructure

```text
Renderer (Desktop/Web/Mobile)
  Composer / Settings / Timeline / Charts / Workbench UI
                         |
                         | intent, query, projection subscription
                         v
Host (Local/SSH/WSL/Docker/Shared Host)
  platform services / process supervision / routing / attachment
                         |
                         | PixCode Protocol / service RPC
                         v
PixCode CLI
  AgentRuntime / CommandInbox / ProductProjection /
  session event journal / usage SQLite
```

| Runtime layer                     | State or side effects owned                                                                                                                                      | Explicitly not owned                                                  |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Renderer layer                    | Input drafts, selection state, filter scope, chart ranges, UI projection cache                                                                                   | Agent runtime state, conversation body text, CLI queue, usage facts   |
| Host layer                        | Window-level services, Credential, remote connections, process supervision, attachment routing, platform IO, remote entitlement requests, Telemetry/ARMS sending | Conversation body text, Agent turns, mobile replayable business state |
| Agent runtime layer (PixCode CLI) | Agent/Turn, CommandInbox, ProductProjection, session events, model/tool execution, session recovery, usage SQLite authoritative facts                            | Renderer drafts, window layout, Electron platform state               |

- Desktop Renderer, the future Web App, and Mobile Renderer reuse product semantics but connect to the Host through different attachments.
- SSH, WSL, Docker, and local windows all have workspace-level connections established by the Host; remote workspaces must carry `workspaceIdentity` and `remoteSessionId` throughout.
- The Host and relay only route and deliver; they do not copy the CLI's conversation, queue, snapshot, or usage authoritative state.
- Desktop `desktop-continuous` and mobile `web-remote-replayable` are Host delivery capabilities; both consume the same CLI ProductProjection, but their recovery semantics must not spread into each other.
- The capability map displays `desktop-continuous` as "Desktop Continuous"; `continuous` here means the complete direct realtime communication profile, not "continuous delivery", and does not include mobile replayable's gap/snapshot recovery semantics.

Engineering infrastructure belongs to none of the three layers above and does not participate in online request pipelines:

```text
Renderer  ->  Host  ->  PixCode CLI
    \           |          /
     \          |         /
      +---------+--------+
                |
                | Build, verify, measure, release
                v
Engineering Infrastructure
  Build & Release Engineering
  Test Automation Platform
  Quality Intelligence & Engineering Governance
```

- Engineering infrastructure can build, verify, observe, and release the first three layers but cannot become an online runtime dependency of Renderer, Host, or CLI.
- The Host's "client update lifecycle" is responsible only for client checking, downloading, installing, and update-completion presentation; CI packaging, signing, notarization, artifact upload, CDN warm-up, and grayscale/stable releases belong to "Build & Release Engineering".
- The test platform owns shared harnesses, runners, capture/replay, fixture contracts, cross-platform execution, and promotion tools; concrete feature cases' product assertions are still jointly maintained by the corresponding capability groups.
- Quality data records only test results, coverage, failure artifacts, durations, trends, and engineering budgets, and must not mix in `/report`, ARMS/RUM, Conversation telemetry, or local App Usage.

## Capability groups

| Top-level area | Capability group                              | Maintenance boundary                                                                                                            |
| -------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Renderer       | Conversation & Task Experience                | Composer, Projection Store, Timeline, conversation actions, task navigation, attachment experience                              |
| Renderer       | Model & Account Experience                    | Provider Settings, Model Selector, plan status/purchase, plan usage UI                                                          |
| Renderer       | Extension Experience                          | Plugin/Skill/MCP and other extension settings, marketplace, and import entries                                                  |
| Renderer       | Browser & Workbench Experience                | Browser, File, Terminal, Git/Diff product UI                                                                                    |
| Renderer       | Office Suite & Computer Use Incubation        | PDF/Office preview and editing roadmap, Computer Use task experience, human takeover and safety confirmation                    |
| Renderer       | Automation Experience                         | Scheduled automation, off-peak tasks, and Bot configuration/history UI                                                          |
| Renderer       | UI Platform                                   | Design system, themes, internationalization, responsiveness, Settings/Onboarding                                                |
| Renderer       | Insights & Feedback Experience                | App Usage charts, Feedback entry, Resource Manager presentation                                                                 |
| Host           | Account & Entitlements                        | OAuth/Credential, Plan Identity, Start/Coding/Team Plan, payments, remote quota/monitor                                         |
| Host           | Extension Management & Sync                   | Plugin install/upgrade, resource contributions, cross-local/remote sync                                                         |
| Host           | Browser & Computer Use Platform               | BrowserView/WebContentsView, CDP backend, Computer Use Helper lifecycle, trusted broker, system observation and input execution |
| Host           | Workspace & Delivery                          | workspace identity, Local/Remote Host, mobile remote control, continuous/replayable                                             |
| Host           | Workbench Services                            | File/Terminal/Git services                                                                                                      |
| Host           | Automation & Channel Runtime                  | scheduler, automation records, off-peak, Bots, third-party channels                                                             |
| Host           | Client Platform                               | Electron lifecycle, client updates, Feedback tickets and diagnostic bundles                                                     |
| Host           | Data & Observability                          | App Usage bridge, product telemetry, Conversation telemetry, ARMS, performance reliability, logs and process monitoring         |
| PixCode CLI    | Agent Core                                    | runtime assembly, turn state machine, context, memory, compact, stream recovery, goal/target, failure close-out                 |
| PixCode CLI    | Conversation Runtime                          | session lifecycle, input admission, CLI queue, event journal, ProductProjection, fork/rewind                                    |
| PixCode CLI    | Model Capabilities                            | provider runtime, catalog capabilities, token budgets, multimodality, reasoning and tool capabilities                           |
| PixCode CLI    | Tool Runtime & Safety                         | Built-in tools, scheduling, permissions, mode policies, tool artifacts                                                          |
| PixCode CLI    | Multi-Agent                                   | Subagent profiles, child runtime, interaction coordination and background tasks                                                 |
| PixCode CLI    | Extension Runtime                             | MCP, Skills, Hooks, Commands, Memory resources                                                                                  |
| PixCode CLI    | Browser Runtime                               | Browser Use Plugin, Node REPL/Playwright, Headless backend                                                                      |
| PixCode CLI    | Usage Observability                           | model/turn/tool usage facts, SQLite 30-day retention and App Usage SQL aggregation                                              |
| Infrastructure | Build & Release Engineering                   | GitLab pipelines, cross-platform builds, packaging/signing, notarization, artifacts, CDN, grayscale/stable releases             |
| Infrastructure | Test Automation Platform                      | Desktop/CLI E2E harnesses, capture/replay, cross-platform execution, fault injection, case admission and promotion              |
| Infrastructure | Quality Intelligence & Engineering Governance | E2E reports, coverage, quality trends, static gates, engineering performance and failure artifacts                              |

## Plan, App Usage, and observability boundaries

```text
Renderer
  Plan status/purchase UI ─────────────> Host Subscription & Billing
  Plan usage UI <────────────────── Host Plan Quota & Monitor <── Coding / Team Plan backend
  Start Plan UI <──────────────── Host Start Plan balance       (does not use monitor)

  App Usage Dashboard
          ^
          | snapshot
Host      |
  App Usage Protocol Bridge       Product Telemetry / ARMS / Logs
          ^                                  |
          | usage/stats                      `--> External data and diagnostics backends
PixCode CLI |
  App Usage SQL Aggregation
          ^
          |
  model_usage / turn_usage / tool_usage SQLite (30 days)
          ^
          |
  Model / Turn / Tool lifecycle facts
```

- Personal Coding Plan, Team Plan, and Start Plan are three different entitlement identities and must be split into independent nodes.
- Start Plan uses OAuth pixcode JWT with balance/daily quota; it does not use the Coding Plan monitor API.
- Team Plan uses organization/project/project-key isolation and cannot degrade into a display label of the personal Coding Plan.
- Plan Quota & Monitor is remote commercial plan data; on failure it must not fall back to App Usage.
- App Usage is local product usage statistics. Its authoritative source is the PixCode CLI default
  `~/.pixcode/cli/db/db.sqlite` tables `model_usage`, `turn_usage`, and `tool_usage` with independent semantics,
  provided to Host and Renderer through the `usage/stats` protocol; it is not a billing ledger.
- `/report` product telemetry, ARMS/RUM, Conversation telemetry, log infrastructure, and App Usage are different channels
  and must no longer be merged into one `telemetry` or `usage-quota` node.

## Agent Core and Conversation Runtime boundaries

Agent Core is no longer compressed into the four nodes Turn, Context, Compact, and Session. Within PixCode CLI at least the following must be distinguished:

```text
Agent Core
  Runtime Bootstrap
  Turn Orchestration
  Context Assembly
  Memory Recall & Write
  Context Compaction
  Model Step / Streaming Recovery
  Goal / Target Continuation
  Runtime Fault Recovery

Conversation Runtime
  Session Lifecycle & Resume
  Input Admission / Queue / Steering
  Command ACK / Dedupe / Recovery
  Session Event Journal
  ProductProjection
  Branch / Retry / Rewind
  Session Store
```

- Agent Core is responsible for how one round of work executes; Conversation Runtime is responsible for how multi-round product state is admitted, persisted, projected, and recovered.
- Model Capabilities provides model catalogs, limits, modalities, and provider options; model-step streaming order, backpressure, and durable event close-out belong to Agent Core.
- Tool Runtime owns registry/scheduler/executor/permission; Agent Core only consumes tool lifecycle results to continue the turn.
- Extension Runtime owns discovery and loading of MCP/Skills/Hooks/Memory resources; Agent Core owns how they enter context and turns.
- Multi-Agent owns child runtime and brokers; each child internally still reuses Agent Core, but raw child events must not directly pollute the parent conversation projection.

## Model capability boundaries

Model capabilities are an independent core capability, belonging neither to Agent Core nor merged with account entitlements. They simultaneously provide model facts to the runtime and multiple product entries:

```text
Provider Registry
               |
               v
Model Catalog & Capabilities
        |              |                 |
        |              |                 +--> Reasoning & Tool Capabilities
        |              +--------------------> Multimodal Capabilities
        +-----------------------------------> Context & Output Limits
               |
               v
Model Selector
        |
        +--> Composer / Conversation
        +--> Subagent Profiles
        +--> Scheduled Automation
        +--> Off-Peak / Bots

Context & Output Limits ──> Model Runtime
        |
        +────────────> Compact & Memory
```

- The model catalog owns capability facts such as `contextWindow`, `maxOutputTokens`, input/output modalities, reasoning, tool calls, and structured output.
- `contextWindow - maxOutputTokens` jointly decides the input budget and compact threshold; the model output cap also enters provider adapter requests.
- The catalog schema can describe text, image, video, audio, and PDF modalities; the current Agent request pipeline already capability-gates image, video, and PDF, while audio is still not a delivered input pipeline. The capability map records two boundary layers, "model catalog declarations" and "effective model/provider wire capabilities", without miswriting catalog declarations as fully landed audio runtime support.
- The model selector can reuse candidate building and UI components, but each entry's draft and commit state must be isolated: conversation selection writes the current runtime / projection, automation writes automation records, and Subagents write profiles / overrides.
- OAuth, Credential, Coding Plan, Usage, and Quota affect provider availability and allowances but are independently maintained by "Account & Entitlements", connected to model capabilities through relationship edges without sharing authoritative state with the model catalog or model runtime.

## Office and Computer Use incubation boundaries

Office and Computer Use are cross-layer product domains but add no fourth product runtime layer. Renderer owns preview, editing, operation trajectories, and takeover experience; Host owns file/conversion services and the system-level CUA permission principal; PixCode CLI executes Agent intent through Document Skills and Computer Use MCP.

```text
Renderer
  Office Preview/Editor (PDF, DOCX/DOC, XLSX read-only current; native editing/PPTX preview planned)
  Computer Use Task / Takeover UX (permission entry current; control UX planned)
                    |
                    | intent / projection / workspace-scoped IO
                    v
Host
  File Service + Office Document Service (planned)
  Computer Use Helper Lifecycle + Trust Broker + Surface/Input Backend (macOS beta)
                    ^
                    | PixCode Protocol / per-server MCP broker credentials
                    |
PixCode CLI
  Document Skills（DOCX/PDF/PPTX/XLSX current）
  Computer Use MCP Integration (current beta)
```

- The current Office product foundation is read-only Preview Pane support for PDF, DOCX/DOC, and XLSX plus the official DOCX/PDF/PPTX/XLSX Document Skills; this does not equal having an Office native editor, comments/revisions, or native PPTX preview.
- Future Office native UI parsing, conversion, saving, and version-conflict handling stay first within the Host Workbench Services boundary, and Renderer does not directly reference Node, LibreOffice, or local-path implementations.
- Current Computer Use is a macOS/Windows desktop-local internal beta with explicit opt-in/kill switch. Signed Helper, peer/token validation, permissions, and input execution failures must fail closed.
- Mobile Web can reuse the desktop's existing Local Host only through shared-host attachment; SSH/WSL/Docker or mobile remote Hosts must not start a local Computer Use Helper.
- The capability map uses node scope to distinguish "Current", "Incubating", and "Planned"; group-level LOC and complexity reflect only current code and confirmed semantic edges.

## 2026-08 current capability fact supplement

This update brings recently landed fine-grained capabilities into the map; they still follow the Renderer → Host/transport → CLI runtime authoritative-state boundaries.

| Capability                           | Current facts                                                                                                                                                                                                             | Map boundary                                                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Office file preview                  | Preview Pane already supports PDF, DOCX/DOC, and XLSX (read-only, bytes fetched by the workspace file service); native editing, saving, comments, and revisions remain planned                                            | Preview connects to `file-service`; the future Office Document Service carries only the native editing/conversion roadmap                     |
| Video input and sent media           | Composer can attach image/video, with model capabilities and provider wire jointly deciding sendability; sent media displays as an ordered gallery/video preview, and audio input remains undelivered                     | Media preview consumes only safe local/remote previews and does not write attachment drafts or media state into the relay                     |
| This turn's Hook summary             | Only real client-visible Hook executions show an Anchor/Popover summary, whose content is safe facts such as source, status, and duration                                                                                 | Projected from ProductProjection to desktop-continuous and web-remote-replayable, without exposing sensitive details such as commands/paths   |
| MCP settings and official Server MCP | The settings page shows localized initialize/tools/list diagnostics attributed by `pluginId`; the official Server MCP handles auth/quota/unavailable separately, and advertised capabilities cannot serve as entitlements | Diagnostics belong to the Renderer settings projection; credentials, quotas, and request state remain maintained by Host/account entitlements |
| Browser Tab lifecycle                | Embedded Browser has a 32-tab hard cap and in-process lifecycle; `open` reuses an agent-owned same-site Tab by default and creates one only when no candidate is found, with `tabs.new` semantics unchanged               | Reuse/caps are Browser runtime + Host facts, adding no task-end cleanup or cross-process persistence                                          |
| `/plan` shortcut entry               | A bare `/plan` only switches Plan Mode; with task text it switches and submits compare-and-set style; attachment scenarios reject the shortcut                                                                            | This is a Composer/Commands UI intent, adding no protocol fields, persistence events, or second input queue                                   |

## Authoritative state boundaries

```text
UI intent
   |
   v
Host service / transport
   |
   v
workspace CLI command inbox
   |
   v
Agent runtime + ProductProjection
   |
   +---- desktop-continuous ------> Desktop UI
   |
   `---- web-remote-replayable ---> Mobile UI
```

- CLI runtime / ProductProjection is the authoritative source for conversation body text and runtime state.
- The Task SQLite index owns only task-list metadata, not session body text.
- Desktop Main and external relays only schedule, pair, and pass through data; they own no task/session/queue/snapshot business state.
- `workspaceIdentity?.trim() || workspacePath` is used for identity isolation; `workspacePath` is used for file and command execution.
- Shared UI, field names, or option sources do not imply shared draft state and commit side effects.

## Maintenance approach

When adding or modifying a capability node:

1. First confirm the node's user semantics, authoritative state, and commit landing point;
2. First judge whether the capability belongs to the Renderer / Host / PixCode CLI runtime or only to engineering infrastructure that builds, verifies, measures, and releases the product, then place it in the sole primary capability group;
3. Add only cross-node relationships with explicit semantics;
4. If it is only a test dependency or statically reachable relationship, it does not enter the product map;
5. When desktop/mobile or local/remote are involved, clarify the `clientMode`, `deliveryKind`, and workspace identity boundaries;
6. Synchronously update the group, node, and relationship data in `apps/dev-docs/src/data/productCapabilityMap.ts`.
