// ============================================================
// workflowRuns: the real-time running state schema of dwf engine run (the workflowRuns key of snapshot.ts)
// ============================================================
// Detached from snapshot.ts: this vocabulary is self-contained (run / actor / node / usage / limits),
// Detach snapshot.ts to return it to the max-lines limit (same precedent as workspace-hook-review.ts).

import { z } from "zod";

import { workflowRunArtifactSummarySchema } from "./workflow-artifacts.js";

// ── workflowRuns: the real-time running state of dwf engine run──
// The same pattern as subagents: the running state belongs to the conversation's authoritative projection, not the renderer's query cache.
// An engine RunEvent → A session event → The key level here is completely replaced, so there is no dual clock of "event + check RPC".
export const WORKFLOW_RUNS_LIMITS = {
  /** Several recent runs; if exceeded, the oldest ones will be eliminated. */
  maxRuns: 8,
  /**
   * Actors and nodes are in the same world. Each node belongs to an actor, so the bounds of nodes already implies actor
   * order of magnitude; pushing actors lower (was 32) would just make a normal 50-way fan-out in the inspector
   * Silently, 18 subagents are lost, and the node table, engine, and graph layers can all be installed.
   *
   * 2026-09-20 From 256 to 1024: The original reason for that boundary is "the status key press event is retransmitted as a whole, unbounded is O(N²)
   * Bytes", and after the implementation of key-level increment (workflow-runs-delta.ts), only the change amount is sent to each event, that reason is gone.
   * The remaining two reasons are still there, and neither need 256 be so tight: to block "crazy script `agent()` in the loop",
   * And let there be an upper bound on the number of bytes in a single run. **Totals across runs** are also managed by {@link maxTotalEntries}.
   * It's still not a subagent cap in the product sense.
   */
  maxActors: 1_024,
  maxNodes: 1_024,
  /**
   * Entry budget for the entire state key: sum of `nodes.length + actors.length` for all runs.
   *
   * The limit of a single run multiplied by {@link maxRuns} is 16384, which is ~2.5 MB based on 150 bytes per block ——
   * Not far from the 16 MiB limit for snapshots, which are serialized in their entirety. The budget pushes the worst-case scenario back to ~1 MB,
   * The price is that the **oldest final state run** will leave early (its complete facts are still in the journal, and the details page can still be found).
   * Reduction only eliminates the final run when the budget is exceeded, never touching the running run, and never touching the one to which the event belongs.
   */
  maxTotalEntries: 6_144,
  /**
   * The **display** budget of the Results area of ​​the details page is deliberately much smaller than the engine's run-level report upper limit (`REPORT_CAPS.maxItemsPerRun`):
   * The boundary on the agreement line is the display budget, and the boundary on the engine is the contract. The two do not have to be equal. Entries beyond this limit are still
   * In the journal (`dwf_node.kind = "report"`), this high-frequency status key is just not entered.
   */
  maxReports: 64,
  maxReportPreviewLength: 2_048,
  maxResultPreviewLength: 2_048,
  maxErrorLength: 2_048,
  /**
   * The number of upgrade issues parked at the same time. The true upper bound on the engine side is
   * 3 per-ask × number of in-fly ask (maxConcurrency), 32, so it is enough under any real caps;
   * It's also a line of defense - a crazy script shouldn't blow up a high-frequency status button.
   */
  maxPendingQuestions: 32,
  /** Display upper bound for questions and additional explanations. Same value as the event payload's string bounds (2048), so the normal path is never truncated. */
  maxQuestionLength: 2_048,
  /** The upper bound of the provider key (`${providerId}/${modelId}`) of the concurrent bucket. */
  maxConcurrencyKeyLength: 256,
  /**
   * The online upper bound of the subagent model string (`providerId/modelId`, which can be suffixed with `$reasoningLevel`). with concurrent buckets
   * Provider key has the same value: both are identification strings of the same family, but this one may have an additional inference file suffix.
   */
  maxSubagentModelLength: 256,
  /**
   * Online upper bound of actor `sessionId`. The session id is a cast or read identifier, not display text: an out-of-bounds value
   * Drop the entire session rather than truncate it - a shortened session id points to another (or non-existent) session.
   */
  maxSessionIdLength: 256,
  /**
   * An upper bound on `run.concurrencyCeiling` (default concurrency D). D According to `max(4, min(16, cores − 2))`, this boundary only blocks the load
   * (If the reducer reads a value outside the bounds, it will be treated as unreadable and the known value will be used).
   */
  maxConcurrencyCeiling: 1_024,
  /**
   * The upper bound on the subagent display name (actor.name is the same as pendingQuestion.actorName). name is script author
   * Any string written (`agent("reader-" + paths.join("+"))`), the reducer must be cut according to this boundary before going online:
   * Once, because of a 131-word name, every frame after the parent session was rejected by the rendering side, and the subscription was permanently invalidated.
   */
  maxActorNameLength: 128,
  /**
   * The number of user interface products. with engine side
   * `ARTIFACT_CAPS.maxArtifactsPerRun` **Same value**, the reason is the same as maxReports' "display budget <
   * "Engine Contract" is on the contrary: the product's engine limit is originally 32, and lowering the display limit will only allow one to run above the upper limit.
   * The script silently drops a few cards from the side panel, which are the entire reason for this feature's existence.
   */
  maxArtifacts: 32,
  /**
   * The number of stages entered. with display
   * The same value as `CREATE_WORKFLOW_GRAPH_MAX_PHASES` of the load: stages that cannot be drawn on the timeline do not need to be recorded in the projection.
   */
  maxPhases: 32,
  /** The online upper bound of the stage name, which is the same as the `CREATE_WORKFLOW_GRAPH_MAX_NAME_CHARS` of display (the UI associates both sides by name). */
  maxPhaseNameLength: 128,
  /**
   * The number of blank lines remembered by a run (docs/dynamic-workflow/presentation.md "Holes on the timeline"). with display
   * The `holes` of the load are in the same realm: the blank spaces that cannot be drawn on the timeline do not need to be recorded in the projection. A blank space is a stage, so it is natural
   * No more than `maxPhases`.
   */
  maxHoles: 32,
  /** The online upper bound of the blank type original text (`Plan`) has the same value as the field of the same name in display. */
  maxHoleTypeLength: 128,
  /** The upper limit of the blank prompt in the run state (the side panel waiting body must draw it); if it is too long, it will be cut off to 499 words and add `…`. */
  maxHolePromptLength: 500,
  /**
   * An upper bound on the **task summary** of an ask (`node-queued`'s `instructionsHead`). with engine side
   * `INSTRUCTIONS_HEAD_MAX_CHARS` Same value: The other end has been cut according to this boundary, and this is the second gate on the line.
   * 240 is the length required to "see at a glance what this subagent is sent to do" - any longer is to transfer the full text of the instruction on the protocol line.
   * The full text of the instruction can be found in two places: journal and subagent transcription.
   */
  maxInstructionsHeadLength: 240,
  /** The upper bound of the tool name of the most recent tool call (same magnitude as the actor/node's siteId, the tool name is an identifier not a text). */
  maxLastToolNameLength: 64,
  /**
   * The **target** upper bound of the most recent tool call (file path, command header). with engine side
   * `LAST_TOOL_TARGET_MAX_CHARS` Same value. This boundary is also a security boundary: it can only place a path or command header,
   * There is no room for the full text of the parameter or the contents of the file - the latter two should never appear on this high-frequency status key.
   */
  maxLastToolTargetLength: 120,
} as const;

