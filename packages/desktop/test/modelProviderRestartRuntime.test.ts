import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("model provider restart runtime", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  function installStorage(records: Record<string, string> = {}) {
    const scope: { clientNamespace: string; hostId: string; projectId: string | null } = {
      clientNamespace: "desktop",
      hostId: "local",
      projectId: "project-a",
    };
    const recentKey = 'pixcode-composer-recent:v2:["desktop","local","project-a"]';
    vi.stubGlobal("browser", {
      execute: async (script: (...args: unknown[]) => unknown, ...args: unknown[]) =>
        Reflect.apply(script, undefined, args),
    });
    return import("./e2e/helpers/desktop-app.js").then(({ getE2EAppDataPaths }) => {
      const mappingKey = `pixcode-composer-workspace-scope:v1:${JSON.stringify(["desktop", getE2EAppDataPaths().workspace])}`;
      const values = { [mappingKey]: JSON.stringify(scope), ...records };
      vi.stubGlobal("window", {
        __pixcodeSessionStoreE2E: {
          getState: () => ({
            workspaces: { [getE2EAppDataPaths().workspace]: { draftProjectId: scope.projectId } },
          }),
        },
        localStorage: {
          getItem: (key: string) => values[key] ?? null,
          setItem: (key: string, value: string) => {
            values[key] = value;
          },
        },
      });
      return { values, recentKey, scope };
    });
  }

  it("reads the current project Recent and ignores other projects and stale workspace selections", async () => {
    const { values, recentKey } = await installStorage({
      'pixcode-composer-recent:v2:["desktop","local","project-b"]': JSON.stringify({
        modelSelection: { providerId: "wrong", modelId: "wrong" },
      }),
    });
    const { getE2EAppDataPaths } = await import("./e2e/helpers/desktop-app.js");
    values[`pixcode-model-selection-recent-v1:${getE2EAppDataPaths().workspace}`] = JSON.stringify({
      providerId: "legacy",
      modelId: "legacy",
    });
    values[recentKey] = JSON.stringify({
      modelSelection: {
        providerId: "provider-a",
        modelId: "model-a",
        options: { reasoningLevel: "high" },
      },
      mode: "yolo",
    });
    const { readLastSelectedAgentConfig } = await import("./e2e/helpers/model-provider-restart.js");
    expect(await readLastSelectedAgentConfig()).toEqual({
      schemaVersion: 1,
      model: "provider-a/model-a",
      thoughtLevel: "high",
    });
  });

  it("seeds structured Recent for the current project, keeps existing permissions, and does not overwrite other projects", async () => {
    const { values, recentKey } = await installStorage();
    const otherKey = 'pixcode-composer-recent:v2:["desktop","local","project-b"]';
    const otherSelection = JSON.stringify({
      modelSelection: { providerId: "other", modelId: "other" },
    });
    values[otherKey] = otherSelection;
    values[recentKey] = JSON.stringify({ mode: "yolo" });
    const { seedPersistedModelSelection, readLastSelectedAgentConfig } =
      await import("./e2e/helpers/model-provider-restart.js");
    await seedPersistedModelSelection({
      providerId: "provider-a",
      modelId: "model-a",
      reasoningLevel: "max",
    });
    expect(JSON.parse(values[recentKey]!)).toMatchObject({
      mode: "yolo",
      modelSelection: {
        providerId: "provider-a",
        modelId: "model-a",
        options: { reasoningLevel: "max" },
      },
    });
    expect((await readLastSelectedAgentConfig())?.thoughtLevel).toBe("max");
    expect(values[otherKey]).toBe(otherSelection);
    expect(
      Object.keys(values).some((key) => key.startsWith("pixcode-model-selection-recent-v1")),
    ).toBe(false);
  });

  it("first unselected-project draft without navigation cache uses the real draft null project scope", async () => {
    const { values, scope } = await installStorage();
    scope.projectId = null;
    for (const key of Object.keys(values)) delete values[key];
    const { seedPersistedModelSelection } = await import("./e2e/helpers/model-provider-restart.js");
    await seedPersistedModelSelection({
      providerId: "provider-a",
      modelId: "model-a",
      reasoningLevel: "high",
    });
    expect(
      JSON.parse(values['pixcode-composer-recent:v2:["desktop","local",null]']!).modelSelection
        .modelId,
    ).toBe("model-a");
  });

  it("does not fabricate model config when Recent only has mode", async () => {
    const { values, recentKey } = await installStorage();
    values[recentKey] = JSON.stringify({ mode: "yolo" });
    const { readLastSelectedAgentConfig } = await import("./e2e/helpers/model-provider-restart.js");
    expect(await readLastSelectedAgentConfig()).toBeNull();
  });

  it("sets the cold-start default model through the official Model Selection Config", async () => {
    const homeDir = await mkdtemp(join(tmpdir(), "pixcode-restart-selection-"));
    vi.stubEnv("PIXCODE_E2E_HOME_DIR", homeDir);
    const { seedTurboAgentStartupModel } =
      await import("./e2e/helpers/model-provider-restart-runtime.js");

    await seedTurboAgentStartupModel("provider-a", "model-a");

    expect(
      JSON.parse(await readFile(join(homeDir, ".pixcode", "v2", "provider_config.json"), "utf-8")),
    ).toEqual({
      schemaVersion: 1,
      config: {
        providerOrder: [],
        providerConfigRules: { providerRules: [] },
        modelConfigRules: { providerModelRules: [], manualProviderModelRules: [] },
        defaultModelSelection: { providerId: "provider-a", modelId: "model-a" },
      },
    });
    await expect(
      stat(join(homeDir, "PixCodeProject", ".pixcode", "config.json")),
    ).rejects.toMatchObject({ code: "ENOENT" });
  });
});
