// ============================================================
// RunEvent → session event payload (bounded + derived fields)
// ============================================================
// Removed from dynamic-workflow-run-launch.ts (max-lines gate): start the body event, cold playback cast load, both paths go through
// The same function here, the payloads on both sides are therefore equal byte by byte (apps/pixcode-cli/packages/dynamic-workflow/docs/
// execution-engine.md "Events"). Pure function: no contact with journal or runtime.

import {
  boundDynamicWorkflowRunEventPayload,
  type DynamicWorkflowRunEvent,
  type DynamicWorkflowRunProgressPayload,
} from "@pixcode/contracts";
import type { ActorRef, RunEvent } from "@pixcode/dynamic-workflow";
import { isResumableSettlement } from "./dynamic-workflow-run-observation.js";
import { mintActorSessionId } from "./workflow-driver.js";

/**
 * RunEvent → Mapping of protocol events (**This comment is the contract**): `type` takes the discriminant of the event, `payload` is the same
 * The remaining fields of the event object after removing `type` are bounded by {@link boundDynamicWorkflowRunEventPayload}.
 * Deliberately not reshape the field names - the reader (detail page event log) interprets the payload according to the event type, and the engine's vocabulary is the schema.
 *
 * The kind actually emitted by the engine: run-started/actor-created/node-queued/node-dispatched/
 * node-repairing / node-nudged / node-settled / usage-updated / log / report / phase-entered /
 * run-settled.
 * (`executing` is not an observable event; `compaction` v1 is never emitted.) There are two other types emitted by **driver**,
 * Events that follow the same two tracks: escalation-raised / escalation-resolved (upgrade bridge of workflow-driver.ts).
 *
 * Adding an event type has zero changes in **this function**. This is exactly what you get by "not reshaping the field name": `type` takes the discriminant,
 * payload is the remaining fields, and there are no branches by type to omit. **But downstream does have a per-kind switch**:
 * `applyWorkflowRunEvent` of `pixcode-protocol-v4/product-projection.ts` is reduced class by class, which
 * The formal parameter of `eventType` is `string` instead of `RunEvent["type"]`. If one is missing, tsc will not report - when adding the event type
 * To read that switch, you can't rely on the compiler.
 */
export function toProtocolEvent(sequence: number, event: RunEvent): DynamicWorkflowRunEvent {
  const { type, ...rest } = event;
  const { payload, truncated } = boundDynamicWorkflowRunEventPayload(
    rest as Record<string, unknown>,
  );
  return { sequence, type, payload, ...(truncated ? { truncated } : {}) };
}

/**
 * RunEvent → Session event payload. `payload` uses the same serialization as {@link toProtocolEvent},
 * The derived fields are placed outside the payload and the original text of the engine event is retained.
 *
 * The placement of the derived fields **outside** the payload is intentional: the payload must remain the same as "what the engine sent", otherwise the event log
 * Just showcasing our processed products. Each of the two fields is not an observable fact, but without them, the downstream can only recreate a contract by itself:
 *
 *   - `actorSessionId`: Boundary C's events do not have a session id (it is cast by the driver). let
 *     The renderer presses (runId, actorRef) to spell it out by itself, which is equivalent to copying the sanitize contract into the UI layer; call it here
 *     Casting it's the same function, it's impossible for both sides to drift (testing pins for equality). **All events naming sub-agents will be added**
 *     (see {@link actorSessionRefOf}): actor-created, and ask `node-dispatched` for duplicate birth facts
 *     ask `node-settled` with cache hits - Read dispatch dispatches a running instance along with its subagents into a bounded
 *     Table, according to these two items, the sessionId of the subagent points back to the session of this run, and that id can only come from here.
 *   (There used to be a second derived field `spentTokens`: the old budget-updated only sent the remaining amount. Now usage-updated
 *   It carries the total amount spent by itself, and is generated in the same synchronization step as dwf_run.spent_tokens, so it no longer needs to be derived. )
 */