/**
 * The actors / nodes world that **old consumers** (the generation without the `workflowRunDeltas` capability) compiles into.
 *
 * ⚠ These two numbers can never be changed: they are not our bounds, they are the check bounds in other people's binary systems. Out-of-bounds loads will not be
 * Strip a key - it will cause the entire `state.updated` patch to fail to parse, the entire frame to be lost, and that subscription to be silent from now on
 * (The `fault.subscription.recoveryFailed` on 2026-09-04 was in this shape). So to such subscribers
 * `clampWorkflowRunsForLegacy` must be passed before sending the frame.
 *
 * The "first 256 items" are not taken casually: when the old reduction reaches the boundary, it **rejects the new**, and what it produces happens to be the earliest 256 items.
 */
export const WORKFLOW_RUNS_LEGACY_LIMITS = {
  maxActors: 256,
  maxNodes: 256,
} as const;

/**
 * A phase that has been entered by control flow (`phase("…")` tag; docs/dynamic-workflow/presentation.md
 * 2026-09-05). `name` is the author's original word (the timeline is associated with the `phases[].name` of the display); `rounds` is the entry
 * Number of times - monotonic (reducer takes max), so resume replay prefix will not double it.
 */
export const workflowRunPhaseSchema = z.object({
  name: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxPhaseNameLength),
  rounds: z.number().int().positive(),
});
export type WorkflowRunPhase = z.infer<typeof workflowRunPhaseSchema>;

/**
 * How much the world spent on a certain **birth stage** (docs/dynamic-workflow/presentation.md "Reduction").
 *
 * Two counters (`nodesUnlisted` / `nodesUnlistedSettled` of {@link workflowRunUsageSchema}) tell the story
 * How many runs are missing in total for a run, I can’t tell which station is missing - and the reading surface is drawn by station: a station’s roster, counting ring and
 * "N more" must add back the off-table entries in its own grid, otherwise the wide fan-out site will be displayed as a small number.
 *
 * `phaseName` is absent = the cell with no phase (born before any `phase()` tag, or not stamped by the old CLI). `actors` is
 * The number of subagents that are not on the actor table at this stage (rejected, eliminated, and removed according to orphan rules are all counted),
 * `actorsSettled` is one that is known to have ended, `actorsFailed` is one that failed, `settled` is recorded in this cell
 * The number of settled nodes outside the table. `actors` can be added or subtracted: an eliminated subagent will be returned to the list the next time it is dispatched.
 * The optional subkey with a zero value is absent, and the four grids with all zeros are completely absent (the same as the other "absent if none" in this document).
 */
