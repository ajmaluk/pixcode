import type { ConfigResult } from "@pixcode/adapters/config";
import { GEN_UI_OUTPUT_ROOT_ENV } from "@pixcode/shared/node";
import { resolveInitialModelSelection, type ModelSelectionOptions } from "@pixcode/provider";
import { resolveBashTimeoutPolicy, type AgentProfile, type AgentRuntimeConfig } from "@pixcode/core";
import { type BuiltInSubagentModelSelectionOverrides } from "@pixcode/shared";
import {
  type CollaborationMode,
  type HookConfigSource,
  type HookEventName,
  type HookMatcherConfig,
  type HooksRuntimeConfig,
  type McpConfigurationSnapshot,
} from "@pixcode/contracts";
import { resolveDefaultEmbeddedSearchBackend } from "./embedded-search-backend.js";
import { getProjectMemoryRoot } from "./paths.js";
import type { PixCodeAppOptions } from "./types.js";
import {
  resolveRegistryOwnedModelSelection,
  resolveRegistryModelSelection,
  type ResolvedRegistrySelection,
} from "./provider-registry-selection.js";

interface ResolvedAppRuntimeConfig {
  runtimeConfig: AgentRuntimeConfig;
  untrustedProjectMcpServers: Set<string>;
}

interface ResolvedInitialRegistrySelection extends ResolvedRegistrySelection {
  readonly selectionOptions?: ModelSelectionOptions;
}

