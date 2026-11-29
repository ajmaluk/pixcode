/**
 * Adaptive concurrency observation surface of dwf run details page (docs/dynamic-workflow/concurrency.md "Protocol and UI"):
 * Concurrency/cooling readings in the run header, and `node-waiting` / `node-executing` / `concurrency-changed` / in the event log
 * `run-caps-changed` Four lines of events. The subagent logo is not here: it only has one word (decision 39), directly represented by the protocol
 * Actor state rendering.
 *
 * The display rules share the event type with workflowRunPanel.ts, and the **first receipt time** of the status is recorded locally.
 * The protocol only carries relative quantities (`cooldownMs` - the engine has no clock), and the deadline can only be pressed by the UI
 * "The moment I saw this state for the first time" pushed. Registration by object identity (WeakMap): reduction preserves the same object with unchanged `concurrency`
 * Once a reference is replaced by a new event, it is a new object and re-registered. It's not put into the protocol because it's a local observation, not an engine fact.
 */
import type { WorkflowRunConcurrency, WorkflowRunState } from "@pixcode/shared/pixcode-protocol-v4";
import { isWorkflowRunConfigurable } from "@/components/workflow-timeline/workflowRunSettings.js";
import type { WorkflowRunEventItem, WorkflowRunEventLine } from "./workflowRunPanel.js";

const MS_PER_SECOND = 1_000;
const I18N_PREFIX = "chat.toolCall.workflow.run.";
const EVENT_KEY_PREFIX = `${I18N_PREFIX}event.`;

type FormatMessage = (descriptor: { id: string }, values?: Record<string, string>) => string;

/**
 * Current limiting reason → i18n key of short label (reason is an open string, only a few known categories are mapped here, the rest
 * Classified as a "transient error"; completely unfamiliar values ​​are displayed as they are - not recognizing them does not mean they are not displayed).
 */
const REASON_LABEL_KEY: Readonly<Record<string, string>> = {
  rate_limited: "throttle.reason.rateLimited",
  provider_overloaded: "throttle.reason.overloaded",
  offpeak_queued: "throttle.reason.offpeak",
  server_error: "throttle.reason.transient",
  network_error: "throttle.reason.transient",
  timeout: "throttle.reason.transient",
  stream_idle_timeout: "throttle.reason.transient",
  stale_connection: "throttle.reason.transient",
  proxy_error: "throttle.reason.transient",
};

export function throttleReasonLabel(reason: string, formatMessage: FormatMessage): string {
  const key = REASON_LABEL_KEY[reason];
  return key === undefined ? reason : formatMessage({ id: `${I18N_PREFIX}${key}` });
}

// ──Register the time of receipt──

const concurrencyReceivedAt = new WeakMap<WorkflowRunConcurrency, number>();

function stamp<T extends object>(registry: WeakMap<T, number>, subject: T, now: number): number {
  const seen = registry.get(subject);
  if (seen !== undefined) return seen;
  registry.set(subject, now);
  return now;
}

// ── run head ──

interface WorkflowRunConcurrencyView {
  /**
   * The number on the chip: the effective **bound** `min(cap, limit ?? D)` (docs/dynamic-workflow/concurrency.md
   * "Two bounds on a run") - The cap of the shared bucket and the run's own bounds are smaller. It is the upper limit, not flying at the moment
   * (so the word of the chip is "maximum number of concurrency"); which of the two boundaries is in effect is not a question to be answered by the reading.
   */
  cap: number;
  ceiling: number;
  /** Cooling deadline (epoch ms); absent when there is no cooling or expired. */
  cooldownUntil?: number;
}

/**
 * Concurrency reading of the run header (docs/dynamic-workflow/concurrency.md "What the user sees"). `ceiling` is the default
 * Concurrency D is a reference line, not an upper limit: the bound of this run is `bound = limit ?? D`, and the reading is `min(cap, bound)`. Choose one of two presence conditions:
 * The shared bucket puts run below its own bound (`effective < bound`), or run has its own bound (`bound ≠ D`, higher than lower than
 * It doesn’t matter - even if the run is adjusted above the default, people should see its bounds). Run on the default, shared cap is no less than D
 * There is nothing to say - the shared cap automatically grows above D, and the reading is still D after taking the smaller value.
 * Cooldown is based on the time of receipt + `cooldownMs` to push the deadline. When it expires, it means it is absent - the UI does not display a time that has passed.
 */
export function workflowRunConcurrencyView(
  concurrency: WorkflowRunConcurrency | undefined,
  now: number,
): WorkflowRunConcurrencyView | undefined {
  if (concurrency === undefined) return undefined;
  const bound = concurrency.limit ?? concurrency.ceiling;
  const effective = Math.min(concurrency.cap, bound);
  if (effective >= bound && bound === concurrency.ceiling) return undefined;
  const view: WorkflowRunConcurrencyView = { cap: effective, ceiling: concurrency.ceiling };
  if (concurrency.cooldownMs !== undefined) {
    const until = stamp(concurrencyReceivedAt, concurrency, now) + concurrency.cooldownMs;
    if (until > now) view.cooldownUntil = until;
  }
  return view;
}

