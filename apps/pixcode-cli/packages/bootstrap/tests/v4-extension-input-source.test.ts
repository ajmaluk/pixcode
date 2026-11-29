// CLI acceptance of plugin source {kind:"extension"} (docs/design/v2/conversation-input-source.md):
// true sqlite sessionStore + PixCodeProtocolAgentServer + true app + blockable fake model.
// Coverage: capability bit; createSession.firstInput.source and sendText.source are dropped into the library, queued items and userInput lines are entered;
// Cold recovery keeps the source; the text does not generate the source; illegal sources are rejected entirely; the baseline schema is used to reproduce the reading results of the old App/old CLI.
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createSqliteSessionStore } from "@pixcode/adapters/storage";
import { pixcodeProtocolMethods, type PixCodeProtocolMessage } from "@pixcode/shared";
import {
  V4_METHODS,
  V4_NOTIFICATIONS,
  commandAckSchema,
  commandPayloadSchemas,
  conversationInputIntentSchema,
  conversationInputSourceSchema,
  conversationRowSchema,
  conversationSnapshotSchema,
  conversationTopic,
  conversationTopicFrameSchema,
  queueItemSchema,
  queueStateSchema,
  routedTopicWireFrameSchema,
  rowsWindowSchema,
  unreadableRowSchema,
  userInputRowSchema,
  type ConversationInputSource,
  type ConversationSnapshot,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { SessionId } from "@pixcode/contracts";
import { PixCodeProtocolAgentServer } from "../src/pixcode-protocol/server.js";
import type { PixCodeApp } from "../src/app/types.js";
import {
  createRegistryBackedTestApp,
  createTestProviderRegistry,
} from "./helpers/registry-backed-test-app.js";
import { answerReplyLanguageRequest } from "./helpers/fake-host-requests.js";

const MODEL_IDENTITY = { providerId: "pixcode", modelId: "glm-4.6" };
// The test model declares the thinking gear, and the execution entry requires complete selection. If the gear is missing, model_creation will fail.
const MODEL = { ...MODEL_IDENTITY, options: { reasoningLevel: "medium" } };
const FIRST_SOURCE = { kind: "extension", pluginId: "gitlab@pixcode-plugins-example" } as const;
const QUEUED_SOURCE = { kind: "extension", pluginId: "jira@pixcode-plugins-example" } as const;
const FIRST_TEXT = "first message sent by the plugin";
const QUEUED_TEXT = "second message queued by the plugin";
// Text that looks like a source hint cannot be inferred as a source.
const PLAIN_TEXT = "from the forged plugin: body typed by the user";
const ANSWER = "extension source answer";
const SUITE_TIMEOUT_MS = 30_000;
const WAIT_TIMEOUT_MS = 10_000;
const WAIT_STEP_MS = 20;
const ISSUED_AT = 1_700_000_000_000;

/**
 * The source union of the baseline (before this function): obtained by removing the extension from the current schema, consistent with the old App/old CLI.
 * Use it to reproduce the actual results when the old end reads new data, rather than drawing conclusions based on reading the code.
 */
const baselineSourceSchema = z.discriminatedUnion(
  "kind",
  conversationInputSourceSchema.options.filter(
    (option) => option.shape.kind.value !== "extension",
  ) as unknown as typeof conversationInputSourceSchema.options,
);
const baselineIntentSchema = conversationInputIntentSchema.extend({
  source: baselineSourceSchema.optional(),
});
const baselineUserInputRowSchema = userInputRowSchema.extend({
  source: baselineSourceSchema.optional(),
});
const baselineRowSchema = z.discriminatedUnion(
  "kind",
  conversationRowSchema.options.map((option) =>
    option === userInputRowSchema ? baselineUserInputRowSchema : option,
  ) as unknown as typeof conversationRowSchema.options,
);
const baselineQueueStateSchema = queueStateSchema.extend({
  items: z.array(queueItemSchema.extend({ source: baselineSourceSchema.optional() })),
});
/** Old apps with line-by-line downgrade (04-sync rule 13, from 2026-11-04). */
const baselineSnapshotWithRowDegradeSchema = conversationSnapshotSchema.extend({
  rows: rowsWindowSchema.extend({
    window: z.array(z.union([baselineRowSchema, unreadableRowSchema])),
  }),
  queue: baselineQueueStateSchema,
});
/** No line-by-line downgrade for older apps. */
const baselineSnapshotWithoutRowDegradeSchema = conversationSnapshotSchema.extend({
  rows: rowsWindowSchema.extend({ window: z.array(baselineRowSchema) }),
  queue: baselineQueueStateSchema,
});
const baselineRowDeltaSchema = z.object({ op: z.literal("row.upserted"), row: baselineRowSchema });
/** Old CLI's createSession: firstInput is a non-strict z.object and has no source field. */
const createSessionFirstInputSchema = commandPayloadSchemas.createSession.shape.firstInput.unwrap();
const baselineCreateSessionSchema = commandPayloadSchemas.createSession.extend({
  firstInput: createSessionFirstInputSchema.omit({ source: true }).optional(),
});

type Booted = Awaited<ReturnType<typeof bootServer>>;

function createGate() {
  let open: () => void = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

async function bootServer(dbPath: string, dataBaseDir: string, gate?: Promise<void>) {
  const store = await createSqliteSessionStore({ dbPath });
  const apps: PixCodeApp[] = [];
  const env = { PIXCODE_DATA_BASE_DIR: dataBaseDir };
  const providerRegistry = createTestProviderRegistry([MODEL_IDENTITY]);
  const server = new PixCodeProtocolAgentServer({
    cwd: dataBaseDir,
    env,
    sessionStore: store,
    createPixCodeApp: async (options = {}) => {
      const app = await createRegistryBackedTestApp({
        ...options,
        // The built-in MCP subprocess is irrelevant to this use case and should be turned off to avoid process handshake noise.
        runtimeConfig: { ...options.runtimeConfig, mcp: { enabled: false } },
        env,
        skipUserConfig: true,
        providerRegistry,
        modelExecutor: {
          async generateText() {
            return {
              finishReason: "stop" as const,
              text: ANSWER,
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          },
          async *streamText() {
            // Block the first round, let the second input actually enter the queue, and then observe the source of the queued item.
            if (gate) await gate;
            yield { type: "text_delta" as const, text: ANSWER };
            yield { type: "finish" as const, finishReason: "stop" as const, usage: {} };
          },
        },
      });
      apps.push(app);
      return app;
    },
  });
  server.setNotificationSink((message) => {
    if (answerReplyLanguageRequest(server, message)) return;
    if (!("id" in message)) return;
    if (message.method === pixcodeProtocolMethods.sessionRequestRuntimePreferences) {
      void server.handleMessage({
        id: message.id,
        result: { nativeSearchEnhancementsEnabled: false, memoryEnabled: false },
      });
    }
  });
  return {
    server,
    store,
    close: async () => {
      await server.shutdown();
      server.disposeProjections();
      for (const app of apps) await app.close?.();
      store.close();
    },
  };
}

async function requestResult(server: PixCodeProtocolAgentServer, message: PixCodeProtocolMessage) {
  const response = await server.handleMessage(message);
  if (!response || !("result" in response)) {
    throw new Error(`Expected protocol success response: ${JSON.stringify(response)}`);
  }
  return response.result;
}

function command(
  id: string,
  type: string,
  payload: Record<string, unknown>,
  sessionId: string | null = null,
) {
  return {
    id,
    method: V4_METHODS.command,
    params: {
      commandId: id,
      clientId: "client-extension-source",
      sessionId,
      type,
      payload,
      issuedAt: ISSUED_AT,
    },
  };
}

/** Subscribe once and return the original snapshot of the first frame (without modification by the current schema) for baseline schema parsing. */
async function rawSnapshot(booted: Booted, sessionId: string): Promise<unknown> {
  const id = `subscribe-${sessionId}-${Math.random()}`;
  await requestResult(booted.server, {
    id,
    method: V4_METHODS.conversationSubscribe,
    params: {
      topic: conversationTopic(sessionId),
      connectionId: id,
      clientMode: "desktop-continuous",
    },
  });
  const frameMessage = booted.server
    .takePostResponseMessages(id)
    .find(
      (message) => "method" in message && message.method === V4_NOTIFICATIONS.conversationFrame,
    );
  if (!frameMessage) throw new Error("Expected an initial conversation frame");
  const wire = routedTopicWireFrameSchema.parse((frameMessage as { params: unknown }).params);
  if (wire.kind !== "complete") throw new Error("Expected one complete physical wire");
  const frame = wire.frame as { payload: { kind: string; snapshot?: unknown } };
  if (frame.payload.kind !== "snapshot") throw new Error("Expected conversation snapshot");
  return frame.payload.snapshot;
}

async function snapshotOf(booted: Booted, sessionId: string): Promise<ConversationSnapshot> {
  const raw = await rawSnapshot(booted, sessionId);
  return conversationSnapshotSchema.parse(raw);
}

async function waitFor(predicate: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + WAIT_TIMEOUT_MS;
  while (!(await predicate())) {
    if (Date.now() > deadline) throw new Error("waitFor timed out");
    await new Promise((resolve) => setTimeout(resolve, WAIT_STEP_MS));
  }
}

/** Only take real user input: In the same session, there are also synthetic messages such as system reminders of role=user. */
async function userMessages(booted: Booted, sessionId: string) {
  const messages = await booted.store.messages({ sessionID: sessionId as SessionId });
  return messages.filter(
    (message) => message.info.role === "user" && message.info.semantics?.origin === "real_user",
  );
}

function userInputSources(snapshot: ConversationSnapshot) {
  return snapshot.rows.window.flatMap((row) =>
    row.kind === "userInput" ? [{ text: row.text, source: row.source }] : [],
  );
}

describe("extension input source (integrated: sqlite + server + app)", { timeout: SUITE_TIMEOUT_MS }, () => {
  let root: string;
  let project: string;

  beforeEach(async () => {
    root = await realpath(await mkdtemp(join(tmpdir(), "pixcode-v4-extension-source-")));
    project = join(root, "project");
    await mkdir(project, { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { force: true, recursive: true });
  });

  it("runtime/capabilities declaration extensionInputSource", async () => {
    const booted = await bootServer(join(root, "capabilities.db"), root);
    try {
      const capabilities = await requestResult(booted.server, {
        id: "capabilities",
        method: pixcodeProtocolMethods.runtimeCapabilities,
        params: {},
      });
      expect(capabilities).toMatchObject({ extensionInputSource: true });
    } finally {
      await booted.close();
    }
  });

  // Extended summary of store information (docs/plugins/plugin-publishing.md §4.3): parameters and results are strict,
  // services only asks plugins/overview for extensionSummary when it sees this bit.
  it("runtime/capabilities declaration pluginExtensionSummary", async () => {
    const booted = await bootServer(join(root, "plugin-extension-summary.db"), root);
    try {
      const capabilities = await requestResult(booted.server, {
        id: "capabilities-plugin-extension-summary",
        method: pixcodeProtocolMethods.runtimeCapabilities,
        params: {},
      });
      expect(capabilities).toMatchObject({ pluginExtensionSummary: true });
    } finally {
      await booted.close();
    }
  });

  it("The sources of firstInput and sendText are dropped into the library, the queued items and userInput lines are entered, and cold recovery is maintained.", async () => {
    const dbPath = join(root, "flow.db");
    const gate = createGate();
    const live = await bootServer(dbPath, root, gate.opened);
    let sessionId = "";
    try {
      const created = commandAckSchema.parse(
        await requestResult(
          live.server,
          command("create-ext", "createSession", {
            workspaceId: project,
            firstInput: { text: FIRST_TEXT, modelSelection: MODEL, source: FIRST_SOURCE },
          }),
        ),
      );
      expect(created.status).toBe("accepted");
      if (created.result?.type !== "createSession") throw new Error("Expected createSession");
      sessionId = created.result.sessionId;

      // Send another one when it is blocked by the model in the first round: it must enter the queue and bring the source on the queued item.
      await waitFor(async () => userInputSources(await snapshotOf(live, sessionId)).length === 1);
      const queued = commandAckSchema.parse(
        await requestResult(
          live.server,
          command(
            "send-ext-queued",
            "sendText",
            {
              text: QUEUED_TEXT,
              modelSelection: MODEL,
              requestedDelivery: "queue",
              source: QUEUED_SOURCE,
            },
            sessionId,
          ),
        ),
      );
      expect(queued.status).toBe("accepted");
      await waitFor(async () => (await snapshotOf(live, sessionId)).queue.items.length === 1);
      const busyRaw = await rawSnapshot(live, sessionId);
      const busy = conversationSnapshotSchema.parse(busyRaw);
      expect(busy.queue.items[0]).toMatchObject({ text: QUEUED_TEXT, source: QUEUED_SOURCE });
      expect(userInputSources(busy)).toEqual([{ text: FIRST_TEXT, source: FIRST_SOURCE }]);

      // Compatible: queued items are strictly parsed in zone A, and the entire snapshot of the old app is rejected (regardless of whether there is row-by-row downgrade).
      const busyBaseline = baselineSnapshotWithRowDegradeSchema.safeParse(busyRaw);
      expect(busyBaseline.success).toBe(false);
      expect(busyBaseline.error?.issues.map((issue) => issue.path.slice(0, 2))).toContainEqual([
        "queue",
        "items",
      ]);

      // Compatibility: When only looking at rows, older apps that have been downgraded row by row will turn this row into a placeholder row, and older apps will reject the entire frame.
      const rowsOnly = { ...(busyRaw as object), queue: { ...busy.queue, items: [] } };
      const degraded = baselineSnapshotWithRowDegradeSchema.parse(rowsOnly);
      const sourcedRowId = busy.rows.window.find((row) => row.kind === "userInput")?.rowId;
      expect(degraded.rows.window.find((row) => row.rowId === sourcedRowId)).toMatchObject({
        kind: "unreadable",
        sourceKind: "userInput",
      });
      expect(
        degraded.rows.window.filter((row) => row.kind === "unreadable").map((row) => row.rowId),
      ).toEqual([sourcedRowId]);
      expect(baselineSnapshotWithoutRowDegradeSchema.safeParse(rowsOnly).success).toBe(false);
      // The delta is always strict: the line with the source causes the frame to be rejected and the client then forces a snapshot.
      const sourcedRow = busy.rows.window.find((row) => row.rowId === sourcedRowId);
      expect(
        baselineRowDeltaSchema.safeParse({ op: "row.upserted", row: sourcedRow }).success,
      ).toBe(false);

      gate.open();
      await waitFor(async () => (await userMessages(live, sessionId)).length === 2);
      const plain = commandAckSchema.parse(
        await requestResult(
          live.server,
          command("send-plain", "sendText", { text: PLAIN_TEXT, modelSelection: MODEL }, sessionId),
        ),
      );
      expect(plain.status).toBe("accepted");
      // Wait for the third real input to be logged into the library first, and then read the metadata to avoid misjudgment of "not written yet" as "no source".
      await waitFor(async () => (await userMessages(live, sessionId)).length === 3);

      const messages = await userMessages(live, sessionId);
      const metadataOf = (text: string) =>
        messages.find((message) =>
          message.parts.some((part) => part.type === "text" && part.text === text),
        )?.info.metadata as
          | { conversationInputIntent?: { source?: unknown }; inputIntent?: { source?: unknown } }
          | undefined;
      expect(metadataOf(FIRST_TEXT)?.conversationInputIntent?.source).toEqual(FIRST_SOURCE);
      expect(metadataOf(QUEUED_TEXT)?.conversationInputIntent?.source).toEqual(QUEUED_SOURCE);
      expect(metadataOf(PLAIN_TEXT)?.conversationInputIntent).toBeDefined();
      expect(metadataOf(PLAIN_TEXT)?.conversationInputIntent?.source).toBeUndefined();

      // Compatibility: When the old CLI cold restores the complete fact, the whole thing fails, the old seed without verification is returned, and the source enters the line as is.
      const firstMetadata = metadataOf(FIRST_TEXT);
      expect(baselineIntentSchema.safeParse(firstMetadata?.conversationInputIntent).success).toBe(
        false,
      );
      expect(firstMetadata?.inputIntent?.source).toEqual(FIRST_SOURCE);

      expect(userInputSources(await snapshotOf(live, sessionId))).toEqual([
        { text: FIRST_TEXT, source: FIRST_SOURCE },
        { text: QUEUED_TEXT, source: QUEUED_SOURCE },
        { text: PLAIN_TEXT, source: undefined },
      ]);
    } finally {
      gate.open();
      await live.close();
    }

    const cold = await bootServer(dbPath, root);
    try {
      expect(userInputSources(await snapshotOf(cold, sessionId))).toEqual([
        { text: FIRST_TEXT, source: FIRST_SOURCE },
        { text: QUEUED_TEXT, source: QUEUED_SOURCE },
        { text: PLAIN_TEXT, source: undefined },
      ]);
    } finally {
      await cold.close();
    }
  });

  it("The entire illegal extension source is rejected and no message is created.", async () => {
    const booted = await bootServer(join(root, "invalid.db"), root);
    try {
      const created = commandAckSchema.parse(
        await requestResult(
          booted.server,
          command("create-plain", "createSession", { workspaceId: project }),
        ),
      );
      if (created.result?.type !== "createSession") throw new Error("Expected createSession");
      const sessionId = created.result.sessionId;
      const invalidSources: unknown[] = [
        { kind: "extension" },
        { kind: "extension", pluginId: "" },
        { ...FIRST_SOURCE, toolCallId: "tool-1" },
      ];
      for (const [index, source] of invalidSources.entries()) {
        const ack = commandAckSchema.parse(
          await requestResult(
            booted.server,
            command(`send-invalid-${index}`, "sendText", { text: "x", source }, sessionId),
          ),
        );
        expect(ack).toMatchObject({ status: "rejected", reasonCode: "proto.invalidPayload" });
        const createAck = commandAckSchema.parse(
          await requestResult(
            booted.server,
            command(`create-invalid-${index}`, "createSession", {
              workspaceId: project,
              firstInput: { text: "x", source },
            }),
          ),
        );
        expect(createAck).toMatchObject({ status: "rejected", reasonCode: "proto.invalidPayload" });
      }
      expect(await userMessages(booted, sessionId)).toEqual([]);
    } finally {
      await booted.close();
    }
  });

  it("Write behavior with old CLI: sendText unknown source rejected, createSession.firstInput silently stripped source", () => {
    // sendText.source directly uses the source union: the old union does not recognize the extension, and the entire command is proto.invalidPayload.
    expect(baselineSourceSchema.safeParse(FIRST_SOURCE).success).toBe(false);
    // firstInput is non-strict z.object: old CLI parses successfully, but source is stripped - silent degradation, must be blocked by capability bit.
    const parsed = baselineCreateSessionSchema.parse({
      workspaceId: "/workspace",
      firstInput: { text: "x", source: FIRST_SOURCE },
    });
    expect(parsed.firstInput).toEqual({ text: "x" });
    // New schema retains origin.
    const current = commandPayloadSchemas.createSession.parse({
      workspaceId: "/workspace",
      firstInput: { text: "x", source: FIRST_SOURCE },
    });
    expect(current.firstInput?.source satisfies ConversationInputSource | undefined).toEqual(
      FIRST_SOURCE,
    );
  });
});
