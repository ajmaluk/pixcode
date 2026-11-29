import { requestVerificationReasons } from "../request-security-edition/verification-policy.js";
import { pixcodeProtocolTraceSchema } from "./trace.js";
export * from "../app-control/contract.js";
import { appControlProtocol, appControlCancelMethod } from "../app-control/contract.js";
// The name resolution/clarification results of the Bot reverse reply use the same strict schema as the App and CLI.
export { channelReplyRequestSchema, channelReplyResultSchema } from "../channel-mention.js";
export { pixcodeProtocolTraceSchema, type PixCodeProtocolTrace } from "./trace.js";
// Plugin read-only query for extension process P2 (plugins/readUserOptions, plugins/mentionItems).
export * from "./plugin-host-queries/contract.js";
import {
  databaseMigrationFactsSchema,
  databaseStartupErrorCodeSchema,
  databaseStartupErrorDetailsSchema,
} from "../database-startup.js";
import {
  MCP_APPS_APP_TOOLS_MAX_PER_INSTANCE,
  MCP_APPS_APP_TOOL_CALL_ID_MAX_CHARS,
  MCP_APPS_APP_TOOL_ERROR_MESSAGE_MAX_CHARS,
  mcpAppsAppToolCallResultSchema,
  mcpAppsAppToolDescriptorSchema,
} from "../mcp-apps/appTools.js";
import { mcpAppsSamplingParamsSchema, mcpAppsSamplingResultSchema } from "../mcp-apps/sampling.js";
import { mcpAppInstanceSchema } from "../mcp-apps/instance.js";
export { conversationQuoteSchema, conversationQuotesSchema } from "../conversationSelection.js";
/* oxlint-disable eslint(max-lines) -- PixCode Protocol schema needs to be exported in a single file, so that app and agent can share the same protocol contract. */
// ──Old protocol deletes boundaries──────────────────────
// ~257 exports remaining: old PixCode Protocol method contract, request/response/event schema,
// session/workspace state snapshot projection, etc. (the load-bearing type has been moved to pixcode-protocol-legacy-types.ts).
// Dead words that have been deleted (vocabulary + schema + implementation on both sides): session/steer, session/rewind,
// session/rewindCascade, session/previewFileRewind, session/applyFileRewind,
// prompt/enhance full cluster (including promptEnhanceResult notification), plugins/marketplace/list;
// The session/fork client chain has been deleted (op+schema retention = v4 forkSessionAtMessage hook consumption).
// Consumer: services old stack (pixcodeProtocolClient/pixcodeAgent/pixcodeAgentService/pixcodeSession*),
// CLI bootstrap old protocol server (pixcode-protocol/server-operations, plugins, session-mapper, etc.),
// UI old projection (read paths such as pixcodeSessionProjection).
// When the above old protocol client/server group is deleted, this file will be deleted as a whole.
// Note: External zero-consumption schemas are mostly internal dependencies of surviving schema unions. They are processed together with the host file and should not be deleted separately.
import { z } from "zod";
import { accountProviderUnavailableReasonSchema } from "../account-provider-state.js";
import { bashOutputDisplaySchema } from "../bash-output-display.js";
import { pixcodeAutomationBotDeliveryTargetSchema } from "../bots.js";
import { executionOutputPreviewSchema } from "../execution-output-preview.js";
import { completeModelPropertiesDataSchema } from "../model-config.js";
import { modelExecutionSchema } from "../model-execution.js";
export type { ModelExecutionSelectionFallback } from "../model-execution.js";
export * from "../off-peak-execution.js";
import { modelSelectionSchema } from "../model-selection.js";
import { APP_USAGE_RANGES, appUsageSnapshotSchema } from "../usage-stats.js";
import { DYNAMIC_WORKFLOW_MODES } from "../dynamic-workflow-feature.js";
import { errorAttributionSchema } from "../pixcode-protocol-v4/snapshot.js";
import { workflowLaunchMetaSchema } from "../pixcode-protocol-v4/workflow-row-meta.js";
// Backend details share a compact, read-only response schema that carries no command or timing metadata.
export * from "../background-bash-output.js";
export * from "../process-diagnostic.js";
export { attachmentSourceKindSchema, type AttachmentSourceKind } from "../attachment-source.js";
import { PROTOCOL_V4_LIMITS } from "../pixcode-protocol-v4/core.js";

export const pixcodeTopicResourceReadParamsSchema = z
  .object({
    requestId: z.string().min(1).max(256),
    taskId: z.string().min(1).max(256),
    inputId: z.string().min(1).max(256),
    authorizationId: z.string().min(1).max(256),
    messageId: z.string().min(1).max(256),
    resourceIndex: z.number().int().nonnegative(),
  })
  .strict();
export const pixcodeTopicResourceReadResultSchema = z
  .object({
    ref: z.string().min(1),
    fileName: z.string().min(1).max(1024),
    mime: z.string().min(1).max(256),
    bytes: z.number().int().min(0).max(PROTOCOL_V4_LIMITS.attachmentMaxBytes),
  })
  .strict();
export const pixcodeTopicResourceCancelParamsSchema = z
  .object({ requestId: z.string().min(1).max(256), taskId: z.string().min(1).max(256) })
  .strict();
export const pixcodeTopicResourceCancelResultSchema = z.object({ cancelled: z.boolean() }).strict();
export type PixCodeTopicResourceReadParams = z.infer<typeof pixcodeTopicResourceReadParamsSchema>;
export type PixCodeTopicResourceReadResult = z.infer<typeof pixcodeTopicResourceReadResultSchema>;
export {
  activeWorkSummarySchema,
  type ActiveWorkSummary,
} from "../pixcode-protocol-v4/snapshot.js";
// browser-use single source of command/result contract: agent constructor, protocol check, and main executor share the same schema.
import {
  browserBackendListResultSchema,
  browserSessionContextKindSchema,
} from "../browser-use/backend.js";
import { browserClientModeSchema, browserCommandSchema } from "../browser-use/commands.js";
import { browserCommandResultSchema } from "../browser-use/result.js";
import { appToolSearchModeSchema } from "../app-runtime-preferences.js";
import {
  integratedTerminalShellSelectionSchema,
  replyLanguageSchema,
} from "../validationAppSettings.js";
import { pixcodeTaskModeSchema } from "../pixcode-task-mode-schema.js";
import {
  OFFICIAL_AUTH_CONSUMER_KINDS,
  OFFICIAL_MCP_AUTH_PORT_FAILURE_REASONS,
} from "../official-mcp-auth.js";
import {
  pixcodeSyntheticUserMessageSourceSchema as legacyZcodeSyntheticUserMessageSourceSchema,
  pixcodeDeliveryKindSchema,
  pixcodeInteractionRequestOriginSchema,
  pixcodeMessagePartSchema,
  pixcodeMessageVisibilitySchema,
  pixcodeMessageWithPartsSchema,
  pixcodePermissionDecisionSchema,
  pixcodePermissionResponseSchema,
  pixcodePermissionUpdateSchema,
  pixcodeSessionApiRetryStatusSchema,
  pixcodeSessionContextUsageSchema,
  pixcodeSessionGoalSchema,
  pixcodeSessionGoalVerificationSchema,
  pixcodeSessionGoalVerificationTimelineSchema,
  pixcodeSessionInfoSchema,
  pixcodeSessionKindSchema,
  pixcodeSessionModeSchema,
  pixcodeSessionRuntimeStateSchema,
  pixcodeSessionStatusSchema,
  pixcodeToolStateSchema,
  pixcodeWorkspaceRefSchema,
} from "../pixcode-protocol-legacy-types.js";

export * from "../local-ttft/contract.js";
export {
  hookExecutionProjectionSchema,
  hookInvocationRowSchema,
  type HookExecutionProjection,
  type HookInvocationRow,
} from "../pixcode-protocol-v4/rows.js";

export {
  sessionsIndexReconcileParamsSchema,
  sessionsIndexReconcileResultSchema,
  type SessionsIndexReconcileParams,
  type SessionsIndexReconcileResult,
} from "../pixcode-protocol-v4/sessions-index.js";

export const PIXCODE_PROTOCOL_NAME = "PixCode Protocol" as const;
export const PIXCODE_PROTOCOL_VERSION = 1 as const;
// V4 wire coexists with the legacy main protocol; rewriting the legacy version for V4 physical framing is prohibited.
export const PIXCODE_PROTOCOL_V4_WIRE_VERSION = 3 as const;
export const pixcodeRuntimeCapabilitiesSchema = z.object({
  highspeedCardOwner: z.boolean().optional(),
  pluginDiscoveryUi: z.boolean().optional(),
  sessionLifecycleWorkspace: z.boolean().optional(),
  sessionDirectorySource: z.boolean().optional(),
  sessionWorkspaceRouting: z.boolean().optional(),
  genUiContext: z.boolean().optional(),
  historyFirst: z.boolean().optional(),
  independentPlanState: z.boolean().optional(),
  /** The CLI recognizes the residency parameter of rowsRange; the old CLI would strip it and cold restore it, and the host would refuse to forward accordingly. */
  residentRowsRange: z.boolean().optional(),
  /**
   * CLI support "session cwd different from workspace": createSession.cwd/worktreeCreation,
   * forkAssistant.targetCwd, cold recovery of workspace key requested by Host (docs/git/worktree.md §9.3).
   * The old CLI will silently discard these fields, and the host will use this to decide whether to open the worktree entry.
   */
  worktreeCwd: z.boolean().optional(),
  /**
   * The CLI recognizes `{kind:"extension"}` input sources (sendText.source, createSession.firstInput.source).
   * The old CLI rejects sendText in its entirety and silently strips the source of firstInput. Based on this, the Host decides whether to send messages on behalf of the extension.
   * (apps/pixcode-cli/docs/design/v2/conversation-input-source.md §7).
   */
  extensionInputSource: z.boolean().optional(),
  /**
   * The CLI recognizes the comment / agent field on conversation references (selection comments). The quote schema of the old CLI is not strict,
   * These two fields will be stripped silently: the user sees the annotation but the model does not, so the App decides whether to provide an "annotation" entry based on this.
   */
  conversationQuoteComment: z.boolean().optional(),
  /**
   * The CLI recognizes the includeExtensionSummary parameter of plugins/overview and uses it to include extensionSummary in the store information.
   * (docs/plugins/plugin-publishing.md §4.3). The schema of parameters and results are strict: the old CLI rejects new parameters,
   * Old services reject the new field, so services only ask for this field if they see this bit.
   */
  pluginExtensionSummary: z.boolean().optional(),
});
export const pixcodeRuntimeCapabilitiesParamsSchema = z
  .object({
    hostCapabilities: z
      .object({
        sessionDirectorySource: z.boolean().optional(),
        sessionWorkspaceRouting: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export const pixcodeProtocolErrorCodes = {
  sessionUnavailable: -32004,
} as const;

const nonEmptyString = z.string().trim().min(1);
const jsonObjectSchema = z.record(z.string(), z.unknown());
const timestampMsSchema = z.number().int().nonnegative();
const protocolInstantSchema = z.union([timestampMsSchema, nonEmptyString, z.date()]);

// Tool result display is not constrained by the model text budget; Node REPL images must be at the Agent/App protocol boundary
// Strictly limit the length to prevent screenshots from expanding continuous or replayable messages into unbounded payloads.
export const pixcodeNodeReplImageToolResultDisplaySchema = z
  .object({
    kind: z.literal("node_repl_images"),
    images: z
      .array(
        z
          .object({
            base64: z
              .string()
              .min(1)
              .max(200 * 1024),
            mimeType: z.string().regex(/^image\/[a-z0-9.+-]+$/iu),
          })
          .strict(),
      )
      .min(1)
      .max(2),
    truncated: z.boolean().optional(),
    source: z.literal("browser_turn_end").optional(),
  })
  .strict();

// Similarly: CreateWorkflow's type check diagnosis is also a display channel, which must be bounded at the protocol boundary.
// Avoid extensive diagnostics that expand continuous/replayable messages into unbounded payloads.
// The causalityGraph is length-limited at the tool output bounds, mirroring the same set of upper bounds here (consistent with v4 rows).
// The vocabulary of graphs is intentionally small: step card + actor lane + a type of arrow (runs after, `back` only marks back edges) +
// Return object tag. The analyzer's kind / certainty / exact / region are not included in the payload.
// The name is only shaped at runtime (`` agent(`researcher${i + 1}`) ``). The shape is statically available: before the first hole.
// The literal (head) and the literal after the last hole (tail). At least one is present, both are trimmed and contain meaningful characters.
// Bug fix: These two fields fell into contracts and v4 images with 0a8b059f40, and v3 missed the change——.strict()
// The following workflow with interpolated names will cause the entire display verification to fail and the entire image to disappear, so it must be aligned with v4 field by field.
const pixcodeWorkflowNamePatternSchema = z
  .object({
    head: z.string().min(1).max(128).optional(),
    tail: z.string().min(1).max(128).optional(),
  })
  .strict();

// An edge = runs after; the step edge is the same shape as the stage edge, `back` only marks the loop back edge.
const pixcodeWorkflowEdgeSchema = z
  .object({
    from: z.string().min(1).max(64),
    to: z.string().min(1).max(64),
    back: z.literal(true).optional(),
  })
  .strict();

const pixcodeCreateWorkflowCausalityGraphDisplaySchema = z
  .object({
    steps: z
      .array(
        z
          .object({
            id: z.string().min(1).max(64),
            // `hole`: leave your own site open (docs/dynamic-workflow/presentation.md "Holes on the timeline"); mirror v4.
            kind: z.enum(["ask", "world-read", "hole"]),
            label: z.string().min(1).max(128),
            // Inline `agent()` receiver gives the static shape of the name when label falls into the string.
            labelPattern: pixcodeWorkflowNamePatternSchema.optional(),
            line: z.number().int().positive().optional(),
            column: z.number().int().positive().optional(),
            lane: z.string().min(1).max(64),
            lanes: z.array(z.string().min(1).max(64)).max(32).optional(),
            // The site id expanded from, only appears on the copy of the may-set lane expansion (the associated key of the real-time overlay);
            // The added field is additive, and old payloads without it pass .strict() as usual.
            source: z.string().min(1).max(64).optional(),
            // The author uses `phase("…")` to mark the divided phases.
            // Advance and exit simultaneously with the phases / phaseEdges / exits of the diagram: all present or all absent.
            phase: z.string().min(1).max(64).optional(),
            repeat: z.enum(["stack", "serial"]).optional(),
            // This site was written in during a certain completion: the value is the blank site id; mirror v4.
            fill: z.string().min(1).max(64).optional(),
          })
          .strict(),
      )
      .max(64),
    lanes: z
      .array(
        z
          .object({
            id: z.string().min(1).max(64),
            name: z.string().min(1).max(128).optional(),
            // Static shape when `name` is absent and the first parameter of agent() is a template string with holes; mutually exclusive with name.
            namePattern: pixcodeWorkflowNamePatternSchema.optional(),
            line: z.number().int().positive().optional(),
            column: z.number().int().positive().optional(),
          })
          .strict(),
      )
      .max(32),
    // Participants and handoffs; Mirror v4.
    participants: z
      .array(
        z
          .object({
            id: z.string().min(1).max(64),
            phase: z.string().min(1).max(64),
            lane: z.string().min(1).max(64),
            steps: z.array(z.string().min(1).max(64)).min(1).max(64),
            member: z
              .object({ index: z.number().int().nonnegative(), of: z.number().int().positive() })
              .strict()
              .optional(),
            many: z.literal(true).optional(),
          })
          .strict(),
      )
      .max(64),
    handoffs: z
      .array(
        pixcodeWorkflowEdgeSchema
          .extend({ types: z.array(z.string().min(1).max(128)).min(1).max(8).optional() })
          .strict(),
      )
      .max(256),
    // Stage vocabulary: The grouping structure imposed by the author, with the main screen as a node. with phaseEdges/exits/Step.phase
    // All or Nothing - The zero flag script is completely absent and the UI falls back to the step/lane view. The zero-member stage is also inside and outside.
    // `unphased` No name, the display name is localized by the UI.
    phases: z
      .array(
        z
          .object({
            id: z.string().min(1).max(64),
            name: z.string().min(1).max(128).optional(),
            line: z.number().int().positive().optional(),
            column: z.number().int().positive().optional(),
            // Other stages that are still running when entering this stage (their strands have not yet been joined), stage table order, excluding itself,
            // Absent when empty. It's the node fact rather than the edge - control is not transferred from there, so phaseEdges are not entered.
            // The timeline folds adjacent stages into a bifurcated "belt" and the sidebar mini-track is drawn as a double line segment.
            alongside: z.array(z.string().min(1).max(64)).min(1).max(32).optional(),
            // This stage is written in by a certain completion: the value is the blank site id; mirror v4.
            fill: z.string().min(1).max(64).optional(),
          })
          .strict(),
      )
      .max(32)
      .optional(),
    phaseEdges: z.array(pixcodeWorkflowEdgeSchema).max(128).optional(),
    // Stage flow (docs/dynamic-workflow/presentation.md "Streams"): both ends are data edges alongside each other,
    // Only {from, to} - not runs after, no phaseEdges, no back. Go as far as the glossary goes.
    phaseStreams: z
      .array(z.object({ from: z.string().min(1).max(64), to: z.string().min(1).max(64) }).strict())
      .max(128)
      .optional(),
    // Leave it blank, source code sequence (docs/dynamic-workflow/authoring.md "Holes"); mirror v4.
    holes: z
      .array(
        z
          .object({
            siteId: z.string().min(1).max(64),
            name: z.string().min(1).max(128),
            type: z.string().min(1).max(128),
            phase: z.string().min(1).max(64).optional(),
            tail: z.boolean().optional(),
          })
          .strict(),
      )
      .max(32)
      .optional(),
    // The stage in which the control flow can be completed normally (the "stage → return object" arrow in the stage view); the group can be an empty array.
    exits: z.array(z.string().min(1).max(64)).max(32).optional(),
    sink: z.array(z.string().min(1).max(64)).max(64).optional(),
    truncated: z.boolean().optional(),
  })
  .strict();

export const pixcodeCreateWorkflowToolResultDisplaySchema = z
  .object({
    kind: z.literal("create_workflow"),
    ok: z.boolean(),
    errorCount: z.number().int().nonnegative(),
    diagnostics: z
      .array(
        z
          .object({
            line: z.number().int().nonnegative(),
            column: z.number().int().nonnegative(),
            code: z.number().int().nonnegative(),
            message: z.string().min(1).max(2_048),
          })
          .strict(),
      )
      .max(100),
    causalityGraph: pixcodeCreateWorkflowCausalityGraphDisplaySchema.optional(),
    truncated: z.boolean().optional(),
    // FillWorkflowHole row fills the blank space (docs/dynamic-workflow/presentation.md "The fill row"); mirror v4.
    // Reason for repair: dwf-recursive only adds blank fields to contracts and v4, and v3’s .strict() rejects the entire tool.updated.
    // The desktop v3 subscription therefore discards the blank CreateWorkflow / FillWorkflowHole results as invalid events.
    fill: z
      .object({
        siteId: z.string().min(1).max(64),
        name: z.string().min(1).max(128),
        draftPath: z.string().min(1).max(1_024).optional(),
        line: z.number().int().positive().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

const pixcodeToolResultObjectSchema = jsonObjectSchema.superRefine((result, context) => {
  const display = result.display;
  if (typeof display !== "object" || display === null || Array.isArray(display)) {
    return;
  }
  const kind = (display as Record<string, unknown>).kind;
  const schemaByKind: Record<string, z.ZodTypeAny> = {
    node_repl_images: pixcodeNodeReplImageToolResultDisplaySchema,
    create_workflow: pixcodeCreateWorkflowToolResultDisplaySchema,
    bash_output: bashOutputDisplaySchema,
  };
  const schema = typeof kind === "string" ? schemaByKind[kind] : undefined;
  if (!schema) return;
  const parsed = schema.safeParse(display);
  if (parsed.success) return;
  for (const issue of parsed.error.issues) {
    context.addIssue({ ...issue, path: ["display", ...issue.path] });
  }
});

export const pixcodeProtocolRequestIdSchema = z.union([z.string(), z.number().int()]);
export type PixCodeProtocolRequestId = z.infer<typeof pixcodeProtocolRequestIdSchema>;

// Remote history attachments are transmitted only over the existing connection's private backchannel, with single blocks staying within the RPC frame budget.
export const TOPIC_RESOURCE_RELAY_CHUNK_BYTES = 384 * 1024;
export const TOPIC_RESOURCE_RELAY_CHANNEL = "host-topic-resource";
export const pixcodeTopicResourceRelayRequestSchema = pixcodeTopicResourceReadParamsSchema
  .extend({
    workspacePath: z.string().min(1).max(4096),
    workspaceIdentity: z.string().min(1).max(4096),
    remoteSessionId: z.string().min(1).max(256),
    trace: pixcodeProtocolTraceSchema.optional(),
  })
  .strict();
export type PixCodeTopicResourceRelayRequest = z.infer<
  typeof pixcodeTopicResourceRelayRequestSchema
>;
export const pixcodeTopicResourceRelayKeySchema = pixcodeTopicResourceCancelParamsSchema;
export const pixcodeTopicResourceRelayChunkRequestSchema = pixcodeTopicResourceRelayKeySchema
  .extend({
    index: z.number().int().nonnegative(),
  })
  .strict();
export const pixcodeTopicResourceRelayMetadataSchema = z
  .object({
    fileName: z.string().min(1).max(1024),
    mime: z.string().min(1).max(256),
    bytes: z.number().int().min(0).max(PROTOCOL_V4_LIMITS.attachmentMaxBytes),
    totalChunks: z
      .number()
      .int()
      .min(0)
      .max(Math.ceil(PROTOCOL_V4_LIMITS.attachmentMaxBytes / TOPIC_RESOURCE_RELAY_CHUNK_BYTES)),
    checksum: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  })
  .strict();
export const pixcodeTopicResourceRelayChunkSchema = z
  .object({
    dataBase64: z.string().max((TOPIC_RESOURCE_RELAY_CHUNK_BYTES / 3) * 4),
  })
  .strict();

export const pixcodeProtocolRequestSchema = z
  .object({
    id: pixcodeProtocolRequestIdSchema,
    method: nonEmptyString,
    params: z.unknown().optional(),
    trace: pixcodeProtocolTraceSchema.optional(),
  })
  .strict();
export type PixCodeProtocolRequest = z.infer<typeof pixcodeProtocolRequestSchema>;

export const pixcodeProtocolNotificationSchema = z
  .object({
    method: nonEmptyString,
    params: z.unknown().optional(),
    trace: pixcodeProtocolTraceSchema.optional(),
  })
  .strict();
export type PixCodeProtocolNotification = z.infer<typeof pixcodeProtocolNotificationSchema>;

export const pixcodeProtocolResponseSchema = z
  .object({
    id: pixcodeProtocolRequestIdSchema,
    result: z.unknown(),
  })
  .strict();
export type PixCodeProtocolResponse = z.infer<typeof pixcodeProtocolResponseSchema>;

export const pixcodeProtocolErrorSchema = z
  .object({
    id: pixcodeProtocolRequestIdSchema,
    error: z
      .object({
        code: z.number().int(),
        message: nonEmptyString,
        data: z.unknown().optional(),
      })
      .strict(),
  })
  .strict();
export type PixCodeProtocolError = z.infer<typeof pixcodeProtocolErrorSchema>;

export const pixcodeProtocolMessageSchema = z.union([
  pixcodeProtocolRequestSchema,
  pixcodeProtocolNotificationSchema,
  pixcodeProtocolResponseSchema,
  pixcodeProtocolErrorSchema,
]);
export type PixCodeProtocolMessage = z.infer<typeof pixcodeProtocolMessageSchema>;

export const pixcodeProtocolNotifications = {
  pluginStartupDegraded: "startup/pluginsDegraded",
  storageStartup: "startup/storageState",
  providerRuntimeHeadersCancelled: "interaction/providerRuntimeHeadersCancelled",
  mcpTelemetry: "process/mcpTelemetry",
  mcpResourceSamples: "process/mcpResourceSamples",
  toolExecResource: "process/toolExecResource",
  pluginOperationProgress: "plugins/operationProgress",
  processResourceSample: "process/resourceSample",
  processNetworkRequests: "process/networkRequests",
} as const;

export const pixcodePluginStartupDegradedSchema = z
  .object({ reason: z.literal("timeout") })
  .strict();

/** The startup control plane is independent of the task stream; the database identity cannot carry paths/credentials. */
export const pixcodeStorageStartupStateSchema = z
  .object({
    schemaVersion: z.literal(1),
    attemptId: z.string().min(1).max(128),
    sequence: z.number().int().positive(),
    databaseId: z.string().min(1).max(128),
    databaseKind: z.enum(["session", "tasks-index"]),
    phase: z.enum(["checking", "waiting_for_lock", "migrating", "committing", "ready", "failed"]),
    // Contains the optional lastAppliedMigrationId within the lock, before version SQL; old notifications can still be parsed.
    migration: databaseMigrationFactsSchema.optional(),
    elapsedMs: z.number().nonnegative().finite(),
    completed: z.number().int().nonnegative().optional(),
    total: z.number().int().nonnegative().optional(),
    errorCode: databaseStartupErrorCodeSchema.optional(),
    ...databaseStartupErrorDetailsSchema.shape,
  })
  .strict()
  .superRefine((state, context) => {
    if (state.phase === "failed" && !state.errorCode)
      context.addIssue({ code: "custom", message: "failed requires errorCode" });
  });
export type PixCodeStorageStartupState = z.infer<typeof pixcodeStorageStartupStateSchema>;

const pixcodeMcpTelemetryPlatformSchema = z.enum([
  "aix",
  "android",
  "darwin",
  "freebsd",
  "haiku",
  "linux",
  "netbsd",
  "openbsd",
  "sunos",
  "win32",
  "cygwin",
]);
const pixcodeMcpTelemetryArchSchema = z.enum([
  "arm",
  "arm64",
  "ia32",
  "loong64",
  "mips",
  "mipsel",
  "ppc",
  "ppc64",
  "riscv64",
  "s390",
  "s390x",
  "x64",
]);
const pixcodeMcpTelemetryBaseSchema = z
  .object({
    arch: pixcodeMcpTelemetryArchSchema,
    occurredAt: z.number().int().nonnegative(),
    platform: pixcodeMcpTelemetryPlatformSchema,
  })
  .strict();
const pixcodeMcpProcessTelemetryBaseShape = {
  mcpId: z
    .string()
    .regex(
      /^(?:builtin:(?:[A-Za-z0-9._~-]|%[0-9A-F]{2})+(?::(?:[A-Za-z0-9._~-]|%[0-9A-F]{2})+)*|(?:plugin|custom):[a-f0-9]{12})$/,
    ),
  mcpInstanceId: nonEmptyString,
  mcpIsolation: z.enum(["session", "workspace"]),
  mcpSource: z.enum(["builtin", "plugin", "custom"]),
} as const;

export const pixcodeMcpTelemetryEventSchema = z.discriminatedUnion("kind", [
  pixcodeMcpTelemetryBaseSchema
    .extend({
      kind: z.literal("process_start"),
      ...pixcodeMcpProcessTelemetryBaseShape,
    })
    .strict(),
  pixcodeMcpTelemetryBaseSchema
    .extend({
      kind: z.literal("process_crash"),
      ...pixcodeMcpProcessTelemetryBaseShape,
      affectedSessionCount: z.number().int().nonnegative().max(10_000),
      exitCode: z.number().int().nullable(),
      signal: nonEmptyString.nullable(),
      uptimeMs: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER),
    })
    .strict(),
  pixcodeMcpTelemetryBaseSchema
    .extend({
      kind: z.literal("session_startup"),
      configuredCount: z.number().int().nonnegative().max(10_000),
      connectedCount: z.number().int().nonnegative().max(10_000),
      failedCount: z.number().int().nonnegative().max(10_000),
      processCount: z.number().int().nonnegative().max(10_000),
      sessionId: nonEmptyString,
    })
    .strict(),
  pixcodeMcpTelemetryBaseSchema
    .extend({
      kind: z.literal("memory"),
      ...pixcodeMcpProcessTelemetryBaseShape,
      memoryKb: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER),
      memoryScope: z.enum(["process_tree", "direct_process"]),
      orphanSuspected: z.boolean(),
      ownerSessionCount: z.number().int().nonnegative().max(10_000),
      unownedSeconds: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER),
    })
    .strict(),
]);
export type PixCodeMcpTelemetryEvent = z.infer<typeof pixcodeMcpTelemetryEventSchema>;

/**MCP is detected only once every five minutes, and the cycle is shared by the producer and the total equipment expiration criterion. */
export const PIXCODE_MCP_RESOURCE_SAMPLE_INTERVAL_MS = 5 * 60_000;

export const pixcodeMcpResourceSampleSchema = z
  .object({
    mcpId: pixcodeMcpProcessTelemetryBaseShape.mcpId,
    instanceToken: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
    sampledAt: z.number().int().nonnegative(),
    intervalMs: z.number().finite().positive(),
    processCount: z.number().int().positive().max(100_000),
    rssKbTotal: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER),
    rssKbMaxProcess: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER),
    cpuTimeMsDelta: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER),
    uptimeMinutes: z.number().int().nonnegative(),
    platform: pixcodeMcpTelemetryPlatformSchema,
    arch: pixcodeMcpTelemetryArchSchema,
    logicalCpuCount: z.number().int().positive().max(4_096),
    totalMemoryGb: z.number().int().nonnegative().max(1_048_576),
  })
  .strict();
export type PixCodeMcpResourceSample = z.infer<typeof pixcodeMcpResourceSampleSchema>;
// The notification input is bounded; main also executes the event quota according to the 32 MCP groups of each reporting window.
export const pixcodeMcpResourceSamplesSchema = z.array(pixcodeMcpResourceSampleSchema).max(1_024);

export const BASH_RESOURCE_SAMPLE_INTERVAL_MS = 15_000;
export const BASH_RESOURCE_MAX_SAMPLES = 20;

/** Bounded completion facts for Bash child processes; disables commands, paths, and session IDs from entering the telemetry bypass. */
export const pixcodeToolExecResourceSchema = z
  .object({
    // The same completion fact may be forwarded by multiple hosts; the random identifier is only used for main deduplication, and the missing fields of the old CLI are still compatible.
    completionToken: z.string().uuid().optional(),
    platform: pixcodeMcpTelemetryPlatformSchema,
    toolName: z.literal("bash"),
    durationMs: z.number().finite().min(BASH_RESOURCE_SAMPLE_INTERVAL_MS),
    exitKind: z.enum(["completed", "timeout", "killed", "error"]),
    treeRssKbPeak: z.number().finite().nonnegative().optional(),
    treeCpuTimeMs: z.number().finite().nonnegative().optional(),
    sampleCount: z.number().int().nonnegative().max(BASH_RESOURCE_MAX_SAMPLES),
    cliRssKb: z.number().finite().nonnegative(),
    systemFreeMemoryKb: z.number().finite().nonnegative(),
  })
  .strict();
export type PixCodeToolExecResource = z.infer<typeof pixcodeToolExecResourceSchema>;

export const pixcodeProcessResourceSampleSchema = z
  .object({
    platform: z.enum([
      "aix",
      "android",
      "darwin",
      "freebsd",
      "haiku",
      "linux",
      "netbsd",
      "openbsd",
      "sunos",
      "win32",
      "cygwin",
    ]),
    arch: z.enum([
      "arm",
      "arm64",
      "ia32",
      "loong64",
      "mips",
      "mipsel",
      "ppc",
      "ppc64",
      "riscv64",
      "s390",
      "s390x",
      "x64",
    ]),
    logicalCpuCount: z.number().int().positive().max(4_096),
    intervalMs: z
      .number()
      .int()
      .positive()
      .max(7 * 24 * 60 * 60 * 1_000),
    cpuCores: z.number().finite().nonnegative().max(4_096),
    cpuPercent: z.number().finite().nonnegative().max(100_000),
    rssKb: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER),
    /**
     * The following four items are new fields for telemetry, all of which are optional: samples sent by the old CLI can still pass verification, so
     * **Do not increment the protocol handshake version number** (the handshake version is a compatibility switch, not a field version).
     */
    heapUsedKb: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
    uptimeMinutes: z
      .number()
      .int()
      .nonnegative()
      .max(10 * 365 * 24 * 60)
      .optional(),
    totalMemoryGb: z.number().int().nonnegative().max(1_048_576).optional(),
    /**
     * The instance ID is randomly generated when the CLI process is started. It is only used by the main app side to count "how many CLI processes are alive at the same time"
     * and "Maximum single-process RSS". Do not enter ARMS attributes and do not contain pid. Tightening the character set is a mechanical guarantee of privacy red lines:
     * Contents such as paths and workspace identifiers cannot pass verification.
     */
    instanceToken: z
      .string()
      .regex(/^[A-Za-z0-9_-]{8,64}$/)
      .optional(),
  })
  .strict();
export type PixCodeProcessResourceSample = z.infer<typeof pixcodeProcessResourceSampleSchema>;

export const pixcodeProcessChildProcessesParamsSchema = z.object({}).strict();
export const pixcodeProcessChildProcessSchema = z
  .object({
    pid: z.number().int().positive(),
    serverName: nonEmptyString,
    mcpSource: z.enum(["builtin", "plugin", "custom"]),
    /** The plug-in name of the official/third-party plug-in (the name of `plugin:<name>:<key>`, or the official host MCP corresponding plug-in); custom None */
    pluginName: nonEmptyString.optional(),
  })
  .strict();
export const pixcodeProcessChildProcessesResultSchema = z
  .object({
    processes: z.array(pixcodeProcessChildProcessSchema).max(10_000),
  })
  .strict();
export type PixCodeProcessChildProcess = z.infer<typeof pixcodeProcessChildProcessSchema>;
export type PixCodeProcessChildProcessesResult = z.infer<
  typeof pixcodeProcessChildProcessesResultSchema
>;

export type PixCodeDeliveryKind = z.infer<typeof pixcodeDeliveryKindSchema>;
// TurnStarted and persistent message must share the same source vocabulary; otherwise live event can pass and cold
// The message is rejected at the app/agent boundary, causing a bifurcation of continuous/replayable semantics.
// Persistent messages and input follow the same source schema; agent_listing_delta is only used as provider context and does not trigger a new turn.
const pixcodeTurnInputSourceSchema = legacyZcodeSyntheticUserMessageSourceSchema;
export const pixcodeSessionPersistenceSchema = z.enum(["immediate", "deferred"]);
export type PixCodeSessionPersistence = z.infer<typeof pixcodeSessionPersistenceSchema>;
export type PixCodeWorkspaceRef = z.infer<typeof pixcodeWorkspaceRefSchema>;
export const pixcodePermissionOptionSchema = z
  .object({
    optionId: nonEmptyString,
    kind: nonEmptyString,
    name: nonEmptyString,
    description: z.string().optional(),
    response: pixcodePermissionResponseSchema,
  })
  .strict();

const pixcodeProtocolMcpEntrySchema = z
  .object({
    name: nonEmptyString,
    value: z.string(),
  })
  .strict();

const pixcodeProtocolMcpOAuthSchema = z.union([
  z
    .object({
      type: z.literal("client_credentials"),
      clientId: nonEmptyString,
      clientSecret: nonEmptyString,
      clientName: nonEmptyString.optional(),
      scope: z.string().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("authorization_code"),
      clientId: nonEmptyString.optional(),
      clientSecret: nonEmptyString.optional(),
      clientName: nonEmptyString.optional(),
      redirectPath: nonEmptyString.optional(),
      scope: z.string().optional(),
    })
    .strict(),
]);

export const pixcodeProtocolMcpServerSchema = z.union([
  z
    .object({
      name: nonEmptyString,
      scope: z.enum(["user", "workspace"]).optional(),
      command: nonEmptyString,
      cwd: nonEmptyString.optional(),
      args: z.array(z.string()),
      env: z.array(pixcodeProtocolMcpEntrySchema),
      isolation: z.enum(["session", "workspace"]).optional(),
      protocolVersion: z.enum(["legacy", "auto", "2026-07-28"]).optional(),
      alwaysLoad: z.boolean().optional(),
      timeoutMs: z.number().int().positive().optional(),
    })
    .strict(),
  z
    .object({
      name: nonEmptyString,
      scope: z.enum(["user", "workspace"]).optional(),
      type: z.enum(["http", "sse"]),
      url: nonEmptyString,
      headers: z.array(pixcodeProtocolMcpEntrySchema),
      oauth: pixcodeProtocolMcpOAuthSchema.optional(),
      isolation: z.enum(["session", "workspace"]).optional(),
      protocolVersion: z.enum(["legacy", "auto", "2026-07-28"]).optional(),
      alwaysLoad: z.boolean().optional(),
      timeoutMs: z.number().int().positive().optional(),
    })
    .strict(),
]);
export type PixCodeProtocolMcpServer = z.infer<typeof pixcodeProtocolMcpServerSchema>;

export const pixcodeMcpServerStatusKindSchema = z.enum([
  "connecting",
  "connected",
  "disabled",
  "disconnected",
  "failed",
  "untrusted",
]);
export const MCP_SERVER_FAILURE_KINDS = [
  "config_invalid",
  "runtime_unavailable",
  "process_start_failed",
  "network_unreachable",
  "connection_timeout",
  "protocol_negotiation_failed",
  "tool_list_failed",
  "unexpected_disconnect",
  "oauth_authorization_failed",
  "official_origin_untrusted",
  "not_authenticated",
  "coding_plan_required",
  "server_not_found",
  "server_unavailable",
  "rate_limited",
  "server_internal_error",
  "protocol_error",
  "status_unavailable",
  "connection_failed",
] as const;
export const mcpServerFailureKindSchema = z.enum(MCP_SERVER_FAILURE_KINDS);
export type McpServerFailureKind = z.infer<typeof mcpServerFailureKindSchema>;
export const workspaceMcpTrustReviewSchema = z
  .object({
    declarationDigest: z.string().regex(/^[a-f0-9]{64}$/u),
    sourcePaths: z.array(nonEmptyString),
    display: z.string(),
    trusted: z.boolean(),
    configuredEnabled: z.boolean(),
    transport: z.enum(["stdio", "http", "sse"]),
  })
  .strict();
export type WorkspaceMcpTrustReview = z.infer<typeof workspaceMcpTrustReviewSchema>;
export const pixcodeWorkspaceMcpTrustParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    serverName: nonEmptyString,
    declarationDigest: z.string().regex(/^[a-f0-9]{64}$/u),
    trusted: z.boolean(),
  })
  .strict();
