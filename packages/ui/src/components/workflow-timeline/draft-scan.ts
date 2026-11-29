import type { TimelineStation, WorkflowTimelineModel } from "./timeline-model.js";

/**
 * Streaming Draft: The model is still being written
 * Before the script and analyzer are run, the **stage line** is drawn on the card - only stations and light-ink track segments, no pills, no arcs, no
 * Status; subagents are only counted (`N phases · M agents` in the header), leaving the picture to the analyzer. This is a **canonical level scanner**,
 * Not a parser——It only recognizes `phase("…")` and `agent("…")`, it doesn’t matter if you admit your mistake:display Once the entire model is reached, it is
 * Replacement of the parser (invariant 10).
 *
 * The second `phase("implement")` with the same name is the return to that station (the analyzer will fold it into a back edge), not a new station - draft
 * Only adding, not subtracting, the number of stations is consistent with that of the analyzer, and no stations will disappear during handover. The last unclosed `phase("ver` gives the last station
 * `typing`.
 */
export interface WorkflowDraftPhase {
  name: string;
  typing?: true;
}

export interface WorkflowDraft {
  phases: WorkflowDraftPhase[];
  /** De-duplicate sub-agent names in order of appearance (only counted, not drawn). */
  agents: string[];
}

const TOKEN = /\b(phase|agent)\(\s*(?:(["'`])([^"'`\n]*)(\2)?)?/gu;

export function scanWorkflowDraft(script: string): WorkflowDraft {
  const phases: WorkflowDraftPhase[] = [];
  const agents: string[] = [];
  for (const match of script.matchAll(TOKEN)) {
    const [, kind, quote, body, closing] = match;
    if (quote === undefined) continue;
    // Interpolations in template literals keep only the head: `researcher${i}` is recorded as "researcher"; a name shape beats leaving it blank.
    const name = (body ?? "").split("${")[0]!.trim();
    const closed = closing !== undefined;
    if (kind === "phase") {
      // The station that is already typing is the mark itself: the same place will be scanned multiple times under streaming mode, naming it instead of opening another station.
      const last = phases[phases.length - 1];
      if (last?.typing === true) {
        last.name = name;
        if (closed) delete last.typing;
        continue;
      }
      if (closed && phases.some((phase) => phase.name === name)) continue;
      phases.push({ name, ...(closed ? {} : { typing: true }) });
      continue;
    }
    if (!closed || name.length === 0) continue;
    if (!agents.includes(name)) agents.push(name);
  }
  return { agents, phases };
}

/**Draft → Timeline Model: Only stations and light ink track segments, no pills, no arcs, no states. */
export function draftTimeline(draft: WorkflowDraft): WorkflowTimelineModel {
  const stations: TimelineStation[] = draft.phases.map((phase, i) => ({
    id: `draft:${i}`,
    naming: { id: `draft:${i}`, name: phase.name },
    onLoop: false,
    pills: [],
    rounds: 0,
    status: undefined,
    track: 0,
    visited: false,
    ...(phase.typing === true ? { typing: true as const } : {}),
  }));
  return {
    arcs: [],
    bands: [],
    draft: { agents: draft.agents.length },
    live: false,
    rails: stations.slice(1).map((_, i) => ({ from: i, ink: "faint" as const, to: i + 1 })),
    runningIndex: undefined,
    stations,
  };
}
