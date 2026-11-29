/**
 * `applyArtifactItems` - collapses a list of `report(item, artifactId)` items into a view model of a pre-built Kanban board.
 *
 * Pure function, no React: The Kanban board itself **does not store data**, and each of its points/rows/cards is a journal
 * Entries where `kind = "report"` and `artifact_id` hit. Replaying the same batch of entries twice must result in the same picture, so there are no
 * Time, random or external state; folding rules are all determined by spec.
 *
 * Entries will only be appended (journal will only be appended), so all four folds can be completed in a single pass in order of arrival.
 */

import { readWorkflowArtifactField } from "@pixcode/shared/pixcode-protocol-v4";
import {
  artifactFieldLabel,
  chartSeriesFields,
  type ArtifactChartScale,
  type ArtifactChartType,
  type ArtifactField,
  type ArtifactPresetKind,
  type ArtifactPresetSpec,
  type BoardSpec,
  type ChartSpec,
  type MetricsSpec,
  type TableSpec,
} from "@/app-shell/workflow-artifacts/presets/spec.js";

/**
 * An entry arrives. `sequence` is the globally incremented event sequence number within run - it is also the React key
 * (New point reveal animation relies on it to distinguish "this point is new") and incremental cursor; `siteId × ordinal`
 * Is the identity on the journal (same as the key idiom in the Results area), used for the row/card identity when there is no spec key.
 */
export type ArtifactItem = {
  sequence: number;
  siteId: string;
  ordinal: number;
  /** The entire item (old CLI, or access without named fields). */
  item?: unknown;
  /**
   * When only fetching fields: path named by spec → value (CLI has fetched it in SQLite, and overlong values ​​have been truncated). dead path
   * Not inside or outside. Folding only reads it when present, not `item`.
   */
  fields?: Record<string, unknown>;
};

export type ChartSeriesModel = {
  /** dataKey of recharts; use serial number instead of field path. "." in the path will be read as nested by recharts. */
  key: string;
  field: string;
  label: string;
  unit?: string;
  /** Palette slot (see seriesColorVar). */
  colorIndex: number;
};

export type ChartPointModel = Record<string, number | string | null> & {
  /** Stable React key: Only new on-demand animations are revealed, old ones are not replayed. */
  sequence: number;
  /** Position on the x-axis. When x is a non-numeric value, it is the arrival sequence number. */
  x: number;
  /** The text displayed on the x-axis scale. */
  xLabel: string;
};

export type ChartModel = {
  kind: "chart";
  type: ArtifactChartType;
  scale: ArtifactChartScale;
  series: ChartSeriesModel[];
  points: ChartPointModel[];
  x: { label: string; unit?: string; numeric: boolean };
  /** Reference line: taken from the first entry with this field. Non-positive reference lines under the log axis are also discarded. */
  baseline?: { value: number; label: string; unit?: string };
  /** The domain used for memo comparison; absent when there is no point. */
  domain?: { xMin: number; xMax: number; yMin: number; yMax: number };
};

type TableColumnModel = { field: string; label: string; unit?: string };
type TableRowModel = { id: string; sequence: number; cells: string[] };
type TableModel = {
  kind: "table";
  columns: TableColumnModel[];
  rows: TableRowModel[];
};

export type MetricTileModel = {
  field: string;
  label: string;
  unit?: string;
  /** The value in the last entry with this field; absent if it never appears. */
  value?: string;
  raw?: unknown;
  /** Which entry does this value come from - the animation key when the tile is refreshed. */
  sequence?: number;
};
type MetricsModel = { kind: "metrics"; metrics: MetricTileModel[] };

export type BoardCardModel = {
  id: string;
  sequence: number;
  title: string;
  status: string;
  details: { label: string; value: string; unit?: string }[];
};
export type BoardColumnModel = {
  id: string;
  /** The "other" column does not have a name given by spec, and the label is filled in by the renderer using labels.otherColumn. */
  other: boolean;
  cards: BoardCardModel[];
};
type BoardModel = {
  kind: "board";
  columns: BoardColumnModel[];
  cardCount: number;
};

type ArtifactPresetModel = ChartModel | TableModel | MetricsModel | BoardModel;

/** The column id that falls into the "other" column at the end; if there is a column with the same name in the columns of the spec, it will be merged with it - acceptable. */
const BOARD_OTHER_COLUMN_ID = "__other__";

/**
 * Point path reads: "timing.after", "rounds.0.ms". Rules are contracts on agreements
 * (`readWorkflowArtifactField`): When the CLI only fetches a field, the value is obtained according to the same set of rules in SQLite, and both sides must be literally the same.
 */
export function readArtifactField(item: unknown, path: string): unknown {
  return readWorkflowArtifactField(item, path);
}

/**
 * Get the field from an arriving entry: only get the entry of the field to look up the table (CLI has already taken it according to the same rule, and the dead path is not in the table),
 * The entire item entry (old CLI) is read on-site according to the path. The four folds only read entries through this opening.
 */
