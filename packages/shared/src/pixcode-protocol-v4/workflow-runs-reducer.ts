// ============================================================
// Pure reduction of workflowRuns: a dwf progress event → new workflowRuns state
// ============================================================
// Cohabits with workflow-runs.ts (the state schema) because they are two halves of the same vocabulary: the schema says "what does the state look like",
// Here it is said "how does the event advance it one frame". Reduction must be implemented in a single way: if it is in bootstrap's v4 product-projection,
// And TUI also needs the same status——
// It is extracted to adhere to the **single clock** principle (workflow-runs.ts): projection and TUI mirroring are not allowed to be reduced to one copy each.
//
// This module is pure function: no Date.now, no randomness, no I/O. The **impure part** of the projection (identity gate,
// recordDynamicWorkflowRunProgress wiring, cold hydration classification, state.updated emission) stay in bootstrap.
//
// Dependency direction: contracts → shared. So the input event type is **structured definition** here, without import contracts
// DynamicWorkflowRunProgressPayload; the bootstrap side assigns the bounded payload of contracts to
// WorkflowRunProgressEnvelope, the assignment itself is a compile-time gate that prevents the shapes on both sides from drifting.
//
// Three **structural** facts from the engine Boundary C that are worth knowing before reading the code, otherwise the following points will be confusing:
//   1. The node phase is the event actually emitted by the engine: queued/dispatched/executing/waiting/repairing/nudged/settled.
//      `executing` / `waiting` are driver observations:
//      The model request is actually sent/waiting for process-level slots or backoff; the two switch back and forth after dispatched.
//   2. The completion of resume hits the short circuit** and sends node-settled** directly without going through node-queued (ask in scheduler.ts
//      releaseCachedAsk/tryImportedSettle, world-read replay and import hits in engine-world.ts).
//      The one for ask reissues the birth fact (kind / actor / actorSeq / instructionsHead), and the one for world-read does not.
//      The ones in earlier journals don't have it either - so node.kind and actor ref are defaultable and not missing.
//   3. Run-level usage (docs/dynamic-workflow/authoring.md): `usage-updated` directly carries the total amount of tokens spent;
//      `nodesUsed` is counted by the first phase transition of `node-dispatched` (replay of the same instance does not count twice),
//      There is no upper bound for back calculation, nor is it needed.

import {
  WORKFLOW_RUNS_LIMITS,
  type WorkflowRunNode,
  type WorkflowRunPendingQuestion,
  type WorkflowRunReport,
  type WorkflowRunState,
  type WorkflowRunsState,
} from "./workflow-runs.js";

import { serializeWorkflowArtifact } from "./workflow-artifact.js";
import { actorsWithTranscriptSession } from "./workflow-runs-actor-session.js";
import { withDerivedWorkflowActorStatuses } from "./workflow-runs-actor-status.js";
import {
  countTaggedReport,
  upsertBoundedByArtifactId,
  workflowArtifactSummary,
} from "./workflow-runs-artifacts.js";
import {
  countUnlistedInstance,
  discountUnlistedInstance,
  evictForEntryBudget,
} from "./workflow-runs-caps.js";
import {
  absorbRefusedActor,
  absorbRefusedSettledNode,
  admitsNewEntry,
  seatWorkflowNode,
  withRoomForActor,
  type WorkflowRunEntryLimits,
} from "./workflow-runs-eviction.js";
import {
  reduceConcurrencyChanged,
  reduceRunCapsChanged,
  withoutCooldown,
} from "./workflow-runs-concurrency.js";
import {
  boundedActorName,
  boundedPhaseName,
  nonEmptyString,
  workflowActorEntry,
  workflowInstanceRef,
} from "./workflow-runs-entries.js";
import { canonicalWorkflowRun, workflowRunUnchanged } from "./workflow-runs-delta.js";
import { readRunIdField, readWorkflowRunStopReason } from "./workflow-runs-lineage.js";
import { carryNodeProgress, reduceNodeProgress } from "./workflow-runs-node-progress.js";
import { reduceHoleFilled, reduceHoleReached, withoutWaitingHoles } from "./workflow-runs-holes.js";
import { reducePhaseEntered, reduceRunLaunched } from "./workflow-runs-phases.js";
import { reduceRunStarted } from "./workflow-runs-started.js";
import { upsertBoundedByInstance, upsertBoundedByQid } from "./workflow-runs-tables.js";