export const workflowRunUnlistedPhaseSchema = z.object({
  phaseName: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxPhaseNameLength).optional(),
  actors: z.number().int().nonnegative(),
  actorsSettled: z.number().int().nonnegative().optional(),
  actorsFailed: z.number().int().nonnegative().optional(),
  settled: z.number().int().nonnegative(),
});
export type WorkflowRunUnlistedPhase = z.infer<typeof workflowRunUnlistedPhaseSchema>;

/**
 * Run-level usage: observation plane, not control plane (docs/dynamic-workflow/authoring.md). `spentTokens` is taken directly
 * The total spent amount carried by the engine `usage-updated` event (written in the same synchronization step as `dwf_run.spent_tokens`,
 * The two are always equal); `nodesUsed` is the number of nodes dispatched by this run, counted by node events——
 * There is no upper limit that can be used to back-calculate, and there is no need for it.
 */
export const workflowRunUsageSchema = z.object({
  spentTokens: z.number().int().nonnegative(),
  nodesUsed: z.number().int().nonnegative(),
  /**
   * The number of instances that hit {@link WORKFLOW_RUNS_LIMITS.maxNodes} and were **rejected**, and the number of settled items among them
   * (docs/dynamic-workflow/presentation.md). `truncated` can only say "something didn't come in", but cannot say
   * How many - so a 3000-way fan-out run will be displayed as "1024 steps" on the reading page, which is a lie.
   *
   * Both items are **added** counts (rejected instances are not in the table at all, and there is no identity to remove), so the reduction is only in the event
   * **Only when they are raised above the water level**, the retransmission event at the end of the queue will not push them higher and higher. `run-started` along with the entire usage
   * Clear: Resume will resend the script prefix. Not clearing is equivalent to adding the number of steps in the two lives together. At zero time the entire key is absent.
   */
  nodesUnlisted: z.number().int().nonnegative().optional(),
  nodesUnlistedSettled: z.number().int().nonnegative().optional(),
});
export type WorkflowRunUsage = z.infer<typeof workflowRunUsageSchema>;

/**
 * An actor instance. `status` is a **derived** tristate:
 * The engine's Boundary C does not emit any actor life cycle events except `actor-created`, so the status changes from the actor's
 * The final state of the node and run is deduced——
 *   - `running`: There are nodes in executing / repairing / nudged (the model request has been issued and is running);
 *   - `waiting`: There is a live node (queued / dispatched / waiting: not dispatched yet, waiting for a slot or retreating),
 *     ** or ** There is no node yet and the run is not finalized (it has been built but has not been asked yet);
 *   - `completed`: the rest (all nodes have been settled, or the run has finalized).
 * There is no observable actor-level failed: a certain ask failure is still "its work is done", and the result is on the node.
 *
 * `sessionId` is the session holding the transcription of this subagent** (transcript drills down to read it directly,
 * docs/dynamic-workflow/presentation.md "Subagent transcripts"). Usually run service press
 * `(runId, actorRef)` This run session for deterministic casting; a revised run All answers so far come from imports
 * The hit subagent does not have its own session (the hit does not create a session). At this time, it is the session that was read in the predecessor, and is settled by the cache.
 * `sourceSessionId` brings the session of this run after the first live distribution (the seed has been copied into the prefix).
 */
export const workflowRunActorSchema = z.object({
  siteId: z.string().min(1).max(64),
  ordinal: z.number().int().nonnegative(),
  name: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxActorNameLength).optional(),
  sessionId: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxSessionIdLength).optional(),
  status: z.enum(["waiting", "running", "completed"]),
  /**
   * The phase in which this instance is born: the moment its ordinal is cast, the `phase("…")` tagname in which control flow occurs. UI by **name** with `phases[].name`
   * Relevance - The name is the only vocabulary shared by the engine and analyzer, so the bounds are the same as `maxPhaseNameLength`.
   *
   * Absence has two ways of reading, and consumers must recognize it: born before any mark (the script does not write `phase()`, or writes it after),
   * Or the event is generated by an old CLI without this key.
   */
  phaseName: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxPhaseNameLength).optional(),
  /**
   * The model of this subagent: persona. When the model is named, the host parses the specification string according to the binding table of this run.
   * `providerId/modelId[$level]` (docs/dynamic-workflow/presentation.md "Reduction"). Absent means it runs on
   * On the subagent model of run (or the event is generated by the old CLI without this key). Same scope as `subagentModel`.
   */
  model: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxSubagentModelLength).optional(),
});
export type WorkflowRunActor = z.infer<typeof workflowRunActorSchema>;