export function toProgressPayload(input: {
  event: RunEvent;
  runId: string;
  sequence: number;
  toolCallId?: string;
  /** Anchor inputId for run; only derived on actor-created / run-settled (the two moments at which the subagent belongs). */
  launchInputId?: string;
  /** Revised run predecessors; only derived on `run-started` (card's "Adjusted from run X"). */
  resumedFrom?: string;
  /**
   * The default concurrency of the process at the moment this payload is cast is D (the key name is earlier than the concept of "default concurrency" and is reserved for compatibility with the old end); in
   * Derived from two events: `run-started` and `run-caps-changed` (docs/dynamic-workflow/concurrency.md
   * "Two bounds on a run").
   *
   * The engine event only brings its own `caps.maxConcurrency`, and "this value is not worth displaying" needs to be compared with the default value——
   * The default value is the host fact (number of machine cores), which the engine neither sees nor should see. Projection basis `caps.maxConcurrency !==
   * concurrencyCeiling` Write down the own upper bound of this run (anything higher than or lower will be counted), and then take the concurrency chip of the UI
   * min (shared cap, upper bound of this run).
   *
   * The `run-caps-changed` issued by an on-site retune carries the **new** caps, but the criterion is the same: if it is not equal to the default, write it down
   * The upper bound is equal to clearing it by default (= clearing this run's own bounds). So both events must get the same default value, which is this one.
   */
  concurrencyCeiling?: number;
  /**
   * Subagent model (canonical picker string) for this run; only derived on `run-started` and only present when set.
   * Unlike `concurrencyCeiling`, it does not need to be compared to any default value:
   * The engine doesn't know about this at all (the model is entirely on the host side), so the absence means "the subagent runs on the session model".
   * Cold replay is given the same key from the same `run-launched` event, so the payloads on both sides are therefore byte-for-byte equal.
   */
  subagentModel?: string;
  /**
   * The model binding table named by this run script (name → specification string); only in `actor-created` (derived from `model`) and ask
   * Used on `node-dispatched` (derived from `actorModel`): persona gives the specification string of the subagent when the model is named.
   * (docs/dynamic-workflow/presentation.md "Reduction"). and
   * `subagentModel` is the same way: the engine only remembers the name and does not know what it parses into. The mapping is the host fact.
   */
  modelBindings?: Record<string, string>;
  /**
   * Type arguments left blank (site id → `Verdict`); only derive `type` on `hole-reached`
   * (docs/execution-engine.md "Holes"). Engine events do not carry it - the type is a compile-time fact, the engine only recognizes the site id;
   * The reading surface (notification emitter, type badge of the timeline) is to say it the moment it arrives. If it cannot be found, it will not be supplemented, and the UI will return to display.
   * The `holes[].type` of the payload.
   */
  holeTypeOf?: (siteId: string) => string | undefined;
  /**
   * The stamp (epoch milliseconds) when this event is dropped; only derive `reachedAt` from `hole-reached`. live side slave
   * The sequence interception layer reads back the `timeCreated` of the one just appended, and the cold playback is directly `StoredEvent.timeCreated`
   * - The same number on both sides, so the payload is equal byte by byte. If it is absent (the old journal does not have this column), it will not be filled.
   */
  reachedAt?: number;
}): DynamicWorkflowRunProgressPayload {
  const {
    event,
    runId,
    sequence,
    toolCallId,
    launchInputId,
    resumedFrom,
    concurrencyCeiling,
    subagentModel,
    modelBindings,
    holeTypeOf,
    reachedAt,
  } = input;
  const protocolEvent = toProtocolEvent(sequence, event);
  const actorRef = actorSessionRefOf(event);
  return {
    runId,
    ...(toolCallId === undefined ? {} : { toolCallId }),
    sequence,
    eventType: protocolEvent.type,
    // `run-settled` takes one more `resumable`:
    // The predicate of the resume gate is only available in the CLI. The projection and UI only carry this bit and will never deduce it by status.
    // Predicate = stopped ∧ not superseded; cold replay has converged on orphans
    // Rows are given to the same key - two chains, one predicate (isResumableSettlement). stopReason / supersededBy is exposed as is with the event payload.
    // `run-started` has more than `resumedFrom`: the engine event does not have it (the engine does not read lineage), but the card needs to draw this edge.
    // There is also `concurrencyCeiling` (= default concurrency) in the same crack: the engine only issues its own caps, and "is this upper bound
    // Default value" is compared to the host's default value (see field comments above). The two are not related to each other, and each is absent.
    // `run-caps-changed` follows the same path and the same default value: retune in place once and then rely on it to determine the new upper bound when reading.
    // Should it be written down or should it be cleared away? Without it, this event would be just two numbers without a scale.
    payload:
      event.type === "run-settled" && isResumableSettlement(event.status, event.stopReason)
        ? { ...protocolEvent.payload, resumable: true }
        : event.type === "run-started"
          ? {
              ...protocolEvent.payload,
              ...(resumedFrom === undefined ? {} : { resumedFrom }),
              ...(concurrencyCeiling === undefined ? {} : { concurrencyCeiling }),
              ...(subagentModel === undefined ? {} : { subagentModel }),
            }
          : event.type === "run-caps-changed"
            ? {
                ...protocolEvent.payload,
                ...(concurrencyCeiling === undefined ? {} : { concurrencyCeiling }),
              }
            : event.type === "actor-created"
              ? withActorModel(protocolEvent.payload, "model", event.persona?.model, modelBindings)
              : event.type === "node-dispatched"
                ? withActorModel(
                    protocolEvent.payload,
                    "actorModel",
                    event.actorPersonaModel,
                    modelBindings,
                  )
                : event.type === "hole-reached"
                  ? withHoleFacts(
                      protocolEvent.payload,
                      holeTypeOf?.(event.instance.siteId),
                      reachedAt,
                    )
                  : protocolEvent.payload,
    ...(protocolEvent.truncated ? { truncated: true } : {}),
    ...(actorRef === undefined ? {} : { actorSessionId: mintActorSessionId(runId, actorRef) }),
    // The third derived field (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Token telemetry for subagents"): The buried fact layer only focuses on these two events.
    // Anchors are required - actor-created registers sub-agent ownership, run-settled settles all sub-agents of the run.
    ...((event.type === "actor-created" || event.type === "run-settled") &&
    launchInputId !== undefined
      ? { launchInputId }
      : {}),
  };
}

