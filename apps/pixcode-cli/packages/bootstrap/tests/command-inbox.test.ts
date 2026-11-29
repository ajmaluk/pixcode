// Command inbox single test (M2, ACK ruling table for 10-protocol-spec §6.2/§6.3).
import { describe, expect, it, vi } from "vitest";
import type {
  CommandAck,
  CommandEnvelope,
  ConversationInputIntent,
} from "@pixcode/shared/pixcode-protocol-v4";
import { PROTOCOL_V4_LIMITS } from "@pixcode/shared/pixcode-protocol-v4";
import type { CommandInboxHost } from "../src/pixcode-protocol-v4/command-inbox.js";
import { CommandInbox } from "../src/pixcode-protocol-v4/command-inbox.js";

function makeHost(overrides: Partial<CommandInboxHost> = {}): CommandInboxHost {
  return {
    getRevision: () => 7,
    getLogEpoch: () => "epoch-current",
    ...overrides,
  };
}

function envelope(partial: Partial<CommandEnvelope> = {}): CommandEnvelope {
  return {
    commandId: "cmd-1",
    clientId: "client-a",
    sessionId: "s-1",
    type: "sendText",
    payload: { text: "hello" },
    issuedAt: 1,
    ...partial,
  } as CommandEnvelope;
}

describe("CommandInbox ACK Verdict", () => {
  it("Restart waiting for in-flight commands to settle, after which the query re-reads the persistent facts", async () => {
    const lookup = vi.fn(async () => null);
    const inbox = new CommandInbox(makeHost({ lookupDiscardedCommand: lookup }));
    const outcome = await inbox.handle(envelope());
    if (outcome.kind !== "execute") throw new Error("expected execution");
    let reset = false;
    const resetting = inbox.resetReleasedSession("s-1").then(() => {
      reset = true;
    });
    await Promise.resolve();
    expect(reset).toBe(false);
    outcome.settle({ status: "accepted" });
    await resetting;
    expect(inbox.hasPinnedSessionState("s-1")).toBe(false);
    const result = await inbox.query([{ sessionId: "s-1", commandId: "cmd-1" }]);
    expect(result[0]?.result).toBe("unknown");
    expect(lookup).toHaveBeenCalled();
  });
  it("cold preparation runs after deduplication inside session admission", async () => {
    let revision: number | null = null;
    const prepareDecision = vi.fn(async () => {
      revision = 0;
    });
    const inbox = new CommandInbox(makeHost({ getRevision: () => revision, prepareDecision }));
    const command = envelope({ type: "deleteSession", payload: {} });
    const first = await inbox.handle(command);
    expect(first.kind).toBe("execute");
    if (first.kind !== "execute") return;
    revision = null;
    first.settle({ status: "accepted" });
    const retry = await inbox.handle(command);
    expect(retry.ack.status).toBe("duplicate");
    expect(prepareDecision).toHaveBeenCalledTimes(1);
  });
  it("legal command → accepted, revisionAtDecision = current revision", async () => {
    const inbox = new CommandInbox(makeHost());
    const outcome = await inbox.handle(envelope());
    expect(outcome.kind).toBe("execute");
    if (outcome.kind !== "execute") return;
    expect(outcome.ack).toEqual({
      commandId: "cmd-1",
      status: "accepted",
      revisionAtDecision: 7,
    });
  });

  it("payload illegal → rejected proto.invalidPayload", async () => {
    const inbox = new CommandInbox(makeHost());
    const outcome = await inbox.handle(envelope({ payload: { nope: true } }));
    expect(outcome.kind).toBe("ack");
    if (outcome.kind !== "ack") return;
    expect(outcome.ack.status).toBe("rejected");
    expect(outcome.ack.reasonCode).toBe("proto.invalidPayload");
  });

  it("Unknown session → rejected proto.sessionNotFound", async () => {
    const inbox = new CommandInbox(makeHost({ getRevision: () => null }));
    const outcome = await inbox.handle(envelope());
    expect(outcome.kind).toBe("ack");
    if (outcome.kind !== "ack") return;
    expect(outcome.ack.reasonCode).toBe("proto.sessionNotFound");
  });

  it("CAS command is missing revision/epoch → invalid; old epoch takes precedence over old revision stable stale", async () => {
    const inbox = new CommandInbox(makeHost());
    const missing = await inbox.handle(
      envelope({ type: "setAutoDrain", payload: { autoDrain: true } }),
    );
    expect(missing.kind).toBe("ack");
    if (missing.kind !== "ack") return;
    expect(missing.ack.reasonCode).toBe("proto.invalidPayload");

    const stale = await inbox.handle(
      envelope({
        commandId: "cmd-2",
        type: "retryTurn",
        payload: { target: { rowId: 4, entityId: "entity-4" } },
        baseRevision: 3,
        baseLogEpoch: "epoch-old",
      }),
    );
    expect(stale.kind).toBe("ack");
    if (stale.kind !== "ack") return;
    expect(stale.ack.status).toBe("stale");
    expect(stale.ack.reasonCode).toBe("proto.staleLogEpoch");
    expect(stale.ack.revisionAtDecision).toBe(7);

    const staleRevision = await inbox.handle(
      envelope({
        commandId: "cmd-3",
        type: "retryTurn",
        payload: { target: { rowId: 4, entityId: "entity-4" } },
        baseRevision: 3,
        baseLogEpoch: "epoch-current",
      }),
    );
    expect(staleRevision.kind).toBe("ack");
    if (staleRevision.kind === "ack") {
      expect(staleRevision.ack).toMatchObject({
        status: "stale",
        reasonCode: "proto.staleRevision",
      });
    }
  });

  it("row target entity mismatch stale; current entity but action is not available rejected", async () => {
    const inbox = new CommandInbox(
      makeHost({
        validateRowTarget: (env) => {
          const target = (env.payload as { target: { entityId: string } }).target;
          return target.entityId === "entity-current"
            ? { verdict: "reject", reasonCode: "guard.actionUnavailable" }
            : { verdict: "stale", reasonCode: "proto.staleTarget" };
        },
      }),
    );
    const targetEnvelope = (commandId: string, entityId: string): CommandEnvelope =>
      envelope({
        commandId,
        type: "retryTurn",
        payload: { target: { rowId: 8, entityId } },
        baseRevision: 7,
        baseLogEpoch: "epoch-current",
      });

    const stale = await inbox.handle(targetEnvelope("cmd-stale-target", "entity-reused"));
    expect(stale.kind).toBe("ack");
    if (stale.kind === "ack") {
      expect(stale.ack).toMatchObject({
        status: "stale",
        reasonCode: "proto.staleTarget",
      });
    }
    const rejected = await inbox.handle(targetEnvelope("cmd-no-action", "entity-current"));
    expect(rejected.kind).toBe("ack");
    if (rejected.kind === "ack") {
      expect(rejected.ack).toMatchObject({
        status: "rejected",
        reasonCode: "guard.actionUnavailable",
      });
    }
  });

  it("guard reject / noop transparent transmission according to host decision (late arrival stop = noop, §6.3)", async () => {
    const inbox = new CommandInbox(
      makeHost({
        guard: (env) =>
          env.type === "stop"
            ? { verdict: "noop", reasonCode: "proto.alreadyStopping" }
            : { verdict: "reject", reasonCode: "guard.latestQueryEditOnly" },
      }),
    );
    const noop = await inbox.handle(envelope({ type: "stop", payload: {} }));
    expect(noop.kind).toBe("ack");
    if (noop.kind !== "ack") return;
    expect(noop.ack.status).toBe("noop");
    expect(noop.ack.reasonCode).toBe("proto.alreadyStopping");

    const rejected = await inbox.handle(envelope({ commandId: "cmd-2" }));
    expect(rejected.kind).toBe("ack");
    if (rejected.kind !== "ack") return;
    expect(rejected.ack.status).toBe("rejected");
    expect(rejected.ack.reasonCode).toBe("guard.latestQueryEditOnly");
  });
});

