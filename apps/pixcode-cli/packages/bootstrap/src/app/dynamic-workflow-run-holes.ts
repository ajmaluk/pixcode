// ============================================================
// Holes of Dynamic Workflow Run (docs/execution-engine.md "Holes"): compiled products, snapshot projections and diagnostic mappings
// ============================================================
// The blank space has three reading surfaces on the host side: `run-launched.holes` (which sites in the stage table are open blank spaces), snapshots and details
// `holes[]` (who is waiting, who has completed it), and diagnosis when completion is rejected (whether it falls in the function body or in the draft). All three rely only on
// The compilation products (site table) and journal events do not touch the engine - the engine's docking table is read and passed in by the caller through the control plane.
// This file is therefore a pure composition rule (no I/O, stateless), the same discipline as dynamic-workflow-run-observation.ts.

import type {
  DynamicWorkflowRunFillHoleDiagnostic,
  DynamicWorkflowRunHole,
} from "@pixcode/contracts";
import {
  collectSites,
  createWorkflowProgram,
  MODEL_UNRESOLVED_CODE,
  type CompileDiagnostic,
  type JournalStorePort,
  type ModelReference,
  type OpenHole,
  type RunEvent,
  type SiteTable,
  type StoredEvent,
} from "@pixcode/dynamic-workflow";
import type { RunRegistryEntry } from "./dynamic-workflow-run-observation.js";

/**
 * The upper limit of the number of blank bars on the snapshot (contracts' `DynamicWorkflowRunHole` comment: ≤32). A site in the loop
 * It can be reached multiple times, one at a time; what is exceeded is the repeated arrival of the same site, and the reader already knows that it is waiting from the previous 32 entries.
 */
const SNAPSHOT_MAX_HOLES = 32;

/** A placeholder for the absence of a type argument (9012 requires an explicit type argument, only scripts that bypass the parser will get here). */
const UNKNOWN_HOLE_TYPE = "unknown";

/**
 * A blank compile-time fact: site id, literal name, type argument text, the script line where the call is made, and whether it is currently open or not.
 * Copy from the site table instead of holding the site table itself: `SiteTable` hangs the entire AST, and the registry entries live until the run is resolved.
 */
export interface CompiledHole {
  siteId: string;
  name: string;
  type: string;
  /** `hole(...)` calls the line number in the script (starting from 1). */
  line: number;
  /** No function body = open space; after completion, it becomes false, and the new space nested in the body will appear in the table. */
  open: boolean;
}

/** Site table → Blank compile-time fact table (source code sequence, open and completed are all present). */
export function compiledHolesOf(table: SiteTable): CompiledHole[] {
  return table.holes.map((site) => ({
    siteId: site.id,
    name: site.name ?? site.id,
    type: site.typeText ?? UNKNOWN_HOLE_TYPE,
    line: site.loc.line,
    open: site.body === undefined,
  }));
}

/**
 * `run-launched.holes`: Declares which subscripts in the stage table are **open spaces** (docs/execution-engine.md "Holes").
 * The blank stands in the stage table by name (9012 ensures that the blank name and the stage tag name do not overlap each other), so it matches the name.
 * When the phase table is absent or there is no open space, it returns `undefined` - the entire field is absent, the same as `phaseAlongside`.
 */
export function openHoleIndexes(
  phaseNames: readonly string[] | undefined,
  holes: readonly CompiledHole[],
): number[] | undefined {
  if (phaseNames === undefined) return undefined;
  const open = new Set(holes.filter((hole) => hole.open).map((hole) => hole.name));
  const indexes: number[] = [];
  phaseNames.forEach((name, index) => {
    if (open.has(name)) indexes.push(index);
  });
  return indexes.length === 0 ? undefined : indexes;
}

/** Two types of events to be read by snapshot projection; `reportItems: {limit: 0}` is the fixed shape of this reading surface (does not touch the report line). */
const HOLE_EVENT_TYPES: RunEvent["type"][] = ["hole-reached", "hole-filled", "run-launched"];

type HoleReachedEvent = Extract<RunEvent, { type: "hole-reached" }>;
type HoleFilledEvent = Extract<RunEvent, { type: "hole-filled" }>;

/** Snapshot projected event reading: blank events and the first `run-launched` (cold source of the stage table), a narrow read with type filtering. */
export function readRunHoleEvents(journal: JournalStorePort, runId: string): StoredEvent[] {
  return journal.listEvents(runId, { types: HOLE_EVENT_TYPES, reportItems: { limit: 0 } });
}

/**
 * Read the stage table that is effective at this moment from this batch of events: the last `hole-filled` is a table of valid scripts and has not been completed.
 * This is the declaration table of `run-launched`. The before / after of snapshots and cold replays all use it to get neighbors.
 */
export function phaseNamesFromEvents(events: readonly StoredEvent[]): string[] | undefined {
  let names: string[] | undefined;
  for (const { event } of events) {
    if (event.type === "run-launched" && names === undefined) names = event.phaseNames;
    if (event.type === "hole-filled") names = event.phaseNames;
  }
  return names;
}