/**
 * The most recent tool call in an ask (carried by `node-progress`). `name` is the tool name; `target` is a
 * Targets that are short enough to be used as tags - paths to file tools, Bash command headers, and are absent when they cannot be read.
 *
 * **Deliberately only have these two keys**: The full text of parameters and file content do not enter this high-frequency status key (one is sent for each parsed round),
 * They are in the journal and subagent transcripts. The bounds of `target` are thus both the display budget and the guard of that constraint.
 */
export const workflowRunNodeLastToolSchema = z.object({
  name: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxLastToolNameLength),
  target: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxLastToolTargetLength).optional(),
});
export type WorkflowRunNodeLastTool = z.infer<typeof workflowRunNodeLastToolSchema>;

/**
 * A node(ask/world-read) instance. `phase` is the node event actually emitted by the engine:
 *   queued → dispatched → executing ⇄ waiting → (repairing | nudged) → settled.
 * `executing` / `waiting` Observations from driver:
 * `node-executing` = The ask model request has actually been issued; `node-waiting` = It is waiting for a process-level slot or backing off.
 * `dispatched` is therefore a short-lived phase of "the session is ready and the first request has not yet been admitted". In reading terms, it is classified as "waiting" together with queued / waiting.
 *
 * `kind` can be defaulted: if the completion of resume hits a short circuit, send `node-settled` directly (ask goes through scheduler.ts
 * releaseCachedAsk/tryImportedSettle, world-read takes engine-world.ts replay and import hits),
 * Not `node-queued`, but kind is only carried on queued.
 */
export const workflowRunNodeSchema = z.object({
  siteId: z.string().min(1).max(64),
  ordinal: z.number().int().nonnegative(),
  kind: z.enum(["ask", "world-read"]).optional(),
  phase: z.enum(["queued", "dispatched", "executing", "waiting", "repairing", "nudged", "settled"]),
  outcome: z.enum(["ok", "failed", "cancelled"]).optional(),
  cached: z.boolean().optional(),
  /** The site id of the actor to which this node belongs (world-read has no actor). */
  actorSiteId: z.string().min(1).max(64).optional(),
  actorOrdinal: z.number().int().nonnegative().optional(),
  /**
   * At what stage was this instance **born**?
   * The semantics are verbatim the same as the key of the same name in {@link workflowRunActorSchema}: ordinal at the moment it was cast
   * `phase("…")` tag name, UI associated by name with `phases[].name`; absent = born before any tag, or old CLI.
   *
   * ⚠ Not the same thing as `phase` above: `phase` is the life cycle phase of the node (queued / executing /
   * settled...), `phaseName` is the script phase coordinate. The field is deliberately not called `phase` so as not to mix the two concepts.
   *
   * The engine only stamps on **birth events** (`node-queued`, and emitted directly when replay hits
   * `node-settled { cached: true }`); the rest `node-*` are not carried and are carried forward by the reducer.
   */
  phaseName: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxPhaseNameLength).optional(),
  /**
   * The **task** of this ask: the first 240 words of `instructions` written by the author, arrived with `node-queued`. Read it and answer "What is this sub-agent sent to do?"——
   * The phase can only tell "running", but not what it is running about.
   *
   * It is the head of the **author's original text**, excluding the endnotes added later by the engine (those are runtime scaffolding, not tasks).
   * There are two ways of reading the absence, both of which are recognized by consumers: the world-read node (without the command), or the old CLI/old journal without this key.
   */
  instructionsHead: z
    .string()
    .min(1)
    .max(WORKFLOW_RUNS_LIMITS.maxInstructionsHeadLength)
    .optional(),
  /**
   * This time ask reaches the parsed round (starting from 1, the nudge round is included), and the cumulative number of tool calls and the latest
   * Tool calls - arrived with `node-progress`, one for each parsed round.
   *
   * The three together answer "Is it moving?": A question stuck in `executing` for ten minutes can only be distinguished by these few readings
   * "Doing a long job" and "already dead". **All three keys are missing on the old journal without `node-progress`**,
   * The reader must show absence as "don't know", rather than showing it as 0 - 0 is the fact that "not a single tool has been adjusted."
   *
   * The reduction is **latest overwrite** rather than taking max (as opposed to `phases[].rounds`): the same instance is replaced in resume
   * When the queue is re-queued, it is a new ask, and the rounds are re-counted from 1. Taking max will freeze the readings of the previous life here.
   */
  turn: z.number().int().positive().optional(),
  toolCalls: z.number().int().nonnegative().optional(),
  lastTool: workflowRunNodeLastToolSchema.optional(),
});
export type WorkflowRunNode = z.infer<typeof workflowRunNodeSchema>;

