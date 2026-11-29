// side-pane-full-view module contract (spec: docs/ui/side-pane-full-view.md).
// Put only types; runtime implementation is exposed via index.ts.

export type SidePaneFullViewSurface = "conversation" | "side-pane";
export type SidePaneFullViewFloating = "collapsed" | "expanded" | "minimized";

export interface SidePaneFullViewState {
  readonly surface: SidePaneFullViewSurface;
  readonly floating: SidePaneFullViewFloating;
}

export interface SidePaneFullViewController {
  /** The complete view in effect; null when the panel is closed, the platform does not support it, or the current owner has no record. */
  readonly fullView: SidePaneFullViewState | null;
  enter(): void;
  exit(): void;
  toggle(): void;
  setSurface(surface: SidePaneFullViewSurface): void;
  setFloating(floating: SidePaneFullViewFloating): void;
}

export type FloatingAnchor =
  | "top-left"
  | "top-right"
  | "left-center"
  | "right-center"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export type SidePaneFullViewHostMode = "normal" | "conversation" | "floating";

export type ConversationPanePresentation = "docked" | "floating";

export interface FloatingAnswer {
  readonly rowId: number;
  readonly text: string;
}

export interface ConversationPaneFloatingStatus {
  readonly running: boolean;
  readonly blockingInteractionId: string | null;
  /** Current conversation owner (formal task taskId, draft `__draft__`); answer bubbles are recorded separately according to it. */
  readonly ownerKey: string;
  /**
   * The running status and final answer of the last round of the timeline are both taken from the same render unit;
   * There is no timeline yet and the time reported is null.
   */
  readonly latestTurn: {
    readonly turnKey: string | null;
    readonly running: boolean;
    readonly answer: FloatingAnswer | null;
  } | null;
}

/**
 * Answer bubble for each owner. seenTurnKey is the last turn that has been counted as "seen":
 * undefined means that the baseline has not been established yet (the first time I see the owner, or just returned to the floating window state); null means that the baseline is running,
 * Ended round that you haven’t seen yet. Then the round with different turnKey, ended and final answer will pop up.
 * Does not rely on observing "in-flight": a round that ends quickly may end from never starting in a single render.
 */
export interface FloatingAnswerBubbleState {
  readonly seenTurnKey: string | null | undefined;
  readonly answer: FloatingAnswer | null;
}

export interface ConversationPanePresentationValue {
  readonly presentation: ConversationPanePresentation;
  /** Focus pane reports running status and blocking interaction for display in floating window operation bar and minimize button. */
  readonly reportFloatingStatus: (status: ConversationPaneFloatingStatus) => void;
  /** The focus pane reports the measured height of the bottom input area, and the floating window is cropped by pressing it when it is closed. */
  readonly reportComposerDockHeight: (heightPx: number) => void;
}
