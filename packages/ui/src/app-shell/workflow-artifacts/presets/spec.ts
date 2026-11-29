/**
 * Spec type image + loose parsing of preset products (chart/table/metrics/board).
 *
 * The `artifact` here is the one from the user interface:
 * Script declared by `artifact.chart(id, spec)` and fed by `report(item, id)` stream; not internal to the engine
 * `RunSettlement.artifact` is the "top-level return value".
 *
 * **Why do we need to parse it again on the UI side. ** The authoritative verification of spec is in the engine (zod, illegal shapes directly failRun),
 * What falls into the journal is canonical JSON, and when it reaches the renderer through v4 projection, the type has degenerated into `unknown`.
 * What the renderer gets may be: a legal spec written by the new CLI, a short-field spec written by the old CLI, or a truncated/tampered line.
 * The renderer should not throw an exception in these situations and blow up the entire side panel - so this layer only makes **structural** judgments,
 * If it can be rendered, the normalized spec is returned. If it cannot be rendered, it is returned `undefined` (the caller is downgraded to an "unrenderable" card).
 *
 * Relaxed = redundant keys are ignored as is, broken optional fields are discarded, and required fields are missing to determine that they cannot be rendered.
 */

/** Takes a value from a report entry: the point path within the entry ("timing.after"). */
export type ArtifactField = {
  field: string;
  label?: string;
  unit?: string;
};

export type ArtifactChartType = "line" | "bar" | "scatter";
export type ArtifactChartScale = "linear" | "log";

const CHART_TYPES: readonly ArtifactChartType[] = ["line", "bar", "scatter"];
const CHART_SCALES: readonly ArtifactChartScale[] = ["linear", "log"];

/** Display fields shared by all preset specs (facade's `ArtifactOptions`). */
type ArtifactPresetOptions = {
  title?: string;
  description?: string;
};

export type ChartSpec = ArtifactPresetOptions & {
  /** Default is "line". */
  type?: ArtifactChartType;
  x: ArtifactField;
  /**Multiple = multiple sequences. */
  y: ArtifactField | ArtifactField[];
  /** y-axis, default "linear". */
  scale?: ArtifactChartScale;
  /** Drawn as a horizontal reference line, taken from the first **entry with this field**. */
  baseline?: ArtifactField;
};

export type TableSpec = ArtifactPresetOptions & {
  columns: ArtifactField[];
  /** The identity field of the row; subsequent entries with the same key replace the row. Absent = Append only. */
  key?: string;
};

export type MetricsSpec = ArtifactPresetOptions & {
  /** Each tile displays the value in the last entry with this field. */
  metrics: ArtifactField[];
};

export type BoardSpec = ArtifactPresetOptions & {
  /** The identity field of the card; subsequent entries with the same key move/update the card. */
  key: string;
  /** The field of the column where the card is located. */
  status: string;
  /** Column order. Status Entries that are not in the list fall into the "Other" column at the end. */
  columns: string[];
  /** Card title field (key is used by default) and additional fields displayed on the card. */
  cardTitle?: string;
  detail?: ArtifactField[];
};

export type ArtifactPresetKind = "chart" | "table" | "metrics" | "board";
export type ArtifactPresetSpec = ChartSpec | TableSpec | MetricsSpec | BoardSpec;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Non-empty string; all field paths/column names in the spec must be it. */
function readNonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

/**
 * An `ArtifactField`. Can be just a string ("latencyMs") - the script author would write,
 * The facade type is not allowed but the old shape may be stored in the journal, so I will catch it here.
 */
function parseField(value: unknown): ArtifactField | undefined {
  const shorthand = readNonEmptyString(value);
  if (shorthand) {
    return { field: shorthand };
  }
  if (!isRecord(value)) {
    return undefined;
  }
  const field = readNonEmptyString(value.field);
  if (!field) {
    return undefined;
  }
  const label = readNonEmptyString(value.label);
  const unit = readNonEmptyString(value.unit);
  return { field, ...(label ? { label } : {}), ...(unit ? { unit } : {}) };
}

/** A set of fields. Bad entries are discarded individually (leniently), and all empty entries are considered non-renderable. */
function parseFieldList(value: unknown): ArtifactField[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const fields = value
    .map(parseField)
    .filter((field): field is ArtifactField => field !== undefined);
  return fields.length > 0 ? fields : undefined;
}

function parseOptions(spec: Record<string, unknown>): ArtifactPresetOptions {
  const title = readNonEmptyString(spec.title);
  const description = readNonEmptyString(spec.description);
  return { ...(title ? { title } : {}), ...(description ? { description } : {}) };
}