describe("CommandInbox idempotent (§6.2/§6.3)", () => {
  it("App-control returns conflict with the same key but different content, retaining the original ACK and side effects.", async () => {
    const inbox = new CommandInbox(makeHost());
    const request = envelope({ commandId: "app-control-reused-request" });
    const first = await inbox.handle(request);
    expect(first.kind).toBe("execute");
    if (first.kind !== "execute") return;
    first.settle({
      status: "accepted",
      result: { type: "inputAccepted", delivery: "startNow", queueItemId: "input-original" },
    });

    const conflict = await inbox.handle({ ...request, payload: { text: "different prompt" } });
    expect(conflict).toMatchObject({
      kind: "ack",
      ack: { status: "rejected", reasonCode: "proto.commandConflict" },
    });
    const retry = await inbox.handle({ ...request, issuedAt: 2 });
    expect(retry.ack).toMatchObject({
      status: "duplicate",
      result: { type: "inputAccepted", queueItemId: "input-original" },
    });
    expect(
      (await inbox.query([{ sessionId: request.sessionId, commandId: request.commandId }]))[0]
        ?.result,
    ).toEqual({ ...retry.ack, status: "accepted" });
  });

  it("App-control content conflict in transit cannot share the original final-result", async () => {
    const inbox = new CommandInbox(makeHost());
    const request = envelope({ commandId: "app-control-in-flight" });
    const first = await inbox.handle(request);
    expect(first.kind).toBe("execute");
    if (first.kind !== "execute") return;
    const conflict = inbox.handle({ ...request, payload: { text: "different prompt" } });
    first.settle({ status: "accepted" });
    expect(await conflict).toMatchObject({
      kind: "ack",
      ack: { status: "rejected", reasonCode: "proto.commandConflict" },
    });
  });

  it("app-control content summary ignores retry time, CAS water level, and JSON field order", async () => {
    const inbox = new CommandInbox(makeHost());
    const request = envelope({
      commandId: "app-control-retry",
      payload: { text: "hello", requestedDelivery: "queue" },
    });
    const first = await inbox.handle(request);
    expect(first.kind).toBe("execute");
    if (first.kind !== "execute") return;
    first.settle({ status: "accepted" });
    const retry = await inbox.handle({
      ...request,
      issuedAt: 99,
      baseRevision: 42,
      payload: { requestedDelivery: "queue", text: "hello" },
    });
    expect(retry.ack.status).toBe("duplicate");
  });

  // Session Tool Design 0.6: The project roots change between two retries, and the Host is different according to the additional directories filled in by the roots at that time;
  // The execution context added during such dispatch does not belong to the caller's request, and the same creation request cannot become a conflict.
  it("app-control createSession retry ignores the execution context filled in by Host and still verifies the caller's request", async () => {
    const inbox = new CommandInbox(makeHost());
    const payload = {
      sessionId: "sess-reserved",
      workspaceId: "/project/main",
      firstInput: { text: "hello", mode: "build" },
      additionalDirectories: [],
      dynamicWorkflowEnabled: true,
      dynamicWorkflowMode: "onDemand",
    };
    const request = envelope({
      commandId: "app-control-create-retry",
      sessionId: null,
      type: "createSession",
      payload,
    });
    const first = await inbox.handle(request);
    expect(first.kind).toBe("execute");
    if (first.kind !== "execute") return;
    first.settle({ status: "accepted" });
    const retry = await inbox.handle({
      ...request,
      payload: {
        ...payload,
        additionalDirectories: ["/project/second"],
        dynamicWorkflowEnabled: false,
        dynamicWorkflowMode: undefined,
        offPeakToolEnabled: true,
      },
    });
    expect(retry.ack.status).toBe("duplicate");
    for (const changed of [
      { ...payload, firstInput: { text: "different prompt", mode: "build" } },
      { ...payload, workspaceId: "/project/second" },
      { ...payload, sessionId: "sess-other" },
    ]) {
      expect((await inbox.handle({ ...request, payload: changed })).ack.reasonCode).toBe(
        "proto.commandConflict",
      );
    }
  });

  it.each(["in-flight", "settled"] as const)(
    "app-control %s retry ignores a renamed source session but still verifies the source identity and body",
    async (state) => {
      const inbox = new CommandInbox(makeHost());
      const source = { kind: "session", sessionId: "caller", title: "original title" };
      const payload = { text: "hello", requestedDelivery: "queue", source };
      const request = envelope({ commandId: "app-control-source-retry", payload });
      const first = await inbox.handle(request);
      expect(first.kind).toBe("execute");
      if (first.kind !== "execute") return;
      if (state === "settled") first.settle({ status: "accepted" });
      const retry = inbox.handle({
        ...request,
        payload: { ...payload, source: { ...source, title: "auto-generated new title" } },
      });
      if (state === "in-flight") first.settle({ status: "accepted" });
      expect((await retry).ack.status).toBe("duplicate");
      expect(first.envelope.payload).toEqual(payload);
      for (const changed of [
        { ...payload, source: { ...source, sessionId: "another-caller" } },
        { ...payload, source: { kind: "genUi", path: "/project/view.html", title: source.title } },
        { ...payload, text: "different prompt" },
      ]) {
        expect((await inbox.handle({ ...request, payload: changed })).ack.reasonCode).toBe(
          "proto.commandConflict",
        );
      }
    },
  );

  it.each(["sendText", "createSession"] as const)(
    "the extension source participates in %s request identity: the same source retried is a duplicate, while changing the plugin or dropping the source conflicts",
    async (type) => {
      // Plugins that retry with the same requestId will only get one message (extension-host §17.10 P3c); pluginId is the source identity.
      // The extended write is dispatched by the app-control facade, and the commandId is prefixed with app-control- before entering the request identity comparison.
      const inbox = new CommandInbox(makeHost());
      const source = { kind: "extension", pluginId: "gitlab@pixcode-plugins-example" };
      const withSource = (value: unknown) =>
        type === "sendText"
          ? { text: "hello", requestedDelivery: "queue", ...(value ? { source: value } : {}) }
          : {
              workspaceId: "/workspace",
              firstInput: { text: "hello", ...(value ? { source: value } : {}) },
            };
      const request = envelope({
        commandId: `app-control-extension-source-${type}`,
        type,
        sessionId: type === "sendText" ? "s-1" : null,
        payload: withSource(source),
      });
      const first = await inbox.handle(request);
      expect(first.kind).toBe("execute");
      if (first.kind !== "execute") return;
      expect(first.envelope.payload).toEqual(withSource(source));
      first.settle({ status: "accepted" });
      expect((await inbox.handle(request)).ack.status).toBe("duplicate");
      for (const changed of [
        withSource({ ...source, pluginId: "jira@pixcode-plugins-example" }),
        withSource(undefined),
      ]) {
        expect((await inbox.handle({ ...request, payload: changed })).ack.reasonCode).toBe(
          "proto.commandConflict",
        );
      }
    },
  );

  it("app-control ignores single modelExecution credential rotation, still verifies explicit model and execution policy", async () => {
    const inbox = new CommandInbox(makeHost());
    const request = envelope({
      commandId: "app-control-auth-retry",
      payload: {
        text: "hello",
        modelSelection: { providerId: "provider", modelId: "model", options: {} },
        modelExecution: { selectionScope: "execution", requestAuth: { apiKey: "old" } },
      },
    });
    const first = await inbox.handle(request);
    expect(first.kind).toBe("execute");
    if (first.kind !== "execute") return;
    first.settle({ status: "accepted" });
    expect(
      (
        await inbox.handle({
          ...request,
          payload: {
            ...(request.payload as object),
            modelExecution: {
              selectionScope: "execution",
              requestAuth: { apiKey: "rotated", headers: { authorization: "rotated" } },
            },
          },
        })
      ).ack.status,
    ).toBe("duplicate");
    expect(
      (
        await inbox.handle({
          ...request,
          payload: {
            ...(request.payload as object),
            modelSelection: { providerId: "provider", modelId: "other-model", options: {} },
          },
        })
      ).ack.reasonCode,
    ).toBe("proto.commandConflict");
    expect(
      (
        await inbox.handle({
          ...request,
          payload: {
            ...(request.payload as object),
            modelExecution: {
              selectionScope: "execution",
              subagents: { foregroundModel: "submission", background: "deny" },
            },
          },
        })
      ).ack.reasonCode,
    ).toBe("proto.commandConflict");
  });

  it("After app-control live pin and release pin, the original request is still verified, and the derived intent is not used to replace the original request.", async () => {
    const inbox = new CommandInbox(makeHost());
    const request = envelope({ commandId: "app-control-live" });
    const first = await inbox.handle(request);
    expect(first.kind).toBe("execute");
    if (first.kind !== "execute") return;
    inbox.pinLiveInput("s-1", intent(request.commandId));
    first.settle({ status: "accepted" });
    for (let index = 0; index <= PROTOCOL_V4_LIMITS.idempotencyTablePerSession; index += 1) {
      await settleAccepted(inbox, `app-control-churn-${index}`);
    }
    const changed = { ...request, type: "stop", payload: {} };
    expect((await inbox.handle(changed)).ack).toMatchObject({
      status: "rejected",
      reasonCode: "proto.commandConflict",
    });
    inbox.releaseLiveInput({ sessionId: "s-1", commandId: request.commandId });
    expect((await inbox.handle(changed)).ack.reasonCode).toBe("proto.commandConflict");
    expect((await inbox.handle({ ...request, issuedAt: 2 })).ack.status).toBe("duplicate");
  });

  it("When the app-control cold return source only receives ACK, it does not claim to have verified the content, nor does it mistakenly reject the original replay.", async () => {
    const inbox = new CommandInbox(
      makeHost({
        lookupTranscriptCommand: (key) => accepted(key.commandId),
      }),
    );
    const retry = await inbox.handle(envelope({ commandId: "app-control-cold-retry" }));
    expect(retry.ack.status).toBe("duplicate");
  });
  it("Same as commandId network retry: after settle → duplicate playback result without replaying side effects", async () => {
    const inbox = new CommandInbox(makeHost());
    const first = await inbox.handle(
      envelope({ type: "createSession", sessionId: null, payload: { workspaceId: "w" } }),
    );
    expect(first.kind).toBe("execute");
    if (first.kind !== "execute") return;
    first.settle({
      status: "accepted",
      result: { type: "createSession", sessionId: "s-new" },
    });

    const retry = await inbox.handle(
      envelope({ type: "createSession", sessionId: null, payload: { workspaceId: "w" } }),
    );
    expect(retry.kind).toBe("ack");
    if (retry.kind !== "ack") return;
    expect(retry.ack.status).toBe("duplicate");
    expect(retry.ack.result).toEqual({ type: "createSession", sessionId: "s-new" });
  });

  it("Repeatedly waiting for the same final-result promise in transit, and no initial ACK without result will be returned.", async () => {
    const inbox = new CommandInbox(makeHost());
    const first = await inbox.handle(envelope());
    expect(first.kind).toBe("execute");
    if (first.kind !== "execute") return;
    let retryResolved = false;
    const retryPromise = inbox.handle(envelope()).then((outcome) => {
      retryResolved = true;
      return outcome;
    });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(retryResolved).toBe(false);
    first.settle({
      status: "accepted",
      result: { type: "forkAssistant", sessionId: "fork-child" },
    });
    const retry = await retryPromise;
    expect(retry.kind).toBe("ack");
    if (retry.kind !== "ack") return;
    expect(retry.ack.status).toBe("duplicate");
    expect(retry.ack.result).toEqual({ type: "forkAssistant", sessionId: "fork-child" });
  });

  it("The noop conclusion is entered into the idempotent table: same as commandId to retry → duplicate carries the original reasonCode", async () => {
    const inbox = new CommandInbox(
      makeHost({
        guard: () => ({ verdict: "noop", reasonCode: "proto.alreadyResolved" }),
      }),
    );
    await inbox.handle(envelope());
    const retry = await inbox.handle(envelope());
    expect(retry.kind).toBe("ack");
    if (retry.kind !== "ack") return;
    expect(retry.ack.status).toBe("duplicate");
    expect(retry.ack.reasonCode).toBe("proto.alreadyResolved");
  });

  it("Idempotent table LRU: The oldest entry will be eliminated after more than 512 entries, and retransmission will no longer be duplicate.", async () => {
    const inbox = new CommandInbox(makeHost());
    const first = await inbox.handle(envelope({ commandId: "cmd-0" }));
    expect(first.kind).toBe("execute");
    if (first.kind === "execute") first.settle({ status: "accepted" });
    for (let i = 1; i <= PROTOCOL_V4_LIMITS.idempotencyTablePerSession; i += 1) {
      const outcome = await inbox.handle(envelope({ commandId: `cmd-${i}` }));
      if (outcome.kind === "execute") outcome.settle({ status: "accepted" });
    }
    const resent = await inbox.handle(envelope({ commandId: "cmd-0" }));
    // cmd-0 has been eliminated → will be re-accepted as a new command (transcript is a follow-up film).
    expect(resent.kind).toBe("execute");
  });

  it("Idempotent tables are isolated by session: different sessions have the same commandId and do not affect each other.", async () => {
    const inbox = new CommandInbox(makeHost());
    const [a, b] = await Promise.all([
      inbox.handle(envelope({ sessionId: "s-1" })),
      inbox.handle(envelope({ sessionId: "s-2" })),
    ]);
    expect(a.kind).toBe("execute");
    expect(b.kind).toBe("execute");
  });
});