/**
 * Concurrency status of this run. Two boundaries,
 * The actual concurrency is the smaller of the two:
 *
 * - `cap`: The current status of the **shared** gate of the provider key where this run is located (the manager buckets by key and fan out by run,
 *   Moved with `concurrency-changed`).
 * - `ceiling`: Default concurrency D (the online key name is earlier than "default concurrency", the old end is still reading it, so it is retained). It is a reference line, not an upper limit:
 *   The shared cap can automatically grow to 2D, and the user can also adjust this run to be above D. Get it when `run.concurrencyCeiling` is known
 *   It; only the old CLI (without issuing D) returns "the largest `previous` / `next` seen".
 * - `limit`: This run's own limit (`max_concurrency` of `CreateWorkflow` / `AmendWorkflow`
 *   falls to `caps.maxConcurrency`), arrives with `run-started`, and moves with `run-caps-changed` when retune in place.
 *   **Only present when ≠ D** (anything above or below counts): The run on default is exactly the same as before, without a single more key.
 * - `cooldownMs`: The duration of current limiting with Retry-After to freeze new distribution, **relative amount** (same reason as `retryInMs`);
 *   `idle_reset` and the run final state clear it.
 *
 * For UI reading rules, see workflowRunConcurrencyView (docs/dynamic-workflow/concurrency.md "What the user sees").
 */
export const workflowRunConcurrencySchema = z.object({
  key: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxConcurrencyKeyLength).optional(),
  cap: z.number().int().positive(),
  ceiling: z.number().int().positive(),
  limit: z.number().int().positive().optional(),
  cooldownMs: z.number().int().nonnegative().optional(),
});
export type WorkflowRunConcurrency = z.infer<typeof workflowRunConcurrencySchema>;

/**
 * The **progressive product** delivered by a script `report(item)` (a line in the Results area of ​​the details page).
 *
 * `report` is different from `log`: it has site identity, enters journal, and has its own `RunEvent`, so it enters
 * The event log enters the Results area and is also sent back to the model along with the completion notification; but it does not enter the cause and effect diagram (pure progress emission,
 * No sequence meaning), and `nodes[]`** will not be entered - the workflow of reporting frequently should not appear to have an artificially high number of steps.
 *
 * `siteId × ordinal` is the identity (the key of the journal), and is also the deduplication key of the reduction: when the script replays, each
 * `report` calls will be rerun, and the same instance must be on the same line instead of two lines.
 *
 * Save preview text instead of original value: serialization rules (string as is; rest pretty JSON) and run products
 * The path of the return is from the same source, and it is counted on the CLI side once, so the renderer does not need to copy a serialization contract; by the way
 * Let the invariant "all payloads on the protocol boundary are bounded" fall on a string upper bound.
 */
export const workflowRunReportSchema = z.object({
  siteId: z.string().min(1).max(64),
  ordinal: z.number().int().nonnegative(),
  preview: z.string().max(WORKFLOW_RUNS_LIMITS.maxReportPreviewLength),
  /**
   * The second actual parameter of `report(item, artifactId)`: which **preset dashboard** this item is fed to. Absent = not tagged, still only enters the Results area.
   *
   * Entries with labels still go into `reports`**: one channel has a set upper limit, and labels are just one more place to go, not a redirect.
   * The upper bound is the same as product id (64), because it is a product id.
   */
  artifactId: z.string().min(1).max(64).optional(),
});
export type WorkflowRunReport = z.infer<typeof workflowRunReportSchema>;

/**
 * A **parked** upgrade problem: an actor hits a true blockage
 * (Broken door, contradictory instructions, missing key facts), escalate the question to the main agent, and wait for the answer in your own ask.
 *
 * Identity is `qid` (globally unique, across runs), not site instance - upgrade **no** site identity: it does not write dwf_node
 * OK, does not occupy maxNodes, and is a slow tool call **inside** the ask round. So the deduplication key is qid and actor is just
 * a property. This is a different family from the three tables in nodes/actors/reports that are deduplicated by (siteId, ordinal).
 *
 * `actorSiteId` / `actorOrdinal` can therefore be defaulted (the form copies the pair of the same name of `WorkflowRunNode`): one
 * Records that cannot be asked who asked the question will still be displayed - the reason for the existence of this feature is to make the stuck question **visible**, in order to
 * An unreadable actor ref hides the entire problem, destroying its sole value. `actorName` is persona
 * Name, anonymous actor is absent (the event side deliberately does not synthesize a hidden label, and it is up to consumers to decide how to render "unnamed").
 *
 * **Pure memory, cleared with run final state**: The truth is that the deferred is parked in the CLI process. Once the process dies, those deferreds will be gone.
 * Therefore, "Who do you still owe an answer to?" is always false in the final state of run - by definition, there is no one listening in the final state of run.
 */