/**
 * node event → phase. Instead of using `eventType.slice("node-".length)` (the event name happens to be the phase name), use an explicit table instead
 * This is to allow readers to see all node events and which phase they fall into at a glance, so that adding events in the future will not depend on string slicing.
 */
const NODE_EVENT_PHASE: Readonly<Record<string, WorkflowRunNode["phase"]>> = {
  "node-queued": "queued",
  "node-dispatched": "dispatched",
  "node-executing": "executing",
  "node-waiting": "waiting",
  "node-repairing": "repairing",
  "node-nudged": "nudged",
  "node-settled": "settled",
};

/**
 * A **structured** input parameter for a workflow run progress event. Fields and contracts
 * `DynamicWorkflowRunProgressPayload` has the same shape, but everything here can be defaulted: this module does not do schema verification.
 * Instead, the incomplete input is processed according to "whatever can be reduced" (the absence of runId / eventType means the entire input is invalid).
 *
 * `actorSessionId` is a derived field that the run service hangs outside the payload.
 * (see toProgressPayload in dynamic-workflow-run-launch.ts): Deterministically cast actors
 * session id. It is not an observable fact of the engine, but without it the downstream would have to recreate a contract on its own.
 */
export interface WorkflowRunProgressEnvelope {
  runId?: string;
  toolCallId?: string;
  sequence?: number;
  eventType?: string;
  payload?: Record<string, unknown>;
  actorSessionId?: string;
}

/**
 * Reduce a progress event into a `workflowRuns` status key.
 *
 * Returning `null` means **no change in semantics**: invalid event (missing runId / eventType), or after the same event is replayed
 * The contents are byte-for-byte identical. Based on this, the caller decides not to send `state.updated` / not to refresh the UI——revision, so it only happens when there is
 * Raise on change (idempotent replay does not raise revision).
 *
 * The absence of `previous` is equivalent to the empty state `{ revision: 0, runs: [] }`. `limits` is an injection port reserved only for testing. The default is
 * {@link WORKFLOW_RUNS_LIMITS} (no second set of limits in production).
 */
export function reduceWorkflowRunsState(
  previous: WorkflowRunsState | undefined,
  envelope: WorkflowRunProgressEnvelope,
  limits: WorkflowRunEntryLimits = WORKFLOW_RUNS_LIMITS,
): WorkflowRunsState | null {
  const runId = envelope.runId;
  if (!runId || typeof envelope.eventType !== "string") return null;
  const sequence = typeof envelope.sequence === "number" ? envelope.sequence : 0;
  const payload = isPlainRecord(envelope.payload) ? envelope.payload : {};

  const prior: WorkflowRunsState = previous ?? { revision: 0, runs: [] };
  const existing = prior.runs.find((run) => run.runId === runId);
  const base: WorkflowRunState = existing ?? {
    runId,
    ...(envelope.toolCallId ? { toolCallId: envelope.toolCallId } : {}),
    status: "pending",
    usage: { spentTokens: 0, nodesUsed: 0 },
    actors: [],
    nodes: [],
    lastEventSequence: sequence,
  };

  // canonical key order (workflow-runs-delta.ts): reduction by `{...run, new key: v}` Advance, the new optional key appears so press
  // **Arrival order** is appended to the end, and the consumer side of the key-level increment does not have that history. Each side is rearranged in schema order.
  // `JSON.stringify(apply(prior, diff(prior, next))) === JSON.stringify(next)` is true byte by byte.
  const next = canonicalWorkflowRun(
    applyWorkflowRunEvent(base, envelope.eventType, payload, {
      ...(envelope.actorSessionId === undefined ? {} : { actorSessionId: envelope.actorSessionId }),
      ...(envelope.toolCallId === undefined ? {} : { toolCallId: envelope.toolCallId }),
      // Monotone: late/replayed events will not push the water level back.
      sequence: Math.max(base.lastEventSequence, sequence),
      // The counter of the rejected instance is **added**, and there is no identity to deduplicate, so only events that have exceeded the water level are recognized.
      // (See workflow-runs-caps.ts). The water level is the value before this event.
      advancesWaterMark: sequence > base.lastEventSequence,
      limits,
    }),
  );

  // Idempotent: no change in semantics and no delta (replay of the same event does not raise revision). The criterion is **structural** comparison rather than the entire run
  // JSON.stringify - the latter requires serializing the entire table for each event (it is the O(N) bytes that this transformation will eliminate),
  // Moreover, "different key sequence and same content" will be misjudged as a change. It shares the same criterion as diff's "Has this key changed?"
  if (existing !== undefined && workflowRunUnchanged(existing, next)) return null;

  const runs = existing
    ? prior.runs.map((run) => (run.runId === runId ? next : run))
    : [...prior.runs, next];
  // The most recent ~8, eliminated by oldest. The complete facts of the final run are still in the journal (the details page is available via event log query).
  // These two **cross-run** boundaries use true constants and do not use the `limits` injection port: the latter is only to reduce the pressure of a single run.
  // The number of run items and item budget have nothing to do with the injected rules.
  const bounded =
    runs.length > WORKFLOW_RUNS_LIMITS.maxRuns
      ? runs.slice(runs.length - WORKFLOW_RUNS_LIMITS.maxRuns)
      : runs;
  // The entry budget is added after the number of entries: the total of 8 full runs is too close to the snapshot upper limit (workflow-runs-caps.ts).
  return { revision: prior.revision + 1, runs: evictForEntryBudget(bounded, runId) };
}

