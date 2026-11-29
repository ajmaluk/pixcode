import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { writeDerivedTrajectories } from "./derive.js";
import {
  createFixtureWorkspace,
  createRuntimeModelConfig,
  loadFixture,
  resolveModelSelection,
  resolveUpstreamBaseURL,
  type PromptTrajectoryAttachment,
  type PromptTrajectoryFixture,
  type PromptTrajectoryStep,
  type RuntimeModelConfig,
} from "./fixture.js";
import { MessageLedger } from "./message-ledger.js";
import { startOpenAiProviderProxy } from "./openai-provider-proxy.js";

const RECORDER_REASONING_LEVEL = "disabled";

interface PixCodeBootstrapModule {
  createPixCodeApp(input: unknown): Promise<{
    close?: () => Promise<void>;
    submitPrompt(prompt: RecorderPromptInput): Promise<unknown>;
  }>;
}

type RecorderPromptInput =
  | string
  | {
      attachments?: PromptTrajectoryAttachment[];
      text: string;
    };

interface ConfigConstructor {
  new (input?: unknown): unknown;
}

interface ProviderRegistryConstructor {
  new (providers?: readonly unknown[]): unknown;
}

interface PixCodeProviderModule {
  ApiKeyAccessConfig: ConfigConstructor;
  ModelConfig: ConfigConstructor;
  ModelOptionSpecsConfig: ConfigConstructor;
  ModelPropertiesConfig: ConfigConstructor;
  ProviderApiConfig: ConfigConstructor;
  ProviderConfig: ConfigConstructor;
  ProviderRegistry: ProviderRegistryConstructor;
}

interface RuntimeSessionEvent {
  type?: unknown;
}

interface RuntimeEventObserver {
  sink: {
    onSessionEvent(event: RuntimeSessionEvent): void;
  };
  waitForEvent(input: { count?: number; eventType: string; timeoutMs?: number }): Promise<void>;
}

export async function recordPromptTrajectory(input: {
  fixturePath: string;
  outDir: string;
}): Promise<void> {
  await recordPromptTrajectoryFromFixture({
    fixture: await loadFixture(input.fixturePath),
    outDir: input.outDir,
  });
}

export async function recordPromptTrajectoryFromFixture(input: {
  fixture: PromptTrajectoryFixture;
  outDir: string;
}): Promise<void> {
  await mkdir(input.outDir, { recursive: true });
  const jsonlPath = join(input.outDir, "trajectory.jsonl");
  const fixture = input.fixture;
  const ledger = await MessageLedger.open(jsonlPath);
  let closeProxy: (() => Promise<void>) | undefined;
  let closeApp: (() => Promise<void>) | undefined;

  // Each case uses an independent home directory and storage directory: session libraries, plug-ins, user skills and AGENTS.md do not read or write the real user directory.
  // Reason for repair: The skill root directory is parsed by os.homedir(), and only the env passed to the app cannot be blocked;
  // It turns out that recording will write the user's own skills and plug-ins into the request, and will also leave the session in the user's session library.
  const isolatedHome = await mkdtemp(join(tmpdir(), "pixcode-prompt-trajectory-home-"));
  const restoreHome = setIsolatedHome(isolatedHome);

  try {
    const { bootstrap, provider } = await loadPixCodeModules();
    const proxy = await startOpenAiProviderProxy({
      ledger,
      mockResponses: fixture.mockResponses,
      upstreamBaseURL: resolveUpstreamBaseURL({ fixture }),
    });
    closeProxy = proxy.close;
    const modelConfig = createRuntimeModelConfig({
      env: process.env,
      fixture,
      proxyBaseURL: proxy.baseURL,
    });
    const workspace = await createFixtureWorkspace(fixture);
    const modelSelection = {
      ...resolveModelSelection(fixture),
      options: { reasoningLevel: RECORDER_REASONING_LEVEL },
    };
    const eventObserver = createRuntimeEventObserver();
    const providerRegistry = createRecorderProviderRegistry(provider, modelConfig, fixture);
    const app = await bootstrap.createPixCodeApp({
      eventSink: eventObserver.sink,
      env: process.env,
      providerRegistry,
      runtimeConfig: buildRecorderRuntimeConfig({
        fixture,
        modelSelection,
        workingDirectory: workspace,
      }),
      skipUserConfig: true,
    });
    closeApp = async () => {
      await app.close?.();
    };

    await executeFixtureSteps({ app, eventObserver, steps: fixture.steps });
  } finally {
    await closeApp?.();
    await closeProxy?.();
    await ledger.close();
    restoreHome();
  }

  await writeDerivedTrajectories({
    inputPath: jsonlPath,
    outDir: input.outDir,
  });
}

