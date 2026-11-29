import { join } from "node:path";
import { tmpdir } from "node:os";
import { createNodeContextSourceAdapter } from "@pixcode/adapters/context";
import { createNodeExecutionAdapter } from "@pixcode/adapters/exec";
import { createNodeFileSystemAdapter } from "@pixcode/adapters/fs";
import { createNodeWebFetchHttpClientAdapter } from "@pixcode/adapters/http";
import { createNodeSkillAdapter } from "@pixcode/adapters/skills";
import type { ConfigResult } from "@pixcode/adapters/config";
import {
  AgentRuntime,
  type AgentRuntimeConfig,
  type AgentRuntimeDeps,
  type ChildClientPortsContext,
  type PermissionService,
} from "@pixcode/core";
import {
  type AgentExecutionTelemetryPort,
  type BrowserControlPort,
  type ContextSourcePort,
  type FileSystemPort,
  type HttpClientPort,
  type ImageProcessorPort,
  type JsonSchema,
  type PdfDocumentPort,
  type Logger,
  type ModelRequestAdmission,
  type SessionId,
  type SessionStorePort,
  type SkillPort,
  type SkillRoot,
  type ToolArtifactStorePort,
  type TraceContext,
  type WorkflowAgentCallInput,
  type WorkflowEscalatePort,
  type WorkflowWebSearchBudgetPort,
  type WorkflowSubmitPort,
} from "@pixcode/contracts";
import { collectDisabledPaths } from "../skill-command-overrides.js";
import { parseProviderQualifiedModelSelection } from "./provider-registry-selection.js";
import type { PixCodeAppOptions } from "./types.js";

export interface ScriptWorkflowAgentRuntimeDeps {
  agentTelemetry: AgentExecutionTelemetryPort;
  appOptions: PixCodeAppOptions;
  appVersion: string;
  artifactStore?: ToolArtifactStorePort;
  configResult: ConfigResult;
  contextSourcePort?: ContextSourcePort;
  fileSystemPort: FileSystemPort;
  httpClientPort?: HttpClientPort;
  imageProcessorPort: ImageProcessorPort;
  pdfDocumentPort?: PdfDocumentPort;
  logger: Logger;
  /** Model factory of parent session: child and main turn build Models from the same Registry view and are not frozen separately. */
  modelFactory: NonNullable<AgentRuntimeDeps["modelFactory"]>;
  permissionService: PermissionService;
  /**
   * The plugin's skill root (same copy of `pluginOutcome.skillRoots` as the main session skill port). Bundled skills are not included at all:
   * There are only dynamic-workflows there, and subagents cannot start workflows.
   */
  pluginSkillRoots: readonly SkillRoot[];
  runtime: AgentRuntime;
  runtimeConfig: AgentRuntimeConfig;
  sessionId: SessionId;
  sessionStore: SessionStorePort;
  storageRoot: string;
  workingDirectory: string;
}