function applyWorkflowRunEvent(
  base: WorkflowRunState,
  eventType: string,
  payload: Record<string, unknown>,
  derived: {
    actorSessionId?: string;
    toolCallId?: string;
    sequence: number;
    advancesWaterMark: boolean;
    limits: WorkflowRunEntryLimits;
  },
): WorkflowRunState {
  const run: WorkflowRunState = {
    ...base,
    ...(derived.toolCallId && !base.toolCallId ? { toolCallId: derived.toolCallId } : {}),
    lastEventSequence: derived.sequence,
  };

  switch (eventType) {
    /**
     * run-started: Return to running, reset the usage to zero, peel off the settlement residual image of the previous life, and note down the concurrency bounds of this run.
     * The rules are in the same family as workflow-runs-started.ts (the heavy-arm semantics of resume are worth an entire file header).
     */
    case "run-started":
      return reduceRunStarted(run, payload);
    case "actor-created": {
      const ref = workflowInstanceRef(payload.actor);
      if (!ref) return run;
      // Birth stage (post-date 2026-09-09): `actor-created` is the birth event of the actor. The stamp can only be found here.
      // No subsequent events can carry it or rewrite it.
      const phaseName = boundedPhaseName(nonEmptyString(payload.phaseName));
      const { actorSessionId } = derived;
      const actor = workflowActorEntry(ref, payload.name, phaseName, actorSessionId, payload.model);
      // When the table is full, make room for the live newcomer (workflow-runs-eviction.ts); if the seat cannot be made, the newcomer will still be rejected.
      // The replayed event neither vacates nor admits (the latter only tightens on overflowed runs, see admitsNewEntry).
      const seated = derived.advancesWaterMark ? withRoomForActor(run, ref, derived.limits) : run;
      const upserted = upsertBoundedByInstance(seated.actors, actor, derived.limits.maxActors, {
        admitNew: admitsNewEntry(run, derived.advancesWaterMark),
      });
      // Rejected subagents are also countable: there is no actor counter at the run level, its only trace is its own birth stage.
      const absorbed =
        upserted.truncated && derived.advancesWaterMark
          ? absorbRefusedActor(seated, phaseName, derived.limits)
          : seated;
      return withDerivedWorkflowActorStatuses({
        ...absorbed,
        actors: upserted.list,
        ...(upserted.truncated || seated.truncated ? { truncated: true } : {}),
      });
    }
    case "node-queued":
    case "node-dispatched":
    case "node-executing":
    case "node-waiting":
    case "node-repairing":
    case "node-nudged":
    case "node-settled": {
      const ref = workflowInstanceRef(payload.instance);
      if (!ref) return run;
      const phase = NODE_EVENT_PHASE[eventType]!;
      // There are two birth events (the same as the determination of workflow-runs-caps.ts): `node-queued`, and replay
      // `node-settled { cached: true }` is sent directly on hit. **overflow** run only recognizes the birth event brought about by living
      // New keys (see admitsNewEntry): replayed events, and intermediate phases of an off-table instance, should not be put back into the table
      // ——It has already been included in nodesUnlisted, and listing it again means both listing and counting.
      const born =
        eventType === "node-queued" || (eventType === "node-settled" && payload.cached === true);
      const actorRef = workflowInstanceRef(payload.actor);
      // `node-dispatched` with birth facts (docs/dynamic-workflow/presentation.md "Reduction"
      // activation): The engine resends the `node-queued` of this instance and the `actor-created` of its sub-agent at the moment of dispatch.
      // The same fact has been carried, so the instance outside the table can be brought back to the table with the person alive at the moment it is dispatched.
      // The missing actor ref, that is, the naked distribution of the old journal or world-read, is still processed as usual.
      const dispatchActor =
        eventType === "node-dispatched" && actorRef !== null
          ? workflowActorEntry(
              actorRef,
              payload.actorName,
              boundedPhaseName(nonEmptyString(payload.actorPhaseName)),
              derived.actorSessionId,
              payload.actorModel,
            )
          : null;
      // The only entrance (workflow-runs-eviction.ts) for three things: vacancy, B2 rejection and activation.
      const seating = seatWorkflowNode(
        run,
        {
          eventType,
          ref,
          actorRef,
          actor: dispatchActor,
          born,
          advancesWaterMark: derived.advancesWaterMark,
        },
        derived.limits,
      );
      const seated = seating.run;
      const previousNode = seated.nodes.find(
        (node) => node.siteId === ref.siteId && node.ordinal === ref.ordinal,
      );
      const kind =
        payload.kind === "ask" || payload.kind === "world-read" ? payload.kind : previousNode?.kind;
      // Birth stage name: The engine only stamps on birth events - `node-queued`, and when replay hits
      // Directly send `node-settled { cached: true }` (that node is not queued, it is a birth event). the remaining
      // `node-*` is not carried, carried forward, the same precedent as the kind / actorSiteId above.
      const phaseName =
        boundedPhaseName(nonEmptyString(payload.phaseName)) ?? previousNode?.phaseName;
      const node: WorkflowRunNode = {
        siteId: ref.siteId,
        ordinal: ref.ordinal,
        ...(kind === undefined ? {} : { kind }),
        phase,
        ...(payload.outcome === "ok" ||
        payload.outcome === "failed" ||
        payload.outcome === "cancelled"
          ? { outcome: payload.outcome }
          : {}),
        ...(payload.cached === true ? { cached: true } : {}),
        ...(actorRef
          ? { actorSiteId: actorRef.siteId, actorOrdinal: actorRef.ordinal }
          : previousNode?.actorSiteId !== undefined
            ? { actorSiteId: previousNode.actorSiteId, actorOrdinal: previousNode.actorOrdinal }
            : {}),
        ...(phaseName === undefined ? {} : { phaseName }),
        // Task summary and progress reading: node-queued takes the load, other events are carried forward, and the birth event clears the count of the previous life.
        // The rules are in workflow-runs-node-progress.ts of the same family (it also explains why they must be carried explicitly).
        ...carryNodeProgress(eventType, payload, previousNode),
      };
      const upsertedNodes = upsertBoundedByInstance(seated.nodes, node, derived.limits.maxNodes, {
        admitNew: seating.admitNew,
      });
      // Number of steps: The **first** dispatch of an instance counts as one step. When replaying the same node-dispatched, the previousNode is already in
      // The phases after dispatched are no longer counted - the reduction must be idempotent (the top level relies on structural comparison to determine "no change").
      // Instances that are rejected when touching the boundary cannot find the previousNode and will be counted as usual: the number of steps is a run-level fact and is not constrained by the display boundary.
      // Precisely because it cannot find the previousNode, the phase deduplication method is invalid for it - replaying the dispatched line will change the step number.
      // The more you push, the higher it gets (caught by the property test). Therefore, this count is the same as nodesUnlisted on the **overflowed** run.
      // Only events that have exceeded the water level are recognized; each instance under the boundary has its own row, and phase deduplication is sufficient without changing a single byte.
      const firstDispatch =
        eventType === "node-dispatched" &&
        admitsNewEntry(run, derived.advancesWaterMark) &&
        (previousNode === undefined || previousNode.phase === "queued");
      // To return to the instance on the table, first subtract it from `nodesUnlisted`: it will list and count one more step.
      const restored = seating.activated ? discountUnlistedInstance(seated.usage) : seated.usage;
      // Two counters for rejected instances (workflow-runs-caps.ts): `upsertedNodes.truncated` happens to be
      // "This instance was not included in the table" - the run-level truncated bit is calculated separately below, and the two cannot be mixed.
      const usage = countUnlistedInstance(
        firstDispatch ? { ...restored, nodesUsed: restored.nodesUsed + 1 } : restored,
        {
          rejected: upsertedNodes.truncated,
          advancesWaterMark: derived.advancesWaterMark,
          eventType,
          cached: payload.cached === true,
        },
      );
      // Rejected **Settled at birth** Example: The run level count is recorded above, here record the cell of its birth stage, and follow the orphan rules
      // Remove the actor that cannot be brought into its own node (workflow-runs-eviction.ts).
      const absorbed =
        upsertedNodes.truncated && derived.advancesWaterMark && born && phase === "settled"
          ? absorbRefusedSettledNode(seated, node, derived.limits)
          : seated;
      return withDerivedWorkflowActorStatuses({
        ...absorbed,
        // Which session is transcribed in (workflow-runs-actor-session.ts): The settlement and dispatch of cache hits are described once each.
        actors: actorsWithTranscriptSession(
          absorbed.actors,
          eventType,
          payload,
          actorRef,
          derived.actorSessionId,
        ),
        ...(usage === seated.usage ? {} : { usage }),
        nodes: upsertedNodes.list,
        ...(upsertedNodes.truncated || seated.truncated ? { truncated: true } : {}),
      });
    }
    /**
     * node-progress: A certain round of ask has been parsed (the driver sends one for each parsed round).
     *
     * **Not a lifecycle event**: it does not phase, do not count steps, does not move the actor state, and only writes three readings to that node.
     * So it is deliberately not included in the above set of cases, nor does it enter the NODE_EVENT_PHASE table. The rules are
     * workflow-runs-node-progress.ts.
     */
    case "node-progress": {
      const ref = workflowInstanceRef(payload.instance);
      if (!ref) return run;
      return reduceNodeProgress(run, ref, payload);
    }
    /**
     * report: A progressive product handed over by the script `report(item)` (the data source of the Results area of ​​the details page).
     *
     * It **deliberately does not touch `nodes[]`**: report does not have a node-queued/node-settled life cycle, and counting it will make
     * The number of steps in a reported workflow is falsely high (the `settled/observed` of compact cards and task lists read nodes),
     * It will also bring an instance into the state overlay without any sequential meaning. In the same way it doesn't touch actor state - it's not a
     * Evidence that the actor is moving.
     */
    case "report": {
      const ref = workflowInstanceRef(payload.instance);
      if (!ref) return run;
      // The second actual parameter of `report(item, artifactId)`: which preset dashboard this item is fed to. Absent is a normal report, and the following counting branches are not taken at all.
      const artifactId = nonEmptyString(payload.artifactId);
      const report: WorkflowRunReport = {
        siteId: ref.siteId,
        ordinal: ref.ordinal,
        preview: workflowReportPreview(payload.item),
        ...(artifactId === undefined ? {} : { artifactId }),
      };
      const existingReports = run.reports ?? [];
      // The deduplication key of the count is the same as the reports table: (siteId, ordinal). Must be evaluated before upsert **,
      // Otherwise, after the upsert is completed, each item "already exists". See below in countTaggedReport why this judgment is out of bounds
      // What happens next, and why misalignment in that direction is safe.
      const firstSighting = !existingReports.some(
        (item) => item.siteId === ref.siteId && item.ordinal === ref.ordinal,
      );
      // Press (siteId, ordinal) upsert: Each report call will be rerun when the script replays (the engine presses the same key
      // Silently skipping the logged one), so the same instance must end up on the same line instead of two lines. boundary semantics and
      // actors/nodes Same race: reject new entries, existing entries will be updated as usual, and the fact of transcendence is still there journal inside.
      const upserted = upsertBoundedByInstance(
        existingReports,
        report,
        WORKFLOW_RUNS_LIMITS.maxReports,
      );
      // Tagged entries are still included in reports: there is an upper limit for one channel, and labels are just one more place to go, not a diversion.
      const counted =
        artifactId !== undefined && firstSighting
          ? countTaggedReport(run.artifacts, artifactId)
          : run.artifacts;
      return {
        ...run,
        reports: upserted.list,
        ...(counted === undefined ? {} : { artifacts: counted }),
        ...(upserted.truncated || run.truncated ? { truncated: true } : {}),
      };
    }

    /**
     * artifact-published: The script publishes a version of a user interface artifact via `artifact.*`, or
     * Declared a preset Kanban board. Content members published successfully and preset members
     * All declarations follow this rule; cache hits are not retransmitted (same as report).
     *
     * ⚠ Terminology: The artifact here is the output for the **user** to see. The "script top-level" behind `resultPreview`
     * "Return value" is also called artifact inside the engine, and is for the **model** to see - the two have nothing to do with it. See workflow-artifacts.ts.
     *
     * Same as report** does not touch `nodes[]` and actor status**: the product site is not in any graph and has no node life.
     * Periodic events (not even node-settled is sent, just to avoid growing an untracked on the side panel
     * node). It also doesn't count steps - delivering a product is not "an extra step".
     *
     * The deduplication key is the **product id**, not the site instance: re-releasing with the same id is a **new version**, and the new version must cover the same card
     * Instead of growing a second one. This is different from the three tables in nodes/actors/reports that are deduplicated by (siteId, ordinal).
     * Family - two versions of the same id come from two different site instances, and deduplication by instance will result in two cards.
     */
    case "artifact-published": {
      const summary = workflowArtifactSummary(payload.artifact);
      if (summary === undefined) return run;
      const upserted = upsertBoundedByArtifactId(
        run.artifacts ?? [],
        summary,
        WORKFLOW_RUNS_LIMITS.maxArtifacts,
      );
      return {
        ...run,
        artifacts: upserted.list,
        ...(upserted.truncated || run.truncated ? { truncated: true } : {}),
      };
    }

    /**
     * artifact-failed: A content product release was rejected (the file is not present/out of bounds/exceeded the limit/store is absent).
     *
     * **Deliberately not changing any status. ** A failed release does not claim the id, type, or version number.
     * (Only the completed line can claim these, otherwise the live path will claim things that the resume path cannot claim, so there are two accounts).
     * So there's nothing to upsert here: putting a "failure card" for a product that never existed would make users see a
     * The deliverable does not exist, and the script may have caught it, let the subagent write it, and then republished it successfully.
     *
     * The reader of this event is the **event log** (the audit page of the details page is read in journal pages, without this reduction). here
     * Listing case explicitly instead of falling to default is to make "do not change status" a **readable ruling**,
     * Rather than a missed branch.
     */
    case "artifact-failed":
      return run;
    case "usage-updated": {
      // The event directly carries the total amount spent (the engine has written dwf_run.spent_tokens in the line before emit); in its absence, the known value is maintained.
      if (typeof payload.spentTokens !== "number") return run;
      return { ...run, usage: { ...run.usage, spentTokens: payload.spentTokens } };
    }
    /**
     * escalation: An actor escalates the blocking problem to the main agent and stops in his ask to wait for the answer.
     *
     * Same as report** does not touch `nodes[]` and actor status**: upgrade has no node life cycle and does not count steps
     * (Waiting is not workload and is exempt from the same doctrine as report). Nor should it translate the asking actor to idle——
     * The actor's ask is still dispatched, the state is still derived from the node phase, nothing has changed here.
     *
     * The deduplication key is the `qid` rather than the site instance: there is no site identity for the upgrade. upsert (not push) makes replay naturally idempotent -
     * The same raised event returns the same table byte-for-byte, and the top-level JSON comparison returns null.
     */
    case "escalation-raised": {
      const qid = nonEmptyString(payload.qid);
      const question = nonEmptyString(payload.question);
      // qid is the identity, and question is the entire reason for the existence of this record; without either one, there is no way to display it, it only raises the water level.
      if (qid === undefined || question === undefined) return run;
      // The actor ref cannot be read without discarding the entire entry: the identity is the qid, and the actor is just an attribute. For a mutilated ref
      // Hiding the problem just destroys the only hidden value of "the stuck problem must be visible" (there is also a hidden label on the rendering side).
      const actorRef = workflowInstanceRef(payload.actor);
      const actorName = boundedActorName(nonEmptyString(payload.actorName));
      const context = nonEmptyString(payload.context);
      // The question time can only be carried by events: this module has no clock (purity convention in the file header). The event side is required, but the old journal
      // Events resulting from replay may not have it - in its absence the entire field does not fall, and the rendering side accordingly does not display the wait duration.
      const askedAt =
        typeof payload.askedAt === "number" && Number.isFinite(payload.askedAt)
          ? payload.askedAt
          : undefined;
      const pending: WorkflowRunPendingQuestion = {
        qid,
        ...(actorRef ? { actorSiteId: actorRef.siteId, actorOrdinal: actorRef.ordinal } : {}),
        ...(actorName === undefined ? {} : { actorName }),
        question: boundedQuestionText(question),
        ...(context === undefined ? {} : { context: boundedQuestionText(context) }),
        ...(askedAt === undefined ? {} : { askedAt }),
      };
      const upserted = upsertBoundedByQid(
        run.pendingQuestions ?? [],
        pending,
        WORKFLOW_RUNS_LIMITS.maxPendingQuestions,
      );
      return {
        ...run,
        pendingQuestions: upserted.list,
        ...(upserted.truncated || run.truncated ? { truncated: true } : {}),
      };
    }

    /**
     * The main agent answered: The actor's turn continues on the spot, and the question is no longer outstanding.
     *
     * The answer itself is **no drop projection**: it lives in the transcription of the actor round as a result of `escalate` (on a cache hit)
     * Full round byte-by-byte replay), here you just need to cross the question off the "Not Answered" list. The line in the event log still contains the original text of the answer,
     * That's the audit aspect, and it's two different things from the fact of "who is still owed now?"
     */
    case "escalation-resolved": {
      const qid = nonEmptyString(payload.qid);
      if (qid === undefined) return run;
      return withoutPendingQuestions(run, (pending) => pending.qid !== qid);
    }

    /**
     * concurrency-changed: The process-level manager adjusted the cap of the provider key where this run is located. Leave `nodes[]` and actor state untouched:
     * Cap is a gate, not a matter of any node. The rules are in workflow-runs-concurrency.ts.
     */
    case "concurrency-changed":
      return reduceConcurrencyChanged(run, payload);

    /**
     * run-caps-changed: run **in flight** its own concurrency bound has been changed (only the revision of `max_concurrency` has been changed
     * It takes effect locally and does not stop this run or start another time; docs/dynamic-workflow/concurrency.md). Load and
     * `run-started` has the same shape and rules, so it lives with it in workflow-runs-concurrency.ts.
     * Also don't touch `nodes[]` and actor state: the boundary is the gate, not the matter of any node.
     */
    case "run-caps-changed":
      return reduceRunCapsChanged(run, payload);

    /** phase-entered / run-launched: Phase reduction in workflow-runs-phases.ts of the same family (the latter only carries the declaration phase table). */
    case "phase-entered":
      return reducePhaseEntered(run, payload);
    case "run-launched":
      return reduceRunLaunched(run, payload);

    /**
     * hole-reached / hole-filled: blank parking and completion (docs/dynamic-workflow/presentation.md "Holes on the
     * timeline"). Leave nodes/actors untouched - leave no node rows blank; rules are in the same family of workflow-runs-holes.ts.
     */
    case "hole-reached":
      return reduceHoleReached(run, payload);
    case "hole-filled":
      return reduceHoleFilled(run, payload);

    case "run-settled": {
      const status = payload.status;
      const error = isPlainRecord(payload.error) ? payload.error : undefined;
      const message = typeof error?.message === "string" ? error.message : undefined;
      // Final state clearing and parking problem: The truth is that the parking deferred in the process, and the final state run by definition has no one listening.
      // (cancel has caused cancelAsk to reject them; when the process dies, the entire registry disappears, and the `resolved` event
      // will never come). Leaving them in would be a sidebar that poses a question that cannot be answered—worse than not showing it at all, because
      // It reads like "Someone else is waiting." Empty occurs on **all** final states, including completed: a completed run
      // If it's still pending, it's just an afterimage that will never be followed.
      // Cooldown is "how long until new dispatches are frozen", the final state run no longer dispatches anything - leaving it on will just make the status header display a
      // Countdown without object. cap / ceiling remain: they are historical facts about the concurrency under which this run was run.
      // The blank space in the parking process has the same fate as the parking problem: the truth is that the deferred in the process, the final state run, no one is waiting for completion; the completion is left.
      const cleared = withoutWaitingHoles(
        withoutCooldown(withoutPendingQuestions(run, () => false)),
      );
      // The boundary between waiting / completed in the actor's three states depends on whether run is the final state, so the final state needs to be re-derived:
      // An actor that is built but has not been asked changes from "waiting" to "completed" at the end of the run.
      // Three final state words; `stopReason` is only moved when stopped,
      // The successor pointer is only reached with superseded (the card draws links "replaced by run X" according to it).
      const carriedStopReason =
        status === "stopped" ? readWorkflowRunStopReason(payload.stopReason) : undefined;
      const supersededBy =
        carriedStopReason === "superseded" ? readRunIdField(payload.supersededBy) : undefined;
      // The status of `run-settled` in the previous journal is
      // Old words canceled/failed. Here, it turns out that words outside the closed set are "ignored", so the cold playback changes a run that has already stopped
      // Leave running: the card is lit, Cancel can be clicked, and there is nothing to cancel in the backend. When the settlement event arrives, run will never be alive again:
      // Unrecognized words will be finalized as errored (unrecoverable, unlit Resume), and the text will be retained. If it is absent, it will indicate which word it is.
      // The cold replay on the CLI side has been changed to cast settlement by row (dynamic-workflow-run-replay.ts), which is the second online gate.
      const terminal = status === "completed" || status === "errored" || status === "stopped";
      const settledMessage = terminal
        ? message
        : (message ?? `run settled with an unrecognized status: ${String(status)}`);
      return withDerivedWorkflowActorStatuses({
        ...cleared,
        status: terminal ? status : "errored",
        ...(carriedStopReason === undefined ? {} : { stopReason: carriedStopReason }),
        ...(supersededBy === undefined ? {} : { supersededBy }),
        ...(settledMessage === undefined
          ? {}
          : { error: settledMessage.slice(0, WORKFLOW_RUNS_LIMITS.maxErrorLength) }),
        // Recoverability is adjudicated by the CLI on the payload (same predicate of the resume gate), where only transfers are present; is present if true.
        ...(payload.resumable === true ? { resumable: true as const } : {}),
      });
    }
    // log / compaction is not a step, nor does it have a site id, so it only raises the water level (they only enter the event log, not the picture).
    default:
      return run;
  }
}

