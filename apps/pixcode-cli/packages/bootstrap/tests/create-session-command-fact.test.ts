import { describe, expect, it, vi } from "vitest";
import type { SessionId, SessionInputRecord, SessionStorePort } from "@pixcode/contracts";
import { lookupGlobalCreateSessionCommand } from "../src/pixcode-protocol-v4/create-session-command-fact.js";

const sessionId = "session-created-first" as SessionId;

function record(status: SessionInputRecord["status"]): SessionInputRecord {
  return {
    id: "queue_create-command",
    sessionID: sessionId,
    kind: "sendText",
    delivery: "queue",
    payload: {
      text: "first input",
      sourceCommandType: "createSession",
      conversationInputIntent: { sourceCommandId: "create-command" },
    },
    admittedSequence: 0,
    status,
    time: { created: 1, updated: 1 },
  };
}

describe("global createSession command fact", () => {
  it("promoted firstInput returns the first created session after ACK loss/restart", async () => {
    const store = {
      getSessionInputById: vi.fn().mockResolvedValue(record("promoted")),
    } as unknown as SessionStorePort;

    await expect(lookupGlobalCreateSessionCommand(store, "create-command")).resolves.toEqual({
      commandId: "create-command",
      status: "accepted",
      revisionAtDecision: 0,
      result: { type: "createSession", sessionId },
    });
    expect(store.getSessionInputById).toHaveBeenCalledWith("queue_create-command");
  });

  it("Only the firstInput admitted before restart is explicitly discarded, and the second session is not created.", async () => {
    const settleSessionInput = vi.fn().mockResolvedValue(undefined);
    const store = {
      getSessionInputById: vi.fn().mockResolvedValue(record("admitted")),
      settleSessionInput,
    } as unknown as SessionStorePort;

    await expect(lookupGlobalCreateSessionCommand(store, "create-command")).resolves.toMatchObject({
      commandId: "create-command",
      status: "failed",
      reasonCode: "fault.command.inputDiscardedOnRestart",
    });
    expect(settleSessionInput).toHaveBeenCalledWith({
      id: "queue_create-command",
      sessionID: sessionId,
      status: "discarded",
      reason: "session_resumed",
    });
  });

  it("The same-named ledger of ordinary sendText cannot impersonate global createSession fact", async () => {
    const ordinary = record("promoted");
    ordinary.payload.sourceCommandType = "sendText";
    const store = {
      getSessionInputById: vi.fn().mockResolvedValue(ordinary),
    } as unknown as SessionStorePort;
    await expect(lookupGlobalCreateSessionCommand(store, "create-command")).resolves.toBeNull();
  });
});
