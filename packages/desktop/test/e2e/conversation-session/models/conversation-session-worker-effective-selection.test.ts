import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { encodeCustomModelValue, generateTraceId } from "@pixcode/shared";
import { createWorkerSelectionIntegration } from "#e2e/helpers/worker-selection-integration";
import {
  createBotsServiceHarness,
  createFeishuConfig,
} from "#e2e/bots/helpers/bots-service-harness";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import {
  restartIntoWorkspace,
  seedAccountProviderConnectionSelection,
  seedAccountProviderOAuthCredential,
  E2E_PLAN_NON_DEFAULT_MODEL,
} from "#e2e/helpers/model-provider-restart";
import {
  UPSTREAM_MODEL,
  UPSTREAM_PROVIDER_ID,
  UPSTREAM_THOUGHT_LEVEL,
} from "#e2e/helpers/upstream-provider";
import {
  prepareV4ConversationE2E,
  sendV4PromptAndWaitAccepted,
  switchV4Model,
  waitForV4AssistantMessageContaining,
} from "#e2e/helpers/v4-conversation";

const profileName = "e2e-worker-account-reviewer";
const parentMarker = "E2E_W99_EXPLICIT_PARENT";
const childMarker = "E2E_W99_EXPLICIT_CHILD";
const finalMarker = "E2E_W99_PARENT_DONE";