export async function createScriptWorkflowAgentRuntime(input: {
  childSessionId: SessionId;
  deps: ScriptWorkflowAgentRuntimeDeps;
  request: WorkflowAgentCallInput;
  traceContext: TraceContext;
  /**
   * Override the configuration slice of the child runtime. dwf actor uses it to drop the tool surface: `workflowActorToolPolicy` is given
   * `toolDisallowlist` (subtraction of the full set), while `request.opts.tools` can only express allowlist - neither
   * same degree of freedom.
   */
  configOverrides?: Partial<AgentRuntimeConfig>;
  /**
   * Session-level submit port. Injection is to register the submit_result tool for the session (the core registration gate is subject to the existence of the port),
   * This is the termination channel for dwf typed ask.
   */
  workflowSubmitPort?: WorkflowSubmitPort;
  /**
   * Typed `submit_result` declaration for mono subagent:
   * When present core registers `{ result: <schema> }` instead of arbitrary JSON. Only meaningful when used with workflowSubmitPort.
   */
  workflowSubmitSchema?: JsonSchema;
  /**
   * Session level upgrade port. Injection registers the `escalate` tool for the session
   * (The registration gate of the core is also subject to the existence of the port). This is the only channel for help when the actor encounters true blocking.
   */
  workflowEscalatePort?: WorkflowEscalatePort;
  /** WebSearch budget port per ask (always available for dwf actors); unlimited if absent (legacy `Workflow` subagent). */
  webSearchBudget?: WorkflowWebSearchBudgetPort;
  /**
   * Model request access port. dwf actor by driver
   * Given (each model request attempt passes through the process-level gate first); the sub-agent of the legacy `Workflow` tool does not pass - not subject to the gate,
   * Don't feed the signal. Enter runtime deps in the same way as both tool ports.
   */
  modelRequestAdmission?: ModelRequestAdmission;
  /**
   * `description` (the text of the permissions window origin logo) on the origin of the interactive request. dwf actor given by factory
   * `<persona name> (<siteId>@<ordinal>)`(workflow-actor-permission.ts); falls back to when absent
   * `request.opts.label` / agentType (existing behavior of legacy child workflow).
   */
  interactionDescription?: string;
  /**
   * The browser port of the parent session (the one used by the main runtime). Give the subagent Browser Use when present: Use here
   * `forChildSession` derives the child port - the tab ownership is the child session's own id, workspace/clientMode takes the parent session,
   * When the runtime is closed, the tab is closed and unregistered. Only dwf actor passes: its runtime must be when run dispose
   * `closeBrowserSession`; legacy workflow child does not close the link and does not pass
   * (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Subagent sessions").
   */
  browserControlPort?: BrowserControlPort;
}): Promise<AgentRuntime> {
  // The dwf actor takes the overlay path of the builder via configOverrides.workflowActor. At this time, systemPrompt must be
  // Absent (the builder throws an error for both) - the custom system prompt that comes with the parent session must not be leaked to the child agent, so
  // Strip it out of the inherited configuration rather than overriding it later.
  const { systemPrompt: inheritedSystemPrompt, ...inheritedConfig } = input.deps.runtimeConfig;
  const systemPrompt =
    input.configOverrides?.workflowActor === undefined
      ? (input.request.opts?.systemPrompt ?? inheritedSystemPrompt)
      : undefined;
  const childMcp = await input.deps.runtime.createChildMcpAccess();
  const parentSelection = input.deps.runtime.getSessionModelSelection();
  const requestedSelection = input.request.opts?.model
    ? parseProviderQualifiedModelSelection(input.request.opts.model)
    : undefined;
  if (input.request.opts?.model && !requestedSelection) {
    throw new Error(`Workflow child model must be provider-qualified: ${input.request.opts.model}`);
  }
  const modelSelection = requestedSelection ?? parentSelection;
  return new AgentRuntime(
    input.childSessionId,
    {
      ...inheritedConfig,
      ...(systemPrompt === undefined ? {} : { systemPrompt }),
      agentName: input.request.opts?.agentType ?? "pixcode-workflow",
      maxTurns: input.request.opts?.maxTurns ?? input.deps.runtimeConfig.maxTurns,
      // Baseline YOLO, the parent task still retains its own Guarded. legacy script workflow child stops here; dwf actor
      // Overridden by configOverrides into the mode noted by run (docs/dynamic-workflow/launch.md
      // "Permissions inside a run").
      mode: "yolo",
      modelSelection,
      // The parent shell is parsed on the first input, and the child session must inherit the shell that has been initialized by the parent runtime.
      bashShellSelection: input.deps.runtime.getSessionShellSelection(),
      parentSessionId: input.deps.sessionId,
      subagents: { enabled: false },
      taskType: "workflow_child",
      // Actors only exist under one run and are naturally "activated" (launch.md "On demand: activation" Children section):
      // Do not inherit the on-demand flag of the parent session, otherwise spread will bring in onDemand and there will be no activation entry in the child session.
      dynamicWorkflowToolsOnDemand: false,
      toolAllowlist: input.request.opts?.tools,
      workingDirectory: input.deps.workingDirectory,
      ...input.configOverrides,
      mcp: childMcp.config,
    },
    {
      ...createRuntimeDeps(input.deps, input.traceContext, input.childSessionId, {
        // External interaction ports can only be cast by the parent runtime: the child session is not an identity known to the client.
        // In the past, `appOptions.providerRuntimeHeadersPort` was used directly here /
        // `deps.permissionBroker`,then actor with `sess_dwf-…` Ask Desktop, Desktop
        // `requireSession` throws an error, the response is never sent, and the subagent hangs before the first model request.
        agentId: input.childSessionId,
        agentType: input.request.opts?.agentType ?? "pixcode-workflow",
        childSessionId: input.childSessionId,
        description:
          input.interactionDescription ??
          input.request.opts?.label ??
          input.request.opts?.agentType ??
          "workflow agent",
        ...(input.traceContext.turnId === undefined
          ? {}
          : { parentTurnId: input.traceContext.turnId }),
      }),
      ...childMcp.deps,
      ...(input.browserControlPort === undefined
        ? {}
        : {
            browserControlPort:
              input.browserControlPort.forChildSession?.({
                childSessionId: input.childSessionId,
                parentSessionId: input.deps.sessionId,
              }) ?? input.browserControlPort,
          }),
      ...(input.workflowSubmitPort ? { workflowSubmitPort: input.workflowSubmitPort } : {}),
      ...(input.workflowSubmitPort && input.workflowSubmitSchema
        ? { workflowSubmitSchema: input.workflowSubmitSchema }
        : {}),
      ...(input.workflowEscalatePort ? { workflowEscalatePort: input.workflowEscalatePort } : {}),
      ...(input.webSearchBudget ? { webSearchBudget: input.webSearchBudget } : {}),
      ...(input.modelRequestAdmission
        ? { modelRequestAdmission: input.modelRequestAdmission }
        : {}),
    },
  );
}

