import { describe, expect, it } from "vitest";
import type { ModelCatalogEntry } from "@pixcode/contracts";
import {
  describeWorkflowSubagentModel,
  formatModelCatalogId,
  parseWorkflowSubagentModel,
  resolveModelReference,
} from "../src/tool/handlers/model-reference.js";

/**
 * Minimal constructor for directory entries. `reasoningLevels` and `current` are **required** on port contracts (empty arrays and
 * false each has its own meaning), so default values ​​are given here rather than leaving them absent.
 */
function entry(
  providerId: string,
  modelId: string,
  extra: Partial<ModelCatalogEntry> = {},
): ModelCatalogEntry {
  return { providerId, modelId, reasoningLevels: [], current: false, ...extra };
}

function expectOk(resolution: ReturnType<typeof resolveModelReference>) {
  expect(resolution.ok).toBe(true);
  if (!resolution.ok) throw new Error(`expected a resolution, got ${resolution.reason}`);
  return resolution;
}

function expectFailure(resolution: ReturnType<typeof resolveModelReference>) {
  expect(resolution.ok).toBe(false);
  if (resolution.ok) throw new Error("expected a failure");
  return resolution;
}

describe("resolveModelReference — third-level matching", () => {
  it("Level 1: The full name is accurate, even if the naked name is unique elsewhere", () => {
    const entries = [entry("acme", "glm-4.6"), entry("openai", "glm-4.6")];
    const resolved = expectOk(resolveModelReference("openai/glm-4.6", entries));
    expect(resolved.canonical).toBe("openai/glm-4.6");
    expect(resolved.selection).toEqual({ providerId: "openai", modelId: "glm-4.6" });
    expect(resolved.entry).toBe(entries[1]);
  });

  it("Level 2: Take the naked model name if it exists under the provider of the current session.", () => {
    const entries = [entry("acme", "glm-4.6", { current: true }), entry("acme", "glm-4.6-flash")];
    expect(expectOk(resolveModelReference("glm-4.6-flash", entries)).canonical).toBe(
      "acme/glm-4.6-flash",
    );
  });

  it("Level 3: The naked name is only available under other providers → other_provider, and will never be billed quietly.", () => {
    // Incident situation: The session is running on the team plan, `GLM-5.3-Flash` is only allocated under the personal key; the old rule is "take the only one"
    // A "lightweight model" that lets the master agent make its own decisions sends subagents all to another bill.
    const entries = [
      entry("team", "glm-5.3", { current: true }),
      entry("personal", "glm-5.3-flash"),
    ];
    const failed = expectFailure(resolveModelReference("glm-5.3-flash", entries));
    expect(failed.reason).toBe("other_provider");
    expect(failed.message).toContain("session's provider (team)");
    expect(failed.message).toContain("personal/glm-5.3-flash");
    expect(failed.message).toContain("ask the user first");
    expect(failed.candidates).toHaveLength(1);
  });

  it("The full name is used across providers as usual: that's how it's written when the user names it.", () => {
    const entries = [
      entry("team", "glm-5.3", { current: true }),
      entry("personal", "glm-5.3-flash"),
    ];
    expect(expectOk(resolveModelReference("personal/glm-5.3-flash", entries)).canonical).toBe(
      "personal/glm-5.3-flash",
    );
  });

  it("When the entry with the same name under the current provider is disabled, the naked name will not slip to other providers.", () => {
    const entries = [
      entry("team", "glm-5.3", { current: true }),
      entry("team", "glm-5.3-flash", { disabledReason: "no key" }),
      entry("personal", "glm-5.3-flash"),
    ];
    expect(expectFailure(resolveModelReference("glm-5.3-flash", entries)).reason).toBe(
      "other_provider",
    );
  });

  it("When there is no current entry in the directory, there is no boundary to keep: just take the unique naked name", () => {
    const entries = [entry("acme", "glm-4.6"), entry("openai", "gpt-5")];
    expect(expectOk(resolveModelReference("gpt-5", entries)).canonical).toBe("openai/gpt-5");
  });

  it("Level 2: When multiple providers are collided with a naked name, the one in the current session wins.", () => {
    const entries = [
      entry("acme", "glm-4.6"),
      entry("account-provider", "glm-4.6", { current: true }),
      entry("openrouter", "glm-4.6"),
    ];
    const resolved = expectOk(resolveModelReference("glm-4.6", entries));
    expect(resolved.canonical).toBe("account-provider/glm-4.6");
  });

  it("There is no current item and multiple providers are hit by naked names: return ambiguous and list all the full names hit.", () => {
    const entries = [entry("acme", "glm-4.6"), entry("openrouter", "glm-4.6")];
    const failed = expectFailure(resolveModelReference("glm-4.6", entries));
    expect(failed.reason).toBe("ambiguous");
    expect(failed.message).toContain("acme/glm-4.6");
    expect(failed.message).toContain("openrouter/glm-4.6");
    expect(failed.message).toContain("providerId/modelId");
    expect(failed.candidates).toHaveLength(2);
  });

  it("All three comparisons are case-insensitive, and the standard form uses the registry's own spelling.", () => {
    const entries = [entry("Acme", "GLM-4.6")];
    // The user can type in any case; the one filled back into `subagent_model` must be spelled exactly as it is in the directory.
    expect(expectOk(resolveModelReference("acme/glm-4.6", entries)).canonical).toBe(
      "Acme/GLM-4.6",
    );
    expect(expectOk(resolveModelReference("GLM-4.6", entries)).canonical).toBe("Acme/GLM-4.6");
    expect(expectOk(resolveModelReference("  glm-4.6  ", entries)).canonical).toBe(
      "Acme/GLM-4.6",
    );
  });
});