describe("Todo99 Worker effectively selects real execution", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("W99-E01: The explicit subagent is executed according to the current Team of the Worker, and the original profile and parent model remain unchanged.", async function () {
    this.timeout(180000);
    const paths = getE2EAppDataPaths();
    const profilePath = join(paths.storageRoot, "agents", `${profileName}.md`);
    const originalProfile = [
      "---",
      `name: ${profileName}`,
      "description: Review the requested marker with the configured account model.",
      `model: ${encodeCustomModelValue("e2e-account-individual-coding-plan", E2E_PLAN_NON_DEFAULT_MODEL)}`,
      "thoughtLevel: high",
      "tools: Read",
      "maxTurns: 1",
      "---",
      "Reply only with the requested marker.",
      "",
    ].join("\n");
    await prepareV4ConversationE2E();
    await restartIntoWorkspace({
      afterElectronProcessExit: async () => {
        await seedAccountProviderConnectionSelection({
          kind: "team-coding-plan",
          productId: "product-team-a",
          organizationId: "org-team-a",
          projectId: "proj-team-a",
        });
        await seedAccountProviderOAuthCredential();
        await mkdir(join(paths.storageRoot, "agents"), { recursive: true });
        await writeFile(profilePath, originalProfile, "utf8");
      },
    });
    await switchV4Model(UPSTREAM_PROVIDER_ID, UPSTREAM_MODEL, UPSTREAM_THOUGHT_LEVEL);
    await sendV4PromptAndWaitAccepted(
      `${parentMarker}: Use Agent with subagent_type ${profileName}, then report the result.`,
      parentMarker,
      "parent session did not accept the input",
    );
    await waitForV4AssistantMessageContaining(finalMarker);

    // Read the model-io written by the real adapter, without using the helper return value to pretend to be a child request.
    const records = await readModelIoRecords();
    const child = records.find(
      (record) =>
        record.querySource === "subagent" && JSON.stringify(record.request).includes(childMarker),
    );
    expect(child?.model).toEqual({
      providerId: "e2e-account-team-coding-plan",
      modelId: E2E_PLAN_NON_DEFAULT_MODEL,
    });
    expect(child?.request.body).toMatchObject({
      model: E2E_PLAN_NON_DEFAULT_MODEL,
      output_config: { effort: "high" },
    });
    expect(child?.error).toBeUndefined();
    const parent = records.filter(
      (record) =>
        record.querySource === "main_turn" && JSON.stringify(record.request).includes(parentMarker),
    );
    expect(parent.length).toBeGreaterThanOrEqual(2);
    expect(parent.every((record) => record.model.providerId === UPSTREAM_PROVIDER_ID)).toBe(true);
    expect(await readFile(profilePath, "utf8")).toBe(originalProfile);
  });

  it("W99-E02/03/06: Binding Bot's Next Round, Attachment and Immediate Settings Through Real Host/Worker", async function () {
    this.timeout(180000);
    const host = await createWorkerSelectionIntegration();
    try {
      const original = {
        providerId: "e2e-account-individual-coding-plan",
        modelId: E2E_PLAN_NON_DEFAULT_MODEL,
        options: { reasoningLevel: "high" },
      };
      const effective = {
        ...original,
        providerId: "e2e-account-team-coding-plan",
      };
      const created = await host.task.createTask({
        workspacePath: host.workspacePath,
        modelSelection: original,
        deferPersistenceUntilFirstPrompt: true,
      });
      const target = { workspacePath: host.workspacePath, sessionId: created.taskId };
      const harness = createBotsServiceHarness({
        config: createFeishuConfig(),
        state: {
          version: 3,
          bots: {
            "feishu-e2e": {
              botId: "feishu-e2e",
              workspacePath: host.workspacePath,
              mode: "task",
              activeTaskId: created.taskId,
              updatedAt: 1,
            },
          },
        },
        modelSelectionService: host.modelSelectionService,
      });
      // Only replace the task port of the test harness; the following reads, commands, sends, and subscriptions are all production adapters.
      Object.assign(harness.pixcodeTaskService, host.task);
      const sendBot = (text: string) =>
        harness.service.handleInboundMessage({
          botId: "feishu-e2e",
          actor: {
            provider: "feishu",
            botId: "feishu-e2e",
            providerUserId: "ou_e2e_user",
            chatType: "private",
          },
          text,
        });
      const debugDir = join(host.home, ".pixcode/cli/debug");
      async function waitRequest(marker: string) {
        let result: ModelIoRecord | undefined;
        await browser.waitUntil(
          async () => {
            result = (await readModelIoRecords(debugDir)).find(
              (record) =>
                record.querySource === "main_turn" &&
                JSON.stringify(record.request).includes(marker),
            );
            return Boolean(result);
          },
          { timeout: 30000, timeoutMsg: `missing real request ${marker}` },
        );
        await browser
          .waitUntil(async () => (await host.agent.readSession(target)).session.status === "idle", {
            timeout: 15000,
            timeoutMsg: "previous turn did not finish",
          })
          .catch(async (error) => {
            await logWorkerFailure(host, target, marker);
            throw error;
          });
        return result!;
      }
      try {
        await host.task.sendPrompt({
          taskId: created.taskId,
          content: "E2E_W99_BOT_INITIAL",
          traceId: generateTraceId("w99"),
          modelSelection: original,
        });
        expect((await waitRequest("E2E_W99_BOT_INITIAL")).model.providerId).toBe(
          original.providerId,
        );
        await host.selectAccount(effective.providerId);
        expect(await host.task.getTaskModelSelection({ taskId: created.taskId })).toEqual(original);
        await sendBot("E2E_W99_BOT_NEXT");
        const next = await waitRequest("E2E_W99_BOT_NEXT");
        expect(next.model.providerId).toBe(effective.providerId);
        expect(next.request.body).toMatchObject({ output_config: { effort: "high" } });
        expect(harness.readState().bots["feishu-e2e"]?.draftOptions).toBeUndefined();

        await sendBot(`/model ${encodeCustomModelValue(effective.providerId, effective.modelId)}`);
        expect(
          (await host.task.getTaskModelSelection({ taskId: created.taskId }))?.options
            ?.reasoningLevel,
        ).toBe("max");
        // Setting the gear individually is a submitted Session command and must be saved immediately without waiting for the next message.
        await sendBot("/think low");
        expect(await host.task.getTaskModelSelection({ taskId: created.taskId })).toEqual({
          ...effective,
          options: { reasoningLevel: "low" },
        });
        // To actually exit the Worker and then resume it, you cannot rely solely on memory reading from the same process to prove immediate persistence.
        await host.agent.disposeWorkspace({ workspacePath: host.workspacePath });
        await host.task.resumeTask({ taskId: created.taskId, workspacePath: host.workspacePath });
        expect(await host.task.getTaskModelSelection({ taskId: created.taskId })).toEqual({
          ...effective,
          options: { reasoningLevel: "low" },
        });
        await expect(
          host.task.setModel({
            taskId: created.taskId,
            traceId: generateTraceId("w99"),
            modelSelection: { ...effective, options: { reasoningLevel: "invalid" } },
          }),
        ).rejects.toThrow();
        expect(
          (await host.task.getTaskModelSelection({ taskId: created.taskId }))?.options
            ?.reasoningLevel,
        ).toBe("low");

        // Session is currently low; this time it has been fixed to high, and the attachment branch cannot return to the old Session selection.
        await host.task.sendPrompt({
          taskId: created.taskId,
          content: "E2E_W99_ATTACHMENT",
          traceId: generateTraceId("w99"),
          modelSelection: effective,
          modelExecution: { selectionScope: "execution", memoryExtraction: "skip" },
          attachments: [
            {
              kind: "file",
              filename: "first.txt",
              mimeType: "text/plain",
              sizeBytes: 5,
              textContent: "FIRST",
            },
            {
              kind: "file",
              filename: "second.txt",
              mimeType: "text/plain",
              sizeBytes: 6,
              textContent: "SECOND",
            },
          ],
        });
        const attached = await waitRequest("E2E_W99_ATTACHMENT");
        expect(attached.model.providerId).toBe(effective.providerId);
        expect(attached.request.body).toMatchObject({ output_config: { effort: "high" } });
        const body = JSON.stringify(attached.request.body);
        expect(body.indexOf("FIRST")).toBeGreaterThanOrEqual(0);
        expect(body.indexOf("SECOND")).toBeGreaterThan(body.indexOf("FIRST"));
        expect(attached.error).toBeUndefined();
        expect(
          (await host.task.getTaskModelSelection({ taskId: created.taskId }))?.options
            ?.reasoningLevel,
        ).toBe("low");
      } finally {
        harness.service.disposeAll();
      }
    } finally {
      await host.dispose();
    }
  });

  it("W99-E04: Worker explicitly rejects new selections while leaving old state intact, and new submissions are executable after delivery", async function () {
    this.timeout(90000);
    const host = await createWorkerSelectionIntegration();
    try {
      const original = {
        providerId: "e2e-account-individual-coding-plan",
        modelId: E2E_PLAN_NON_DEFAULT_MODEL,
        options: { reasoningLevel: "high" },
      };
      const effective = {
        ...original,
        providerId: "e2e-account-team-coding-plan",
      };
      const created = await host.task.createTask({
        workspacePath: host.workspacePath,
        modelSelection: original,
        deferPersistenceUntilFirstPrompt: true,
      });
      const target = { workspacePath: host.workspacePath, sessionId: created.taskId };
      await host.task.sendPrompt({
        taskId: created.taskId,
        content: "E2E_W99_LAG_INITIAL",
        traceId: generateTraceId("w99"),
        modelSelection: original,
      });
      await browser
        .waitUntil(
          async () => {
            const snapshot = await host.agent.readSession(target);
            return snapshot.session.status === "idle" && snapshot.messages.length > 0;
          },
          { timeout: 30000, timeoutMsg: "initial execution in the old state did not complete" },
        )
        .catch(async (error) => {
          await logWorkerFailure(host, target, "E2E_W99_LAG_INITIAL");
          throw error;
        });
      await host.setDeliveryPaused(true);
      await host.selectAccount(effective.providerId);
      expect(
        (await host.modelSelectionService.getView({ selection: original })).effectiveSelection,
      ).toEqual(effective);
      const beforeRejected = await host.agent.readSession(target);
      // The current model admission was created before turn. The old use case waits for turn.failed and will correctly reject the ACK
      // Treated as a missing final state; here the admission root cause is verified, there are no new rounds, and subsequent complete deliveries and explicit new submissions are retained.
      await expect(
        host.task.sendPrompt({
          taskId: created.taskId,
          content: "E2E_W99_LAG_REJECT",
          traceId: generateTraceId("w99"),
          modelSelection: effective,
        }),
      ).rejects.toMatchObject({
        name: "PixCodeV4CommandRejectedError",
        ack: { status: "failed", reasonCode: "modelUnavailable" },
      });
      const afterRejected = await host.agent.readSession(target);
      expect(afterRejected.session.status).toBe("idle");
      expect(afterRejected.messages).toEqual(beforeRejected.messages);
      expect(
        (await readModelIoRecords(join(host.home, ".pixcode/cli/debug"))).some((record) =>
          JSON.stringify(record.request).includes("E2E_W99_LAG_REJECT"),
        ),
      ).toBe(false);
      expect(await host.task.getTaskModelSelection({ taskId: created.taskId })).toEqual(original);
      await host.setDeliveryPaused(false);
      // Reuse the existing read synchronization check and confirm the delivery before making a new submission; there is no waiting mechanism for ordinary sending.
      await host.agent.readSession(target);
      await host.task.sendPrompt({
        taskId: created.taskId,
        content: "E2E_W99_LAG_RECOVERED",
        traceId: generateTraceId("w99"),
        modelSelection: effective,
      });
      let records: ModelIoRecord[] = [];
      await browser.waitUntil(
        async () => {
          records = await readModelIoRecords(join(host.home, ".pixcode/cli/debug"));
          return records.some(
            (record) =>
              record.querySource === "main_turn" &&
              JSON.stringify(record.request).includes("E2E_W99_LAG_RECOVERED") &&
              record.model.providerId === effective.providerId &&
              !record.error,
          );
        },
        { timeout: 30000, timeoutMsg: "resubmission did not send a Team request" },
      );
    } finally {
      await host.dispose();
    }
  });
});

