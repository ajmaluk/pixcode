/**
 * Upgrade the driver layer use case of Q&A bridging (Slice 1 of apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md).
 *
 * The object under test is the line between the driver and the parked registry: cast qid → parked deferred → dual-rail event →
 * Settled via registry → tool result = answer. The core tool surface (`escalate` / `ResolveWorkflowQuestion`) and
 * Notification production is not in this slice, so here **directly maintains the escalatePort call** - that is the core tool in the future.
 * What the handler will do, the shape of the port is therefore literally nailed down.
 *
 * The assembly is deliberately minimal: a stub runtime where executeTurn never resolves (simulating a real, upgraded Q&A
 * Blocked turn) + memory journal. Do not use runWorkflowScript - the engine core has zero awareness of upgrades, so pull it in
 * It will only make it difficult to say "who caused this incident".
 */

import { describe, expect, it } from "vitest";
import {
  createRootTraceContext,
  createSessionId,
  createToolCallId,
  createTurnId,
  DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS,
  ESCALATE_TOOL_NAME,
  RESOLVE_WORKFLOW_QUESTION_TOOL_NAME,
  type EscalateQuestionRequest,
  type WorkflowEscalatePort,
} from "@pixcode/contracts";
import {
  InMemoryJournalStore,
  type ActorRef,
  type InstanceRef,
  type PersonaSpec,
  type RunEvent,
  type SessionRef,
  type WorkflowDriver,
  type WorkflowReportSink,
} from "@pixcode/dynamic-workflow";
import { toProtocolEvent } from "../src/app/dynamic-workflow-run-launch.js";
import { workflowActorToolPolicy } from "../src/app/workflow-actor-tools.js";
import { createAgentRuntimeWorkflowDriver } from "../src/app/workflow-driver.js";
import {
  createWorkflowEscalationRegistry,
  type WorkflowEscalationRegistry,
} from "../src/app/workflow-escalation-registry.js";
import { fakeFileSystemPort, unsupportedExecutionPort } from "./workflow-driver.helpers.js";

const NOOP_SINK: WorkflowReportSink = {
  askSubmitAttempted: () => {},
  askTurnEnded: () => {},
  askProgress: () => {},
  askStats: () => {},
  askFailed: () => {},
};

const CAPS = { maxConcurrency: 16 };

/** A request bag for an escalate call (trace/toolCallId has no semantics for this layer, only to satisfy the port contract). */
function escalateRequest(question: string, context?: string): EscalateQuestionRequest {
  const sessionId = createSessionId("escalation-test");
  return {
    toolCallId: createToolCallId("escalate-call"),
    question,
    ...(context === undefined ? {} : { context }),
    trace: createRootTraceContext({ sessionId, turnId: createTurnId("escalation-test") }),
  };
}

interface EscalationHarness {
  driver: WorkflowDriver;
  events: RunEvent[];
  journal: InMemoryJournalStore;
  registry: WorkflowEscalationRegistry;
  runId: string;
  /** Create a session + send an ask and return the upgrade port, session and ask instance of the session (upgrade requirements are on the fly ask). */
  openAsk(
    ordinal?: number,
    persona?: PersonaSpec,
  ): Promise<{ port: WorkflowEscalatePort; session: SessionRef; instance: InstanceRef }>;
}

function makeHarness(
  options: { registry?: WorkflowEscalationRegistry; runId?: string } = {},
): EscalationHarness {
  const runId = options.runId ?? "dwfrun-11112222-3333-4444";
  const journal = new InMemoryJournalStore();
  journal.createRun({ runId, caps: CAPS, spentTokens: 0, status: "running" });
  const registry = options.registry ?? createWorkflowEscalationRegistry();
  const events: RunEvent[] = [];
  const ports: WorkflowEscalatePort[] = [];

  const driver = createAgentRuntimeWorkflowDriver({
    journal,
    emit: (event) => events.push(event),
    escalationRegistry: registry,
    executionPort: unsupportedExecutionPort(),
    fileSystemPort: fakeFileSystemPort({}),
    cwd: process.cwd(),
    runId,
    runtimeFactory: ({ escalatePort }) => {
      ports.push(escalatePort);
      // The turn never ends: This is how a parked upgrade in a real scene hangs the turn.
      return { executeTurn: () => new Promise(() => {}) } as never;
    },
  })(NOOP_SINK);

  return {
    driver,
    events,
    journal,
    registry,
    runId,
    async openAsk(ordinal = 1, persona: PersonaSpec = {}) {
      const actor: ActorRef = { siteId: "actor#1", ordinal };
      // Persona is passed in as is, as the engine does (the scheduler hands the normalized actor.persona to the driver).
      const session = await driver.createActorSession(actor, persona);
      const instance: InstanceRef = { siteId: "ask#1", ordinal };
      driver.startAsk(session, instance, { instructions: "go", typed: false });
      const port = ports[ports.length - 1];
      if (port === undefined) throw new Error("runtimeFactory did not provide escalatePort");
      return { port, session, instance };
    },
  };
}