function readEntryField(entry: ArtifactItem, path: string): unknown {
  if (entry.fields !== undefined) {
    return Object.hasOwn(entry.fields, path) ? entry.fields[path] : undefined;
  }
  return readArtifactField(entry.item, path);
}

/**
 * "Does this entry have this field?" `undefined` and `null` are both included:
 * If explicit null is included in the "last entry with this field" of metrics, clearing it once will nail the tile to the null value.
 */
function hasValue(value: unknown): boolean {
  return value !== undefined && value !== null;
}

/** Numericalization: real numbers are used directly; numeric strings are also connected (the values ​​extracted by the script from the command output are often strings). */
function toFiniteNumber(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

/** Display text of cell/card details. Objects are compact JSON - much more useful than "[object Object]". */
export function formatArtifactValue(value: unknown): string {
  if (value === undefined || value === null) {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return String(value);
  }
  try {
    return JSON.stringify(value) ?? "";
  } catch {
    // Circular references, etc.: It is better to display a placeholder than to have the entire table throw an exception.
    return String(value);
  }
}

function seriesKey(index: number): string {
  return `y${index}`;
}

function applyChart(spec: ChartSpec, items: readonly ArtifactItem[]): ChartModel {
  const fields = chartSeriesFields(spec);
  const series: ChartSeriesModel[] = fields.map((field, index) => ({
    key: seriesKey(index),
    field: field.field,
    label: artifactFieldLabel(field),
    ...(field.unit ? { unit: field.unit } : {}),
    colorIndex: index,
  }));

  type Raw = { sequence: number; x: unknown; values: (number | undefined)[] };
  const raws: Raw[] = [];
  let baseline: ChartModel["baseline"];

  for (const entry of items) {
    const rawX = readEntryField(entry, spec.x.field);
    if (!hasValue(rawX)) {
      // An entry with neither x has nowhere to place on the graph; it is silently skipped (it is still visible in the Results area).
      continue;
    }
    const values = fields.map((field) => {
      const value = toFiniteNumber(readEntryField(entry, field.field));
      if (value === undefined) {
        return undefined;
      }
      // Non-positive numbers have no position on the log axis - drop this dimension of the point, rather than the entire sequence or graph.
      return spec.scale === "log" && value <= 0 ? undefined : value;
    });
    raws.push({ sequence: entry.sequence, x: rawX, values });

    if (spec.baseline && !baseline) {
      const raw = readEntryField(entry, spec.baseline.field);
      const value = toFiniteNumber(raw);
      if (value !== undefined && !(spec.scale === "log" && value <= 0)) {
        baseline = {
          value,
          label: artifactFieldLabel(spec.baseline),
          ...(spec.baseline.unit ? { unit: spec.baseline.unit } : {}),
        };
      }
    }
  }

  // The values ​​x are sorted. Mixing a non-numeric value will degenerate the entire axis into "arrival order" - a semi-sorted x-axis is more deceptive than an unsorted x-axis.
  const numericX = raws.length > 0 && raws.every((raw) => toFiniteNumber(raw.x) !== undefined);
  const ordered = numericX
    ? [...raws].sort((left, right) => {
        const delta = toFiniteNumber(left.x)! - toFiniteNumber(right.x)!;
        // At the same time, x is pressed in arrival order to ensure that the same batch of entries is folded in the same order each time.
        return delta !== 0 ? delta : left.sequence - right.sequence;
      })
    : raws;

  const points: ChartPointModel[] = ordered.map((raw, index) => {
    const x = numericX ? toFiniteNumber(raw.x)! : index;
    const point: ChartPointModel = {
      sequence: raw.sequence,
      x,
      xLabel: formatArtifactValue(raw.x),
    };
    raw.values.forEach((value, seriesIndex) => {
      point[seriesKey(seriesIndex)] = value ?? null;
    });
    return point;
  });

  const yValues = ordered.flatMap((raw) =>
    raw.values.filter((value): value is number => value !== undefined),
  );
  const domain =
    points.length > 0 && yValues.length > 0
      ? {
          xMin: Math.min(...points.map((point) => point.x)),
          xMax: Math.max(...points.map((point) => point.x)),
          yMin: Math.min(...yValues),
          yMax: Math.max(...yValues),
        }
      : undefined;

  return {
    kind: "chart",
    type: spec.type ?? "line",
    scale: spec.scale ?? "linear",
    series,
    points,
    x: {
      label: artifactFieldLabel(spec.x),
      ...(spec.x.unit ? { unit: spec.x.unit } : {}),
      numeric: numericX,
    },
    ...(baseline ? { baseline } : {}),
    ...(domain ? { domain } : {}),
  };
}

function applyTable(spec: TableSpec, items: readonly ArtifactItem[]): TableModel {
  const columns: TableColumnModel[] = spec.columns.map((column) => ({
    field: column.field,
    label: artifactFieldLabel(column),
    ...(column.unit ? { unit: column.unit } : {}),
  }));

  // key present = upsert: later entries replace the entire line, but the line remains where it first appeared -
  // A table that jumps into sort cannot be read at runtime.
  const byId = new Map<string, TableRowModel>();
  for (const entry of items) {
    const keyValue = spec.key ? readEntryField(entry, spec.key) : undefined;
    // When the key is absent (or the key is declared but not included), use the journal identity: `siteId@ordinal` to be unique one by one.
    // So upsert naturally degenerates into append - there is no need to write a path for each mode.
    const id = hasValue(keyValue)
      ? formatArtifactValue(keyValue)
      : `${entry.siteId}@${entry.ordinal}`;
    byId.set(id, {
      id,
      sequence: entry.sequence,
      cells: columns.map((column) => formatArtifactValue(readEntryField(entry, column.field))),
    });
  }

  return { kind: "table", columns, rows: [...byId.values()] };
}

function applyMetrics(spec: MetricsSpec, items: readonly ArtifactItem[]): MetricsModel {
  const metrics: MetricTileModel[] = spec.metrics.map((metric) => ({
    field: metric.field,
    label: artifactFieldLabel(metric),
    ...(metric.unit ? { unit: metric.unit } : {}),
  }));

  // Find the "last entry with this field" for each tile - not the "last entry".
  // A heartbeat entry that only reports stage should not erase the previous round of p99 to empty.
  for (const entry of items) {
    metrics.forEach((tile, index) => {
      const raw = readEntryField(entry, tile.field);
      if (!hasValue(raw)) {
        return;
      }
      metrics[index] = {
        ...tile,
        value: formatArtifactValue(raw),
        raw,
        sequence: entry.sequence,
      };
    });
  }

  return { kind: "metrics", metrics };
}

function applyBoard(spec: BoardSpec, items: readonly ArtifactItem[]): BoardModel {
  const detail: ArtifactField[] = spec.detail ?? [];
  // The insertion order of the Map = the order in which the cards first appear; cards that change status are still arranged in this order in the new column.
  const byId = new Map<string, BoardCardModel>();

  for (const entry of items) {
    const keyValue = readEntryField(entry, spec.key);
    if (!hasValue(keyValue)) {
      // Items without identity have nowhere to place on the board (the entire meaning of the board is "press key upsert").
      continue;
    }
    const id = formatArtifactValue(keyValue);
    const status = formatArtifactValue(readEntryField(entry, spec.status));
    const titleRaw = spec.cardTitle ? readEntryField(entry, spec.cardTitle) : undefined;
    byId.set(id, {
      id,
      sequence: entry.sequence,
      title: hasValue(titleRaw) ? formatArtifactValue(titleRaw) : id,
      status,
      details: detail.map((field) => ({
        label: artifactFieldLabel(field),
        value: formatArtifactValue(readEntryField(entry, field.field)),
        ...(field.unit ? { unit: field.unit } : {}),
      })),
    });
  }

  const columns: BoardColumnModel[] = spec.columns.map((column) => ({
    id: column,
    other: false,
    cards: [],
  }));
  const listed = new Map(columns.map((column) => [column.id, column]));
  const other: BoardColumnModel = { id: BOARD_OTHER_COLUMN_ID, other: true, cards: [] };

  for (const card of byId.values()) {
    (listed.get(card.status) ?? other).cards.push(card);
  }

  return {
    kind: "board",
    // "Other" is always at the end, and only appears when there is a card - an empty column will make the already narrow side panel even more crowded.
    columns: other.cards.length > 0 ? [...columns, other] : columns,
    cardCount: byId.size,
  };
}

export function applyArtifactItems(
  kind: "chart",
  spec: ChartSpec,
  items: readonly ArtifactItem[],
): ChartModel;
export function applyArtifactItems(
  kind: "table",
  spec: TableSpec,
  items: readonly ArtifactItem[],
): TableModel;
export function applyArtifactItems(
  kind: "metrics",
  spec: MetricsSpec,
  items: readonly ArtifactItem[],
): MetricsModel;
export function applyArtifactItems(
  kind: "board",
  spec: BoardSpec,
  items: readonly ArtifactItem[],
): BoardModel;
export function applyArtifactItems(
  kind: ArtifactPresetKind,
  spec: ArtifactPresetSpec,
  items: readonly ArtifactItem[],
): ArtifactPresetModel;
export function applyArtifactItems(
  kind: ArtifactPresetKind,
  spec: ArtifactPresetSpec,
  items: readonly ArtifactItem[],
): ArtifactPresetModel {
  switch (kind) {
    case "chart":
      return applyChart(spec as ChartSpec, items);
    case "table":
      return applyTable(spec as TableSpec, items);
    case "metrics":
      return applyMetrics(spec as MetricsSpec, items);
    case "board":
      return applyBoard(spec as BoardSpec, items);
  }
}
