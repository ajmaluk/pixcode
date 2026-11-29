import type { BotTopicPreparation } from "@pixcode/shared";
import type { ConversationRow } from "@pixcode/shared/pixcode-protocol-v4";
import {
  sameItems,
  type ConversationTurnRenderUnit,
  type ConversationTurnRenderUnitsPartition,
} from "@/v4/conversationTurnRenderUnits.js";
import { withTopicPreparationMessages } from "@/v4/topicPreparationRenderUnits.js";

// The result when the prepared message is hung on the last item of history (the tail wheel is empty) is cached according to the history array: the same material reuses the same array.
// Downstream derivation cached by history references will not be invalidated every time.
const topicPreparationHistories = new WeakMap<
  readonly ConversationTurnRenderUnit[],
  {
    pending: readonly BotTopicPreparation[];
    history: readonly ConversationTurnRenderUnit[];
  }
>();

/**
 * The bot topic preparation message is hung on the last of all units, and the result is the same as the call to history ++ tail
 * Same as withTopicPreparationMessages. When there is no material in preparation, the result must be empty and will be returned directly without scanning rows.
 * (A common case for streaming frames); only calculated on a full window basis during bot topic preparation when there is material.
 */
export function withTopicPreparationUnits(
  units: ConversationTurnRenderUnitsPartition,
  rows: readonly ConversationRow[],
  items: readonly BotTopicPreparation[],
): ConversationTurnRenderUnitsPartition {
  if (items.length === 0) return units;
  const all = [...units.history, ...units.tail];
  const merged = withTopicPreparationMessages(all, rows, items);
  if (merged === all) return units;
  if (units.tail.length > 0 || units.history.length === 0) {
    return { history: units.history, tail: merged.slice(units.history.length) };
  }
  const pending = merged.at(-1)?.topicPreparations ?? [];
  const cached = topicPreparationHistories.get(units.history);
  if (cached && sameItems(cached.pending, pending)) return { history: cached.history, tail: [] };
  topicPreparationHistories.set(units.history, { pending, history: merged });
  return { history: merged, tail: [] };
}

export interface ConversationTimelineLiveTailSplit {
  virtualizedUnits: readonly ConversationTurnRenderUnit[];
  liveUnit: ConversationTurnRenderUnit | null;
  liveUnitIndex: number | null;
}

/**
 * When running turn continues to be placed in an absolutely positioned virtual row, the text DOM will grow taller first.
 * ResizeObserver only backfills totalSize/scrollTop in the next frame, causing ChatLoading to jump back and forth at the end of the wheel.
 * The last round is always placed in the normal-flow live tail; the remaining rounds are still in the virtual list, with only one tail wheel resident.
 * Bugfix: I once pressed isRunning to switch the parent container. After Stop, the whole cycle re-hanged, and the process area faded in from transparent again.
 * The container is determined based on the round position, so that the final state inherits the existing components; the old round only enters the virtual history when a new round appears.
 *
 * The input is partitioned by "History + Tailwheel": the last round in the run is usually the only tailwheel unit. At this time, the virtual list is directly used
 * History array, references remain unchanged between streaming frames, virtualizer and directory are not rebuilt with each token.
 */
export function splitConversationTimelineLiveTail(
  units: ConversationTurnRenderUnitsPartition,
): ConversationTimelineLiveTailSplit {
  const { history, tail } = units;
  const liveUnit = tail.at(-1) ?? history.at(-1);
  if (!liveUnit) {
    return {
      virtualizedUnits: tail.length === 0 ? history : [...history, ...tail],
      liveUnit: null,
      liveUnitIndex: null,
    };
  }
  return {
    virtualizedUnits:
      tail.length === 0
        ? history.slice(0, -1)
        : tail.length === 1
          ? history
          : [...history, ...tail.slice(0, -1)],
    liveUnit,
    liveUnitIndex: history.length + tail.length - 1,
  };
}

/**
 * Summary of the last pane of the timeline (spec: docs/ui/side-pane-full-view.md).
 * The running status, running time and final answer are taken from the same render unit for one-time use of the complete view floating window.
 * Avoid inconsistencies between running status and answers when they come from two data sources.
 */
export interface ConversationLatestTurnSummary {
  /** The turnId of the last round; it remains unchanged during and after the same round is running. */
  readonly turnKey: string | null;
  readonly running: boolean;
  /** The duration of the last work segment in operation is the same as the streaming message "Working for N seconds". */
  readonly workDurationMs: number | undefined;
  /** The final answer for a round that has ended; null if it is running or the answer is not completed. */
  readonly answer: { readonly rowId: number; readonly text: string } | null;
}

export function resolveConversationLatestTurnSummary(
  units: readonly ConversationTurnRenderUnit[],
): ConversationLatestTurnSummary {
  const unit = units.at(-1);
  if (!unit) return { turnKey: null, running: false, workDurationMs: undefined, answer: null };
  const running = unit.isRunning;
  const row = unit.latestAssistantTextRow;
  return {
    turnKey: unit.key,
    running,
    workDurationMs: running ? unit.workSegments?.at(-1)?.workStatus?.durationMs : undefined,
    answer:
      !running && row?.state === "complete" && row.text.trim()
        ? { rowId: row.rowId, text: row.text }
        : null,
  };
}

export function isSameConversationLatestTurnSummary(
  a: ConversationLatestTurnSummary,
  b: ConversationLatestTurnSummary,
): boolean {
  return (
    a.turnKey === b.turnKey &&
    a.running === b.running &&
    a.workDurationMs === b.workDurationMs &&
    a.answer?.rowId === b.answer?.rowId &&
    a.answer?.text === b.answer?.text
  );
}
