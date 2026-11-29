import type { GitRepositorySummary } from "@pixcode/shared";
import type {
  BackgroundWorkSummary,
  GoalState,
  PlanState,
  RunningSubagentSummary,
  WorkflowRunState,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { SessionWorkflowPhaseSummary } from "@pixcode/shared/pixcode-protocol-v4";
import {
  deriveSessionWorkflowPhases,
  workflowRunStepCounts,
} from "@pixcode/shared/pixcode-protocol-v4";

export interface ConversationStatusPanelGitModel {
  branchName: string | null;
  headRefType: GitRepositorySummary["headRefType"];
  dirtyFileCount: number;
  added: number;
  removed: number;
  ahead: number;
  behind: number;
  isClean: boolean;
}

export interface ConversationStatusPanelPlanModel {
  items: PlanState["items"];
  displayItems: PlanState["items"];
  completedCount: number;
  waitingCount: number;
  totalCount: number;
}

export interface ConversationStatusPanelRunningSubagent extends RunningSubagentSummary {
  stopControl?: { taskId: string; executionId: string };
}

/**
 * A row in the Workflows section.
 *
 * The fields are clustered into three, because each of the three facts can be absent: `status` / `nodesSettled` / `nodesTotal` from
 * `workflowRuns` projection; `title` / `startedAt` is the static metadata of the background task; `workId` /
 * `cancellable` is a prerequisite for Stop and only appears when the background task is still running. **Absence is expressed by the absence of the field,
 * Instead of 0 or empty string** - the rendering layer determines whether this line has a status word/number of steps, whether it has a duration, and whether it can be stopped. A false
 * 0/0 will be displayed as "not even a step". See `buildRunningWorkflowRuns` for the reasons for clustering.
 */
export interface ConversationStatusPanelWorkflowRun {
  /** Identity and React key; skewed downgrade lines are replaced with workId (the two are ≡). */
  runId: string;
  /** Absence means that the row cannot be clicked (there is no detail page tab that can be opened), which is synonymous with run without toolCallId in the projection. */
  toolCallId?: string;
  /** Only with run support can there be status words; downgrade lines do not. */
  status?: "pending" | "running";
  nodesSettled?: number;
  nodesTotal?: number;
  /**
   * The site table (declaration order) is the same derivation (shared `deriveSessionWorkflowPhases`) as the current site and the sidebar run line.
   * Same cluster as `status`: only available with run support; not available for downgrade lines. Empty array = script has no declaration phase.
   */
  phases?: SessionWorkflowPhaseSummary[];
  currentPhase?: string;
  /**
   * Display name. **`title ≡ workId` is "unnamed"**, and the rendering layer is changed to i18n accordingly. The name is: core.
   * The `workflowTaskSubject` chain finally falls to taskId (≡ runId ≡ workId), and the projection is not empty
   * Description is copied into title exactly - so "title exactly equals id" is the only reliable signal that it is not named.
   * The model does not perform this replacement (i18n does not belong to the model layer), and only ensures that the title is exposed as it is.
   */
  title?: string;
  startedAt?: number;
  /** Control handle for the stop button; only appears when the work is still running (there is nothing to cancel in the completed work). */
  workId?: string;
  cancellable?: boolean;
}

/**
 * The intention of "opening the details page of which run". The session and workspace identities are completed by the host, and the panel is not scope-aware.
 * (The same handler as the tool card, there is no second opening path).
 *
 * The component layer obtains the open intent type from the model and has no reverse dependency.
 */
export interface ConversationStatusPanelWorkflowRunTarget {
  runId: string;
  toolCallId: string;
  workflowName?: string;
}

/**
 * Panel Row → Open Intent. No `toolCallId` means null (no detail page tab can be opened). The name is only included if it is true:
 * `title ≡ runId` is the outline of the unnamed run (the workflowTaskSubject of the core falls into taskId), and the runId
 * Frozen tabs are worse than generic aliases. Panel rows use this conversion.
 */
export function workflowRunOpenTarget(
  run: ConversationStatusPanelWorkflowRun,
): ConversationStatusPanelWorkflowRunTarget | null {
  if (!run.toolCallId) return null;
  return {
    runId: run.runId,
    toolCallId: run.toolCallId,
    ...(run.title && run.title !== run.runId ? { workflowName: run.title } : {}),
  };
}

export interface ConversationStatusPanelModel {
  hasContent: boolean;
  git: ConversationStatusPanelGitModel | null;
  goal: GoalState | null;
  plan: ConversationStatusPanelPlanModel | null;
  runningBashWorks: BackgroundWorkSummary[];
  runningSubagentWorks: ConversationStatusPanelRunningSubagent[];
  runningWorkflowRuns: ConversationStatusPanelWorkflowRun[];
}

export interface BuildConversationStatusPanelModelInput {
  isOfficeMode?: boolean;
  gitSummary?: GitRepositorySummary | null;
  gitDirtyFileCount?: number;
  gitWorktreeChangeSummary?: { added: number; removed: number } | null;
  goal?: GoalState | null;
  plan?: PlanState | null;
  backgroundWorks?: readonly BackgroundWorkSummary[];
  runningSubagents?: readonly ConversationStatusPanelRunningSubagent[];
  workflowRuns?: readonly WorkflowRunState[];
}

function buildGitModel({
  gitSummary,
  gitDirtyFileCount = 0,
  gitWorktreeChangeSummary,
}: Pick<
  BuildConversationStatusPanelModelInput,
  "gitSummary" | "gitDirtyFileCount" | "gitWorktreeChangeSummary"
>): ConversationStatusPanelGitModel | null {
  if (!gitSummary?.isGitAvailable || !gitSummary.isRepository) {
    return null;
  }
  const added = gitWorktreeChangeSummary?.added ?? 0;
  const removed = gitWorktreeChangeSummary?.removed ?? 0;
  // Before v4, Git model was created as long as it was a Git repository, resulting in clean repo
  // Also hang up the status card in the upper right corner; the old ChatView only displays Git Tools when there are row-level changes in the worktree.
  if (added + removed <= 0) {
    return null;
  }
  const isClean =
    !gitSummary.isDirty &&
    gitDirtyFileCount === 0 &&
    added === 0 &&
    removed === 0 &&
    gitSummary.ahead === 0;

  return {
    branchName: gitSummary.branchName,
    headRefType: gitSummary.headRefType,
    dirtyFileCount: gitDirtyFileCount,
    added,
    removed,
    ahead: gitSummary.ahead,
    behind: gitSummary.behind,
    isClean,
  };
}

function buildPlanModel(plan: PlanState | null | undefined) {
  if (!plan || plan.items.length === 0) {
    return null;
  }
  const completed = plan.items.filter((item) => item.status === "completed");
  return {
    items: plan.items,
    // Regrouping by status will cause the Todo to jump from its original position to the end of the list when it is completed, destroying TodoWrite
    // The authoritative order of snapshots. The original array is completely retained here, and only the renderer is responsible for scrolling and state styles.
    displayItems: plan.items,
    completedCount: completed.length,
    waitingCount: plan.items.length - completed.length,
    totalCount: plan.items.length,
  };
}

/**
 * Workflows partition: Activity run and workflow background tasks are connected according to **workId ≡ runId**.
 *
 * This equation is not a guess, it is an existing fact written on the schema (`backgroundWorkSummarySchema`
 * kind annotation is the same as the "workflow" annotation of `backgroundResultOriginMetaSchema`); so the join uses the primary key
 * Directly matching, no need for the Agent to perform the disambiguation of "repeated identities would rather not be displayed".
 *
 * Both sides can be absent unilaterally, and the processing of absence is clustered according to **field meaning** instead of one-size-fits-all according to the status of work:
 * - `title` / `startedAt` is static metadata, and work will take it regardless of status. work goes to resultPending
 *   If you throw them away together, the line that is still running will flash to i18n and lose its duration - a purely visual glitch.
 * - `workId` / `cancellable` is the prerequisite of Stop, **only given when the work is still running**: completed work
 *   There is nothing to cancel, leaving the button is just a Stop that does not respond when clicked.
 * - run yes, work no: still a line (status word and step number are the fact of projecting itself), but there is no title/duration/Stop.
 * - Work Yes, Run No: This indicates that the CLI is too old to issue the `workflowRuns` projection key. Downgrade to only title/duration/Stop
 *   A line, ** appended after the line supported by run ** - it has no place in the startup sequence, and inserting it in the middle is equivalent to fabricating the sequence.
 *   The whole reason for this caveat is: **cancel entry is not allowed to disappear under any deflection**; therefore, the downgrade line only accepts running
 *   The work - the line that has neither run nor work and has ended does not have anything operable, indicating that it is a dead line.
 */
function buildRunningWorkflowRuns(
  runs: readonly WorkflowRunState[] | undefined,
  workflowWorkByWorkId: ReadonlyMap<string, BackgroundWorkSummary>,
): ConversationStatusPanelWorkflowRun[] {
  const rows: ConversationStatusPanelWorkflowRun[] = [];
  const joinedWorkIds = new Set<string>();
  for (const run of runs ?? []) {
    // pending is also an active state: the run has started, but the first node has not been distributed yet. Hiding it is equivalent to letting the user
    // I see a blank window between "the workflow started" and "the panel appears".
    if (run.status !== "pending" && run.status !== "running") continue;
    const work = workflowWorkByWorkId.get(run.runId);
    if (work) joinedWorkIds.add(run.runId);
    // Counting has the same origin as the chat compact card (the only implementation is workflowRunStepCounts in @pixcode/shared: inside the table + outside the table).
    const steps = workflowRunStepCounts(run);
    rows.push({
      runId: run.runId,
      ...(run.toolCallId ? { toolCallId: run.toolCallId } : {}),
      status: run.status,
      nodesSettled: steps.settled,
      nodesTotal: steps.total,
      phases: deriveSessionWorkflowPhases(run),
      ...(run.currentPhase === undefined ? {} : { currentPhase: run.currentPhase }),
      ...(work ? { title: work.title, startedAt: work.startedAt } : {}),
      ...(work?.status === "running"
        ? {
            workId: work.workId,
            // The default is to stop, which is the same as Agent line `!== false`: being able to stop without giving a button is worse than the other way around.
            cancellable: work.cancellable !== false,
          }
        : {}),
    });
  }
  // Order = projection runs Order = startup order, models are not sorted; reordering causes panel rows to jump each time the projection is updated.
  for (const [workId, work] of workflowWorkByWorkId) {
    if (joinedWorkIds.has(workId) || work.status !== "running") continue;
    rows.push({
      runId: workId,
      workId,
      title: work.title,
      startedAt: work.startedAt,
      cancellable: work.cancellable !== false,
    });
  }
  return rows;
}

export function buildConversationStatusPanelModel(
  input: BuildConversationStatusPanelModelInput,
): ConversationStatusPanelModel {
  const git = input.isOfficeMode ? null : buildGitModel(input);
  const goal = input.goal ?? null;
  const plan = buildPlanModel(input.plan);
  const runningBashWorks: BackgroundWorkSummary[] = [];
  const workflowWorkByWorkId = new Map<string, BackgroundWorkSummary>();
  for (const work of input.backgroundWorks ?? []) {
    if (work.kind === "workflow") {
      // "workflow" (workflow run) was once listed under Terminals with bash, which was a recorded error that preserved the stop entry;
      // Now it has its own Workflows partition, so just enter the workflow join table by workId ≡ runId.
      // Staying in runningBashWorks means letting the same run appear once in both partitions.
      //
      // This branch is closed before the running gate: the title and start time are still valid for the completed work (see
      // The clustering description of buildRunningWorkflowRuns), the judgment of status is left there to be done by field. workId is
      // If the primary key is repeated, the upstream is damaged and no disambiguation is performed.
      workflowWorkByWorkId.set(work.workId, work);
      continue;
    }
    if (work.status !== "running") continue;
    if (work.kind === "bash") {
      runningBashWorks.push(work);
    }
  }
  // The child agent's Stop eligibility is given explicitly by the running projection; old backgroundWorks may be lagging or missing lines,
  // Using childSessionId to connect will mistakenly hook the handle of another task to the directory line.
  const runningSubagentWorks = [...(input.runningSubagents ?? [])];

  const runningWorkflowRuns = buildRunningWorkflowRuns(input.workflowRuns, workflowWorkByWorkId);

  return {
    git,
    goal,
    plan,
    runningBashWorks,
    runningSubagentWorks,
    runningWorkflowRuns,
    hasContent: Boolean(
      git ||
      goal ||
      plan ||
      runningBashWorks.length > 0 ||
      runningSubagentWorks.length > 0 ||
      runningWorkflowRuns.length > 0,
    ),
  };
}
