/* eslint-disable max-lines -- The workspace model protocol and compatibility request handling are still concentrated in this document. */
import { createInMemorySessionEventStore } from "@pixcode/adapters/storage";
import type { ModelSelection } from "@pixcode/contracts";
import {
  PIXCODE_REPLY_LANGUAGE_REQUEST_TIMEOUT_MS,
  pixcodeProtocolMethods,
  pixcodeProviderTestModelConnectivityParamsSchema,
  pixcodeSessionReadReplyLanguageResultSchema,
  pixcodeWorkspaceReadPresentationParamsSchema,
  type PixCodeWorkspaceRef,
} from "@pixcode/shared";
import type { PixCodeApp, PixCodeAppOptions } from "../app/types.js";
import { listProtocolSlashCommands } from "./slash-commands.js";
import {
  parseParams,
  protocolTraceFromTraceContext,
  type PixCodeProtocolAgentServerContext,
  type PixCodeProtocolSessionRecord,
} from "./server-types.js";
import { createProviderRuntimeHeadersPort } from "./provider-runtime-headers.js";
import { offPeakLifecycleNotificationSchema } from "@pixcode/shared";
import { V4_NOTIFICATIONS } from "@pixcode/shared/pixcode-protocol-v4";

export async function readWorkspacePresentation(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
) {
  const params = parseParams(pixcodeWorkspaceReadPresentationParamsSchema, rawParams);
  return {
    workspace: params.workspace,
    mode: "build" as const,
    slashCommands: await listProtocolSlashCommands({
      // The gray gate is the workspace-level fact determined by the Host, and the directory is equipped with a read process cache.
      dynamicWorkflowEnabled: context.appRuntimePreferences.dynamicWorkflowEnabled,
      env: context.deps.env,
      logger: context.logger,
      pluginPreparation: context.deps?.pluginPreparation,
      pluginDiscovery: context.deps?.pluginDiscovery,
      workspaceIdentity: params.workspace.workspaceIdentity,
      remoteSessionId: params.workspace.remoteSessionId,
      workingDirectory: params.workspace.workspacePath,
    }),
  };
}

export async function testProviderModelConnectivity(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
  abortSignal?: AbortSignal,
) {
  const params = parseParams(pixcodeProviderTestModelConnectivityParamsSchema, rawParams);
  // Old Personal Config cross-process watcher may permanently miss atomic write events; connection test without first
  // Active refresh will repeatedly query the old Registry. The formal Registry refresh is reused here and does not bypass the creation of configuration facts.
  await context.deps.refreshProviderRegistry?.("provider-connectivity");
  const active = Array.from(context.sessions.values()).find(
    (record) => record.workspace.workspaceKey === params.workspace.workspaceKey,
  );
  const app =
    active?.app ??
    (await createWorkspacePixCodeApp(context, params.workspace, {
      env: context.deps.env,
      eventStore: createInMemorySessionEventStore(),
      runtimeConfig: { workingDirectory: params.workspace.workspacePath },
      sessionStore: context.deps.sessionStore,
      version: context.deps.version,
    }));
  try {
    await app.testModelConnectivity(
      { selection: params.selection as ModelSelection },
      { abortSignal },
    );
    return { success: true as const };
  } finally {
    if (!active) await app.close?.();
  }
}

export async function createWorkspacePixCodeApp(
  context: PixCodeProtocolAgentServerContext,
  workspace: PixCodeWorkspaceRef,
  options: Omit<PixCodeAppOptions, "providerRegistry">,
): Promise<PixCodeApp> {
  const providerRuntimeHeadersPort =
    options.providerRuntimeHeadersPort ?? createProviderRuntimeHeadersPort(context, workspace);
  const readReplyLanguage = options.readReplyLanguage ?? createReplyLanguageReader(context);
  return context.deps.createPixCodeApp({
    ...options,
    // External fields such as Hook Trust use the key of the workspace to which the session belongs; managed worktree session = project key.
    workspaceKey: workspace.workspaceKey,
    onOffPeakLifecycleEvent: (event) =>
      context.notify({
        method: V4_NOTIFICATIONS.offPeakLifecycle,
        params: offPeakLifecycleNotificationSchema.parse(event),
      }),
    includeVisualize: true,
    platform: context.deps.platform,
    providerRuntimeHeadersPort,
    readReplyLanguage,
    runtimeConfig: {
      ...options.runtimeConfig,
      // createPixCodeApp will normalize workingDirectory to execute cwd. Enter the protocol
      // WorkspacePath is injected into the runtime separately, and session persistence can retain the path representation of the local workspaceKey.
      workspacePath: workspace.workspacePath,
      // The remote session is the second layer of isolation boundary of shared-host CUA: you cannot just pass workspacePath/identity.
      // Otherwise, different attachments in the same remote workspace will reuse the Accessibility frame/action state.
      // Putting it in this helper instead of each call point is to get the same isolation key for both session creation paths.
      ...(workspace.remoteSessionId ? { remoteSessionId: workspace.remoteSessionId } : {}),
      ...(workspace.workspaceIdentity
        ? {
            memory: {
              ...options.runtimeConfig?.memory,
              workspaceIdentity: workspace.workspaceIdentity,
            },
          }
        : {}),
      // The main session of Electron/Protocol did not explicitly enable model streaming like CLI/TUI.
      // Causes the main turn to return generateText non-streaming request, and when encountering a compatible endpoint that returns SSE, it will fail to parse according to JSON.
      modelStreaming: options.runtimeConfig?.modelStreaming ?? "on",
    },
  });
}

export function hasSessionModelProvider(
  _context: PixCodeProtocolAgentServerContext,
  record: Pick<PixCodeProtocolSessionRecord, "app" | "workspace">,
  providerId: string,
): boolean {
  return record.app.listModels().some((model) => model.ref.providerId === providerId);
}

export function resolveSessionModelContextWindow(
  _context: PixCodeProtocolAgentServerContext,
  record: Pick<PixCodeProtocolSessionRecord, "app" | "workspace" | "restoredModelSelection">,
): number | undefined {
  // The missing gear will cause the recovery selection to not be bound to the runtime temporarily, but the model identity can still be read-only to query the capacity, and cannot be forged to 200,000.
  const selection = record.app.runtime.getSessionModelSelection() ?? record.restoredModelSelection;
  const value = selection && record.app.getModelOption?.(selection)?.contextWindow;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

/**
 * Reply language-independent reverse request (docs/i18n/agent-reply-language.md): Host responds synchronously from memory,
 * The separate method and short timeout make the time of this read controllable and not affected by the queuing of other reverse requests.
 * Transmission only: Failure will be thrown as is, and core will skip this announcement.
 */
function createReplyLanguageReader(
  context: PixCodeProtocolAgentServerContext,
): NonNullable<PixCodeAppOptions["readReplyLanguage"]> {
  return async ({ sessionId, signal, traceContext }) => {
    const result = await context.requestClient(
      pixcodeProtocolMethods.sessionReadReplyLanguage,
      { sessionId },
      pixcodeSessionReadReplyLanguageResultSchema,
      {
        signal,
        trace: protocolTraceFromTraceContext(traceContext),
        timeoutMs: PIXCODE_REPLY_LANGUAGE_REQUEST_TIMEOUT_MS,
      },
    );
    return result.language;
  };
}
