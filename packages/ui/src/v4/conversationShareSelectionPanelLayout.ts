/** Share the geometric constraints of the selection panel; the panel content itself is still adaptive by CSS. */
export const CONVERSATION_SHARE_SELECTION_PANEL_EDGE_INSET_PX = 24;
export const CONVERSATION_SHARE_SELECTION_PANEL_DOCK_GAP_PX = 16;
/** Two rows of candidates (48px each, 8px apart) plus 16px padding above and below the panel, below which the panel is no longer available. */
export const CONVERSATION_SHARE_SELECTION_PANEL_MIN_HEIGHT_PX = 120;
export const CONVERSATION_SHARE_SELECTION_PANEL_MAX_HEIGHT_PROPERTY =
  "--conversation-share-selection-panel-max-height";
export const CONVERSATION_SHARE_SELECTION_PANEL_CENTER_Y_PROPERTY =
  "--conversation-share-selection-panel-center-y";

export interface ConversationShareSelectionPanelLayoutInput {
  /** Height of session content container, excluding WorkspaceHeader. */
  containerHeightPx: number;
  /** Bottom Top of composer/share dock, coordinates relative to session content container. */
  dockStartPx: number;
}

export interface ConversationShareSelectionPanelLayout {
  centerYPx: number;
  maxHeightPx: number;
  topPx: number;
  bottomPx: number;
}

function normalizeSize(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

/**
 * Calculate the panel's maximum visible height and vertical anchor point.
 *
 * When the panel content is small, the actual height is determined by content measurement; only max-height is provided here to avoid
 * The natural height exceeds the bottom dock and blocks the input area. The top baseline is fixed within the margin safe area,
 * When a bottom collision occurs, only the visible height of the panel is compressed, and the list is still scrolled by ScrollArea.
 *
 * can't just do `min(Container available height, dock height above)`, short viewport or high dock Down
 * The latter approaches 0 and the panel is compressed into an unusable zero-height sheet. Now keep a minimum height:
 * The top safety distance is recovered first, and then the dock distance is allowed to be invaded if it is still not enough, and it always does not exceed the container itself.
 */
export function resolveConversationShareSelectionPanelLayout({
  containerHeightPx,
  dockStartPx,
}: ConversationShareSelectionPanelLayoutInput): ConversationShareSelectionPanelLayout {
  const containerHeight = normalizeSize(containerHeightPx);
  const dockStart = Math.min(containerHeight, normalizeSize(dockStartPx));
  const unconstrainedMaxHeight = Math.max(
    0,
    containerHeight - CONVERSATION_SHARE_SELECTION_PANEL_EDGE_INSET_PX * 2,
  );
  const minHeight = Math.min(
    unconstrainedMaxHeight,
    CONVERSATION_SHARE_SELECTION_PANEL_MIN_HEIGHT_PX,
  );
  const top = Math.max(
    0,
    Math.min(
      CONVERSATION_SHARE_SELECTION_PANEL_EDGE_INSET_PX,
      dockStart - CONVERSATION_SHARE_SELECTION_PANEL_DOCK_GAP_PX - minHeight,
    ),
  );
  const availableHeight = Math.max(
    0,
    dockStart - CONVERSATION_SHARE_SELECTION_PANEL_DOCK_GAP_PX - top,
  );
  const maxHeight = Math.max(minHeight, Math.min(unconstrainedMaxHeight, availableHeight));

  return {
    centerYPx: top + maxHeight / 2,
    maxHeightPx: maxHeight,
    topPx: top,
    bottomPx: top + maxHeight,
  };
}

/** Write the layout results to the shared parent container so that the panel and Timeline use the same coordinate system. */
export function syncConversationShareSelectionPanelLayout(
  container: HTMLElement,
  dock: HTMLElement,
): ConversationShareSelectionPanelLayout {
  const containerRect = container.getBoundingClientRect();
  const dockRect = dock.getBoundingClientRect();
  const layout = resolveConversationShareSelectionPanelLayout({
    containerHeightPx: containerRect.height,
    dockStartPx: dockRect.top - containerRect.top,
  });
  const maxHeight = `${layout.maxHeightPx}px`;
  const centerY = `${layout.centerYPx}px`;

  if (
    container.style.getPropertyValue(CONVERSATION_SHARE_SELECTION_PANEL_MAX_HEIGHT_PROPERTY) !==
    maxHeight
  ) {
    container.style.setProperty(CONVERSATION_SHARE_SELECTION_PANEL_MAX_HEIGHT_PROPERTY, maxHeight);
  }
  if (
    container.style.getPropertyValue(CONVERSATION_SHARE_SELECTION_PANEL_CENTER_Y_PROPERTY) !==
    centerY
  ) {
    container.style.setProperty(CONVERSATION_SHARE_SELECTION_PANEL_CENTER_Y_PROPERTY, centerY);
  }

  return layout;
}
