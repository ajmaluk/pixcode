import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import type { SharedPixCodeCredentialStore } from "@pixcode/adapters/auth";
import { NodePersonalProviderConfigRepository } from "@pixcode/provider-node";
import { ProviderConfig } from "@pixcode/provider";
import { startProcessProviderRegistryRuntime } from "../src/app/process-provider-registry-runtime.js";
import { importLegacyCliPersonalProviderConfig } from "../src/app/legacy-cli-personal-provider-config-importer.js";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("Todo104 CLI Same file default selection", () => {
  it("Login uses the injected Personal path, and updates the default selection not to overwrite the Provider content.", async () => {
    const directory = await mkdtemp(join(tmpdir(), "todo104-cli-login-"));
    directories.push(directory);
    const personalPath = join(directory, "injected-personal.json");
    const env = {
      PIXCODE_CREDENTIAL_SECRET: "todo104-fixture-only",
      PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE: personalPath,
      PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE: fileURLToPath(
        new URL("../../../../../config/provider/pixcode-builtin.json", import.meta.url),
      ),
    };
    const repository = new NodePersonalProviderConfigRepository({
      filePath: personalPath,
      pollingIntervalMs: false,
    });
    try {
      await repository.update((current) => ({
        ...current,
        providers: current.providers.setRule({
          providerId: "custom",
          providerName: "Keep Me",
          config: new ProviderConfig({ personalModelIds: ["model-a"] }),
        }),
      }));
      await repository.update((current) => ({
        ...current,
        defaultModelSelection: {
          providerId: "account:pixcode-individual-coding-plan",
          modelId: "model-a",
        },
      }));
      const stored = await repository.read();
      expect(stored.defaultModelSelection?.providerId).toBe(
        "account:pixcode-individual-coding-plan",
      );
      expect(stored.providers.getRule("custom")?.providerName).toBe("Keep Me");
      expect(stored.providers.get("custom")?.personalModelIds).toEqual(["model-a"]);
    } finally {
      repository.dispose();
    }
  });
  it("Old input one-time output Provider outer identity, model configuration and default selection", () => {
    const input = {
      model: "custom/model-a",
      provider: {
        custom: {
          name: "My Provider",
          kind: "openai-compatible",
          options: { apiKey: "fixture-key", baseURL: "https://fixture.test/v1" },
          models: { "model-a": { limit: { context: 64_000 } } },
        },
      },
    };
    const before = JSON.stringify(input);
    const imported = importLegacyCliPersonalProviderConfig({ input });
    expect(imported.defaultModelSelection).toEqual({ providerId: "custom", modelId: "model-a" });
    expect(imported.providers.getRule("custom")?.providerName).toBe("My Provider");
    expect(imported.models.toPersonalJSON().providerModelRules[0]?.modelId).toBe("model-a");
    expect(JSON.stringify(input)).toBe(before);
  });

  it("Standalone only uses the same Personal file by default for first-time import, Protocol restart and clearing.", async () => {
    const directory = await mkdtemp(join(tmpdir(), "todo104-cli-personal-"));
    directories.push(directory);
    const personalPath = join(directory, "provider_config.json");
    const legacyPath = join(directory, "legacy.json");
    const oldInput = JSON.stringify({ model: "fixture/model-a" });
    await writeFile(legacyPath, oldInput);
    const env = {
      PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE: fileURLToPath(
        new URL("../../../../../config/provider/pixcode-builtin.json", import.meta.url),
      ),
      PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE: personalPath,
    };
    // The test machine account credentials are not read, only migration and formal file reading and writing are involved in this use case.
    const credentialStore = { loadMany: async () => ({}) } as unknown as SharedPixCodeCredentialStore;
    const standalone = await startProcessProviderRegistryRuntime(env, {
      standalone: { legacyCliUserConfigFilePath: legacyPath, credentialStore },
    });
    try {
      expect(standalone.configuredDefaultModelSelection).toEqual({
        providerId: "fixture",
        modelId: "model-a",
      });
      expect(JSON.parse(await readFile(personalPath, "utf8")).config.defaultModelSelection).toEqual(
        standalone.configuredDefaultModelSelection,
      );
    } finally {
      standalone.dispose();
    }
    const protocol = await startProcessProviderRegistryRuntime(env);
    try {
      expect(protocol.configuredDefaultModelSelection).toEqual({
        providerId: "fixture",
        modelId: "model-a",
      });
      await protocol.modelSelectionConfigRepository!.saveConfiguredDefault(undefined);
      expect(
        (await protocol.runtime.personalRepository.read()).defaultModelSelection,
      ).toBeUndefined();
    } finally {
      protocol.dispose();
    }
    const restart = await startProcessProviderRegistryRuntime(env, {
      standalone: { legacyCliUserConfigFilePath: legacyPath, credentialStore },
    });
    try {
      expect(restart.configuredDefaultModelSelection).toBeUndefined();
      expect(await readFile(legacyPath, "utf8")).toBe(oldInput);
      await expect(readFile(join(directory, "model-selection.json"))).rejects.toMatchObject({
        code: "ENOENT",
      });
    } finally {
      restart.dispose();
    }
  });
});