describe("workflow escalation — docking and settlement", () => {
  it("After the parked question is answered, the answer becomes the result of the escalate", async () => {
    const harness = makeHarness();
    const { port } = await harness.openAsk();

    const pending = port.escalate(escalateRequest("The score cap is 95 but the threshold is 96. Is this gate broken?"));
    // Dock happens synchronously: as soon as escalate returns the promise, the issue should be visible in the registry.
    const parked = harness.registry.pendingFor(harness.runId);
    expect(parked).toHaveLength(1);
    expect(parked[0]).toMatchObject({
      actor: "actor#1@1",
      question: "The score cap is 95 but the threshold is 96. Is this gate broken?",
    });
    expect(parked[0]?.qid).toMatch(/^dwfq-11112222-1$/);
    expect(typeof parked[0]?.askedAt).toBe("number");

    const resolved = harness.registry.resolve(parked[0]!.qid, "The gate is indeed broken; pass at 95.");
    expect(resolved).toEqual({ ok: true, qid: parked[0]!.qid });

    await expect(pending).resolves.toEqual({
      kind: "answered",
      answer: "The gate is indeed broken; pass at 95.",
      qid: parked[0]!.qid,
    });
    // The docking table is cleared in place after settlement - the snapshot's pendingQuestions are therefore automatically converged.
    expect(harness.registry.pendingFor(harness.runId)).toEqual([]);
  });

  it("askedAt is the epoch millisecond at the moment when the question was asked, and the event and the parked record share the same instant", async () => {
    const harness = makeHarness();
    const { port } = await harness.openAsk();

    const before = Date.now();
    void port.escalate(escalateRequest("What time is it?")).catch(() => {});
    const after = Date.now();

    const parked = harness.registry.pendingFor(harness.runId)[0]!;
    const event = harness.events[0] as { askedAt?: number };
    expect(parked.askedAt).toBeGreaterThanOrEqual(before);
    expect(parked.askedAt).toBeLessThanOrEqual(after);
    // There are not two similar values ​​at the same moment: the "how long to wait" on the real-time track and the snapshot will never diverge.
    expect(event.askedAt).toBe(parked.askedAt);
  });

  it("The context is parked together, and a blank context is regarded as absent.", async () => {
    const harness = makeHarness();
    const { port } = await harness.openAsk();

    void port.escalate(escalateRequest("A?", "I tried lowering the threshold, but the script is read-only")).catch(() => {});
    void port.escalate(escalateRequest("B?", "   ")).catch(() => {});

    const parked = harness.registry.pendingFor(harness.runId);
    expect(parked[0]?.context).toBe("I tried lowering the threshold, but the script is read-only");
    expect(parked[1]).not.toHaveProperty("context");
  });

  it("Each ask can be stopped at most 3 times, and the 4th time will immediately return the normal result of \"Budget is exhausted\"", async () => {
    const harness = makeHarness();
    const { port } = await harness.openAsk();

    for (let index = 0; index < 3; index++) {
      void port.escalate(escalateRequest(`question ${index}`)).catch(() => {});
    }
    expect(harness.registry.pendingFor(harness.runId)).toHaveLength(3);

    // Time 4: No stops, no events, not an error - a common tool result that lets the model advance on its own.
    const eventsBefore = harness.events.length;
    const fourth = await port.escalate(escalateRequest("question 3"));

    expect(fourth).toMatchObject({ kind: "refused", reason: "budget_exhausted" });
    // reason is asserted; only the variable part of the message is tested (up to the maximum number of times).
    expect(fourth.kind === "refused" && fourth.message).toContain("at most 3 escalations");
    expect(harness.registry.pendingFor(harness.runId)).toHaveLength(3);
    expect(harness.events).toHaveLength(eventsBefore);
  });

  it("The budget is reset to zero by asking, and the remaining docked items from the previous ask are removed when changing ask.", async () => {
    const harness = makeHarness();
    const { port, session } = await harness.openAsk();
    const first = [0, 1, 2].map((index) =>
      port.escalate(escalateRequest(`question from the first ask ${index}`)),
    );
    await expect(port.escalate(escalateRequest("the fourth attempt"))).resolves.toMatchObject({
      reason: "budget_exhausted",
    });

    // Dispatch the next ask on the same session (normal for per-actor FIFO): the count is reset to zero, and the remaining docked items are removed together——
    // After the new ask is launched, those questions no longer have an audience, and leaving them on the table will only make the snapshot lie.
    harness.driver.startAsk(session, { siteId: "ask#2", ordinal: 1 }, {
      instructions: "next",
      typed: false,
    });
    await expect(Promise.allSettled(first)).resolves.toMatchObject([
      { status: "rejected" },
      { status: "rejected" },
      { status: "rejected" },
    ]);
    expect(harness.registry.pendingFor(harness.runId)).toEqual([]);

    // The budget on the new ask is full: 3 more stops.
    for (let index = 0; index < 3; index++) {
      void port.escalate(escalateRequest(`question from the second ask ${index}`)).catch(() => {});
    }
    expect(harness.registry.pendingFor(harness.runId)).toHaveLength(3);
    await expect(port.escalate(escalateRequest("the fourth attempt again"))).resolves.toMatchObject({
      reason: "budget_exhausted",
    });
  });
});