export function resolveAppRuntimeConfig(input: {
  cliStorageRoot: string;
  configResult: ConfigResult;
  options: PixCodeAppOptions;
  persistedMode?: CollaborationMode;
  mcpConfiguration: Partial<McpConfigurationSnapshot>;
  builtInSubagentModelSelectionOverrides?: BuiltInSubagentModelSelectionOverrides;
  pluginHooks?: Partial<Record<HookEventName, HookMatcherConfig[]>>;
  pluginRuntimeFeatures?: AgentRuntimeConfig["runtimeFeatures"];
  subagentOutputRootDir: string;
  subagentProfiles?: readonly AgentProfile[];
  storageRoot?: string;
  workingDirectory: string;
  workspaceIdentity?: string;
}): ResolvedAppRuntimeConfig {
  const {
    cliStorageRoot,
    configResult,
    options,
    persistedMode,
    pluginRuntimeFeatures,
    subagentOutputRootDir,
    subagentProfiles = [],
    workingDirectory,
    workspaceIdentity,
  } = input;
  const userInstructions = options.runtimeConfig?.userInstructions ?? { workingDirectory };
  const registrySelection = resolveInitialRegistrySelection(options);
  // Restoring history does not equal starting execution: invalid/missing selections remain unbound and cannot be filled by configured default.
  const initialModelSelection = options.resume
    ? registrySelection?.selection
    : (options.runtimeConfig?.modelSelection ?? registrySelection?.selection);
  // A blank session is created first and then the selection of this Submission is applied; forcing the initial default model will
  // Let users who are not configured with default fail to create before switch/send. Unbound runtimes can exist,
  // The actual execution is still determined by the admission/ModelFactory verification and complete selection, and the first Registry item cannot be secretly selected here.
  const requestedTitleGeneration = options.runtimeConfig?.titleGeneration;
  const requestedTitleModelSelection = requestedTitleGeneration?.modelSelection;
  const titleGeneration =
    requestedTitleGeneration === undefined
      ? undefined
      : {
          ...requestedTitleGeneration,
          // The default sidecar for title generation is 15s, which is prone to timeout under slow model/proxy links.
          // The entry layer is uniformly supplemented with 60 seconds to prevent the old core default value or empty configuration from causing the desktop side to continue to fall back to 15 seconds.
          timeoutMs: requestedTitleGeneration.timeoutMs ?? 60_000,
          // An empty titleGeneration means that default title generation is enabled and the model must follow the session's current model.
          // If another title model is solidified when the draft session is created, then switching the model will only update the main link.
          // The initial generate title sidecar will continue to use the old provider/model before the switch.
          ...(requestedTitleModelSelection
            ? {
                modelSelection: requestedTitleModelSelection,
              }
            : {}),
        };
  // Configuration merging and disk server source tagging are completed in the MCP configuration source; here, the workspace source is included in the set to be trusted.
  // And add tags to unmarked explicit servers according to the source of createConfig.
  const mcpServers = { ...input.mcpConfiguration.servers };
  const untrustedProjectMcpServers = new Set<string>();
  for (const [name, config] of Object.entries(mcpServers)) {
    if (
      config.source?.kind === "workspace" ||
      (!config.source && configResult.sources.mcp.serverSources[name] === "project")
    ) {
      mcpServers[name] = { ...config, source: { kind: "workspace" } };
      untrustedProjectMcpServers.add(name);
    } else if (!config.source && configResult.sources.mcp.serverSources[name] === "user") {
      // The headless configuration also retains the user origin. If the project file is damaged, the user MCP cannot be used as a pending trust statement.
      mcpServers[name] = { ...config, source: { kind: "user" } };
    }
  }
  const runtimeBuiltInModelSelectionOverrides =
    options.runtimeConfig?.subagents?.builtInModelSelectionOverrides ?? {};
  const runtimeConfig: AgentRuntimeConfig = {
    ...options.runtimeConfig,
    genUiOutputRoot: (options.env ?? process.env)[GEN_UI_OUTPUT_ROOT_ENV],
    bashTimeoutPolicy:
      options.runtimeConfig?.bashTimeoutPolicy ??
      resolveBashTimeoutPolicy(options.env ?? process.env),
    mode: options.runtimeConfig?.mode ?? persistedMode ?? configResult.config.permission.mode,
    modelSelection: initialModelSelection,
    // Only explicitly passed in session-level toolfaces (PixCode Protocol session/create or CLI
    // --allowed-tools/--disallowed-tools). Do not use config.permission.allowedTools
    // Fallback: The existing semantics of that key is "approval-free list", and projecting it to the registration interface will make the old configuration
    // A user who wrote only a few allowedTools suddenly loses all the rest.
    toolAllowlist: options.runtimeConfig?.toolAllowlist,
    toolDisallowlist: options.runtimeConfig?.toolDisallowlist,
    embeddedSearchBackend:
      options.runtimeConfig?.embeddedSearchBackend ??
      resolveDefaultEmbeddedSearchBackend({
        env: options.env,
      }),
    runtimeFeatures: pluginRuntimeFeatures,
    titleGeneration,
    workingDirectory,
    additionalDirectories: options.additionalDirectories,
    userInstructions: {
      ...userInstructions,
      workingDirectory: userInstructions.workingDirectory ?? workingDirectory,
    },
    skillMetadataBudget:
      options.runtimeConfig?.skillMetadataBudget ?? configResult.config.skills.metadataBudget,
    toolConcurrency: {
      maxConcurrency:
        options.runtimeConfig?.toolConcurrency?.maxConcurrency ??
        configResult.config.toolConcurrency.maxConcurrency,
    },
    modelAnomalyGuard: {
      ...configResult.config.modelAnomalyGuard,
      ...options.runtimeConfig?.modelAnomalyGuard,
    },
    mcp: { ...input.mcpConfiguration, servers: mcpServers },
    hooks: mergeRuntimeHooks(
      options.runtimeConfig?.hooks
        ? withHookConfigSource(options.runtimeConfig.hooks, { kind: "internal" })
        : configResult.config.hooks,
      input.pluginHooks,
    ),
    subagents: {
      ...readSubagentStallNotifyOverride(options.env ?? process.env),
      ...options.runtimeConfig?.subagents,
      enabled: options.runtimeConfig?.subagents?.enabled ?? configResult.config.features.subagent,
      outputRootDir: options.runtimeConfig?.subagents?.outputRootDir ?? subagentOutputRootDir,
      builtInModelSelectionOverrides: {
        ...(input.builtInSubagentModelSelectionOverrides ?? {}),
        ...runtimeBuiltInModelSelectionOverrides,
      },
      profiles: [...(options.runtimeConfig?.subagents?.profiles ?? []), ...subagentProfiles],
    },
    memory: {
      cliStorageRoot,
      enabled: options.runtimeConfig?.memory?.enabled ?? configResult.config.features.memory,
      ...(options.runtimeConfig?.memory?.extractionEnabled === undefined
        ? {}
        : { extractionEnabled: options.runtimeConfig.memory.extractionEnabled }),
      ...(input.storageRoot ? { storageRoot: input.storageRoot } : {}),
      use: options.runtimeConfig?.memory?.use ?? configResult.config.memory.use,
      workspaceIdentity: workspaceIdentity?.trim() || undefined,
    },
  };
  return {
    runtimeConfig,
    untrustedProjectMcpServers,
  };
}

function withHookConfigSource(
  config: HooksRuntimeConfig,
  source: HookConfigSource,
): HooksRuntimeConfig {
  return {
    ...config,
    events: Object.fromEntries(
      Object.entries(config.events).map(([eventName, matchers]) => [
        eventName,
        matchers?.map((matcher) => ({
          ...matcher,
          hooks: matcher.hooks.map((hook) => ({ ...hook, source: hook.source ?? source })),
        })),
      ]),
    ) as HooksRuntimeConfig["events"],
  };
}

function resolveInitialRegistrySelection(
  options: PixCodeAppOptions,
): ResolvedInitialRegistrySelection | undefined {
  const registry = options.providerRegistry;
  if (!registry) return undefined;

  if (options.runtimeConfig?.modelSelection) {
    const selection = options.runtimeConfig.modelSelection;
    if (options.resume && !registry.validateSelection(selection).ok) return undefined;
    const resolved = resolveRegistryOwnedModelSelection(registry, selection);
    return resolved
      ? {
          ...resolved,
          ...(selection.options ? { selectionOptions: selection.options } : {}),
        }
      : undefined;
  }

  if (options.resume) return undefined;
  const initial = resolveInitialModelSelection({
    configuredDefault: options.configuredDefaultModelSelection,
    registry: registry.getView(),
  });
  if (initial.source === "none") return undefined;
  const resolved = resolveRegistryOwnedModelSelection(registry, initial.selection);
  return resolved
    ? {
        ...resolved,
        ...(initial.selection.options ? { selectionOptions: initial.selection.options } : {}),
      }
    : undefined;
}

