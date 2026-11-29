import { describe, expect, it } from "vitest";
import {
  SessionEventType,
  createRootTraceContext,
  createSessionId,
  createToolCallId,
  createTurnId,
  type ListModelsOutput,
  type ModelCatalogEntry,
  type ModelCatalogPort,
  type PermissionRequestedPayload,
  type SessionEvent,
  type ToolExecutionResult,
} from "@pixcode/contracts";
import { PermissionService, defaultPermissionConfig } from "../src/permission/service.js";
import { createToolExecutor } from "../src/tool/executor.js";
import { listModelsToolEntry } from "../src/tool/handlers/list-models.js";
import { createToolRegistry } from "../src/tool/registry.js";
import type { ToolExecutionContext, ToolHandlerFailure } from "../src/tool/types.js";

function entry(
  providerId: string,
  modelId: string,
  extra: Partial<ModelCatalogEntry> = {},
): ModelCatalogEntry {
  return { providerId, modelId, reasoningLevels: [], current: false, ...extra };
}

interface RunOutcome {
  listCalls: number;
  permissionRequested: PermissionRequestedPayload[];
  result: ToolExecutionResult;
}

/**
 * Missing ports (`entries === undefined`) is a first-class scenario, not "forgot to wire": the tool must return structured failures instead
 * Empty directory. Counting `listCalls` is to nail the **call side** half of the port agreement of "reading the live view every time it is called".
 */
async function run(name: string, entries: ModelCatalogEntry[] | undefined): Promise<RunOutcome> {
  const sessionId = createSessionId(name);
  const turnId = createTurnId(name);
  const traceContext = createRootTraceContext({ sessionId, turnId });
  const events: SessionEvent[] = [];
  let listCalls = 0;

  const registry = createToolRegistry();
  registry.register(listModelsToolEntry);

  const modelCatalogPort: ModelCatalogPort | undefined =
    entries === undefined
      ? undefined
      : {
          listModels() {
            listCalls += 1;
            return entries;
          },
        };

  const executor = createToolExecutor({
    emitEvent: async (event) => {
      events.push(event);
    },
    ...(modelCatalogPort === undefined ? {} : { modelCatalogPort }),
    mode: "build",
    permissionBroker: {
      async requestPermission() {
        return { decision: "allow" as const };
      },
    },
    permissionService: new PermissionService(defaultPermissionConfig),
    registry,
    sessionId,
    turnId,
    traceContext,
    workingDirectory: "/workspace/never-read",
  });

  const result = await executor.execute(
    { id: createToolCallId(name), input: {}, name: "ListModels" },
    { traceContext },
  );

  return {
    listCalls,
    permissionRequested: events
      .filter((event) => event.type === SessionEventType.PermissionRequested)
      .map((event) => event.payload as PermissionRequestedPayload),
    result,
  };
}