describe("workflow escalation — actor name", () => {
  it("End-to-end entry of named actor names into docking records and raised events", async () => {
    const harness = makeHarness();
    const { port } = await harness.openAsk(1, { name: "poet", system: "Write poetry." });

    void port.escalate(escalateRequest("Should the rhymes carry through to the end?")).catch(() => {});

    // Dock record (projected source of snapshot pendingQuestions).
    const parked = harness.registry.pendingFor(harness.runId)[0];
    expect(parked).toMatchObject({ actor: "actor#1@1", actorName: "poet" });
    // Event Track: Structure refs coexist with human names - the former is positioned, the latter is readable.
    expect(harness.events[0]).toMatchObject({
      type: "escalation-raised",
      actor: { siteId: "actor#1", ordinal: 1 },
      actorName: "poet",
    });
    // Durable rail conformation.
    const stored = harness.journal.listEvents(harness.runId, {
      types: "all",
      reportItems: "all",
    })[0];
    expect(stored?.event).toMatchObject({ actorName: "poet" });
  });

  it("The entire anonymous actor field is absent and no hidden labels are synthesized.", async () => {
    const harness = makeHarness();
    const { port } = await harness.openAsk(1, { system: "You have no name." });

    void port.escalate(escalateRequest("Who am I?")).catch(() => {});

    const parked = harness.registry.pendingFor(harness.runId)[0];
    expect(parked).not.toHaveProperty("actorName");
    expect(parked?.actor).toBe("actor#1@1");
    expect(harness.events[0]).not.toHaveProperty("actorName");
  });

  it("An empty string name is treated as anonymous (literally consistent with the engine's createActor criterion)", async () => {
    const harness = makeHarness();
    const { port } = await harness.openAsk(1, { name: "" });

    void port.escalate(escalateRequest("Does an empty name count as named?")).catch(() => {});

    expect(harness.registry.pendingFor(harness.runId)[0]).not.toHaveProperty("actorName");
  });

  it("Only blank names are not trimmed to be anonymous: the engine recognizes them as named and occupies the cache identity key. The same answer must be given here.", async () => {
    const harness = makeHarness();
    const { port } = await harness.openAsk(1, { name: "  " });

    void port.escalate(escalateRequest("My name is two spaces.")).catch(() => {});

    expect(harness.registry.pendingFor(harness.runId)[0]?.actorName).toBe("  ");
  });
});

describe("workflow escalation — cancel", () => {
  it("cancelAsk also rejects the pending upgrade deferred, and then responds with run_not_in_flight", async () => {
    const harness = makeHarness();
    const { port, instance } = await harness.openAsk();

    const pending = port.escalate(escalateRequest("Should we skip this check?"));
    const qid = harness.registry.pendingFor(harness.runId)[0]?.qid;
    expect(qid).toBeDefined();

    harness.driver.cancelAsk(instance);

    // It has exactly the same treatment as submit deferred: Canceled is rejected, and the handler is no longer suspended (this is in the spec
    // The only escape hatch from "No Answer = Indefinite Blockage").
    await expect(pending).rejects.toMatchObject({ code: "Cancelled" });
    expect(harness.registry.pendingFor(harness.runId)).toEqual([]);
    expect(harness.registry.resolve(qid!, "Too late")).toMatchObject({
      ok: false,
      reason: "run_not_in_flight",
    });
  });

  it("cancelAsk rejects **all** docked items on this session (upgraded concurrently several times in one round)", async () => {
    const harness = makeHarness();
    const { port, instance } = await harness.openAsk();

    const pendings = [0, 1, 2].map((index) => port.escalate(escalateRequest(`concurrent question ${index}`)));
    expect(harness.registry.pendingFor(harness.runId)).toHaveLength(3);

    harness.driver.cancelAsk(instance);

    const settled = await Promise.allSettled(pendings);
    expect(settled.map((one) => one.status)).toEqual(["rejected", "rejected", "rejected"]);
    expect(harness.registry.pendingFor(harness.runId)).toEqual([]);
  });
});

