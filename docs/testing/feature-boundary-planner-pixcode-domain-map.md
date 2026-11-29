# Feature Boundary Planner PixCode Domain Map

## Background

`feature-boundary-planner` Broaden from conversion specific skill to PixCode The main process was maintained after the generic functional boundary clarification portal was cleared. formal-proof, case datalog and user cutting method, but the core is to ask the functional boundaries first. When subsequent users propose the "toggle model" "cell phone mode" "queuing" "renewal data" "persistent data update" "data tracking" etc., skill needs to list potentially cross-cutting product status and then direct users to cut branches gradually, rather than to set default dimensions.

## Objective

- Add a copy to the skill PixCode Capability domain and cross-axis reference to help users locate relevant documents, codes and status owners from natural language needs.
- Let arrays cover desktop, Web end, mobile phone remote control, remote workspace, model/provider, queue, persistence, telemetry, rendering performance, permission/tool/MCP, theme/locale Waiting for the real product intersection.
- Hold `SKILL.md` Simplify, insert detailed domain Map `references/`, load as required.
- Retention of the user cutting mechanism: skill can only present a synonym and influence, and the user cannot be left to decide the behaviour of the product in silence.

## Main factual sources

| Capability Fields                        | Representing documents                                                                                                                                | Representative Code Entry                                                                                                                                                            |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Structures and flows                     | `docs/architecture/pixcode-code-architecture-overview.md`, `docs/architecture/message-flow.md`                                                        | `packages/shared`, `packages/services`, `packages/desktop`, `packages/ui`, `apps/pixcode-cli`                                                                                        |
| Conversation Status Space                | `docs/pixcode-protocol.md`, `docs/conversation-product-state-space.md`, `docs/testing/conversation-session-*.md`                                      | `packages/formal-proof`, `packages/ui/src/v4/conversationProjectionStore.ts`, `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/`                                         |
| Models and Provider                      | `docs/working-memory/provider-refactor/design/`                                                                                                       | `packages/provider`, `packages/provider-node`, `packages/services/src/provider-runtime`, `packages/ui/src/settings`                                                                  |
| Cellular Remote Controls with Replayable | `docs/web-remote-control/*.md`, `docs/pixcode-protocol.md`                                                                                            | `packages/shared/src/pixcode-protocol-v4/`, `packages/ui/src/v4/agentConversationTransport.ts`, `packages/desktop/src/main/webRemoteControlManager.ts`                               |
| Queue / command                          | `docs/ui/chat-message-queue.md`, `docs/pixcode-protocol.md`                                                                                           | `packages/shared/src/pixcode-protocol-v4/command.ts`, `packages/ui/src/v4/SessionPane.tsx`, `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/handlers/queue.ts` |
| Persistence / identity                   | `docs/task/task-sqlite-index.md`, `docs/task/task-snapshot-on-demand.md`, `docs/remote-workspace-session-unified-settings.md`                         | `packages/services/src/session/taskIndexRepo.ts`, `packages/ui/src/store/tabWorkspaceIdentity.ts`, `packages/shared/src/workspaceSessionRestore.ts`                                  |
| Rendering performance                    | `docs/chat/message-render-performance.md`, `docs/performance/streaming-tool-input-backpressure.md`, `docs/performance/renderer-production-logging.md` | `packages/ui/src/v4/ConversationTimeline.tsx`, `packages/ui/src/v4/ConversationRowView.tsx`, `packages/ui/src/v4/conversationProjectionStore.ts`                                     |
| Monitoring / telemetry / usage           | `docs/monitoring/performance-telemetry-catalog.md`, `docs/monitoring/business-monitoring.md`, `docs/usage-stats-app-coding-plan-split.md`             | `packages/ui/src/lib/appTelemetry.ts`, `packages/ui/src/lib/uiPerfArmsTelemetry.ts`, `packages/services/src/telemetry`, `packages/services/src/usage-stats`                          |
| Permission / tool / MCP                  | `docs/permission-project-approval.md`, `docs/mcp-platform-boundary.md`, `docs/agent-tool-call-renderer.md`                                            | `packages/shared/src/pixcode-protocol-v4/`, `packages/shared/src/mcp.ts`, `packages/ui/src/v4/V4InteractionDialogs.tsx`, `packages/ui/src/ToolCallBlocks*`                           |
| Theme / locale / mobile shell            | `docs/ui/zai-themes.md`, `docs/ui/default-theme.md`, `docs/web-remote-control/mobile-theme-control.md`                                                | `packages/ui/src/i18n`, `packages/ui/src/useTheme.ts`, `packages/ui/src/WebRemoteControlMobileShell.tsx`, `packages/shared/src/protocol.ts`                                          |