export const pixcodeWorkspaceMcpTrustResultSchema = z
  .object({
    accepted: z.boolean(),
    reasonCode: z
      .enum(["workspace_mcp_declaration_changed", "workspace_mcp_trust_unavailable"])
      .optional(),
  })
  .strict();
export type PixCodeWorkspaceMcpTrustResult = z.infer<typeof pixcodeWorkspaceMcpTrustResultSchema>;
export const pixcodeMcpServerStatusSnapshotSchema = z
  .object({
    status: pixcodeMcpServerStatusKindSchema,
    workspaceTrust: workspaceMcpTrustReviewSchema.optional(),
    transport: z.enum(["stdio", "http", "sse"]),
    toolCount: z.number().int().nonnegative(),
    updatedAt: nonEmptyString,
    error: z.string().optional(),
    failureKind: mcpServerFailureKindSchema.optional(),
    serverRequestId: nonEmptyString.optional(),
    protocolEra: z.enum(["legacy", "modern"]).optional(),
    authorization: z
      .object({
        type: z.literal("oauth_authorization_code"),
        authorizationUrl: nonEmptyString,
        startedAt: nonEmptyString,
      })
      .strict()
      .optional(),
  })
  .strict();
export type PixCodeMcpServerStatusSnapshot = z.infer<typeof pixcodeMcpServerStatusSnapshotSchema>;

export const pixcodeMcpListModeSchema = z.enum(["connect", "status"]);
export type PixCodeMcpListMode = z.infer<typeof pixcodeMcpListModeSchema>;

export const pixcodeMcpListParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    mcpServers: z.array(pixcodeProtocolMcpServerSchema).optional(),
    mode: pixcodeMcpListModeSchema.default("connect"),
  })
  .strict();
export const pixcodeMcpListResultSchema = z
  .object({
    statuses: z.record(z.string(), pixcodeMcpServerStatusSnapshotSchema),
  })
  .strict();
export type PixCodeMcpListResult = z.infer<typeof pixcodeMcpListResultSchema>;

export const pixcodeMcpDisconnectParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    serverName: nonEmptyString,
    clearOAuthCredentials: z.boolean().default(false),
  })
  .strict();
export const pixcodeMcpDisconnectResultSchema = z
  .object({
    disconnected: z.boolean(),
    status: pixcodeMcpServerStatusSnapshotSchema.optional(),
  })
  .strict();
export type PixCodeMcpDisconnectParams = z.infer<typeof pixcodeMcpDisconnectParamsSchema>;
export type PixCodeMcpDisconnectResult = z.infer<typeof pixcodeMcpDisconnectResultSchema>;

// Plug-in UI: MCP resource reading and tool calling initiated by the UI,
// Limit the server ownership by pluginId, and fail closed on the agent side.
export const pixcodeMcpUiOpenInstanceParamsSchema = z
  .object({
    accountContext: z.string().max(256).optional(),
    workspace: pixcodeWorkspaceRefSchema,
    sessionId: nonEmptyString,
    pluginId: nonEmptyString,
    serverName: nonEmptyString,
    scopeId: nonEmptyString.max(4096),
    resourceUri: nonEmptyString.max(2048),
    ownerWebContentsId: z.number().int().positive(),
  })
  .strict();
export const pixcodeMcpUiOpenInstanceResultSchema = mcpAppInstanceSchema;
export type PixCodeMcpUiOpenInstanceParams = z.infer<typeof pixcodeMcpUiOpenInstanceParamsSchema>;
const pixcodeMcpUiPluginScopeShape = {
  instance: mcpAppInstanceSchema,

  workspace: pixcodeWorkspaceRefSchema,
  sessionId: nonEmptyString,
  pluginId: nonEmptyString,
  serverName: nonEmptyString,
};
export const pixcodeMcpUiCloseInstanceParamsSchema = z
  .object({ ...pixcodeMcpUiPluginScopeShape, onlyIfIdle: z.boolean().optional() })
  .strict();
export const pixcodeMcpUiCloseInstanceResultSchema = z.object({ closed: z.boolean() }).strict();
export const pixcodeMcpReadResourceParamsSchema = z
  .object({ ...pixcodeMcpUiPluginScopeShape, uri: nonEmptyString.max(2048) })
  .strict();