export const workflowRunPendingQuestionSchema = z.object({
  /** The only global problem id(formed like `dwfq-<runId fragment>-<seq>`). The master agent answers by pressing it. */
  qid: z.string().min(1).max(128),
  actorSiteId: z.string().min(1).max(64).optional(),
  actorOrdinal: z.number().int().nonnegative().optional(),
  actorName: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxActorNameLength).optional(),
  question: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxQuestionLength),
  context: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxQuestionLength).optional(),
  /**
   * Question time (epoch milliseconds), carried by events - this module is pure reduction, no clock is available.
   *
   * The event side is **required** (the driver is the only producer and takes the same `Date.now()` as the docked record). It is still optional here:
   * The journal on old development machines may replay events before askedAt. So on the rendering side, click "If there is, the waiting time will be displayed".
   * Absence is not a mistake.
   */
  askedAt: z.number().int().nonnegative().optional(),
});
export type WorkflowRunPendingQuestion = z.infer<typeof workflowRunPendingQuestionSchema>;

/**
 * A blank (docs/dynamic-workflow/authoring.md "Holes"; see docs/dynamic-workflow/presentation.md for projections
 * "Holes on the timeline"): a `hole<T>("name")` in the script parks that branch when the run reaches it and
 * waits for the main agent to fill in code through `FillWorkflowHole`. Identity is the **site id** (name key
 * `hole#<8 hex digits>`): one site can park several ordinals across loop iterations,
 * Only the latest one is left in the list - completion is done once per site, and all you have to say when reading the page is "This is left blank waiting/to be filled in".
 *
 * `state`: `waiting` = There is a deferred parked in the engine (actually in the CLI process, the same family as pendingQuestions, so the new
 * Strip it off in both the first and final states); `filled` = completion has been passed into run (the fact is in the `hole-filled` event of journal and is retained across lifetimes).
 * `type` is the original text of the type written by the author; it is absent when the payload does not carry it, and the reading interface returns the `holes[].type` of the display payload, which is taken according to the site id.
 * `since` is the arrival time (epoch milliseconds, carried by the event - this module has no clock), `filledAt` / `filledBy` arrives with `hole-filled`.
 */
export const workflowRunHoleSchema = z.object({
  siteId: z.string().min(1).max(64),
  ordinal: z.number().int().nonnegative(),
  name: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxPhaseNameLength),
  type: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxHoleTypeLength).optional(),
  /** The prompt received by the master agent (the `prompt` of the `hole-reached` payload) is truncated by {@link WORKFLOW_RUNS_LIMITS.maxHolePromptLength}. */
  prompt: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxHolePromptLength).optional(),
  state: z.enum(["waiting", "filled"]),
  since: z.number().int().nonnegative().optional(),
  filledAt: z.number().int().nonnegative().optional(),
  filledBy: z.string().min(1).max(128).optional(),
});
export type WorkflowRunHole = z.infer<typeof workflowRunHoleSchema>;

