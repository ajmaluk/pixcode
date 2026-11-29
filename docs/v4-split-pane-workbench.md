# v4 Multi-Pane Cross-Workspace Workbench (Split-Screen Phase 2)

Status: **All entry points have been taken offline (2026-10-16)**. The two entry points of dragging a Task list item to the edge of the conversation area to create a split and
the sidebar session item "Open in split screen" were removed together with the Side Pane full view (`docs/ui/side-pane-full-view.md`);
the pane chrome "Split right / Split down" buttons have not been shown since 2026-07-13.
Already-existing split layouts and workbench groups are still rendered, focused, and closed according to this document, with no migration.
Moving a task by dragging the Task list onto a project is unaffected.

## Goals

Upgrade M5⑤'s "same-workspace 1+1 left-right split" to an "N-pane workbench":

- Layout upgrades from the single value `splitPane` to a **binary split tree** (the VS Code editor groups model): any pane can split right/down, and nesting yields grids such as 2x2. The leaf cap is `MAX_WORKBENCH_PANES = 4` (aligned with the 06-ui performance acceptance baseline "4 panes streaming simultaneously without frame drops"; it is also a soft cap on the number of CLI subprocesses inside the host).
- Pane binding upgrades to `(workspaceScope, sessionId)`: a pane carries its own workspace ownership and is **no longer limited to the same workspace**; local and remote (SSH/WSL/Docker) workspaces can combine arbitrarily.
- The connection layer adds `workspaceConnectionRegistry`: it reference-counts and reuses `transport + SessionDataLayer` by `endpointKey + workspaceKey` (isomorphic to `sessionsIndexRegistry`, with an additional 30s keep-warm).
- The primary pane (`workspace-main`) remains shell-driven (bound to `activeTaskId` and switching with workspace tabs); other panes are self-managed by `paneLayoutStore` and **resident across tabs** — tabStore and its ~46 `activeTabId` consumers have zero changes.

## Connection Topology

```text
window renderer                          host / remote host                  CLI process
  pane(A/s1) ─┐
  pane(A/s2) ─┼─ workspaceConnectionRegistry
  pane(B/s3) ─┘   Map<endpointKey+workspaceKey,
  pane(R/s4) ─┐       { transport, SessionDataLayer, refCount, keepWarm }>
              │        │
              │        ├─ local scope ──→ base services.pixcodeAgentService ──→ base local host
              │        │                   └─ processesByWorkspaceKey ┬─→ agent(A)  conversation/s1,s2
              │        │                      (one CLI per workspace)└─→ agent(B)  conversation/s3
              │        └─ remote scope ──→ sessionsById[remoteSessionId].services ──→ remote host ──→ agent(R)  conversation/s4
              └─ remote connection absent → disconnect proxy (rejects) → pane enters error/waiting-for-connection state, starts no separate runtime
```

Key points:

- A conversation topic contains only sessionId (`conversationTopic`), and workspace isolation relies on the host bucketing by workspaceKey into independent CLI processes + filtering downlink frames by workspaceKey emitter — with **zero protocol schema changes**, one window can concurrently subscribe to N workspaces.
- Multiple panes with the same workspaceKey + endpointKey share one transport + one SessionDataLayer (multiple panes for the same session converge to a single subscription through layer-internal refCount and do not trigger CLI `(connectionId, topic)` resubscription replacement).
- A remote pane's services reuse `remoteWorkspaceSessionStore.sessionsById` (the existing multi-connection Map); when a remote connection disconnects, `useWorkspaceServices` gives a disconnect proxy (all RPCs reject), subscription failure lands in the projection store's error state → the pane shows a reconnect/waiting placeholder. Starting an independent SSH/runtime for a pane is **prohibited** (remote-control protection constraint).

## Layout Layer: Binary Split Tree (paneLayoutStore v2)

```text
LayoutNode = Leaf { paneId }
           | Split { id, direction: "row"|"column", ratio, first, second }

ratio = first share, clamp [0.25, 0.75] (following phase-1 splitRatio semantics, one per Split node)

Single pane:          leaf(main)
Left-right split:         split(row){ leaf(main), leaf(pane-1) }
2x2 grid:         split(row){ split(col){ leaf(main), leaf(pane-2) },
                              split(col){ leaf(pane-1), leaf(pane-3) } }
```

- State: `{ root: LayoutNode, panes: Record<paneId, PaneBinding>, focusedPaneId }`; the primary pane (`workspace-main`) is a reserved leaf — **it does not enter `panes`**, and its binding follows shell props (activeTaskId).
- `PaneBinding = { workspaceScope, sessionId | null, restoredUnvalidated? }`;
  `workspaceScope = { workspacePath, workspaceIdentity?, remoteSessionId? }`.
