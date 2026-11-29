import { describe, expect, it, vi } from "vitest";
import { createLegacySelectionStoreFixture } from "./helpers/legacy-selection-store.js";
import {
  SESSION_ENTRY_MODEL_SELECTION,
  createMessageId,
  createPartId,
  createProjectId,
  createSessionId,
  type Logger,
  type LoggerFactory,
  type ModelSelection,
} from "@pixcode/contracts";
import {
  createRegistryBackedTestApp,
  createTestProviderRegistry,
} from "./helpers/registry-backed-test-app.js";

const identity = { providerId: "provider-a", modelId: "model-a" };
const complete = { ...identity, options: { reasoningLevel: "high" } };

describe("App restores unbound selections from real storage", () => {
  it.each<{
    stored?: unknown;
    candidate?: ModelSelection;
    bound?: ModelSelection;
    readFailure?: boolean;
  }>([
    { stored: undefined, candidate: undefined },
    { stored: undefined, candidate: undefined, readFailure: true },
    { stored: identity, candidate: identity },
    {
      stored: { ...identity, options: { reasoningLevel: "removed" } },
      candidate: { ...identity, options: { reasoningLevel: "removed" } },
    },
    { stored: { ...identity, options: { reasoningLevel: 3 } }, candidate: identity },
    { stored: { ...identity, options: null }, candidate: identity },
    { stored: { providerId: "provider-a" }, candidate: undefined },
    {
      stored: { ...complete, providerId: "builtin:account-provider" },
      candidate: { ...complete, providerId: "account-provider-api" },
      bound: { ...complete, providerId: "account-provider-api" },
    },
    {
      stored: { ...complete, providerId: "builtin:account-provider-coding-plan" },
      candidate: { ...complete, providerId: "account:pixcode-individual-coding-plan" },
      bound: { ...complete, providerId: "account:pixcode-individual-coding-plan" },
    },
    {
      stored: { ...complete, providerId: "removed" },
      candidate: { ...complete, providerId: "removed" },
    },
    { stored: { ...complete, modelId: "removed" }, candidate: { ...complete, modelId: "removed" } },
    { stored: complete, candidate: complete, bound: complete },
  ])(
    "keeps the migrated intent $stored; Registry only affects the runtime binding",
    async ({ stored, candidate, bound, readFailure }) => {
      const fixture = await createLegacySelectionStoreFixture();
      let { store } = fixture;
      const sessionID = createSessionId("app-unbound-resume");
      const messageID = createMessageId("history-message");
      await store.createSession({
        id: sessionID,
        projectID: createProjectId("app-unbound"),
        directory: process.cwd(),
        slug: "app-unbound",
        title: "History survives",
        version: "test",
      });
      await store.saveMessage({
        id: messageID,
        sessionID,
        role: "user",
        agent: "pixcode-agent",
        time: { created: 1 },
        modelSelection: complete,
      });
      await store.savePart({
        id: createPartId("history-text"),
        messageID,
        sessionID,
        type: "text",
        text: "History must remain visible",
      });
      const oldSelection = stored as ModelSelection | undefined;
      if (oldSelection?.providerId?.startsWith("builtin:")) {
        await fixture.seedLegacy(sessionID, {
          providerId: oldSelection.providerId,
          modelId: oldSelection.modelId,
          thoughtLevel: oldSelection.options?.reasoningLevel,
        });
        store = fixture.store;
      } else if (stored !== undefined)
        await store.saveSessionEntry({
          id: `${sessionID}:runtime-model-selection`,
          sessionID,
          type: SESSION_ENTRY_MODEL_SELECTION,
          touchSession: false,
          time: { created: 2, updated: 2 },
          data: stored,
        });
      const generateText = vi.fn(async () => ({
        text: "Continued",
        finishReason: "stop" as const,
        usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
      }));
      const app = await createRegistryBackedTestApp({
        env: {},
        skipUserConfig: true,
        resume: true,
        sessionId: sessionID,
        sessionStore: store,
        providerRegistry: createTestProviderRegistry([
          identity,
          { ...identity, providerId: "account-provider-api" },
          { ...identity, providerId: "account:pixcode-individual-coding-plan" },
        ]),
        configuredDefaultModelSelection: complete,
        runtimeConfig: { workingDirectory: process.cwd() },
        modelExecutor: { generateText },
      });
      try {
        if (readFailure)
          vi.spyOn(store, "sessionEntries").mockRejectedValueOnce(
            new Error("Broken selection entry"),
          );
        const result = await app.resume();
        expect(result.messageCount).toBe(1);
        expect(result.modelSelection).toEqual(candidate);
        expect(app.runtime.getSessionModelSelection()).toEqual(bound);
        if ((stored as ModelSelection | undefined)?.providerId.startsWith("builtin:")) {
          expect(
            (await store.sessionEntries({ sessionID, type: SESSION_ENTRY_MODEL_SELECTION })).at(-1)
              ?.data,
          ).toEqual(candidate);
        }
        expect((await app.resume()).modelSelection).toEqual(readFailure ? undefined : candidate);
        expect(generateText).not.toHaveBeenCalled();
        expect(JSON.stringify(await app.loadSessionTranscript())).toContain(
          "History must remain visible",
        );

        await app.setModel(`${identity.providerId}/${identity.modelId}`);
        await app.setThoughtLevel("high");
        expect((await app.submitPrompt("Continue after choosing")).response).toBe("Continued");
        expect(generateText).toHaveBeenCalledOnce();
        expect(app.runtime.getSessionModelSelection()).toEqual(complete);
      } finally {
        await app.close();
        await fixture.dispose();
      }
    },
  );

  it("The restore selection is not bound if it is not resolvable in the Registry, but a restore_unbound warning must be left", async () => {
    // Regression (2026-10-09 log review): When the cold recovery falls in the window where the Registry is just ready and the account rights are not resolved, the persistence selection button
    // provider-not-found is silently left blank; after that, only the acceleration wheel will be sent and will not be bound again. If the acceleration fails, the return target cannot be found. There were no logs for this step before.
    const fixture = await createLegacySelectionStoreFixture();
    const { store } = fixture;
    const sessionID = createSessionId("app-unbound-resume-warn");
    const stored = { ...complete, providerId: "account:pixcode-team-coding-plan" };
    await store.createSession({
      id: sessionID,
      projectID: createProjectId("app-unbound"),
      directory: process.cwd(),
      slug: "app-unbound-warn",
      title: "Restore warns",
      version: "test",
    });
    await store.saveSessionEntry({
      id: `${sessionID}:runtime-model-selection`,
      sessionID,
      type: SESSION_ENTRY_MODEL_SELECTION,
      touchSession: false,
      time: { created: 2, updated: 2 },
      data: stored,
    });
    const warn = vi.fn();
    const logger: Logger = { debug: vi.fn(), info: vi.fn(), warn, error: vi.fn(), child: () => logger };
    const loggerFactory: LoggerFactory = {
      createLogger: () => logger,
      withContext: () => logger,
      setLevel: () => {},
    };
    const app = await createRegistryBackedTestApp({
      env: {},
      skipUserConfig: true,
      resume: true,
      sessionId: sessionID,
      sessionStore: store,
      loggerFactory,
      // There is no provider pointed to by the persistence selection in the Registry (the account provider will not be released when the rights and interests are not resolved).
      providerRegistry: createTestProviderRegistry([identity]),
      configuredDefaultModelSelection: complete,
      runtimeConfig: { workingDirectory: process.cwd() },
    });
    try {
      const result = await app.resume();
      expect(result.modelSelection).toEqual(stored);
      expect(app.runtime.getSessionModelSelection()).toBeUndefined();
      expect(warn).toHaveBeenCalledWith(
        "Session model selection restored but not bound to the runtime",
        expect.objectContaining({
          event: "session.model_selection.restore_unbound",
          providerId: stored.providerId,
          modelId: stored.modelId,
          validationCode: "provider-not-found",
        }),
      );
    } finally {
      await app.close();
      await fixture.dispose();
    }
  });
});
