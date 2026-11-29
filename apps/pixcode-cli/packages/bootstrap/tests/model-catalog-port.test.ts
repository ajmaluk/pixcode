/**
 * Host implementation of ModelCatalogPort (src/app/model-catalog-port.ts).
 *
 * Four facts are nailed down: live view rereading, the `current` flag, default gear rules, and models without gears.
 * Use a mutable fake registry instead of a true ProviderRegistry: what is tested is the projection and "when to read the view",
 * And the registry's own assembly has its own use cases (packages/provider).
 */

import { describe, expect, it } from "vitest";
import type { ModelSelection } from "@pixcode/shared/model-selection";
import { createModelCatalogPort } from "../src/app/model-catalog-port.js";
import type { ProviderRegistryModelSource } from "../src/app/provider-registry-model-runtime.js";

interface FakeModel {
  modelId: string;
  reasoningLevels: string[];
  contextWindow?: number;
}

interface FakeProvider {
  providerId: string;
  /** The three real states of the registry: named, explicitly cleared (`null`), and never named (absent). */
  providerName?: string | null;
  models: FakeModel[];
}

/**
 * Only implement `getView()`: the implementation under test deliberately does not touch other members of the registry (it enumerates the entire view and does not
 * check). The remaining members throw errors, so "the implementation secretly uses an extra entrance" will be immediately exposed in the use case.
 */
function fakeRegistry(providers: FakeProvider[]): {
  registry: ProviderRegistryModelSource;
  setProviders: (next: FakeProvider[]) => void;
  viewReads: () => number;
} {
  let current = providers;
  let reads = 0;
  const registry = {
    getView() {
      reads += 1;
      return {
        revision: reads,
        providers: current.map((provider) => ({
          providerId: provider.providerId,
          ...(provider.providerName === undefined ? {} : { providerName: provider.providerName }),
          config: {},
          models: provider.models.map((model) => ({
            modelId: model.modelId,
            config: {
              optionSpecs: { reasoningLevel: { values: model.reasoningLevels } },
              properties: { contextWindow: model.contextWindow },
            },
          })),
        })),
      };
    },
    getProvider() {
      throw new Error("the catalog port must not point-query the registry");
    },
    getModel() {
      throw new Error("the catalog port must not point-query the registry");
    },
    validateSelection() {
      throw new Error("the catalog port must not validate selections");
    },
    onDidChange() {
      throw new Error("the catalog port must not subscribe; it re-reads on every call");
    },
  } as unknown as ProviderRegistryModelSource;
  return {
    registry,
    setProviders: (next) => {
      current = next;
    },
    viewReads: () => reads,
  };
}

const ZHIPU: FakeProvider = {
  providerId: "zhipu",
  providerName: "Acme",
  models: [
    { modelId: "glm-5.3", reasoningLevels: ["low", "medium", "high"], contextWindow: 200_000 },
    { modelId: "glm-5.3-flash", reasoningLevels: [] },
  ],
};