export type PixCodeMcpReadResourceParams = z.infer<typeof pixcodeMcpReadResourceParamsSchema>;
export const pixcodeMcpResourceContentSchema = z
  .object({
    uri: z.string(),
    mimeType: z.string().optional(),
    text: z.string().optional(),
    blob: z.string().optional(),
    _meta: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export const pixcodeMcpReadResourceResultSchema = z
  .object({ contents: z.array(pixcodeMcpResourceContentSchema) })
  .strict();
export type PixCodeMcpReadResourceResult = z.infer<typeof pixcodeMcpReadResourceResultSchema>;

/**
 * `resources/read` proxy initiated by plugin page.
 * Same shape as `mcp/readResource` (the host takes ui://HTML) parameters, but the result removes `_meta` and is subject to 8 MiB and mimeType whitelist constraints.
 */
export const pixcodeMcpUiReadResourceParamsSchema = pixcodeMcpReadResourceParamsSchema;
export type PixCodeMcpUiReadResourceParams = z.infer<typeof pixcodeMcpUiReadResourceParamsSchema>;
export const pixcodeMcpUiResourceContentSchema = z
  .object({
    uri: z.string(),
    mimeType: z.string().optional(),
    text: z.string().optional(),
    blob: z.string().optional(),
  })
  .strict();
export const pixcodeMcpUiReadResourceResultSchema = z
  .object({ contents: z.array(pixcodeMcpUiResourceContentSchema) })
  .strict();
export type PixCodeMcpUiReadResourceResult = z.infer<typeof pixcodeMcpUiReadResourceResultSchema>;

export const pixcodeMcpUiSamplingParamsSchema = z
  .object({
    ...pixcodeMcpUiPluginScopeShape,
    operationId: nonEmptyString.max(128),
    request: mcpAppsSamplingParamsSchema,
  })
  .strict();
export const pixcodeMcpUiCancelSamplingParamsSchema = z
  .object({ ...pixcodeMcpUiPluginScopeShape, operationId: nonEmptyString.max(128) })
  .strict();
export const pixcodeMcpUiSamplingResultSchema = mcpAppsSamplingResultSchema;
export type PixCodeMcpUiSamplingParams = z.infer<typeof pixcodeMcpUiSamplingParamsSchema>;
export type PixCodeMcpUiCancelSamplingParams = z.infer<
  typeof pixcodeMcpUiCancelSamplingParamsSchema
>;

export const pixcodeMcpUiCallToolParamsSchema = z
  .object({
    ...pixcodeMcpUiPluginScopeShape,
    toolName: nonEmptyString,
    arguments: z.record(z.string(), z.unknown()).optional(),
    /** The call id generated by the host, used with `mcp/uiCancelCall` to cancel the call in progress. */
    callId: nonEmptyString.max(128),
  })
  .strict();
export type PixCodeMcpUiCallToolParams = z.infer<typeof pixcodeMcpUiCallToolParamsSchema>;
/** Cancel tool calls initiated by the page (card unloading, session switching); the agent side aborts to the MCP client. */
export const pixcodeMcpUiCancelCallParamsSchema = z
  .object({ ...pixcodeMcpUiPluginScopeShape, callId: nonEmptyString.max(128) })
  .strict();
export type PixCodeMcpUiCancelCallParams = z.infer<typeof pixcodeMcpUiCancelCallParamsSchema>;
export const pixcodeMcpUiCancelCallResultSchema = z.object({ cancelled: z.boolean() }).strict();
export type PixCodeMcpUiCancelCallResult = z.infer<typeof pixcodeMcpUiCancelCallResultSchema>;
/** Initiated by the page resources/list,resources/templates/list,subscribe,unsubscribe acting. */
export const pixcodeMcpUiListResourcesParamsSchema = z
  .object({ ...pixcodeMcpUiPluginScopeShape, cursor: nonEmptyString.max(2048).optional() })
  .strict();
export type PixCodeMcpUiListResourcesParams = z.infer<typeof pixcodeMcpUiListResourcesParamsSchema>;
const pixcodeMcpUiResourceDescriptorSchema = z
  .object({
    uri: z.string(),
    name: z.string().optional(),
    title: z.string().optional(),
    description: z.string().optional(),
    mimeType: z.string().optional(),
    // The standard field of MCP Resource; the specification puts the resource-level csp / prefersBorder here, which is used as a fallback when the host reads the HTML item and the _meta is missing.
    _meta: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export const pixcodeMcpUiListResourcesResultSchema = z
  .object({
    resources: z.array(pixcodeMcpUiResourceDescriptorSchema),
    nextCursor: z.string().optional(),
  })
  .strict();
export type PixCodeMcpUiListResourcesResult = z.infer<typeof pixcodeMcpUiListResourcesResultSchema>;
export const pixcodeMcpUiListResourceTemplatesResultSchema = z
  .object({
    resourceTemplates: z.array(
      z
        .object({
          uriTemplate: z.string(),
          name: z.string().optional(),
          title: z.string().optional(),
          description: z.string().optional(),
          mimeType: z.string().optional(),
        })
        .strict(),
    ),
    nextCursor: z.string().optional(),
  })
  .strict();
export type PixCodeMcpUiListResourceTemplatesResult = z.infer<
  typeof pixcodeMcpUiListResourceTemplatesResultSchema
>;
/** Subscriber identity = session + sandbox scope + instance generation (initId); dispose only unsubscribes this generation, and new instances will not be affected. */
export const pixcodeMcpUiResourceSubscriptionParamsSchema = z
  .object({
    ...pixcodeMcpUiPluginScopeShape,
    scopeId: nonEmptyString.max(256),
    generation: z.number().int().nonnegative(),
    uri: nonEmptyString.max(2048),
  })
  .strict();
export type PixCodeMcpUiResourceSubscriptionParams = z.infer<
  typeof pixcodeMcpUiResourceSubscriptionParamsSchema
>;
export const pixcodeMcpUiResourceSubscriptionResultSchema = z.object({}).strict();
/**
 * App-Provided Tools: Instance identity = session + sandbox scope + generation (same triple as resource subscription).
 * Registration is replaced as a whole by instance; call claiming/passback is idempotent according to callId.
 */
const pixcodeMcpUiAppToolInstanceShape = {
  ...pixcodeMcpUiPluginScopeShape,
  scopeId: nonEmptyString.max(256),
  generation: z.number().int().nonnegative(),
};
export const pixcodeMcpUiRegisterAppToolsParamsSchema = z
  .object({
    ...pixcodeMcpUiAppToolInstanceShape,
    tools: z.array(mcpAppsAppToolDescriptorSchema).max(MCP_APPS_APP_TOOLS_MAX_PER_INSTANCE),
  })
  .strict();
export type PixCodeMcpUiRegisterAppToolsParams = z.infer<
  typeof pixcodeMcpUiRegisterAppToolsParamsSchema
>;
export const pixcodeMcpUiRegisterAppToolsResultSchema = z
  .object({ tools: z.array(z.object({ name: z.string(), modelName: z.string() }).strict()) })
  .strict();
export type PixCodeMcpUiRegisterAppToolsResult = z.infer<
  typeof pixcodeMcpUiRegisterAppToolsResultSchema
>;
export const pixcodeMcpUiUnregisterAppToolsParamsSchema = z
  .object(pixcodeMcpUiAppToolInstanceShape)
  .strict();
export type PixCodeMcpUiUnregisterAppToolsParams = z.infer<
  typeof pixcodeMcpUiUnregisterAppToolsParamsSchema
>;
export const pixcodeMcpUiUnregisterAppToolsResultSchema = z
  .object({ removed: z.number().int().nonnegative() })
  .strict();
export type PixCodeMcpUiUnregisterAppToolsResult = z.infer<
  typeof pixcodeMcpUiUnregisterAppToolsResultSchema
>;
export const pixcodeMcpUiClaimAppToolCallParamsSchema = z
  .object({
    ...pixcodeMcpUiAppToolInstanceShape,
    callId: nonEmptyString.max(MCP_APPS_APP_TOOL_CALL_ID_MAX_CHARS),
  })
  .strict();
export type PixCodeMcpUiClaimAppToolCallParams = z.infer<
  typeof pixcodeMcpUiClaimAppToolCallParamsSchema
>;
export const pixcodeMcpUiAppToolAcceptedResultSchema = z.object({ accepted: z.boolean() }).strict();
export type PixCodeMcpUiAppToolAcceptedResult = z.infer<
  typeof pixcodeMcpUiAppToolAcceptedResultSchema
>;
export const pixcodeMcpUiResolveAppToolCallParamsSchema = z
  .object({
    ...pixcodeMcpUiAppToolInstanceShape,
    callId: nonEmptyString.max(MCP_APPS_APP_TOOL_CALL_ID_MAX_CHARS),
    result: mcpAppsAppToolCallResultSchema.optional(),
    error: z
      .object({ message: z.string().max(MCP_APPS_APP_TOOL_ERROR_MESSAGE_MAX_CHARS) })
      .strict()
      .optional(),
  })
  .strict()
  .refine((value) => (value.result === undefined) !== (value.error === undefined), {
    message: "exactly one of result or error is required",
  });
export type PixCodeMcpUiResolveAppToolCallParams = z.infer<
  typeof pixcodeMcpUiResolveAppToolCallParamsSchema
>;
export const pixcodeMcpUiCallToolResultSchema = z
  .object({
    content: z.array(z.record(z.string(), z.unknown())),
    structuredContent: z.unknown().optional(),
    isError: z.boolean().optional(),
    _meta: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export type PixCodeMcpUiCallToolResult = z.infer<typeof pixcodeMcpUiCallToolResultSchema>;

export const pixcodeSessionImportMessageSchema = z
  .object({
    role: z.enum(["user", "assistant"]),
    content: z.string(),
    timestamp: timestampMsSchema.optional(),
  })
  .strict();
export type PixCodeSessionImportMessage = z.infer<typeof pixcodeSessionImportMessageSchema>;

export const pixcodeSessionImportHistorySchema = z.discriminatedUnion("source", [
  z
    .object({
      source: z.literal("claudeCode"),
      title: z.string().optional(),
      createdAt: timestampMsSchema.optional(),
      updatedAt: timestampMsSchema.optional(),
      messages: z.array(pixcodeSessionImportMessageSchema).min(1),
    })
    .strict(),
  z
    .object({
      source: z.literal("sharedContext"),
      title: z.string().trim().min(1),
      createdAt: timestampMsSchema.optional(),
      markdown: z.string().min(1),
      provenance: z
        .object({
          shareId: z.string().trim().min(1),
          contextId: z.string().trim().min(1).optional(),
          shareUrl: z.string().url().optional(),
          status: z.enum(["pending", "reserved", "attached", "discarded"]).optional(),
          projectionSha256: z.string().regex(/^[0-9a-f]{64}$/u),
          artifactSetSha256: z.string().regex(/^[0-9a-f]{64}$/u),
          formatterVersion: z.literal(1),
          markdownSha256: z.string().regex(/^[0-9a-f]{64}$/u),
          installedArtifacts: z.array(
            z
              .object({
                artifactId: z.string().trim().min(1),
                workspaceRelativePath: z.string().trim().min(1),
              })
              .strict(),
          ),
        })
        .strict(),
    })
    .strict(),
]);
export type PixCodeSessionImportHistory = z.infer<typeof pixcodeSessionImportHistorySchema>;

export const pixcodeThoughtLevelOptionSchema = z
  .object({
    value: nonEmptyString,
    label: nonEmptyString,
    description: z.string().optional(),
  })
  .strict();
export const pixcodeModelReasoningOptionsSchema = z
  .object({
    levels: z.array(pixcodeThoughtLevelOptionSchema),
    defaultLevel: nonEmptyString.optional(),
  })
  .strict();
export type PixCodeModelReasoningOptions = z.infer<typeof pixcodeModelReasoningOptionsSchema>;

export const pixcodeModelFormatPropertiesSchema = completeModelPropertiesDataSchema.pick({
  inputFormat: true,
  outputFormat: true,
});
export type PixCodeModelFormatProperties = z.infer<typeof pixcodeModelFormatPropertiesSchema>;

export const pixcodeModelOptionSchema = z
  .object({
    ref: modelSelectionSchema,
    label: nonEmptyString,
    providerLabel: nonEmptyString.optional(),
    description: z.string().optional(),
    contextWindow: z.number().int().positive().optional(),
    maxOutputTokens: z.number().int().positive().optional(),
    reasoning: pixcodeModelReasoningOptionsSchema.optional(),
    properties: pixcodeModelFormatPropertiesSchema,
    disabledReason: z.string().optional(),
  })
  .strict();
export type PixCodeModelOption = z.infer<typeof pixcodeModelOptionSchema>;

export const pixcodeAccountAccessSchema = z.discriminatedUnion("planKind", [
  z
    .object({
      type: z.literal("account"),
      family: z.string().min(1),
      planKind: z.literal("start-plan"),
    })
    .strict(),
  z
    .object({
      type: z.literal("account"),
      family: z.string().min(1),
      planKind: z.literal("individual-coding-plan"),
    })
    .strict(),
  z
    .object({
      type: z.literal("account"),
      family: z.string().min(1),
      planKind: z.literal("team-coding-plan"),
      productId: nonEmptyString,
      organizationId: nonEmptyString,
      projectId: nonEmptyString,
    })
    .strict(),
]);
export type PixCodeAccountAccess = z.infer<typeof pixcodeAccountAccessSchema>;

/** Active Model fixed account access category; current product and Team scope are resolved by the account service during request period. */
export const pixcodeProviderAccountAccessSchema = z
  .object({
    type: z.literal("account"),
    accountType: z.string().min(1),
    // `highspeed` refers to the account access category of accelerator card (hidden Provider + visa-free gateway), and the model name
    // GLM-5.1-Highspeed is irrelevant, only literal overlap. See docs/highspeed/highspeed-access-mode-migration.md.
    mode: z.enum([
      "start-plan",
      "individual-coding-plan",
      "team-coding-plan",
      "off-peak",
      "highspeed",
    ]),
    entitled: z.boolean(),
  })
  .strict();
export type PixCodeProviderAccountAccess = z.infer<typeof pixcodeProviderAccountAccessSchema>;

export type PixCodeSessionMode = z.infer<typeof pixcodeSessionModeSchema>;
export type PixCodeSessionKind = z.infer<typeof pixcodeSessionKindSchema>;
export type PixCodeSessionGoal = z.infer<typeof pixcodeSessionGoalSchema>;

export const pixcodeSessionTodoItemSchema = z
  .object({
    content: nonEmptyString,
    status: z.enum(["pending", "in_progress", "completed"]),
    priority: z.enum(["high", "medium", "low"]),
  })
  .strict();
export const pixcodeSessionGoalStatsSchema = z
  .object({
    timeUsedSeconds: z.number().int().nonnegative(),
    tokensUsed: z.number().int().nonnegative(),
    tokenBudget: z.number().int().positive().nullable(),
    contextUsed: z.number().int().nonnegative(),
    contextWindow: z.number().int().nonnegative(),
    toolCallCount: z.number().int().nonnegative(),
    iterationCount: z.number().int().nonnegative(),
  })
  .strict();
export type PixCodeSessionGoalStats = z.infer<typeof pixcodeSessionGoalStatsSchema>;
export type PixCodeSessionGoalVerification = z.infer<typeof pixcodeSessionGoalVerificationSchema>;
export type PixCodeSessionGoalVerificationTimeline = z.infer<
  typeof pixcodeSessionGoalVerificationTimelineSchema
>;

export const pixcodeSessionTodoGroupSchema = z
  .object({
    id: nonEmptyString,
    source: z.enum(["goal_iteration", "session"]),
    goalIteration: z.number().int().positive().optional(),
    targetId: nonEmptyString.optional(),
    startedAt: timestampMsSchema.optional(),
    updatedAt: timestampMsSchema.optional(),
    todos: z.array(pixcodeSessionTodoItemSchema),
  })
  .strict();
export type PixCodeSessionTodoGroup = z.infer<typeof pixcodeSessionTodoGroupSchema>;

export const pixcodeSessionSettingsStateSchema = z
  .object({
    model: z
      .object({
        // Unbound is a legal recovery state; you cannot forge models or block history reads to satisfy the protocol.
        current: modelSelectionSchema.optional(),
        available: z.array(pixcodeModelOptionSchema),
        lastUsed: modelSelectionSchema.optional(),
      })
      .strict(),
    thoughtLevel: z
      .object({
        enabled: z.boolean(),
        current: nonEmptyString.optional(),
        defaultLevel: nonEmptyString.optional(),
        available: z.array(pixcodeThoughtLevelOptionSchema),
      })
      .strict(),
    mode: z
      .object({
        current: pixcodeSessionModeSchema,
      })
      .strict(),
    permission: z
      .object({
        mode: pixcodeSessionModeSchema.optional(),
        rulesRevision: z.number().int().nonnegative().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type PixCodeSessionSettingsState = z.infer<typeof pixcodeSessionSettingsStateSchema>;
export const pixcodePendingPermissionSchema = z
  .object({
    requestId: nonEmptyString,
    toolCallId: nonEmptyString,
    toolName: nonEmptyString,
    reason: z.string(),
    riskLevel: z.enum(["low", "medium", "high", "critical"]),
    input: z.unknown().optional(),
    origin: pixcodeInteractionRequestOriginSchema.optional(),
    options: z.array(pixcodePermissionOptionSchema).min(1),
    requestedAt: timestampMsSchema,
  })
  .strict();
export type PixCodePendingPermission = z.infer<typeof pixcodePendingPermissionSchema>;

export const pixcodeActiveToolCallSchema = z
  .object({
    toolCallId: nonEmptyString,
    toolName: nonEmptyString,
    status: z.enum(["pending", "running", "completed", "failed", "denied"]),
    startedAt: timestampMsSchema.optional(),
  })
  .strict();
export type PixCodeActiveToolCall = z.infer<typeof pixcodeActiveToolCallSchema>;

export const pixcodeSessionProjectionSchema = z
  .object({
    sessionId: nonEmptyString,
    status: pixcodeSessionStatusSchema,
    mode: pixcodeSessionModeSchema,
    turnCount: z.number().int().nonnegative(),
    totalTokenCount: z.number().int().nonnegative(),
    contextUsed: z.number().int().nonnegative(),
    contextWindow: z.number().int().nonnegative(),
    currentTurnId: nonEmptyString.optional(),
    pendingPermissions: z.array(pixcodePendingPermissionSchema),
    activeToolCalls: z.array(pixcodeActiveToolCallSchema),
    backgroundJobs: z.array(jsonObjectSchema),
    target: pixcodeSessionGoalSchema.nullable().optional(),
    lastError: z
      .object({
        type: nonEmptyString,
        code: nonEmptyString.optional(),
        message: nonEmptyString,
        detail: z.string().optional(),
        attribution: errorAttributionSchema.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type PixCodeSessionProjection = z.infer<typeof pixcodeSessionProjectionSchema>;
export type PixCodeToolState = z.infer<typeof pixcodeToolStateSchema>;
export const pixcodeSlashCommandSchema = z
  .object({
    name: nonEmptyString,
    description: z.string(),
    inputHint: z.string().optional(),
    source: z.enum(["builtin", "custom"]).optional(),
  })
  .strict();
export type PixCodeSessionApiRetryStatus = z.infer<typeof pixcodeSessionApiRetryStatusSchema>;
export type PixCodeSessionContextUsage = z.infer<typeof pixcodeSessionContextUsageSchema>;
export const pixcodeModelStreamingKindSchema = z.enum([
  "start",
  "finish",
  "error",
  "text_start",
  "text_delta",
  "text_end",
  "reasoning_start",
  "reasoning_delta",
  "reasoning_end",
  "tool_input_start",
  "tool_input_delta",
  "tool_input_end",
  "tool_call",
]);
export const pixcodeModelStreamingEventPayloadSchema = z
  .object({
    assistantMessageId: z.string().optional(),
    delta: z.string().optional(),
    done: z.boolean().optional(),
    input: z.unknown().optional(),
    kind: pixcodeModelStreamingKindSchema,
    partId: z.string().optional(),
    providerExecuted: z.boolean().optional(),
    toolCallId: z.string().optional(),
    toolName: z.string().optional(),
  })
  .strict();
export const pixcodeSessionStateSnapshotSchema = z
  .object({
    protocol: z
      .object({
        name: z.literal(PIXCODE_PROTOCOL_NAME),
        version: z.literal(PIXCODE_PROTOCOL_VERSION),
      })
      .strict(),
    session: pixcodeSessionInfoSchema,
    settings: pixcodeSessionSettingsStateSchema,
    projection: pixcodeSessionProjectionSchema,
    runtime: pixcodeSessionRuntimeStateSchema,
    messages: z.array(pixcodeMessageWithPartsSchema),
    goalStats: pixcodeSessionGoalStatsSchema.optional(),
    todos: z.array(pixcodeSessionTodoItemSchema).optional(),
    todoGroups: z.array(pixcodeSessionTodoGroupSchema).optional(),
    slashCommands: z.array(pixcodeSlashCommandSchema).optional(),
  })
  .strict();
export type PixCodeSessionStateSnapshot = z.infer<typeof pixcodeSessionStateSnapshotSchema>;

export const pixcodeEventEnvelopeSchema = z
  .object({
    eventId: nonEmptyString,
    sessionId: nonEmptyString,
    turnId: nonEmptyString.optional(),
    seq: z.number().int().nonnegative(),
    traceId: nonEmptyString.optional(),
    timestamp: timestampMsSchema,
    deliveryKind: pixcodeDeliveryKindSchema.optional(),
  })
  .strict();

const pixcodeComputerUseOperationEventBaseSchema = z
  .object({
    eventId: nonEmptyString,
    sequenceNumber: z.number().int().nonnegative(),
    sessionId: nonEmptyString,
    timestamp: timestampMsSchema,
  })
  .strict();

const pixcodeComputerUseTurnStartedEventSchema = pixcodeComputerUseOperationEventBaseSchema.extend({
  kind: z.literal("turn-started"),
  turnId: nonEmptyString,
});
const pixcodeComputerUseTurnCompletedEventSchema =
  pixcodeComputerUseOperationEventBaseSchema.extend({
    kind: z.literal("turn-completed"),
    turnId: nonEmptyString,
  });
const pixcodeComputerUseTurnFailedEventSchema = pixcodeComputerUseOperationEventBaseSchema.extend({
  kind: z.literal("turn-failed"),
  turnId: nonEmptyString,
});
const pixcodeComputerUseToolScheduledEventSchema =
  pixcodeComputerUseOperationEventBaseSchema.extend({
    kind: z.literal("tool-scheduled"),
    turnId: nonEmptyString,
    toolCallId: nonEmptyString,
    toolName: nonEmptyString,
    // Whether this cell is using Computer Use. Only express Boolean facts, no longer carry action names - old
    // operationAction is obtained by extracting the action name from the model source code. Once the SDK surface changes, the overall mismatch will occur (see
    // usesComputerUse of bootstrap/src/pixcode-protocol/computer-use-operation-event.ts).
    // Only hung on scheduled: ToolCallStartedPayload has no input, and the model source code cannot be obtained when starting.
    computerUse: z.literal(true).optional(),
  });
const pixcodeComputerUseToolStartedEventSchema = pixcodeComputerUseOperationEventBaseSchema.extend({
  kind: z.literal("tool-started"),
  turnId: nonEmptyString.optional(),
  toolCallId: nonEmptyString,
  toolName: nonEmptyString.optional(),
});
const pixcodeComputerUseSessionClosedEventSchema =
  pixcodeComputerUseOperationEventBaseSchema.extend({
    kind: z.literal("session-closed"),
  });

export const pixcodeComputerUseOperationEventSchema = z.discriminatedUnion("kind", [
  pixcodeComputerUseTurnStartedEventSchema,
  pixcodeComputerUseTurnCompletedEventSchema,
  pixcodeComputerUseTurnFailedEventSchema,
  pixcodeComputerUseToolScheduledEventSchema,
  pixcodeComputerUseToolStartedEventSchema,
  pixcodeComputerUseSessionClosedEventSchema,
]);
export type PixCodeComputerUseOperationEvent = z.infer<
  typeof pixcodeComputerUseOperationEventSchema
>;

export const pixcodeSessionEventTypeSchema = z.enum([
  "session.created",
  "session.resumed",
  "session.updated",
  "session.titleUpdated",
  "session.closed",
  "turn.started",
  "turn.steerQueued",
  "turn.steerDrained",
  "turn.completed",
  "turn.failed",
  "message.upserted",
  "message.removed",
  "part.started",
  "part.delta",
  "part.upserted",
  "part.removed",
  "model.streaming",
  "tool.updated",
  "permission.requested",
  "permission.resolved",
  "userInput.requested",
  "userInput.resolved",
  "checkpoint.created",
  "rewind.triggered",
  "streamRecovery.updated",
]);
export type PixCodeSessionEventType = z.infer<typeof pixcodeSessionEventTypeSchema>;

export const pixcodeProtocolErrorDetailSchema = z
  .object({
    type: nonEmptyString,
    message: nonEmptyString,
    stack: z.string().optional(),
    code: z.string().optional(),
    detail: z.string().optional(),
    underlyingErrorMessage: z.string().optional(),
    underlyingErrorDetail: z.string().optional(),
    attribution: errorAttributionSchema.optional(),
    retryable: z.boolean().optional(),
    data: z.unknown().optional(),
  })
  .strict();
export const pixcodeSessionCreatedEventPayloadSchema = z
  .object({
    mode: pixcodeSessionModeSchema,
    contextWindow: z.number().int().nonnegative(),
  })
  .strict();
export const pixcodeSessionResumedEventPayloadSchema = z
  .object({
    directory: nonEmptyString,
    interruptedToolCount: z.number().int().nonnegative(),
    messageCount: z.number().int().nonnegative(),
    partCount: z.number().int().nonnegative(),
    recoveredCompactTimelineCount: z.number().int().nonnegative().optional(),
    recoveredSteerInputCount: z.number().int().nonnegative().optional(),
    resumedTodoCount: z.number().int().nonnegative().optional(),
  })
  .strict();
export const pixcodeSessionTitleUpdatedEventPayloadSchema = z
  .object({
    messageID: nonEmptyString.optional(),
    previousTitle: z.string(),
    source: z.enum(["default", "first_input", "generated", "custom"]),
    title: z.string(),
  })
  .strict();
export const pixcodeTurnStartedEventPayloadSchema = z
  .object({
    // Bugfix (2026-11-17): The CLI between 8172e49580~148827e6dc will send the first attribution to the old turn.started as it is.
    // When the declaration is omitted, strict verification discards the entire event (Bot wheel rotation, running session summary reading ZodError). The CLI is currently in
    // The mapper removes this field; this is only for compatibility with old senders, and the App does not use it (docs/pixcode-protocol.md "Compatibility with round start events").
    isFirstMessage: z.boolean().optional(),
    // The CLI's high-precision execution time can contain decimals; missing declarations will cause the strict check to discard the entire start event, so the Bot cannot clear the previous round of replies.
    executionStartedAt: z.number().nonnegative().optional(),
    // Bugfix: When CLI TurnStartedPayloadBase’s new statistical source, workflow startup metadata and endnote subscript are missing declarations,
    // Strict verification discards the entire turn.started. Bot cannot receive task_run_started, and the text of the previous round will be streamed into the next round of delivery.
    workflowLaunch: workflowLaunchMetaSchema.optional(),
    epilogueStart: z.number().int().nonnegative().optional(),
    turnNumber: z.number().int().nonnegative(),
    input: z.string(),
    inputId: nonEmptyString.optional(),
    queryId: nonEmptyString.optional(),
    // Bugfix: CLI will write the background execution attribution of Host admission to turn.started. When a statement is missing here,
    // The strict check will discard the entire start event, and the reused Bot private chat subscription cannot be switched to a new round.
    automationId: nonEmptyString.optional(),
    offPeakTaskId: nonEmptyString.optional(),
    offPeakRunType: z.enum(["init", "resume"]).optional(),
    inputSource: pixcodeTurnInputSourceSchema.optional(),
    // The CLI already carries the input source in the start event; omitting the declaration will cause strict validation to reject the session event, causing the runtime summary read to fail.
    inputOrigin: z.enum(["desktop", "mobile"]).optional(),
    inputVisibility: pixcodeMessageVisibilitySchema.optional(),
    executionKind: z.enum(["agent", "controlOnly"]).optional(),
    targetId: nonEmptyString.optional(),
    messageId: nonEmptyString.optional(),
    foregroundExecutionId: nonEmptyString.optional(),
    intent: jsonObjectSchema.optional(),
    originMeta: jsonObjectSchema.optional(),
    // The runtime will transparently transmit the background wake-up source, and strict schema must be declared synchronously to avoid discarding the entire event.
    backgroundSource: z.enum(["bash", "subagent"]).optional(),
    attachments: z.array(jsonObjectSchema).optional(),
  })
  .strict();
const pixcodeTurnSteerSourceSchema = z.enum(["plan_approval_feedback", "workflow_refine_feedback"]);
const pixcodeTurnSteerCommandKindSchema = z.enum(["sendText", "sendGoalCommand", "compact"]);
const pixcodeTurnSteerDeliverySchema = z.enum(["queue", "guide"]);

export const pixcodeTurnSteerQueuedEventPayloadSchema = z
  .object({
    pendingInputId: nonEmptyString,
    inputId: nonEmptyString.optional(),
    queryId: nonEmptyString.optional(),
    input: z.string(),
    inputPreview: z.string(),
    inputSize: z.number().int().nonnegative(),
    commandKind: pixcodeTurnSteerCommandKindSchema.optional(),
    source: pixcodeTurnSteerSourceSchema.optional(),
    // Bugfix: Missing field declarations in CLI TurnSteerQueuedPayload will cause strict validation to discard the entire queued event.
    // The value of inputPresentation is defined by CLI contracts and is not read by the v3 consumer; the enumeration is not copied here,
    // Prevent the CLI from discarding the entire string again when adding a new value.
    inputPresentation: nonEmptyString.optional(),
    automationId: nonEmptyString.optional(),
    toolDisallowlist: z.array(nonEmptyString).optional(),
    delivery: pixcodeTurnSteerDeliverySchema.optional(),
    targetTurnId: nonEmptyString,
    queueLength: z.number().int().nonnegative(),
    intent: jsonObjectSchema.optional(),
  })
  .strict();
export const pixcodeTurnSteerDrainedEventPayloadSchema = z
  .object({
    pendingInputIds: z.array(nonEmptyString),
    queryIds: z.array(nonEmptyString).optional(),
    targetTurnId: nonEmptyString,
    injectedMessageIds: z.array(nonEmptyString),
    drainedInputs: z
      .array(
        z
          .object({
            pendingInputId: nonEmptyString,
            messageId: nonEmptyString,
            text: z.string(),
            delivery: pixcodeTurnSteerDeliverySchema.optional(),
            intent: jsonObjectSchema.optional(),
            toolDisallowlist: z.array(nonEmptyString).optional(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict();
export const pixcodeTurnCompletedEventPayloadSchema = z
  .object({
    response: z.string(),
    tokenCount: z.number().int().nonnegative(),
    usage: z.unknown().optional(),
    toolCallCount: z.number().int().nonnegative(),
    historyRoundCount: z.number().int().nonnegative().optional(),
    duration: z.number().nonnegative(),
    // runtime turn.completed will come with cacheStats, which was previously missing from the protocol schema.
    // Failure of strict verification will cause the desktop to lose the final event, which means that the message has been completed but the UI has not responded.
    cacheStats: z
      .object({
        totalMessages: z.number().int().nonnegative(),
        cachedMessages: z.number().int().nonnegative(),
        lastCacheHit: z.boolean(),
        cacheReadTokens: z.number().int().nonnegative().optional(),
      })
      .strict()
      .optional(),
    inputId: nonEmptyString.optional(),
    resultType: z.enum([
      "success",
      // "cancelled": User-initiated interruption is a normal end, reuse turn.completed to report to avoid being mapped to turn.failed.
      "cancelled",
      "error_max_turns",
      "error_max_budget",
      "error_during_execution",
      "error_max_tool_calls",
    ]),
    backgroundSubagentResultConsumed: z.boolean().optional(),
  })
  .strict();
export const pixcodeTurnFailedEventPayloadSchema = z
  .object({
    error: pixcodeProtocolErrorDetailSchema,
    turnPhase: z.string(),
    inputId: nonEmptyString.optional(),
    backgroundSubagentResultConsumed: z.boolean().optional(),
  })
  .strict();
export const pixcodeMessageUpsertedEventPayloadSchema = z
  .object({
    content: z.string(),
    attachments: z.array(z.unknown()).optional(),
    toolCalls: z.array(z.unknown()).optional(),
    type: z.string().optional(),
    compactBoundary: z.unknown().optional(),
  })
  .strict();
export const pixcodeMessageRemovedEventPayloadSchema = z
  .object({
    messageId: nonEmptyString,
    reason: z.string().optional(),
  })
  .strict();
export const pixcodeMessagePartDeltaEventPayloadSchema = z
  .object({
    messageId: nonEmptyString,
    partId: nonEmptyString,
    field: z.enum(["text", "reasoning", "input", "output"]).optional(),
    delta: z.string(),
  })
  .strict();
export const pixcodeMessagePartUpsertedEventPayloadSchema = z
  .object({
    part: pixcodeMessagePartSchema,
  })
  .strict();
export const pixcodeMessagePartRemovedEventPayloadSchema = z
  .object({
    messageId: nonEmptyString,
    partId: nonEmptyString,
    reason: z.string().optional(),
  })
  .strict();
const pixcodeToolCallBasePayloadSchema = z
  .object({
    toolCallId: nonEmptyString,
    toolName: z.string().optional(),
    parentToolCallId: nonEmptyString.optional(),
    source: z.enum(["subagent"]).optional(),
    agentId: nonEmptyString.optional(),
    agentType: nonEmptyString.optional(),
    // Subagent mirror will carry background attribution; strict schema missing fields will cause the entire session/event to be discarded.
    background: z.boolean().optional(),
    childSessionId: nonEmptyString.optional(),
    childToolCallId: nonEmptyString.optional(),
    description: z.string().optional(),
  })
  .strict();

export const pixcodeToolUpdatedEventPayloadSchema = z.discriminatedUnion("kind", [
  pixcodeToolCallBasePayloadSchema
    .extend({
      kind: z.literal("scheduled"),
      // Fix: CLI scheduled events already carry the corresponding message ID; missing declarations will cause strict verification to discard the entire event.
      assistantMessageId: nonEmptyString.optional(),
      toolName: nonEmptyString,
      input: z.unknown().optional(),
      inputByteLength: z.number().int().nonnegative().optional(),
      inputOmitted: z.boolean().optional(),
      inputRef: z.literal("model_stream").optional(),
      dependencies: z.array(nonEmptyString).optional(),
      parallelGroupIndex: z.number().int().nonnegative().optional(),
      canRunParallel: z.boolean().optional(),
      schedule: jsonObjectSchema.optional(),
    })
    .strict(),
  pixcodeToolCallBasePayloadSchema
    .extend({
      kind: z.literal("started"),
      startedAt: protocolInstantSchema,
    })
    .strict(),
  pixcodeToolCallBasePayloadSchema
    .extend({
      kind: z.literal("progress"),
      elapsedMs: z.number().nonnegative().optional(),
      pid: z.number().int().optional(),
      stdoutBytes: z.number().int().nonnegative().optional(),
      stderrBytes: z.number().int().nonnegative().optional(),
      outputBytes: z.number().int().nonnegative().optional(),
      outputPreview: executionOutputPreviewSchema.optional(),
      stdoutTail: z.string().optional(),
      stderrTail: z.string().optional(),
    })
    .strict(),
  pixcodeToolCallBasePayloadSchema
    .extend({
      kind: z.literal("result"),
      result: pixcodeToolResultObjectSchema,
      duration: z.number().nonnegative(),
    })
    .strict(),
  pixcodeToolCallBasePayloadSchema
    .extend({
      kind: z.literal("error"),
      error: pixcodeProtocolErrorDetailSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal("batch"),
      toolCallIds: z.array(nonEmptyString),
      successCount: z.number().int().nonnegative(),
      errorCount: z.number().int().nonnegative(),
    })
    .strict(),
  pixcodeToolCallBasePayloadSchema
    .extend({
      kind: z.literal("raw"),
      payload: jsonObjectSchema,
    })
    .strict(),
]);
export const pixcodePermissionRequestedEventPayloadSchema = z
  .object({
    requestId: nonEmptyString.optional(),
    toolCallId: nonEmptyString,
    toolName: nonEmptyString,
    riskLevel: z.enum(["low", "medium", "high", "critical"]),
    reason: z.string(),
    input: z.unknown(),
    suggestedPermissionUpdates: z.array(pixcodePermissionUpdateSchema).optional(),
    approvalMode: z.literal("user-once").optional(),
    origin: pixcodeInteractionRequestOriginSchema.optional(),
    options: z.array(pixcodePermissionOptionSchema).min(1),
    childSessionId: nonEmptyString.optional(),
    background: z.boolean().optional(),
  })
  .strict();
export const pixcodePermissionResolvedEventPayloadSchema = z
  .object({
    requestId: nonEmptyString.optional(),
    toolCallId: nonEmptyString,
    toolName: nonEmptyString.optional(),
    decision: pixcodePermissionDecisionSchema.optional(),
    reason: z.string().optional(),
    modifiedInput: z.unknown().optional(),
    inputSummary: z.unknown().optional(),
    childSessionId: nonEmptyString.optional(),
    background: z.boolean().optional(),
  })
  .strict();
export const pixcodeUserInputRequestedEventPayloadSchema = z
  .object({
    requestId: nonEmptyString,
    prompt: z.string(),
    inputType: z.enum(["text", "choice", "confirm"]).optional(),
    choices: z.array(z.string()).optional(),
  })
  .strict();
export const pixcodeUserInputResolvedEventPayloadSchema = z
  .object({
    requestId: nonEmptyString,
    value: z.unknown().optional(),
    cancelled: z.boolean().optional(),
  })
  .strict();
export const pixcodeSessionClosedEventPayloadSchema = z
  .object({
    reason: z.string().optional(),
  })
  .strict();

function pixcodeSessionEventEnvelopeFor<T extends PixCodeSessionEventType>(
  type: T,
  payload: z.ZodTypeAny,
) {
  return pixcodeEventEnvelopeSchema.extend({
    type: z.literal(type),
    payload: payload.optional(),
  });
}

export const pixcodeSessionEventSchema = z.discriminatedUnion("type", [
  pixcodeSessionEventEnvelopeFor("session.created", pixcodeSessionCreatedEventPayloadSchema),
  pixcodeSessionEventEnvelopeFor("session.resumed", pixcodeSessionResumedEventPayloadSchema),
  pixcodeSessionEventEnvelopeFor("session.updated", jsonObjectSchema),
  pixcodeSessionEventEnvelopeFor(
    "session.titleUpdated",
    pixcodeSessionTitleUpdatedEventPayloadSchema,
  ),
  pixcodeSessionEventEnvelopeFor("session.closed", pixcodeSessionClosedEventPayloadSchema),
  pixcodeSessionEventEnvelopeFor("turn.started", pixcodeTurnStartedEventPayloadSchema),
  pixcodeSessionEventEnvelopeFor("turn.steerQueued", pixcodeTurnSteerQueuedEventPayloadSchema),
  pixcodeSessionEventEnvelopeFor("turn.steerDrained", pixcodeTurnSteerDrainedEventPayloadSchema),
  pixcodeSessionEventEnvelopeFor("turn.completed", pixcodeTurnCompletedEventPayloadSchema),
  pixcodeSessionEventEnvelopeFor("turn.failed", pixcodeTurnFailedEventPayloadSchema),
  pixcodeSessionEventEnvelopeFor("message.upserted", pixcodeMessageUpsertedEventPayloadSchema),
  pixcodeSessionEventEnvelopeFor("message.removed", pixcodeMessageRemovedEventPayloadSchema),
  pixcodeSessionEventEnvelopeFor("part.started", pixcodeMessagePartUpsertedEventPayloadSchema),
  pixcodeSessionEventEnvelopeFor("part.delta", pixcodeMessagePartDeltaEventPayloadSchema),
  pixcodeSessionEventEnvelopeFor("part.upserted", pixcodeMessagePartUpsertedEventPayloadSchema),
  pixcodeSessionEventEnvelopeFor("part.removed", pixcodeMessagePartRemovedEventPayloadSchema),
  pixcodeSessionEventEnvelopeFor("model.streaming", pixcodeModelStreamingEventPayloadSchema),
  pixcodeSessionEventEnvelopeFor("tool.updated", pixcodeToolUpdatedEventPayloadSchema),
  pixcodeSessionEventEnvelopeFor(
    "permission.requested",
    pixcodePermissionRequestedEventPayloadSchema,
  ),
  pixcodeSessionEventEnvelopeFor(
    "permission.resolved",
    pixcodePermissionResolvedEventPayloadSchema,
  ),
  pixcodeSessionEventEnvelopeFor(
    "userInput.requested",
    pixcodeUserInputRequestedEventPayloadSchema,
  ),
  pixcodeSessionEventEnvelopeFor("userInput.resolved", pixcodeUserInputResolvedEventPayloadSchema),
  pixcodeSessionEventEnvelopeFor("checkpoint.created", jsonObjectSchema),
  pixcodeSessionEventEnvelopeFor("rewind.triggered", jsonObjectSchema),
  pixcodeSessionEventEnvelopeFor("streamRecovery.updated", jsonObjectSchema),
]);
export type PixCodeSessionEvent = z.infer<typeof pixcodeSessionEventSchema>;

export const pixcodeSessionEventsResultSchema = z
  .object({
    events: z.array(pixcodeSessionEventSchema),
  })
  .strict();
export const pixcodeSessionMessagesResultSchema = z
  .object({
    messages: z.array(pixcodeMessageWithPartsSchema),
  })
  .strict();
export const pixcodeStateUpdatedNotificationSchema = z
  .object({
    type: z.literal("state.updated"),
    scope: z.enum(["server", "workspace", "session"]),
    workspace: pixcodeWorkspaceRefSchema.optional(),
    sessionId: nonEmptyString.optional(),
    revision: z.number().int().nonnegative(),
    reason: z.string().optional(),
    patch: z.unknown(),
  })
  .strict();
export type PixCodeStateUpdatedNotification = z.infer<typeof pixcodeStateUpdatedNotificationSchema>;

export const pixcodeSessionSubscribeParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    deliveryKind: pixcodeDeliveryKindSchema,
    afterSeq: z.number().int().nonnegative().optional(),
    includeSnapshot: z.boolean().default(false),
  })
  .strict();
export type PixCodeSessionSubscribeParams = z.infer<typeof pixcodeSessionSubscribeParamsSchema>;

export const pixcodeSessionSubscribeResultSchema = z
  .object({
    sessionId: nonEmptyString,
    eventSeq: z.number().int().nonnegative(),
    events: z.array(pixcodeSessionEventSchema),
    snapshot: pixcodeSessionStateSnapshotSchema.optional(),
  })
  .strict();
export const pixcodeSessionListResultSchema = z
  .object({
    sessions: z.array(pixcodeSessionInfoSchema),
  })
  .strict();

const pixcodeSessionSubagentBaseSchema = z
  .object({
    childSessionId: nonEmptyString,
    agentId: nonEmptyString.optional(),
    toolCallId: nonEmptyString.optional(),
    subagentType: nonEmptyString,
    title: nonEmptyString,
    summary: z.string().optional(),
    startedAt: z.number().int().nonnegative().optional(),
    endedAt: z.number().int().nonnegative().optional(),
  })
  .strict();

export const pixcodeSessionRunningSubagentSchema = pixcodeSessionSubagentBaseSchema.extend({
  status: z.enum(["running", "waiting", "blocked"]),
});
export type PixCodeSessionRunningSubagent = z.infer<typeof pixcodeSessionRunningSubagentSchema>;

export const pixcodeSessionEndedSubagentSchema = pixcodeSessionSubagentBaseSchema.extend({
  status: z.enum(["success", "failed", "cancelled", "lost"]),
});
export type PixCodeSessionEndedSubagent = z.infer<typeof pixcodeSessionEndedSubagentSchema>;

export const pixcodeSessionSubagentsResultSchema = z
  .object({
    revision: z.number().int().nonnegative(),
    childSessionIds: z.array(nonEmptyString),
    running: z.array(pixcodeSessionRunningSubagentSchema),
    ended: z
      .object({
        total: z.number().int().nonnegative(),
        items: z.array(pixcodeSessionEndedSubagentSchema),
        nextCursor: nonEmptyString.optional(),
      })
      .strict(),
  })
  .strict();
export type PixCodeSessionSubagentsResult = z.infer<typeof pixcodeSessionSubagentsResultSchema>;
/** The value range of the server-side feature key is in the zod form in the protocol (packages/shared/src/dynamic-workflow-feature.ts). */
export const pixcodeDynamicWorkflowModeSchema = z.enum(DYNAMIC_WORKFLOW_MODES);

export const pixcodeSessionCreateParamsSchema = z
  .object({
    additionalDirectories: z.array(nonEmptyString).max(256).optional(),
    sessionId: nonEmptyString.optional(),
    workspace: pixcodeWorkspaceRefSchema,
    parentSessionId: nonEmptyString.optional(),
    mode: pixcodeSessionModeSchema.optional(),
    model: modelSelectionSchema.optional(),
    persistence: pixcodeSessionPersistenceSchema.optional(),
    thoughtLevel: nonEmptyString.optional(),
    titleGenerationEnabled: z.boolean().optional(),
    mcpServers: z.array(pixcodeProtocolMcpServerSchema).optional(),
    toolAllowlist: z.array(nonEmptyString).optional(),
    toolDenylist: z.array(nonEmptyString).optional(),
    importedHistory: pixcodeSessionImportHistorySchema.optional(),
    // The host only determines whether to register the tool according to the local service assembly/remote/end configuration, and does not read grayscale;
    // The default is not issued = no registration; grayscale and package access are verified on the actually created Host handler.
    offPeakToolEnabled: z.boolean().optional(),
    // Dynamic workflow grayscale: same as offPeakToolEnabled
    // Mode - delivered after host decision, default is not delivered = does not register the workflow tool cluster (fail-closed).
    dynamicWorkflowEnabled: z.boolean().optional(),
    // The grayscale mode is delivered with the Boolean counterpart (launch.md "On demand: activation"): `onDemand` lets the CLI put ten
    // Tool defers registration until session first `/workflow`; absent = boolean (alwaysOn) for old host pairing.
    dynamicWorkflowMode: pixcodeDynamicWorkflowModeSchema.optional(),
  })
  .strict();
export type PixCodeSessionCreateParams = z.infer<typeof pixcodeSessionCreateParamsSchema>;

export const pixcodeSessionResumeParamsSchema = z
  .object({
    additionalDirectories: z.array(nonEmptyString).max(256).optional(),
    sessionId: nonEmptyString,
    workspace: pixcodeWorkspaceRefSchema.optional(),
    // When the old session does not have a runtime/model_selection entry, the migration hint is provided by the index metadata of the same task.
    thoughtLevel: nonEmptyString.optional(),
    mcpServers: z.array(pixcodeProtocolMcpServerSchema).optional(),
    // The tool surface constraints of create must be followed when rebuilding the runtime during cold recovery (otherwise allow/deny will be bypassed, especially CUA sessions).
    toolAllowlist: z.array(nonEmptyString).optional(),
    toolDenylist: z.array(nonEmptyString).optional(),
    // The same semantics as create; resume without it will cause cold recovery to lose the Off-Peak tool surface.
    offPeakToolEnabled: z.boolean().optional(),
    // The same semantics as create; not using resume will cause the cold recovery to lose the workflow tool cluster.
    dynamicWorkflowEnabled: z.boolean().optional(),
    dynamicWorkflowMode: pixcodeDynamicWorkflowModeSchema.optional(),
  })
  .strict();
export type PixCodeSessionResumeParams = z.infer<typeof pixcodeSessionResumeParamsSchema>;

export const pixcodeSessionListParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema.optional(),
    sessionIds: z.array(nonEmptyString).min(1).max(64).optional(),
    limit: z.number().int().positive().optional(),
  })
  .strict();
export type PixCodeSessionListParams = z.infer<typeof pixcodeSessionListParamsSchema>;

export const pixcodeSessionSubagentsParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    endedCursor: nonEmptyString.optional(),
    endedLimit: z.number().int().positive().max(100).default(20),
  })
  .strict();
export type PixCodeSessionSubagentsParams = z.infer<typeof pixcodeSessionSubagentsParamsSchema>;

export const pixcodeUsageStatsParamsSchema = z
  .object({
    range: z.enum(APP_USAGE_RANGES),
    timeZone: z.string().optional(),
  })
  .strict();
export const pixcodeUsageStatsResultSchema = appUsageSnapshotSchema;
export const pixcodeTaskTokenUsageParamsSchema = z
  .object({
    sessionId: nonEmptyString,
  })
  .strict();
export const pixcodeTaskTokenUsageResultSchema = z
  .object({
    sessionId: nonEmptyString,
    totalTokens: z.number().int().nonnegative(),
    inputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    reasoningTokens: z.number().int().nonnegative(),
    cacheCreationTokens: z.number().int().nonnegative(),
    cacheReadTokens: z.number().int().nonnegative(),
    modelRequestCount: z.number().int().nonnegative(),
    modelErrorCount: z.number().int().nonnegative(),
    inputBaselineBySource: z.record(z.string(), z.number().int().nonnegative()),
  })
  .strict();
export type PixCodeTaskTokenUsageResult = z.infer<typeof pixcodeTaskTokenUsageResultSchema>;

export const pixcodeSessionReadParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    deliveryKind: pixcodeDeliveryKindSchema.optional(),
    messageLimit: z.number().int().positive().optional(),
    afterSeq: z.number().int().nonnegative().optional(),
    // "index": only used by task index resync, returns a snapshot of the same structure with the tool/reasoning/data URL stripped of the large payload.
    // Result disables writing back UI state; default is equivalent to "full".
    contentProfile: z.enum(["full", "index"]).optional(),
  })
  .strict();
export type PixCodeSessionReadParams = z.infer<typeof pixcodeSessionReadParamsSchema>;

export const pixcodeSessionMessagesParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    afterMessageId: nonEmptyString.optional(),
    limit: z.number().int().positive().optional(),
    // By default, the most recent history window is retained; forward paging starts from the earliest message after the cursor.
    direction: z.enum(["forward", "backward"]).optional(),
  })
  .strict();
export type PixCodeSessionMessagesParams = z.infer<typeof pixcodeSessionMessagesParamsSchema>;

export const pixcodeSessionEventsParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    afterSeq: z.number().int().nonnegative().optional(),
    limit: z.number().int().positive().optional(),
  })
  .strict();
export type PixCodeSessionEventsParams = z.infer<typeof pixcodeSessionEventsParamsSchema>;

export const pixcodeSessionRuntimePreferencesScopeSchema = z.enum([
  "runtime-materialization",
  "user-execution",
]);
export type PixCodeSessionRuntimePreferencesScope = z.infer<
  typeof pixcodeSessionRuntimePreferencesScopeSchema
>;

// subagents/readRuntimeConfig returns a full snapshot of the Host that has been parsed or an explicit built-in fallback without passing Markdown.
export {
  subagentRuntimeConfigSchema,
  type SubagentRuntimeConfig,
} from "../subagent-runtime-config.js";
export const pixcodeSubagentsReadRuntimeConfigParamsSchema = z
  .object({ sessionId: nonEmptyString, workspace: pixcodeWorkspaceRefSchema.optional() })
  .strict();

// session/readReplyLanguage: The CLI reads the Agent reply language setting when collecting input attachments (docs/i18n/agent-reply-language.md).
// Host replies synchronously from memory; Hosts (remote, Web) that do not have this setting or do not support this setting answer null. The value is Host level, without workspace.
export const PIXCODE_REPLY_LANGUAGE_REQUEST_TIMEOUT_MS = 2_000;
export const pixcodeSessionReadReplyLanguageParamsSchema = z
  .object({ sessionId: nonEmptyString })
  .strict();
export const pixcodeSessionReadReplyLanguageResultSchema = z
  .object({ language: replyLanguageSchema.nullable() })
  .strict();

export const PIXCODE_SESSION_RUNTIME_PREFERENCES_REQUEST_TIMEOUT_MS = 15_000;

export const pixcodeSessionRequestRuntimePreferencesParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    scope: pixcodeSessionRuntimePreferencesScopeSchema,
    workspace: pixcodeWorkspaceRefSchema.optional(),
    // The CLI gives the directory origin according to the persistence parent chain; the target sessionId still retains child identity.
    directorySessionId: nonEmptyString.optional(),
  })
  .strict();
export type PixCodeSessionRequestRuntimePreferencesParams = z.infer<
  typeof pixcodeSessionRequestRuntimePreferencesParamsSchema
>;

export const DEFAULT_PIXCODE_MODEL_CONTEXT_BUDGET_STRATEGY = "preflight-v1" as const;

// 3.12.2: legacy is only compatible with old protocols; runtime will always be normalized to the above shared default policy.
export const pixcodeModelContextBudgetStrategySchema = z.enum(["legacy", "preflight-v1"]);
export type PixCodeModelContextBudgetStrategy = z.infer<
  typeof pixcodeModelContextBudgetStrategySchema
>;

export const pixcodeSessionRuntimePreferencesResultSchema = z
  .object({
    additionalDirectories: z.array(nonEmptyString).max(256).optional(),
    nativeSearchEnhancementsEnabled: z.boolean(),
    toolSearchMode: appToolSearchModeSchema.default("off"),
    // The old Host is shut down in its absence; the CLI is only read when the runtime is created or cold restored.
    totalTokensReminderEnabled: z.boolean().default(false),
    // Whether the Agent always runs in the background; if the old Host is absent, it will be enabled by product default. The CLI only reads when creating or cold restoring a runtime.
    agentAlwaysBackgroundEnabled: z.boolean().default(true),
    subagentRuntimeConfigEnabled: z.boolean().optional(),
    // App control tools are not registered in the absence of the old Host; only the Host assembly capabilities are declared.
    appControlEnabled: z.boolean().optional(),
    memoryEnabled: z.boolean().default(false),
    askUserQuestionAutoResolutionEnabled: z.boolean().default(true),
    integratedTerminalShell: integratedTerminalShellSelectionSchema.optional(),
    // Compatible with older Hosts: Use the current default policy at protocol parsing boundaries when fields are missing.
    modelContextBudgetStrategy: pixcodeModelContextBudgetStrategySchema.default(
      DEFAULT_PIXCODE_MODEL_CONTEXT_BUDGET_STRATEGY,
    ),
  })
  .strict();
export type PixCodeSessionRuntimePreferencesResult = z.infer<
  typeof pixcodeSessionRuntimePreferencesResultSchema
>;

/**
 * App only reads the collected IAB visible status before submitting the prompt. This field is only used for provider-visible
 * ambient context, does not enter the user-visible transcript; the content is bounded, and it is prohibited to carry the page body or credentials.
 */
export const pixcodeBrowserAmbientContextSchema = z
  .object({
    tabCount: z.number().int().positive().max(100),
    currentUrl: z.string().trim().min(1).max(4096).optional(),
  })
  .strict();
export type PixCodeBrowserAmbientContext = z.infer<typeof pixcodeBrowserAmbientContextSchema>;

export const pixcodeSessionSendParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    modelSelection: modelSelectionSchema.optional(),
    modelSelectionBasis: modelSelectionSchema.optional(),
    modelExecution: modelExecutionSchema.optional(),
    inputId: nonEmptyString.optional(),
    queryId: nonEmptyString.optional(),
    content: z.string(),
    attachments: z.array(jsonObjectSchema).optional(),
    browserAmbientContext: pixcodeBrowserAmbientContextSchema.optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
    expectedProviderRevision: nonEmptyString.optional(),
    automationId: nonEmptyString.optional(),
    offPeakTaskId: nonEmptyString.optional(),
    offPeakRunType: z.enum(["init", "resume"]).optional(),
    botDeliveryTarget: pixcodeAutomationBotDeliveryTargetSchema.optional(),
    toolDenylist: z.array(nonEmptyString).optional(),
  })
  .strict()
  .superRefine((payload, context) => {
    if (payload.automationId && payload.offPeakTaskId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "automationId and offPeakTaskId are mutually exclusive",
      });
    }
    if (payload.offPeakRunType && !payload.offPeakTaskId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "offPeakRunType requires offPeakTaskId",
        path: ["offPeakRunType"],
      });
    }
    if (payload.modelExecution && !payload.modelSelection) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "modelExecution requires modelSelection",
        path: ["modelExecution"],
      });
    }
  });
