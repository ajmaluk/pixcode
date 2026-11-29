import assert from "node:assert/strict";
import type { IPixCodeTaskService } from "@pixcode/services";
import type { BotProvider, PixCodeStreamEvent } from "@pixcode/shared";
import {
  createBotModelSelectionView,
  createBotsServiceHarness,
  createFeishuConfig,
  createRecordingFeishuFetch,
  readBotSyntheticFixture,
  type RecordedRequest,
} from "#e2e/bots/helpers/bots-service-harness";

type Prompt = Parameters<IPixCodeTaskService["sendPrompt"]>[0];
type Harness = ReturnType<typeof createBotsServiceHarness>;
type InboundAttachments = Parameters<Harness["service"]["handleInboundMessage"]>[0]["attachments"];

const TASK_ID = "task-e2e-bot";
// Typing of Telegram/WeChat continues to be sent every 4 seconds; the observation window must exceed one cycle to prove that it has stopped.
const TYPING_OBSERVE_MS = 5_000;
const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9xkAAAAASUVORK5CYII=";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Identify Typing requests by channel: Telegram sendChatAction, WeChat sendtyping, Feishu Typing reaction. */
function typingRequests(requests: RecordedRequest[]): RecordedRequest[] {
  return requests.filter((request) => /sendChatAction|\/sendtyping|\/reactions/u.test(request.url));
}

function feishuReactionDeletes(requests: RecordedRequest[]): number {
  return requests.filter((r) => r.url.includes("/reactions") && r.method === "DELETE").length;
}

function setupProvider(provider: BotProvider) {
  const requests: RecordedRequest[] = [];
  const feishuFetch = createRecordingFeishuFetch(requests);
  globalThis.fetch = async (input, init) => {
    if (provider === "feishu") {
      // The shared avatar matches /im/v1/messages first, reaction_id cannot be obtained by reaction POST, and deletion will be skipped;
      // The real Feishu returns reaction_id. Fill it in according to the real response to observe the deletion of Typing reaction.
      if (String(input).includes("/reactions") && init?.method === "POST") {
        requests.push({ url: String(input), method: "POST" });
        return Response.json({ code: 0, data: { reaction_id: "e2e-typing-reaction" } });
      }
      return feishuFetch(input, init);
    }
    requests.push({ url: String(input), method: init?.method ?? "GET" });
    // WeChat sendtyping needs to get typing_ticket first.
    return new Response(JSON.stringify({ ok: true, ret: 0, typing_ticket: "e2e-ticket" }));
  };
  const config = createFeishuConfig();
  const bot = {
    ...config.bots[0]!,
    provider,
    replyMode: provider === "feishu" ? ("streaming_card" as const) : ("assistant_changes" as const),
  };
  config.bots = [bot];
  // The chat resumption path requires that the session has a valid choice available; same binding method as BOT-E2E-BASIS-01.
  const view = createBotModelSelectionView();
  const selection = view.preferredSelection!;
  const broadcastEvents: string[] = [];
  const h = createBotsServiceHarness({
    config,
    modelSelectionService: {
      getView: async () => ({ ...view, effectiveSelection: selection }),
    },
    broadcastService: {
      send: async (message) => {
        const event = (message as { payload?: { event?: unknown } }).payload?.event;
        if (typeof event === "string") broadcastEvents.push(event);
      },
    },
  });
  h.pixcodeTaskService.getTaskModelSelection = async () => selection;
  // The task service avatar replies according to the CLI command ledger: Submitting the same commandId for the second time returns duplicate and does not open a new round.
  const admitted = new Set<string>();
  h.pixcodeTaskService.sendPrompt = async (params: Prompt) => {
    h.sendPromptCalls.push(params);
    const duplicate = admitted.has(params.traceId);
    admitted.add(params.traceId);
    return {
      commandId: params.traceId,
      status: duplicate ? "duplicate" : "accepted",
      revisionAtDecision: 1,
    };
  };
  let taskStatus = "running";
  h.pixcodeTaskService.getTaskSnapshot = async () => ({ meta: { status: taskStatus } });
  const replies: unknown[] = [];
  const send = async (
    providerMessageId: string,
    text: string,
    attachments?: InboundAttachments,
  ) => {
    replies.push(
      await h.service.handleInboundMessage({
        botId: bot.id,
        actor: {
          botId: bot.id,
          provider,
          providerUserId: bot.providerUserId!,
          chatType: "private",
          providerContextToken: "e2e-context",
          providerMessageId,
        },
        text,
        ...(attachments ? { attachments } : {}),
      }),
    );
  };
  const waitForPrompts = (count: number) =>
    browser.waitUntil(async () => h.sendPromptCalls.length >= count, {
      timeout: 10_000,
      timeoutMsg: `${provider} private-chat input was not submitted (attempt ${count}); replies: ${JSON.stringify(replies)}`,
    });
  const traceIdAt = (index: number) => (h.sendPromptCalls[index] as Prompt).traceId;
  // When the round initiated by the Bot itself has not ended, new private messages will be rejected by "task running"; online re-rolling occurs after the end of the round.
  const completeTurn = async (traceId: string) => {
    const emit = h.subscriptions[0]!.listener;
    const base = { taskId: TASK_ID, traceId, inputId: traceId };
    await emit({
      ...base,
      type: "task_run_started",
      startedAt: Date.now(),
      inputOrigin: "desktop",
    } as PixCodeStreamEvent);
    await emit({ ...base, type: "task_complete", stopReason: "end_turn" } as PixCodeStreamEvent);
  };
  return {
    h,
    requests,
    broadcastEvents,
    send,
    waitForPrompts,
    traceIdAt,
    completeTurn,
    setTaskStatus: (status: string) => {
      taskStatus = status;
    },
  };
}

