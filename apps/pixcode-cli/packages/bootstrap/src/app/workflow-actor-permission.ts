// ============================================================
// Permissions of workflow actor (initiate session mode → run record → AgentRuntime mode)
// ============================================================
// See docs/dynamic-workflow/launch.md "Permissions inside a run".
//
// The subagent runs in the permission mode of the session that initiated the run (plan is not included: run is always executed). This question is derived from the parent runtime
// broker request user. The mode is set in run, recorded in `run-launched`, and resume is read back from the event - after the session
// Changing modes does not affect the running run. Absent or unknown values ​​are YOLO: the host read in run and no-connect mode before this feature remains the same.
// It is a sister module on the same seam as workflow-actor-tools.ts / workflow-actor-model.ts, both driven by driver
// The side runtime factory is expanded when creating AgentRuntime.

import type { CollaborationMode } from "@pixcode/contracts";
import { refToString, type ActorRef, type PersonaSpec } from "@pixcode/dynamic-workflow";

/** Subagent permission mode noted by run: base permission mode for session, except plan. */
export type WorkflowSubagentPermissionMode = Exclude<CollaborationMode, "plan">;

/** The value recognized in the journal; the engine treats it as an opaque string and verifies it according to this table when reading it back. */
const RECORDABLE_MODES: ReadonlySet<string> = new Set<WorkflowSubagentPermissionMode>([
  "build",
  "edit",
  "yolo",
  "guarded",
  "auto",
]);
/** Mode of subagent when not logged: consistent with all previous runs of this feature. */
const UNRECORDED_MODE = "yolo" satisfies CollaborationMode;
/** Persona is a placeholder name in interactive attribution when there is no name. */
const ANONYMOUS_ACTOR_NAME = "subagent";

/**
 * The mode in which the session was initiated → run The subagent permission mode to be noted. `getMode()` gives the basic mode (plan is an independent switch,
 * not among them); the legacy `plan` enumeration value is recorded as build, which is consistent with the fallback after splitting the plan by the ordinary subagent.
 */
export function workflowSubagentPermissionModeOf(
  sessionMode: CollaborationMode | undefined,
): WorkflowSubagentPermissionMode | undefined {
  if (sessionMode === undefined) return undefined;
  return sessionMode === "plan" ? "build" : sessionMode;
}

/**
 * The same mapping is done for `run-launched` / Optional keys on RunLaunch: when the host does not report mode, the key is **absent** instead
 * undefined value (same as other fields in `run-launched`).
 */
export function workflowSubagentPermissionModeField(sessionMode: CollaborationMode | undefined): {
  subagentPermissionMode?: WorkflowSubagentPermissionMode;
} {
  const mode = workflowSubagentPermissionModeOf(sessionMode);
  return mode === undefined ? {} : { subagentPermissionMode: mode };
}

/**
 * Original value in journal → subagent permission mode. Unknown values ​​(new patterns written by updated versions, broken events) are read as absent,
 * That is, YOLO: the old version doesn't guess the semantics of a pattern it doesn't understand.
 */
export function parseWorkflowSubagentPermissionMode(
  raw: unknown,
): WorkflowSubagentPermissionMode | undefined {
  return typeof raw === "string" && RECORDABLE_MODES.has(raw)
    ? (raw as WorkflowSubagentPermissionMode)
    : undefined;
}

/** Permission plane slice of AgentRuntimeConfig. */
interface WorkflowActorPermissionPolicy {
  mode: CollaborationMode;
}

/** run mode noted → mode of actor runtime; absence is YOLO. */
export function workflowActorPermissionPolicy(
  subagentPermissionMode: WorkflowSubagentPermissionMode | undefined,
): WorkflowActorPermissionPolicy {
  return { mode: subagentPermissionMode ?? UNRECORDED_MODE };
}

/**
 * Interaction request origin on `description`:`<persona name> (<siteId>@<ordinal>)`. Source logo for permission window
 * Accordingly, which subagent is being asked; multiple subagents with the same persona name are distinguished by instance coordinates.
 */
export function workflowActorInteractionDescription(input: {
  actor: ActorRef;
  persona: Pick<PersonaSpec, "name">;
}): string {
  return `${input.persona.name ?? ANONYMOUS_ACTOR_NAME} (${refToString(input.actor)})`;
}
