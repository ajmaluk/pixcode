// ============================================================
// Toolface for workflow actor (AgentRuntime tool configuration)
// ============================================================
//
// The tool interface of the child agent must fall on the tool registration of the child runtime, otherwise the real offer transcript
// The referee actor also received a complete set of interactive tools. Two types of risks:
//   1. Suspension and skipping: No one in the headless child can approve EnterPlanMode; AskUserQuestion allows the child agent to bypass
//      The master agent asks the user directly (see subtraction table notes);
//   2. Override and recursion: CreateWorkflow allows the actor to submit another workflow, and ReadTopicResource reads the topic resource of the parent session out of bounds.
// This module is the missing mapping, which is expanded by the runtime factory on the driver side when creating AgentRuntime.
//
// Persona tool-less gear: Each actor takes the complete working toolset minus the following subtraction table;
// "The referee should not change the file" is made clear by the ask text - this is what normal subagents do as well (Explore retains Bash,
// Read only by prompt).

import {
  ASK_USER_QUESTION_TOOL_NAME,
  ENTER_PLAN_MODE_TOOL_NAME,
  EXIT_PLAN_MODE_TOOL_NAME,
  RESOLVE_WORKFLOW_QUESTION_TOOL_NAME,
} from "@pixcode/contracts";

/** Toolface slice of AgentRuntimeConfig. */
interface WorkflowActorToolPolicy {
  toolDisallowlist: readonly string[];
}

/**
 * Tools subtracted from the full set: plan two-piece - subagents don't do plans pending approval; CreateWorkflow makes actors recursive
 * Submit workflow; ReadTopicResource reads the topic resource of the parent session out of bounds (the original ReadSessionContext has been deleted, 2026-11-03). The rest (Bash/Edit/Write/Search/web) is as usual
 * Retention - actors are there to work.
 */
const ACTOR_DISALLOWED_TOOLS: readonly string[] = [
  // The sub-agent does not ask anyone (it will be removed again from 2026-10-19; on 2026-09-23, the parent session delivery confirmation window will be returned to the sub-agent).
  // Problem: The system prompt (core/src/context/sections/workflow-actor.ts) always says "There is no tool to ask people questions".
  // However, there is AskUserQuestion on the tool surface, and the model behavior depends on which side it believes in; the parallel N sub-agents will also pop up their own windows.
  // The user receives a series of unrelated questions, and the main agent has no idea what happened.
  // Correction: Follow the prompts, leaving only one channel - the sub-agent uses `escalate` to hand the problem to the main agent, and the main agent decides whether
  // Ask the user (docs/dynamic-workflow/launch.md "Permissions inside a run").
  ASK_USER_QUESTION_TOOL_NAME,
  ENTER_PLAN_MODE_TOOL_NAME,
  EXIT_PLAN_MODE_TOOL_NAME,
  "CreateWorkflow",
  // The revision entry is the same nested arrangement as CreateWorkflow, and the same root cause is enqueued.
  "AmendWorkflow",
  // Topic resources belong only to bot input that has been accepted by the main session (Conversation Tool Design 0.8).
  "ReadTopicResource",
  // Subagents are not allowed to answer upgrade questions for the main agent (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Escalation").
  // The root cause of the above items is different: this is not an ultra vires reading, but **identity** - the whole meaning of the upgrade is to transfer the right to judge.
  // Leave it to the party who created this workflow; letting another actor answer it is equivalent to quietly degenerating it into an inter-actor interaction.
  // Convince each other. Actors use `escalate` (constant registration) to ask questions, and answers only belong to the main session.
  RESOLVE_WORKFLOW_QUESTION_TOOL_NAME,
];

/**
 * AgentRuntime tool configuration for workflow actor. Pure function for driver-side runtime factory expansion
 * AgentRuntimeConfig: Does not narrow, only subtracts plan and override meta-tools.
 *
 * Only built-in tools are covered; filtering of MCP/plugin tools is left to production wiring (same factory seam).
 */
export function workflowActorToolPolicy(): WorkflowActorToolPolicy {
  return { toolDisallowlist: ACTOR_DISALLOWED_TOOLS };
}