export const pixcodeSessionSendResultSchema = z
  .object({
    sessionId: nonEmptyString,
    accepted: z.literal(true),
    stateRevision: z.number().int().nonnegative(),
  })
  .strict();
export type PixCodeSessionSendResult = z.infer<typeof pixcodeSessionSendResultSchema>;

export const pixcodeSessionHistoryTargetSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("turn"),
      turnIndex: z.number().int().nonnegative(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("message"),
      messageId: nonEmptyString,
    })
    .strict(),
  z
    .object({
      kind: z.literal("checkpoint"),
      checkpointId: nonEmptyString,
    })
    .strict(),
  z
    .object({
      kind: z.literal("latestCheckpoint"),
    })
    .strict(),
]);
export type PixCodeSessionHistoryTarget = z.infer<typeof pixcodeSessionHistoryTargetSchema>;

export const pixcodeSessionForkParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    target: pixcodeSessionHistoryTargetSchema.default({
      kind: "latestCheckpoint",
    }),
    expectedRevision: z.number().int().nonnegative().optional(),
  })
  .strict();
export type PixCodeSessionForkParams = z.infer<typeof pixcodeSessionForkParamsSchema>;

export const pixcodeSessionForkResultSchema = z
  .object({
    forkedSessionId: nonEmptyString,
    parentSessionId: nonEmptyString.optional(),
    targetMessageId: nonEmptyString.optional(),
    targetCheckpointId: nonEmptyString.optional(),
    response: z.string(),
    snapshot: pixcodeSessionStateSnapshotSchema,
  })
  .strict();
export type PixCodeSessionForkResult = z.infer<typeof pixcodeSessionForkResultSchema>;

export const pixcodeSessionCompactParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    inputId: nonEmptyString.optional(),
    instructions: z.string().optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
  })
  .strict();
export type PixCodeSessionCompactParams = z.infer<typeof pixcodeSessionCompactParamsSchema>;

export const pixcodeSessionCompactResultSchema = z
  .object({
    response: z.string(),
    snapshot: pixcodeSessionStateSnapshotSchema,
    compact: z
      .object({
        state: z.enum(["accepted", "already_running"]),
        inputId: nonEmptyString.optional(),
        operationId: nonEmptyString.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type PixCodeSessionCompactResult = z.infer<typeof pixcodeSessionCompactResultSchema>;

export const pixcodeSessionGoalActionSchema = z.enum([
  "show",
  "set",
  "replace",
  "pause",
  "resume",
  "clear",
]);
export type PixCodeSessionGoalAction = z.infer<typeof pixcodeSessionGoalActionSchema>;

export const pixcodeSessionGoalParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    inputId: nonEmptyString.optional(),
    action: pixcodeSessionGoalActionSchema,
    objective: z.string().optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
  })
  .strict();
export type PixCodeSessionGoalParams = z.infer<typeof pixcodeSessionGoalParamsSchema>;

export const pixcodeSessionGoalResultSchema = z
  .object({
    response: z.string(),
    snapshot: pixcodeSessionStateSnapshotSchema,
    startedTurn: z.boolean().optional(),
  })
  .strict();
export type PixCodeSessionGoalResult = z.infer<typeof pixcodeSessionGoalResultSchema>;

export const pixcodeSessionStopParamsSchema = z
  .object({
    sessionId: nonEmptyString,
  })
  .strict();
const pixcodeBackgroundTaskInfoStatusSchema = z.enum([
  "running",
  "completed",
  "failed",
  "timed_out",
  "cancelled",
  "spawn_error",
  "lost",
]);

export const pixcodeBackgroundTaskInfoSchema = z
  .object({
    taskId: nonEmptyString,
    toolCallId: nonEmptyString.optional(),
    toolName: nonEmptyString.optional(),
    taskKind: z.enum(["bash", "subagent"]).optional(),
    blocked: z.boolean().optional(),
    blockedReason: z.string().optional(),
    cancellable: z.boolean().optional(),
    cancelRequestedAt: protocolInstantSchema.optional(),
    command: z.string().optional(),
    description: z.string().optional(),
    status: pixcodeBackgroundTaskInfoStatusSchema,
    pid: z.number().int().positive().optional(),
    startedAt: protocolInstantSchema.optional(),
    completedAt: protocolInstantSchema.optional(),
    outputPath: z.string().optional(),
    stderrPersistedOutputPath: z.string().optional(),
    stdoutPersistedOutputPath: z.string().optional(),
    outputBytes: z.number().int().nonnegative().optional(),
    outputTruncated: z.boolean().optional(),
    outputTail: z.string().optional(),
    stderrBytes: z.number().int().nonnegative().optional(),
    stderrTail: z.string().optional(),
    stdoutBytes: z.number().int().nonnegative().optional(),
    stdoutTail: z.string().optional(),
    terminalId: nonEmptyString.optional(),
  })
  .strict();
export const pixcodeSessionCancelBackgroundTaskParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    taskId: nonEmptyString,
  })
  .strict();
