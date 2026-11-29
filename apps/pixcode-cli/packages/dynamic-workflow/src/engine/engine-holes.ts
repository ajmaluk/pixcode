/**
 * Blank space (docs/execution-engine.md "Holes"): The script asks the main agent for a piece of code, and run stops there to wait for it.
 *
 * Different from escalation - it lives inside the driver when it executes an ask, and the engine core is invisible - the blank space is Boundary A
 * call: the script itself is waiting for it, so the engine has it as if it had an ask, one less driver. Another place with ask
 * Fundamentally different: **no journal line**. The blank space is not a node that will calculate a result by itself. The completed output has already been
 * The identity of the valid script is written on the run line (`updateRunScript`). Resume executes inline when replaying the valid script, but shim does not
 * The line, `hole-reached` no longer appears.
 *
 * This module holds the blank state of the engine (parking table + completed code table in this world), and the method body is a free function.
 * {@link EngineState} Seam reads and writes the rest of the private state of the engine; only thin delegates remain on the WorkflowEngine (reason for split:
 * engine.ts reaches the oxlint max-lines limit of 400 lines).
 */

import type { EngineState } from "./engine-state.js";
import type { AskSpec, InstanceRef, WorkflowError } from "./types.js";

/**
 * `hole-reached` is the upper bound (in characters) of the prompt on the notification: same as the question / context of the escalation notification
 * Transcript (docs/dynamic-workflow/transcript-and-notifications.md). Exceeding truncation and ending with `…`.
 */
export const HOLE_PROMPT_MAX_CHARS = 4000;

/** Truncation mark: occupies the position of the last character, and the total length after truncation is exactly the upper limit. */
const ELLIPSIS = "…";

/**
 * One-time completion (docs/execution-engine.md "The engine's part"). `code` was not written by the main agent, nor
 * Harness spelling: it is the `holeBodies[siteId]` produced by the **valid script** lowering itself, and it goes the same way as the rest of the script
 * Two passes (rewrite the site according to the node identity, and then transpile), so the current complement and future replay execute the same text byte by byte.
 * The specification table and stage table are valid scripts: a superset of the original table, and the new site is written with this completion (run service has been verified).
 * The engine does not parse the site id: leave it blank. The id is a name key and is just a string to the engine.
 */
export interface HoleFill {
  siteId: string;
  /** The text of `holeBodies[siteId]` for valid scripts: `(async () => { … })`. */
  code: string;
  /** Valid script (the same stroke in both columns is written back to the run line). */
  script: { text: string; hash: string };
  /** A table of ask specs for valid scripts (a superset of the original table). */
  askSpecs: ReadonlyMap<string, AskSpec>;
  /** Sites with valid scripts → lexical birth stage table. */
  sitePhases: ReadonlyMap<string, string>;
  /** Stage table of valid scripts, leave blank spaces by name (`hole-filled` is carried as is). */
  phaseNames: string[];
  /** Uncompleted blank subscripts in `phaseNames`. */
  holes?: number[];
  /** Complete its session. */
  filledBy?: string;
  /** This time the completion is the draft path cast by a run without a draft (`hole-filled` as is, see event field comments). */
  scriptPath?: string;
}

/**
 * The result of `fillHole`. Both no-ops are **not written or posted**: `not_waiting`——This site has no parked branches, and this is not the case.
 * Didn't remember its code; `settled`——run has been settled.
 */
export type FillHoleResult = { ok: true } | { ok: false; reason: "not_waiting" | "settled" };

/** A blank space that is still waiting (for snapshot projection, docs/execution-engine.md "The run snapshot"). */
export interface OpenHole {
  siteId: string;
  ordinal: number;
  name: string;
  /** Dwell time (epoch milliseconds), based on which the reader calculates "how long to wait". */
  since: number;
}

/** A blank space that has been completed in this life. */
export interface FilledHole {
  siteId: string;
  filledAt: number;
  filledBy?: string;
}

interface ParkedHole {
  instance: InstanceRef;
  name: string;
  since: number;
  resolve: (value: { code: string }) => void;
  reject: (reason: WorkflowError) => void;
}

interface RememberedFill {
  code: string;
  filledAt: number;
  filledBy?: string;
}

/** The blank state of the engine: according to the stop list of the site and the completion memory of this life. Pure memory, generated with the engine instance, resume starts from an empty table. */
export class HoleRegistry {
  /** Site → The branch parked below it (one site can park several serial numbers at the same time). */
  private readonly parked = new Map<string, ParkedHole[]>();
  /** Site → Completion that is remembered in this life (the `hole` that comes later will answer directly without stopping). */
  private readonly filled = new Map<string, RememberedFill>();

  constructor(private readonly now: () => number) {}

  /** Returns the remembered code when the site has been completed, otherwise undefined. */
  remembered(siteId: string): string | undefined {
    return this.filled.get(siteId)?.code;
  }