export const workflowRunSchema = z.object({
  runId: z.string().min(1).max(128),
  /** Initiate the CreateWorkflow tool call of this run (association key of tool card → details page). */
  toolCallId: z.string().min(1).max(128).optional(),
  status: z.enum(["pending", "running", "completed", "errored", "stopped"]),
  /** `status === "stopped"` is only present. */
  stopReason: z.enum(["user", "model", "provider", "interrupted", "superseded"]).optional(),
  /**
   * Both ends of the lineage: which run this run was revised from
   * (`resumedFrom` of the `run-started` payload), and which revision this run was stopped and replaced by (`run-settled` payload)
   * `supersededBy`, only appears with `stopReason: "superseded"`). Both are optional, for the same reason as `reports`:
   * Append fields to existing state keys. One less key when the old CLI didn't send them is degenerate, not the entire frame being dropped.
   */
  resumedFrom: z.string().min(1).max(128).optional(),
  supersededBy: z.string().min(1).max(128).optional(),
  usage: workflowRunUsageSchema,
  error: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxErrorLength).optional(),
  /**
   * Recoverable. **Be present for the truth**.
   *
   * Given by the CLI on the `run-settled` payload by pressing the same predicate of the resume gate (live is evaluated by toProgressPayload,
   * Cold playback is calculated by reseeding according to the journal row), and the reducer only transfers - the UI will never derive it by itself according to status + failureCode
   * (The two predicates will one day be inconsistent: the button is lit but the command is rejected). The reason for optional is the same as `reports`: there has been
   * Status key append field, the old CLI does not send it when one missing key is degraded, not the whole frame is lost.
   */
  resumable: z.literal(true).optional(),
  resultPreview: z.string().max(WORKFLOW_RUNS_LIMITS.maxResultPreviewLength).optional(),
  actors: z.array(workflowRunActorSchema).max(WORKFLOW_RUNS_LIMITS.maxActors),
  nodes: z.array(workflowRunNodeSchema).max(WORKFLOW_RUNS_LIMITS.maxNodes),
  /**
   * `report(item)` Hands over progressive artifacts, in report order. **When there are zero entries, the entire key is absent** (not an empty array):
   * Accordingly, the entire Results area is not rendered, instead of leaving an empty section for workflows that do not use `report`.
   *
   * Deliberately optional rather than required: this is appending a field to an existing state key, and the parsing error on the key is known
   * will not be stripped - it will cause the entire `state.updated` patch to fail and the entire frame to be dropped.
   * Required means that any old CLI that does not send reports will trigger that file; optional makes it degenerate into "one less key".
   */
  reports: z.array(workflowRunReportSchema).max(WORKFLOW_RUNS_LIMITS.maxReports).optional(),
  /**
   * Upgrade questions while parked are in the order in which they are asked. **When there are zero entries, the entire key is absent** (not an empty array), the same as `reports`
   * Convention: The entire sidebar area is not rendered based on this, rather than leaving an empty section for a run that no one asks questions about.
   *
   * "Zero" is the **normal** for this key, and it goes back and forth: the question disappears from the list as soon as it is answered, and the last one is answered.
   * Returned absent again. Therefore, consumers cannot assume that "having seen this key once" means that it will always be there.
   *
   * The second reason for optional is the same as `reports`: it is appending a field to an existing state key, and the
   * Parsing errors will not be stripped - required will cause any old CLI that doesn't send this field to drop the entire frame.
   */
  pendingQuestions: z
    .array(workflowRunPendingQuestionSchema)
    .max(WORKFLOW_RUNS_LIMITS.maxPendingQuestions)
    .optional(),
  /**
   * and discover the status (see {@link workflowRunConcurrencySchema}). Received `concurrency-changed` (shared bucket has been moved),
   * Or `run-started` / `run-caps-changed` brings a ≠ default concurrency `limit` (the user defines the limit for this run)
   * Be present. If run does not have both, it will always run on the default value, so there is nothing to say.
   * The reason for optional is the same as `reports` / `pendingQuestions`.
   */
  concurrency: workflowRunConcurrencySchema.optional(),
  /**
   * Default concurrency D (`concurrencyCeiling` of `run-started` payload, the process fact spelled in when the CLI casts the payload; the key name is earlier than
   * The concept of "default concurrency" is reserved for compatibility with the old end). It is a starting point, not an upper limit. Unlike `concurrency`, it only needs to be read
   * Just in **, regardless of whether this run has its own boundary - the "Configuration" pop-up layer writes "Default N" according to it, and the judgment is "equal to default = no own boundary"
   * (docs/dynamic-workflow/concurrency.md "Protocol state"). The reason for optional is the same as `concurrency`:
   * The old CLI does not work, and one missing key is a degradation.
   */
  concurrencyCeiling: z
    .number()
    .int()
    .positive()
    .max(WORKFLOW_RUNS_LIMITS.maxConcurrencyCeiling)
    .optional(),
  /**
   * Which model does the **subagent** of this run run on (`subagent_model` of `CreateWorkflow` / `AmendWorkflow`
   * Falling into the `subagentModel` of the payload), the specification string `providerId/modelId` can be suffixed with `$reasoningLevel`.
   * Arrives with `run-started`, the entire run does not move - the same family as `concurrency.limit`: set by the user for this run
   * conditions, does not fluctuate with runtime.
   *
   * **Only present if the user has specified a model for this run**: In unspecified runs, the subagent follows the session model, and there is nothing to say.
   * The master agent stays on the session model anyway, so this key only talks about the subagent's side.
   * The reason for optional is literally the same as `reports` / `concurrency`: to append a field to an existing state key, when the old CLI doesn't send it
   * One missing key is degradation, not an entire frame being lost.
   */
  subagentModel: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxSubagentModelLength).optional(),
  /**
   * The **user interface products** released by this run are in order of first appearance, and each item only carries the metadata of the **latest version**. **Parts when the entire key is absent** (not an empty array):
   * The Artifacts area of ​​the side panel is therefore not rendered - "nothing is absent" is the same as `reports` / `pendingQuestions`.
   *
   * The second reason for optional is literally the same as `reports`, and it's the one that really matters here: it's to go to an existing
   * Append fields on status keys**, while parsing errors on known keys are not stripped - required will make any old CLI that doesn't issue a product
   * Entire frames are dropped. One missing key is a degradation, not a bug.
   *
   * ⚠ Terminology: The artifact here is the output of the script published to the user, not the one behind `resultPreview`
   * "Script top-level return value" (also called artifact inside the engine). See the header of workflow-artifacts.ts.
   */
  artifacts: z
    .array(workflowRunArtifactSummarySchema)
    .max(WORKFLOW_RUNS_LIMITS.maxArtifacts)
    .optional(),
  /**
   * The stages that have been entered are in the order of first entry.
   * **The entire key is absent when there are zero entries**; the reason for optional is verbatim the same as `reports` (the old CLI does not send it, one less key is degenerate
   * not an error). The timeline is based on the site light it gives to zero members, and the running period "before the first ask is distributed" is added to all sites.
   */
  phases: z.array(workflowRunPhaseSchema).max(WORKFLOW_RUNS_LIMITS.maxPhases).optional(),
  /** The name of the phase the control flow last entered (the last `phase-entered`); absent if it has never entered any phase. */
  currentPhase: z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxPhaseNameLength).optional(),
  /**
   * Phase table declared by script, in declaration order (`run-launched.phaseNames`). Complementary to `phases` (entered): the sidebar mini-track draws the unreached stations ahead accordingly.
   * Entire key is absent when zero/old CLI/no tag script.
   */
  phaseNames: z
    .array(z.string().min(1).max(WORKFLOW_RUNS_LIMITS.maxPhaseNameLength))
    .max(WORKFLOW_RUNS_LIMITS.maxPhases)
    .optional(),
  /**
   * "run-launched.phaseAlongside" table (`run-launched.phaseAlongside`) with `phaseNames` **aligned by position**:
   * `phaseAlongside[i]` is the **subscript** of other phases that the strand is still running when entering `phaseNames[i]`, and the subscript falls in
   * `phaseNames` on this table. The sidebar mini track draws a double line segment between two parallel stations.
   *
   * Dependent on `phaseNames`: it must not be present when the latter is not present; it is also absent when no phase is parallel - absence is
   * "The track is a straight line." The reduction ensures that each index falls in the accepted table (workflow-runs-phases.ts).
   */
  phaseAlongside: z
    .array(z.array(z.number().int().nonnegative()).max(WORKFLOW_RUNS_LIMITS.maxPhases))
    .max(WORKFLOW_RUNS_LIMITS.maxPhases)
    .optional(),
  /**
   * Which stations in `phaseNames` are left blank** (subscript table, `run-launched.holes` / `hole-filled.holes`;
   * "The model" of "Holes on the timeline" in docs/dynamic-workflow/presentation.md). The sidebar only starts from `phaseNames`
   * When drawing a mini track, there is no display load to check, so this table is the only basis for it to draw the blank space into a dotted line light. The stop after completion
   * No longer left blank, the table will be replaced with a new one as it is `hole-filled`. Dependent on `phaseNames`: it must not be present if the latter is not present; none
   * Also absent.
   */
  phaseHoles: z
    .array(z.number().int().nonnegative())
    .max(WORKFLOW_RUNS_LIMITS.maxPhases)
    .optional(),
  /**
   * The blank space of this run (see {@link workflowRunHoleSchema}) is in the order of first arrival. **The entire key is absent when there are zero entries**, and
   * `pendingQuestions` Same rules. The reason for optional is literally the same as `reports`: to append a field to an existing state key, the old CLI does not send it
   * When one missing key is degraded, not the entire frame is lost.
   */
  holes: z.array(workflowRunHoleSchema).max(WORKFLOW_RUNS_LIMITS.maxHoles).optional(),
  /**
   * How much the world spends on each birth stage (see {@link workflowRunUnlistedPhaseSchema}). **When there is not a single square
   * The entire key is absent**. The table length is one more than `maxPhases`: that one is the "no phase", which shares the same table as the named phases.
   *
   * After the table is full, the ownership of the new stage is **discarded**, and the two run-level counters are still accurate - a site can lose one that it does not have in the first place.
   * Numbers, the total number of runs cannot be told lies.
   */
  unlistedByPhase: z
    .array(workflowRunUnlistedPhaseSchema)
    .max(WORKFLOW_RUNS_LIMITS.maxPhases + 1)
    .optional(),
  /**
   * actors/nodes/reports/pendingQuestions/artifacts/phases is set after reaching the upper limit;
   * The original facts remain in the journal. Elimination (to make room for live newcomers) is also set: the entry table of this run can no longer accommodate it.
   * own fact, and `run-started` is based on this bit to decide whether the new life should be restarted from the empty list.
   */
  truncated: z.boolean().optional(),
  /** The journal sequence of the last reduced event; elevation is the trigger condition for event log retrieval. */
  lastEventSequence: z.number().int().nonnegative(),
});
export type WorkflowRunState = z.infer<typeof workflowRunSchema>;

export const workflowRunsStateSchema = z.object({
  revision: z.number().int().nonnegative(),
  runs: z.array(workflowRunSchema).max(WORKFLOW_RUNS_LIMITS.maxRuns),
});
export type WorkflowRunsState = z.infer<typeof workflowRunsStateSchema>;
