// ============================================================
// Workflow analysis → display - unique projection of static analysis results to display graph/score card
// ============================================================
//
// The display diagram is composed of **three** analysis projections: the cause-and-effect diagram for stations and lanes, the control flow diagram for phase vocabularies and phase edges, and the handover diagram for
// Sub-agent cards and handover edges at each stage. If any copy is uploaded less, the picture will be silently missing a layer - the center will be activated directly.
// The run details side panel has no timeline and no subagents. The reason is that the startup path only passes the cause and effect diagram. So "Analysis results →
// "Bounded Display Diagram" is only spelled out here once; it is called in three places: CreateWorkflow's handler, confirmation window gate and direct startup.
// No one is calling `boundCausalityGraph(...)` anymore.

import {
  CREATE_WORKFLOW_TOOL_NAME,
  type CreateWorkflowCausalityGraph,
  type CreateWorkflowOutput,
  type ToolResultDisplayPayload,
} from "@pixcode/contracts";
import type { AnalyzeResult } from "@pixcode/dynamic-workflow";
import { createCreateWorkflowDisplay } from "../executor/result-display.js";
import { boundCausalityGraph } from "./create-workflow-graph-bounds.js";

/** Bounded display of analysis results; absent when the script cannot analyze even a single site (compilation fails earlier than the cause and effect diagram). */
export function boundGraphOfAnalysis(
  analysis: AnalyzeResult,
): CreateWorkflowCausalityGraph | undefined {
  return analysis.causality === undefined
    ? undefined
    : boundCausalityGraph(analysis.causality, analysis.flow, analysis.handoff);
}

/**
 * `create_workflow` display of analysis results (confirmation window, startup wheel metadata). Model-oriented `response` in these
 * There is no content in front of the reader - nor does the display projection itself read it. AmendWorkflow passes its own tool name: two startup tools
 * Share the same display kind.
 */
export function displayOfAnalysis(
  analysis: AnalyzeResult,
  toolName: string = CREATE_WORKFLOW_TOOL_NAME,
): ToolResultDisplayPayload | undefined {
  const causalityGraph = boundGraphOfAnalysis(analysis);
  return createCreateWorkflowDisplay(toolName, {
    diagnostics: analysis.diagnostics,
    ok: analysis.ok,
    response: "",
    ...(causalityGraph === undefined ? {} : { causalityGraph }),
  } satisfies CreateWorkflowOutput);
}
