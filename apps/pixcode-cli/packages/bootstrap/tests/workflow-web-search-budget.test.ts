/**
 * WebSearch budget per ask (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md
 * "Search budget") driver layer use case. Call charge() directly on the port handed over by runtimeFactory - that's exactly
 * What core's WebSearch handler will do. Assembly is the same as workflow-escalation.test.ts: turn never ends
 * stub runtime + memory journal.
 */

import { describe, expect, it } from "vitest";
import type { WorkflowWebSearchBudgetPort } from "@pixcode/contracts";
import {
  DEFAULT_WEB_SEARCH_BUDGET_PER_ASK,
  InMemoryJournalStore,
  type ActorRef,
  type InstanceRef,
  type PersonaSpec,
  type SessionRef,
  type WorkflowDriver,
  type WorkflowReportSink,
} from "@pixcode/dynamic-workflow";
import { createAgentRuntimeWorkflowDriver } from "../src/app/workflow-driver.js";
import { createWorkflowEscalationRegistry } from "../src/app/workflow-escalation-registry.js";
import { fakeFileSystemPort, unsupportedExecutionPort } from "./workflow-driver.helpers.js";

const NOOP_SINK: WorkflowReportSink = {
  askSubmitAttempted: () => {},
  askTurnEnded: () => {},
  askProgress: () => {},
  askStats: () => {},
  askFailed: () => {},
};

async function openAsk(persona: PersonaSpec = {}): Promise<{
  driver: WorkflowDriver;
  port: WorkflowWebSearchBudgetPort;
  session: SessionRef;
  instance: InstanceRef;
}> {
  const runId = "dwfrun-55556666-7777-8888";
  const journal = new InMemoryJournalStore();
  journal.createRun({ runId, caps: { maxConcurrency: 16 }, spentTokens: 0, status: "running" });
  const ports: WorkflowWebSearchBudgetPort[] = [];
  const driver = createAgentRuntimeWorkflowDriver({
    journal,
    emit: () => {},
    escalationRegistry: createWorkflowEscalationRegistry(),
    executionPort: unsupportedExecutionPort(),
    fileSystemPort: fakeFileSystemPort({}),
    cwd: process.cwd(),
    runId,
    runtimeFactory: ({ webSearchBudgetPort }) => {
      ports.push(webSearchBudgetPort);
      return { executeTurn: () => new Promise(() => {}) } as never;
    },
  })(NOOP_SINK);
  const actor: ActorRef = { siteId: "actor#1", ordinal: 1 };
  const session = await driver.createActorSession(actor, persona);
  const instance: InstanceRef = { siteId: "ask#1", ordinal: 1 };
  driver.startAsk(session, instance, { instructions: "go", typed: false });
  const port = ports[0];
  if (port === undefined) throw new Error("runtimeFactory did not provide webSearchBudgetPort");
  return { driver, port, session, instance };
}

function chargeTimes(port: WorkflowWebSearchBudgetPort, times: number): string[] {
  return Array.from({ length: times }, () => port.charge().kind);
}

describe("workflow WebSearch budget", () => {
  it("allows the default number of calls per ask, then refuses with the limit in the message", async () => {
    const { port } = await openAsk();
    expect(chargeTimes(port, DEFAULT_WEB_SEARCH_BUDGET_PER_ASK).every((k) => k === "charged")).toBe(
      true,
    );
    const over = port.charge();
    expect(over).toMatchObject({ kind: "exhausted", limit: DEFAULT_WEB_SEARCH_BUDGET_PER_ASK });
    expect(over.kind === "exhausted" && over.message).toContain(
      `at most ${DEFAULT_WEB_SEARCH_BUDGET_PER_ASK} WebSearch calls`,
    );
  });

  it("uses the persona's own budget; 0 refuses the first call", async () => {
    const wide = await openAsk({ budget: { webSearch: 3 } });
    expect(chargeTimes(wide.port, 4)).toEqual(["charged", "charged", "charged", "exhausted"]);
    const none = await openAsk({ budget: { webSearch: 0 } });
    expect(none.port.charge().kind).toBe("exhausted");
  });

  it("shares the count with a nudge turn and resets it at the next ask", async () => {
    const { driver, port, session, instance } = await openAsk({ budget: { webSearch: 2 } });
    expect(chargeTimes(port, 2)).toEqual(["charged", "charged"]);

    // nudge is still in the same ask: starting a new turn but not returning to zero.
    driver.respondToSubmit(instance, { kind: "nudge" });
    expect(port.charge().kind).toBe("exhausted");

    // Next ask: The budget is full.
    driver.startAsk(session, { siteId: "ask#2", ordinal: 1 }, { instructions: "next", typed: false });
    expect(chargeTimes(port, 3)).toEqual(["charged", "charged", "exhausted"]);
  });
});