describe("BOT-E2E-RD-01 private redelivery keeps one command id", () => {
  const originalFetch = globalThis.fetch;
  let harness: Harness | undefined;
  afterEach(async () => {
    await harness?.service.disposeAllAndWait();
    harness = undefined;
    globalThis.fetch = originalFetch;
  });

  for (const provider of ["feishu", "telegram", "weixin"] satisfies BotProvider[]) {
    it(`${provider}: an idle duplicate reuses the command id and settles typing and running state`, async () => {
      const fixture = await readBotSyntheticFixture("private-redelivery.json");
      assert.equal(fixture.caseId, "BOT-E2E-RD-01");
      const s = setupProvider(provider);
      harness = s.h;

      await s.send("e2e-message-a", `${fixture.promptMarker} A`);
      await s.waitForPrompts(1);
      await s.completeTurn(s.traceIdAt(0));
      s.setTaskStatus("completed");
      const deletesBefore = feishuReactionDeletes(s.requests);
      const eventsBefore = s.broadcastEvents.length;
      // Directly entering business processing is equivalent to re-investing after memory deduplication expires or when the cursor is not submitted.
      await s.send("e2e-message-a", `${fixture.promptMarker} A`);
      await s.waitForPrompts(2);
      assert.equal(
        s.traceIdAt(1),
        s.traceIdAt(0),
        "A redelivered message must reuse the same commandId",
      );

      // Duplicate does not open a new round and has no final event; the Bot must close itself according to the CLI snapshot (idle).
      await browser.waitUntil(
        async () => s.broadcastEvents.slice(eventsBefore).includes("completed"),
        {
          timeout: 5_000,
          timeoutMsg: `${provider} duplicate did not broadcast completed to Desktop`,
        },
      );
      if (provider === "feishu") {
        assert.ok(
          feishuReactionDeletes(s.requests) > deletesBefore,
          "Feishu duplicate handling must delete the Typing reaction",
        );
      } else {
        const settled = typingRequests(s.requests).length;
        await sleep(TYPING_OBSERVE_MS);
        assert.equal(
          typingRequests(s.requests).length,
          settled,
          `${provider} kept sending Typing after duplicate handling finished`,
        );
      }

      // Running flag cleared: The next new message will not be rejected by "task running" and use the new commandId.
      await s.send("e2e-message-b", `${fixture.promptMarker} B`);
      await s.waitForPrompts(3);
      assert.notEqual(s.traceIdAt(2), s.traceIdAt(0), "A new message must use a new commandId");
    });

    it(`${provider}: a duplicate while the task still runs keeps typing until that run ends`, async () => {
      const fixture = await readBotSyntheticFixture("private-redelivery.json");
      const s = setupProvider(provider);
      harness = s.h;

      await s.send("e2e-message-a", `${fixture.promptMarker} A`);
      await s.waitForPrompts(1);
      await s.completeTurn(s.traceIdAt(0));
      // The Bot's own round has ended, but there are other rounds running in the session (such as desktop queued input).
      s.setTaskStatus("running");
      const deletesBefore = feishuReactionDeletes(s.requests);
      const eventsBefore = s.broadcastEvents.length;
      await s.send("e2e-message-a", `${fixture.promptMarker} A`);
      await s.waitForPrompts(2);
      const typingAtDuplicate = typingRequests(s.requests).length;
      await sleep(TYPING_OBSERVE_MS);

      assert.ok(
        !s.broadcastEvents.slice(eventsBefore).includes("completed"),
        "completed must not be broadcast while the task is still running",
      );
      if (provider === "feishu") {
        assert.equal(
          feishuReactionDeletes(s.requests),
          deletesBefore,
          "Must not delete the reaction of a running task by mistake",
        );
      } else {
        assert.ok(
          typingRequests(s.requests).length > typingAtDuplicate,
          `${provider} Typing was stopped while the task was still running`,
        );
      }

      // After the current round of execution ends, clean up according to the original final state path.
      await s.completeTurn("e2e-other-running-turn");
      if (provider === "feishu") {
        assert.ok(
          feishuReactionDeletes(s.requests) > deletesBefore,
          "The reaction must be deleted after the terminal state",
        );
      } else {
        const settled = typingRequests(s.requests).length;
        await sleep(TYPING_OBSERVE_MS);
        assert.equal(
          typingRequests(s.requests).length,
          settled,
          `${provider} kept sending Typing after the terminal state`,
        );
      }
    });
  }

  it("attachment inputs keep a random command id on the legacy send path", async () => {
    const fixture = await readBotSyntheticFixture("private-redelivery.json");
    const s = setupProvider("feishu");
    harness = s.h;
    const attachments: InboundAttachments = [
      {
        id: "e2e-redelivery-attachment",
        kind: "image",
        filename: "redelivery.png",
        mimeType: "image/png",
        dataBase64: PNG_BASE64,
      },
    ];
    await s.send("e2e-message-attachment", `${fixture.promptMarker} file`, attachments);
    await s.waitForPrompts(1);
    await s.completeTurn(s.traceIdAt(0));
    s.setTaskStatus("completed");
    await s.send("e2e-message-attachment", `${fixture.promptMarker} file`, attachments);
    await s.waitForPrompts(2);
    // The old session/send does not deduplicate inputId; the fixed ID is not protected, and the two rounds share the same inputId.
    assert.ok(
      (s.h.sendPromptCalls[0] as Prompt).attachments?.length,
      "The first submission must include the attachment",
    );
    assert.notEqual(
      s.traceIdAt(1),
      s.traceIdAt(0),
      "Attachment input must keep a random commandId",
    );
  });
});
