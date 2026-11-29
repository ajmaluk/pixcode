import { describe, expect, it } from "vitest";
import { amendWorkflowToolEntry } from "../../src/tool/handlers/amend-workflow.js";
import { listModelsToolEntry } from "../../src/tool/handlers/list-models.js";
import { fillWorkflowHoleToolEntry } from "../../src/tool/handlers/fill-workflow-hole.js";
import { createToolRegistry } from "../../src/tool/registry.js";
import {
  AmendWorkflowInputSchema,
  ListModelsInputSchema,
  FillWorkflowHoleInputSchema,
  type WorkflowToolEntrypoints,
} from "../../src/tool/workflow-entrypoints/contract.js";

const entries: WorkflowToolEntrypoints = {
  amendWorkflow: amendWorkflowToolEntry,
  listModels: listModelsToolEntry,
  fillWorkflowHole: fillWorkflowHoleToolEntry,
};

describe("Workflow tool entry contract", () => {
  it("Register the original tool entry in the same directory without changing the deferred classification and approval requirements.", () => {
    const registry = createToolRegistry();
    registry.register(entries.amendWorkflow);
    registry.register(entries.listModels);
    registry.register(entries.fillWorkflowHole);
    expect(registry.get("AmendWorkflow")).toBe(entries.amendWorkflow);
    expect(registry.get("ListModels")).toBe(entries.listModels);
    expect(registry.get("FillWorkflowHole")).toBe(entries.fillWorkflowHole);
    expect(entries.amendWorkflow.metadata.shouldDefer).toBe(true);
    expect(entries.listModels.metadata.shouldDefer).toBe(true);
    expect(entries.fillWorkflowHole.metadata.shouldDefer).toBe(true);
    expect(entries.amendWorkflow.permission?.alwaysAsk).toBe(true);
    expect(entries.listModels.permission?.needsApproval).toBe(false);
  });

  it("Leave blank space and keep the same parameter contract and approval boundary.", () => {
    expect(entries.fillWorkflowHole.runtimeInputSchema).toBe(FillWorkflowHoleInputSchema);
    expect(FillWorkflowHoleInputSchema.safeParse({}).success).toBe(false);
    expect(entries.fillWorkflowHole.metadata.readOnly).toBe(false);
    expect(entries.fillWorkflowHole.metadata.concurrentSafe).toBe(true);
    expect(entries.fillWorkflowHole.permission?.alwaysAsk).toBe(true);
  });

  it("Model catalog queries still only accept empty parameters", () => {
    expect(entries.listModels.runtimeInputSchema).toBe(ListModelsInputSchema);
    expect(ListModelsInputSchema.safeParse({}).success).toBe(true);
    expect(ListModelsInputSchema.safeParse({ model: "example/model" }).success).toBe(false);
  });

  it("Revisions must specify a predecessor, omitting the script preserves inheritance semantics", () => {
    expect(entries.amendWorkflow.runtimeInputSchema).toBe(AmendWorkflowInputSchema);
    expect(AmendWorkflowInputSchema.safeParse({}).success).toBe(false);
    expect(
      AmendWorkflowInputSchema.parse({ run_id: "run-example", max_concurrency: null }),
    ).toEqual({
      run_id: "run-example",
      max_concurrency: null,
    });
  });
});
