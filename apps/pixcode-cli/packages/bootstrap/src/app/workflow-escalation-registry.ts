// ============================================================
// Workflow upgrade Q&A docking registry (the only connection between the driver and run service)
// ============================================================
// The actor's `escalate` resides in the driver (it holds the ask turn
// context), and the answer entry `resolveQuestion` is on the run service (which is the holder of the port) - there is a need between the two
// A table looked up by qid. This file is that table, and only that table: no I/O, no persistence, no engine knowledge.
//
// Why not give the driver instance to the service: driver by `makeDriver(sink)` in `runWorkflowScript`
// **Internal** construct, service never sees it. Passing a table in is better than adding a capture in launch in order to get the instance.
// The hook needs one less timing (the table exists before launch, and registration and query naturally have the same life cycle).
//
// **Pure memory, same fate as parked deferred**. Deliberately not persistent: after the process dies, the deferred dies and a persistent
// The pending table just lies (it leaves the master agent to answer a question that no one is waiting for anymore). Self-healing relies on resume—that
// ask will live re-run, the actor will re-ask and get a new qid, and the stale id will get a structured rejection.
//
// The scope is **one per run service instance** (≈ each app session), not a module-level singleton: one is shared across sessions
// The table is equivalent to opening a cross-session response hole, which is the same as the existing "enumeration side only looks at this session" rule in this warehouse. One table is under the name of this service
// **All on the fly**, this is exactly why qid must be globally unique.

import type {
  DynamicWorkflowResolveQuestionResult,
  DynamicWorkflowRunPendingQuestion,
} from "@pixcode/contracts";

/**
 * The number of memories of the exited qid. **Bounded**: A long-distance conversation can have questions and answers any number of times, and the unbounded history table is one
 * Silently growing memory. After being evicted `resolveQuestion` will just assign it to `unknown_question` - that's honest
 * Degenerate ("I don't know this id"), rather than a wrong answer.
 */
const RETIRED_HISTORY_LIMIT = 256;

/** Facts required for a park registration (provided by driver; qid has been cast by driver). */
export interface ParkedQuestionInput {
  qid: string;
  runId: string;
  /** Questioning actor, `refToString` form (e.g. `actor#1@1`). */
  actor: string;
  /** The valid name of the actor (`"poet"` of `agent("poet")`); the anonymous actor is absent and does not generate a catch-all label. */
  actorName?: string;
  question: string;
  context?: string;
  askedAt: number;
}

/** The reason why a qid exits: determines which structured rejection is received by the subsequent resolve. */
type RetiredReason = "resolved" | "withdrawn";

export interface WorkflowEscalationRegistry {
  /**
   * Register a pending issue. `settle` is provided by the driver and unwinds the deferred when the answer is received.
   *
   * The caller must first use {@link isTaken} to ensure that the qid is not occupied (the driver's casting loop does this) -
   * Repeated registrations silently overwrite the previous stop, which is where the mismatched answers come from.
   */
  park(entry: ParkedQuestionInput, settle: (answer: string) => void): void;
  /** Whether qid is occupied (parked or exited). The driver casts the qid according to which it is guaranteed to be globally unique. */
  isTaken(qid: string): boolean;
  /**
   * Removing a dock item without answering: Called by driver when ask is canceled/turn fails (deferred side
   * rejected by the driver itself). Subsequent resolves to that qid result in `run_not_in_flight`.
   */
  withdraw(qid: string): void;
  /** Settle a docked item. The three types of structured rejections each state the current situation and next steps. */
  resolve(qid: string, answer: string): DynamicWorkflowResolveQuestionResult;
  /** The questions currently parked on a certain run, in the order in which they are asked. The projection source of snapshot `pendingQuestions`. */
  pendingFor(runId: string): DynamicWorkflowRunPendingQuestion[];
}

interface ParkedQuestion extends ParkedQuestionInput {
  settle: (answer: string) => void;
}

export function createWorkflowEscalationRegistry(): WorkflowEscalationRegistry {
  // The insertion order of Map is the query order (pendingFor directly relies on it and does not save the sequence number separately).
  const parked = new Map<string, ParkedQuestion>();
  const retired = new Map<string, RetiredReason>();

  const retire = (qid: string, reason: RetiredReason): void => {
    parked.delete(qid);
    retired.set(qid, reason);
    while (retired.size > RETIRED_HISTORY_LIMIT) {
      // The iteration order of Map is insertion order, so the first key is the oldest one.
      const oldest = retired.keys().next();
      if (oldest.done === true) break;
      retired.delete(oldest.value);
    }
  };

  return {
    park(entry, settle) {
      parked.set(entry.qid, { ...entry, settle });
    },

    isTaken(qid) {
      return parked.has(qid) || retired.has(qid);
    },

    withdraw(qid) {
      // Only meaningful for docked items: resolved qid should not be downgraded to `run_not_in_flight`
      // (That would rewrite "the answer has been delivered" to "no one is waiting", which are two different facts for the main agent).
      if (!parked.has(qid)) return;
      retire(qid, "withdrawn");
    },

    resolve(qid, answer) {
      const entry = parked.get(qid);
      if (entry === undefined) {
        const reason = retired.get(qid);
        if (reason === "resolved") {
          return {
            ok: false,
            reason: "already_resolved",
            message:
              `Question ${qid} was already answered and the subagent has moved on with that ` +
              `answer. No need to answer again; if you have more to add, wait for its next ` +
              `escalation.`,
          };
        }
        if (reason === "withdrawn") {
          return {
            ok: false,
            reason: "run_not_in_flight",
            message:
              `The ask that raised question ${qid} is no longer in flight (the run was ` +
              `cancelled, or that ask already failed), so nobody is waiting for this answer. ` +
              `Use GetWorkflowRun to see the run's current state before deciding what to do next.`,
          };
        }
        return {
          ok: false,
          reason: "unknown_question",
          message:
            `Unknown question id ${qid}. It may be misspelled, or it may come from a process ` +
            `that is gone: parked questions are not persisted, so they vanish on restart (a ` +
            `resume makes the subagent ask again under a new id). Use GetWorkflowRun to read ` +
            `the run's pendingQuestions for the ids that are actually awaiting an answer.`,
        };
      }
      retire(qid, "resolved");
      // settle is called after exit: it will synchronously unwind the deferred on that side of the actor, and any re-entry on that chain will
      // (For example, if there is another escalate in the same round), you must see a table that does not contain this qid.
      entry.settle(answer);
      return { ok: true, qid };
    },

    pendingFor(runId) {
      const out: DynamicWorkflowRunPendingQuestion[] = [];
      for (const entry of parked.values()) {
        if (entry.runId !== runId) continue;
        out.push({
          qid: entry.qid,
          actor: entry.actor,
          ...(entry.actorName === undefined ? {} : { actorName: entry.actorName }),
          question: entry.question,
          ...(entry.context === undefined ? {} : { context: entry.context }),
          askedAt: entry.askedAt,
        });
      }
      return out;
    },
  };
}
