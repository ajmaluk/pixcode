// Resident Selection derivation regression for session forks (forks/pre-edit forks).
// Bug: The original model is not carried over after the session being accelerated is forked - the bifurcation point message records a single round of execution of the accelerator card
// Selection (highspeed-card-spec §5), the old implementation inherited it as a session selection to the child.
import { describe, expect, it } from "vitest";
import {
  cloneModelSelection,
  derivedSessionModelSelection,
  modelSelectionWithOptionFallback,
} from "../src/pixcode-protocol/fork-model-selection.js";

const sessionSelection = {
  providerId: "builtin:pixcode-coding-plan",
  modelId: "glm-4.6",
  options: { reasoningLevel: "high" },
};

describe("Resident Selection for derived sessions", () => {
  it("When the bifurcation point is the acceleration wheel, it returns to the parent session resident Selection and does not inherit the acceleration Provider.", () => {
    for (const providerId of ["account:pixcode-highspeed-card"]) {
      const derived = derivedSessionModelSelection(
        { providerId, modelId: "glm-5", options: { reasoningLevel: "max" } },
        sessionSelection,
      );

      // The session-resident Selection is never overwritten during acceleration, it is the user's original model.
      expect(derived).toEqual(sessionSelection);
      expect(derived).not.toBe(sessionSelection);
    }
  });

  it("When the parent session does not have a resident Selection, it is better to leave it blank than to write the acceleration Provider into the child.", () => {
    expect(
      derivedSessionModelSelection(
        { providerId: "account:pixcode-highspeed-card", modelId: "glm-5" },
        undefined,
      ),
    ).toBeUndefined();
  });

  it("Ordinary bifurcation points inherit the message selection, and fall back to the session level when the reasoning level is missing.", () => {
    expect(
      derivedSessionModelSelection(
        { providerId: "provider-a", modelId: "model-a", options: { reasoningLevel: "low" } },
        sessionSelection,
      ),
    ).toEqual({
      providerId: "provider-a",
      modelId: "model-a",
      options: { reasoningLevel: "low" },
    });
    expect(
      derivedSessionModelSelection(
        { providerId: "provider-a", modelId: "model-a" },
        sessionSelection,
      ),
    ).toEqual({
      providerId: "provider-a",
      modelId: "model-a",
      options: { reasoningLevel: "high" },
    });
  });

  it("The bifurcation point message does not have a selection fact and is derived by session-resident Selection.", () => {
    expect(derivedSessionModelSelection(undefined, sessionSelection)).toEqual(sessionSelection);
    expect(derivedSessionModelSelection(undefined, undefined)).toBeUndefined();
  });
});

describe("Selection copy primitive", () => {
  it("cloneModelSelection does not share options reference with source", () => {
    const cloned = cloneModelSelection(sessionSelection);
    expect(cloned).toEqual(sessionSelection);
    expect(cloned?.options).not.toBe(sessionSelection.options);
    expect(cloneModelSelection(undefined)).toBeUndefined();
  });

  it("modelSelectionWithOptionFallback Preserves the requested model identity when there is no fallback value", () => {
    expect(modelSelectionWithOptionFallback({ providerId: "p", modelId: "m" }, undefined)).toEqual({
      providerId: "p",
      modelId: "m",
    });
  });
});
