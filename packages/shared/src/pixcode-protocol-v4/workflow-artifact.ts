/**
 * **Any script value** in workflow run (top-level returned product, `report(item)` entry) → for the model or reader to see
 * text. Rules: string as is; the rest `JSON.stringify(v, null, 2)`; stringify returns undefined or throws an error
 * Returns `String(v)`; `undefined` returns `undefined` (whereby the caller makes the entire field absent).
 *
 * Native contracts (dynamic-workflow-run.port.ts), as it is the three cross-package consumers - completed notification
 * `<result>` / `<reports>` (core), `resultText` on the runtime task entry (core, TaskOutput
 * The only source), `workflowRuns.reports[].preview` (v4 projection, the row in the Results area of ​​the details page) - given
 * The text must be identical byte-for-byte. Moved here after the fourth consumer appears: the reduction of `reports[].preview` is shared
 * reducer sinks into this package (workflow-runs-reducer.ts), and the dependency direction is contracts → shared, this package
 * Contracts cannot be imported. The contracts are left in place and re-exported, and the consumer on the core side does not change a single line.
 *
 * For the same reason, there is no upper limit on the length: there is a 120k truncation on the notification side, an artifact budget on the TaskOutput side, and a truncation on the projection side.
 * `maxReportPreviewLength`, the boundaries belong to their respective boundaries.
 *
 * The product shape is not constrained - record, array, string, number, null are all legal, so there is no `isRecord` gate here
 * (The original implementation used the value of `output.response` of legacy `Workflow`, which was the cause of the desktop measured bug).
 */
export function serializeWorkflowArtifact(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value === "string") return value;
  try {
    // JSON.stringify returns undefined for undefined / function / symbol, and throws an error for circular references——
    // In both cases, fall back to String(value), never discarding the entire value.
    const text = JSON.stringify(value, null, 2);
    return text === undefined ? String(value) : text;
  } catch {
    return String(value);
  }
}