/**
 * Concurrency chip for run headers: readings are present, and run can be configured (docs/dynamic-workflow/concurrency.md "What the
 * user sees”). The chip talks about a boundary, and the control to change this boundary is Configure, so both advance and retreat at the same time.
 *
 * Reason for repair: The old chip only reads readings, and the `cap` / `limit` on the completed run are left unchanged in the reduction (the final state only removes the cooling),
 * So a run that is running nothing always hangs with "concurrency count 4", which reads like a real-time reading. The completed run has nothing left under this boundary.
 * Run, the bounds of the replaced run are returned to the successor; stopped / errored are retained because recovery or retry still runs under this bound.
 */
export function workflowRunConcurrencyChip(
  run: WorkflowRunState | undefined,
  now: number,
): WorkflowRunConcurrencyView | undefined {
  if (!isWorkflowRunConfigurable(run)) return undefined;
  return workflowRunConcurrencyView(run?.concurrency, now);
}

// ──Event log──

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function refText(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  const { siteId, ordinal } = value;
  if (typeof siteId !== "string" || siteId.length === 0) return undefined;
  return typeof ordinal === "number" ? `${siteId}@${ordinal}` : siteId;
}

/** The reading of engine caps (`{ maxConcurrency }`); cannot read and write "?", which is the same as previous/next. */
function capsMaxConcurrency(value: unknown): string {
  if (!isRecord(value)) return "?";
  return typeof value.maxConcurrency === "number" ? String(value.maxConcurrency) : "?";
}

/**
 * Four concurrent events (node-waiting / node-executing / concurrency-changed / run-caps-changed) → event log lines;
 * Other types return undefined (return to the default of the main table). Same discipline as the rest of workflowRunEventLines:
 * The payload is read defensively, and an event that cannot be read will never block the entire page. All tone default: Waiting is not a failure, nor is a cap change——
 * The first three are self-adjusting at runtime, and the last one is adjusting by the user.
 */
export function workflowRunConcurrencyEventLine(
  event: WorkflowRunEventItem,
  formatMessage: FormatMessage,
): WorkflowRunEventLine | undefined {
  const { payload } = event;
  const base = {
    sequence: event.sequence,
    type: event.type,
    ...(event.truncated ? { truncated: event.truncated as true } : {}),
    tone: "default" as const,
  };
  const withDetail = (label: string, detail: string | undefined): WorkflowRunEventLine => ({
    ...base,
    label,
    ...(detail === undefined ? {} : { detail }),
  });
  switch (event.type) {
    // node-waiting: cause=slot is queuing in front of the gate, there is nothing else to say; cause=backoff is with runner
    // Backoff reason and duration - The logo does not show these details, the event log is the only place for them.
    case "node-waiting": {
      if (payload.cause !== "backoff") {
        return withDetail(
          formatMessage({ id: `${EVENT_KEY_PREFIX}nodeWaitingSlot` }),
          refText(payload.instance),
        );
      }
      const reason =
        typeof payload.reason === "string"
          ? throttleReasonLabel(payload.reason, formatMessage)
          : "?";
      const seconds =
        typeof payload.delayMs === "number"
          ? String(Math.ceil(payload.delayMs / MS_PER_SECOND))
          : "?";
      return withDetail(
        formatMessage({ id: `${EVENT_KEY_PREFIX}nodeWaitingBackoff` }, { reason, seconds }),
        refText(payload.instance),
      );
    }
    case "node-executing":
      return withDetail(
        formatMessage({ id: `${EVENT_KEY_PREFIX}nodeExecuting` }),
        refText(payload.instance),
      );
    case "concurrency-changed": {
      const previous = typeof payload.previous === "number" ? String(payload.previous) : "?";
      const next = typeof payload.next === "number" ? String(payload.next) : "?";
      const key =
        typeof payload.key === "string" && payload.key.length > 0 ? payload.key : undefined;
      return withDetail(
        formatMessage({ id: `${EVENT_KEY_PREFIX}concurrencyChanged` }, { previous, next }),
        key,
      );
    }
    // run-caps-changed: The user changed the caps of his own run while running (it takes effect locally and does not start another run).
    // The above one is divided into two lines: `concurrency-changed` means that the manager is pressing the shared bucket (provider key), this one is
    // User's decision. There is no detail - it does not belong to any provider key, nor to any instance.
    case "run-caps-changed":
      return withDetail(
        formatMessage(
          { id: `${EVENT_KEY_PREFIX}runCapsChanged` },
          {
            previous: capsMaxConcurrency(payload.previous),
            next: capsMaxConcurrency(payload.caps),
          },
        ),
        undefined,
      );
    default:
      return undefined;
  }
}