describe("ListModels", () => {
  it("lists the catalog without asking for permission, and marks the session's model", async () => {
    const outcome = await run("list-models-basic", [
      entry("account-provider", "glm-4.6", {
        providerLabel: "account provider",
        reasoningLevels: ["low", "high"],
        defaultReasoningLevel: "high",
        contextWindow: 200_000,
        current: true,
      }),
      entry("openai", "gpt-5", { providerLabel: "OpenAI" }),
    ]);

    expect(outcome.permissionRequested).toHaveLength(0);
    expect(outcome.result.success).toBe(true);
    expect(outcome.listCalls).toBe(1);

    const output = outcome.result.output as ListModelsOutput;
    expect(output.current).toBe("account-provider/glm-4.6");
    expect(output.models).toHaveLength(2);
    // `id` is the half of `subagent_model` that can be copied verbatim: without gears.
    expect(output.models[0]).toEqual({
      id: "account-provider/glm-4.6",
      providerId: "account-provider",
      modelId: "glm-4.6",
      providerLabel: "account provider",
      reasoningLevels: ["low", "high"],
      defaultReasoningLevel: "high",
      contextWindow: 200_000,
    });
    // Models without gears give an empty array (the reader knows from this that the `$` is wrong), and the remaining optional fields are completely absent.
    expect(output.models[1]!.reasoningLevels).toEqual([]);
    expect("defaultReasoningLevel" in output.models[1]!).toBe(false);
    expect("disabledReason" in output.models[1]!).toBe(false);
  });

  it("projects one line per model with its levels, the current marker and the disabled reason", async () => {
    const outcome = await run("list-models-projection", [
      entry("account-provider", "glm-4.6", {
        providerLabel: "account provider",
        reasoningLevels: ["low", "medium", "high"],
        defaultReasoningLevel: "high",
        current: true,
      }),
      entry("openai", "gpt-5", {
        providerLabel: "OpenAI",
        disabledReason: "no API key configured",
      }),
    ]);

    const modelContent = String(outcome.result.modelContent ?? "");
    expect(modelContent).toContain('<models count="2">');
    expect(modelContent).toContain(
      "account-provider/glm-4.6 — account provider; levels: low,medium,high (default high) [current]",
    );
    expect(modelContent).toContain("openai/gpt-5 — OpenAI [disabled: no API key configured]");
    // Only one item can be the current item, and the disabled item should not be marked accordingly.
    expect(modelContent).not.toContain("openai/gpt-5 — OpenAI [current]");
  });

  it("omits `current` when nothing in the catalog is the session's model", async () => {
    const outcome = await run("list-models-no-current", [entry("openai", "gpt-5")]);
    const output = outcome.result.output as ListModelsOutput;
    expect("current" in output).toBe(false);
  });

  it("says so in a sentence when the host has no models configured", async () => {
    const outcome = await run("list-models-empty", []);
    expect((outcome.result.output as ListModelsOutput).models).toEqual([]);
    const modelContent = String(outcome.result.modelContent ?? "");
    expect(modelContent).toContain("No models are configured on this host.");
    expect(modelContent).toContain("subagent_model");
  });

  /**
   * The absence of a port will never degenerate into an empty directory: that will cause the model to say "this session cannot read the directory" as "you don't have a model at all".
   * And the user is using one (`workflow_introspection_unavailable` for the same reason).
   */
  it("fails as a business error, not an empty list, when the host wired no catalog", async () => {
    const outcome = await run("list-models-unavailable", undefined);
    expect(outcome.result.success).toBe(false);

    // The discriminant key is in the message prefix (same as `workflow_introspection_unavailable`), so read handler's
    // The original is returned instead of the executor's projected error object.
    const failure = (await listModelsToolEntry.handler(
      {},
      { workingDirectory: "/workspace/never-read" } as unknown as ToolExecutionContext,
    )) as ToolHandlerFailure;
    expect(failure.result).toBe(false);
    expect(failure.message).toContain("model_catalog_unavailable");
    expect(failure.message).toContain("capability gap");
    expect(failure.message).toContain("subagent_model");
  });

  it("is read-only, needs no approval and is safe to run alongside other tools", () => {
    expect(listModelsToolEntry.metadata.readOnly).toBe(true);
    expect(listModelsToolEntry.metadata.needsApproval).toBe(false);
    expect(listModelsToolEntry.metadata.concurrentSafe).toBe(true);
    expect(listModelsToolEntry.metadata.sideEffectScope).toBe("none");
    expect(listModelsToolEntry.permission?.needsApproval).toBe(false);
    expect(listModelsToolEntry.resultBudget?.maxModelBytes).toBe(24_000);
  });

  /**
   * The description is the only reader of the model, and this tool is most easily misunderstood as the entrance to "switch my own model" - that will happen again
   * Model switches reported to users that never occurred.
   */
  it("tells the model the id pastes into subagent_model and that the session model does not move", () => {
    const description = listModelsToolEntry.metadata.description ?? "";
    expect(description).toContain("subagent_model");
    expect(description).toContain("does NOT change the model you are running on");
    expect(description).toContain("[current]");
    expect(description).toContain("$<level>");
  });

  it("rejects any input: the catalog is one table and has no knobs", async () => {
    const sessionId = createSessionId("list-models-strict");
    const turnId = createTurnId("list-models-strict");
    const traceContext = createRootTraceContext({ sessionId, turnId });
    const registry = createToolRegistry();
    registry.register(listModelsToolEntry);
    const executor = createToolExecutor({
      emitEvent: async () => {},
      modelCatalogPort: { listModels: () => [] },
      mode: "build",
      permissionBroker: {
        async requestPermission() {
          return { decision: "allow" as const };
        },
      },
      permissionService: new PermissionService(defaultPermissionConfig),
      registry,
      sessionId,
      turnId,
      traceContext,
      workingDirectory: "/workspace/never-read",
    });

    const result = await executor.execute(
      {
        id: createToolCallId("list-models-strict"),
        input: { providerId: "openai" },
        name: "ListModels",
      },
      { traceContext },
    );
    expect(result.success).toBe(false);
  });
});
