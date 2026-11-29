import { useEffect, useRef, useState } from "react";

/**
 * Draft pen.
 *
 * The model's script arrives in chunks, and what the scanner sees is a transition: an entire `phase("implement")` in a delta, sometimes
 * Both stages arrive together. The pen restores jumps to writing: only write one station at a time, each word `PEN_MS`, and stop after writing one station `PEN_GAP_MS`
 * Then reveal the next station - the station the pen has not reached is not yet on track, even if the scanner already knows it. Name gets longer half way through (unclosed
 * `phase("ver` comes again") writing one after another; the name becomes shorter or the prefix changes (it shouldn't happen, but it should be stable in the flow) and falls back to the common prefix.
 *
 * `names` is the current station name sequence of the scanner; undefined means it is not a draft, and the hook is silent. Timing only recognizes **content** changes
 * (Keyed by content), changing the array every time the script comes in will not interrupt the moving pen.
 * `prefers-reduced-motion: reduce` will write the entire site immediately (it will still be displayed one by one, but not verbatim).
 *
 * Revision (root cause of GUI crash React #185):
 * Pens are only revealed if **there is a station to reveal**. "Reveal immediately when there are no sites yet" If you don't look at the number of sites, the draft will be empty (`meta` at the beginning of the script
 * I haven't written yet that the first `phase(`) will reveal a station that does not exist, and the next round will be trimmed back to 0, and then revealed... Infinite setState in the effect.
 * This idling itself only burns the CPU, but it allows React to always have a pending update; once the projected frames are backlogged into dozens of consecutive
 * When submitted synchronously, the nested update count exceeds 50, React throws #185, and the entire chat area is taken over by the error boundary.
 */
export const PEN_MS = 24;
export const PEN_GAP_MS = 120;

export interface TypewriterState {
  /** Number of revealed stations (stations visited by the pen); later stations are not yet on track. */
  visible: number;
  /**The number of characters written per revealed station. */
  shown: readonly number[];
  /** The pen has caught up with the flow (no words to write, no stations to reveal): the cursor flashes. */
  idle: boolean;
}

interface PenState {
  visible: number;
  shown: number[];
}

const SILENT: TypewriterState = { idle: false, shown: [], visible: 0 };

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function commonPrefix(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  return i;
}

/** When the station name has changed (shortened/prefix changed/number of stations reduced), return the pen to the position where it is still established; if it has not changed, return to the same position. */
function reconcile(
  state: PenState,
  names: readonly string[],
  previous: readonly string[],
): PenState {
  const visible = Math.min(state.visible, names.length);
  let changed = visible !== state.visible;
  const shown = state.shown.slice(0, visible).map((count, i) => {
    const next = Math.min(count, commonPrefix(previous[i] ?? "", names[i]!));
    if (next !== count) changed = true;
    return next;
  });
  return changed ? { shown, visible } : state;
}

/**
 * The number of words written by each station has been revealed. Under reduced-motion, the entire site is considered to be written, and it is derived during rendering instead of another round of setState in the effect:
 * Each delta of the station name is getting longer. The setState in the effect happens to fall in the synchronous submission of the projection frame, and each frame counts the nested updates.
 * Make a note.
 */
function shownOf(state: PenState, names: readonly string[], reduced: boolean): readonly number[] {
  return reduced ? state.shown.map((_, i) => names[i]?.length ?? 0) : state.shown;
}

export function useTypewriter(names: readonly string[] | undefined): TypewriterState {
  const [state, setState] = useState<PenState>({ shown: [], visible: 0 });
  // The delimiter is NUL (which will not appear in the station name), so that ["a b"] and ["a", "b"] will not collide with the same key. You cannot write one directly in the source code
  // For bare NUL bytes, git treats the entire file as binary; change it to escaped writing, and the content remains unchanged.
  const key = names?.join("\u0000");
  const namesRef = useRef<readonly string[]>([]);
  const lastRef = useRef<readonly string[]>([]);
  if (names !== undefined) namesRef.current = names;

  useEffect(() => {
    if (key === undefined) return undefined;
    const current = namesRef.current;
    const previous = lastRef.current;
    lastRef.current = current;
    const pen = reconcile(state, current, previous);
    if (pen !== state) {
      setState(pen);
      return undefined;
    }
    const reduced = prefersReducedMotion();
    const at = pen.visible - 1;
    const target = at >= 0 ? current[at]! : undefined;
    const written = target === undefined ? 0 : (shownOf(pen, current, reduced)[at] ?? 0);
    if (target !== undefined && written < target.length) {
      // Write the current site word for word (written under reduced-motion is already the entire site, so you won’t go here).
      const timer = setTimeout(() => {
        const shown = pen.shown.slice();
        shown[at] = written + 1;
        setState({ shown, visible: pen.visible });
      }, PEN_MS);
      return () => clearTimeout(timer);
    }
    // The current station has been written (or there is no station yet): **Revealed only when the next station is available** - An empty draft does nothing.
    if (current.length <= pen.visible) return undefined;
    const reveal = () => setState({ shown: [...pen.shown, 0], visible: pen.visible + 1 });
    if (target === undefined) {
      reveal();
      return undefined;
    }
    const timer = setTimeout(reveal, PEN_GAP_MS);
    return () => clearTimeout(timer);
  }, [key, state]);

  if (names === undefined) return SILENT;
  const shown = shownOf(state, names, prefersReducedMotion());
  const at = state.visible - 1;
  const idle = at >= 0 && state.visible === names.length && (shown[at] ?? 0) >= names[at]!.length;
  return { idle, shown, visible: state.visible };
}
