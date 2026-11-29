import { mkdtemp, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  type ModelSelectionViewInput,
  ApiKeyAccessConfig,
  ModelConfig,
  ModelPropertiesConfig,
  ProviderApiConfig,
  ProviderConfig,
} from "@pixcode/provider";
import {
  NodePersonalProviderConfigRepository,
  NodeProviderRegistryRuntime,
  createNodeModelSelectionFacade,
} from "@pixcode/provider-node";
import {
  createPixCodeAgentService,
  createPixCodeTaskServiceAdapter,
  getDataBaseDir,
  setDataBaseDir,
} from "@pixcode/services/node";
import { TaskIndexRepo } from "../../../../services/src/session/taskIndexRepo.js";
import { createPixCodeTaskIndexSyncer } from "../../../../services/src/pixcode-agent/pixcodeTaskIndexSyncer.js";
import { getE2EAppDataPaths } from "./desktop-app.js";
import {
  createBotsServiceHarness,
  createFeishuConfig,
} from "../bots/helpers/bots-service-harness.js";

/** Real Host/CLI, only model HTTP, Feishu HTTP and Bot configuration storage use isolation fixtures. */
export async function createBotWorkerIntegration(baseUrl: string, dropTextContaining?: string) {
  const home = await mkdtemp(join(getE2EAppDataPaths().homeDir, "bot-worker-"));
  const workspacePath = join(home, "workspace");
  await mkdir(workspacePath, { recursive: true });
  const previousDataDir = getDataBaseDir();
  setDataBaseDir(home);
  const cleanup: Array<() => void | Promise<void>> = [() => setDataBaseDir(previousDataDir)];
  const dispose = async () => {
    const errors: unknown[] = [];
    for (const release of cleanup.splice(0).reverse()) {
      try {
        await release();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw new AggregateError(errors, "Bot worker fixture cleanup failed");
  };
  try {
    const personalFilePath = join(home, ".pixcode/v2/provider_config.json");
    const modelSelection = {
      providerId: "e2e-bot-worker",
      modelId: "e2e-bot-model",
      options: { reasoningLevel: "disabled" },
    };
    const personal = new NodePersonalProviderConfigRepository({
      filePath: personalFilePath,
      pollingIntervalMs: false,
    });
    cleanup.push(() => personal.dispose());
    await personal.update((current) => ({
      ...current,
      providers: current.providers.setRule({
        providerId: modelSelection.providerId,
        providerName: "Bot Worker Fixture",
        config: new ProviderConfig({
          group: "standard-personal",
          access: new ApiKeyAccessConfig({ apiKey: "isolated-fixture" }),
          api: new ProviderApiConfig({ type: "anthropic-messages", baseUrl }),
          personalModelIds: [modelSelection.modelId],
        }),
      }),
      models: current.models.setExact(
        modelSelection.providerId,
        modelSelection.modelId,
        new ModelConfig({
          properties: new ModelPropertiesConfig({
            contextWindow: 128000,
            requiresMfjsToolSchema: false,
            inputFormat: { supportsText: true },
            outputFormat: { supportsText: true },
            supportsToolCall: true,
            supportsJsonSchemaOutput: false,
          }),
        }),
      ),
    }));
    personal.dispose();
    const builtin = resolve("../../config/provider/pixcode-builtin.json");
    const runtime = new NodeProviderRegistryRuntime({
      personalFilePath,
      pixcodeBuiltinFilePath: builtin,
      watch: false,
      personalPollingIntervalMs: false,
    });
    cleanup.push(() => runtime.dispose());
    await runtime.start();
    const facade = createNodeModelSelectionFacade(runtime.registryService);
    const modelSelectionService = {
      getView: async (input?: ModelSelectionViewInput) =>
        facade.getView(modelSelection, undefined, input),
    };
    const selected = await modelSelectionService.getView({ selection: modelSelection });
    if (!selected.preferredSelection || !selected.effectiveSelection) {
      throw new Error(
        JSON.stringify({
          stage: "fixture-model",
          preferred: selected.preferredSelection,
          issue: selected.selectionIssue,
          providers: selected.providers.map((p) => ({
            id: p.providerId,
            models: p.models.map((m) => m.modelId),
          })),
        }),
      );
    }
    const repo = new TaskIndexRepo();
    cleanup.push(() => repo.close());
    const projects = await repo.getProjectRepository();
    const project = projects.saveProject({ name: "Bot fixture", roots: [workspacePath] });
    const bot = createBotsServiceHarness({
      config: createFeishuConfig("feishu", "bot-worker"),
      modelSelectionService,
      state: {
        version: 3,
        bots: {
          "bot-worker": {
            botId: "bot-worker",
            workspacePath,
            mode: "draft",
            activeTaskId: null,
            draftOptions: { provider: "glm", modelSelection },
            updatedAt: Date.now(),
          },
        },
      },
      projectWorkspaces: [{ kind: "local", workspacePath, projectId: project.id }],
    });
    const reverseReplies: unknown[] = [];
    const reverseResources: unknown[] = [];
    const agent = createPixCodeAgentService({
      // Project creation requires reserving task ownership first; the old fixture missed this Host port and failed before calling the CLI.
      prepareSessionCreation: async (target) => {
        const prepared = projects.reserveCreatedTask({
          task: { ...target, taskId: target.sessionId },
          projectId: target.projectId,
          creationCommand: target.creationCommand,
          additionalDirectories: target.additionalDirectories,
        });
        return {
          sessionId: prepared.taskId,
          additionalDirectories: prepared.additionalDirectories,
        };
      },
      commandResolver: () => ({
        command: process.execPath,
        args: [
          resolve("../../apps/pixcode-cli/packages/cli/dist/pixcode.cjs"),
          "app-server",
          "--stdio",
        ],
        env: {
          HOME: home,
          USERPROFILE: home,
          PIXCODE_DATA_BASE_DIR: home,
          PIXCODE_RUNTIME_ENV: "development",
          PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE: builtin,
          PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE: personalFilePath,
        },
      }),
      modelSelectionReadinessSource: modelSelectionService,
      channelReplyExecutor: async (request) => {
        reverseReplies.push(request);
        return bot.service.replyToChannel!(request);
      },
      topicResourceExecutor: async (request, signal) => {
        reverseResources.push(request);
        return bot.service.readTopicResource!({ ...request, signal });
      },
      topicResourceValidator: (request, signal) =>
        bot.service.validateTopicResource!({ ...request, signal }),
    });
    cleanup.push(async () => {
      await agent.disposeWorkspace({ workspacePath });
      agent.disposeAll();
    });
    const droppedTextEvents: string[] = [];
    const observedTextEvents: string[] = [];
    const permissionRequests: unknown[] = [];
    {
      const subscribe = agent.onDynamicSessionEvent;
      // Inject frame drops at the boundary between real CLI and legacy projections; final state and persistent text remain true, and completion results cannot be faked.
      agent.onDynamicSessionEvent =
        (params) =>
        (listener, ...rest) =>
          subscribe(params)(
            (event) => {
              if (event.type === "session.event") {
                if (event.event.type === "permission.requested")
                  permissionRequests.push(event.event.payload);
                const payload = event.event.payload as { kind?: string; delta?: unknown };
                if (payload.kind === "text_delta" && typeof payload.delta === "string")
                  observedTextEvents.push(payload.delta);
                if (
                  dropTextContaining &&
                  payload.kind === "text_delta" &&
                  typeof payload.delta === "string" &&
                  payload.delta.includes(dropTextContaining)
                ) {
                  droppedTextEvents.push(payload.delta);
                  return;
                }
              }
              listener(event);
            },
            ...rest,
          );
    }
    const syncer = createPixCodeTaskIndexSyncer({ agentService: agent, taskIndexRepo: repo });
    cleanup.push(() => syncer.disposeAll());
    cleanup.push(() => bot.service.disposeAllAndWait());
    const task = createPixCodeTaskServiceAdapter({
      pixcodeAgentService: agent,
      taskIndexRepo: repo,
      taskIndexSyncer: syncer,
    });
    Object.assign(bot.pixcodeTaskService, task);
    return {
      home,
      workspacePath,
      modelSelection,
      agent,
      task,
      bot,
      reverseReplies,
      reverseResources,
      droppedTextEvents,
      observedTextEvents,
      permissionRequests,
      dispose,
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}