describe("createModelCatalogPort", () => {
  it("re-reads the live registry view on every call (2026-09-02 stale provider incident)", () => {
    // Identification use case: The registry changes only after construction. A directory that is frozen during construction will give the old answer on the second enumeration,
    // The analysis of `subagent_model` is based on it to select the model.
    const fake = fakeRegistry([ZHIPU]);
    const port = createModelCatalogPort({ registry: fake.registry, currentSelection: () => undefined });

    expect(port.listModels().map((entry) => entry.modelId)).toEqual(["glm-5.3", "glm-5.3-flash"]);
    expect(fake.viewReads()).toBe(1);

    fake.setProviders([
      { providerId: "anthropic", models: [{ modelId: "sonnet", reasoningLevels: [] }] },
    ]);
    expect(port.listModels().map((entry) => `${entry.providerId}/${entry.modelId}`)).toEqual([
      "anthropic/sonnet",
    ]);
    // The view is read exactly once per call: neither cached nor read repeatedly for an enumeration.
    expect(fake.viewReads()).toBe(2);
  });

  it("flags exactly the entry that matches the session selection, ignoring reasoning options", () => {
    const fake = fakeRegistry([
      ZHIPU,
      { providerId: "anthropic", models: [{ modelId: "glm-5.3", reasoningLevels: [] }] },
    ]);
    // With the reasoning option selected, entries are matched in two parts by identity (options are not part of the identity).
    const selection: ModelSelection = {
      providerId: "zhipu",
      modelId: "glm-5.3",
      options: { reasoningLevel: "high" },
    };
    const port = createModelCatalogPort({
      registry: fake.registry,
      currentSelection: () => selection,
    });

    const entries = port.listModels();
    expect(entries.filter((entry) => entry.current)).toHaveLength(1);
    expect(entries.find((entry) => entry.current)).toMatchObject({
      providerId: "zhipu",
      modelId: "glm-5.3",
    });
    // It is **not** true that the model with the same name is hung under another provider: the criterion is provider + model, not bare id.
    expect(entries.find((entry) => entry.providerId === "anthropic")?.current).toBe(false);
  });

  it("no session selection at all: every entry is current: false", () => {
    const fake = fakeRegistry([ZHIPU]);
    const port = createModelCatalogPort({
      registry: fake.registry,
      currentSelection: () => undefined,
    });
    expect(port.listModels().every((entry) => entry.current === false)).toBe(true);
  });

  it("defaults the reasoning level to the last value (same rule as the GUI picker's toModelOption)", () => {
    const fake = fakeRegistry([ZHIPU]);
    const port = createModelCatalogPort({
      registry: fake.registry,
      currentSelection: () => undefined,
    });
    const [levelled] = port.listModels();
    expect(levelled).toMatchObject({
      providerId: "zhipu",
      modelId: "glm-5.3",
      providerLabel: "Acme",
      reasoningLevels: ["low", "medium", "high"],
      defaultReasoningLevel: "high",
      contextWindow: 200_000,
    });
  });

  it("a model with no reasoning levels gets an empty array and no default", () => {
    // Empty array instead of absent (port contract), while default gear entire key is not out - a `defaultReasoningLevel:
    // undefined` reads like "there is a default but it is not calculated".
    const fake = fakeRegistry([ZHIPU]);
    const port = createModelCatalogPort({
      registry: fake.registry,
      currentSelection: () => undefined,
    });
    const flash = port.listModels().find((entry) => entry.modelId === "glm-5.3-flash")!;
    expect(flash.reasoningLevels).toEqual([]);
    expect("defaultReasoningLevel" in flash).toBe(false);
    expect("contextWindow" in flash).toBe(false);
  });

  it("a provider with no display name leaves providerLabel absent, and no entry is ever disabled", () => {
    const fake = fakeRegistry([
      { providerId: "anonymous", models: [{ modelId: "m", reasoningLevels: [] }] },
    ]);
    const port = createModelCatalogPort({
      registry: fake.registry,
      currentSelection: () => undefined,
    });
    const [entry] = port.listModels();
    expect("providerLabel" in entry!).toBe(false);
    // This host does not have a "configured but unavailable" source (see the notes in the implementation): the field is always absent and never contains an empty string.
    expect("disabledReason" in entry!).toBe(false);
  });

  it("null and blank provider names collapse to an absent key, never a printed empty label", () => {
    // The providerName of the registry is `string | null | undefined` (config-service.ts normalizes the empty string to
    // null), the port contract only recognizes `string | undefined`. The three "no names" must give the same answer - put one
    // If null or empty string is passed, it will be printed into that row of ListModels as is.
    const fake = fakeRegistry([
      {
        providerId: "cleared",
        providerName: null,
        models: [{ modelId: "m", reasoningLevels: [] }],
      },
      { providerId: "blank", providerName: "   ", models: [{ modelId: "m", reasoningLevels: [] }] },
      {
        providerId: "named",
        providerName: "  Acme  ",
        models: [{ modelId: "m", reasoningLevels: [] }],
      },
    ]);
    const port = createModelCatalogPort({
      registry: fake.registry,
      currentSelection: () => undefined,
    });
    const [cleared, blank, named] = port.listModels();
    expect("providerLabel" in cleared!).toBe(false);
    expect("providerLabel" in blank!).toBe(false);
    // The person who has taken the name is present as usual, and the blanks at both ends are removed (what you get on the reading side is the word to be displayed).
    expect(named!.providerLabel).toBe("Acme");
  });

  it("copies the reasoning level array so the caller cannot mutate the registry's view", () => {
    const levels = ["low", "high"];
    const fake = fakeRegistry([
      { providerId: "p", models: [{ modelId: "m", reasoningLevels: levels }] },
    ]);
    const port = createModelCatalogPort({
      registry: fake.registry,
      currentSelection: () => undefined,
    });
    port.listModels()[0]!.reasoningLevels.push("mutated");
    expect(levels).toEqual(["low", "high"]);
  });
});
