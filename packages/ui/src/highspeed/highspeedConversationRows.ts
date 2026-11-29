import type {
  ConversationRow,
  ConversationRowsPartition,
  TurnHeaderRow,
  UserInputRow,
} from "@pixcode/shared/pixcode-protocol-v4";
import { memoizeByRows } from "@/v4/conversationProjectionStore.js";

function sortedHighspeedExpiries(rows: readonly ConversationRow[]): number[] {
  return rows
    .flatMap((row) => (row.kind === "userInput" && row.highspeed ? [row.highspeed.expiresAt] : []))
    .sort((left, right) => left - right);
}

function firstExpiryAfter(expiries: readonly number[], nowMs: number): number | undefined {
  let low = 0;
  let high = expiries.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (expiries[middle]! <= nowMs) low = middle + 1;
    else high = middle;
  }
  return expiries[low];
}

// The protocol lines are immutable, and the expiration time set of the same line array will not change. It can be cached in ascending order and divided by the clock.
const highspeedExpiriesByRows = memoizeByRows(sortedHighspeedExpiries);

/**
 * The next Highspeed card expiration time later than nowMs, the result is the same as finding the minimum row-by-row on history ++ tail.
 * Root cause of the bug: The timeline scans all rows every frame to find the next expiration boundary. When long session streaming is output, the cost increases linearly with history;
 * After the expiration time of the history segment is cached by reference, only the tail wheel is processed each frame.
 */
export function resolveNextHighspeedExpiryMsInPartition(
  partition: ConversationRowsPartition,
  nowMs: number,
): number | undefined {
  const fromHistory = firstExpiryAfter(highspeedExpiriesByRows(partition.history), nowMs);
  const fromTail = firstExpiryAfter(highspeedExpiriesByRows(partition.tail), nowMs);
  if (fromHistory === undefined) return fromTail;
  return fromTail === undefined ? fromHistory : Math.min(fromHistory, fromTail);
}

/** userInput lines with highspeed metadata and sourceCommandId; only such lines will be used for statistics and fallback prompts. */
export type HighspeedInputRow = UserInputRow & {
  sourceCommandId: string;
  highspeed: NonNullable<UserInputRow["highspeed"]>;
};

interface HighspeedRowsIndex {
  /** Keep rows in order. */
  inputs: HighspeedInputRow[];
  firstInputByCommandId: Map<string, UserInputRow>;
  firstHeaderByCommandId: Map<string, TurnHeaderRow>;
}

function isHighspeedInputRow(row: UserInputRow): row is HighspeedInputRow {
  return Boolean(row.sourceCommandId && row.highspeed);
}

function buildHighspeedRowsIndex(rows: readonly ConversationRow[]): HighspeedRowsIndex {
  const index: HighspeedRowsIndex = {
    inputs: [],
    firstInputByCommandId: new Map(),
    firstHeaderByCommandId: new Map(),
  };
  for (const row of rows) {
    if (row.kind === "userInput" && row.sourceCommandId) {
      if (isHighspeedInputRow(row)) index.inputs.push(row);
      if (!index.firstInputByCommandId.has(row.sourceCommandId)) {
        index.firstInputByCommandId.set(row.sourceCommandId, row);
      }
    } else if (
      row.kind === "turnHeader" &&
      row.sourceCommandId &&
      !index.firstHeaderByCommandId.has(row.sourceCommandId)
    ) {
      index.firstHeaderByCommandId.set(row.sourceCommandId, row);
    }
  }
  return index;
}

const highspeedIndexByRows = memoizeByRows(buildHighspeedRowsIndex);

/**
 * Highspeed statistics related rows query, the same as scanning row by row on history ++ tail.
 * Bug root cause: SessionPane's highspeed effect is triggered with each streaming frame. Originally, the entire history was filtered line by line each time.
 * Perform two full-window find operations on each record to be counted. After the history segment index is cached by reference, only the tail wheel is scanned every frame.
 */
export function listHighspeedInputRows(
  partition: ConversationRowsPartition,
): readonly HighspeedInputRow[] {
  const history = highspeedIndexByRows(partition.history);
  const tail = highspeedIndexByRows(partition.tail);
  if (tail.inputs.length === 0) return history.inputs;
  return history.inputs.length === 0 ? tail.inputs : [...history.inputs, ...tail.inputs];
}

/** Equivalent to rows.find(userInput && sourceCommandId === id). */
export function findUserInputBySourceCommandId(
  partition: ConversationRowsPartition,
  sourceCommandId: string,
): UserInputRow | undefined {
  const history = highspeedIndexByRows(partition.history);
  const tail = highspeedIndexByRows(partition.tail);
  return (
    history.firstInputByCommandId.get(sourceCommandId) ??
    tail.firstInputByCommandId.get(sourceCommandId)
  );
}

/** Equivalent to rows.find(turnHeader && sourceCommandId === id). */
export function findTurnHeaderBySourceCommandId(
  partition: ConversationRowsPartition,
  sourceCommandId: string,
): TurnHeaderRow | undefined {
  const history = highspeedIndexByRows(partition.history);
  const tail = highspeedIndexByRows(partition.tail);
  return (
    history.firstHeaderByCommandId.get(sourceCommandId) ??
    tail.firstHeaderByCommandId.get(sourceCommandId)
  );
}
