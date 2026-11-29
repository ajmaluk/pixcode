// Model and pure state machine of binary split tree in split-screen Layout layer.
// Alignment: Focus points to the pane of Layout,
// pane points to (workspaceScope, sessionId), and SessionDataLayer has zero awareness of the upper two layers.
//
// Design boundaries:
// - layout = binary split tree (VS Code editor groups model): any pane can be split right/down,
//   Nesting results in 2x2 equal grids; leaves capped at MAX_WORKBENCH_PANES (performance baseline 4 panes).
// - pane binding = { workspaceScope, sessionId }: pane comes with workspace ownership (including remote
//   remoteSessionId), no longer limited to the same workspace; the earlier version of "split" belongs to another workspace
//   "Do not render" rule is deleted - pane is resident across workspace tabs.
// - workspaceScope semantics = the primary workspace to which the session belongs, which is the connection routing key;
//   It is not "all paths that the session can reach" (the auxiliary path across workspace sessions in the future will be
//   session attribute, does not enter the layout layer).
// - The primary pane (workspace-main) is a reserved leaf: it does not enter panes, and the existing selection state is used for binding.
//   (activeTaskId → shell props), avoid double writing with pixcodeSessionStore/tabStore;
//   tabStore (workspace tab semantics) doesn't move at all.
// All transfer functions have no side effects; if there are no changes, the original reference is returned (zustand avoids re-rendering).

/** The primary pane has a fixed id (the hard-coded paneId is used, and the testid contract remains unchanged). */
export const V4_PRIMARY_PANE_ID = "workspace-main";

/** The upper limit of the number of leaf panes (the performance acceptance baseline is "4 panes can be streamed simultaneously without dropping frames"; it is also the soft upper limit of the number of CLI sub-processes). */
export const MAX_WORKBENCH_PANES = 4;

/** Split proportion boundary: the minimum proportion of the first subtree is 25% / the maximum proportion is 75% (drag and persistence share the same clamp). */
export const SPLIT_RATIO_MIN = 0.25;
export const SPLIT_RATIO_MAX = 0.75;
export const DEFAULT_SPLIT_RATIO = 0.5;

export function clampSplitRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) {
    return DEFAULT_SPLIT_RATIO;
  }
  return Math.min(SPLIT_RATIO_MAX, Math.max(SPLIT_RATIO_MIN, ratio));
}

/**
 * The pane's workspace belongs to (= the session's primary workspace, connection routing key).
 * - Local: only workspacePath;
 * - Remote (SSH/WSL/Docker): workspaceIdentity required (Workspace Identity constraint),
 *   remoteSessionId Points to the connection to remoteWorkspaceSessionStore (resolved by identity by default).
 */
export interface PaneWorkspaceScope {
  readonly workspacePath: string;
  readonly workspaceIdentity?: string;
  readonly remoteSessionId?: string;
}

/** Unified identity/isolation semantics: workspaceKey = workspaceIdentity?.trim() || workspacePath. */
export function paneWorkspaceKey(scope: PaneWorkspaceScope): string {
  return scope.workspaceIdentity?.trim() || scope.workspacePath;
}

export function paneBindingMatchesSession(
  binding: PaneBinding | null | undefined,
  scope: PaneWorkspaceScope,
  sessionId: string,
): boolean {
  return Boolean(
    binding?.sessionId === sessionId &&
    paneWorkspaceKey(binding.workspaceScope) === paneWorkspaceKey(scope),
  );
}

export interface PaneBinding {
  /** = The primary workspace (connection routing key) to which the session belongs; the secondary path is not here. */
  readonly workspaceScope: PaneWorkspaceScope;
  /** The bound CLI session; null = draft (empty pane moving line: bind in place after first creatingSession). */
  readonly sessionId: string | null;
  /** Read-only pane does not render composer/input; currently used for child sessions opened inside subagent lines. */
  readonly readOnly?: boolean;
  /**
   * Bindings that are restored from persistence and whose existence has not been verified by the scope's sessions-index (the tag itself is not persisted).
   * present → confirmRestoredPaneSession cleared; deleted → closePane collapsed gracefully.
   */
  readonly restoredUnvalidated?: boolean;
}

export type SplitDirection = "row" | "column";