function parseChartSpec(spec: Record<string, unknown>): ChartSpec | undefined {
  const x = parseField(spec.x);
  if (!x) {
    return undefined;
  }
  // Whether it is a single y or an array, it is normalized into an array: the downstream (apply/renderer) only recognizes one shape.
  // One less `Array.isArray` fork means one less chance of "single sequence graph missing rendering".
  const single = Array.isArray(spec.y) ? undefined : parseField(spec.y);
  const y = Array.isArray(spec.y) ? parseFieldList(spec.y) : single ? [single] : undefined;
  if (!y) {
    return undefined;
  }
  const type = CHART_TYPES.find((candidate) => candidate === spec.type) ?? "line";
  const scale = CHART_SCALES.find((candidate) => candidate === spec.scale) ?? "linear";
  const baseline = parseField(spec.baseline);
  return {
    ...parseOptions(spec),
    type,
    x,
    y,
    scale,
    ...(baseline ? { baseline } : {}),
  };
}

function parseTableSpec(spec: Record<string, unknown>): TableSpec | undefined {
  const columns = parseFieldList(spec.columns);
  if (!columns) {
    return undefined;
  }
  const key = readNonEmptyString(spec.key);
  return { ...parseOptions(spec), columns, ...(key ? { key } : {}) };
}

function parseMetricsSpec(spec: Record<string, unknown>): MetricsSpec | undefined {
  const metrics = parseFieldList(spec.metrics);
  if (!metrics) {
    return undefined;
  }
  return { ...parseOptions(spec), metrics };
}

function parseBoardSpec(spec: Record<string, unknown>): BoardSpec | undefined {
  const key = readNonEmptyString(spec.key);
  const status = readNonEmptyString(spec.status);
  if (!key || !status) {
    return undefined;
  }
  if (!Array.isArray(spec.columns)) {
    return undefined;
  }
  const columns = spec.columns
    .map(readNonEmptyString)
    .filter((column): column is string => column !== undefined);
  if (columns.length === 0) {
    return undefined;
  }
  const cardTitle = readNonEmptyString(spec.cardTitle);
  const detail = parseFieldList(spec.detail);
  return {
    ...parseOptions(spec),
    key,
    status,
    columns,
    ...(cardTitle ? { cardTitle } : {}),
    ...(detail ? { detail } : {}),
  };
}

/**
 * Parse the `unknown` spec on the wire into a renderable shape; `undefined` = cannot be rendered.
 *
 * Normalized part (downstream, so there is no need to explain): `chart.y` is always an array, `chart.type` / `chart.scale`
 * Always has a value, and empty strings/blank strings are always considered absent.
 */
export function parseArtifactPresetSpec(
  kind: ArtifactPresetKind,
  spec: unknown,
): ArtifactPresetSpec | undefined {
  if (!isRecord(spec)) {
    return undefined;
  }
  switch (kind) {
    case "chart":
      return parseChartSpec(spec);
    case "table":
      return parseTableSpec(spec);
    case "metrics":
      return parseMetricsSpec(spec);
    case "board":
      return parseBoardSpec(spec);
    default:
      return undefined;
  }
}

/** `chart.y` normalized reading; the parsed spec must be an array, here only the type is narrowed. */
export function chartSeriesFields(spec: ChartSpec): ArtifactField[] {
  return Array.isArray(spec.y) ? spec.y : [spec.y];
}

/** The name of the field on the interface: explicit `label` takes precedence, otherwise the dot path itself is used. */
export function artifactFieldLabel(field: ArtifactField): string {
  return field.label ?? field.field;
}

/**
 * All field paths that will be read from a kanban board (remove duplicates, in the order they appear in the spec): the kanban board only allows the CLI to fetch these fields.
 * Rather than the entire item (docs/execution-engine.md "Reading the journal"). `applyArtifactItems` read
 * Every path must be here - leave one out and that column/sequence will always be empty. Returns `undefined` when spec cannot be drawn.
 * (If the caller returns the entire item, the rendering layer will automatically display "Unable to render").
 */
export function artifactPresetFieldPaths(
  kind: ArtifactPresetKind,
  rawSpec: unknown,
): string[] | undefined {
  const spec = parseArtifactPresetSpec(kind, rawSpec);
  if (spec === undefined) return undefined;
  const paths: string[] = [];
  const add = (path: string | undefined): void => {
    if (path !== undefined && !paths.includes(path)) paths.push(path);
  };
  switch (kind) {
    case "chart": {
      const chart = spec as ChartSpec;
      add(chart.x.field);
      for (const field of chartSeriesFields(chart)) add(field.field);
      add(chart.baseline?.field);
      break;
    }
    case "table": {
      const table = spec as TableSpec;
      add(table.key);
      for (const column of table.columns) add(column.field);
      break;
    }
    case "metrics":
      for (const metric of (spec as MetricsSpec).metrics) add(metric.field);
      break;
    case "board": {
      const board = spec as BoardSpec;
      add(board.key);
      add(board.status);
      add(board.cardTitle);
      for (const field of board.detail ?? []) add(field.field);
      break;
    }
  }
  return paths;
}