/**
 * Preserve parking problems by predicate, and remove the entire key when no more keys are left (instead of leaving an empty array).
 *
 * "Zero entries ⇒ key absent" is the protocol for this field (see schema comments), and the sidebar will not be rendered accordingly. it is simultaneously
 * Idempotent pivot: Resolve a qid that is no longer in the table will get the same run object byte by byte, top-level JSON comparison
 * Then null is returned - no revision or UI refresh is performed.
 */
function withoutPendingQuestions(
  run: WorkflowRunState,
  keep: (pending: WorkflowRunPendingQuestion) => boolean,
): WorkflowRunState {
  const current = run.pendingQuestions;
  if (current === undefined) return run;
  const remaining = current.filter(keep);
  if (remaining.length === current.length) return run;
  if (remaining.length > 0) return { ...run, pendingQuestions: remaining };
  const { pendingQuestions: _emptied, ...withoutKey } = run;
  return withoutKey;
}

/** Display upper bound for questions/explanations. The ellipsis makes the truncation visible, the same idiom as the report preview. */
function boundedQuestionText(text: string): string {
  const limit = WORKFLOW_RUNS_LIMITS.maxQuestionLength;
  return text.length <= limit ? text : `${text.slice(0, limit - 1)}…`;
}

/**
 * A display preview of a report item.
 *
 * Serialization rules and run product return **same origin** (`serializeWorkflowArtifact`: string as is, the rest pretty
 * JSON - native contracts, moved into this package along with this reduction, contracts side re-export), because the same value will
 * It also appears in the `<reports>` of the completion notification and the Results area of ​​the details page. If the two places look different, it is a bug. in reduction
 * Count on the side instead of letting the renderer do the math: the preview is a **bounded** field on the protocol line, and copying the serialization contract into the UI layer always has
 * The day will float away from the text in Notification/TaskOutput.
 */
function workflowReportPreview(item: unknown): string {
  // The payload has been passed boundDynamicWorkflowRunEventPayload(String 2048 / Depth 6 / 32 keys), so here
  // It can only go out of bounds because "objects with many keys become longer after being expanded into pretty JSON". The ellipsis makes the truncation visible on the UI,
  // So there is no need to add a protocol field to each entry (run-level truncated means "there are entries that did not come in", which are two different things).
  const text = serializeWorkflowArtifact(item) ?? "";
  const limit = WORKFLOW_RUNS_LIMITS.maxReportPreviewLength;
  return text.length <= limit ? text : `${text.slice(0, limit - 1)}…`;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
