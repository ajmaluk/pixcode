/**
 * Pure logic of workflow run details page: Cancel availability, result/failure panel determination, event log line summary.
 *
 * Pure functions are extracted because these are the only parts with "rules" on the details page, and they can all be tested exhaustively.
 * No need to render a React Flow canvas. The component is only responsible for pasting the results here to the DOM.
 */
import {
  readWorkflowRunStopReason,
  type WorkflowRunStopReason,
} from "@/components/workflow-graph/run-status-presentation.js";
import type { WorkflowRunActor, WorkflowRunState } from "@pixcode/shared/pixcode-protocol-v4";
import { workflowRunConcurrencyEventLine } from "@/app-shell/workflowRunThrottle.js";

/** The upper limit of the original text of unknown event types: the event log will never fill the entire journal into the DOM. */
const UNKNOWN_PAYLOAD_MAX_LENGTH = 200;

/**
 * Cancel is only available on `running`.
 *
 * The cancellation is based on the existing v4 `cancelBackgroundWork {workId: runId}` (three entries and one implementation,
 * There is no second cancel RPC), and it is a noop for the terminated task - the button is disabled in the final state for
 * Not giving a control that has no response when you click it is not for the sake of being sure. run absent (eliminated by 8-run cap or cold start
 * It is also not cancelable when it has not yet been projected): at this time we know nothing about its flying status.
 */
export function isWorkflowRunCancellable(run: WorkflowRunState | undefined): boolean {
  return run?.status === "running";
}

/**
 * Resume Availability. **A source**: Projected run's `resumable` status bit - set by the CLI in `run-settled`
 * It is calculated by pressing the same predicate of the resume gate on the load (live and cold playback are in the same casting chain), and the UI will never press it by itself.
 * status + failureCode derivation (the predicate will drift in two places: the button is on but the command is rejected).
 *
 * The absence of projection (eliminated by the 8-run limit) is never recoverable: it would be better to have one less button than to be given a control that will be rejected if you click on it.
 */
export function isWorkflowRunResumable(run: WorkflowRunState | undefined): boolean {
  return run?.resumable === true;
}

type WorkflowRunResultView =
  /** run is not in the projection: no result is possible. */
  | { kind: "absent" }
  /**pending/running: No results panel yet. */
  | { kind: "none" }
  /**
   * Finish. `preview` is **constantly absent** at this stage - the script product is only in `RunSettlement.artifact`, neither
   * On the `run-settled` event (it only carries status and error), it is not in the journal either. So the completion state can only point to
   * The background result wheel in the session will never fabricate a result view. Schema retains this field and displays it truthfully when filled in.
   */
  | { kind: "completed"; preview?: string }
  /**
   * errored/stopped. `message` is the pre-formatted given by the projection
   * Original text (it is a string in the schema); `stopReason` is only present when stopped and the projection has this key.
   */
  | {
      kind: "error";
      status: "errored" | "stopped";
      stopReason?: WorkflowRunStopReason;
      message?: string;
    };

export function workflowRunResultView(run: WorkflowRunState | undefined): WorkflowRunResultView {
  if (!run) return { kind: "absent" };
  if (run.status === "errored" || run.status === "stopped") {
    const stopReason = readWorkflowRunStopReason(run);
    return {
      kind: "error",
      status: run.status,
      ...(stopReason === undefined ? {} : { stopReason }),
      ...(run.error ? { message: run.error } : {}),
    };
  }
  if (run.status === "completed") {
    return { kind: "completed", ...(run.resultPreview ? { preview: run.resultPreview } : {}) };
  }
  return { kind: "none" };
}

/** An input to the event log (= an item in the v4 query result). */
export interface WorkflowRunEventItem {
  sequence: number;
  type: string;
  payload: Record<string, unknown>;
  truncated?: boolean;
}

export interface WorkflowRunEventLine {
  sequence: number;
  type: string;
  /** Localized main label. */
  label: string;
  /** Identity and data (site instance, actor name, log text, error text); no localization required. */
  detail?: string;
  /** Fail/cancel coloring; all others are default (no new visual words are added outside the four-value vocabulary of the overlay view). */
  tone: "default" | "failed";
  truncated?: boolean;
}