function createRuntimeDeps(
  deps: ScriptWorkflowAgentRuntimeDeps,
  traceContext: TraceContext,
  childSessionId: SessionId,
  clientPortsContext: ChildClientPortsContext,
): ConstructorParameters<typeof AgentRuntime>[2] {
  return {
    agentTelemetry: deps.agentTelemetry,
    agentTelemetryCausation: deps.agentTelemetry.captureCausation(),
    // Script workflow child has an independent life cycle; use Link to retain the origination relationship.
    agentTelemetryCausationMode: "linked_root",
    appVersion: deps.appVersion,
    artifactStore: deps.artifactStore,
    contextSourcePort:
      deps.contextSourcePort ??
      deps.appOptions.contextSourcePort ??
      createNodeContextSourceAdapter({ env: deps.appOptions.env }),
    // Live channel (same as subagent): The original sub-session event only notifies the external sink set of the parent runtime.
    // Keep the child sessionId to let the protocol layer route according to the detached live session; the parent side will no longer append.
    // So there is exactly one copy of each event in the shared store.
    //
    // Must be installed during **construction period**: `ensureSessionPersistedForExternalActivity` to put SessionTitleUpdated
    // Written as sequenceNumber 1, the v4 gateway only drains consecutive seqs - subscriptions that are hung after construction start from seq 2.
    // will wait forever for a seq 1 that never comes (this is why the old subscribeEvents channel never broadcast successfully).
    eventSink: {
      onSessionEvent: async (event) => {
        await deps.runtime.notifyExternalChildSessionEvent({
          childSessionId,
          event,
          traceContext,
          // Interaction events are mirrored to the parent session: the confirmation window is only generated from the parent session projection (the same as createChildClientPorts
          // Attribution, docs/dynamic-workflow/launch.md "Permissions inside a run").
          interactionOrigin: clientPortsContext,
        });
      },
    },
    // Share the event store with the parent runtime: child events fall in the same store according to the child's own sessionId.
    // v4's `loadPersistedEvents(childSessionId)` therefore hits. When you create a private memory store, it can never be read.
    // transcript is permanently blank (according to `eventStore: this.eventStore` of subagent.ts).
    eventStore: deps.runtime.getSessionEventStore(),
    executionPort:
      deps.appOptions.executionPort ??
      createNodeExecutionAdapter({
        onToolExecResource: deps.appOptions.onToolExecResource,
        network: {
          httpProxy: deps.configResult.config.network.httpProxy,
          noProxy: deps.configResult.config.network.noProxy,
          caCertFile: deps.configResult.config.network.caCertFile,
        },
        outputRootDir: join(deps.storageRoot, "cli", "exec"),
        bashOutputTempDir: tmpdir(),
        processEnv: deps.appOptions.env ?? process.env,
      }),
    fileSystemPort: deps.appOptions.fileSystemPort ?? createNodeFileSystemAdapter(),
    httpClientPort:
      deps.httpClientPort ??
      deps.appOptions.httpClientPort ??
      createNodeWebFetchHttpClientAdapter({
        env: deps.appOptions.env ?? process.env,
        proxyUrl: deps.configResult.config.network.httpProxy,
        noProxy: deps.configResult.config.network.noProxy,
        caCertFile: deps.configResult.config.network.caCertFile,
        timeoutMs: deps.configResult.config.network.timeout,
      }),
    imageProcessorPort: deps.imageProcessorPort,
    pdfDocumentPort: deps.pdfDocumentPort,
    logger: deps.logger,
    modelFactory: deps.modelFactory,
    resolveEffectiveModelSelection: deps.appOptions.resolveEffectiveModelSelection,
    // permissionBroker + providerRuntimeHeadersPort are all in here: parent runtime derived, routing identity rewritten to parent session.
    ...deps.runtime.createChildClientPorts(clientPortsContext),
    permissionService: deps.permissionService,
    sessionStore: deps.sessionStore,
    skillPort: createWorkflowChildSkillPort(deps),
    traceContext,
  };
}

/**
 * The skill port of the workflow child: user configuration root + plug-in skill root, disable the path and follow the main session.
 *
 * Bug root cause (2026-09-30): Originally only the user-configured roots were included here, and the plug-in skill roots were added to the main session later.
 * The child side is missing - the dwf sub-agent cannot see the control-browser of browser-use, so it can only browse the plug-in directory to find out.
 */
export function createWorkflowChildSkillPort(
  deps: Pick<ScriptWorkflowAgentRuntimeDeps, "appOptions" | "configResult" | "pluginSkillRoots">,
): SkillPort | undefined {
  if (!deps.configResult.config.features.skill || !deps.configResult.config.skills.enabled) {
    return undefined;
  }
  return (
    deps.appOptions.skillPort ??
    createNodeSkillAdapter({
      extraRoots: deps.configResult.config.skills.roots,
      extraResolvedRoots: [...deps.pluginSkillRoots],
      // Script workflow child runtime cannot bypass user-disabled SKILL.md paths.
      disabledPaths: collectDisabledPaths(deps.configResult.config.skillOverrides),
    })
  );
}