/** IDE-style drag-and-drop splitting direction: left/up is inserted in front of the anchor, right/down is inserted after the anchor. */
export type PaneSplitSide = "left" | "right" | "up" | "down";

export type PaneLayoutNode =
  | { readonly type: "leaf"; readonly paneId: string }
  | {
      readonly type: "split";
      /** Split node id (drag CSS variable and setSplitRatio positioning key). */
      readonly id: string;
      readonly direction: SplitDirection;
      /** First subtree proportion, clamp [0.25, 0.75]. */
      readonly ratio: number;
      readonly first: PaneLayoutNode;
      readonly second: PaneLayoutNode;
    };

export interface PaneLayoutSnapshot {
  readonly root: PaneLayoutNode;
  /** Non-primary pane binding; primary binding follows shell props (activeTaskId) and is not included in this table. */
  readonly panes: Readonly<Record<string, PaneBinding>>;
  /** The only "current" pane in the entire application (Focus layer single value). */
  readonly focusedPaneId: string;
}

export const PRIMARY_LEAF: PaneLayoutNode = {
  type: "leaf",
  paneId: V4_PRIMARY_PANE_ID,
};

export const INITIAL_PANE_LAYOUT: PaneLayoutSnapshot = {
  root: PRIMARY_LEAF,
  panes: {},
  focusedPaneId: V4_PRIMARY_PANE_ID,
};

// ============================================================================
// Tree tool (unchanged path remains structurally shared = original reference).
// ============================================================================

/** Prequel collection leaf paneId. */
export function leafPaneIds(node: PaneLayoutNode): string[] {
  if (node.type === "leaf") {
    return [node.paneId];
  }
  return [...leafPaneIds(node.first), ...leafPaneIds(node.second)];
}

export function countPanes(state: PaneLayoutSnapshot): number {
  return leafPaneIds(state.root).length;
}

/** Whether it is possible to remove new panes (number of leaves < MAX_WORKBENCH_PANES). */
export function canAddPane(state: PaneLayoutSnapshot): boolean {
  return countPanes(state) < MAX_WORKBENCH_PANES;
}

function leafExists(node: PaneLayoutNode, paneId: string): boolean {
  if (node.type === "leaf") {
    return node.paneId === paneId;
  }
  return leafExists(node.first, paneId) || leafExists(node.second, paneId);
}

/** When the focus pane is not in the tree (such as just being closed/recovering data abnormally), it degenerates to primary. */
export function effectiveFocusedPaneId(state: PaneLayoutSnapshot): string {
  return leafExists(state.root, state.focusedPaneId) ? state.focusedPaneId : V4_PRIMARY_PANE_ID;
}

/** Assign a new pane id: pane-<n>, n = the maximum existing serial number in the tree + 1 (no collision with the workspace-main/split reserved id). */
function allocatePaneId(root: PaneLayoutNode): string {
  let max = 0;
  for (const paneId of leafPaneIds(root)) {
    const match = /^pane-(\d+)$/.exec(paneId);
    if (match) {
      max = Math.max(max, Number(match[1]));
    }
  }
  return `pane-${max + 1}`;
}

function splitNodeIds(node: PaneLayoutNode): string[] {
  if (node.type === "leaf") {
    return [];
  }
  return [node.id, ...splitNodeIds(node.first), ...splitNodeIds(node.second)];
}

/** Assign new split node id: n<k> (short id, enter CSS variable name --v4-split-<id>). */
function allocateSplitNodeId(root: PaneLayoutNode): string {
  let max = 0;
  for (const id of splitNodeIds(root)) {
    const match = /^n(\d+)$/.exec(id);
    if (match) {
      max = Math.max(max, Number(match[1]));
    }
  }
  return `n${max + 1}`;
}

/** Replace the paneId leaf with replacement; missed paths keep the original reference. */
function replaceLeaf(
  node: PaneLayoutNode,
  paneId: string,
  replacement: PaneLayoutNode,
): PaneLayoutNode {
  if (node.type === "leaf") {
    return node.paneId === paneId ? replacement : node;
  }
  const first = replaceLeaf(node.first, paneId, replacement);
  const second = replaceLeaf(node.second, paneId, replacement);
  if (first === node.first && second === node.second) {
    return node;
  }
  return { ...node, first, second };
}

