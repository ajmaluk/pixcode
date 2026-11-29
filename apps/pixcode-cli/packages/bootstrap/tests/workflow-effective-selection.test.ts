import * as executionAdapters from "@pixcode/adapters/exec";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSqliteSessionStore } from "@pixcode/adapters/storage";
import { describe, expect, it, vi } from "vitest";
import {
  createRegistryBackedTestApp,
  createTestProviderRegistry,
} from "./helpers/registry-backed-test-app.js";

describe("Valid choices for explicit Subagent within Workflow", () => {
  it.each(["yolo", "guarded"] as const)(
    "the real Workflow child of %s inherits the shared resolution port when calling the Agent",
    async (mode) => {
      const root = await mkdtemp(join(tmpdir(), "pixcode-workflow-selection-"));
      const store = await createSqliteSessionStore({ dbPath: ":memory:" });
      const parent = {
        providerId: "parent",
        modelId: "model",
        options: { reasoningLevel: "high" },
      };
      const original = {
        providerId: "old-account",
        modelId: "model",
        options: { reasoningLevel: "high" },
      };
      const effective = { ...original, providerId: "new-account" };
      const resolve = vi.fn(() => ({ effectiveSelection: effective }));
      const executed: string[] = [];
      let requestedChild = false;
      const execution = vi.spyOn(executionAdapters, "createNodeExecutionAdapter");
      const app = await createRegistryBackedTestApp({
        env: { PIXCODE_HOME: root },
        skipUserConfig: true,
        sessionStore: store,
        providerRegistry: createTestProviderRegistry([parent, effective]),
        resolveEffectiveModelSelection: resolve,
        runtimeConfig: {
          mode,
          workingDirectory: root,
          mcp: { enabled: false },
          modelSelection: parent,
          subagents: {
            profiles: [
              {
                name: "researcher",
                description: "Research",
                source: "user",
                tools: ["Read"],
                systemPrompt: "Return a result.",
                modelSelection: original,
              },
            ],
          },
        },
        modelExecutor: {
          async generateText(_request, execution) {
            executed.push(execution.providerId);
            const usage = { inputTokens: 1, outputTokens: 1, totalTokens: 2 };
            if (!requestedChild) {
              requestedChild = true;
              return {
                finishReason: "tool-calls",
                text: "",
                usage,
                toolCalls: [
                  {
                    id: "workflow-research",
                    name: "Agent",
                    input: {
                      description: "Research",
                      prompt: "Research",
                      subagent_type: "researcher",
                    },
                  },
                ],
              };
            }
            return {
              finishReason: "stop",
              text: JSON.stringify({ reasoning: "ok", verdict: "pass" }),
              usage,
            };
          },
        },
      });
      try {
        await app.runExpertWorkflow({ task: "Research with the researcher." });
        expect(execution.mock.calls.length).toBeGreaterThanOrEqual(2);
        for (const [options] of execution.mock.calls) {
          expect(options?.bashOutputTempDir).toBe(tmpdir());
        }
        expect(resolve).toHaveBeenCalledWith(original);
        expect(executed).toContain("new-account");
        expect(executed).not.toContain("old-account");
        expect(original.providerId).toBe("old-account");
        expect(app.runtime.getSessionModelSelection()).toEqual(parent);
        expect(app.runtime.getMode()).toBe(mode);
      } finally {
        execution.mockRestore();
        await app.close?.();
        store.close();
        await rm(root, { recursive: true, force: true });
      }
    },
  );
});