type FormatMessage = (descriptor: { id: string }, values?: Record<string, string>) => string;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** `{siteId, ordinal}` → `site@ordinal` (same shape as the engine's refToString, easy to compare with logs). */
function refText(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  const { siteId, ordinal } = value;
  if (typeof siteId !== "string" || siteId.length === 0) return undefined;
  return typeof ordinal === "number" ? `${siteId}@${ordinal}` : siteId;
}

/** Non-empty string, otherwise undefined (joinDetail will discard the entire string instead of leaving an empty delimiter). */
function nonEmptyText(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function errorMessage(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  return typeof value.message === "string" && value.message.length > 0 ? value.message : undefined;
}

function joinDetail(...parts: (string | undefined)[]): string | undefined {
  const kept = parts.filter((part): part is string => part !== undefined && part.length > 0);
  return kept.length > 0 ? kept.join(" · ") : undefined;
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/**
 * A short summary of a report entry in the event log (not the full preview in the Results area).
 *
 * Deliberately compressed into one line here: the event log is one line of equal width, and multi-line JSON will expand the log into a second one.
 * Product view. The complete form (string as is/object pretty JSON) is calculated and placed by the CLI
 * On `workflowRuns.reports[].preview`, that is the one rendered in the Results area.
 */
function reportItemSummary(item: unknown): string | undefined {
  if (item === undefined) return undefined;
  if (typeof item === "string") {
    return item.length > 0 ? truncate(item, UNKNOWN_PAYLOAD_MAX_LENGTH) : undefined;
  }
  try {
    const serialized = JSON.stringify(item);
    return serialized === undefined ? undefined : truncate(serialized, UNKNOWN_PAYLOAD_MAX_LENGTH);
  } catch {
    // The payload has been standardized on the CLI side into a JSON-serializable form; if you don't get here, you can't log a whole page.
    return undefined;
  }
}

/** Unknown type of cover: type + truncate JSON. Neither collapse nor pretend to recognize it. */
function unknownDetail(payload: Record<string, unknown>): string | undefined {
  let serialized: string;
  try {
    serialized = JSON.stringify(payload);
  } catch {
    // The payload has been standardized on the CLI side into a JSON serializable form; if you don't get here, you can't let a line of logs hang up the panel.
    return undefined;
  }
  if (serialized === undefined || serialized === "{}") return undefined;
  return truncate(serialized, UNKNOWN_PAYLOAD_MAX_LENGTH);
}

const EVENT_KEY_PREFIX = "chat.toolCall.workflow.run.event.";

/**
 * Engine events → readable one line.
 *
 * The vocabulary is written according to the types actually emitted by the engine: run-started / actor-created / node-queued /
 * node-dispatched / node-repairing / node-nudged / node-settled / usage-updated / log /
 * import-cache-closed/report/escalation-raised/escalation-resolved/run-settled, and adaptive concurrency
 * node-waiting / node-executing / concurrency-changed (the default branch is handed over to the same family module first). The latter two are executed by the driver during ask
 * Issued within the boundaries (the engine core is not aware of the upgrade), but is on the exact same two tracks, so here is the same family as the rest.
 * `payload` is the remaining fields of the event object after removing `type` (the mapping contract of run service),
 * So the reading here is the field name of the engine, without secondary reshaping.
 *
 * Each branch does a defensive read of the shape: payloads have been bounded, deep fields may have been pruned,
 * And an event that cannot be read must not hang up the entire event log.
 */
export function workflowRunEventLines(
  events: readonly WorkflowRunEventItem[],
  formatMessage: FormatMessage,
): WorkflowRunEventLine[] {
  return events.map((event) => {
    const { payload } = event;
    const base = {
      sequence: event.sequence,
      type: event.type,
      ...(event.truncated ? { truncated: event.truncated as true } : {}),
    };
    const key = (suffix: string) => ({ id: `${EVENT_KEY_PREFIX}${suffix}` });

    switch (event.type) {
      case "run-started":
        // caps does not go into this line: concurrency is not actionable information.
        return { ...base, label: formatMessage(key("runStarted")), tone: "default" };

      case "actor-created": {
        const name = typeof payload.name === "string" ? payload.name : undefined;
        return {
          ...base,
          label: formatMessage(key("actorCreated")),
          ...(joinDetail(name, refText(payload.actor)) === undefined
            ? {}
            : { detail: joinDetail(name, refText(payload.actor))! }),
          tone: "default",
        };
      }

      case "node-queued": {
        const kind = typeof payload.kind === "string" ? payload.kind : undefined;
        const detail = joinDetail(refText(payload.instance), kind);
        return {
          ...base,
          label: formatMessage(key("nodeQueued")),
          ...(detail === undefined ? {} : { detail }),
          tone: "default",
        };
      }

      case "node-dispatched":
      case "node-nudged": {
        const detail = refText(payload.instance);
        return {
          ...base,
          label: formatMessage(key(event.type === "node-nudged" ? "nodeNudged" : "nodeDispatched")),
          ...(detail === undefined ? {} : { detail }),
          tone: "default",
        };
      }

      case "node-repairing": {
        const attempt = typeof payload.attempt === "number" ? String(payload.attempt) : "?";
        const detail = refText(payload.instance);
        return {
          ...base,
          label: formatMessage(key("nodeRepairing"), { attempt }),
          ...(detail === undefined ? {} : { detail }),
          tone: "default",
        };
      }

      case "node-settled": {
        const outcome =
          payload.outcome === "ok" ||
          payload.outcome === "failed" ||
          payload.outcome === "cancelled"
            ? payload.outcome
            : undefined;
        const outcomeLabel = outcome
          ? formatMessage({ id: `chat.toolCall.workflow.run.outcome.${outcome}` })
          : "";
        const detail = joinDetail(refText(payload.instance), errorMessage(payload.error));
        return {
          ...base,
          label: formatMessage(key(payload.cached === true ? "nodeSettledCached" : "nodeSettled"), {
            outcome: outcomeLabel,
          }),
          ...(detail === undefined ? {} : { detail }),
          // The semantics of failed and canceled in journal are different, but this line only needs "this step failed".
          tone: outcome === "failed" || outcome === "cancelled" ? "failed" : "default",
        };
      }

      case "usage-updated": {
        // The event directly carries the total amount spent; the authoritative value is on the usage line of the status header.
        const spentTokens =
          typeof payload.spentTokens === "number" ? payload.spentTokens : undefined;
        return {
          ...base,
          label: formatMessage(key("usageUpdated")),
          ...(spentTokens === undefined
            ? {}
            : { detail: `${spentTokens.toLocaleString()} tokens` }),
          tone: "default",
        };
      }

      case "log": {
        const message = typeof payload.message === "string" ? payload.message : undefined;
        return {
          ...base,
          label: formatMessage(key("log")),
          ...(message === undefined ? {} : { detail: message }),
          tone: "default",
        };
      }

      /** Control flow passes through a `phase("…")` Tag: Give a name and the number of entries (this formatter is still used for playback export). */
      case "import-cache-closed": {
        // The import cache of amend-resume is closed: whoever writes the first one closes the door.
        // detail = subagent name (if applicable) + instance; the door closed by world.run has no name, only instances.
        const actorName = typeof payload.actorName === "string" ? payload.actorName : undefined;
        const detail = joinDetail(actorName, refText(payload.instance));
        return {
          ...base,
          label: formatMessage(key("importCacheClosed")),
          ...(detail === undefined ? {} : { detail }),
          tone: "default",
        };
      }

      case "phase-entered": {
        const name = typeof payload.name === "string" ? payload.name : undefined;
        const ordinal = typeof payload.ordinal === "number" ? payload.ordinal : 1;
        return {
          ...base,
          label: formatMessage(key("phaseEntered")),
          ...(name === undefined ? {} : { detail: ordinal >= 2 ? `${name} · ${ordinal}` : name }),
          tone: "default",
        };
      }

      /**
       * Both report and log are fire-and-forget, but report **has site identity** (`report#N@k` enters journal),
       * So this line takes examples. The article text also has a home page (a complete preview of the Results area), and here is only a short summary——
       * The responsibility of the event log is "what the engine sent and when", not the second product view.
       */
      case "report": {
        const detail = joinDetail(refText(payload.instance), reportItemSummary(payload.item));
        return {
          ...base,
          label: formatMessage(key("report")),
          ...(detail === undefined ? {} : { detail }),
          tone: "default",
        };
      }

      /**
       * Upgrade Q&A: If an actor encounters real blocking, upgrade the problem to the main agent.
       * Stop in your own ask and wait for the answer; after the main agent presses qid to answer, it continues on the spot.
       *
       * Both lines begin with **qid**, although the protagonist of the raised line is "who asked what": qid is between these two events
       * Unique correlation keys, and they are often dozens of lines apart in the log (waiting is what this feature is all about). Without it,
       * If a question is "answered", there is no way of knowing which question above it is answered.
       *
       * The text is truncated according to the established convention of the detail column (the same upper limit as the report summary): the event log is one line per line,
       * The complete text of the question is also available in the "Questions to Answer" area above.
       */
      case "escalation-raised": {
        const question = typeof payload.question === "string" ? payload.question : undefined;
        // Return site instance when actor name is absent (anonymous actor): This line would rather say `actor#1@1` than not say who it is.
        const actorName = typeof payload.actorName === "string" ? payload.actorName : undefined;
        const detail = joinDetail(
          nonEmptyText(payload.qid),
          actorName ?? refText(payload.actor),
          question === undefined ? undefined : truncate(question, UNKNOWN_PAYLOAD_MAX_LENGTH),
        );
        return {
          ...base,
          label: formatMessage(key("escalationRaised")),
          ...(detail === undefined ? {} : { detail }),
          // The upgrade is not a failure: the actor did not error, it is waiting for an answer. Coloring is reserved for the rows that really didn't work out.
          tone: "default",
        };
      }

      case "escalation-resolved": {
        const answer = typeof payload.answer === "string" ? payload.answer : undefined;
        const detail = joinDetail(
          nonEmptyText(payload.qid),
          answer === undefined ? undefined : truncate(answer, UNKNOWN_PAYLOAD_MAX_LENGTH),
        );
        return {
          ...base,
          label: formatMessage(key("escalationResolved")),
          ...(detail === undefined ? {} : { detail }),
          tone: "default",
        };
      }

      case "run-settled": {
        const status =
          typeof payload.status === "string" && payload.status.length > 0
            ? payload.status
            : undefined;
        const statusLabel = status
          ? formatMessage({ id: `chat.toolCall.workflow.run.status.${status}` })
          : "";
        const detail = errorMessage(payload.error);
        return {
          ...base,
          label: formatMessage(key("runSettled"), { status: statusLabel }),
          ...(detail === undefined ? {} : { detail }),
          tone: status === "errored" || status === "stopped" ? "failed" : "default",
        };
      }

      default: {
        // Four concurrent events (node-waiting / node-executing / concurrency-changed / run-caps-changed)
        // Lives in the same family as workflowRunThrottle.ts (max-lines gate).
        const concurrencyLine = workflowRunConcurrencyEventLine(event, formatMessage);
        if (concurrencyLine !== undefined) return concurrencyLine;
        // For example `compaction` reserved by the engine for long context compression (v1 never emits). When it appears in the future,
        // This must still give an informative line, not a blank line.
        const detail = unknownDetail(payload);
        return {
          ...base,
          label: formatMessage(key("unknown"), { type: event.type }),
          ...(detail === undefined ? {} : { detail }),
          tone: "default",
        };
      }
    }
  });
}

// ── Transcript entry: step card → actor instance──

/**
 * An actor instance that can be opened.
 *
 * `siteId` + `ordinal` is the identity (journal key), `name` is just for display; `sessionId` is the real and persistent
 * The session id, the only thing needed for a nested read-only SessionPane.
 *
 * `sessionId` **Can be absent** (schema-optional): Progress events may arrive before the actor session is dropped, old run
 * Or there might not be one at all; a slot that hasn’t been activated yet
 * Never. The absent instance still opens the tab - the tab identity is (runId, siteId, ordinal) and the session id is just
 * The accompanying subscription target will have a "not yet activated" placeholder in the tab when it is absent.
 */
export interface WorkflowActorInstance {
  siteId: string;
  ordinal: number;
  name?: string;
  sessionId?: string;
  status: WorkflowRunActor["status"];
}

// ──actor does not activate the door──

/**
 * An actor transcript tab has three situations relative to "whether the session already exists".
 *
 * `unknown` is not an error branch, but the most common long-term state: tab deliberately has no GC and can survive longer than 8-run projection elimination.
 */
type WorkflowActorStartState = "notStarted" | "started" | "unknown";

/** actor transcript tab Identity handed to door: slot + session id known when opened (can be absent). */
export interface WorkflowActorSlotRef {
  runId: string;
  siteId: string;
  ordinal: number;
  actorSessionId?: string;
}

/** Door ruling: situation + session id for this subscription (absent = nothing to subscribe to, the panel is just a placeholder). */
interface WorkflowActorGate {
  state: WorkflowActorStartState;
  sessionId?: string;
}

/**
 * Slot → Whether the actor has been started and which session to subscribe to.
 *
 * Actor sessions are created lazily: the engine doesn't createActorSession until the first ask is dispatched, so before that
 * Subscribing to this session must be `fault.subscribe.sessionNotFound`, and the projection store will stop at `error` after failure
 * Just waiting for manual retry - a dead panel. This selector is that door.
 *
 * Determination of race-free state: `createActorSession` `await` completes the session drop before the first dispatch (`workflow-driver.ts`
 * The timing is nailed by testing), so ** dispatched is seen in the projection ⇒ The session row already exists ⇒ The subscription must hit**.
 * Conversely, `queued` does not count as a start: the guarantee of persistence order is hung before dispatch, and the nodes in the queue do not constitute evidence of the existence of the session.
 *
 * Search button **(runId, siteId, ordinal)**: tab can be opened before actor appears
 * (uninitiated pill), there is no session id to look back at at that time. The distinction between `unknown` and `notStarted` among the three values ​​​​is still important
 * The one:
 *
 * - The actor is not in the projection, the tab **has** session id → `unknown`, and **will never be blocked**. run is eliminated by the 8-run upper limit,
 *   When the projection is empty after cold recovery, direct subscription is the only way to transcript; blocking it is equivalent to removing the only persistent option of the completed run.
 *   View is closed.
 * - actor is not in the projection, tab **has no** session id → `notStarted`: there is nothing to subscribe to, the placeholder is honest
 *   (The script has not yet reached `agent()`; if run has been eliminated, this slot has indeed never been started).
 * - There is no → `notStarted` in the actor and a non-`queued` node; if there is → `started`, the subscription target is taken from the projection
 *   Session id, used as a backup when the tab is opened. What the door reads is real-time projection, and the first node is dispatched and heals itself.
 *
 * Cache hit is another way to open the door: it sends `node-settled` directly without going through `ensureSession`, and no session is established in this life.
 * The door is still open, because the `sessionId` of the actor in the projection is the one that holds the transcription (shared
 * workflow-runs-actor-session.ts): The hit of ordinary resume refers to the session created earlier by run, and the modified run
 * The import hit points to the session being read in the predecessor. Only the earlier journal (hitting the unnamed subagent) cannot be assigned, and the door stops at
 * notStarted - That hit would not have proved any conversation.
 */
export function workflowActorStartState(
  runs: readonly WorkflowRunState[] | undefined,
  slot: WorkflowActorSlotRef,
): WorkflowActorGate {
  const run = runs?.find((candidate) => candidate.runId === slot.runId);
  const actor = run?.actors.find(
    (candidate) => candidate.siteId === slot.siteId && candidate.ordinal === slot.ordinal,
  );
  const sessionId = actor?.sessionId ?? slot.actorSessionId;
  const withSession = sessionId === undefined ? {} : { sessionId };
  if (run === undefined || actor === undefined) {
    return { state: sessionId === undefined ? "notStarted" : "unknown", ...withSession };
  }
  // Attribution is compared by `siteId` + `ordinal` (journal key): if the serial number is wrong, it is another instance, and
  // Both fields of the world-read node are absent, so the door is never opened to anyone.
  const started = run.nodes.some(
    (node) =>
      node.actorSiteId === actor.siteId &&
      node.actorOrdinal === actor.ordinal &&
      // `queued` is the only phase that does not prove the existence of a session. Take the complement instead of enumerating dispatched/repairing/
      // nudged/settled is to allow new phases to be opened in the future by default - not blocking the same orientation as `unknown`.
      node.phase !== "queued",
  );
  return { state: started ? "started" : "notStarted", ...withSession };
}