  /** Stop a branch under the site and return its promise. */
  park(instance: InstanceRef, name: string): Promise<{ code: string }> {
    return new Promise<{ code: string }>((resolve, reject) => {
      const list = this.parked.get(instance.siteId) ?? [];
      list.push({ instance, name, since: this.now(), resolve, reject });
      this.parked.set(instance.siteId, list);
    });
  }

  /** Whether this site has parked branches or remembered completions (the opposite of `fillHole`'s not_waiting criterion). */
  isWaitingOrFilled(siteId: string): boolean {
    return (this.parked.get(siteId)?.length ?? 0) > 0 || this.filled.has(siteId);
  }

  /** Current moment (epoch milliseconds): `filledAt` of `hole-filled` is the same moment in memory. */
  clock(): number {
    return this.now();
  }

  /** Remember to complete and release every branch under the site. */
  release(siteId: string, code: string, filledAt: number, filledBy: string | undefined): void {
    this.filled.set(siteId, { code, filledAt, ...(filledBy === undefined ? {} : { filledBy }) });
    const list = this.parked.get(siteId) ?? [];
    this.parked.delete(siteId);
    for (const entry of list) entry.resolve({ code });
  }

  /** Run settlement: Parked branches will always be rejected with a settlement error (the same as the cancellation of ask); the completion memory is retained. */
  rejectAll(error: WorkflowError): void {
    const lists = [...this.parked.values()];
    this.parked.clear();
    for (const list of lists) for (const entry of list) entry.reject(error);
  }

  open(): OpenHole[] {
    const out: OpenHole[] = [];
    for (const list of this.parked.values()) {
      for (const entry of list) {
        out.push({
          siteId: entry.instance.siteId,
          ordinal: entry.instance.ordinal,
          name: entry.name,
          since: entry.since,
        });
      }
    }
    return out;
  }

  filledList(): FilledHole[] {
    return [...this.filled.entries()].map(([siteId, fill]) => ({
      siteId,
      filledAt: fill.filledAt,
      ...(fill.filledBy === undefined ? {} : { filledBy: fill.filledBy }),
    }));
  }
}

/** Truncate the prompt to the upper limit before recording (the excess ends with `…`, and the total length after truncation is exactly the upper limit). */
export function boundHolePrompt(prompt: string): string {
  if (prompt.length <= HOLE_PROMPT_MAX_CHARS) return prompt;
  return prompt.slice(0, HOLE_PROMPT_MAX_CHARS - ELLIPSIS.length) + ELLIPSIS;
}

/**
 * Boundary A's `hole`: cast sequence number (`nextOrdinal` and birth stage at the same time), stop, record `hole-reached`.
 * **Stop first and then record the event**: The event is synchronously fanned out by driver.emit. A listener that is synchronously completed in emit must be able to hit it.
 * Parking table, otherwise it gets `not_waiting`. Completed sites answer immediately with remembered codes, no pauses, no events remembered
 * ——resume When replaying a valid script, the shim is not offline. This is just the same rule on the engine side.
 */
export function reachHole(
  state: EngineState,
  holes: HoleRegistry,
  siteId: string,
  name: string,
  prompt: string | undefined,
): Promise<{ code: string }> {
  if (state.isRunSettled()) return Promise.reject(state.runError());
  const ordinal = state.nextOrdinal(siteId);
  const remembered = holes.remembered(siteId);
  if (remembered !== undefined) return Promise.resolve({ code: remembered });
  const instance: InstanceRef = { siteId, ordinal };
  const promise = holes.park(instance, name);
  state.record({
    type: "hole-reached",
    instance,
    name,
    ...(prompt === undefined ? {} : { prompt: boundHolePrompt(prompt) }),
  });
  return promise;
}

/**
 * The method body of `fillHole` (docs/execution-engine.md "The engine's part"): In a synchronization step - change the specification table
 * with stage tables (caller responsible, see `swapTables`), writing valid scripts, remembering `hole-filled`, remembering code, releasing parked
 * every branch. Two no-ops are not written or posted.
 */
export function fillHole(
  state: EngineState,
  holes: HoleRegistry,
  fill: HoleFill,
  swapTables: (
    askSpecs: ReadonlyMap<string, AskSpec>,
    sitePhases: ReadonlyMap<string, string>,
  ) => void,
): FillHoleResult {
  if (state.isRunSettled()) return { ok: false, reason: "settled" };
  if (!holes.isWaitingOrFilled(fill.siteId)) return { ok: false, reason: "not_waiting" };
  swapTables(fill.askSpecs, fill.sitePhases);
  state.journal.updateRunScript(state.runId, fill.script.text, fill.script.hash);
  const filledAt = holes.clock();
  state.record({
    type: "hole-filled",
    siteId: fill.siteId,
    filledAt,
    ...(fill.filledBy === undefined ? {} : { filledBy: fill.filledBy }),
    phaseNames: fill.phaseNames,
    ...(fill.holes === undefined ? {} : { holes: fill.holes }),
    ...(fill.scriptPath === undefined ? {} : { scriptPath: fill.scriptPath }),
  });
  holes.release(fill.siteId, fill.code, filledAt, fill.filledBy);
  return { ok: true };
}