function accepted(commandId: string, revisionAtDecision = 7): CommandAck {
  return { commandId, status: "accepted", revisionAtDecision };
}

function intent(commandId: string): ConversationInputIntent {
  return {
    sourceCommandId: commandId,
    queueItemId: `queue-${commandId}`,
    clientId: "client-a",
    kind: "sendText",
    text: `text-${commandId}`,
    attachments: [],
    delivery: { requested: "queue", admitted: "queue" },
    order: { admissionSeq: 1, queuePosition: 0 },
    steer: { state: "notRequested" },
    dispatch: { state: "queued" },
    admittedAt: 1,
  };
}

async function settleAccepted(inbox: CommandInbox, commandId: string): Promise<void> {
  const outcome = await inbox.handle(envelope({ commandId }));
  expect(outcome.kind).toBe("execute");
  if (outcome.kind === "execute") outcome.settle({ status: "accepted" });
}

describe("CommandInbox pinned facts and persistence fallback (§7.3)", () => {
  it("Session deactivation only clears the settled/admission memory, and in-flight pin will refuse to clear it.", async () => {
    const inbox = new CommandInbox(makeHost());
    const settled = await inbox.handle(envelope({ commandId: "settled-before-deactivate" }));
    expect(settled.kind).toBe("execute");
    if (settled.kind === "execute") settled.settle({ status: "accepted" });

    const running = await inbox.handle(envelope({ commandId: "running-during-deactivate" }));
    expect(running.kind).toBe("execute");
    expect(inbox.hasPinnedSessionState("s-1")).toBe(true);
    expect(inbox.clearSession("s-1")).toBe(false);

    if (running.kind === "execute") running.settle({ status: "accepted" });
    expect(inbox.hasPinnedSessionState("s-1")).toBe(false);
    expect(inbox.clearSession("s-1")).toBe(true);

    const afterColdStart = await inbox.handle(envelope({ commandId: "settled-before-deactivate" }));
    expect(afterColdStart.kind).toBe("execute");
    if (afterColdStart.kind === "execute") {
      expect(afterColdStart.admissionSeq).toBe(1);
      afterColdStart.settle({ status: "accepted" });
    }
  });

  it(">512 After settled churn, the new in-flight is still pinned, and the query will not be unknown.", async () => {
    const inbox = new CommandInbox(makeHost());
    for (let i = 0; i <= PROTOCOL_V4_LIMITS.idempotencyTablePerSession; i += 1) {
      await settleAccepted(inbox, `settled-${i}`);
    }
    const running = await inbox.handle(envelope({ commandId: "running-pinned" }));
    expect(running.kind).toBe("execute");

    const queryPromise = inbox.query([{ sessionId: "s-1", commandId: "running-pinned" }]);
    if (running.kind === "execute") {
      running.settle({
        status: "accepted",
        result: { type: "forkAssistant", sessionId: "fork-child" },
      });
    }
    const [query] = await queryPromise;
    expect(query?.result).toEqual({
      ...accepted("running-pinned"),
      result: { type: "forkAssistant", sessionId: "fork-child" },
    });
  });

  it("live queue/guide fact will not be eliminated in subsequent >512 settled churn", async () => {
    const inbox = new CommandInbox(makeHost());
    const live = await inbox.handle(envelope({ commandId: "live-pinned" }));
    expect(live.kind).toBe("execute");
    if (live.kind !== "execute") return;
    inbox.pinLiveInput("s-1", intent("live-pinned"));
    live.settle({ status: "accepted" });

    for (let i = 0; i <= PROTOCOL_V4_LIMITS.idempotencyTablePerSession; i += 1) {
      await settleAccepted(inbox, `after-live-${i}`);
    }
    const [query] = await inbox.query([{ sessionId: "s-1", commandId: "live-pinned" }]);
    expect(query?.result).toEqual(accepted("live-pinned"));
  });

  it("After settled LRU is eliminated, execute returns the source transcript first and does not execute it again.", async () => {
    let transcriptVisible = false;
    const lookupTranscriptCommand = vi.fn((key: { commandId: string }) =>
      transcriptVisible && key.commandId === "evicted" ? accepted("evicted", 2) : null,
    );
    const inbox = new CommandInbox(makeHost({ lookupTranscriptCommand }));
    await settleAccepted(inbox, "evicted");
    for (let i = 0; i < PROTOCOL_V4_LIMITS.idempotencyTablePerSession; i += 1) {
      await settleAccepted(inbox, `churn-${i}`);
    }
    transcriptVisible = true;

    const retry = await inbox.handle(envelope({ commandId: "evicted" }));
    expect(retry.kind).toBe("ack");
    if (retry.kind === "ack") {
      expect(retry.ack).toMatchObject({ status: "duplicate", revisionAtDecision: 2 });
    }
    expect(lookupTranscriptCommand).toHaveBeenCalledWith({
      sessionId: "s-1",
      commandId: "evicted",
    });
  });

  it("The queue input deleted by the user hits durable canceled after >512 LRU churn and will no longer be executed.", async () => {
    let cancelledVisible = false;
    const cancelled: CommandAck = {
      commandId: "removed-input",
      status: "failed",
      reasonCode: "fault.command.inputCancelled",
      revisionAtDecision: 0,
    };
    const lookupDiscardedCommand = vi.fn((key: { commandId: string }) =>
      cancelledVisible && key.commandId === "removed-input" ? cancelled : null,
    );
    const inbox = new CommandInbox(makeHost({ lookupDiscardedCommand }));
    await settleAccepted(inbox, "removed-input");
    for (let i = 0; i <= PROTOCOL_V4_LIMITS.idempotencyTablePerSession; i += 1) {
      await settleAccepted(inbox, `removed-churn-${i}`);
    }
    cancelledVisible = true;

    const retry = await inbox.handle(envelope({ commandId: "removed-input" }));
    expect(retry.kind).toBe("ack");
    if (retry.kind === "ack") expect(retry.ack).toEqual(cancelled);
    expect(lookupDiscardedCommand).toHaveBeenCalledWith({
      sessionId: "s-1",
      commandId: "removed-input",
    });
  });

  it("The persistence priority is fixed as transcript → marker → child → discarded → unknown", async () => {
    const calls: string[] = [];
    const found = (source: string, result: CommandAck | null) => async () => {
      calls.push(source);
      return result;
    };
    const queryWith = async (hits: Partial<Record<string, CommandAck>>) => {
      calls.length = 0;
      const inbox = new CommandInbox(
        makeHost({
          lookupTranscriptCommand: found("transcript", hits.transcript ?? null),
          lookupTimelineCommand: found("marker", hits.marker ?? null),
          lookupChildCommand: found("child", hits.child ?? null),
          lookupDiscardedCommand: found("discarded", hits.discarded ?? null),
        }),
      );
      return (await inbox.query([{ sessionId: "s-1", commandId: "exact-id" }]))[0]?.result;
    };

    expect(
      await queryWith({ transcript: accepted("exact-id", 1), marker: accepted("exact-id", 2) }),
    ).toMatchObject({ revisionAtDecision: 1 });
    expect(calls).toEqual(["transcript"]);

    expect(
      await queryWith({ marker: accepted("exact-id", 2), child: accepted("exact-id", 3) }),
    ).toMatchObject({ revisionAtDecision: 2 });
    expect(calls).toEqual(["transcript", "marker"]);

    expect(
      await queryWith({ child: accepted("exact-id", 3), discarded: accepted("exact-id", 4) }),
    ).toMatchObject({ revisionAtDecision: 3 });
    expect(calls).toEqual(["transcript", "marker", "child"]);

    const discarded = {
      commandId: "exact-id",
      status: "failed" as const,
      reasonCode: "fault.command.inputDiscardedOnRestart",
      revisionAtDecision: 4,
    };
    expect(await queryWith({ discarded })).toEqual(discarded);
    expect(calls).toEqual(["transcript", "marker", "child", "discarded"]);

    expect(await queryWith({})).toBe("unknown");
    expect(calls).toEqual(["transcript", "marker", "child", "discarded"]);
  });

  it("unknown is not cached, and subsequent incremental index hits can be directly converged.", async () => {
    let result: CommandAck | null = null;
    const inbox = new CommandInbox(makeHost({ lookupTranscriptCommand: () => result }));
    const key = { sessionId: "s-1", commandId: "later" };
    expect((await inbox.query([key]))[0]?.result).toBe("unknown");
    result = accepted("later");
    expect((await inbox.query([key]))[0]?.result).toEqual(accepted("later"));
  });

  it("Persistent read failure explicitly returns fault.command.queryUnavailable", async () => {
    const inbox = new CommandInbox(
      makeHost({
        lookupTranscriptCommand: () => Promise.reject(new Error("sqlite busy")),
      }),
    );
    const [query] = await inbox.query([{ sessionId: "s-1", commandId: "cmd-error" }]);
    expect(query?.result).toEqual({
      commandId: "cmd-error",
      status: "failed",
      reasonCode: "fault.command.queryUnavailable",
      revisionAtDecision: 7,
    });
  });

  it("failed settled retry remains failed and is not overwritten by duplicate", async () => {
    const inbox = new CommandInbox(makeHost());
    const first = await inbox.handle(envelope({ commandId: "failed-once" }));
    expect(first.kind).toBe("execute");
    if (first.kind !== "execute") return;
    first.settle({ status: "failed", reasonCode: "fault.command.executionFailed" });

    const retry = await inbox.handle(envelope({ commandId: "failed-once" }));
    expect(retry.kind).toBe("ack");
    if (retry.kind === "ack") {
      expect(retry.ack).toMatchObject({
        status: "failed",
        reasonCode: "fault.command.executionFailed",
      });
    }
  });

  it("fork/create child metadata replays the original child sessionId and does not create a second child", async () => {
    const childFacts = new Map([
      [
        "s-1\0fork-command",
        {
          commandId: "fork-command",
          status: "accepted" as const,
          revisionAtDecision: 9,
          result: { type: "forkAssistant" as const, sessionId: "fork-child" },
        },
      ],
      [
        "@global\0create-command",
        {
          commandId: "create-command",
          status: "accepted" as const,
          revisionAtDecision: 0,
          result: { type: "createSession" as const, sessionId: "created-child" },
        },
      ],
    ]);
    const inbox = new CommandInbox(
      makeHost({
        lookupChildCommand: (key) =>
          childFacts.get(`${key.sessionId ?? "@global"}\0${key.commandId}`) ?? null,
      }),
    );

    const forkRetry = await inbox.handle(
      envelope({
        commandId: "fork-command",
        type: "forkAssistant",
        payload: { target: { rowId: 4, entityId: "assistant-4" } },
        baseRevision: 7,
        baseLogEpoch: "epoch-current",
      }),
    );
    const createRetry = await inbox.handle(
      envelope({
        commandId: "create-command",
        sessionId: null,
        type: "createSession",
        payload: { workspaceId: "/repo" },
      }),
    );
    expect(forkRetry.kind).toBe("ack");
    expect(createRetry.kind).toBe("ack");
    if (forkRetry.kind === "ack") {
      expect(forkRetry.ack.result).toEqual({ type: "forkAssistant", sessionId: "fork-child" });
    }
    if (createRetry.kind === "ack") {
      expect(createRetry.ack.result).toEqual({ type: "createSession", sessionId: "created-child" });
    }
  });
});

