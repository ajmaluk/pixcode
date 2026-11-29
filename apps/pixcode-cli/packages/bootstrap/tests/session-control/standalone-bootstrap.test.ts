import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createSessionId, type PermissionBrokerRequest, type SessionId } from "@pixcode/contracts";
import { createSqliteSessionStore } from "@pixcode/adapters/storage";
import { createRegistryBackedTestApp } from "../helpers/registry-backed-test-app.js";

const CLI_TOOLS = [
  "ListSessions",
  "ReadSession",
  "CreateSession",
  "ForkSession",
  "SendToSession",
  "WaitSessions",
  "InterruptSession",
  "RenameSession",
];
const APP_ONLY_TOOLS = ["ListProjects", "OpenSession", "SetSessionArchived", "SetSessionPinned"];
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of cleanups.splice(0).reverse()) await close();
});

describe("standalone session tools bootstrap", () => {
  it("only registers CLI tools at explicit standalone startup and reaches the real root manager", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "pixcode-control-bootstrap-"));
    const store = await createSqliteSessionStore({ dbPath: join(cwd, "sessions.sqlite") });
    cleanups.push(async () => {
      store.close();
      await rm(cwd, { recursive: true, force: true });
    });
    const sessionId = createSessionId("standalone-root");
    let calls = 0;
    const root = await createRegistryBackedTestApp({
      standaloneSessionControl: true,
      sessionId,
      sessionStore: store,
      skipUserConfig: true,
      env: { PIXCODE_STORAGE_DIR: cwd },
      configuredDefaultModelSelection: { providerId: "pixcode", modelId: "glm-4.6" },
      runtimeConfig: { workingDirectory: cwd, mode: "yolo" },
      modelExecutor: {
        generateText: async () => {
          if (calls++ === 0)
            return {
              text: "",
              finishReason: "tool-calls",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              toolCalls: [
                {
                  id: "rename-root",
                  name: "RenameSession",
                  input: {
                    sessionId,
                    title: "Renamed through owner",
                  },
                },
              ],
            };
          return {
            text: "done",
            finishReason: "stop",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          };
        },
      },
    });
    cleanups.push(async () => {
      await root.close?.();
    });
    const registry = root.runtime.getToolRegistry();
    // After the tool names are unified, there is no prefix: the independent CLI only registers a total of 8 tools, and the 4 tools unique to the App do not appear.
    const registered = registry.list();
    expect(CLI_TOOLS.filter((name) => registered.includes(name))).toEqual(CLI_TOOLS);
    expect(APP_ONLY_TOOLS.some((name) => registered.includes(name))).toBe(false);
    await root.submitPrompt("Rename this session");
    expect(calls).toBeGreaterThanOrEqual(2);
    expect((await store.getSession(sessionId))?.title).toBe("Renamed through owner");
    expect(
      (await store.messages({ sessionID: sessionId }))
        .flatMap((message) => message.parts)
        .some((part) => part.type === "tool" && part.tool === "RenameSession"),
    ).toBe(true);
    await root.close?.();
  });

  it.each([true, false])(
    "does not grant target write access to persisted history (resume=%s)",
    async (resume) => {
      const cwd = await mkdtemp(join(tmpdir(), "pixcode-control-resume-scope-"));
      const store = await createSqliteSessionStore({ dbPath: join(cwd, "sessions.sqlite") });
      cleanups.push(async () => {
        store.close();
        await rm(cwd, { recursive: true, force: true });
      });
      const sessionId = createSessionId("resumed-root");
      const original = await createRegistryBackedTestApp({
        sessionId,
        sessionStore: store,
        skipUserConfig: true,
        env: { PIXCODE_STORAGE_DIR: cwd },
        configuredDefaultModelSelection: { providerId: "pixcode", modelId: "glm-4.6" },
        runtimeConfig: { workingDirectory: cwd, mode: "yolo" },
        modelExecutor: {
          generateText: async () => ({
            text: "seeded",
            finishReason: "stop",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          }),
        },
      });
      cleanups.push(async () => {
        await original.close?.();
      });
      await original.submitPrompt("Preserve this independent history");
      await original.setCustomSessionTitle({ title: "Original history" });
      await original.close?.();

      let calls = 0;
      const resumed = await createRegistryBackedTestApp({
        standaloneSessionControl: true,
        resume,
        sessionId,
        sessionStore: store,
        skipUserConfig: true,
        env: { PIXCODE_STORAGE_DIR: cwd },
        runtimeConfig: { workingDirectory: cwd, mode: "yolo" },
        modelExecutor: {
          generateText: async () => {
            if (calls++ === 0)
              return {
                text: "",
                finishReason: "tool-calls",
                usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
                toolCalls: [
                  {
                    id: "rename-unverified",
                    name: "RenameSession",
                    input: {
                      sessionId,
                      title: "Must not rename",
                    },
                  },
                ],
              };
            return {
              text: "not renamed",
              finishReason: "stop",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          },
        },
      });
      cleanups.push(async () => {
        await resumed.close?.();
      });
      await resumed.submitPrompt("Try session-control rename without owner provenance");
      expect(calls).toBeGreaterThanOrEqual(2);
      const finalTitle = (await store.getSession(sessionId))?.title;
      expect(finalTitle).not.toBe("Must not rename");
      if (resume) expect(finalTitle).toBe("Original history");
      const attempted = (await store.messages({ sessionID: sessionId }))
        .flatMap((message) => message.parts)
        .find((part) => part.type === "tool" && part.callID === "rename-unverified");
      expect(attempted).toMatchObject({
        type: "tool",
        tool: "RenameSession",
        state: { status: "error" },
      });
    },
  );

  it("creates a real independent root in build mode from a yolo actor and interrupts it on owner close", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "pixcode-control-root-life-"));
    const store = await createSqliteSessionStore({ dbPath: join(cwd, "sessions.sqlite") });
    cleanups.push(async () => {
      store.close();
      await rm(cwd, { recursive: true, force: true });
    });
    const sessionId = createSessionId("actor-yolo");
    let actorCalls = 0;
    let childSessionId: string | undefined;
    let childStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      childStarted = resolve;
    });
    const root = await createRegistryBackedTestApp({
      standaloneSessionControl: true,
      sessionId,
      sessionStore: store,
      skipUserConfig: true,
      env: { PIXCODE_STORAGE_DIR: cwd },
      configuredDefaultModelSelection: { providerId: "pixcode", modelId: "glm-4.6" },
      runtimeConfig: { workingDirectory: cwd, mode: "yolo" },
      modelExecutor: {
        generateText: async (request) => {
          if (
            request.messages.some(
              (message) => message.role === "user" && message.content === "run background work",
            )
          ) {
            childSessionId = (await store.listSessions()).find(
              (session) => session.id !== sessionId,
            )?.id;
            childStarted();
            return new Promise((_resolve, reject) => {
              if (request.abortSignal?.aborted) reject(request.abortSignal.reason);
              else
                request.abortSignal?.addEventListener(
                  "abort",
                  () => reject(request.abortSignal?.reason),
                  { once: true },
                );
            });
          }
          if (actorCalls++ === 0)
            return {
              text: "",
              finishReason: "tool-calls",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              toolCalls: [
                {
                  id: "create-root",
                  name: "CreateSession",
                  input: { prompt: "run background work" },
                },
              ],
            };
          return {
            text: "created",
            finishReason: "stop",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          };
        },
      },
    });
    cleanups.push(async () => {
      await root.close?.();
    });
    await root.submitPrompt("Create another root session");
    await started;
    const child = await store.getSession(childSessionId as SessionId);
    expect(child?.taskType).toBe("interactive");
    expect(child?.parentID).toBeUndefined();
    await root.close?.();
    expect((await store.getSession(childSessionId as SessionId))?.lastOutcome).toBe("interrupted");
    const assistantMessages = (
      await store.messages({ sessionID: childSessionId as SessionId })
    ).filter((message) => message.info.role === "assistant");
    expect(assistantMessages.length).toBeGreaterThan(0);
    expect(
      assistantMessages.every(
        (message) => message.info.role === "assistant" && message.info.mode === "build",
      ),
    ).toBe(true);
  });

  // Regression (Session Tool Design 0.5): The background root originally did not connect to the broker of the initiator, and tools that required approval were rejected by the Core broker.
  // Reject directly. Now ask to enter the same broker with the background session's own sessionId; the initiator's yolo is not passed to the background root.
  it.each(["allow", "deny"] as const)(
    "routes a background root approval to the launcher broker (%s)",
    async (decision) => {
      const cwd = await mkdtemp(join(tmpdir(), "pixcode-control-root-approval-"));
      const store = await createSqliteSessionStore({ dbPath: join(cwd, "sessions.sqlite") });
      cleanups.push(async () => {
        store.close();
        await rm(cwd, { recursive: true, force: true });
      });
      const actorId = createSessionId("actor-approval");
      const target = join(cwd, "background.txt");
      const asked: PermissionBrokerRequest[] = [];
      const backgroundDone = Promise.withResolvers<string>();
      let actorCalls = 0;
      let backgroundCalls = 0;
      const root = await createRegistryBackedTestApp({
        standaloneSessionControl: true,
        sessionId: actorId,
        sessionStore: store,
        skipUserConfig: true,
        env: { PIXCODE_STORAGE_DIR: cwd },
        configuredDefaultModelSelection: { providerId: "pixcode", modelId: "glm-4.6" },
        runtimeConfig: { workingDirectory: cwd, mode: "yolo" },
        permissionBroker: {
          requestPermission: async (request) => {
            asked.push(request);
            return { decision, reason: `${decision} by launcher test`, resolvedAt: new Date() };
          },
        },
        modelExecutor: {
          generateText: async (request) => {
            // Distinguish sessions only based on user input: The initiator's CreateSession parameter also has a tag and cannot be matched based on the entire request.
            const background = request.messages.some(
              (message) =>
                message.role === "user" &&
                JSON.stringify(message.content).includes("E2E_BACKGROUND_WRITE"),
            );
            if (background) {
              if (backgroundCalls++ === 0)
                return {
                  text: "",
                  finishReason: "tool-calls",
                  usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
                  toolCalls: [
                    {
                      id: "background-write",
                      name: "Write",
                      input: { file_path: target, content: "written after approval" },
                    },
                  ],
                };
              const result = request.messages.find(
                (message) => message.role === "tool" && message.toolCallId === "background-write",
              );
              backgroundDone.resolve(JSON.stringify(result?.content ?? ""));
              return {
                text: "background done",
                finishReason: "stop",
                usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              };
            }
            if (actorCalls++ === 0)
              return {
                text: "",
                finishReason: "tool-calls",
                usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
                toolCalls: [
                  {
                    id: "create-background",
                    name: "CreateSession",
                    input: { prompt: "E2E_BACKGROUND_WRITE" },
                  },
                ],
              };
            return {
              text: "created",
              finishReason: "stop",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          },
        },
      });
      cleanups.push(async () => {
        await root.close?.();
      });
      // The initiator is yolo, whose own CreateSession does not ask; the inquiry only comes from the background root.
      await root.submitPrompt("Create a background writer");
      const toolResult = await backgroundDone.promise;
      expect(asked).toHaveLength(1);
      expect(asked[0]).toMatchObject({ toolName: "Write", mode: "build" });
      expect(asked[0]!.sessionId).not.toBe(actorId);
      const background = await store.getSession(asked[0]!.sessionId);
      expect(background?.parentID).toBeUndefined();
      if (decision === "allow") {
        expect(await readFile(target, "utf8")).toBe("written after approval");
      } else {
        await expect(readFile(target, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
        expect(toolResult).toContain("deny by launcher test");
      }
    },
  );

  // SCT08: When the background root is waiting for approval, the initiator's wait only sees needs_attention and cannot answer on behalf of the user; the background root continues after the user answers.
  it("reports needs_attention to the actor while the user has not answered", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "pixcode-control-root-attention-"));
    const store = await createSqliteSessionStore({ dbPath: join(cwd, "sessions.sqlite") });
    cleanups.push(async () => {
      store.close();
      await rm(cwd, { recursive: true, force: true });
    });
    const target = join(cwd, "attention.txt");
    const asked = Promise.withResolvers<PermissionBrokerRequest>();
    const answer = Promise.withResolvers<"allow">();
    const backgroundDone = Promise.withResolvers<void>();
    const waited: unknown[] = [];
    let backgroundCalls = 0;
    const toolText = (
      request: { messages: { role: string; toolCallId?: string; content: unknown }[] },
      id: string,
    ) => {
      const content = request.messages.find(
        (message) => message.role === "tool" && message.toolCallId === id,
      )?.content;
      const text =
        typeof content === "string"
          ? content
          : ((content as { type: string; text?: string }[] | undefined) ?? [])
              .filter((block) => block.type === "text")
              .map((block) => block.text)
              .join("\n");
      const reminder = text.indexOf("\n\n<system-reminder>");
      return reminder < 0 ? text : text.slice(0, reminder);
    };
    const root = await createRegistryBackedTestApp({
      standaloneSessionControl: true,
      sessionStore: store,
      skipUserConfig: true,
      env: { PIXCODE_STORAGE_DIR: cwd },
      configuredDefaultModelSelection: { providerId: "pixcode", modelId: "glm-4.6" },
      runtimeConfig: { workingDirectory: cwd, mode: "yolo" },
      permissionBroker: {
        requestPermission: async (request) => {
          asked.resolve(request);
          return {
            decision: await answer.promise,
            reason: "user answered",
            resolvedAt: new Date(),
          };
        },
      },
      modelExecutor: {
        generateText: async (request) => {
          const background = request.messages.some(
            (message) =>
              message.role === "user" &&
              JSON.stringify(message.content).includes("E2E_ATTENTION_WRITE"),
          );
          if (background) {
            if (backgroundCalls++ === 0)
              return {
                text: "",
                finishReason: "tool-calls",
                usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
                toolCalls: [
                  {
                    id: "attention-write",
                    name: "Write",
                    input: { file_path: target, content: "written after the user answered" },
                  },
                ],
              };
            backgroundDone.resolve();
            return {
              text: "background done",
              finishReason: "stop",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          }
          if (!request.messages.some((message) => message.toolCallId === "create-attention"))
            return {
              text: "",
              finishReason: "tool-calls",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              toolCalls: [
                {
                  id: "create-attention",
                  name: "CreateSession",
                  input: { prompt: "E2E_ATTENTION_WRITE" },
                },
              ],
            };
          if (!request.messages.some((message) => message.toolCallId === "wait-attention")) {
            // The operation is only taken from the real CreateSession receipt; the tool surface only accepts sessionId + commandId (specification 0.11).
            const created = JSON.parse(toolText(request, "create-attention")) as {
              operation: { session: { sessionId: string }; commandId: string };
            };
            return {
              text: "",
              finishReason: "tool-calls",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              toolCalls: [
                {
                  id: "wait-attention",
                  name: "WaitSessions",
                  input: {
                    operations: [
                      {
                        sessionId: created.operation.session.sessionId,
                        commandId: created.operation.commandId,
                      },
                    ],
                    mode: "any",
                    timeoutMs: 30_000,
                  },
                },
              ],
            };
          }
          waited.push(JSON.parse(toolText(request, "wait-attention")));
          return {
            text: "observed",
            finishReason: "stop",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          };
        },
      },
    });
    cleanups.push(async () => {
      await root.close?.();
    });
    await root.submitPrompt("Create a background writer and wait for it");
    const request = await asked.promise;
    // The initiator's round has ended and the user still hasn't answered: wait only reports needs_attention and the file has not been written yet.
    expect(waited).toHaveLength(1);
    expect(waited[0]).toMatchObject({
      status: "completed",
      operations: [{ status: "needs_attention", attention: { kind: "approval" } }],
    });
    expect(request).toMatchObject({ toolName: "Write", mode: "build" });
    await expect(readFile(target, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    answer.resolve("allow");
    await backgroundDone.promise;
    expect(await readFile(target, "utf8")).toBe("written after the user answered");
  });

  // Specification 0.5: When the user switches the main session or the process exits, the owner closes the background root. Waiting queries must be canceled and cannot be suspended.
  it("cancels a pending background approval when the owner closes", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "pixcode-control-root-approval-close-"));
    const store = await createSqliteSessionStore({ dbPath: join(cwd, "sessions.sqlite") });
    cleanups.push(async () => {
      store.close();
      await rm(cwd, { recursive: true, force: true });
    });
    const target = join(cwd, "cancelled.txt");
    const asked = Promise.withResolvers<PermissionBrokerRequest>();
    let actorCalls = 0;
    let cancelled = false;
    const root = await createRegistryBackedTestApp({
      standaloneSessionControl: true,
      sessionStore: store,
      skipUserConfig: true,
      env: { PIXCODE_STORAGE_DIR: cwd },
      configuredDefaultModelSelection: { providerId: "pixcode", modelId: "glm-4.6" },
      runtimeConfig: { workingDirectory: cwd, mode: "yolo" },
      permissionBroker: {
        requestPermission: (request, options) =>
          new Promise((_resolve, reject) => {
            options?.signal?.addEventListener(
              "abort",
              () => {
                cancelled = true;
                reject(new Error("Permission request cancelled"));
              },
              { once: true },
            );
            asked.resolve(request);
          }),
      },
      modelExecutor: {
        generateText: async (request) => {
          const background = request.messages.some(
            (message) =>
              message.role === "user" &&
              JSON.stringify(message.content).includes("E2E_CANCEL_WRITE"),
          );
          if (background)
            return {
              text: "",
              finishReason: "tool-calls",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              toolCalls: [
                { id: "cancel-write", name: "Write", input: { file_path: target, content: "no" } },
              ],
            };
          if (actorCalls++ === 0)
            return {
              text: "",
              finishReason: "tool-calls",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              toolCalls: [
                {
                  id: "create-cancel",
                  name: "CreateSession",
                  input: { prompt: "E2E_CANCEL_WRITE" },
                },
              ],
            };
          return {
            text: "created",
            finishReason: "stop",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          };
        },
      },
    });
    cleanups.push(async () => {
      await root.close?.();
    });
    await root.submitPrompt("Create a background writer");
    const request = await asked.promise;
    await root.close?.();
    expect(cancelled).toBe(true);
    expect((await store.getSession(request.sessionId))?.lastOutcome).toBe("interrupted");
    await expect(readFile(target, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("closing a rejected background root does not dispose the actor model adapter", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "pixcode-control-close-isolation-"));
    cleanups.push(async () => rm(cwd, { recursive: true, force: true }));
    let calls = 0;
    const root = await createRegistryBackedTestApp({
      standaloneSessionControl: true,
      skipUserConfig: true,
      env: { PIXCODE_STORAGE_DIR: cwd },
      configuredDefaultModelSelection: { providerId: "pixcode", modelId: "glm-4.6" },
      runtimeConfig: { workingDirectory: cwd, mode: "yolo" },
      modelExecutor: {
        generateText: async () => {
          if (calls++ === 0)
            return {
              text: "",
              finishReason: "tool-calls",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              toolCalls: [
                {
                  id: "invalid-target-model",
                  name: "CreateSession",
                  input: {
                    prompt: "unstarted",
                    model: "unavailable/model",
                  },
                },
              ],
            };
          return {
            text: "actor still running",
            finishReason: "stop",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          };
        },
      },
    });
    cleanups.push(async () => {
      await root.close?.();
    });
    expect((await root.submitPrompt("Try an unavailable target model")).response).toBe(
      "actor still running",
    );
    expect((await root.submitPrompt("Continue after target close")).response).toBe(
      "actor still running",
    );
    expect(calls).toBe(3);
  });

  it("leaves an ordinary embedded runtime without either surface", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "pixcode-control-embedded-"));
    cleanups.push(async () => rm(cwd, { recursive: true, force: true }));
    const root = await createRegistryBackedTestApp({
      skipUserConfig: true,
      env: { PIXCODE_STORAGE_DIR: cwd },
      runtimeConfig: { workingDirectory: cwd },
      modelExecutor: {
        generateText: async () => ({
          text: "done",
          finishReason: "stop",
          usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
        }),
      },
    });
    cleanups.push(async () => {
      await root.close?.();
    });
    const registered = root.runtime.getToolRegistry().list();
    expect([...CLI_TOOLS, ...APP_ONLY_TOOLS].some((name) => registered.includes(name))).toBe(false);
  });
});
