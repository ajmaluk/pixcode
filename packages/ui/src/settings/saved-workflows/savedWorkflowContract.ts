// Cross-component type contracts for saved workflow hubs.
// Separate files to avoid the loop caused by mutual import between page (Section) and project group (Group).

/** The coordinates of the project to which the workflow belongs: it is used both when sending to conversations (Run/Revise/Create) and when opening instances, and never takes the active project. */
export type SavedWorkflowProjectTarget = {
  projectId?: string | null;
  hostId?: string;
  workspacePath: string;
  workspaceIdentity?: string;
};

/** "View instance" in running history: switch to the session that initiated it and open the instance details page; all projects are listed on the page, so the associated workspace must be included. */
export interface SavedWorkflowsOpenRunParams {
  sessionId: string;
  runId: string;
  toolCallId: string;
  workflowName: string;
  workspacePath: string;
  workspaceIdentity?: string;
}

/**
 * Hub's artifacts chip → `workflow-artifact` tab.
 *
 * ⚠ Terminology: artifact = the output of a script published to users via `artifact.*`.
 *
 * One less `toolCallId`** than {@link SavedWorkflowsOpenRunParams} **: The product tab does not draw a cause-and-effect diagram.
 * There's no need to go back to the CreateWorkflow tool line. The gate therefore only has `parentSessionId` present.
 */
export interface SavedWorkflowsOpenArtifactParams {
  sessionId: string;
  runId: string;
  artifactId: string;
  title?: string;
  /**
   * The latest version of the contentType (obtained by running the chip payload of the history line). `handleOpenWorkflowArtifact` of the end point
   * It determines whether the html product will directly open the browser tab or open the product tab; if it is absent (the old line does not have a product list), the product tab will be opened.
   */
  contentType?: string;
  workspacePath: string;
  workspaceIdentity?: string;
}

/** The group reports its loading state to the page; the page calculates the total (count), empty state and first-screen spinner accordingly. */
export interface SavedWorkflowGroupState {
  loaded: boolean;
  empty: boolean;
  /** The number of legal workflows in this group (0 before loading); the page sums the loaded groups to get the total number next to the title. */
  count: number;
}

/** Two modes for groups: list/single workflow details. Project groups are shared with global groups. */
export type SavedWorkflowGroupMode = { kind: "list" } | { kind: "detail"; name: string };
