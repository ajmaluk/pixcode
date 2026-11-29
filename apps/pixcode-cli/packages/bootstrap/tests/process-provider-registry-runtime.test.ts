import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ProviderConfig,
  ProviderConfigMap,
  AccountAccessConfig,
  createAccountProviderConfigSnapshot,
  MutableAccountProviderConfigSource,
} from "@pixcode/provider";
import { pixcodeProviderUpdateAccountConfigParamsSchema } from "@pixcode/shared";
import {
  PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV,
  PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV,
  PIXCODE_BUILTIN_RELEASE_SCHEMA_VERSION,
  createNodeModelSelectionFacade,
} from "@pixcode/provider-node";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createSharedPixCodeCredentialStore,
  type SharedPixCodeCredentialStore,
} from "@pixcode/adapters/auth";
import {
  parseProcessAccountProviderConfigSnapshot,
  startProcessProviderRegistryRuntime,
} from "../src/app/process-provider-registry-runtime.js";
import {
  standaloneAccountAuthSourceCredentialKey,
  standaloneAccountIdentityCredentialKey,
  standaloneAccountProviderCredentialKey,
} from "../src/app/standalone-account-provider-runtime.js";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { force: true, recursive: true })),
  );
});

describe("process provider registry runtime", () => {
  it("Standalone long life cycle downloads URL Release and then follows up with Registry; Managed Worker does not download", async () => {
    const root = await temporaryDirectory();
    const builtin = JSON.parse(
      await readFile(
        new URL("../../../../../config/provider/pixcode-builtin.json", import.meta.url),
        "utf8",
      ),
    );
    const bundled = join(root, "bundled.json");
    const active = join(root, "active.json");
    await writeFile(bundled, JSON.stringify(builtin));
    await writeFile(active, JSON.stringify(builtin));
    builtin.revision += 1;
    let releaseDownload!: () => void;
    const wait = new Promise<void>((resolve) => {
      releaseDownload = resolve;
    });
    const request = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(new Headers(init?.headers).get("authorization")).toBe(
        String(url).includes("/api/v1/client/configs?") ? "Bearer fixture-cli-config" : null,
      );
      if (String(url).includes("/api/v1/client/configs?"))
        return new Response(
          JSON.stringify({
            code: 0,
            data: { configs: { builtin_provider_config_json: "https://cdn.example.com/new.json" } },
          }),
        );
      await wait;
      return new Response(JSON.stringify(builtin));
    });
    // This use case verifies Registry updates. Use the test key to write the fixture token on a machine that does not unlock the system credentials store.
    const credentialStore = createSharedPixCodeCredentialStore({
      baseDir: root,
      env: { PIXCODE_CREDENTIAL_SECRET: "process-registry-test" },
    });
    await credentialStore.save("pixcodejwttoken", "fixture-cli-config");
    const env = {
      [PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: active,
      [PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: join(root, "personal.json"),
      PIXCODE_BUILTIN_PROVIDER_BUNDLED_CONFIG_FILE: bundled,
    };
    const runtime = await startProcessProviderRegistryRuntime(env, {
      standalone: {
        credentialStore,
        request,
        legacyCliUserConfigFilePath: join(root, "absent.json"),
      },
    });
    const old = runtime.runtime.registryService.getSnapshot()!;
    try {
      await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
      expect(runtime.runtime.registryService.getSnapshot()).toBe(old);
      releaseDownload();
      await vi.waitFor(() =>
        expect(runtime.runtime.registryService.getSnapshot()!.config.pixcodeBuiltinRevision).toMatch(
          `pixcode-builtin:${builtin.revision}:`,
        ),
      );
      const next = runtime.runtime.registryService.getSnapshot()!;
      expect(next.account.basedOnPixCodeBuiltinRevision).toBe(next.config.pixcodeBuiltinRevision);
      expect(JSON.parse(await readFile(active, "utf8")).revision).toBe(builtin.revision);
      expect(JSON.parse(await readFile(bundled, "utf8")).revision).toBe(builtin.revision - 1);
      const worker = await startProcessProviderRegistryRuntime(env);
      try {
        expect(worker.snapshot.config.pixcodeBuiltinRevision).toBe(next.config.pixcodeBuiltinRevision);
        expect(request).toHaveBeenCalledTimes(2);
      } finally {
        worker.dispose();
      }
    } finally {
      releaseDownload();
      runtime.dispose();
    }
  });
  it("When Standalone has no credentials, the Built-in file update will still re-parse the Account and publish the Registry as a whole.", async () => {
    const root = await temporaryDirectory();
    const builtin = JSON.parse(
      await readFile(
        new URL("../../../../../config/provider/pixcode-builtin.json", import.meta.url),
        "utf8",
      ),
    );
    const filePath = join(root, "builtin.json");
    await writeFile(filePath, JSON.stringify(builtin));
    const credentialStore = createSharedPixCodeCredentialStore({
      env: { PIXCODE_DATA_BASE_DIR: root },
    });
    const runtime = await startProcessProviderRegistryRuntime(
      {
        [PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: filePath,
        [PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: join(root, "personal.json"),
      },
      { standalone: { credentialStore, legacyCliUserConfigFilePath: join(root, "absent.json") } },
    );
    try {
      builtin.revision += 1;
      await writeFile(filePath, JSON.stringify(builtin));
      await vi.waitFor(() => {
        const next = runtime.runtime.registryService.getSnapshot()!;
        expect(next.config.pixcodeBuiltinRevision).toMatch(`pixcode-builtin:${builtin.revision}:`);
        expect(next.account.basedOnPixCodeBuiltinRevision).toBe(next.config.pixcodeBuiltinRevision);
      });
      expect(
        runtime.runtime.registryService.getProvider("account:pixcode-individual-coding-plan"),
      ).toBeUndefined();
    } finally {
      runtime.dispose();
    }
  });
  it("Complete state cross-protocol round trip under true Built-in; only cutting current is a valid choice to update Worker", async () => {
    const root = await temporaryDirectory();
    const personal = "account:pixcode-individual-coding-plan";
    const team = "account:pixcode-team-coding-plan";
    const builtinFilePath = join(root, "builtin.json");
    await writeFile(
      builtinFilePath,
      JSON.stringify(
        pixcodeBuiltinRelease({
          providers: {
            [personal]: {
              group: "account-family",
              access: {
                type: "account",
                accountType: "pixcode",
                mode: "individual-coding-plan",
              },
              api: {
                type: "anthropic-messages",
                baseUrl: "https://account.example.com",
              },
              builtinModelIds: ["GLM-5.3"],
            },
            [team]: {
              group: "account-family",
              access: {
                type: "account",
                accountType: "pixcode",
                mode: "team-coding-plan",
              },
              api: {
                type: "anthropic-messages",
                baseUrl: "https://account.example.com",
              },
              builtinModelIds: ["GLM-5.3"],
            },
          },
          templates: {},
          models: [
            {
              modelMatch: "GLM-5.3",
              config: {
                enabled: true,
                properties: {
                  requiresMfjsToolSchema: false,
                  contextWindow: 200000,
                  inputFormat: {
                    supportsText: true,
                    supportsImage: false,
                    supportsVideo: false,
                    supportsAudio: false,
                    supportsPdf: false,
                  },
                  outputFormat: { supportsText: true },
                  supportsToolCall: true,
                  supportsJsonSchemaOutput: true,
                  supportsNativeWebSearch: false,
                  supportsMidConversationSystem: false,
                },
                optionSpecs: {
                  reasoningLevel: { values: ["high", "disabled"], map: "{}" },
                  maxOutputTokens: {
                    max: 32000,
                    map: '{"max_completion_tokens":maxOutputTokens}',
                  },
                },
              },
            },
          ],
        }),
      ),
      "utf8",
    );
    const runtime = await startProcessProviderRegistryRuntime({
      [PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: builtinFilePath,
      [PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: join(root, "personal.json"),
    });
    const original = Object.freeze({
      providerId: personal,
      modelId: "GLM-5.3",
      options: Object.freeze({ reasoningLevel: "high" }),
    });
    const facade = createNodeModelSelectionFacade(runtime.runtime.registryService);
    const providers = new ProviderConfigMap(
      [personal, team].map((id) => [
        id,
        new ProviderConfig({ access: new AccountAccessConfig({ entitled: true }) }),
      ]),
    );
    const revisions = new Set<string>();
    try {
      for (const current of [personal, team, personal]) {
        const snapshot = createAccountProviderConfigSnapshot(
          runtime.snapshot.config.pixcodeBuiltinRevision,
          providers,
          {
            [personal]: {
              availability: "available",
              entitled: true,
              current: current === personal,
            },
            [team]: { availability: "available", entitled: true, current: current === team },
          },
        );
        revisions.add(snapshot.revision);
        const wire = pixcodeProviderUpdateAccountConfigParamsSchema.parse(
          JSON.parse(
            JSON.stringify({
              ...snapshot,
              providers: Object.fromEntries(
                [...snapshot.providers.entries()].map(([id, config]) => [id, config.toJSON()]),
              ),
            }),
          ),
        );
        await runtime.syncAccountProviderConfig(parseProcessAccountProviderConfigSnapshot(wire));
        expect(runtime.runtime.registryService.getProvider(current)).toBeDefined();
        expect(
          runtime.runtime.registryService.getProvider(current === personal ? team : personal),
        ).toBeUndefined();
        expect(
          facade.getView(undefined, undefined, { selection: original }).effectiveSelection,
        ).toEqual({ ...original, providerId: current });
        expect(original.providerId).toBe(personal);
      }
      expect(revisions.size).toBe(2);
    } finally {
      runtime.dispose();
    }
  });

  it("Parsing Account Provider Config for Standalone Synchronization", () => {
    const states = {
      account: { availability: "available", entitled: true, current: false },
    } as const;
    const parsed = parseProcessAccountProviderConfigSnapshot({
      revision: "account-1",
      basedOnPixCodeBuiltinRevision: "pixcode-builtin:1",
      states,
      providers: {
        account: {
          access: { type: "account", entitled: true },
          builtinModelIds: ["model-a"],
        },
      },
    });

    expect(
      Object.fromEntries(
        [...parsed.providers.entries()].map(([id, config]) => [id, config.toJSON()]),
      ),
    ).toEqual({
      account: {
        access: { type: "account", entitled: true },
        builtinModelIds: ["model-a"],
      },
    });
    expect(parsed.basedOnPixCodeBuiltinRevision).toBe("pixcode-builtin:1");
    expect(parsed.states).toEqual(states);
  });

  it("Standalone Account Config Sync Reject API Provider", () => {
    expect(() =>
      parseProcessAccountProviderConfigSnapshot({
        revision: "account-invalid",
        basedOnPixCodeBuiltinRevision: "pixcode-builtin:1",
        providers: {
          api: {
            access: {
              type: "api-key",
              apiKey: "must-not-enter-account-source",
            },
          },
        },
      }),
    ).toThrow();
  });

  it("Standalone Account Config only accepts entitlement and account-specific model members", () => {
    expect(() =>
      parseProcessAccountProviderConfigSnapshot({
        revision: "account-invalid-static-field",
        basedOnPixCodeBuiltinRevision: "pixcode-builtin:1",
        providers: {
          account: {
            access: { type: "account", entitled: true },
            label: "must not be overridden by Account Source",
          },
        },
      }),
    ).toThrow();
  });

  it("Reject startup when Provider Config path is not injected", async () => {
    await expect(startProcessProviderRegistryRuntime({})).rejects.toThrow(
      "Missing PixCode Built-in / Personal Config path for process Provider Registry",
    );
  });

  it("When the Personal file is damaged, keep the original file and start it with an empty memory configuration.", async () => {
    const root = await temporaryDirectory();
    const pixcodeBuiltinFilePath = join(root, "pixcode-builtin.json");
    const personalFilePath = join(root, "personal.json");
    await writeFile(
      pixcodeBuiltinFilePath,
      JSON.stringify(pixcodeBuiltinRelease({ providers: {}, templates: {}, models: [] })),
    );
    await writeFile(personalFilePath, "{not-json");
    const started = await startProcessProviderRegistryRuntime({
      [PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: pixcodeBuiltinFilePath,
      [PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: personalFilePath,
    });
    try {
      expect(started.configuredDefaultModelSelection).toBeUndefined();
      expect(await readFile(personalFilePath, "utf8")).toBe("{not-json");
      await expect(
        started.modelSelectionConfigRepository.saveConfiguredDefault(undefined),
      ).rejects.toThrow();
    } finally {
      started.dispose();
    }
    await expect(started.modelSelectionConfigRepository.read()).rejects.toThrow(/disposed/i);
    await expect(started.runtime.start()).rejects.toThrow(/disposed/i);
  });

  it("Start a Registry from the process environment and have the life cycle held by the caller", async () => {
    const root = await temporaryDirectory();
    const pixcodeBuiltinFilePath = join(root, "pixcode-builtin.json");
    const personalFilePath = join(root, "personal.json");
    await writeFile(
      pixcodeBuiltinFilePath,
      JSON.stringify(
        pixcodeBuiltinRelease({
          providers: {
            account: {
              group: "account-family",
              access: {
                type: "account",
                accountType: "pixcode",
                mode: "individual-coding-plan",
              },
              api: {
                type: "anthropic-messages",
                baseUrl: "https://account.example.com",
              },
              builtinModelIds: ["model-a"],
            },
          },
          templates: {
            "pixcode-template": {
              access: { type: "api-key" },
              api: {
                type: "anthropic-messages",
                baseUrl: "https://api.example.com",
              },
              builtinModelIds: ["model-a"],
            },
          },
          models: [
            {
              modelMatch: "model-a",
              config: {
                enabled: true,

                properties: {
                  requiresMfjsToolSchema: false,
                  contextWindow: 200000,
                  inputFormat: {
                    supportsText: true,
                    supportsImage: false,
                    supportsVideo: false,
                    supportsAudio: false,
                    supportsPdf: false,
                  },
                  outputFormat: { supportsText: true },
                  supportsToolCall: true,
                  supportsJsonSchemaOutput: true,
                  supportsNativeWebSearch: false,
                  supportsMidConversationSystem: false,
                },
                optionSpecs: {
                  reasoningLevel: { values: ["disabled"], map: "{}" },
                  maxOutputTokens: {
                    max: 32000,
                    map: '{"max_completion_tokens":maxOutputTokens}',
                  },
                },
              },
            },
          ],
        }),
      ),
      "utf8",
    );
    await writeFile(
      personalFilePath,
      JSON.stringify(
        personalRelease([
          {
            providerId: "personal-api",
            templateId: "pixcode-template",
            config: {
              group: "standard-personal",
              access: { type: "api-key", apiKey: "secret" },
            },
          },
        ]),
      ),
      "utf8",
    );

    const started = await startProcessProviderRegistryRuntime({
      [PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: pixcodeBuiltinFilePath,
      [PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: personalFilePath,
    });

    expect(started?.snapshot.registry.providers).toHaveLength(1);
    expect(started?.runtime.registryService.getModel("personal-api", "model-a")).toBeDefined();
    const accountSource = started?.accountSource as MutableAccountProviderConfigSource;
    accountSource.replace(
      {
        revision: "account-access-1",
        basedOnPixCodeBuiltinRevision: started!.snapshot.config.pixcodeBuiltinRevision,
        providers: new ProviderConfigMap([
          [
            "account",
            new ProviderConfig({
              access: new AccountAccessConfig({ entitled: true }),
            }),
          ],
        ]),
      },
      "test",
    );
    await started?.runtime.registryService.refresh("wait-for-account-access");
    expect(started?.runtime.registryService.getProvider("account")?.config).toMatchObject({
      access: {
        type: "account",
      },
      builtinModelIds: ["model-a"],
    });
    const beforeSwitch = await accountSource.read();
    const switched = parseProcessAccountProviderConfigSnapshot({
      revision: "account-access-2",
      basedOnPixCodeBuiltinRevision: beforeSwitch.basedOnPixCodeBuiltinRevision,
      providers: Object.fromEntries(
        [...beforeSwitch.providers.entries()].map(([id, config]) => [id, config.toJSON()]),
      ),
      states: { account: { availability: "available", entitled: true, current: false } },
    });
    accountSource.replace(switched, "account-no-longer-current");
    await started.runtime.registryService.refresh("wait-for-account-selection");
    expect(started.runtime.registryService.getProvider("account")).toBeUndefined();
    expect(started.runtime.registryService.getProvider("personal-api")).toBeDefined();
    started?.dispose();
  });

  it("Standalone generates an Account Overlay from account credentials and returns the current API Key before requesting", async () => {
    const root = await temporaryDirectory();
    const pixcodeBuiltinFilePath = join(root, "pixcode-builtin.json");
    const personalFilePath = join(root, "personal.json");
    const credentialStore = createSharedPixCodeCredentialStore({
      baseDir: join(root, "home"),
      env: { PIXCODE_CREDENTIAL_SECRET: "process-registry-test" },
    });
    const providerId = "configured-standalone-provider";
    const accountIdentity = "account-1";
    const accountProviderCredentialKey = standaloneAccountProviderCredentialKey({
      providerId,
      accountIdentity,
    });
    await writeFile(
      pixcodeBuiltinFilePath,
      JSON.stringify(
        pixcodeBuiltinRelease({
          providers: {
            [providerId]: {
              group: "account-family",
              access: {
                type: "account",
                accountType: "pixcode",
                mode: "individual-coding-plan",
              },
              api: {
                type: "anthropic-messages",
                baseUrl: "https://account.example.com",
              },
              builtinModelIds: ["model-a"],
            },
          },
          templates: {},
          models: [
            {
              modelMatch: "model-a",
              config: {
                enabled: true,

                properties: {
                  requiresMfjsToolSchema: false,
                  contextWindow: 200000,
                  inputFormat: {
                    supportsText: true,
                    supportsImage: false,
                    supportsVideo: false,
                    supportsAudio: false,
                    supportsPdf: false,
                  },
                  outputFormat: { supportsText: true },
                  supportsToolCall: true,
                  supportsJsonSchemaOutput: true,
                  supportsNativeWebSearch: false,
                  supportsMidConversationSystem: false,
                },
                optionSpecs: {
                  reasoningLevel: { values: ["disabled"], map: "{}" },
                  maxOutputTokens: {
                    max: 32000,
                    map: '{"max_completion_tokens":maxOutputTokens}',
                  },
                },
              },
            },
          ],
        }),
      ),
      "utf8",
    );
    await writeFile(personalFilePath, JSON.stringify(personalRelease([])), "utf8");
    await credentialStore.saveMany({
      [standaloneAccountIdentityCredentialKey(providerId)]: accountIdentity,
      [accountProviderCredentialKey]: "runtime-api-key",
      [standaloneAccountAuthSourceCredentialKey(providerId)]: "manual",
    });

    const started = await startProcessProviderRegistryRuntime(
      {
        [PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: pixcodeBuiltinFilePath,
        [PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: personalFilePath,
      },
      { standalone: { credentialStore } },
    );

    expect(started?.runtime.registryService.getProvider(providerId)?.config.access).toMatchObject({
      type: "account",
      accountType: "pixcode",
      mode: "individual-coding-plan",
    });
    await expect(
      started!.providerRuntimeHeadersPort!.refreshBeforeModelRequest({
        accountAccess: {
          type: "account",
          accountType: "pixcode",
          entitled: true,
          mode: "individual-coding-plan",
        },
        modelId: "model-a",
        providerId,
        reason: "model-request",
        sessionId: "session-1" as never,
        traceContext: { traceId: "trace-1" } as never,
      }),
    ).resolves.toMatchObject({
      headersApplied: true,
      requestAuth: { apiKey: "runtime-api-key" },
    });

    await credentialStore.save(accountProviderCredentialKey, "rotated-runtime-api-key");
    await expect(
      started!.providerRuntimeHeadersPort!.refreshBeforeModelRequest({
        accountAccess: {
          type: "account",
          accountType: "pixcode",
          entitled: true,
          mode: "individual-coding-plan",
        },
        modelId: "model-a",
        providerId,
        reason: "model-request",
        sessionId: "session-1" as never,
        traceContext: { traceId: "trace-2" } as never,
      }),
    ).resolves.toMatchObject({
      requestAuth: { apiKey: "rotated-runtime-api-key" },
    });

    await credentialStore.deleteIfValues({
      [standaloneAccountIdentityCredentialKey(providerId)]: accountIdentity,
      [accountProviderCredentialKey]: "rotated-runtime-api-key",
    });
    await vi.waitFor(() => {
      expect(started?.runtime.registryService.getProvider(providerId)).toBeUndefined();
    });
    started?.dispose();
  });

  it("Standalone still starts the Personal API Provider as fail-closed Account when the account credential reading fails for the first time.", async () => {
    const root = await temporaryDirectory();
    const pixcodeBuiltinFilePath = join(root, "pixcode-builtin.json");
    const personalFilePath = join(root, "personal.json");
    await writeFile(
      pixcodeBuiltinFilePath,
      JSON.stringify(
        pixcodeBuiltinRelease({
          providers: {},
          templates: {
            api: {
              access: { type: "api-key" },
              api: { type: "anthropic-messages", baseUrl: "https://api.example.com" },
              builtinModelIds: ["model-a"],
            },
          },
          models: [completePixCodeBuiltinModelRule()],
        }),
      ),
      "utf8",
    );
    await writeFile(
      personalFilePath,
      JSON.stringify(
        personalRelease([
          {
            providerId: "api",
            templateId: "api",
            config: {
              group: "standard-personal",
              access: { type: "api-key", apiKey: "secret" },
            },
          },
        ]),
      ),
      "utf8",
    );
    const accountError = new Error("credential store unavailable");
    const onAccountInitializationError = vi.fn();
    const credentialStore = {
      loadMany: vi.fn(async () => {
        throw accountError;
      }),
    } as unknown as SharedPixCodeCredentialStore;

    const started = await startProcessProviderRegistryRuntime(
      {
        [PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: pixcodeBuiltinFilePath,
        [PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: personalFilePath,
      },
      { standalone: { credentialStore, onAccountInitializationError } },
    );

    expect(started.runtime.registryService.getProvider("api")).toBeDefined();
    expect(onAccountInitializationError).toHaveBeenCalledWith(accountError);
    started.dispose();
  });

  it("Migrate the old CLI user provider only if Standalone import is explicitly turned on", async () => {
    const root = await temporaryDirectory();
    const pixcodeBuiltinFilePath = join(root, "pixcode-builtin.json");
    const personalFilePath = join(root, "personal.json");
    const legacyFilePath = join(root, "legacy-cli.json");
    await writeFile(
      pixcodeBuiltinFilePath,
      JSON.stringify(
        pixcodeBuiltinRelease({
          providers: {},
          templates: {},
          // The Personal Provider still completes static model facts with Built-in universal rules; the migrator only moves old file explicit fields.
          models: [completePixCodeBuiltinModelRule()],
        }),
      ),
      "utf8",
    );
    await writeFile(
      legacyFilePath,
      JSON.stringify({
        model: "custom/model-a",
        provider: {
          custom: {
            kind: "anthropic",
            options: {
              apiKey: "secret",
              baseURL: "https://custom.example.com",
            },
            models: {
              "model-a": {
                limit: { context: 64_000, output: 8_000 },
              },
            },
          },
        },
      }),
      "utf8",
    );
    const env = {
      [PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: pixcodeBuiltinFilePath,
      [PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: personalFilePath,
    };

    // Protocol startup will create its own empty target file; if it shares the target with Standalone, it will be consumed in advance
    // The "only import if target does not exist" opportunity no longer demonstrates the standalone bounds of the Standalone importer.
    const protocolRuntime = await startProcessProviderRegistryRuntime({
      ...env,
      [PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: join(root, "protocol-personal.json"),
    });
    expect(protocolRuntime?.snapshot.registry.providers).toEqual([]);
    expect(protocolRuntime?.configuredDefaultModelSelection).toBeUndefined();
    protocolRuntime?.dispose();

    const standaloneRuntime = await startProcessProviderRegistryRuntime(env, {
      standalone: { legacyCliUserConfigFilePath: legacyFilePath },
    });
    expect(standaloneRuntime?.snapshot.registry.providers.map((entry) => entry.providerId)).toEqual(
      ["custom"],
    );
    expect(JSON.parse(await readFile(personalFilePath, "utf8"))).toMatchObject({
      schemaVersion: 1,
      config: {
        providerConfigRules: {
          providerRules: [
            { providerId: "custom", config: { access: { type: "api-key", apiKey: "secret" } } },
          ],
        },
      },
    });
    expect(standaloneRuntime?.configuredDefaultModelSelection).toEqual({
      providerId: "custom",
      modelId: "model-a",
    });
    expect(
      JSON.parse(await readFile(personalFilePath, "utf8")).config.defaultModelSelection,
    ).toEqual({
      providerId: "custom",
      modelId: "model-a",
    });
    standaloneRuntime?.dispose();

    const protocolRestart = await startProcessProviderRegistryRuntime(env);
    expect(protocolRestart?.configuredDefaultModelSelection).toEqual({
      providerId: "custom",
      modelId: "model-a",
    });
    protocolRestart?.dispose();

    await writeFile(
      legacyFilePath,
      JSON.stringify({
        provider: {
          replacement: {
            kind: "anthropic",
            options: {
              apiKey: "replacement-secret",
              baseURL: "https://replacement.example.com",
            },
            models: {
              "model-b": { limit: { context: 32_000, output: 4_000 } },
            },
          },
        },
      }),
      "utf8",
    );
    const restarted = await startProcessProviderRegistryRuntime(env, {
      standalone: { legacyCliUserConfigFilePath: legacyFilePath },
    });
    expect(restarted?.snapshot.registry.providers.map((entry) => entry.providerId)).toEqual([
      "custom",
    ]);
    expect(restarted?.configuredDefaultModelSelection).toEqual({
      providerId: "custom",
      modelId: "model-a",
    });
    restarted?.dispose();
  });
});

async function temporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "pixcode-process-provider-registry-"));
  temporaryDirectories.push(directory);
  return directory;
}

function completePixCodeBuiltinModelRule() {
  return {
    modelMatch: ".*",
    config: {
      enabled: true,

      properties: {
        requiresMfjsToolSchema: false,
        contextWindow: 200_000,
        inputFormat: {
          supportsText: true,
          supportsImage: false,
          supportsVideo: false,
          supportsAudio: false,
          supportsPdf: false,
        },
        outputFormat: { supportsText: true },
        supportsToolCall: true,
        supportsJsonSchemaOutput: true,
        supportsNativeWebSearch: false,
        supportsMidConversationSystem: false,
      },
      optionSpecs: {
        reasoningLevel: { values: ["disabled"], map: "{}" },
        maxOutputTokens: {
          max: 32_000,
          map: '{"max_completion_tokens":maxOutputTokens}',
        },
      },
    },
  } as const;
}

function pixcodeBuiltinRelease(input: {
  readonly providers: object;
  readonly templates: object;
  readonly models: readonly unknown[];
}): object {
  return {
    schemaVersion: PIXCODE_BUILTIN_RELEASE_SCHEMA_VERSION,
    revision: 1,
    config: {
      providerConfigRules: {
        providerRules: Object.entries(input.providers).map(([providerId, config]) => ({
          providerId,
          config,
        })),
        templateRules: Object.entries(input.templates).map(([templateId, config]) => ({
          templateId,
          templateNameMap: { "en-US": templateId, "zh-CN": templateId },
          config,
        })),
      },
      modelConfigRules: {
        modelRules: input.models,
        modelApiRules: [],
        providerSiteRules: [],
        templateModelRules: [],
        builtinProviderModelRules: [],
      },
    },
  };
}

function personalRelease(providerRules: readonly unknown[]) {
  return {
    schemaVersion: 1,
    config: {
      providerConfigRules: { providerRules },
      modelConfigRules: { providerModelRules: [], manualProviderModelRules: [] },
    },
  };
}