/**
 * The payload is filled with the subagent's canonical model string: `actor-created` is written as `model`, and for repeated birth facts ask `node-dispatched` is written
 * `actorModel` (according to the reading, it builds the sub-agent of the retracted table when dispatching together with the model). persona named the model and this run
 * It is only present when the binding table recognizes it; if it cannot be found (it can only be done by bypassing the assertion of 9010), it will not be repaired - the step of establishing the session will end with DriverError
 * To be clear, I am not guessing for it here.
 */
function withActorModel(
  payload: Record<string, unknown>,
  key: "model" | "actorModel",
  personaModel: string | undefined,
  modelBindings: Record<string, string> | undefined,
): Record<string, unknown> {
  const model = personaModel === undefined ? undefined : modelBindings?.[personaModel];
  return model === undefined ? payload : { ...payload, [key]: model };
}

/**
 * The `hole-reached` payload is filled with two host-derived fields (docs/execution-engine.md "Holes"; the key name is shared by
 * v4 reducer nailed): `type` is the blank type argument text, `reachedAt` is the arrival time. Each's absence means each's absence.
 */
function withHoleFacts(
  payload: Record<string, unknown>,
  type: string | undefined,
  reachedAt: number | undefined,
): Record<string, unknown> {
  return {
    ...payload,
    ...(type === undefined ? {} : { type }),
    ...(reachedAt === undefined ? {} : { reachedAt }),
  };
}

/**
 * This event names which subagent (the ref of `actorSessionId` needs to be filled in). If it is not named, it is undefined.
 *
 * Three events: `actor-created` (the birth of a child agent), and two ask events with `actor` that duplicate the birth fact
 * (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Events") - dispatch, and
 * Settlement of cache hits. If the latter answer is read from the predecessor, the payload comes with `sourceSessionId`, which is used first when reading; what is added here is
 * The one in this run, if the answer is outdated in this run, point to it (docs/dynamic-workflow/presentation.md
 * "Reduction"). world-read's dispatch and settlement do not have `actor`, so they are not supplemented - they have no transcription to open; live's
 * The settlement is not a birth event and does not contain `actor`, so it will not be supplemented either.
 */
function actorSessionRefOf(event: RunEvent): ActorRef | undefined {
  if (event.type === "actor-created") return event.actor;
  if (event.type === "node-dispatched") return event.actor;
  if (event.type === "node-settled" && event.cached === true) return event.actor;
  return undefined;
}
