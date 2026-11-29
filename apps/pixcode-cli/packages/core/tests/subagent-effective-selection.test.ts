import { describe, expect, it, vi } from "vitest";
import { resolveSubagentSelection } from "../src/runtime/helpers/subagent-selection.js";
import { projectExecutionErrorPayload } from "../src/errors/error-payload.js";
import { createErrorResult } from "../src/tool/executor/errors.js";
import type { EffectiveModelSelectionResult } from "@pixcode/shared/model-selection";
import { modelContentForToolResult } from "../src/runtime/helpers/tool-result.js";

describe("Explicit Subagent selection uses injected public resolution", () => {
  const original = Object.freeze({
    providerId: "account:pixcode-individual-coding-plan",
    modelId: "GLM-5.3",
    options: Object.freeze({ reasoningLevel: "high" }),
  });
  const effective = { ...original, providerId: "account:pixcode-team-coding-plan" };

  it.each([
    "selection-missing",
    "account-connection-unavailable",
    "provider-not-found",
    "model-not-found",
    "reasoning-level-missing",
    "reasoning-level-not-supported",
  ] as const)("real error projection and tool results preserve reason %s", (reason) => {
    let caught: Error | undefined;
    try {
      resolveSubagentSelection({
        profileSelection: original,
        resolveSelection: () => ({ effectiveSelection: effective, selectionIssue: reason }),
      });
    } catch (error) {
      caught = error as Error;
    }
    expect(caught).toBeDefined();
    const projected = projectExecutionErrorPayload(caught);
    expect(projected.attribution).toMatchObject({
      reason,
      providerId: effective.providerId,
      modelId: effective.modelId,
    });
    expect(projected.detail).toContain(`reason=${reason}`);
    expect(projected.message).toContain(reason);
    expect(projected.message).toContain(original.providerId);
    expect(projected.message).toMatch(/Cannot start subagent:/);
    const result = createErrorResult(
      { id: "tool-selection", name: "Agent", input: {} } as Parameters<typeof createErrorResult>[0],
      caught!,
    );
    expect(result.error?.message).toBe(projected.message);
    expect(result.error?.detail).toContain(reason);
    expect(modelContentForToolResult(result)).toContain(reason);
    expect(result.success).toBe(false);
  });

  it("When there is no valid identity, only the original selection is described, and no remapped execution identity is assumed.", () => {
    let caught: unknown;
    try {
      resolveSubagentSelection({
        profileSelection: original,
        resolveSelection: (): EffectiveModelSelectionResult => ({
          effectiveSelection: null,
          selectionIssue: "account-connection-unavailable",
        }),
      });
    } catch (error) {
      caught = error;
    }
    const projected = projectExecutionErrorPayload(caught);
    expect(projected.message).toContain(original.providerId);
    expect(projected.attribution).not.toHaveProperty("providerId");
  });

  it("Only parse this explicit intention and retain the original profile", () => {
    const resolveSelection = vi.fn(() => ({ effectiveSelection: effective }));
    expect(resolveSubagentSelection({ profileSelection: original, resolveSelection })).toEqual({
      selection: effective,
      hasConcreteModel: true,
    });
    expect(resolveSelection).toHaveBeenCalledWith(original);
  });

  it("Blocked when there is no valid same model, and cannot fall back to the parent model", () => {
    expect(() =>
      resolveSubagentSelection({
        profileSelection: original,
        parentSelection: effective,
        resolveSelection: () => ({ effectiveSelection: null, selectionIssue: "model-not-found" }),
      }),
    ).toThrow();
  });

  it("Inheritance and explicit internal override are not reparsed", () => {
    const resolveSelection = vi.fn(() => ({ effectiveSelection: null }));
    expect(
      resolveSubagentSelection({ parentSelection: original, resolveSelection }).selection,
    ).toEqual(original);
    expect(
      resolveSubagentSelection({
        profileSelection: original,
        overrideSelection: effective,
        resolveSelection,
      }).selection,
    ).toEqual(effective);
    expect(resolveSelection).not.toHaveBeenCalled();
  });

  it("Standalone CLI without service injection retains original behavior", () => {
    expect(resolveSubagentSelection({ profileSelection: original }).selection).toEqual(original);
  });

  it("When public parsing returns partial results with missing slots, the reason is retained and execution is blocked.", () => {
    expect(() =>
      resolveSubagentSelection({
        profileSelection: original,
        resolveSelection: () => ({
          effectiveSelection: { providerId: effective.providerId, modelId: effective.modelId },
          selectionIssue: "reasoning-level-not-supported",
        }),
      }),
    ).toThrow(
      expect.objectContaining({
        context: expect.objectContaining({ selectionIssue: "reasoning-level-not-supported" }),
      }),
    );
  });
});