/** Remove leaves: The parent split node collapses into sibling subtrees; returning null means the entire tree is removed (only if the root is the leaf). */
function removeLeaf(node: PaneLayoutNode, paneId: string): PaneLayoutNode | null {
  if (node.type === "leaf") {
    return node.paneId === paneId ? null : node;
  }
  const first = removeLeaf(node.first, paneId);
  if (first === null) {
    return node.second;
  }
  const second = removeLeaf(node.second, paneId);
  if (second === null) {
    return node.first;
  }
  if (first === node.first && second === node.second) {
    return node;
  }
  return { ...node, first, second };
}

function replaceSplitRatio(node: PaneLayoutNode, splitId: string, ratio: number): PaneLayoutNode {
  if (node.type === "leaf") {
    return node;
  }
  if (node.id === splitId) {
    return node.ratio === ratio ? node : { ...node, ratio };
  }
  const first = replaceSplitRatio(node.first, splitId, ratio);
  const second = replaceSplitRatio(node.second, splitId, ratio);
  if (first === node.first && second === node.second) {
    return node;
  }
  return { ...node, first, second };
}

// ============================================================================
// Pure state machine (single test object)
// ============================================================================

/**
 * Split at anchor pane: anchor leaf replaced by split node { anchor, new pane },
 * The new pane binds the binding (draft or existing session) and takes over focus.
 * The anchor is not in the tree / the number of leaves reaches the upper limit → no-op (original quote).
 */
export function splitPaneAt(
  state: PaneLayoutSnapshot,
  anchorPaneId: string,
  direction: SplitDirection,
  binding: PaneBinding,
): PaneLayoutSnapshot {
  if (!leafExists(state.root, anchorPaneId) || !canAddPane(state)) {
    return state;
  }
  const newPaneId = allocatePaneId(state.root);
  const splitNode: PaneLayoutNode = {
    type: "split",
    id: allocateSplitNodeId(state.root),
    direction,
    ratio: DEFAULT_SPLIT_RATIO,
    first: { type: "leaf", paneId: anchorPaneId },
    second: { type: "leaf", paneId: newPaneId },
  };
  return {
    root: replaceLeaf(state.root, anchorPaneId, splitNode),
    panes: { ...state.panes, [newPaneId]: binding },
    focusedPaneId: newPaneId,
  };
}

/**
 * Split around the anchor pane: left/up puts the new pane in front of the anchor, right/down behind it.
 * Drag-and-drop split screen needs to retain the user's orientation intention; the old splitPaneAt continues to maintain the "anchor in front, new pane in back" contract.
 */
export function splitPaneAtSide(
  state: PaneLayoutSnapshot,
  anchorPaneId: string,
  side: PaneSplitSide,
  binding: PaneBinding,
): PaneLayoutSnapshot {
  if (!leafExists(state.root, anchorPaneId) || !canAddPane(state)) {
    return state;
  }
  const newPaneId = allocatePaneId(state.root);
  const anchorLeaf: PaneLayoutNode = { type: "leaf", paneId: anchorPaneId };
  const newLeaf: PaneLayoutNode = { type: "leaf", paneId: newPaneId };
  const before = side === "left" || side === "up";
  const splitNode: PaneLayoutNode = {
    type: "split",
    id: allocateSplitNodeId(state.root),
    direction: side === "left" || side === "right" ? "row" : "column",
    ratio: DEFAULT_SPLIT_RATIO,
    first: before ? newLeaf : anchorLeaf,
    second: before ? anchorLeaf : newLeaf,
  };
  return {
    root: replaceLeaf(state.root, anchorPaneId, splitNode),
    panes: { ...state.panes, [newPaneId]: binding },
    focusedPaneId: newPaneId,
  };
}

/**
 * Close pane: leaves are removed, parent split nodes collapse into sibling subtrees; bindings are removed.
 * primary cannot be closed; pane is not in the tree → no-op. Focus is returned to primary when pane is closed.
 * Close pane ≠ Stop session: Just unsubscribe from the view, and the session will still run in the CLI.
 */
export function closePane(state: PaneLayoutSnapshot, paneId: string): PaneLayoutSnapshot {
  if (paneId === V4_PRIMARY_PANE_ID || !leafExists(state.root, paneId)) {
    return state;
  }
  const root = removeLeaf(state.root, paneId) ?? PRIMARY_LEAF;
  const panes = { ...state.panes };
  delete panes[paneId];
  return {
    root,
    panes,
    focusedPaneId: state.focusedPaneId === paneId ? V4_PRIMARY_PANE_ID : state.focusedPaneId,
  };
}