describe("resolveModelReference — disable entries", () => {
  it("Return disabled only when disabled items are matched, and state the reason for each item.", () => {
    const entries = [entry("acme", "glm-4.6", { disabledReason: "no API key configured" })];
    const failed = expectFailure(resolveModelReference("glm-4.6", entries));
    expect(failed.reason).toBe("disabled");
    expect(failed.message).toContain("no API key configured");
    expect(failed.message).toContain("acme/glm-4.6");
    expect(failed.candidates).toEqual(entries);
  });

  it("Disabled entries never participate in Tier 3 ambiguities: enabled entries with the same name win as usual", () => {
    const entries = [
      entry("acme", "glm-4.6", { disabledReason: "disabled by policy" }),
      entry("account-provider", "glm-4.6"),
    ];
    // Only one is available, so current doesn't need to be specific and shouldn't be ambiguous.
    expect(expectOk(resolveModelReference("glm-4.6", entries)).canonical).toBe("account-provider/glm-4.6");
  });

  it("Disabled entries do not appear in the not_found list: picking a name that cannot be used will only lead to a second failure.", () => {
    const entries = [
      entry("acme", "glm-4.6", { disabledReason: "no API key configured" }),
      entry("openai", "gpt-5"),
    ];
    const failed = expectFailure(resolveModelReference("claude-opus-5", entries));
    expect(failed.message).toContain("openai/gpt-5");
    expect(failed.message).not.toContain("acme/glm-4.6");
    expect(failed.candidates).toEqual([entries[1]]);
  });
});

describe("resolveModelReference — Copywriting of not_found", () => {
  it("Name the string given, list the available ids and mark the current item, and give the ListModels path at the end", () => {
    const entries = [entry("acme", "glm-4.6", { current: true }), entry("openai", "gpt-5")];
    const failed = expectFailure(resolveModelReference("gemini-3", entries));
    expect(failed.reason).toBe("not_found");
    expect(failed.message).toContain("`gemini-3`");
    expect(failed.message).toContain("acme/glm-4.6 [current]");
    expect(failed.message).toContain("openai/gpt-5");
    expect(failed.message).not.toContain("openai/gpt-5 [current]");
    expect(failed.message).toContain("Pass one of these ids, or call ListModels.");
  });

  it("When the directory itself is empty, it says \"This machine does not have a model\" instead of giving an empty list.", () => {
    const failed = expectFailure(resolveModelReference("gpt-5", []));
    expect(failed.reason).toBe("not_found");
    expect(failed.message).toContain("No models are configured on this host.");
    expect(failed.candidates).toEqual([]);
  });

  it("The list is capped at 40 lines, and the rest should be replaced with a sentence that can get the full amount.", () => {
    const entries = Array.from({ length: 60 }, (_, index) => entry("p", `m-${index}`));
    const failed = expectFailure(resolveModelReference("nope", entries));
    const listed = failed.message.split("\n").filter((line) => line.startsWith("p/m-"));
    expect(listed).toHaveLength(40);
    expect(failed.message).toContain("… and 20 more.");
    // candidates is not truncated: it is a structured fact for the caller, only the model-oriented copy is truncated.
    expect(failed.candidates).toHaveLength(60);
  });
});

