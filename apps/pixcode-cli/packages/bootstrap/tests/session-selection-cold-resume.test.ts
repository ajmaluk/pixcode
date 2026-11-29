import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSqliteSessionStore } from "@pixcode/adapters/storage";
import { describe, expect, it } from "vitest";
import {
  createRegistryBackedTestApp,
  createTestProviderRegistry,
} from "./helpers/registry-backed-test-app.js";

describe("Actual save and cold restore of session complete selection", () => {
  it.each(["guarded", "yolo"] as const)(
    "%s and the full selection are persisted to SQLite; a new App cold resume does not downgrade",
    async (mode) => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-selection-resume-"));
    const dbPath = join(root, "sessions.sqlite");
    const initial = {
      providerId: "provider-a",
      modelId: "model-a",
      options: { reasoningLevel: "low" },
    };
    const selected = {
      providerId: "provider-b",
      modelId: "model-b",
      options: { reasoningLevel: "high" },
    };
    const registry = createTestProviderRegistry([initial, selected]);
      const executions: Array<{ providerId: string; modelId: string; reasoningLevel: unknown }> =
        [];
    const common = {
      env: { PIXCODE_HOME: root },
      skipUserConfig: true,
      providerRegistry: registry,
      runtimeConfig: { workingDirectory: root, mcp: { enabled: false }, modelSelection: initial },
      modelExecutor: {
        async generateText(
          request: import("@pixcode/contracts").ModelRequest,
          execution: { providerId: string; modelId: string },
        ) {
          executions.push({ ...execution, reasoningLevel: request.options?.reasoningLevel });
          return {
            finishReason: "stop" as const,
            text: "done",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          };
        },
      },
    };
    let store = await createSqliteSessionStore({ dbPath });
    let app = await createRegistryBackedTestApp({ ...common, sessionStore: store });
    try {
      const sessionId = app.sessionId;
      // Bot /model operates on the created Session, not the draft App that has not yet been materialized.
      await app.runtime.executeTurn("Create the bound Session.");
      executions.length = 0;
      await app.setModel(selected);
        await app.setMode(mode);
        expect(app.getMode()).toBe(mode);
      expect(app.runtime.getSessionModelSelection()).toEqual(selected);
      await expect(
        app.setModel({ ...initial, options: { reasoningLevel: "invalid" } }),
      ).rejects.toThrow();
      expect(app.runtime.getSessionModelSelection()).toEqual(selected);
      await app.close?.();
      store.close();
      store = await createSqliteSessionStore({ dbPath });
      app = await createRegistryBackedTestApp({
        ...common,
        sessionStore: store,
        sessionId,
        resume: true,
      });
      await app.resume();
        expect(app.getMode()).toBe(mode);
      expect(app.runtime.getSessionModelSelection()).toEqual(selected);
      await app.runtime.executeTurn("E2E_W99_SAVED_SELECTION_REQUEST");
      expect(executions).toEqual([
        { providerId: selected.providerId, modelId: selected.modelId, reasoningLevel: "high" },
      ]);
    } finally {
      await app.close?.();
      store.close();
      await rm(root, { recursive: true, force: true });
    }
    },
  );
});