export type PixCodeSessionCancelBackgroundTaskParams = z.infer<
  typeof pixcodeSessionCancelBackgroundTaskParamsSchema
>;

export const pixcodeSessionCancelBackgroundTaskResultSchema = z
  .object({
    cancelled: z.boolean(),
    reason: z.string().optional(),
    snapshot: pixcodeBackgroundTaskInfoSchema.optional(),
    status: pixcodeBackgroundTaskInfoStatusSchema,
    taskId: nonEmptyString,
  })
  .strict();
export type PixCodeSessionCancelBackgroundTaskResult = z.infer<
  typeof pixcodeSessionCancelBackgroundTaskResultSchema
>;

export const pixcodeSessionSetModelParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    model: modelSelectionSchema,
    expectedRevision: z.number().int().nonnegative().optional(),
    persistAsWorkspaceLastUsed: z.boolean().default(true),
  })
  .strict();
export type PixCodeSessionSetModelParams = z.infer<typeof pixcodeSessionSetModelParamsSchema>;

export const pixcodeSessionSetThoughtLevelParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    thoughtLevel: nonEmptyString.optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
    persistAsWorkspaceLastUsed: z.boolean().default(true),
  })
  .strict();
export type PixCodeSessionSetThoughtLevelParams = z.infer<
  typeof pixcodeSessionSetThoughtLevelParamsSchema
>;

export const pixcodeSessionSetModeParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    mode: pixcodeSessionModeSchema,
    expectedRevision: z.number().int().nonnegative().optional(),
  })
  .strict();
export type PixCodeSessionSetModeParams = z.infer<typeof pixcodeSessionSetModeParamsSchema>;

export const pixcodeSessionCloseParamsSchema = z
  .object({
    sessionId: nonEmptyString,
    expectedPersistence: pixcodeSessionPersistenceSchema.optional(),
  })
  .strict();
export type PixCodeSessionCloseParams = z.infer<typeof pixcodeSessionCloseParamsSchema>;
export const pixcodeSessionCloseResultSchema = z
  .object({
    closed: z.boolean().optional(),
  })
  .strict();
export type PixCodeSessionCloseResult = z.infer<typeof pixcodeSessionCloseResultSchema>;
/**
 * Uninstall all resident sessions where cwd is located in directory; none will be uninstalled when any session is busy (docs/git/worktree.md §8.3).
 * Provided with the worktreeCwd capability.
 */
export const pixcodeSessionReleaseUnderDirectoryParamsSchema = z
  .object({ directory: nonEmptyString })
  .strict();
export type PixCodeSessionReleaseUnderDirectoryParams = z.infer<
  typeof pixcodeSessionReleaseUnderDirectoryParamsSchema
>;
export const pixcodeSessionReleaseUnderDirectoryResultSchema = z
  .object({ released: z.array(nonEmptyString), busy: z.array(nonEmptyString) })
  .strict();
export type PixCodeSessionReleaseUnderDirectoryResult = z.infer<
  typeof pixcodeSessionReleaseUnderDirectoryResultSchema
>;
export const pixcodeWorkspaceReadPresentationParamsSchema = z
  .object({ workspace: pixcodeWorkspaceRefSchema })
  .strict();
export const pixcodeWorkspacePresentationSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    mode: pixcodeSessionModeSchema,
    slashCommands: z.array(pixcodeSlashCommandSchema),
  })
  .strict();
export type PixCodeWorkspacePresentation = z.infer<typeof pixcodeWorkspacePresentationSchema>;
const workspaceHookSha256DigestSchema = z.string().regex(/^[a-f0-9]{64}$/u);
export const pixcodeWorkspaceHookTrustGrantParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    bundleDigest: workspaceHookSha256DigestSchema,
    hookDeclarationDigest: workspaceHookSha256DigestSchema,
  })
  .strict();
export type PixCodeWorkspaceHookTrustGrantParams = z.infer<
  typeof pixcodeWorkspaceHookTrustGrantParamsSchema
>;
export const pixcodeWorkspaceHookTrustGrantReasonCodeSchema = z.enum([
  "workspace_hooks_blocked_by_policy",
  "workspace_hooks_bundle_changed",
  "workspace_hooks_snapshot_mismatch",
  "workspace_hooks_policy_requires_pretrust",
  "workspace_hooks_trust_store_corrupt",
  "workspace_hooks_config_unreadable",
  // The entry script does not exist or cannot be read, and has no auditable content (docs/specs/workspace-hook-trust.md D24).
  "workspace_hook_script_unavailable",
]);
export type PixCodeWorkspaceHookTrustGrantReasonCode = z.infer<
  typeof pixcodeWorkspaceHookTrustGrantReasonCodeSchema
>;
export const pixcodeWorkspaceHookTrustGrantResultSchema = z
  .object({
    accepted: z.boolean(),
    reasonCode: pixcodeWorkspaceHookTrustGrantReasonCodeSchema.optional(),
  })
  .strict();
export type PixCodeWorkspaceHookTrustGrantResult = z.infer<
  typeof pixcodeWorkspaceHookTrustGrantResultSchema
>;
const pixcodeWorkspaceModelToolCallSchema = z
  .object({
    id: nonEmptyString,
    name: nonEmptyString,
    input: z.unknown(),
  })
  .strict();
const pixcodeWorkspaceModelMessageSchema = z.discriminatedUnion("role", [
  z.object({ role: z.literal("system"), content: z.string() }).strict(),
  z.object({ role: z.literal("user"), content: z.string() }).strict(),
  z
    .object({
      role: z.literal("assistant"),
      content: z.string(),
      toolCalls: z.array(pixcodeWorkspaceModelToolCallSchema).optional(),
    })
    .strict(),
  z
    .object({
      role: z.literal("tool"),
      content: z.string(),
      toolCallId: nonEmptyString,
      toolName: nonEmptyString,
      isError: z.boolean().optional(),
    })
    .strict(),
]);
const pixcodeWorkspaceModelToolSchema = z
  .object({
    name: nonEmptyString,
    description: z.string().optional(),
    inputSchema: z.record(z.string(), z.unknown()),
  })
  .strict();

export const pixcodeWorkspaceGenerateTextParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    selection: modelSelectionSchema,
    prompt: nonEmptyString.optional(),
    messages: z.array(pixcodeWorkspaceModelMessageSchema).min(1).optional(),
    tools: z.array(pixcodeWorkspaceModelToolSchema).optional(),
    querySource: nonEmptyString,
    maxOutputTokens: z.number().int().positive().optional(),
    operationId: nonEmptyString.optional(),
  })
  .strict()
  .refine((value) => value.prompt !== undefined || value.messages !== undefined, {
    message: "provide at least one of prompt or messages",
  });
export const pixcodeWorkspaceGenerateTextResultSchema = z
  .object({
    text: z.string(),
    selection: modelSelectionSchema,
    toolCalls: z.array(pixcodeWorkspaceModelToolCallSchema).optional(),
    // Optional for compatibility with legacy app-servers that are still running; the new CLI always returns a structured end reason.
    finishReason: z.string().optional(),
    usage: z
      .object({
        inputTokens: z.number().nonnegative().optional(),
        outputTokens: z.number().nonnegative().optional(),
        totalTokens: z.number().nonnegative().optional(),
        cacheReadTokens: z.number().nonnegative().optional(),
        cacheWriteTokens: z.number().nonnegative().optional(),
        reasoningTokens: z.number().nonnegative().optional(),
        serverToolUse: z
          .object({
            webSearchRequests: z.number().nonnegative().optional(),
            webFetchRequests: z.number().nonnegative().optional(),
          })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type PixCodeWorkspaceGenerateTextParams = z.infer<
  typeof pixcodeWorkspaceGenerateTextParamsSchema
>;
export type PixCodeWorkspaceModelMessage = z.infer<typeof pixcodeWorkspaceModelMessageSchema>;
export type PixCodeWorkspaceModelTool = z.infer<typeof pixcodeWorkspaceModelToolSchema>;
export type PixCodeWorkspaceGenerateTextResult = z.infer<
  typeof pixcodeWorkspaceGenerateTextResultSchema
>;
export const pixcodeWorkspaceCancelGenerateTextParamsSchema = z
  .object({ operationId: nonEmptyString })
  .strict();
export const pixcodeWorkspaceCancelGenerateTextResultSchema = z
  .object({ operationId: nonEmptyString, cancelled: z.boolean() })
  .strict();

export const pixcodeProviderTestModelConnectivityParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    selection: modelSelectionSchema,
  })
  .strict();
export const pixcodeProviderTestModelConnectivityResultSchema = z
  .object({ success: z.literal(true) })
  .strict();
export type PixCodeProviderTestModelConnectivityParams = z.infer<
  typeof pixcodeProviderTestModelConnectivityParamsSchema
>;
export type PixCodeProviderTestModelConnectivityResult = z.infer<
  typeof pixcodeProviderTestModelConnectivityResultSchema
>;

export const pixcodeProviderUpdateAccountConfigParamsSchema = z
  .object({
    revision: nonEmptyString,
    basedOnPixCodeBuiltinRevision: nonEmptyString,
    // Field verification of Provider Config is handled by @pixcode/provider; the protocol layer only constrains transmittable envelopes.
    providers: z.record(z.string(), z.unknown()),
    // The account status and Overlay must be passed together, otherwise the Worker will lose execution access control for non-current packages.
    states: z.record(
      z.string(),
      z
        .object({
          availability: z.enum(["available", "pending", "unavailable", "unknown"]),
          entitled: z.boolean(),
          unavailableReason: accountProviderUnavailableReasonSchema.optional(),
          current: z.boolean().optional(),
          connectionKey: z.string().optional(),
          effectiveAt: z.number().finite().optional(),
        })
        .strict(),
    ),
  })
  .strict();
export const pixcodeProviderUpdateAccountConfigResultSchema = z
  .object({
    // Receiving the account result does not mean that the package Built-in has arrived; the application version can only read the Registry snapshot.
    receivedRevision: nonEmptyString,
    providerCount: z.number().int().nonnegative(),
    status: z.enum(["received", "unchanged"]),
  })
  .strict();
export type PixCodeProviderUpdateAccountConfigResult = z.infer<
  typeof pixcodeProviderUpdateAccountConfigResultSchema
>;
/** Worker rebuilds the in-process Provider Registry from the official Config Store of the owning Environment. */
export const pixcodeProviderRefreshRegistryParamsSchema = z
  .object({
    reason: nonEmptyString,
  })
  .strict();
export const pixcodeProviderRefreshRegistryResultSchema = z
  .object({
    refreshed: z.literal(true),
  })
  .strict();
export type PixCodeProviderRefreshRegistryParams = z.infer<
  typeof pixcodeProviderRefreshRegistryParamsSchema
>;
export type PixCodeProviderRefreshRegistryResult = z.infer<
  typeof pixcodeProviderRefreshRegistryResultSchema
>;
export const pixcodeInteractionPreferencesSchema = z
  .object({
    askUserQuestionAutoResolutionEnabled: z.boolean(),
  })
  .strict();
export type PixCodeInteractionPreferences = z.infer<typeof pixcodeInteractionPreferencesSchema>;

export const pixcodeWorkspaceUpdateInteractionPreferencesParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    preferences: pixcodeInteractionPreferencesSchema,
  })
  .strict();
export type PixCodeWorkspaceUpdateInteractionPreferencesParams = z.infer<
  typeof pixcodeWorkspaceUpdateInteractionPreferencesParamsSchema
>;

export const pixcodeWorkspaceUpdateInteractionPreferencesResultSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    askUserQuestionAutoResolutionEnabled: z.boolean(),
    snoozedInteractionCount: z.number().int().nonnegative(),
  })
  .strict();
export type PixCodeWorkspaceUpdateInteractionPreferencesResult = z.infer<
  typeof pixcodeWorkspaceUpdateInteractionPreferencesResultSchema
>;

export const pixcodeModelIoPreferencesSchema = z
  .object({
    fullRetentionEnabled: z.boolean(),
  })
  .strict();
export type PixCodeModelIoPreferences = z.infer<typeof pixcodeModelIoPreferencesSchema>;

export const pixcodeWorkspaceUpdateModelIoPreferencesParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    preferences: pixcodeModelIoPreferencesSchema,
  })
  .strict();
export type PixCodeWorkspaceUpdateModelIoPreferencesParams = z.infer<
  typeof pixcodeWorkspaceUpdateModelIoPreferencesParamsSchema
>;

export const pixcodeWorkspaceUpdateModelIoPreferencesResultSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    fullRetentionEnabled: z.boolean(),
    updatedSessionCount: z.number().int().nonnegative(),
  })
  .strict();
export type PixCodeWorkspaceUpdateModelIoPreferencesResult = z.infer<
  typeof pixcodeWorkspaceUpdateModelIoPreferencesResultSchema
>;

export const pixcodeWorkspaceUpdateOffPeakToolPolicyParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    enabled: z.boolean(),
  })
  .strict();
export type PixCodeWorkspaceUpdateOffPeakToolPolicyParams = z.infer<
  typeof pixcodeWorkspaceUpdateOffPeakToolPolicyParamsSchema
>;

export const pixcodeWorkspaceUpdateOffPeakToolPolicyResultSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    enabled: z.boolean(),
  })
  .strict();
export type PixCodeWorkspaceUpdateOffPeakToolPolicyResult = z.infer<
  typeof pixcodeWorkspaceUpdateOffPeakToolPolicyResultSchema
>;

// Dynamic workflow grayscale access control: workspace-level facts,
// Same host→CLI synchronization mode as Off-Peak; old CLI method-not-found→host downgrade ignored.
export const pixcodeWorkspaceUpdateDynamicWorkflowPolicyParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    enabled: z.boolean(),
    // launch.md "On demand: activation": mode goes with Boolean; in its absence, the CLI behaves as Boolean (alwaysOn).
    mode: pixcodeDynamicWorkflowModeSchema.optional(),
  })
  .strict();
export type PixCodeWorkspaceUpdateDynamicWorkflowPolicyParams = z.infer<
  typeof pixcodeWorkspaceUpdateDynamicWorkflowPolicyParamsSchema
>;

export const pixcodeWorkspaceUpdateDynamicWorkflowPolicyResultSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    enabled: z.boolean(),
  })
  .strict();
export type PixCodeWorkspaceUpdateDynamicWorkflowPolicyResult = z.infer<
  typeof pixcodeWorkspaceUpdateDynamicWorkflowPolicyResultSchema
>;

export const pixcodePermissionRequestParamsSchema = z
  .object({
    requestId: nonEmptyString,
    sessionId: nonEmptyString,
    turnId: nonEmptyString.optional(),
    toolCallId: nonEmptyString,
    toolName: nonEmptyString,
    reason: z.string(),
    riskLevel: z.enum(["low", "medium", "high", "critical"]),
    input: z.unknown(),
    origin: pixcodeInteractionRequestOriginSchema.optional(),
    options: z.array(pixcodePermissionOptionSchema).min(1),
  })
  .strict();
export type PixCodePermissionRequestParams = z.infer<typeof pixcodePermissionRequestParamsSchema>;

/** The Agent requests the app to enumerate the browser backends that are reachable by the current workspace/session and have completed the handshake. */
export const pixcodeBrowserListParamsSchema = z
  .object({
    requestId: nonEmptyString,
    sessionId: nonEmptyString,
    turnId: nonEmptyString.optional(),
    workspaceKey: nonEmptyString,
    workspacePath: nonEmptyString,
    workspaceIdentity: nonEmptyString.optional(),
    remoteSessionId: nonEmptyString.optional(),
    clientMode: browserClientModeSchema,
    sessionContext: browserSessionContextKindSchema,
  })
  .strict();
export type PixCodeBrowserListParams = z.infer<typeof pixcodeBrowserListParamsSchema>;

export const pixcodeBrowserListResultSchema = browserBackendListResultSchema;
export type PixCodeBrowserListResult = z.infer<typeof pixcodeBrowserListResultSchema>;

/** Agent sends a browser-use command to the app for execution. */
export const pixcodeBrowserExecuteParamsSchema = z
  .object({
    controlScopeId: nonEmptyString.optional(),
    requestId: nonEmptyString,
    sessionId: nonEmptyString,
    turnId: nonEmptyString.optional(),
    browserId: nonEmptyString.optional(),
    browserGeneration: z.number().int().nonnegative().optional(),
    workspaceKey: nonEmptyString.optional(),
    workspacePath: nonEmptyString.optional(),
    workspaceIdentity: nonEmptyString.optional(),
    remoteSessionId: nonEmptyString.optional(),
    clientMode: browserClientModeSchema.optional(),
    sessionContext: browserSessionContextKindSchema.optional(),
    command: browserCommandSchema,
  })
  .strict();
export type PixCodeBrowserExecuteParams = z.infer<typeof pixcodeBrowserExecuteParamsSchema>;

// browser command result is the same origin protocol result of app/agent; where duplicate_request_id is used for real maintenance
// The boundary of the pending/running life cycle rejects correlation key conflicts and cannot rely on the upstream UUID probability guarantee.
export const pixcodeBrowserExecuteResultSchema = browserCommandResultSchema;
export type PixCodeBrowserExecuteResult = z.infer<typeof pixcodeBrowserExecuteResultSchema>;

export const pixcodeUserInputOptionSchema = z
  .object({
    value: nonEmptyString,
    label: nonEmptyString,
    description: z.string().optional(),
    preview: z.string().optional(),
  })
  .strict();
export const pixcodeUserInputQuestionSchema = z
  .object({
    question: nonEmptyString,
    header: nonEmptyString,
    options: z.array(pixcodeUserInputOptionSchema).min(1),
    multiSelect: z.boolean().optional(),
  })
  .strict();
export type PixCodeUserInputQuestion = z.infer<typeof pixcodeUserInputQuestionSchema>;

export const pixcodeUserInputRequestParamsSchema = z
  .object({
    requestId: nonEmptyString,
    sessionId: nonEmptyString,
    turnId: nonEmptyString.optional(),
    toolCallId: nonEmptyString.optional(),
    toolName: nonEmptyString.optional(),
    prompt: z.string().optional(),
    questions: z.array(pixcodeUserInputQuestionSchema).min(1).optional(),
    input: z.unknown().optional(),
    origin: pixcodeInteractionRequestOriginSchema.optional(),
    schema: z.unknown().optional(),
  })
  .strict();
export type PixCodeUserInputRequestParams = z.infer<typeof pixcodeUserInputRequestParamsSchema>;

export const pixcodeUserInputResponseSchema = z
  .object({
    action: z.enum(["accept", "decline", "cancel"]),
    content: jsonObjectSchema.optional(),
    reason: z.string().optional(),
  })
  .strict();
export type PixCodeUserInputResponse = z.infer<typeof pixcodeUserInputResponseSchema>;

export const pixcodeProviderRuntimeHeadersRequestReasonSchema = z.enum(requestVerificationReasons);
export const pixcodeProviderRuntimeHeadersRequestParamsSchema = z
  .object({
    requestId: nonEmptyString,
    sessionId: nonEmptyString,
    turnId: nonEmptyString.optional(),
    workspace: pixcodeWorkspaceRefSchema,
    modelSelection: modelSelectionSchema,
    providerId: nonEmptyString,
    accountAccess: pixcodeProviderAccountAccessSchema.optional(),
    expectedAccountScope: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    rejectedProjectTokenFingerprint: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    reason: pixcodeProviderRuntimeHeadersRequestReasonSchema,
  })
  .strict();
export type PixCodeProviderRuntimeHeadersRequestParams = z.infer<
  typeof pixcodeProviderRuntimeHeadersRequestParamsSchema
>;

/** Request cancellation only applies to this round of credential refresh in the same workspace/session. */
export const pixcodeProviderRuntimeHeadersCancelledSchema = z
  .object({
    requestId: nonEmptyString,
    sessionId: nonEmptyString,
    workspace: pixcodeWorkspaceRefSchema,
  })
  .strict();
export type PixCodeProviderRuntimeHeadersCancelled = z.infer<
  typeof pixcodeProviderRuntimeHeadersCancelledSchema
>;

// The standard JSON-RPC error retains compatibility with the old version of the schema and does not add fields to the strictly verified response.
export const PIXCODE_PROVIDER_CONFIG_NETWORK_ERROR = -32032;
/**
 * The host's response code when the non-interactive account authentication and certificate replacement ultimately fails with project_token_network_error / project_token_timeout;
 * The Agent incorporates this attempt into the model network_error retry budget accordingly. Other certificate replacement failures will still be responded with headersApplied:false.
 */
export const PIXCODE_PROVIDER_PROJECT_TOKEN_NETWORK_ERROR = -32033;

export const pixcodeProviderRuntimeHeadersErrorCode = {
  configNetwork: "request_verification_config_network",
  configInvalid: "request_verification_config_invalid",
} as const;

export const pixcodeProviderRuntimeHeadersResponseSchema = z.discriminatedUnion("headersApplied", [
  z
    .object({
      headersApplied: z.literal(true),
      // Merge reconnection: Success must carry the authentication material of the current request and does not rely on the old Registry being written.
      requestAuth: z
        .object({
          apiKey: nonEmptyString.optional(),
          apiKeyId: z.string().trim().min(1).optional(),
          accountScope: z
            .string()
            .regex(/^[a-f0-9]{64}$/)
            .optional(),
          headers: z.record(nonEmptyString, nonEmptyString).optional(),
        })
        .strict(),
      errorMessage: nonEmptyString.optional(),
    })
    .strict(),
  z
    .object({
      headersApplied: z.literal(false),
      errorMessage: nonEmptyString.optional(),
    })
    .strict(),
]);
export type PixCodeProviderRuntimeHeadersResponse = z.infer<
  typeof pixcodeProviderRuntimeHeadersResponseSchema
>;

// ── Official Server MCP authentication──
// The Agent process is not the user's identity authority: it reports (pluginId, mcpKey, targetOrigin) to the host, who
// Parse the current Coding Plan credentials and return the identity header of this request. The request side does not contain any secrets.
// Similar to interaction/requestProviderRuntimeHeaders: Agent initiated, host automatically responded, and zero UI.
//
// `consumer` defaults to `mcp-server` (the old version of agent does not have this field), in this case `mcpKey` must be included;
// `plugin-command` is a request initiated by the official plug-in command process through the agent endpoint. There is no MCP and no `mcpKey`.
// The host is analyzed according to "Package Optional": when there is no package, only PixCode login identity is given (Technical Solution 5.8).
export const pixcodeOfficialMcpAuthHeadersRequestParamsSchema = z
  .object({
    requestId: nonEmptyString,
    workspace: pixcodeWorkspaceRefSchema,
    pluginId: nonEmptyString,
    consumer: z.enum(OFFICIAL_AUTH_CONSUMER_KINDS).optional(),
    mcpKey: nonEmptyString.optional(),
    targetOrigin: nonEmptyString,
  })
  .strict()
  .superRefine((params, ctx) => {
    const isCommand = params.consumer === "plugin-command";
    if (isCommand && params.mcpKey !== undefined) {
      ctx.addIssue({
        code: "custom",
        message: "plugin-command must not carry mcpKey",
        path: ["mcpKey"],
      });
    }
    if (!isCommand && params.mcpKey === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "mcpKey is required for mcp-server",
        path: ["mcpKey"],
      });
    }
  });
export type PixCodeOfficialMcpAuthHeadersRequestParams = z.infer<
  typeof pixcodeOfficialMcpAuthHeadersRequestParamsSchema
>;

/**
 * The failure reason must be enumerable to prevent the caller from shunting by text; therefore the response does not contain an errorMessage.
 *
 * `official_mcp_origin_untrusted` is the rejection reason for secondary verification on the host side: `targetOrigin` is not equal to the current
 * PixCode API origin. The determination only looks at origin, `pluginId` / `mcpKey` is only used for log attribution. with "Not logged in/no credentials"
 * Only by separation can we distinguish between "rejected" and "unidentified" during investigation.
 */
export const pixcodeOfficialMcpAuthFailureReasonSchema = z.enum(
  OFFICIAL_MCP_AUTH_PORT_FAILURE_REASONS,
);

export const pixcodeOfficialMcpAuthHeadersResponseSchema = z.discriminatedUnion("ok", [
  z
    .object({
      ok: z.literal(true),
      headers: z.record(z.string(), z.string()),
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      reason: pixcodeOfficialMcpAuthFailureReasonSchema,
    })
    .strict(),
]);
export type PixCodeOfficialMcpAuthHeadersResponse = z.infer<
  typeof pixcodeOfficialMcpAuthHeadersResponseSchema
