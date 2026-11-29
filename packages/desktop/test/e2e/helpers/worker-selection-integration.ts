import type { ProjectRepositoryContract } from "../../../../services/src/project-storage/contract.js";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  MutableAccountProviderConfigSource,
  ProviderConfig,
  ProviderConfigMap,
  AccountAccessConfig,
  createAccountProviderConfigSnapshot,
  createFailClosedAccountProviderConfigSnapshot,
  type ModelSelectionViewInput,
} from "@pixcode/provider";
import {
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

export const E2E_ACCOUNT_INDIVIDUAL_PROVIDER_ID = "e2e-account-individual-coding-plan";
export const E2E_ACCOUNT_TEAM_PROVIDER_ID = "e2e-account-team-coding-plan";

/** Independent test Host + real stdio Worker; only account upstream and model HTTP use isolation fixtures. */
export async function createWorkerSelectionIntegration(
  directory = "worker-selection-host",
  options: { workspacePath?: string; cliNodeArgs?: string[] } = {},
) {
  const paths = getE2EAppDataPaths();
  const home = join(paths.homeDir, directory);
  const workspacePath = options.workspacePath ?? join(home, "workspace");
  await mkdir(workspacePath, { recursive: true });
  const previousDataDir = getDataBaseDir();
  setDataBaseDir(home);
  const source = new MutableAccountProviderConfigSource();
  const deliverySource = new MutableAccountProviderConfigSource();
  let deliveryPaused = false;
  const runtimePaths = {
    pixcodeBuiltinFilePath: resolve("../../config/provider/pixcode-builtin.json"),
    personalFilePath: join(home, ".pixcode/v2/provider_config.json"),
  };
  // Standalone Hosts do not inherit Electron settings. Keep the built-in HTTPS endpoint,
  // Connect the explicit network exit to the data plane proxy of this round to avoid direct connection with fake credentials or HTTP being rejected by the official request security verification.
  const httpProxy = process.env.PIXCODE_HTTP_PROXY?.trim();
  const caCertFile = process.env.PIXCODE_AGENT_CA_CERT?.trim();
  if (!httpProxy || !caCertFile)
    throw new Error("Worker selection regression is missing the isolated HTTPS data-plane proxy");
  await mkdir(join(home, ".pixcode/cli"), { recursive: true });
  await writeFile(
    join(home, ".pixcode/cli/config.json"),
    JSON.stringify({
      network: { httpProxy, caCertFile, noProxy: process.env.PIXCODE_NO_PROXY },
    }),
  );
  const runtime = new NodeProviderRegistryRuntime({
    ...runtimePaths,
    accountSource: source,
    watch: false,
    personalPollingIntervalMs: false,
  });
  await runtime.start();
  const config = await runtime.configService.read();
  const individual = E2E_ACCOUNT_INDIVIDUAL_PROVIDER_ID;
  const team = E2E_ACCOUNT_TEAM_PROVIDER_ID;
  const modelId = "GLM-5.3-Flash";
  async function selectAccount(providerId: string) {
    const base = createFailClosedAccountProviderConfigSnapshot(config);
    const providers = new Map(base.providers.entries());
    for (const id of [individual, team]) {
      providers.set(
        id,
        new ProviderConfig({
          access: new AccountAccessConfig({ entitled: true }),
          builtinModelIds: [modelId],
        }),
      );
    }
    source.replace(
      createAccountProviderConfigSnapshot(
        config.pixcodeBuiltinRevision,
        new ProviderConfigMap([...providers]),
        Object.fromEntries(
          [individual, team].map((id) => [
            id,
            {
              availability: "available" as const,
              entitled: true,
              current: id === providerId,
            },
          ]),
        ),
      ),
    );
    await runtime.registryService.refresh("test-account-change");
    if (!deliveryPaused) deliverySource.replace(await source.read());
  }
  await selectAccount(individual);
  const facade = createNodeModelSelectionFacade(runtime.registryService);
  const modelSelectionService = {
    getView: async (input?: ModelSelectionViewInput) => facade.getView(undefined, undefined, input),
    onDidChange: (listener: Parameters<typeof facade.onDidChange>[0]) => ({
      dispose: facade.onDidChange(listener),
    }),
  };
  const repo = new TaskIndexRepo();
  const projects: ProjectRepositoryContract = await repo.getProjectRepository();
  const agent = createPixCodeAgentService({
    // Real Host creation ports must reserve task ownership; if the old fixture is missing, the Worker will report creation-unavailable before starting.
    prepareSessionCreation: async (target) => {
      const prepared = projects.reserveCreatedTask({
        task: { ...target, taskId: target.sessionId },
        projectId: target.projectId,
        creationCommand: target.creationCommand,
        additionalDirectories: target.additionalDirectories,
      });
      return { sessionId: prepared.taskId, additionalDirectories: prepared.additionalDirectories };
    },
    commandResolver: () => ({
      command: process.execPath,
      args: [
        ...(options.cliNodeArgs ?? []),
        resolve("../../apps/pixcode-cli/packages/cli/dist/pixcode.cjs"),
        "app-server",
        "--stdio",
      ],
      env: {
        HOME: home,
        USERPROFILE: home,
        PIXCODE_DATA_BASE_DIR: home,
        PIXCODE_RUNTIME_ENV: "development",
        PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE: runtimePaths.pixcodeBuiltinFilePath,
        PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE: runtimePaths.personalFilePath,
      },
    }),
    modelSelectionReadinessSource: modelSelectionService,
    accountProviderConfigSource: deliverySource,
    // The test only checks selected contracts; it does not use real accounts, real secrets, or external IM networks.
    accountRequestAuthService: {
      resolveAccessCurrent: async () => ({
        type: "account",
        family: "e2e-account",
        planKind: "team-coding-plan",
        productId: "product-team-a",
        organizationId: "org-team-a",
        projectId: "proj-team-a",
      }),
      // Synthetic credentials must still conform to the key.secret shape of the account interface; bare tags will be rejected during the local validation phase.
      resolveCurrent: async () => ({ apiKey: "e2e-fixture-key.synthetic-secret" }),
      assertCurrent: async () => {},
    },
    // The fixture only uses the Team Plan and does not read the verification configuration; returns null to maintain the formal semantics of a Start Plan failure shutdown.
    readRequestVerificationConfig: async () => null,
  });
  const syncer = createPixCodeTaskIndexSyncer({ agentService: agent, taskIndexRepo: repo });
  const task = createPixCodeTaskServiceAdapter({
    pixcodeAgentService: agent,
    taskIndexRepo: repo,
    taskIndexSyncer: syncer,
  });
  return {
    home,
    repo,
    projects,
    workspacePath,
    agent,
    task,
    modelSelectionService,
    selectAccount,
    async setDeliveryPaused(paused: boolean) {
      deliveryPaused = paused;
      if (!paused) deliverySource.replace(await source.read());
    },
    async dispose() {
      syncer.disposeAll();
      await agent.disposeWorkspace({ workspacePath });
      await agent.disposeAllAndWait();
      repo.close();
      runtime.dispose();
      setDataBaseDir(previousDataDir);
    },
  };
}