## Skill Requirements for conduct

1. When the user gives PixCode Function or bug-prone Inteaction, you will first map the demand to 1-4 capacity fields, read the corresponding source document, and then read the code.
2. \_Other Organiser \_Other Organiser API.
3. The dimension extraction must contain end type and delivery syntax: desktop `desktop-continuous` With a cell phone. `web-remote-replayable` There can be no substitute for each other.
4. A distinction must be made when workingspace status `workspaceIdentity`,`workspacePath` and `workspaceKey = workspaceIdentity?.trim() || workspacePath`.
5. First list of candidates and cross-grouping, then cut with the guard, non-variant, equal value category and on behalf of case; The group that has been cut must be written invariant.
6. `undefined` Case must be converted to a small batch of questions for users, containing candidate answers and impact.
7. accepted case must state setup, action, evidence and at least one non-UI evidence layer.

## High-risk cross-axis

| Cross-axis                                                              | Why do you have to think about it?                                                                                                                                             |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Model toggle x task toggle / create / send / fork / edit / Que          | Model fact-sources between toolbar, workspace default, task config, task meta, draft session, provider registry and runtime `defaultModelRef`.                                 |
| Model/provider x Remote workspace                                       | Local app-global Provider registry and remote runtime performers are different, reconnection and runtime reveal the old state.                                                 |
| Cellular remote control x Que / Mission / exclusion / stop              | Cell phones depend on replayable imrror, snapshot watermark, owner company and host community queue, and cannot be extrapolated by desktop local queue.                        |
| Replayable snapshot x Lasting data                                      | `PixCodeTaskSnapshot.runtime` Responsive run-time supplement, do not return session JSON; Ask index only for list metadata.                                                    |
| queue x stop / compact / goal / edit / fork                             | Que is the future user's intention and cannot be rewrited by the appact, edit, fork; Stop after autoDrain Semantics need to be clarified.                                      |
| rendering performance x streaming tool input / background task / replay | Large tool input, Markdown, Mermaid, backstage jobs and replayable Gap magnify the store writing, parsing, and react render costs.                                             |
| telemetry x message stream / tool step / privacy / volume               | HF step/chunk The level events are magnified. ARMS or log volume; User content, credential, Hash and original payload cannot enter the path that should not have been entered. |
| theme / locale x desktop / mobile / persisted settings                  | The local preferences for desktop and mobile remote control themes are not compatible. Locale may affect orders, menus, toast, cut-off claims and test files.                  |
| workspace identity x cache / task list / skill/plugin/MCP load          | Remote workspace cannot be isolated by just path; Caches, queues, configurations, tasklists, and remote history are all subject to application fallback rules.                 |
| tool/MCP/permission x mobile remote                                     | MCP Platform capacity passed `IPlatformService` and shared-host Attachment to go; Mission options must pass through an anent response, not by UI guess.                        |

## Receiving and Inspection

- `feature-boundary-planner` It's... `SKILL.md` Points to the new domain map reference and requests in the process to clarify the functional boundary before making a capability domain map.
- Reference documents cover the above capability domains, factual sources, state owners and high-risk cross-axis.
- Please plan to accommodate domain lines, state owners, high-risk intersections and evidence layers.
- Run skilling, `pnpm typecheck` and `pnpm lint`.