>;

// ── Plugin management (list + enable/disable) ──
// Mirrors the PluginMetadata of @pixcode/contracts, retaining only the serializable fields required by the UI.
export const pixcodePluginOptionValueSchema = z.union([z.string(), z.number(), z.boolean()]);
export type PixCodePluginOptionValue = z.infer<typeof pixcodePluginOptionValueSchema>;
export const pixcodePluginScopeSchema = z.enum(["user", "workspace"]);
export type PixCodePluginScope = z.infer<typeof pixcodePluginScopeSchema>;
export const pixcodePluginHookDetailSchema = z
  .object({
    event: nonEmptyString,
    matcher: z.string().optional(),
    type: z.enum(["command", "process"]),
    command: nonEmptyString,
    args: z.array(z.string()).optional(),
    async: z.boolean().optional(),
    shell: z.union([z.literal(true), z.string()]).optional(),
    timeout: z.number().positive().optional(),
    timeoutMs: z.number().int().positive().optional(),
    statusMessage: z.string().optional(),
    sourcePath: z.string(),
    runnable: z.boolean(),
  })
  .strict();
export const pixcodePluginUserConfigOptionSchema = z
  .object({
    default: pixcodePluginOptionValueSchema.optional(),
    description: z.string().optional(),
    required: z.boolean().optional(),
    sensitive: z.boolean().optional(),
    title: z.string().optional(),
    type: z.enum(["string", "number", "boolean", "directory", "file"]).optional(),
  })
  .strict();
export type PixCodePluginUserConfigOption = z.infer<typeof pixcodePluginUserConfigOptionSchema>;

// The component type is consistent with the grouping order shared by detail pop-ups/market details: agent/command/skill/hook/mcp.
// Note: These three schemas must be defined before pixcodePluginInfoSchema, because the components field of the latter (.strict()) refers to them.
export const pixcodePluginComponentKindSchema = z.enum([
  "agent",
  "command",
  "skill",
  "hook",
  "mcp",
]);
export type PixCodePluginComponentKind = z.infer<typeof pixcodePluginComponentKindSchema>;

export const pixcodePluginComponentItemSchema = z
  .object({
    name: nonEmptyString,
    // Description comes from component frontmatter (SKILL.md/command/agent) or manifest; omitted when missing, not forged.
    description: z.string().optional(),
  })
  .strict();
export const pixcodePluginComponentGroupSchema = z
  .object({
    kind: pixcodePluginComponentKindSchema,
    items: z.array(pixcodePluginComponentItemSchema),
  })
  .strict();
export type PixCodePluginComponentGroup = z.infer<typeof pixcodePluginComponentGroupSchema>;

export const pixcodePluginUiSurfaceSchema = z
  .object({
    pluginId: nonEmptyString,
    pluginName: nonEmptyString,
    id: nonEmptyString.max(128),
    title: z.union([nonEmptyString, z.record(z.string(), z.string())]),
    icon: z.string().optional(),
    // Runtime namespaced server name (plugin:<name>:<server>), can be used directly in mcp/uiReadResource.
    server: nonEmptyString,
    resourceUri: nonEmptyString.max(2048),
    availability: z.literal("session"),
  })
  .strict();
export type PixCodePluginUiSurface = z.infer<typeof pixcodePluginUiSurfaceSchema>;

/**
 * The trust status of directory plugins declared by project `plugins.dirs` (docs/plugins/workspace-plugin-dir-trust.md).
 * The plug-in is forcibly deactivated when pending; trusted means that the local user domain record hits the current statement summary.
 */
export const pixcodePluginWorkspaceTrustSchema = z
  .object({
    state: z.enum(["pending", "trusted"]),
    // The path of the plug-in root relative to the workspace directory (`/` separated), which is also the location key for the trust command.
    pluginRoot: nonEmptyString,
    declarationDigest: z.string().regex(/^[a-f0-9]{64}$/u),
  })
  .strict();
export type PixCodePluginWorkspaceTrust = z.infer<typeof pixcodePluginWorkspaceTrustSchema>;

export const pixcodePluginInfoSchema = z
  .object({
    id: nonEmptyString,
    name: nonEmptyString,
    description: z.string().optional(),
    version: z.string().optional(),
    enabled: z.boolean(),
    source: nonEmptyString,
    marketplace: nonEmptyString,
    // The author/homepage fallback field of the manifest (plugin.json); it is used in the details page information area when the store listing is missing.
    author: z.string().optional(),
    authorUrl: z.string().optional(),
    homepage: z.string().optional(),
    skillCount: z.number().int().nonnegative().optional(),
    skillRootCount: z.number().int().nonnegative(),
    commandRootCount: z.number().int().nonnegative(),
    // The authoritative component list (name + optional description), derived from the CLI enumeration of the plugin root directory, regardless of the enabled state.
    // The details are displayed directly on the UI, replacing the old fragile solution of "the quantity is taken from the protocol, and the name is joined on the UI side". optional Compatible with old payloads.
    components: z.array(pixcodePluginComponentGroupSchema).optional(),
    uiSurfaces: z.array(pixcodePluginUiSurfaceSchema).optional(),
    declaredMcpServerNames: z.array(z.string()).optional(),
    hostMcpServerNames: z.array(z.string()).optional(),
    mcpServerNames: z.array(z.string()),
    hookDetails: z.array(pixcodePluginHookDetailSchema).optional(),
    rootPath: z.string(),
    // The plugin's persistent data directory (CLI's PluginMetadata.dataPath, same value as ${PIXCODE_PLUGIN_DATA}).
    // The extended ctx.extension.dataPath only takes it, the App does not spell the path by itself; the old CLI defaults when it is not reported.
    dataPath: z.string().optional(),
    userConfig: z.record(z.string(), pixcodePluginUserConfigOptionSchema).optional(),
    configuredOptions: z.record(z.string(), pixcodePluginOptionValueSchema).optional(),
    // The default indicates that the package is available; missing is used to retain configuration lines that have been declared but the target Host has not yet been materialized.
    packageStatus: z.literal("missing").optional(),
    rootSource: pixcodePluginScopeSchema.optional(),
    enabledSource: pixcodePluginScopeSchema.optional(),
    optionSources: z.record(z.string(), pixcodePluginScopeSchema).optional(),
    workspaceTrust: pixcodePluginWorkspaceTrustSchema.optional(),
  })
  .strict();
export type PixCodePluginInfo = z.infer<typeof pixcodePluginInfoSchema>;

export const pixcodePluginDiagnosticSchema = z
  .object({
    code: z.string(),
    message: z.string(),
    severity: z.enum(["warning", "error"]).optional(),
    pluginId: z.string().optional(),
  })
  .strict();
export type PixCodePluginDiagnostic = z.infer<typeof pixcodePluginDiagnosticSchema>;

export const pixcodePluginsListParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    configScope: pixcodePluginScopeSchema.optional(),
  })
  .strict();
export const pixcodePluginsListResultSchema = z
  .object({
    plugins: z.array(pixcodePluginInfoSchema),
    diagnostics: z.array(pixcodePluginDiagnosticSchema),
  })
  .strict();
export type PixCodePluginsListResult = z.infer<typeof pixcodePluginsListResultSchema>;

// ──Plug-in UI panel entrance──
// Workspace-level read-only projection: the legal entry of the plug-in list `ui.surfaces[]` is enabled; the host is re-pulled after the plug-in is started and stopped.
export const pixcodePluginsListUiSurfacesParamsSchema = z
  .object({ workspace: pixcodeWorkspaceRefSchema })
  .strict();
export type PixCodePluginsListUiSurfacesParams = z.infer<
  typeof pixcodePluginsListUiSurfacesParamsSchema
>;
export const pixcodePluginsListUiSurfacesResultSchema = z
  .object({ surfaces: z.array(pixcodePluginUiSurfaceSchema) })
  .strict();
export type PixCodePluginsListUiSurfacesResult = z.infer<
  typeof pixcodePluginsListUiSurfacesResultSchema
>;

// ── Plugin dialogue reference catalog (docs/plugin-reference-mention.md)──
// Session-scoped read-only projection: with sessionId → the identity catalog frozen when the Session was created;
// Without → workspace current catalog (new draft Picker). Identity and capability fields maintained
// identifiers-only, does not carry rootPath/configuration, etc.; optional icon/displayName(I18n)/description(I18n)
// It is only for UI display and Picker search, and does not participate in identity, permissions or runtime reminders.
export const pixcodePluginReferenceCatalogEntrySchema = z
  .object({
    // Only referenceCatalogWithCategory is returned; the old entry retains its original structure.
    category: nonEmptyString.optional(),
    pluginId: nonEmptyString,
    name: nonEmptyString,
    marketplace: nonEmptyString,
    icon: z.string().optional(),
    // shop listing of display-only Localized display name projection (along with icon precedent): let Picker Can press
    // Chinese display name search/display; locale parsing and reuse shared plugin-display-name helper.
    displayName: z.string().optional(),
    displayNameI18n: z.record(z.string(), z.string()).optional(),
    // For Picker display only, does not enter capability status or model-only reminder.
    description: z.string().optional(),
    descriptionI18n: z.record(z.string(), z.string()).optional(),
    enabled: z.boolean(),
    // non-null = conflict with V1 fail closed that shares manifest name with other enabled plugins:
    // Picker is disabled and the reason is displayed, and runtime analysis is skipped by ambiguous.
    conflictingPluginIds: z.array(nonEmptyString),
    skillQualifiedNames: z.array(nonEmptyString),
    mcpServerNames: z.array(nonEmptyString),
    // Old Hosts are compatible with empty arrays when not projecting this field; only new Agents will use it for reminder live intersections.
    subagentNames: z.array(nonEmptyString).default([]),
  })
  .strict();
export type PixCodePluginReferenceCatalogEntry = z.infer<
  typeof pixcodePluginReferenceCatalogEntrySchema
>;

export const pixcodePluginsReferenceCatalogParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    // A Picker that already has a Session must bring sessionId to get the session-owned catalog;
    // When the session does not exist, the protocol error fails closed, and silent rollback of the workspace authority is prohibited.
    sessionId: nonEmptyString.optional(),
  })
  .strict();
export type PixCodePluginsReferenceCatalogParams = z.infer<
  typeof pixcodePluginsReferenceCatalogParamsSchema
>;
export const pixcodePluginsReferenceCatalogResultSchema = z
  .object({
    authority: z.enum(["session", "workspace"]),
    plugins: z.array(pixcodePluginReferenceCatalogEntrySchema),
  })
  .strict();
export type PixCodePluginsReferenceCatalogResult = z.infer<
  typeof pixcodePluginsReferenceCatalogResultSchema
>;

// ── Skill dialogue reference catalog──
// The new draft reads the current directory of the workspace; the existing Session reads the AgentRuntime first context
// Discovery results frozen on initialization. This protocol only carries Composer's read-only reference projection and does not replace Settings
// The Skill management interface does not persist runtime snapshots.
export const pixcodeSkillReferenceCatalogEntrySchema = z
  .object({
    id: nonEmptyString,
    name: nonEmptyString,
    description: z.string(),
    path: nonEmptyString,
    scope: z.enum(["workspace", "user", "plugin"]),
    enabled: z.literal(true),
    pluginName: nonEmptyString.optional(),
  })
  .strict();
export type PixCodeSkillReferenceCatalogEntry = z.infer<
  typeof pixcodeSkillReferenceCatalogEntrySchema
>;

export const pixcodeSkillsReferenceCatalogParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    // With sessionId, the resident Session in the process must be hit; unknown Session fail closed,
    // It is forbidden to fall back to the current workspace directory and leak new skills into old sessions.
    sessionId: nonEmptyString.optional(),
  })
  .strict();
export type PixCodeSkillsReferenceCatalogParams = z.infer<
  typeof pixcodeSkillsReferenceCatalogParamsSchema
>;
export const pixcodeSkillsReferenceCatalogResultSchema = z
  .object({
    authority: z.enum(["session", "workspace"]),
    skills: z.array(pixcodeSkillReferenceCatalogEntrySchema),
  })
  .strict();
export type PixCodeSkillsReferenceCatalogResult = z.infer<
  typeof pixcodeSkillsReferenceCatalogResultSchema
>;

// ── GUI hub for saved workflows──
// Five workspace-level, session-less methods, following the precedent of skills/referenceCatalog: scan every time
// `<cwd>/.pixcode/workflows/` (the snapshot will miss manually modified files when mounting). Shapes with @pixcode/contracts
// saved-workflow.ts is aligned verbatim - the dependency direction is contracts → shared, so it is declared again in a structured manner,
// Instead of import; the strict shapes on both sides are pinned to each other by the protocol tests on the bootstrap side.
export const pixcodeSavedWorkflowArgTypeSchema = z.enum(["string", "number", "boolean", "json"]);
export type PixCodeSavedWorkflowArgType = z.infer<typeof pixcodeSavedWorkflowArgTypeSchema>;
export const pixcodeSavedWorkflowArgDeclarationSchema = z
  .object({
    type: pixcodeSavedWorkflowArgTypeSchema,
    description: z.string().optional(),
    required: z.boolean().optional(),
    default: z.unknown().optional(),
  })
  .strict();
export type PixCodeSavedWorkflowArgDeclaration = z.infer<
  typeof pixcodeSavedWorkflowArgDeclarationSchema
>;
export const pixcodeSavedWorkflowArgsDeclarationSchema = z.record(
  z.string(),
  pixcodeSavedWorkflowArgDeclarationSchema,
);
export type PixCodeSavedWorkflowArgsDeclaration = z.infer<
  typeof pixcodeSavedWorkflowArgsDeclarationSchema
>;
export const pixcodeSavedWorkflowMetaSchema = z
  .object({
    description: nonEmptyString,
    whenToUse: nonEmptyString.optional(),
    args: pixcodeSavedWorkflowArgsDeclarationSchema.optional(),
  })
  .strict();
export type PixCodeSavedWorkflowMeta = z.infer<typeof pixcodeSavedWorkflowMetaSchema>;
// There are two scope files: the project file is located in `<cwd>/.pixcode/workflows/`, and the global file is located in `~/.pixcode/workflows/` of the agent machine. The scope is inferred from the directory where the file is located, and frontmatter does not have scope.
export const pixcodeSavedWorkflowScopeSchema = z.enum(["project", "global"]);
export type PixCodeSavedWorkflowScope = z.infer<typeof pixcodeSavedWorkflowScopeSchema>;
export const pixcodeSavedWorkflowEntrySchema = z
  .object({
    name: nonEmptyString,
    description: z.string(),
    whenToUse: z.string().optional(),
    args: pixcodeSavedWorkflowArgsDeclarationSchema.optional(),
    scope: pixcodeSavedWorkflowScopeSchema,
    path: nonEmptyString,
  })
  .strict();
export type PixCodeSavedWorkflowEntry = z.infer<typeof pixcodeSavedWorkflowEntrySchema>;
export const pixcodeSavedWorkflowInvalidEntrySchema = z
  .object({ path: nonEmptyString, reason: nonEmptyString })
  .strict();
export type PixCodeSavedWorkflowInvalidEntry = z.infer<
  typeof pixcodeSavedWorkflowInvalidEntrySchema
>;
/** The name is illegal / not found / frontmatter is bad / misread - corresponds literally to the four resolve failure states of the core store. */
export const pixcodeSavedWorkflowFailureReasonSchema = z.enum([
  "invalid_name",
  "not_found",
  "parse_error",
  "read_error",
]);
export type PixCodeSavedWorkflowFailureReason = z.infer<
  typeof pixcodeSavedWorkflowFailureReasonSchema
>;
const pixcodeSavedWorkflowFailureSchema = z
  .object({
    ok: z.literal(false),
    reason: pixcodeSavedWorkflowFailureReasonSchema,
    detail: z.string().optional(),
  })
  .strict();

export const pixcodeWorkflowsListParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    // The default is `project` (this project file). When giving `global`, scan the local `~/.pixcode/workflows/`; at this time, `workspace`
    // Still required, but only **vector runtime** - the protocol handler does not read the path to the global file.
    scope: pixcodeSavedWorkflowScopeSchema.optional(),
  })
  .strict();
export type PixCodeWorkflowsListParams = z.infer<typeof pixcodeWorkflowsListParamsSchema>;
export const pixcodeWorkflowsListResultSchema = z
  .object({
    workflows: z.array(pixcodeSavedWorkflowEntrySchema),
    invalid: z.array(pixcodeSavedWorkflowInvalidEntrySchema),
    // The scanned directory (local absolute path) will be returned even if the directory does not exist yet: GUI's file monitoring relies on watch.
    dir: nonEmptyString,
  })
  .strict();
export type PixCodeWorkflowsListResult = z.infer<typeof pixcodeWorkflowsListResultSchema>;

export const pixcodeWorkflowsGetParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    name: nonEmptyString,
    // By default, `project`; `global` only checks the global root of the local machine. `workspace` has the same semantics as list (global files are only used as carriers).
    scope: pixcodeSavedWorkflowScopeSchema.optional(),
  })
  .strict();
export type PixCodeWorkflowsGetParams = z.infer<typeof pixcodeWorkflowsGetParamsSchema>;
export const pixcodeWorkflowsGetResultSchema = z.union([
  z
    .object({
      ok: z.literal(true),
      name: nonEmptyString,
      path: nonEmptyString,
      scope: pixcodeSavedWorkflowScopeSchema,
      meta: pixcodeSavedWorkflowMetaSchema,
      /** The script body (byte by byte after frontmatter), that is, the one that is type checked and executed. */
      script: z.string(),
    })
    .strict(),
  pixcodeSavedWorkflowFailureSchema,
]);
export type PixCodeWorkflowsGetResult = z.infer<typeof pixcodeWorkflowsGetResultSchema>;

export const pixcodeWorkflowsUpdateMetaParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    name: nonEmptyString,
    meta: pixcodeSavedWorkflowMetaSchema,
    // By default `project`; `global` only writes the copy of the local global root. `workspace` has the same semantics as list.
    scope: pixcodeSavedWorkflowScopeSchema.optional(),
  })
  .strict();
export type PixCodeWorkflowsUpdateMetaParams = z.infer<
  typeof pixcodeWorkflowsUpdateMetaParamsSchema
>;
export const pixcodeWorkflowsUpdateMetaResultSchema = z.union([
  z.object({ ok: z.literal(true), path: nonEmptyString }).strict(),
  pixcodeSavedWorkflowFailureSchema,
]);
export type PixCodeWorkflowsUpdateMetaResult = z.infer<
  typeof pixcodeWorkflowsUpdateMetaResultSchema
>;

export const pixcodeWorkflowsDeleteParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    name: nonEmptyString,
    // The default is `project`; in `global`, press scope to select the root and delete it (roots[0] is no longer hard-coded). `workspace` has the same semantics as list.
    scope: pixcodeSavedWorkflowScopeSchema.optional(),
  })
  .strict();
export type PixCodeWorkflowsDeleteParams = z.infer<typeof pixcodeWorkflowsDeleteParamsSchema>;
export const pixcodeWorkflowsDeleteResultSchema = z.union([
  z.object({ ok: z.literal(true), path: nonEmptyString }).strict(),
  pixcodeSavedWorkflowFailureSchema,
]);
export type PixCodeWorkflowsDeleteResult = z.infer<typeof pixcodeWorkflowsDeleteResultSchema>;

export const PIXCODE_WORKFLOWS_RUNS_MAX_LIMIT = 50;
export const pixcodeWorkflowsRunsParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    /** As long as this name is run (`dwf_run.name` literal equivalent); the default is to run all of this project. */
    name: nonEmptyString.optional(),
    limit: z.number().int().min(1).max(PIXCODE_WORKFLOWS_RUNS_MAX_LIMIT),
    // Default `project`: only check the run of `dwf_run.cwd === workspacePath`. **not** filter by cwd when using `global`,
    // Get the running history of this name across all projects (the global workflow runs in any project, so the history spans cwd); the result line contains `cwd`
    // Provides GUI icon items. `workspace` has the same semantics as list (global files are only used as carriers).
    scope: pixcodeSavedWorkflowScopeSchema.optional(),
  })
  .strict();
export type PixCodeWorkflowsRunsParams = z.infer<typeof pixcodeWorkflowsRunsParamsSchema>;
// Three final state vocabulary: errored = script error, stopped = stopped (recoverable).
export const pixcodeSavedWorkflowRunStatusSchema = z.enum([
  "pending",
  "running",
  "completed",
  "errored",
  "stopped",
]);
export type PixCodeSavedWorkflowRunStatus = z.infer<typeof pixcodeSavedWorkflowRunStatusSchema>;
export const pixcodeSavedWorkflowRunStopReasonSchema = z.enum([
  "user",
  "model",
  "provider",
  "interrupted",
  "superseded",
]);
export const pixcodeSavedWorkflowRunSchema = z
  .object({
    runId: nonEmptyString,
    name: z.string().optional(),
    status: pixcodeSavedWorkflowRunStatusSchema,
    // `status === "stopped"` is only present.
    stopReason: pixcodeSavedWorkflowRunStopReasonSchema.optional(),
    createdAt: z.number(),
    updatedAt: z.number(),
    spentTokens: z.number(),
    /** Initiate its session with the CreateWorkflow tool call: these two are required to open instance details from the hub. Lao Xing is in short supply. */
    parentSessionId: z.string().optional(),
    toolCallId: z.string().optional(),
    args: z.record(z.string(), z.unknown()).optional(),
    // The actual running project directory (`dwf_run.cwd`). The `workflows/runs` of the global file is queried across cwd, and the GUI uses it to
    // Each line identifies the project; in the project file variant it is always equal to the workspacePath and can be ignored by the GUI. Lao Xing is in short supply.
    cwd: z.string().optional(),
    // The **user interface product** released in this run: the hub’s running history is
    // Draw a string of kind chips after the status word, and the "Recent Products" bar at the head of the details page takes the most recent completed run.
    // ⚠ Terminology: The artifact here is the output of the script published to the user via `artifact.*`, not the top-level return value of the script.
    // Only fields that can be drawn by chip are included (≤ 8 pieces, get the latest version of metadata); bytes and entries are read on demand through v4 query.
    // Optional, following the precedent of `cwd` above: the old CLI is not released, and one missing key is a degeneration, not an error.
    artifacts: z
      .array(
        z
          .object({
            id: nonEmptyString,
            kind: z.enum(["file", "markdown", "chart", "table", "metrics", "board"]),
            title: z.string().optional(),
            version: z.number(),
            contentType: z.string().optional(),
          })
          .strict(),
      )
      .max(8)
      .optional(),
  })
  .strict();
export type PixCodeSavedWorkflowRun = z.infer<typeof pixcodeSavedWorkflowRunSchema>;
export const pixcodeWorkflowsRunsResultSchema = z
  .object({
    runs: z.array(pixcodeSavedWorkflowRunSchema),
    /** Only present when true: there are more runs that have not entered this page (take one more judgment, not length === limit). */
    truncated: z.literal(true).optional(),
  })
  .strict();
export type PixCodeWorkflowsRunsResult = z.infer<typeof pixcodeWorkflowsRunsResultSchema>;

// workflows/move: Move the file with the same name of the local global root to the `workspace` project root. **This is the only way**: Project → The overall situation is not to move files but to summarize the model ("promoted to
// Global" Open a new session in the project and save it via SaveWorkflow), so there is no `to` parameter. Same computer and same user, rename takes priority, EXDEV
// Fall back to copy+unlink; move byte by byte without changing the content (frontmatter does not have scope); `move` does not overwrite - the target is rejected if it already exists
// (Overwriting is an action that SaveWorkflow only has through the confirmation window, invariant 7). `workspace` is both the carrier runtime and the target project.
export const pixcodeWorkflowsMoveParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    name: nonEmptyString,
  })
  .strict();
export type PixCodeWorkflowsMoveParams = z.infer<typeof pixcodeWorkflowsMoveParamsSchema>;
export const pixcodeWorkflowsMoveResultSchema = z.union([
  z
    .object({
      ok: z.literal(true),
      /** Source drop point path (global root, before moving). */
      from: nonEmptyString,
      /** Target drop point path (project root, move location). */
      to: nonEmptyString,
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      // target_exists: the target file already has the same name (move does not overwrite it); not_found: the source file does not have this name;
      // read_error / write_error: I/O failure during transfer; invalid_name: The name has not been passed a priori.
      reason: z.enum(["invalid_name", "not_found", "target_exists", "read_error", "write_error"]),
      path: z.string().optional(),
      detail: z.string().optional(),
    })
    .strict(),
]);
export type PixCodeWorkflowsMoveResult = z.infer<typeof pixcodeWorkflowsMoveResultSchema>;

// ── Saving the workflow from a run (docs/dynamic-workflow/transcript-and-notifications.md "Saving the
// run, and running it again")──
// To complete the "direct save" of the card, go this way: **Do not accept the script, only accept the runId** - the text to be written is the actual execution of this run
// Script, agent reads from journal record (`scriptText`). There are two consequences of going through the script without going through the GUI that are worth writing down:
// The revised run saves the copy that resolved it, and the old dialogue where the tool line parameters were snapshotted into a preview is still saved.
// Same bytes. Name validity, coverage, masking and type checking all reuse the same implementation of SaveWorkflow (invariant 3).
/** Another file already has a definition with the same name (shading fact); aligns verbatim with SavedWorkflowShadowing of contracts. */
export const pixcodeSavedWorkflowShadowingSchema = z.enum(["hides_global", "hidden_by_project"]);
export type PixCodeSavedWorkflowShadowing = z.infer<typeof pixcodeSavedWorkflowShadowingSchema>;