describe("workflow escalation — qid uniqueness", () => {
  it("When two concurrent runs share a table, the qids do not collide with each other (the fragments are automatically lengthened if they are the same)", async () => {
    // Deliberately make the first 8 characters of both runIds exactly the same: short snippets will bump and the cast will have to go to the next candidate on its own.
    const registry = createWorkflowEscalationRegistry();
    const left = makeHarness({ registry, runId: "dwfrun-abcdef01-aaaa" });
    const right = makeHarness({ registry, runId: "dwfrun-abcdef01-bbbb" });

    const leftAsk = await left.openAsk();
    const rightAsk = await right.openAsk();
    void leftAsk.port.escalate(escalateRequest("left question")).catch(() => {});
    void rightAsk.port.escalate(escalateRequest("right question")).catch(() => {});

    const leftQid = registry.pendingFor(left.runId)[0]?.qid;
    const rightQid = registry.pendingFor(right.runId)[0]?.qid;
    expect(leftQid).toBe("dwfq-abcdef01-1");
    // The short fragment is taken to the left ⇒ Fall back to the full runId fragment, still human-readable.
    expect(rightQid).toBe("dwfq-abcdef01-bbbb-1");
    expect(leftQid).not.toBe(rightQid);
  });

  it("seq increases monotonically within the same run", async () => {
    const harness = makeHarness({ runId: "dwfrun-99887766-0000" });
    const { port } = await harness.openAsk();
    for (let index = 0; index < 3; index++) {
      void port.escalate(escalateRequest(`question ${index}`)).catch(() => {});
    }

    expect(harness.registry.pendingFor(harness.runId).map((one) => one.qid)).toEqual([
      "dwfq-99887766-1",
      "dwfq-99887766-2",
      "dwfq-99887766-3",
    ]);
  });
});

describe("workflow escalation — event dual track", () => {
  it("The two types of events raised / resolved fall into the journal and emit tracks at the same time, and the order is consistent.", async () => {
    const harness = makeHarness();
    const { port } = await harness.openAsk();

    const pending = port.escalate(escalateRequest("Is this gate broken?", "some context"));
    // The dock record must be read before settlement: settlement will remove it from the table, and its askedAt will be compared with the event below.
    const parked = harness.registry.pendingFor(harness.runId)[0]!;
    const qid = parked.qid;
    harness.registry.resolve(qid, "It is broken; pass at 95.");
    await pending;

    // askedAt is taken from the parking record: the driver only reads the clock once, so the question times on the two reading surfaces must be equal bit by bit——
    // This assertion is the guard of "Don't call Date.now() twice" (calling it once each time will cause a difference of a few milliseconds, and the toEqual below will immediately turn red).
    const raised = {
      type: "escalation-raised",
      qid,
      actor: { siteId: "actor#1", ordinal: 1 },
      question: "Is this gate broken?",
      context: "some context",
      askedAt: parked.askedAt,
    };
    const resolved = { type: "escalation-resolved", qid, answer: "It is broken; pass at 95." };

    // Live track (driver.emit → progress sink).
    expect(harness.events).toEqual([raised, resolved]);
    // durablerail(dwf_event). Upgrade **don't write dwf_node line**: waiting is not work.
    const stored = harness.journal.listEvents(harness.runId, { types: "all", reportItems: "all" });
    expect(stored.map((one) => one.event)).toEqual([raised, resolved]);
    expect(harness.journal.listNodes(harness.runId, { kinds: "all", withResult: true })).toEqual(
      [],
    );
  });

  it("The payload is trimmed at the port's 2048 character boundary (overlong issues will not cross protocol boundaries intact)", async () => {
    const harness = makeHarness();
    const { port } = await harness.openAsk();
    const huge = "问".repeat(DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS.maxStringLength + 500);

    void port.escalate(escalateRequest(huge)).catch(() => {});

    const stored = harness.journal.listEvents(harness.runId, { types: "all", reportItems: "all" });
    // The journal contains the **raw facts** (uncut) - the boundary is a matter of the protocol boundary, not the storage layer.
    expect((stored[0]!.event as { question: string }).question).toHaveLength(huge.length);
    const projected = toProtocolEvent(stored[0]!.sequence, stored[0]!.event);
    expect(projected.type).toBe("escalation-raised");
    expect(projected.truncated).toBe(true);
    expect((projected.payload.question as string).length).toBe(
      DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS.maxStringLength,
    );
  });
});

