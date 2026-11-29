// ============================================================
// Pure model of script transcript
// ============================================================
// One line of journal node → Material of a tool card: type (Read / Search / Git / Terminal), main text, command line,
// The stage and round, status words, and footer numbers. No React, no DOM, no access.
//
// Types are assigned by **op**, not by kind: `kind` is only divided into world-read / world-run, and the card requires "reading files"
// The four verbs of "finding things", "git" and "running commands" - they are exactly how the three facade containers of files / git / world are divided.
// There is no op in the history line before the upgrade (`input_json` is NULL), and the step label on the static image is returned. The type is the general "step".

import type {
  WorkflowRunState,
  WorkflowRunWorkspaceNode,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { WorkflowCausalityGraphData } from "@/components/workflow-graph/types.js";
import type { PhaseNaming } from "@/components/workflow-graph/phase-name.js";

export type WorkspaceCardKind = "read" | "search" | "git" | "terminal" | "step";

/** Static material of a card (without status - the status is in `workspaceCardStatus`, because it also has to overlay the projection). */
export interface WorkspaceCardModel {
  /** React key and toolId of ToolLayout / expanded state memory key. */
  key: string;
  node: WorkflowRunWorkspaceNode;
  kind: WorkspaceCardKind;
  op: string | undefined;
  /** Read: path; Search: pattern (glob/grep); Git: subcommand + actual parameters; Terminal: command line; Step: step label. */
  primary: string;
  /** The second actual parameter of Search (grep's glob range); the path of Git diff. */
  secondary?: string;
  /** Terminal: `cmd arg…` (expand the line after `$` in the panel). */
  command?: string;
  /** The stage it belongs to (static pictures are checked by site); absent when the picture is not available or the site is not on the picture. */
  phase?: PhaseNaming;
  /** How many times the site is called (journal serial number); when > 1, the source chip has ⟳n. */
  round: number;
}

interface WorkspaceCardStatus {
  status: WorkflowRunWorkspaceNode["status"];
  /** Live projection says this step is resume's cache hit (`replayed` chip). */
  replayed: boolean;
}

function argString(args: readonly unknown[] | undefined, index: number): string | undefined {
  const value = args?.[index];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function argList(args: readonly unknown[] | undefined, index: number): string[] {
  const value = args?.[index];
  if (Array.isArray(value)) return value.map((item) => String(item));
  // In truncation mode, the array actual parameter is already the JSON preview text.
  if (typeof value === "string" && value.startsWith("[")) return [value];
  return [];
}

/** Display of an argv: the actual value with spaces is in quotation marks, consistent with the way it is typed in the terminal. */
export function formatCommandLine(cmd: string, args: readonly string[]): string {
  const quote = (part: string) => (/[\s"']/.test(part) ? JSON.stringify(part) : part);
  return [cmd, ...args].map(quote).join(" ");
}

export function workspaceCardKindOf(op: string | undefined): WorkspaceCardKind {
  if (op === undefined) return "step";
  if (op === "read") return "read";
  if (op === "glob" || op === "grep") return "search";
  if (op.startsWith("git-")) return "git";
  if (op === "run") return "terminal";
  return "step";
}

/** `git-changed-files` → `changed-files`; used by both source chip and main text. */
function gitSubcommand(op: string): string {
  return op.slice("git-".length);
}

/**
 * Lookup table for site → stage. The step of the static image contains `phase`; `source ?? id` is the site id (may-set expanded
 * Copy with `source`). Scripts without the `phase()` tag have no phases, the table is empty, and all cards do not have source chips.
 */
function phaseBySiteId(graph: WorkflowCausalityGraphData | undefined): Map<string, PhaseNaming> {
  const table = new Map<string, PhaseNaming>();
  if (graph === undefined) return table;
  const phases = new Map((graph.phases ?? []).map((phase) => [phase.id, phase] as const));
  for (const step of graph.steps) {
    if (step.phase === undefined) continue;
    const phase = phases.get(step.phase);
    if (phase === undefined) continue;
    table.set(step.source ?? step.id, { id: phase.id, name: phase.name });
  }
  return table;
}

/** Site → Static step label (the main text of the history line). */
function stepLabelBySiteId(graph: WorkflowCausalityGraphData | undefined): Map<string, string> {
  const table = new Map<string, string>();
  for (const step of graph?.steps ?? []) table.set(step.source ?? step.id, step.label);
  return table;
}

export function buildWorkspaceCards(
  nodes: readonly WorkflowRunWorkspaceNode[],
  graph: WorkflowCausalityGraphData | undefined,
): WorkspaceCardModel[] {
  const phases = phaseBySiteId(graph);
  const labels = stepLabelBySiteId(graph);
  return nodes.map((node) => {
    const op = node.op;
    const kind = workspaceCardKindOf(op);
    const phase = phases.get(node.siteId);
    const base = {
      key: `${node.siteId}@${node.ordinal}`,
      node,
      kind,
      op,
      round: node.ordinal,
      ...(phase === undefined ? {} : { phase }),
    };
    const fallback = labels.get(node.siteId) ?? node.siteId;
    switch (kind) {
      case "read":
        return { ...base, primary: argString(node.args, 0) ?? fallback };
      case "search": {
        const scope = argString(node.args, 1);
        return {
          ...base,
          primary: argString(node.args, 0) ?? fallback,
          ...(scope === undefined ? {} : { secondary: scope }),
        };
      }
      case "git": {
        const sub = gitSubcommand(op!);
        const target = argString(node.args, 0);
        const shown = node.args?.map((arg) =>
          typeof arg === "string" ? arg : JSON.stringify(arg),
        );
        return {
          ...base,
          primary: `git ${formatCommandLine(sub, shown ?? [])}`,
          ...(target === undefined ? {} : { secondary: target }),
        };
      }
      case "terminal": {
        const cmd = argString(node.args, 0) ?? fallback;
        const command = formatCommandLine(cmd, argList(node.args, 1));
        return { ...base, primary: command, command };
      }
      default:
        return { ...base, primary: fallback };
    }
  });
}

/**
 * Live projection overlay: only complement `cached` (replayed chips). The status is based on the journal row - settled in the projection
 * The period between journal and running is query lag, and it will catch up the next time `lastEventSequence` is raised; vice versa.
 * When the journal is ahead of the projection (admission is dropped into the library first and then the event is sent), there is simply no such node in the projection.
 */
export function workspaceCardStatus(
  node: WorkflowRunWorkspaceNode,
  run: WorkflowRunState | undefined,
): WorkspaceCardStatus {
  const live = run?.nodes.find(
    (candidate) => candidate.siteId === node.siteId && candidate.ordinal === node.ordinal,
  );
  return { status: node.status, replayed: live?.cached === true };
}

/** Drop point: The subscript of the first card in this stage; the stage has not yet arrived (no card) → -1 (the panel scrolls to the end). */
export function firstCardIndexOfPhase(
  cards: readonly WorkspaceCardModel[],
  phaseId: string,
): number {
  return cards.findIndex((card) => card.phase?.id === phaseId);
}

/** `1.3s` / `840ms` / `2m 05s`: the time taken for one step. */
export function formatWorkspaceDuration(ms: number): string {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

/** `4.1 KB` / `312 B` / `1.2 MB`: The size of the text. */
export function formatWorkspaceBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Status word criteria for failed lines: The driver's timeout code says "timed out", and the rest says the code itself. */
export function isTimeoutError(error: { code: string; message: string } | undefined): boolean {
  if (error === undefined) return false;
  return /timeout|timed ?out/i.test(error.code) || /timed out|timeout/i.test(error.message);
}