export interface ProjectRunHolesInput {
  /** Return of `readRunHoleEvents` (sequence ascending order). */
  events: readonly StoredEvent[];
  /**
   * The parking list of the engine at the moment; `undefined` = There is no active engine in this process (cold, settled, not yet connected).
   * **`waiting` is only true when there is it in this table**: there is no promise waiting after the process dies, and the event alone will make a promise that no one asks.
   * Leave it blank and wait for success (docs/execution-engine.md "The run snapshot").
   */
  openHoles: readonly OpenHole[] | undefined;
  /** Blank fact table for valid scripts (source of type/line); if absent, these two items will not appear. */
  holes: readonly CompiledHole[] | undefined;
  /** The stage table in effect at this moment (source of before / after); absence means these two items are not available. */
  phaseNames: readonly string[] | undefined;
}

/**
 * `holes[]` on snapshots and details (docs/execution-engine.md "The run snapshot"): Each time one is reached,
 * Arrival order; `waiting` comes from the engine's parking list, `filled` comes from the `hole-filled` event. Arrived without waiting or making up for it
 * (The previous life stopped at a blank space and the process died) **does not appear**——resume will arrive again and record a new `hole-reached`,
 * At that time, it was just another blank space waiting for you. If there are zero entries, an empty array is returned, and the caller accordingly leaves the entire field absent.
 */
export function projectRunHoles(input: ProjectRunHolesInput): DynamicWorkflowRunHole[] {
  const waiting = new Set((input.openHoles ?? []).map((hole) => instanceKey(hole)));
  const filledBySite = new Map<string, HoleFilledEvent>();
  const reached: { event: HoleReachedEvent; at: number | undefined }[] = [];
  for (const stored of input.events) {
    if (stored.event.type === "hole-reached") {
      reached.push({ event: stored.event, at: stored.timeCreated });
    } else if (stored.event.type === "hole-filled") {
      filledBySite.set(stored.event.siteId, stored.event);
    }
  }
  const byId = new Map((input.holes ?? []).map((hole) => [hole.siteId, hole]));
  const out: DynamicWorkflowRunHole[] = [];
  for (const { event, at } of reached) {
    if (out.length >= SNAPSHOT_MAX_HOLES) break;
    const { siteId, ordinal } = event.instance;
    const compiled = byId.get(siteId);
    const filled = filledBySite.get(siteId);
    const isWaiting = waiting.has(instanceKey(event.instance));
    if (!isWaiting && filled === undefined) continue;
    out.push({
      siteId,
      ordinal,
      name: event.name,
      type: compiled?.type ?? UNKNOWN_HOLE_TYPE,
      ...(isWaiting
        ? { state: "waiting" as const, ...(at === undefined ? {} : { since: at }) }
        : {
            state: "filled" as const,
            filledAt: filled!.filledAt,
            ...(filled!.filledBy === undefined ? {} : { filledBy: filled!.filledBy }),
          }),
      ...(compiled === undefined ? {} : { line: compiled.line }),
      ...neighbourPhases(event.name, input.phaseNames),
    });
  }
  return out;
}

/**
 * Blank fact table for cold rows (this process has no entries): When there is a blank arrival in the event and there is a script in the row, the (valid) script in the row will be
 * Create the site table once; otherwise `undefined`. Most runs are left blank, so the compilation is only paid when needed. Can't write a script
 * (The line written under the old facade) also returns `undefined` - this is a read surface and should not be thrown because of a derived field.
 */
export function coldCompiledHoles(
  scriptText: string | undefined,
  events: readonly StoredEvent[],
): CompiledHole[] | undefined {
  if (scriptText === undefined) return undefined;
  if (!events.some((entry) => entry.event.type === "hole-reached")) return undefined;
  try {
    return compiledHolesOf(collectSites(createWorkflowProgram(scriptText)));
  } catch {
    return undefined;
  }
}

/**
 * Snapshot / Details A blank projection entry shared by the two reading surfaces: the hot entry reads its own fact table, stage table and the engine's parking table on the control surface;
 * Cold rows are reconstructed from events and scripts in rows. When the entry is present but there is no blank space (said by the compiled product) **zero reading** - that is the vast majority
 * run, `getTask` is polled every second by the tracker and should not pay an event read for an empty field.
 */
export function runHolesOf(
  runId: string,
  entry: RunRegistryEntry | undefined,
  journal: JournalStorePort,
  scriptText?: string,
): DynamicWorkflowRunHole[] {
  if (entry !== undefined && (entry.holes?.length ?? 0) === 0) return [];
  const events = readRunHoleEvents(journal, runId);
  if (events.length === 0) return [];
  const live = entry !== undefined && entry.terminal === undefined;
  return projectRunHoles({
    events,
    openHoles: live ? entry.control?.openHoles() : undefined,
    holes:
      entry?.holes ?? coldCompiledHoles(scriptText ?? journal.getRun(runId)?.scriptText, events),
    phaseNames: entry?.phaseNames ?? phaseNamesFromEvents(events),
  });
}