describe("CommandInbox single-flight and admission FIFO", () => {
  it("query + execute competes with key: query will not be unknown after execute pin, and will only be executed once if repeated.", async () => {
    let releaseLookup!: () => void;
    const lookupBlocked = new Promise<void>((resolve) => {
      releaseLookup = resolve;
    });
    let firstLookup = true;
    const inbox = new CommandInbox(
      makeHost({
        lookupTranscriptCommand: async () => {
          if (firstLookup) {
            firstLookup = false;
            await lookupBlocked;
          }
          return null;
        },
      }),
    );
    const raw = envelope({ commandId: "race" });
    const executePromise = inbox.handle(raw);
    const retryPromise = inbox.handle(raw);
    const queryPromise = inbox.query([{ sessionId: "s-1", commandId: "race" }]);
    releaseLookup();

    const execute = await executePromise;
    expect(execute.kind).toBe("execute");
    if (execute.kind === "execute") {
      execute.settle({
        status: "accepted",
        result: { type: "forkAssistant", sessionId: "race-child" },
      });
    }
    const [retry, query] = await Promise.all([retryPromise, queryPromise]);
    expect(retry.kind).toBe("ack");
    if (retry.kind === "ack") {
      expect(retry.ack).toEqual({
        ...accepted("race"),
        status: "duplicate",
        result: { type: "forkAssistant", sessionId: "race-child" },
      });
    }
    expect(query[0]?.result).toEqual({
      ...accepted("race"),
      result: { type: "forkAssistant", sessionId: "race-child" },
    });
  });

  it("The same session commandId is strictly FIFO, admissionSeq is monotonic; different sessions can be parallelized", async () => {
    const inbox = new CommandInbox(makeHost());
    const first = await inbox.handle(envelope({ commandId: "fifo-1" }));
    expect(first.kind).toBe("execute");
    if (first.kind !== "execute") return;
    expect(first.admissionSeq).toBe(1);

    let sameSessionResolved = false;
    const sameSession = inbox.handle(envelope({ commandId: "fifo-2" })).then((outcome) => {
      sameSessionResolved = true;
      return outcome;
    });
    await Promise.resolve();
    expect(sameSessionResolved).toBe(false);

    const otherSession = await inbox.handle(
      envelope({ sessionId: "s-2", commandId: "parallel-1" }),
    );
    expect(otherSession.kind).toBe("execute");
    if (otherSession.kind === "execute") {
      expect(otherSession.admissionSeq).toBe(1);
      otherSession.settle({ status: "accepted" });
    }

    first.settle({ status: "accepted" });
    const second = await sameSession;
    expect(second.kind).toBe("execute");
    if (second.kind === "execute") {
      expect(second.admissionSeq).toBe(2);
      second.settle({ status: "accepted" });
    }
  });

  it("Failed settle also releases the session FIFO, and subsequent commands will not deadlock.", async () => {
    const inbox = new CommandInbox(makeHost());
    const first = await inbox.handle(envelope({ commandId: "fifo-failed-1" }));
    expect(first.kind).toBe("execute");
    if (first.kind !== "execute") return;
    let secondResolved = false;
    const secondPromise = inbox
      .handle(envelope({ commandId: "fifo-after-failed-2" }))
      .then((outcome) => {
        secondResolved = true;
        return outcome;
      });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(secondResolved).toBe(false);

    first.settle({
      status: "failed",
      reasonCode: "fault.command.executionFailed",
    });
    const second = await secondPromise;
    expect(second.kind).toBe("execute");
    if (second.kind === "execute") second.settle({ status: "accepted" });
  });
});