/** The draft pane first binds the session in place after createSession. no-op when pane is unbound/unchanged (and has no pending validation flags). */
export function bindPaneSession(
  state: PaneLayoutSnapshot,
  paneId: string,
  sessionId: string,
): PaneLayoutSnapshot {
  const binding = state.panes[paneId];
  if (!binding || (binding.sessionId === sessionId && !binding.restoredUnvalidated)) {
    return state;
  }
  // Real-time binding is authoritative and does not require further verification: rebuild without restoredUnvalidated.
  return {
    ...state,
    panes: {
      ...state.panes,
      [paneId]: { workspaceScope: binding.workspaceScope, sessionId },
    },
  };
}

/**
 * Replaces the complete session binding of a non-primary pane in place.
 * After draft split, the normal session click will only update the shell activeTaskId, resulting in primary
 * The draft is overwritten by the new session; here first replace the scope + session owner of the focused secondary.
 */
export function replacePaneBinding(
  state: PaneLayoutSnapshot,
  paneId: string,
  binding: PaneBinding,
): PaneLayoutSnapshot {
  if (!state.panes[paneId] || paneId === V4_PRIMARY_PANE_ID) {
    return state;
  }
  return {
    ...state,
    panes: {
      ...state.panes,
      [paneId]: binding,
    },
    focusedPaneId: paneId,
  };
}

export function findPaneIdForSession(
  state: PaneLayoutSnapshot,
  scope: PaneWorkspaceScope,
  sessionId: string,
): string | null {
  for (const [paneId, binding] of Object.entries(state.panes)) {
    if (paneBindingMatchesSession(binding, scope, sessionId)) {
      return paneId;
    }
  }
  return null;
}

/** Drag and drop width adjustment submission: position according to the split node ID, clamp to [25%, 75%]; return to the original reference unchanged. */
export function setSplitNodeRatio(
  state: PaneLayoutSnapshot,
  splitId: string,
  ratio: number,
): PaneLayoutSnapshot {
  const root = replaceSplitRatio(state.root, splitId, clampSplitRatio(ratio));
  if (root === state.root) {
    return state;
  }
  return { ...state, root };
}

/** Focus pane: Only accept leaves that exist in the current tree, and the rest are no-op (original reference). */
export function focusPane(state: PaneLayoutSnapshot, paneId: string): PaneLayoutSnapshot {
  if (state.focusedPaneId === paneId || !leafExists(state.root, paneId)) {
    return state;
  }
  return { ...state, focusedPaneId: paneId };
}

/** Clear the pending verification mark after the persisted restored pane binding has been verified by sessions-index to be present. no-op when unmarked. */
export function confirmRestoredPaneSession(
  state: PaneLayoutSnapshot,
  paneId: string,
): PaneLayoutSnapshot {
  const binding = state.panes[paneId];
  if (!binding?.restoredUnvalidated) {
    return state;
  }
  return {
    ...state,
    panes: {
      ...state.panes,
      [paneId]: {
        workspaceScope: binding.workspaceScope,
        sessionId: binding.sessionId,
      },
    },
  };
}

/**
 * Sidebar/drill-down "Open in split screen": The session is already in a certain pane (press workspaceKey + sessionId to determine, etc.
 * belonging/isolation semantics) → focus it; otherwise split the currently focused pane to the right. The upper limit is reached and there is no existing pane → no-op.
 */
export function openSessionInNewPane(
  state: PaneLayoutSnapshot,
  scope: PaneWorkspaceScope,
  sessionId: string,
): PaneLayoutSnapshot {
  const workspaceKey = paneWorkspaceKey(scope);
  for (const [paneId, binding] of Object.entries(state.panes)) {
    if (
      binding.sessionId === sessionId &&
      paneWorkspaceKey(binding.workspaceScope) === workspaceKey
    ) {
      return focusPane(state, paneId);
    }
  }
  return splitPaneAt(state, effectiveFocusedPaneId(state), "row", {
    workspaceScope: scope,
    sessionId,
  });
}