- **`workspaceScope` semantics = the primary workspace to which a session belongs, and it is the connection routing key**; it is not "all paths a session can reach" (see cross-workspace session compatibility below).
- The workspaceKey basis is uniformly `workspaceIdentity?.trim() || workspacePath` (Workspace Identity constraint).
- Transition functions are all pure functions, with no-op returning the original reference: `splitPaneAt` (no-op when the leaf count reaches the cap), `closePane` (primary cannot close; the parent Split collapses to the sibling node), `bindPaneSession`, `setSplitNodeRatio`, `focusPane`, and `confirmRestoredPaneSession`.
- The Focus layer is unchanged: `focusedPaneId` is a single value; when the focused pane is not in the tree it degrades to primary. Global shortcuts (Esc stop, add-to-chat) route to the focused pane (06-ui split rule 4).
- Phase 1's rule that "a split belonging to another workspace is not rendered" is **deleted** — a pane carries its own workspace, always renders, and is resident across tabs.

### Persistence v2 and Migration

- Key `pixcode-v4-pane-layout:v2`: the whole tree + `panes` bindings (scope + sessionId) + `focusedPaneId`. `restoredUnvalidated` is not persisted and is backfilled on recovery for non-empty sessionIds.
- Compatibility reading of v1 (`pixcode-v4-pane-layout:v1` single-value splitPane): v1 stored only `workspaceKey`, and it migrates to `split(row){ main, split }` (scope.workspacePath = workspaceKey) only when that is a trusted local path (`/...` or `X:\...`); otherwise it is discarded back to a single pane. Corrupt data is discarded wholesale back to the initial layout (following phase 1's sanitize philosophy, with no partial rescue).

## Connection Layer: workspaceConnectionRegistry

- A module-level registry (isomorphic to `sessionsIndexRegistry`): key = `endpointKey(remoteSessionId ?? "__base__") + workspaceKey`.
- `acquireWorkspaceConnection(scope, agentService)` → `{ layer, transport, release }`; the first reference creates `createAgentConversationTransport + SessionDataLayer`, and after refCount reaches zero it disposes after **30s keep-warm** (preventing pane close/open and layout-drag jitter).
- An entry remembers the `agentService` reference that created it: when the same key is acquired again and the service reference has changed (remote disconnect → services renewed after reconnect), the old entry immediately expires and leaves the registry (existing leases continue holding it until release), and a new entry rebuilds with the new service — reconnect recovery needs no manual refresh.
- Services resolution belongs to the React layer (`useWorkspaceServices(path, remoteSessionId, identity)` inside `V4PaneConversationProvider`): when a remote target disconnects it obtains a disconnect proxy, subscription failure → pane error state + retry button; it **does not fall back to base services** (avoiding a remote task being queried by the local host).

## Per-Pane Provider

- `V4PaneConversationProvider({ scope, isShellWorkspace, children })`: per-pane wrapping.
  - `isShellWorkspace = pane scope's workspaceKey === the shell's current workspace`: when true it directly uses context services (byte-for-byte consistent with phase-1 behavior, and the web widescreen remote-control shell also takes this path); otherwise it resolves by scope through `useWorkspaceServices` (cross-workspace panes can be created only from desktop entry points).
  - The inner layer wraps `ServiceProvider services={paneServices}`: hooks in the pane subtree such as attachment upload and sessions-index guards use the pane's own accessor.
  - Context shape is unchanged (`{ layer, sendCommand, attachmentPut }`), and `SessionPane` has zero awareness.
- Mobile `/remote`'s `V4ChatPane` (single pane, no split) continues using the original `V4ConversationProvider` (per-workspace direct construction), and the remote-control replayable chain is untouched.

## Recovery Guard (Per-Pane Generalization)

```text
Recovery timing (each restoredUnvalidated pane independent):

localStorage ─→ paneLayoutStore(v2 recovery, backfill restoredUnvalidated)
                    │
V4PaneWorkbench ────┼─→ pane rendering (render first, do not block)
                    └─→ PaneRestoredGuard(pane scope)
                          acquireSessionsIndex({ workspaceKey, endpointKey: remoteSessionId })
                          wait for first real snapshot (workspaceId !== null)
                            ├─ session present → confirmRestoredPaneSession(paneId)
                            ├─ session deleted → closePane(paneId)
                            └─ subscription failure/remote endpoint absent → do not judge, retain pane as
                               error/waiting-for-connection state (pane's own retry covers it, do not mistakenly close)
```

Contract for the data layer: **a session will and only will appear in its primary workspace's sessions-index** — the guard looking up by the pane's primary workspace scope is complete (still holds after cross-workspace sessions land).

## Entry Points

- Dragging, the sidebar session item "Open in split screen", and ordinary session clicks uniformly enter `workbenchSessionPlacement`: a pure resolver decides current guard, focus existing, split draft, create/extend group, or replace focused pane, and the executor then commits in the order "pane/group owner updates first, shell active synchronizes after". Dragging accepts only an actual split decision and passes the hit side/anchor; right-click defaults to right and allows focus existing; ordinary clicks use selection intent. A task item carries complete workspacePath/workspaceIdentity/remoteSessionId, and cross-workspace equality uses workspaceKey. The entry gate `V4SplitPaneEntryProvider` (desktop shell and non-remote-control) semantics are unchanged.
- Pane chrome (2026-07-08 ruling): no horizontal header bar occupying layout height is rendered. Split entries "Split right / Split down" (draft, bound to the current pane's workspaceScope) and "Close pane" (primary has no close) are uniformly placed in the floating action group at the pane's top right, avoiding crowding the first line of conversation content. When non-primary and workspace ≠ the shell's current workspace, the workspace-name badge enters the left side of the same floating group (remote adds a host identifier). The badge is a pure display slot, and a future cross-workspace session's "A +2" multi-path badge extends there.
- **Temporary takedown (2026-07-13)**: conversation-area pane chrome temporarily does not display the "Split right / Split down" buttons; the underlying binary layout, split callback interfaces, close pane, workspace badge, and sidebar "Open in split screen" entry are retained, so later restoring the chrome entry needs no state or protocol migration.

## Compatibility with "Cross-Workspace Sessions" (Future Input, Pre-Embedded This Phase)

A future cross-workspace session = one primary workspace + multiple auxiliary paths (additional directories the agent can operate), with primary/auxiliary on the same endpoint and the relationship recorded in the data layer. This phase pins four points:

1. `PaneBinding.workspaceScope` semantics are fixed as **primary workspace** (connection routing key); auxiliary paths are session attributes (delivered through projection/sessions-index) and do not enter the layout layer — at that time `paneLayoutStore` has zero schema changes.
2. The connection registry routes by primary workspace (a cross-workspace session remains one agent, one connection); no API opening for "multi-workspace connection aggregation" is left.
3. workspaceKey equality is used only for ownership/isolation, never for "path capability" derivation; UI presentation of auxiliary paths is a pure display increment.
4. The same-endpoint constraint for primary/auxiliary is guaranteed by the creation entry; the pane workbench makes no cross-endpoint aggregation assumption.

Protocol extension path (additive at that time, without changing existing fields): add `auxiliaryPaths?` to the `createSession` payload; sessions-index items expose the primary/auxiliary relationship.

## Protocol Surface Memo (This Phase's Conclusions)

- **Zero schema changes**. A filled implementation gap: CLI `v4-bridge.createSessionRecord`'s `workspaceId` upgrades from "always treated as a local workspacePath" to resolution through the remote identity dual (`buildRemoteWorkspaceIdentity` family, without hand-written concatenation) — a precondition for a remote pane draft's first send creating a session.
- The `visibility: foreground/background` subscription field is already reserved in the protocol and unconsumed by the CLI; if 4 panes streaming simultaneously measurably drops frames, CLI flush grading by visibility can be done later (additive).
- Conversation subscribe has no `subscriberScope` (the host process-level single connectionId + per-topic single subscription already converges); only when "multiple independent subscription consumers for the same session" appear in the future should it be supplemented by reference to sessions-index.

## Implementation Change-Surface List (In Landing Order)

| #   | Touchpoint                                                                                                           | Change                                                                                                                                                                                                                                                                                                |
| --- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `packages/ui/src/v4/paneLayoutStore.ts`                                                                              | Rewrite as v2: binary split tree + `panes: Record<paneId, PaneBinding>` + persistence v2 (`pixcode-v4-pane-layout:v2`) and v1 migration; delete the `splitPaneForWorkspace` visibility rule. A new pane id takes the maximum `pane-<n>` sequence in the tree +1 (v1 migration retains the `split` id) |
| 2   | `packages/ui/test/v4PaneLayoutStore.test.ts`                                                                         | Rewrite unit tests: tree operations/cap/collapse/v1 migration/focus degradation/persistence closed loop                                                                                                                                                                                               |
| 3   | `packages/ui/src/v4/workspaceConnectionRegistry.ts` (new)                                                            | Reference counting + 30s keep-warm + agentService generation invalidation; pattern follows `sessionsIndexRegistry.ts`                                                                                                                                                                                 |
| 4   | `packages/ui/src/v4/V4ConversationContext.tsx`                                                                       | Add `V4PaneConversationProvider` (registry lease + pane-level `ServiceProvider` wrapping + `isShellWorkspace` using context services); retain the original `V4ConversationProvider` for mobile `V4ChatPane`                                                                                           |
| 5   | `packages/ui/src/v4/V4WorkspaceChatArea.tsx`                                                                         | Rewrite as recursive split-tree rendering; generalize `SplitPaneDivider` (direction-aware + per-node CSS variable `--v4-split-<nodeId>`, dragging still rAF direct-write with zero rendering); componentize the per-pane recovery guard (`PaneRestoredGuard`)                                         |
| 6   | `packages/ui/src/v4/SessionPane.tsx`                                                                                 | Change Esc-stop and add-to-chat listening from "primary only" to "focused pane" (06-ui split rule 4); add split/close/badge props pass-through                                                                                                                                                        |
| 7   | `packages/ui/src/v4/ConversationHeader.tsx`                                                                          | Change "Split/Close split" to "Split right/Split down/Close pane" + workspace badge (shown when non-primary and ≠ the shell's current workspace, with a host identifier for remote); copy enters i18n in both languages                                                                               |
| 8   | `packages/ui/src/v4/workbenchSessionPlacement.ts` / `V4WorkspaceChatArea.tsx` / `app-shell/WorkspaceShellLayout.tsx` | Dragging, right-click split, and ordinary clicks share the placement resolver/executor; entries provide only intent, side, anchor, and complete workspace scope, and are disabled when leaves reach the cap and the target has no existing ownership                                                  |
| 9   | Subagent child details                                                                                               | Already migrated to workspace right-side tabs and no longer enter the split-pane workbench; ordinary session "Open in split screen" remains unchanged                                                                                                                                                 |
| 10  | `packages/ui/src/v4/index.ts`                                                                                        | Update export surface (replace old/new transition functions/types)                                                                                                                                                                                                                                    |
| 11  | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/v4-bridge.ts`                                              | Resolve `createSessionRecord`'s `workspaceId` through the remote identity dual (`buildRemoteWorkspaceIdentity` family) and add unit tests — a precondition for a remote pane draft's first send creating a session                                                                                    |
| 12  | Historical three `conversation-session-v4-split*.test.ts` files                                                      | Deleted on 2026-07-13 because explicit buttons were taken offline; regression coverage for the Task list drag entry still needs maintenance                                                                                                                                                           |

Untouched surfaces: `tabStore` (and its ~46 `activeTabId` consumers), `splitPaneEntryContext` gate semantics, mobile `/remote`'s `V4ChatPane` chain, `pixcode-protocol-v4` schema, and the host/services layer (`processesByWorkspaceKey` bucketing is ready).

Verified key facts (directly dependably usable during implementation):

- Host-side `conversationFrameEmitters` / `processesByWorkspaceKey` are both bucketed by workspaceKey, with no single-value assumption for one window concurrently subscribing to N workspaces;
- `remoteWorkspaceSessionStore` already has the `sessionsById` multi-connection Map and `resolveRegisteredWorkspaceServices`; but when a remote target disconnects it **must** take `useWorkspaceServices`' disconnect proxy path and must not fall back to base services;
- `sessionsIndexRegistry` is already isolated by `endpointKey + workspaceKey`, and the per-pane recovery guard can reuse it directly;
- Existing e2e contracts: `v4-pane-shell-<paneId>` (`data-pane-id`/`data-focused`), `v4-session-pane-<paneId>`, `TID_V4_SPLIT_OPEN/CLOSE/DIVIDER`, sidebar `TID_V4_TASK_OPEN_IN_SPLIT`, and localStorage keys (v1→v2 needs helper constants synchronized).

## Verification Baseline

- Unit tests: paneLayoutStore v2 state machine (tree operations/cap/collapse/v1 migration/focus degradation/persistence closed loop) and workspaceConnectionRegistry (counting/keep-warm/service generation/reuse).
- E2E (testid contract): `TID_V4_PANE_SHELL`/`TID_V4_SESSION_PANE` dynamic suffix paneId is unchanged; divider `TID_V4_SPLIT_DIVIDER` carries data-split-id; the main flow (open split → draft first send binds → drag width → refresh recovery → close) follows the existing three split e2e cases.
- Performance baseline (06-ui): interaction does not drop frames with 4 panes streaming output simultaneously.
- Verification items to add: real-device SSH regression for remote panes (disconnect placeholder/reconnect recovery/remote draft session creation).