describe("resolveModelReference — $reasoningLevel", () => {
  const LEVELED = entry("account-provider", "glm-4.6", {
    reasoningLevels: ["low", "medium", "high"],
    defaultReasoningLevel: "high",
  });

  it("After giving the legal gear, bring it into the selection and use the spelling in the registry.", () => {
    const resolved = expectOk(resolveModelReference("account-provider/glm-4.6$LOW", [LEVELED]));
    expect(resolved.selection.options).toEqual({ reasoningLevel: "low" });
    expect(resolved.canonical).toBe("account-provider/glm-4.6$low");
  });

  it("The naked name plus gear will also go to the 2nd gear.", () => {
    expect(expectOk(resolveModelReference("glm-4.6$medium", [LEVELED])).canonical).toBe(
      "account-provider/glm-4.6$medium",
    );
  });

  it("If the level is not known, return reasoning_level_unknown and list the level and default level of this model.", () => {
    const failed = expectFailure(resolveModelReference("glm-4.6$ultra", [LEVELED]));
    expect(failed.reason).toBe("reasoning_level_unknown");
    expect(failed.message).toContain("`ultra`");
    expect(failed.message).toContain("low, medium, high");
    expect(failed.message).toContain("Omit the suffix to use high.");
    // This copy will not be included in the entire catalog: the model name is correct, only the gear is wrong.
    expect(failed.candidates).toEqual([LEVELED]);
  });

  it("explains that the model has no level at all when `$` is used with a model that has no level", () => {
    const failed = expectFailure(resolveModelReference("gpt-5$high", [entry("openai", "gpt-5")]));
    expect(failed.reason).toBe("reasoning_level_unknown");
    expect(failed.message).toContain("has no reasoning levels");
  });

  it("If no file is given, the registry default file will be used.", () => {
    expect(expectOk(resolveModelReference("glm-4.6", [LEVELED])).selection.options).toEqual({
      reasoningLevel: "high",
    });
  });

  it("Options will not be created when the model has no gears.", () => {
    const resolved = expectOk(resolveModelReference("gpt-5", [entry("openai", "gpt-5")]));
    expect(resolved.selection.options).toBeUndefined();
    expect(resolved.canonical).toBe("openai/gpt-5");
  });

  it("When there is a file but the registry does not provide a default file, options will not be created: if there is no available one, we will not guess.", () => {
    const noDefault = entry("openai", "o5", { reasoningLevels: ["low", "high"] });
    expect(expectOk(resolveModelReference("o5", [noDefault])).selection.options).toBeUndefined();
  });
});

describe("Reading and writing in standard form", () => {
  it("describeWorkflowSubagentModel only appears when the model is set, and indicates that the main agent has not been changed.", () => {
    expect(describeWorkflowSubagentModel(undefined)).toBe("");
    expect(describeWorkflowSubagentModel("account-provider/glm-4.6$high")).toBe(
      " Subagents run on account-provider/glm-4.6$high (the main agent stays on the session model).",
    );
  });

  it("parseWorkflowSubagentModel splits the standard shape back to selection, and if it is absent, it is absent.", () => {
    expect(parseWorkflowSubagentModel(undefined)).toBeUndefined();
    expect(parseWorkflowSubagentModel("account-provider/glm-4.6$high")).toEqual({
      providerId: "account-provider",
      modelId: "glm-4.6",
      options: { reasoningLevel: "high" },
    });
  });

  it("parseWorkflowSubagentModel shouts out unnormalized strings instead of silently discarding the model the user wants.", () => {
    // The string that reaches handler must have passed resolveInput, so the failure here is a wiring failure.
    expect(() => parseWorkflowSubagentModel("glm-4.6")).toThrow(/un-canonicalised/u);
  });

  it("formatModelCatalogId without gear: id is the half that can be copied verbatim into subagent_model", () => {
    expect(formatModelCatalogId(entry("account-provider", "glm-4.6", { reasoningLevels: ["high"] }))).toBe(
      "account-provider/glm-4.6",
    );
  });
});