function instanceKey(ref: { siteId: string; ordinal: number }): string {
  return `${ref.siteId}@${ref.ordinal}`;
}

/** Leave blank the front and rear neighbors in the stage table (leave blank to stand in the table by name); if they are not in the table or have no neighbors, they will be absent. */
function neighbourPhases(
  name: string,
  phaseNames: readonly string[] | undefined,
): { before?: string; after?: string } {
  if (phaseNames === undefined) return {};
  const index = phaseNames.indexOf(name);
  if (index < 0) return {};
  const before = phaseNames[index - 1];
  const after = phaseNames[index + 1];
  return {
    ...(before === undefined ? {} : { before }),
    ...(after === undefined ? {} : { after }),
  };
}

/**
 * Diagnostic mapping when completion is rejected (docs/dynamic-workflow/launch.md "The fill file"). Splicing inserts the function body in
 * In the `insertedLines - 1` lines starting from the `insertedAtLine` line of the script (the last line is the right curly brace), each line is preceded by
 * Call indentation plus two spaces. If the diagnostic mark `inFill` falls in the function body line, the row and column are changed to the coordinates of the function body itself; it falls in the line of the right curly brace.
 * is counted to the calling line; the entire line that falls after the insertion point is moved forward `insertedLines` - nothing is written when rejecting, the draft is still
 * In the script before splicing, the line number must point to it.
 */
export function mapFillDiagnostics(input: {
  diagnostics: readonly CompileDiagnostic[];
  effectiveText: string;
  body: string;
  insertedAtLine: number;
  insertedLines: number;
}): DynamicWorkflowRunFillHoleDiagnostic[] {
  const { diagnostics, insertedAtLine, insertedLines } = input;
  const firstBodyLine = insertedAtLine;
  const lastBodyLine = insertedAtLine + insertedLines - 2;
  const closingLine = insertedAtLine + insertedLines - 1;
  const effectiveLines = input.effectiveText.split("\n");
  const bodyLines = input.body.replace(/\r?\n$/u, "").split(/\r?\n/u);
  return diagnostics.map((diagnostic) => {
    const base = { message: diagnostic.message, code: diagnostic.code };
    if (diagnostic.line >= firstBodyLine && diagnostic.line <= lastBodyLine) {
      const bodyLine = diagnostic.line - firstBodyLine + 1;
      const indent =
        leadingWhitespace(effectiveLines[diagnostic.line - 1] ?? "") -
        leadingWhitespace(bodyLines[bodyLine - 1] ?? "");
      return {
        ...base,
        inFill: true,
        line: bodyLine,
        column: Math.max(1, diagnostic.column - Math.max(0, indent)),
      };
    }
    if (diagnostic.line === closingLine) {
      return { ...base, inFill: false, line: insertedAtLine - 1, column: diagnostic.column };
    }
    if (diagnostic.line > closingLine) {
      return {
        ...base,
        inFill: false,
        line: diagnostic.line - insertedLines,
        column: diagnostic.column,
      };
    }
    return { ...base, inFill: false, line: diagnostic.line, column: diagnostic.column };
  });
}

/**
 * The completed valid script names models outside the run binding table → 9011, one entry for each name, falling in the position where it first appears.
 * (The coordinates are valid scripts and are converted by {@link mapFillDiagnostics}).
 *
 * Reason for repair (MR !2837 review CR-01): The binding table is only parsed against the directory once when building a run, and is recorded on `run-launched`.
 * Look up the subagent by name when it creates a session. Completion only ran compilation before, and the newly written `model("accurate")` in the function body was still accepted and left blank.
 * is allowed until that subagent starts, which fails with a WorkflowActorModelUnboundError - and the user-approved startup window does not
 * There is no such model. The completion confirmation window does not list the model, so the function body can only use the name already in the table; to change the model, go to AmendWorkflow.
 */
export function unboundFillModelDiagnostics(
  references: readonly ModelReference[],
  bindings: Readonly<Record<string, string>> | undefined,
): CompileDiagnostic[] {
  const bound = Object.entries(bindings ?? {});
  const available =
    bound.length === 0
      ? "this run was launched without naming any model"
      : `this run was launched with ${bound.map(([name, canonical]) => `"${name}" = ${canonical}`).join("; ")}`;
  const reported = new Set<string>();
  const diagnostics: CompileDiagnostic[] = [];
  for (const reference of references) {
    if (bindings?.[reference.name] !== undefined || reported.has(reference.name)) continue;
    reported.add(reference.name);
    diagnostics.push({
      code: MODEL_UNRESOLVED_CODE,
      line: reference.line,
      column: reference.column,
      message: `The model "${reference.name}" is not one the run can use: ${available}, and a fill can name only those. Use one of them, or drop \`model\` from the persona; to add a model, revise the run with AmendWorkflow.`,
    });
  }
  return diagnostics;
}

function leadingWhitespace(line: string): number {
  return /^[ \t]*/u.exec(line)?.[0].length ?? 0;
}