type ModelIoRecord = {
  querySource?: string;
  model: { providerId: string; modelId: string };
  request: { body?: unknown };
  error?: unknown;
};

async function logWorkerFailure(
  host: Awaited<ReturnType<typeof createWorkerSelectionIntegration>>,
  target: { workspacePath: string; sessionId: string },
  marker: string,
) {
  const snapshot = await host.agent.readSession(target);
  const events = await host.agent.readSessionEvents(target);
  const records = await readModelIoRecords(join(host.home, ".pixcode/cli/debug"));
  console.log(
    "E2E_WORKER_FAILURE",
    JSON.stringify({
      marker,
      status: snapshot.session.status,
      messageCount: snapshot.messages.length,
      failures: events.filter((event) => event.type === "turn.failed"),
      requests: records
        .filter((record) => JSON.stringify(record.request).includes(marker))
        .map((record) => ({ model: record.model, error: record.error })),
    }),
  );
}

async function readModelIoRecords(
  debugDir = join(getE2EAppDataPaths().storageRoot, "cli", "debug"),
): Promise<ModelIoRecord[]> {
  const records: ModelIoRecord[] = [];
  for (const file of await readdir(debugDir).catch(() => [])) {
    if (!file.startsWith("model-io-") || !file.endsWith(".jsonl")) continue;
    for (const line of (await readFile(join(debugDir, file), "utf8")).split("\n")) {
      if (line.trim()) records.push(JSON.parse(line) as ModelIoRecord);
    }
  }
  return records;
}