const HOME_ENV_KEYS = ["HOME", "USERPROFILE"] as const;

/** Switch the home directory and storage directory within the process and return to the recovery function; recording is executed in case order and is not concurrent. */
function setIsolatedHome(home: string): () => void {
  const keys = [...HOME_ENV_KEYS, "PIXCODE_STORAGE_DIR"] as const;
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  for (const key of HOME_ENV_KEYS) process.env[key] = home;
  process.env.PIXCODE_STORAGE_DIR = join(home, ".pixcode");
  return () => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

export async function executeFixtureSteps(input: {
  app: {
    submitPrompt(prompt: RecorderPromptInput): Promise<unknown>;
  };
  eventObserver: RuntimeEventObserver;
  steps: readonly PromptTrajectoryStep[];
}): Promise<void> {
  for (const step of input.steps) {
    if (step.type === "submitPrompt") {
      await input.app.submitPrompt(
        step.attachments?.length ? { attachments: step.attachments, text: step.text } : step.text,
      );
      continue;
    }
    if (step.type === "waitForEvent") {
      await input.eventObserver.waitForEvent({
        count: step.count,
        eventType: step.eventType,
        timeoutMs: step.timeoutMs,
      });
      continue;
    }
    assertNever(step);
  }
}

function createRuntimeEventObserver(): RuntimeEventObserver {
  const events: RuntimeSessionEvent[] = [];
  const waiters = new Set<{
    count: number;
    eventType: string;
    resolve(): void;
    timer: ReturnType<typeof setTimeout>;
  }>();

  const matchingCount = (eventType: string): number =>
    events.filter((event) => event.type === eventType).length;

  const settleReadyWaiters = (): void => {
    for (const waiter of waiters) {
      if (matchingCount(waiter.eventType) < waiter.count) continue;
      clearTimeout(waiter.timer);
      waiters.delete(waiter);
      waiter.resolve();
    }
  };

  return {
    sink: {
      onSessionEvent(event) {
        events.push(event);
        settleReadyWaiters();
      },
    },
    waitForEvent(input) {
      const count = input.count ?? 1;
      if (matchingCount(input.eventType) >= count) return Promise.resolve();

      return new Promise<void>((resolve, reject) => {
        const timeoutMs = input.timeoutMs ?? 10_000;
        const waiter = {
          count,
          eventType: input.eventType,
          resolve,
          timer: setTimeout(() => {
            waiters.delete(waiter);
            reject(
              new Error(
                `Timed out waiting for ${count} ${input.eventType} event(s) after ${timeoutMs}ms.`,
              ),
            );
          }, timeoutMs),
        };
        waiters.add(waiter);
      });
    },
  };
}

function assertNever(value: never): never {
  throw new Error(`Unsupported fixture step: ${JSON.stringify(value)}`);
}

async function loadPixCodeModules(): Promise<{
  bootstrap: PixCodeBootstrapModule;
  provider: PixCodeProviderModule;
}> {
  const bootstrapPath = pathToFileURL(
    join(import.meta.dirname, "../../../packages/bootstrap/dist/index.js"),
  ).href;
  // @pixcode/provider only publishes the src entry, and bootstrap dist also loads this src when running.
  // Reason for repair: Reading the old provider dist will get another configuration class, and the instanceof check of the Registry does not match.
  const providerPath = pathToFileURL(
    join(import.meta.dirname, "../../../../../packages/provider/src/index.ts"),
  ).href;
  try {
    const [bootstrap, provider] = await Promise.all([
      import(bootstrapPath) as Promise<PixCodeBootstrapModule>,
      import(providerPath) as Promise<PixCodeProviderModule>,
    ]);
    return { bootstrap, provider };
  } catch (error) {
    throw new Error(
      "Missing built pixcode-cli packages. Run `pnpm --filter @pixcode/bootstrap^... build && pnpm --filter @pixcode/bootstrap build` before `record`.",
      { cause: error },
    );
  }
}

function createRecorderProviderRegistry(
  provider: PixCodeProviderModule,
  modelConfig: RuntimeModelConfig,
  fixture: PromptTrajectoryFixture,
): unknown {
  const target = modelConfig.main;
  if (!target.baseURL) {
    throw new Error("Prompt trajectory Provider is missing baseURL");
  }
  const apiFormat =
    target.kind === "anthropic"
      ? "anthropic-messages"
      : target.kind === "openai"
        ? "openai-responses"
        : "openai-chat-completions";
  const providerConfig = new provider.ProviderConfig({
    access: new provider.ApiKeyAccessConfig({
      apiKey: target.apiKey ?? "prompt-trajectory-key",
    }),
    api: new provider.ProviderApiConfig({
      type: apiFormat,
      baseUrl: target.baseURL,
      headers: target.headers,
    }),
    builtinModelIds: [target.model],
    personalModelIds: [],
    enabled: true,
    visibility: "visible",
  });
  const registryModelConfig = new provider.ModelConfig({
    properties: new provider.ModelPropertiesConfig({
      contextWindow: 1_000_000,
      inputFormat: {
        supportsText: true,
        supportsImage: true,
        supportsVideo: true,
        supportsAudio: false,
        supportsPdf: true,
        ...fixture.modelInputFormat,
      },
      outputFormat: { supportsText: true },
      supportsToolCall: true,
      supportsJsonSchemaOutput: true,
      supportsNativeWebSearch: false,
      supportsMidConversationSystem: true,
      // Reason for fix: Capabilities only come from Registry model declaration; originally rewritten the wrapper that connects baseURL/providerKind
      // Reliance on resolvedConnection which was removed, never took effect and the WebSearch use case therefore did not see WebSearch.
      ...fixture.modelProperties,
    }),
    // The Registry requires each Selection to have an inference gear; models that do not support inference only declare a disabled gear.
    optionSpecs: new provider.ModelOptionSpecsConfig({
      reasoningLevel: { values: [RECORDER_REASONING_LEVEL], map: "{}" },
      // The option mapping is required; an empty mapping means that the option is not written into the request body.
      maxOutputTokens: { max: 1_000_000, map: "{}" },
    }),
  });
  return new provider.ProviderRegistry([
    {
      providerId: target.provider,
      config: providerConfig,
      models: [{ modelId: target.model, config: registryModelConfig }],
    },
  ]);
}

export function buildRecorderRuntimeConfig(input: {
  fixture: PromptTrajectoryFixture;
  modelSelection: unknown;
  workingDirectory: string;
}): Record<string, unknown> {
  const fixtureRuntimeConfig = input.fixture.runtimeConfig;

  return {
    ...fixtureRuntimeConfig,
    compact: fixtureRuntimeConfig?.compact,
    mcp: { enabled: false },
    memory: { enabled: false },
    mode: fixtureRuntimeConfig?.mode ?? "yolo",
    modelSelection: input.modelSelection,
    modelStreaming: fixtureRuntimeConfig?.modelStreaming ?? "on",
    outputStyle: fixtureRuntimeConfig?.outputStyle,
    subagents: fixtureRuntimeConfig?.subagents ?? { enabled: false },
    titleGeneration: { enabled: false },
    workingDirectory: input.workingDirectory,
  };
}