function mergeRuntimeHooks(
  base: HooksRuntimeConfig | undefined,
  pluginHooks: Partial<Record<HookEventName, HookMatcherConfig[]>> | undefined,
): HooksRuntimeConfig | undefined {
  if (!pluginHooks || Object.values(pluginHooks).every((matchers) => !matchers?.length)) {
    return base;
  }

  const mergedEvents: HooksRuntimeConfig["events"] = {
    ...base?.events,
  };
  for (const [eventName, matchers] of Object.entries(pluginHooks) as Array<
    [HookEventName, HookMatcherConfig[]]
  >) {
    if (matchers.length === 0) continue;
    mergedEvents[eventName] = [...(mergedEvents[eventName] ?? []), ...matchers];
  }

  return {
    enabled: true,
    events: mergedEvents,
    maxOutputBytes: base?.maxOutputBytes ?? 32768,
    timeoutMs: base?.timeoutMs ?? 60000,
  };
}

export function runtimeConfigLogContext(
  runtimeConfig: AgentRuntimeConfig,
  workingDirectory: string,
) {
  const memoryRoot = runtimeConfig.memory?.cliStorageRoot
    ? getProjectMemoryRoot(
        runtimeConfig.memory.cliStorageRoot,
        workingDirectory,
        runtimeConfig.memory.workspaceIdentity,
      )
    : undefined;
  return {
    mcpEnabled: runtimeConfig.mcp?.enabled !== false,
    memoryEnabled: runtimeConfig.memory?.enabled !== false,
    memoryExtractionEnabled: runtimeConfig.memory?.extractionEnabled !== false,
    memoryRoot,
    memoryUse: runtimeConfig.memory?.use !== false,
    mcsMode: runtimeConfig.midConversationSystem?.mode,
    mode: runtimeConfig.mode,
    model: runtimeConfig.modelSelection
      ? `${runtimeConfig.modelSelection.providerId}/${runtimeConfig.modelSelection.modelId}`
      : undefined,
    runtimeFeatureBrowserUse: runtimeConfig.runtimeFeatures?.browserUse === true,
    runtimeFeatureNodeRepl: runtimeConfig.runtimeFeatures?.nodeRepl === true,
    // During the evaluation, confirm the actual token budget reminder switch used by the runtime.
    totalTokensReminder: runtimeConfig.totalTokensReminder?.enabled === true,
    // During the evaluation, use this to confirm whether the Agent always runs in the background (enabled by default).
    agentAlwaysBackground: runtimeConfig.subagents?.alwaysBackground !== false,
    // It only appears when it has been changed (development environment variable or runtimeConfig) to facilitate confirmation of the effective value of PIXCODE_SUBAGENT_STALL_NOTIFY_MS.
    ...(runtimeConfig.subagents?.backgroundStallNotifyMs !== undefined
      ? { subagentStallNotifyMs: runtimeConfig.subagents.backgroundStallNotifyMs }
      : {}),
    workingDirectory,
  };
}

/**
 * For development and acceptance: shorten the first threshold (milliseconds) of the background Agent’s no-progress reminder to facilitate reproducing reminders, wake-ups, and
 * The interval is doubled (07-subagent.md "Background Agent No Progress Reminder").
 * - not set, not an integer or ≤ 0: no override, use core's default value (15 minutes);
 * - Less than 10 seconds: count as 10 seconds. Each reminder will open a round of model calls when the parent session is idle. The interval starts from 1 ms and doubles to dozens of rounds.
 *   It only reaches the minute level, and misconfiguration will burn a large number of tokens in a short period of time (!3563 review SG-03);
 * - Lower priority than `runtimeConfig.subagents.backgroundStallNotifyMs` (expansion order first).
 * The effective value appears in `subagentStallNotifyMs` of runtimeConfigLogContext.
 */
export const SUBAGENT_STALL_NOTIFY_MS_ENV = "PIXCODE_SUBAGENT_STALL_NOTIFY_MS";
export const SUBAGENT_STALL_NOTIFY_MIN_MS = 10_000;

function readSubagentStallNotifyOverride(env: NodeJS.ProcessEnv): {
  backgroundStallNotifyMs?: number;
} {
  const raw = env[SUBAGENT_STALL_NOTIFY_MS_ENV]?.trim() ?? "";
  if (!/^\d+$/.test(raw)) return {};
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) return {};
  return { backgroundStallNotifyMs: Math.max(SUBAGENT_STALL_NOTIFY_MIN_MS, value) };
}