export const pixcodeWorkflowsSaveParamsSchema = z
  .object({
    // Dual use: it is both the carrier runtime and the project of this run - the journal is there, and the project root is also there.
    // Global files also carry it (different from list/get's "global-only carrier"): the script must read from this agent's journal.
    workspace: pixcodeWorkspaceRefSchema,
    runId: nonEmptyString,
    name: nonEmptyString,
    meta: pixcodeSavedWorkflowMetaSchema,
    // Default `project`.
    scope: pixcodeSavedWorkflowScopeSchema.optional(),
    // This is true only if the GUI has shown the overwrite warning to the user; the default is "reject if the target already exists" -
    // Overwriting is a user decision, not a side effect of a save (same discipline as `workflows/move` does not override).
    overwrite: z.boolean().optional(),
  })
  .strict();
export type PixCodeWorkflowsSaveParams = z.infer<typeof pixcodeWorkflowsSaveParamsSchema>;
export const pixcodeWorkflowsSaveResultSchema = z.union([
  z
    .object({
      ok: z.literal(true),
      name: nonEmptyString,
      scope: pixcodeSavedWorkflowScopeSchema,
      path: nonEmptyString,
      /** Re-evaluate at the moment of writing, and do not copy the `overwrite` in the parameter (same origin as SaveWorkflow's `overwritten`). */
      overwritten: z.boolean(),
      shadowing: pixcodeSavedWorkflowShadowingSchema.optional(),
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      // run_not_found: There is no such run in the journal; script_missing: The original script is not saved in the old record;
      // target_exists: The target already exists but the caller did not mention overwriting; compile_failed: The type check failed and not a single byte was written.
      reason: z.enum([
        "invalid_name",
        "run_not_found",
        "script_missing",
        "target_exists",
        "compile_failed",
        "write_error",
      ]),
      path: z.string().optional(),
      detail: z.string().optional(),
    })
    .strict(),
]);
export type PixCodeWorkflowsSaveResult = z.infer<typeof pixcodeWorkflowsSaveResultSchema>;

// ── Which saved workflow corresponds to one run ──
// Completing the card's "Saved" chip and "Run Again" both ask this question, and the answer is derived and not recorded on the card: Reopen
// Conversation, saving in another window, and saving in a conversation all follow the same decision. Judgment lives on the agent's side because of two facts
// (run's journal records and definitions on disk) are all there; return the parsed entry, the one that the user later deleted
// Therefore it will automatically no longer count.
/** Candidates transcribed from the conversation: the model was saved using `SaveWorkflow` and claimed this run in the input parameters. */
export const pixcodeWorkflowsForRunCandidateSchema = z
  .object({ name: nonEmptyString, scope: pixcodeSavedWorkflowScopeSchema.optional() })
  .strict();
export type PixCodeWorkflowsForRunCandidate = z.infer<typeof pixcodeWorkflowsForRunCandidateSchema>;
/** Candidate upper bound: The number of times a run is saved in a conversation is much smaller than it. */
export const PIXCODE_WORKFLOWS_FOR_RUN_MAX_CANDIDATES = 8;
export const pixcodeWorkflowsForRunParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    runId: nonEmptyString,
    candidates: z
      .array(pixcodeWorkflowsForRunCandidateSchema)
      .max(PIXCODE_WORKFLOWS_FOR_RUN_MAX_CANDIDATES)
      .optional(),
  })
  .strict();
export type PixCodeWorkflowsForRunParams = z.infer<typeof pixcodeWorkflowsForRunParamsSchema>;
export const pixcodeWorkflowsForRunResultSchema = z
  .object({
    /** Definition of hit; absence means that there is no corresponding saved workflow for this run. */
    entry: pixcodeSavedWorkflowEntrySchema.optional(),
    /** Which rule was hit (for diagnosis and testing; the UI only checks whether the entry is present). */
    match: z.enum(["candidate", "script", "name"]).optional(),
    /** The actual parameters used in this run (journal as it is) are used to pre-fill the actual parameter window in "run again". */
    runArgs: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export type PixCodeWorkflowsForRunResult = z.infer<typeof pixcodeWorkflowsForRunResultSchema>;

// Trusted plugin resolution for Prompt is recommended: the UI does not disassemble the stableId, nor does it infer installability from old directory snapshots.
export const pixcodePluginSuggestedReferenceStatusSchema = z.enum([
  "ready",
  "disabled",
  "missing",
  "conflict",
  "unavailable",
]);
export type PixCodePluginSuggestedReferenceStatus = z.infer<
  typeof pixcodePluginSuggestedReferenceStatusSchema
>;
export const pixcodePluginOperationStateSchema = z.enum([
  "checking",
  "refreshing",
  "installing",
  "enabling",
  "cancelling",
  "cancelled",
  "complete",
  "failed",
]);
export type PixCodePluginOperationState = z.infer<typeof pixcodePluginOperationStateSchema>;
export const pixcodePluginOperationProgressNotificationSchema = z
  .object({
    operationId: nonEmptyString,
    state: z.literal("refreshing"),
  })
  .strict();
export type PixCodePluginOperationProgressNotification = z.infer<
  typeof pixcodePluginOperationProgressNotificationSchema
>;
export const pixcodePluginsResolveSuggestedReferenceParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    stableId: nonEmptyString,
    operationId: nonEmptyString,
    clientMode: pixcodeDeliveryKindSchema,
    deliveryKind: pixcodeDeliveryKindSchema,
  })
  .strict();
export type PixCodePluginsResolveSuggestedReferenceParams = z.infer<
  typeof pixcodePluginsResolveSuggestedReferenceParamsSchema
>;
export const pixcodePluginsSetEnabledParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    pluginId: nonEmptyString,
    enabled: z.boolean(),
    operationId: nonEmptyString.optional(),
    scope: pixcodePluginScopeSchema.optional(),
  })
  .strict();
export const pixcodePluginsSetEnabledResultSchema = z
  .object({
    plugin: pixcodePluginInfoSchema,
    enabled: z.boolean(),
  })
  .strict();
export type PixCodePluginsSetEnabledResult = z.infer<typeof pixcodePluginsSetEnabledResultSchema>;

/** Trust or revoke a project directory plug-in; only write the user domain record of the target Host and take effect for new sessions. */
export const pixcodePluginsWorkspaceTrustParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    pluginRoot: nonEmptyString,
    declarationDigest: z.string().regex(/^[a-f0-9]{64}$/u),
    trusted: z.boolean(),
  })
  .strict();
export const pixcodePluginsWorkspaceTrustResultSchema = z
  .object({
    accepted: z.boolean(),
    reasonCode: z
      .enum(["workspace_plugin_declaration_changed", "workspace_plugin_trust_unavailable"])
      .optional(),
  })
  .strict();
export type PixCodePluginsWorkspaceTrustResult = z.infer<
  typeof pixcodePluginsWorkspaceTrustResultSchema
>;

/**
 * Extended summary of catalog entries (docs/plugins/plugin-publishing.md §4.2–4.3): Plugin-required plug-in API version ranges are the same as
 * Extend the permission level of the application. The CLI only transparently transmits and retains these two keys; the App uses isExtensionEngineCompatible to determine.
 * grants is an open string array: new files added in the future cannot cause the old app to fail to parse the whole page.
 */
export const pixcodePluginExtensionSummarySchema = z
  .object({
    engines: z.object({ pixcode: z.string().min(1) }).strict(),
    grants: z.array(z.string()),
  })
  .strict();
export type PixCodePluginExtensionSummary = z.infer<typeof pixcodePluginExtensionSummarySchema>;

// Store Listing: Display metadata carried by directory entries (display name/icon/category/author/link/hero/
// Example prompt words), all are optional, and when the UI is missing, it will be processed according to the degradation matrix (letter avatar/hidden block/omitted information line).
// i18n use `<Field>I18n` map,locale parse multiplexing shared of plugin-display-name helper.
/** The area for targeted display of the plug-in store: `cn` domestic login entrance, `global` overseas login entrance. */
export const pixcodePluginStoreRegionSchema = z.enum(["cn", "global"]);
export type PixCodePluginStoreRegion = z.infer<typeof pixcodePluginStoreRegionSchema>;

export const pixcodePluginStoreListingSchema = z
  .object({
    displayName: z.string().optional(),
    displayNameI18n: z.record(z.string(), z.string()).optional(),
    descriptionI18n: z.record(z.string(), z.string()).optional(),
    icon: z.string().optional(),
    category: z.string().optional(),
    publisherType: z.enum(["official", "community"]).optional(),
    author: z.string().optional(),
    authorUrl: z.string().optional(),
    homepage: z.string().optional(),
    privacyPolicy: z.string().optional(),
    termsOfService: z.string().optional(),
    heroImage: z.string().optional(),
    examplePrompts: z.array(z.string()).optional(),
    examplePromptsI18n: z.record(z.string(), z.array(z.string())).optional(),
    /**
     * Plug-ins that require a paid package to use: Market directory entry declaration `requiresPaidPlan: true`,
     * The UI displays tooltip icons to the right of the title. The description is "conditions of use" rather than "plug-ins are paid products"——
     * It does not participate in the installation of access control and billing, and the naming is not bound to the specific package product name.
     */
    requiresPaidPlan: z.boolean().optional(),
    /**
     * Plug-ins with extensions: Appears only when plugins/overview has includeExtensionSummary (§4.3 capability bit).
     * The listing of installed plugins comes from the latest version entry in the directory, so here is a summary of the latest version.
     */
    extensionSummary: pixcodePluginExtensionSummarySchema.optional(),
    /**
     * Visible areas declared by directory entries: `cn` domestic, `global` overseas; the default indicates that all areas are visible.
     * The CLI only transparently transmits these two values ​​(unknown values ​​are discarded when the CLI reads the directory), and the UI filters the store browsing list according to the current login area.
     */
    regions: z.array(pixcodePluginStoreRegionSchema).optional(),
  })
  .strict();
export type PixCodePluginStoreListing = z.infer<typeof pixcodePluginStoreListingSchema>;

export const pixcodePluginsResolveSuggestedReferenceResultSchema = z
  .object({
    stableId: nonEmptyString,
    status: pixcodePluginSuggestedReferenceStatusSchema,
    marketplace: nonEmptyString.optional(),
    pluginName: nonEmptyString.optional(),
    sourceTrust: z.literal("official").optional(),
    // Optional display projection of official Marketplace listing; does not participate in identity, installation or permission determination.
    icon: z.string().optional(),
    listing: pixcodePluginStoreListingSchema.optional(),
    diagnostics: z.array(pixcodePluginDiagnosticSchema),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.status !== "ready" && value.status !== "disabled" && value.status !== "missing") {
      return;
    }
    if (!value.marketplace || !value.pluginName || value.sourceTrust !== "official") {
      context.addIssue({
        code: "custom",
        message: "actionable suggested Plugin results require trusted install identity",
      });
    }
  });
export type PixCodePluginsResolveSuggestedReferenceResult = z.infer<
  typeof pixcodePluginsResolveSuggestedReferenceResultSchema
>;

export const pixcodePluginMarketplaceSummarySchema = z
  .object({
    id: nonEmptyString,
    name: nonEmptyString,
    source: jsonObjectSchema,
    description: z.string().optional(),
    lastUpdated: z.string().optional(),
    pluginCount: z.number().int().nonnegative(),
    isOfficial: z.boolean().optional(),
    // Featured curated list at the top of the directory (Featured section of the store's "Public" section).
    featured: z.array(z.string()).optional(),
    refreshFailure: z
      .object({
        code: z.string(),
        failedAt: z.string(),
        message: z.string(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type PixCodePluginMarketplaceSummary = z.infer<typeof pixcodePluginMarketplaceSummarySchema>;

export const pixcodeAvailablePluginSummarySchema = z
  .object({
    id: nonEmptyString,
    name: nonEmptyString,
    marketplace: nonEmptyString,
    description: z.string().optional(),
    version: z.string().optional(),
    installed: z.boolean(),
    componentTypes: z.array(z.string()).optional(),
    listing: pixcodePluginStoreListingSchema.optional(),
  })
  .strict();
export type PixCodeAvailablePluginSummary = z.infer<typeof pixcodeAvailablePluginSummarySchema>;

export const pixcodeInstalledPluginSummarySchema = z
  .object({
    id: nonEmptyString,
    name: nonEmptyString,
    marketplace: nonEmptyString,
    description: z.string().optional(),
    version: z.string().optional(),
    enabled: z.boolean(),
    scope: pixcodePluginScopeSchema,
    installPath: z.string().optional(),
    installedAt: z.string().optional(),
    componentTypes: z.array(z.string()).optional(),
    hookDetails: z.array(pixcodePluginHookDetailSchema).optional(),
    updateStatus: z.enum(["none", "update-available", "version-changed"]).optional(),
    latestVersion: z.string().optional(),
    listing: pixcodePluginStoreListingSchema.optional(),
  })
  .strict();
export type PixCodeInstalledPluginSummary = z.infer<typeof pixcodeInstalledPluginSummarySchema>;

export const pixcodePluginsOverviewParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    configScope: pixcodePluginScopeSchema.optional(),
    /** Require extensionSummary in store information. Only sent to the CLI that declares pluginExtensionSummary (§4.3). */
    includeExtensionSummary: z.boolean().optional(),
  })
  .strict();
export const pixcodePluginsOverviewResultSchema = z
  .object({
    marketplaces: z.array(pixcodePluginMarketplaceSummarySchema),
    availablePlugins: z.array(pixcodeAvailablePluginSummarySchema),
    installedPlugins: z.array(pixcodeInstalledPluginSummarySchema),
    restorableBuiltins: z.array(pixcodeAvailablePluginSummarySchema),
    diagnostics: z.array(pixcodePluginDiagnosticSchema),
    capability: z
      .object({
        supported: z.boolean(),
        reason: z.string().optional(),
      })
      .strict(),
  })
  .strict();
export type PixCodePluginsOverviewResult = z.infer<typeof pixcodePluginsOverviewResultSchema>;

export const pixcodePluginsMarketplaceAddParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    source: nonEmptyString,
    dryRun: z.boolean().optional(),
    operationId: nonEmptyString.optional(),
  })
  .strict();
export const pixcodePluginsMarketplaceRemoveParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    marketplace: nonEmptyString,
  })
  .strict();
export const pixcodePluginsMarketplaceUpdateParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    marketplace: nonEmptyString.optional(),
    operationId: nonEmptyString.optional(),
  })
  .strict();
export const pixcodePluginsMarketplaceMutationResultSchema = z
  .object({
    marketplace: pixcodePluginMarketplaceSummarySchema.optional(),
    marketplaces: z.array(pixcodePluginMarketplaceSummarySchema).optional(),
    diagnostics: z.array(pixcodePluginDiagnosticSchema).optional(),
  })
  .strict();
export type PixCodePluginsMarketplaceMutationResult = z.infer<
  typeof pixcodePluginsMarketplaceMutationResultSchema
>;

export const pixcodePluginsInstallParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    pluginName: nonEmptyString,
    marketplace: nonEmptyString,
    scope: pixcodePluginScopeSchema.optional(),
    dryRun: z.boolean().optional(),
    operationId: nonEmptyString.optional(),
  })
  .strict();
export const pixcodePluginsCancelOperationParamsSchema = z
  .object({
    operationId: nonEmptyString,
  })
  .strict();
export type PixCodePluginsCancelOperationParams = z.infer<
  typeof pixcodePluginsCancelOperationParamsSchema
>;

export const pixcodePluginsCancelOperationResultSchema = z
  .object({
    operationId: nonEmptyString,
    cancelled: z.boolean(),
  })
  .strict();
export type PixCodePluginsCancelOperationResult = z.infer<
  typeof pixcodePluginsCancelOperationResultSchema
>;
export const pixcodePluginsUninstallParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    pluginId: nonEmptyString.optional(),
    pluginName: nonEmptyString.optional(),
    marketplace: nonEmptyString.optional(),
    removeCache: z.boolean().optional(),
  })
  .strict();
export const pixcodePluginsInstallResultSchema = z
  .object({
    installedPlugins: z.array(pixcodeInstalledPluginSummarySchema),
    dependencyClosure: z.array(z.string()),
    diagnostics: z.array(pixcodePluginDiagnosticSchema),
  })
  .strict();
export type PixCodePluginsInstallResult = z.infer<typeof pixcodePluginsInstallResultSchema>;

export const pixcodePluginsUninstallResultSchema = z
  .object({
    removedPlugin: pixcodeInstalledPluginSummarySchema.optional(),
    diagnostics: z.array(pixcodePluginDiagnosticSchema),
  })
  .strict();
export type PixCodePluginsUninstallResult = z.infer<typeof pixcodePluginsUninstallResultSchema>;

export const pixcodePluginsUpdateParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    pluginId: nonEmptyString.optional(),
    marketplace: nonEmptyString.optional(),
  })
  .strict();
export const pixcodePluginsRestoreBuiltinParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    pluginId: nonEmptyString,
  })
  .strict();
export const pixcodePluginsRestoreBuiltinResultSchema = z
  .object({
    pluginId: nonEmptyString,
    diagnostics: z.array(pixcodePluginDiagnosticSchema),
  })
  .strict();
export type PixCodePluginsRestoreBuiltinResult = z.infer<
  typeof pixcodePluginsRestoreBuiltinResultSchema
>;

export const pixcodePluginsConfigureParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    pluginId: nonEmptyString,
    options: jsonObjectSchema,
    clearOptionKeys: z.array(nonEmptyString).optional(),
    scope: pixcodePluginScopeSchema.optional(),
    dryRun: z.boolean().optional(),
  })
  .strict();
export const pixcodePluginsConfigureResultSchema = z
  .object({
    pluginId: nonEmptyString,
    diagnostics: z.array(pixcodePluginDiagnosticSchema),
  })
  .strict();
export type PixCodePluginsConfigureResult = z.infer<typeof pixcodePluginsConfigureResultSchema>;

export const pixcodePluginsResetConfigParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    pluginId: nonEmptyString,
    scope: pixcodePluginScopeSchema.optional(),
  })
  .strict();
export type PixCodePluginsResetConfigParams = z.infer<typeof pixcodePluginsResetConfigParamsSchema>;

export const pixcodePluginsValidateParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    pluginName: nonEmptyString.optional(),
    marketplace: nonEmptyString.optional(),
    source: nonEmptyString.optional(),
  })
  .strict();
export const pixcodePluginsValidateResultSchema = z
  .object({
    ok: z.boolean(),
    diagnostics: z.array(pixcodePluginDiagnosticSchema),
    compatibility: z
      .object({
        runnable: z.array(z.string()),
        diagnosticOnly: z.array(z.string()),
        unsupported: z.array(z.string()),
      })
      .strict(),
  })
  .strict();
export type PixCodePluginsValidateResult = z.infer<typeof pixcodePluginsValidateResultSchema>;

// plugins/describe: Enumerate the component "name + description" of a single plugin on demand.
// The installed plug-in reads the local cache directory; the uninstalled candidate parses/temporarily clones the source on demand and then enumerates and cleans it.
export const pixcodePluginsDescribeParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema,
    pluginName: nonEmptyString,
    marketplace: nonEmptyString,
  })
  .strict();
export const pixcodePluginsDescribeResultSchema = z
  .object({
    components: z.array(pixcodePluginComponentGroupSchema),
    diagnostics: z.array(pixcodePluginDiagnosticSchema).optional(),
    // The display fallback field of plugin.json in the plug-in package; the information area of ​​the uninstalled candidate details page provides a cover when the store listing is missing.
    metadata: z
      .object({
        author: z.string().optional(),
        authorUrl: z.string().optional(),
        homepage: z.string().optional(),
        version: z.string().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type PixCodePluginsDescribeResult = z.infer<typeof pixcodePluginsDescribeResultSchema>;

export const pixcodeAutomationScheduleRuleSchema = z
  .object({
    unit: z.enum(["minute", "hourly", "daily", "weekly", "monthly", "yearly"]),
    interval: z.number().int().positive(),
    hour: z.number().int().min(0).max(23),
    minute: z.number().int().min(0).max(59),
    anchorAt: z.number().int(),
    weekdays: z.array(z.number().int().min(0).max(6)).optional(),
    monthDays: z.array(z.number().int().min(1).max(31)).optional(),
    /** yearly uses: 1-12 human months. Default fallback to the month of anchorAt (compatible with old records that do not write this field). */
    months: z.array(z.number().int().min(1).max(12)).optional(),
    monthlyMode: z.enum(["date", "weekday"]).optional(),
  })
  .strict();
export type PixCodeAutomationScheduleRuleProtocol = z.infer<
  typeof pixcodeAutomationScheduleRuleSchema
>;

/** Unit enumeration of session-side long interval period carrier (same set as scheduleRule.unit). */
export const pixcodeAutomationIntervalUnitSchema = z.enum([
  "minute",
  "hourly",
  "daily",
  "weekly",
  "monthly",
  "yearly",
]);

export const pixcodeAutomationProtocolSchema = z
  .object({
    automationId: nonEmptyString,
    title: z.string(),
    cronExpr: nonEmptyString,
    prompt: nonEmptyString,
    modelSelection: modelSelectionSchema.optional(),
    mode: pixcodeTaskModeSchema.optional(),
    targetTaskId: nonEmptyString.optional(),
    enabled: z.boolean(),
    lifecycleStatus: z.enum(["active", "completed", "failed", "paused"]),
    nextRunAt: timestampMsSchema.optional(),
    lastRunAt: timestampMsSchema.optional(),
    runCount: z.number().int().nonnegative(),
    recurring: z.boolean(),
    maxRuns: z.number().int().positive().optional(),
    // Customize repetition rules; by default, scheduling falls back to parsing cronExpr. Conversation cards must read this field before they can be displayed.
    // cron cannot express real intervals (e.g. every 50 hours, every 40 days, compatible with cronExpr just 0 * * * *).
    scheduleRule: pixcodeAutomationScheduleRuleSchema.optional(),
  })
  .strict();
export type PixCodeAutomationProtocol = z.infer<typeof pixcodeAutomationProtocolSchema>;

export const pixcodeAutomationCreateParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema.optional(),
    title: z.string().optional(),
    cronExpr: nonEmptyString,
    relativeDelayMinutes: z.number().int().positive().max(525_600).optional(),
    prompt: nonEmptyString,
    modelSelection: modelSelectionSchema.optional(),
    mode: pixcodeTaskModeSchema.optional(),
    targetTaskId: nonEmptyString.optional(),
    botDeliveryTarget: pixcodeAutomationBotDeliveryTargetSchema.optional(),
    recurring: z.boolean().optional(),
    maxRuns: z.number().int().positive().optional(),
    // Session-side custom repeat carrier: every N minutes/hours/days/weeks/months/years are normalized to the authoritative scheduleRule through this field,
    // cronExpr is for legal compliance display only.
    intervalUnit: pixcodeAutomationIntervalUnitSchema.optional(),
    interval: z.number().int().min(1).max(200).optional(),
  })
  .strict()
  // intervalUnit and interval must be submitted in pairs (passing only one cannot determine the real interval).
  .refine((input) => (input.intervalUnit === undefined) === (input.interval === undefined), {
    message: "intervalUnit and interval must be set together",
    path: ["interval"],
  })
  // The periodic carrier conflicts with the one-time relative delay semantics and prohibits simultaneous interpretation.
  .refine((input) => input.intervalUnit === undefined || input.relativeDelayMinutes === undefined, {
    message: "intervalUnit cannot combine with a relative delayMinutes",
    path: ["intervalUnit"],
  })
  .refine((input) => input.intervalUnit === undefined || input.recurring !== false, {
    message: "intervalUnit is a recurring carrier and cannot combine with recurring=false",
    path: ["recurring"],
  })
  .refine((input) => input.intervalUnit === undefined || input.maxRuns === undefined, {
    message: "intervalUnit is a recurring carrier and cannot combine with maxRuns",
    path: ["maxRuns"],
  });
export type PixCodeAutomationCreateProtocolParams = z.infer<
  typeof pixcodeAutomationCreateParamsSchema
>;

export const pixcodeAutomationCreateResultSchema = z
  .object({ automation: pixcodeAutomationProtocolSchema })
  .strict();
export type PixCodeAutomationCreateProtocolResult = z.infer<
  typeof pixcodeAutomationCreateResultSchema
>;

export const pixcodeAutomationUpdateParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema.optional(),
    automationId: nonEmptyString,
    title: nonEmptyString.optional(),
    cronExpr: nonEmptyString.optional(),
    prompt: nonEmptyString.optional(),
    recurring: z.boolean().optional(),
    maxRuns: z.number().int().positive().nullable().optional(),
    // Customize the repeat carrier on the session side (same semantics as create side).
    intervalUnit: pixcodeAutomationIntervalUnitSchema.optional(),
    interval: z.number().int().min(1).max(200).optional(),
  })
  .strict()
  .refine(
    (input) =>
      input.title !== undefined ||
      input.cronExpr !== undefined ||
      input.prompt !== undefined ||
      input.recurring !== undefined ||
      input.maxRuns !== undefined ||
      input.intervalUnit !== undefined,
    { message: "automation update requires at least one field" },
  )
  .refine((input) => input.maxRuns !== null || input.recurring === true, {
    message: "clearing maxRuns requires recurring=true",
    path: ["maxRuns"],
  })
  .refine((input) => input.recurring !== true || typeof input.maxRuns !== "number", {
    message: "recurring=true cannot be combined with a numeric maxRuns",
    path: ["maxRuns"],
  })
  // intervalUnit and interval must be submitted in pairs (same semantics as create).
  .refine((input) => (input.intervalUnit === undefined) === (input.interval === undefined), {
    message: "intervalUnit and interval must be set together",
    path: ["interval"],
  })
  .refine((input) => input.intervalUnit === undefined || input.recurring !== false, {
    message: "intervalUnit is a recurring carrier and cannot combine with recurring=false",
    path: ["recurring"],
  })
  .refine(
    (input) =>
      input.intervalUnit === undefined ||
      input.maxRuns === undefined ||
      (input.maxRuns === null && input.recurring === true),
    {
      message:
        "intervalUnit is a recurring carrier and only allows maxRuns=null with recurring=true",
      path: ["maxRuns"],
    },
  );