describe("workflow escalation — Structured escalation of registries", () => {
  it("Each of the three types of rejections can be distinguished, and the copy states the current situation.", async () => {
    const harness = makeHarness();
    const { port, instance } = await harness.openAsk();

    // (1) An id that never existed.
    const unknown = harness.registry.resolve("dwfq-nonesuch-9", "answer");
    expect(unknown).toMatchObject({ ok: false, reason: "unknown_question" });
    expect(unknown.ok === false && unknown.message).toContain("pendingQuestions");

    // (2) Answered.
    const answered = port.escalate(escalateRequest("first question"));
    const firstQid = harness.registry.pendingFor(harness.runId)[0]!.qid;
    harness.registry.resolve(firstQid, "answer one");
    await answered;
    const again = harness.registry.resolve(firstQid, "answer two");
    expect(again).toMatchObject({ ok: false, reason: "already_resolved" });

    // (3) Removed along with ask.
    const withdrawn = port.escalate(escalateRequest("second question"));
    const secondQid = harness.registry.pendingFor(harness.runId)[0]!.qid;
    harness.driver.cancelAsk(instance);
    await expect(withdrawn).rejects.toMatchObject({ code: "Cancelled" });
    expect(harness.registry.resolve(secondQid, "answer three")).toMatchObject({
      ok: false,
      reason: "run_not_in_flight",
    });
  });

  it("After removing the qid that does not cover \"answered\": resolved, it still reports already_resolved", async () => {
    const harness = makeHarness();
    const { port, instance } = await harness.openAsk();

    const answered = port.escalate(escalateRequest("question"));
    const qid = harness.registry.pendingFor(harness.runId)[0]!.qid;
    harness.registry.resolve(qid, "answer");
    await answered;
    // ask is subsequently cancelled: the retired qid should not be downgraded to "no one is waiting" - that would make "answer delivered"
    // Rewrite it as another fact.
    harness.driver.cancelAsk(instance);

    expect(harness.registry.resolve(qid, "try again")).toMatchObject({
      ok: false,
      reason: "already_resolved",
    });
  });

  it("pendingFor is isolated by run: each of the two runs on a table looks at its own", async () => {
    const registry = createWorkflowEscalationRegistry();
    const left = makeHarness({ registry, runId: "dwfrun-aaaa0000-1111" });
    const right = makeHarness({ registry, runId: "dwfrun-bbbb0000-2222" });
    const leftAsk = await left.openAsk();
    const rightAsk = await right.openAsk();

    void leftAsk.port.escalate(escalateRequest("left")).catch(() => {});
    void rightAsk.port.escalate(escalateRequest("right")).catch(() => {});

    expect(registry.pendingFor(left.runId).map((one) => one.question)).toEqual(["left"]);
    expect(registry.pendingFor(right.runId).map((one) => one.question)).toEqual(["right"]);
  });
});

// ————————————————————————————————————————————————
// The tool surface boundary of the actor session (Slice 2).
//
// There is an **identity** invariant in the upgrade Q&A: the actor asks the question, and the main agent answers. Asking another actor to answer smoothly is equivalent to
// "Giving judgment back to the party who created this workflow" quietly degenerates into mutual persuasion between actors - and that is precisely
// Reason for this feature to exist (a blocked actor needs someone who can change the door, not another blocked actor).
// So `ResolveWorkflowQuestion` goes into the actor's disabled list, but `escalate` never goes into it.
// ————————————————————————————————————————————————
describe("workflow escalation — Toolface for actor sessions", () => {
  it("The actor's tool surface reduces the ResolveWorkflowQuestion, but not the escalate", () => {
    const policy = workflowActorToolPolicy();
    expect(policy.toolDisallowlist).toContain(RESOLVE_WORKFLOW_QUESTION_TOOL_NAME);
    expect(policy.toolDisallowlist).not.toContain(ESCALATE_TOOL_NAME);
  });
});