export type PixCodeAutomationUpdateProtocolParams = z.infer<
  typeof pixcodeAutomationUpdateParamsSchema
>;
export const pixcodeAutomationUpdateResultSchema = z
  .object({ automation: pixcodeAutomationProtocolSchema })
  .strict();
export type PixCodeAutomationUpdateProtocolResult = z.infer<
  typeof pixcodeAutomationUpdateResultSchema
>;

export const pixcodeAutomationListParamsSchema = z
  .object({ workspace: pixcodeWorkspaceRefSchema.optional() })
  .strict();
export type PixCodeAutomationListProtocolParams = z.infer<typeof pixcodeAutomationListParamsSchema>;
export const pixcodeAutomationListResultSchema = z
  .object({ automations: z.array(pixcodeAutomationProtocolSchema) })
  .strict();
export type PixCodeAutomationListProtocolResult = z.infer<typeof pixcodeAutomationListResultSchema>;

export const pixcodeAutomationCheckTaskBindingParamsSchema = z
  .object({ workspace: pixcodeWorkspaceRefSchema.optional(), targetTaskId: nonEmptyString })
  .strict();
export type PixCodeAutomationCheckTaskBindingProtocolParams = z.infer<
  typeof pixcodeAutomationCheckTaskBindingParamsSchema
>;
export const pixcodeAutomationCheckTaskBindingResultSchema = z
  .object({ bound: z.boolean() })
  .strict();
export type PixCodeAutomationCheckTaskBindingProtocolResult = z.infer<
  typeof pixcodeAutomationCheckTaskBindingResultSchema
>;

export const pixcodeAutomationDeleteParamsSchema = z
  .object({ workspace: pixcodeWorkspaceRefSchema.optional(), automationId: nonEmptyString })
  .strict();
export type PixCodeAutomationDeleteProtocolParams = z.infer<
  typeof pixcodeAutomationDeleteParamsSchema
>;
export const pixcodeAutomationDeleteResultSchema = z.object({ deleted: z.boolean() }).strict();
export type PixCodeAutomationDeleteProtocolResult = z.infer<
  typeof pixcodeAutomationDeleteResultSchema
>;

// Execution wheel self-pause (CronPauseSelf): automationId comes from CLI loop state, Host is only in the current workspace
// The internal condition is paused (it turns to paused only when active and enabled) and reports whether it takes effect.
export const pixcodeAutomationPauseParamsSchema = z
  .object({ workspace: pixcodeWorkspaceRefSchema.optional(), automationId: nonEmptyString })
  .strict();
export type PixCodeAutomationPauseProtocolParams = z.infer<
  typeof pixcodeAutomationPauseParamsSchema
>;
export const pixcodeAutomationPauseResultSchema = z.object({ paused: z.boolean() }).strict();
export type PixCodeAutomationPauseProtocolResult = z.infer<
  typeof pixcodeAutomationPauseResultSchema
>;

// ----Off-Peak (idle time task) intra-session creation protocol----
// Parallel with automation brothers (independent domain, no reuse of tags/tables with each other). The workspace is slaved by the host
// Negotiated workspace injection for the current session. permissionMode only opens products
// Four-file vocabulary list (D29-4); the default resolution is on the host side (D49-4: yolo / allowed_models last position / highest inference file).
export const pixcodeOffPeakPermissionModeSchema = z.enum([
  "build",
  "edit",
  "plan",
  "yolo",
  "guarded",
]);
export type PixCodeOffPeakProtocolPermissionMode = z.infer<
  typeof pixcodeOffPeakPermissionModeSchema
>;

export const pixcodeOffPeakCreateParamsSchema = z
  .object({
    workspace: pixcodeWorkspaceRefSchema.optional(),
    title: nonEmptyString,
    prompt: nonEmptyString,
    permissionMode: pixcodeOffPeakPermissionModeSchema.optional(),
    model: nonEmptyString.optional(),
    thoughtLevel: nonEmptyString.optional(),
    // In-session creation binds the current session (aligned with the targetTaskId of automation/create), populated by the CLI port.
    boundSessionId: nonEmptyString.optional(),
  })
  .strict();
export type PixCodeOffPeakCreateProtocolParams = z.infer<typeof pixcodeOffPeakCreateParamsSchema>;

// Snapshot of the protocol side task: the minimum field surface of the tail card and OffPeakList.
// Do not expose serverTicketId (cross-border no-go).
export const pixcodeOffPeakTaskSnapshotSchema = z
  .object({
    offPeakTaskId: nonEmptyString,
    title: z.string(),
    status: z.enum(["queued", "paused", "running", "completed", "failed", "cancelled"]),
    queuePosition: z.number().int().positive().optional(),
    sessionId: nonEmptyString.optional(),
    createdAt: z.number().int().nonnegative(),
  })
  .strict();
export type PixCodeOffPeakTaskProtocolSnapshot = z.infer<typeof pixcodeOffPeakTaskSnapshotSchema>;

// Failure classification cross-protocol fidelity (mirror discriminant union of shared OffPeakTaskCreateResult, errors not downgraded to strings).
// If the model whitelist pre-calibration fails, the client_validation category + errorCode "model_not_allowed" will be reused, and the category enumeration will not be expanded.
export const pixcodeOffPeakCreateResultSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), task: pixcodeOffPeakTaskSnapshotSchema }).strict(),
  z
    .object({
      ok: z.literal(false),
      failureStage: z.enum(["client_validation", "ticket_request", "local_persist"]),
      errorCategory: z.enum([
        "client_validation",
        "eligibility_3101",
        "quota_3103",
        "network",
        "invalid_response",
        "local_persist",
        "unknown",
      ]),
      errorCode: z.string(),
    })
    .strict(),
]);
export type PixCodeOffPeakCreateProtocolResult = z.infer<typeof pixcodeOffPeakCreateResultSchema>;

export const pixcodeOffPeakListParamsSchema = z
  .object({ workspace: pixcodeWorkspaceRefSchema.optional() })
  .strict();
export type PixCodeOffPeakListProtocolParams = z.infer<typeof pixcodeOffPeakListParamsSchema>;
export const pixcodeOffPeakListResultSchema = z
  .object({ tasks: z.array(pixcodeOffPeakTaskSnapshotSchema) })
  .strict();
export type PixCodeOffPeakListProtocolResult = z.infer<typeof pixcodeOffPeakListResultSchema>;

// Session runs the instance life cycle; different from session/stop (stop generation).
export const sessionLifecycleParamsSchema = z.object({ sessionId: z.string().min(1) }).strict();
export const sessionLifecycleActivationParamsSchema = sessionLifecycleParamsSchema.extend({
  workspace: pixcodeWorkspaceRefSchema.optional(),
});
export const sessionLifecycleStateSchema = z.enum([
  "unloaded",
  "starting",
  "ready",
  "stopping",
  "faulted",
]);
export const sessionLifecycleOperationSchema = z.enum(["ensureReady", "stop", "restart"]);
export const sessionLifecycleFailureSchema = z
  .object({
    operation: sessionLifecycleOperationSchema,
    code: z.string(),
    message: z.string(),
  })
  .strict();
export const sessionLifecycleSnapshotSchema = z
  .object({
    sessionId: z.string().min(1),
    state: sessionLifecycleStateSchema,
    generation: z.number().int().nonnegative().default(0),
    revision: z.number().int().nonnegative().default(0),
    lastError: sessionLifecycleFailureSchema.nullable(),
  })
  .strict();
export const sessionLifecycleResultSchema = z.object({ completed: z.literal(true) }).strict();
export type SessionLifecycleState = z.infer<typeof sessionLifecycleStateSchema>;
export type SessionLifecycleOperation = z.infer<typeof sessionLifecycleOperationSchema>;
export type SessionLifecycleFailure = z.infer<typeof sessionLifecycleFailureSchema>;
export type SessionLifecycleSnapshot = z.infer<typeof sessionLifecycleSnapshotSchema>;

export const pixcodeProtocolMethods = {
  appControlListProjects: appControlProtocol.listProjects.method,
  appControlListSessions: appControlProtocol.listSessions.method,
  appControlReadSession: appControlProtocol.readSession.method,
  appControlCreateSession: appControlProtocol.createSession.method,
  appControlForkSession: appControlProtocol.forkSession.method,
  appControlSendToSession: appControlProtocol.sendToSession.method,
  appControlWaitSessions: appControlProtocol.waitSessions.method,
  appControlInterruptSession: appControlProtocol.interruptSession.method,
  appControlRenameSession: appControlProtocol.renameSession.method,
  appControlOpenSession: appControlProtocol.openSession.method,
  appControlSetSessionArchived: appControlProtocol.setSessionArchived.method,
  appControlSetSessionPinned: appControlProtocol.setSessionPinned.method,
  appControlCancel: appControlCancelMethod,
  sessionLifecycleChanged: "session/lifecycle/changed",
  sessionLifecycleGetState: "session/lifecycle/getState",
  sessionLifecycleEnsureReady: "session/lifecycle/ensureReady",
  sessionLifecycleStop: "session/lifecycle/stop",
  sessionLifecycleRestart: "session/lifecycle/restart",
  runtimeCapabilities: "runtime/capabilities",
  computerUseOperationEvent: "computer-use/operation-event",
  sessionCreate: "session/create",
  sessionResume: "session/resume",
  sessionList: "session/list",
  sessionSubagents: "session/subagents",
  sessionRequestRuntimePreferences: "session/requestRuntimePreferences",
  subagentsReadRuntimeConfig: "subagents/readRuntimeConfig",
  sessionReadReplyLanguage: "session/readReplyLanguage",
  sessionRead: "session/read",
  sessionMessages: "session/messages",
  sessionEvents: "session/events",
  sessionDebug: "session/debug",
  sessionSubscribe: "session/subscribe",
  // @deprecated (partial): send main path has converged v4 sendText; only adapter attachment remains
  // Roll back branch consumption (v4 attachmentRef upload/deposit command plane is not modeled) and will be removed after the attachment command plane is implemented.
  sessionSend: "session/send",
  // @deprecated: The host client method has been deleted (stop has converged v4 stop command).
  // wire case remains compatible (the transport bypass list is still referenced) and will be removed when the old words are deleted as a whole.
  sessionStop: "session/stop",
  // @deprecated: The host client method has been deleted (the v4 cancelBackgroundWork command has been converged).
  // The wire case remains compatible and will be removed when the old words are deleted as a whole.
  sessionCancelBackgroundTask: "session/cancelBackgroundTask",
  // @deprecated: The host client method has been deleted (v4 forkAssistant native handler has
  // forkSessionAtMessage hook directly calls server-operations.forkSession op). wire case with
  // fork params/result schema retains = op survival surface; fork record returns to v4 native rewrite.
  sessionFork: "session/fork",
  sessionCompact: "session/compact",
  sessionGoal: "session/goal",
  sessionClose: "session/close",
  sessionReleaseUnderDirectory: "session/releaseUnderDirectory",
  // setModel is still consumed by the desktop old link of pixcodeSessionService; replayable
  // switchModelConfig has Selection resolved directly by the target Environment Registry.
  sessionSetModel: "session/setModel",
  // The depth of thinking of replayable facade/mode has converged v4 switchModelConfig/
  // switchCollaborationMode; remaining consumption = pixcodeSessionService (desktop old link, with
  // Desktop v4 UI closing is cleared) and the auto value of setMode remains (v4 value range deliberately excludes auto).
  sessionSetThoughtLevel: "session/setThoughtLevel",
  sessionSetMode: "session/setMode",
  workspaceReadPresentation: "workspace/readPresentation",
  workspaceHookTrustGrant: "workspace/hooks/trustGrant",
  // Process-level Account Provider Config is separated from the workspace running directory.
  providerUpdateAccountConfig: "provider/updateAccountConfig",
  providerRefreshRegistry: "provider/refreshRegistry",
  workspaceUpdateInteractionPreferences: "workspace/updateInteractionPreferences",
  workspaceUpdateModelIoPreferences: "workspace/updateModelIoPreferences",
  // Off-Peak tool plane access is a workspace level fact (grayscale + local/remote) synchronized by the host when the agent is ready;
  // The CLI reads uniformly for legacy create/resume and v4 cold recovery. Old CLI method-not-found → host downgrade ignored.
  workspaceUpdateOffPeakToolPolicy: "workspace/updateOffPeakToolPolicy",
  // Dynamic workflow grayscale access control: the same as Off-Peak’s synchronization mode.
  workspaceUpdateDynamicWorkflowPolicy: "workspace/updateDynamicWorkflowPolicy",
  // LLM execution surface is in CLI, direct connection is not feasible; consumption is only within services
  // (commit message), which will be removed after the v4 workspace query/command surface is covered.
  workspaceGenerateText: "workspace/generateText",
  workspaceCancelGenerateText: "workspace/cancelGenerateText",
  providerTestModelConnectivity: "provider/testModelConnectivity",
  mcpList: "mcp/list",
  mcpDisconnect: "mcp/disconnect",
  workspaceMcpTrust: "workspace/mcp/trust",
  mcpReadResource: "mcp/readResource",
  mcpUiOpenInstance: "mcp/uiOpenInstance",
  mcpUiCloseInstance: "mcp/uiCloseInstance",
  mcpUiValidateInstance: "mcp/uiValidateInstance",
  mcpUiSampling: "mcp/uiSampling",
  mcpUiCancelSampling: "mcp/uiCancelSampling",
  mcpUiCallTool: "mcp/uiCallTool",
  mcpUiCancelCall: "mcp/uiCancelCall",
  mcpUiReadResource: "mcp/uiReadResource",
  mcpUiListResources: "mcp/uiListResources",
  mcpUiListResourceTemplates: "mcp/uiListResourceTemplates",
  mcpUiSubscribeResource: "mcp/uiSubscribeResource",
  mcpUiUnsubscribeResource: "mcp/uiUnsubscribeResource",
  // App-Provided Tools: Page tool registration/logout, and model call claim/postback (mailbox delivery is v4 live incremental).
  mcpUiRegisterAppTools: "mcp/uiRegisterAppTools",
  mcpUiUnregisterAppTools: "mcp/uiUnregisterAppTools",
  mcpUiClaimAppToolCall: "mcp/uiClaimAppToolCall",
  mcpUiResolveAppToolCall: "mcp/uiResolveAppToolCall",
  pluginsList: "plugins/list",
  pluginsReferenceCatalog: "plugins/referenceCatalog",
  pluginsListUiSurfaces: "plugins/listUiSurfaces",
  pluginsReferenceCatalogWithCategory: "plugins/referenceCatalogWithCategory",
  skillsReferenceCatalog: "skills/referenceCatalog",
  // GUI hub for saved workflows: workspace level, no sessions.
  workflowsList: "workflows/list",
  workflowsGet: "workflows/get",
  workflowsUpdateMeta: "workflows/updateMeta",
  workflowsDelete: "workflows/delete",
  workflowsRuns: "workflows/runs",
  // Move files with the same name between project files/global files.
  workflowsMove: "workflows/move",
  // Complete the "direct save" and "saved" determination of the card (docs/dynamic-workflow/transcript-and-notifications.md):
  // The former fetches the script from the journal and writes it to disk according to the runId, while the latter answers "Which saved workflow does this run correspond to?"
  workflowsSave: "workflows/save",
  workflowsForRun: "workflows/forRun",
  pluginsResolveSuggestedReference: "plugins/resolveSuggestedReference",
  pluginsSetEnabled: "plugins/setEnabled",
  pluginsWorkspaceTrust: "plugins/workspaceTrust",
  pluginsOverview: "plugins/overview",
  pluginsMarketplaceAdd: "plugins/marketplace/add",
  pluginsMarketplaceRemove: "plugins/marketplace/remove",
  pluginsMarketplaceUpdate: "plugins/marketplace/update",
  pluginsInstall: "plugins/install",
  pluginsCancelOperation: "plugins/cancelOperation",
  pluginsUninstall: "plugins/uninstall",
  pluginsUpdate: "plugins/update",
  pluginsRestoreBuiltin: "plugins/restoreBuiltin",
  pluginsConfigure: "plugins/configure",
  pluginsResetConfig: "plugins/resetConfig",
  pluginsValidate: "plugins/validate",
  pluginsDescribe: "plugins/describe",
  // Extended settings ability to read the user layer valid values ​​(including sensitive values) of this plug-in; the old CLI method-not-found → App is considered not supported.
  pluginsReadUserOptions: "plugins/readUserOptions",
  // MCP tool candidates for the input box `@` panel: Upload plug-in tools for in-memory sessions only; old CLI method-not-found → do not show this group.
  pluginsMentionItems: "plugins/mentionItems",
  automationCreate: "automation/create",
  topicResourceRead: "topic/resource/read",
  channelReply: "bot/channel/reply",
  topicResourceCancel: "topic/resource/cancel",
  automationUpdate: "automation/update",
  automationCheckTaskBinding: "automation/checkTaskBinding",
  automationList: "automation/list",
  automationDelete: "automation/delete",
  automationPause: "automation/pause",
  // Off-Peak in-session creation: a separate family of methods alongside the automation brothers.
  offPeakCreate: "offPeak/create",
  offPeakList: "offPeak/list",
  // @deprecated: The host consumption has been cleared (pixcodeAgentService is changed to v4/usage/stats).
  // Only the wire-compatible case of the CLI server remains; it will be removed when the old words are deleted as a whole.
  usageStats: "usage/stats",
  // PixCode Protocol only exposes session-first methods to agents; task is a UI projection concept and cannot be leaked into the protocol method name.
  // @deprecated: The host has been changed to v4/conversation/usage; it will be removed together with usage/stats later.
  sessionUsage: "session/usage",
  // Resource Manager: CLI reports its MCP subprocess pid and plug-in ownership (pure memory, no I/O), and sampling is completed on the Host side.
  processChildProcesses: "process/childProcesses",
  processNetworkCapture: "process/networkCapture",
  interactionRequestPermission: "interaction/requestPermission",
  interactionRequestUserInput: "interaction/requestUserInput",
  interactionRequestProviderRuntimeHeaders: "interaction/requestProviderRuntimeHeaders",
  interactionRequestOfficialMcpAuthHeaders: "interaction/requestOfficialMcpAuthHeaders",
  interactionRequestCredentialCipher: "interaction/requestCredentialCipher",
  // The browser-use reverse request is initiated by the agent, and the host is transferred to the CDP executor in main.
  interactionBrowserList: "interaction/browserList",
  interactionBrowserExecute: "interaction/browserExecute",
} as const;

export type PixCodeProtocolMethod =
  (typeof pixcodeProtocolMethods)[keyof typeof pixcodeProtocolMethods];

export const pixcodeProtocolEmptyResultSchema = z.object({}).strict();

// The latest V4 main chain no longer relies on the old version of the full method table; only compatibility tests and browser brokers are retained here
// A minimal set of contracts for consumption to avoid reintroducing removed legacy methods.
export const pixcodeProtocolSessionMethodContracts = {
  [pixcodeProtocolMethods.mcpUiOpenInstance]: {
    params: pixcodeMcpUiOpenInstanceParamsSchema,
    result: pixcodeMcpUiOpenInstanceResultSchema,
  },
  [pixcodeProtocolMethods.mcpUiCloseInstance]: {
    params: pixcodeMcpUiCloseInstanceParamsSchema,
    result: pixcodeMcpUiCloseInstanceResultSchema,
  },
  [pixcodeProtocolMethods.mcpUiValidateInstance]: {
    params: pixcodeMcpUiCloseInstanceParamsSchema,
    result: pixcodeMcpUiResourceSubscriptionResultSchema,
  },
  [pixcodeProtocolMethods.workspaceHookTrustGrant]: {
    params: pixcodeWorkspaceHookTrustGrantParamsSchema,
    result: pixcodeWorkspaceHookTrustGrantResultSchema,
  },
  [pixcodeProtocolMethods.workspaceMcpTrust]: {
    params: pixcodeWorkspaceMcpTrustParamsSchema,
    result: pixcodeWorkspaceMcpTrustResultSchema,
  },
  [pixcodeProtocolMethods.mcpList]: {
    params: pixcodeMcpListParamsSchema,
    result: pixcodeMcpListResultSchema,
  },
  [pixcodeProtocolMethods.mcpDisconnect]: {
    params: pixcodeMcpDisconnectParamsSchema,
    result: pixcodeMcpDisconnectResultSchema,
  },
  [pixcodeProtocolMethods.mcpReadResource]: {
    params: pixcodeMcpReadResourceParamsSchema,
    result: pixcodeMcpReadResourceResultSchema,
  },
  [pixcodeProtocolMethods.mcpUiSampling]: {
    params: pixcodeMcpUiSamplingParamsSchema,
    result: pixcodeMcpUiSamplingResultSchema,
  },
  [pixcodeProtocolMethods.mcpUiCancelSampling]: {
    params: pixcodeMcpUiCancelSamplingParamsSchema,
    result: pixcodeMcpUiCancelCallResultSchema,
  },
  [pixcodeProtocolMethods.mcpUiCallTool]: {
    params: pixcodeMcpUiCallToolParamsSchema,
    result: pixcodeMcpUiCallToolResultSchema,
  },
  [pixcodeProtocolMethods.mcpUiCancelCall]: {
    params: pixcodeMcpUiCancelCallParamsSchema,
    result: pixcodeMcpUiCancelCallResultSchema,
  },
  [pixcodeProtocolMethods.mcpUiReadResource]: {
    params: pixcodeMcpUiReadResourceParamsSchema,
    result: pixcodeMcpUiReadResourceResultSchema,
  },
  [pixcodeProtocolMethods.mcpUiListResources]: {
    params: pixcodeMcpUiListResourcesParamsSchema,
    result: pixcodeMcpUiListResourcesResultSchema,
  },
  [pixcodeProtocolMethods.mcpUiListResourceTemplates]: {
    params: pixcodeMcpUiListResourcesParamsSchema,
    result: pixcodeMcpUiListResourceTemplatesResultSchema,
  },
  [pixcodeProtocolMethods.mcpUiSubscribeResource]: {
    params: pixcodeMcpUiResourceSubscriptionParamsSchema,
    result: pixcodeMcpUiResourceSubscriptionResultSchema,
  },
  [pixcodeProtocolMethods.mcpUiUnsubscribeResource]: {
    params: pixcodeMcpUiResourceSubscriptionParamsSchema,
    result: pixcodeMcpUiResourceSubscriptionResultSchema,
  },
  [pixcodeProtocolMethods.mcpUiRegisterAppTools]: {
    params: pixcodeMcpUiRegisterAppToolsParamsSchema,
    result: pixcodeMcpUiRegisterAppToolsResultSchema,
  },
  [pixcodeProtocolMethods.mcpUiUnregisterAppTools]: {
    params: pixcodeMcpUiUnregisterAppToolsParamsSchema,
    result: pixcodeMcpUiUnregisterAppToolsResultSchema,
  },
  [pixcodeProtocolMethods.mcpUiClaimAppToolCall]: {
    params: pixcodeMcpUiClaimAppToolCallParamsSchema,
    result: pixcodeMcpUiAppToolAcceptedResultSchema,
  },
  [pixcodeProtocolMethods.mcpUiResolveAppToolCall]: {
    params: pixcodeMcpUiResolveAppToolCallParamsSchema,
    result: pixcodeMcpUiAppToolAcceptedResultSchema,
  },
  [pixcodeProtocolMethods.interactionBrowserList]: {
    params: pixcodeBrowserListParamsSchema,
    result: pixcodeBrowserListResultSchema,
  },
  [pixcodeProtocolMethods.interactionBrowserExecute]: {
    params: pixcodeBrowserExecuteParamsSchema,
    result: pixcodeBrowserExecuteResultSchema,
  },
} as const satisfies Partial<
  Record<PixCodeProtocolMethod, { params: z.ZodTypeAny; result: z.ZodTypeAny }>
>;

export type PixCodeProtocolSessionMethodContract =
  (typeof pixcodeProtocolSessionMethodContracts)[keyof typeof pixcodeProtocolSessionMethodContracts];

// The independent storage command that starts the portal shares a contract with the strict result schema and the CLI.
export {
  STORAGE_MIGRATION_COMMAND,
  storageMigrationReportSchema,
} from "../sqlite-migrations/contract.js";

/** Only the private control frames of the prepared child process are stored, and the original path does not enter business events or telemetry. */
export const pixcodeStoragePreparationFrameSchema = z.discriminatedUnion("method", [
  z
    .object({
      method: z.literal("startup/storagePath"),
      params: z.object({ path: z.string().min(1).max(32768) }).strict(),
    })
    .strict(),
  z
    .object({ method: z.literal("startup/storagePrepared"), params: z.object({}).strict() })
    .strict(),
  z
    .object({ method: z.literal("startup/storageState"), params: pixcodeStorageStartupStateSchema })
    .strict(),
]);
export const pixcodeStoragePathReadySchema = z
  .object({ method: z.literal("startup/storagePathReady"), reuse: z.boolean().optional() })
  .strict();

// Strict de facto contract for desktop-native TTFT; checkpoints are not a substitute for actual content frames.
export { localTtftFactsSchema } from "../local-ttft/contract.js";
// The group origin is injected by a trusted host, and V4 commands use the same runtime validation as persistent input.
export {
  botIdentitySchema,
  botTopicInputMessageSchema,
  botGroupInputSourceSchema,
  type BotGroupInputSource,
} from "../bots.js";
export {
  botTopicContextSchema,
  botTopicMessageSchema,
  type BotTopicHistoryBatch,
  type BotTopicMessage,
} from "../bots.js";
