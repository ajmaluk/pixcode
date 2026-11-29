// MCP tool bridge - projects MCP descriptors into core tool entries

import {
  modelMessageContentToText,
  resolveMcpToolVisibility,
  SessionEventType,
  PIXCODE_MCP_ERROR_PRESENTATION_MESSAGE_ONLY,
  PIXCODE_MCP_ERROR_PRESENTATION_META_KEY,
  type JsonSchema,
  type McpPort,
  type McpToolCallResult,
  type McpToolDescriptor,
  type McpToolDefinition,
  type ModelMessageContent,
  type ModelMessageContentBlock,
  type ModelToolSideEffectScope,
  type PermissionCapabilityGroup,
  type RiskLevel,
  type SessionEvent,
  type ToolCallProgressPayload,
} from "@pixcode/contracts";
import { PIXCODE_CUA_OFFICIAL_MCP_NAMESPACE_NAME as PIXCODE_CUA_OFFICIAL_MCP_SERVER_NAME } from "@pixcode/shared";
import { OFFICIAL_CUA_FRAME_MODEL_CONTENT_PROTECTION } from "@pixcode/pixcode-cua/frame-contract";
import { randomUUID } from "node:crypto";
import type { ToolRegistry } from "../tool/registry.js";
import { createToolRuleNameSet } from "../tool/tool-visibility.js";
import type { ToolEntry } from "../tool/types.js";
import {
  asDataUrl,
  base64PayloadFromMcpImageData,
  normalizeMcpToolResultForModel,
} from "./image-normalization.js";
import { toMcpToolName, toModelVisibleMcpNamePart } from "./name.js";

export {
  createMcpAppProvidedToolEntry,
  MCP_APP_PROVIDED_TOOL_ENTRY_TIMEOUT_MS,
  type McpAppProvidedToolDefinition,
  type McpAppProvidedToolExecutor,
} from "./app-tools.js";
export { toMcpToolName } from "./name.js";

export {
  HOST_NODE_REPL_IMAGE_MAX_DIMENSION,
  MCP_IMAGE_INLINE_BASE64_BYTES,
  MCP_IMAGE_INLINE_RAW_BYTES,
} from "./image-normalization.js";

const MCP_TOOL_TIMEOUT_MS = 30_000;
const OFFICIAL_CUA_PERMISSION_CAPABILITY_GROUP = "official_cua" satisfies PermissionCapabilityGroup;
const CUA_USER_TITLE_SCHEMA = {
  type: "string",
  minLength: 1,
  maxLength: 120,
  description:
    "Required short user-facing title in the user's language that describes why the app interface is being read without implementation terms such as CUA, MCP, or get_app_state",
} satisfies JsonSchema;
export const PIXCODE_CUA_CANONICAL_MODEL_PREFIX = "mcp__computer-use__";
const PIXCODE_CUA_PROVIDER_SPELLING_ALIAS_PREFIX = "mcp__computer_use__";

export interface ResolvedMcpTool {
  descriptor: McpToolDescriptor;
  /** Review the target after permission or hook waiting; return the unavailability reason, and return undefined when it can still be called. */
  checkTarget(): string | undefined;
  /** Review after the call fails: the server returns a fixed reason when it is waiting for or requires user authorization, otherwise it returns undefined. */
  authorizationReason(): string | undefined;
}

export type McpToolResolution = ResolvedMcpTool | { unavailableReason: string };

/** Unavailable text shared by execution access and handler; without reason, only the tool name is reported. */
function unavailableToolMessage(name: string, reason?: string): string {
  return `MCP tool is unavailable in the current session: ${name}${reason ? `. ${reason}` : ""}`;
}

function unavailableToolError(name: string, reason: string): Error {
  return new Error(unavailableToolMessage(name, reason));
}

export interface RegisterMcpToolsOptions {
  allowedTools?: readonly string[];
  disallowedTools?: readonly string[];
  /**
   * An official CUA server authenticated by the runtime using unforgeable product authority credentials.
   * The name itself does not constitute trust; when omitted, it is fail-closed and all MCPs are treated as normal tools.
   * Official CUA canonical names are not projected, nor provider spell aliases are mounted.
   */
  officialCuaServerNames?: ReadonlySet<string>;
  /** When advertisement cache hits, the live descriptor of the current session is parsed before execution. */
  resolveLiveDescriptor?: (
    descriptor: McpToolDefinition,
    signal?: AbortSignal,
  ) => Promise<McpToolResolution | undefined>;
  /**
   * namespaced server name → plugin stable id, from session frozen PluginReferenceCatalog.
   * Only used for the home projection of display.ui; when missing, the server's tools do not project the UI.
   */
  pluginIdByServerName?: ReadonlyMap<string, string>;
}

export function registerMcpTools(
  registry: ToolRegistry,
  mcpPort: McpPort,
  descriptors: readonly McpToolDefinition[],
  options: RegisterMcpToolsOptions = {},
): string[] {
  const registered: string[] = [];
  for (const { name, descriptor, officialCuaAuthorityVerified } of selectMcpTools(
    descriptors,
    options,
  )) {
    registry.register(
      createMcpToolEntry(
        name,
        descriptor,
        mcpPort,
        officialCuaAuthorityVerified,
        { pluginId: options.pluginIdByServerName?.get(descriptor.serverName) },
        options.resolveLiveDescriptor,
      ),
    );
    registered.push(name);
  }
  return registered;
}

/** Execution registration and real-time search share names, aliases and permission access; search does not create an execution handler. */
export function* selectMcpTools(
  descriptors: readonly McpToolDefinition[],
  options: RegisterMcpToolsOptions = {},
) {
  const allowed = options.allowedTools ? new Set(options.allowedTools) : undefined;
  const disallowed = createToolRuleNameSet(options.disallowedTools);
  for (const descriptor of descriptors) {
    const officialCuaAuthorityVerified =
      options.officialCuaServerNames?.has(descriptor.serverName) === true;
    const descriptorName = toMcpToolName(descriptor);
    const name = toRegisteredMcpToolName(descriptor, officialCuaAuthorityVerified);
    // If any of the old and new names hits deny, it will be rejected. If any one of the old and new names hits allow, it will be accepted. It cannot be relaxed during search.
    if (allowed && !allowed.has(name) && !allowed.has(descriptorName)) continue;
    if (disallowed?.has(name) || disallowed?.has(descriptorName)) continue;
    yield {
      name,
      descriptor,
      officialCuaAuthorityVerified,
      aliases: officialCuaProviderSpellingAliases(name, descriptor, officialCuaAuthorityVerified),
    };
  }
}

function toRegisteredMcpToolName(
  descriptor: McpToolDefinition,
  officialCuaAuthorityVerified: boolean,
): string {
  if (
    officialCuaAuthorityVerified &&
    descriptor.serverName === PIXCODE_CUA_OFFICIAL_MCP_SERVER_NAME
  ) {
    // The adapter will namespace the official plug-in serverName, so descriptor.name is
    // mcp__plugin_pixcode-cua_computer-use__*; directly following it will make the computer-use agreed by the provider
    // Tools never exist. After the trust gate is established, only the visible name of the projection model is used, and the handler still uses the original route of the descriptor.
    return `${PIXCODE_CUA_CANONICAL_MODEL_PREFIX}${toModelVisibleMcpNamePart(descriptor.toolName)}`;
  }
  return toMcpToolName(descriptor);
}

export function createMcpToolEntry(
  name: string,
  descriptor: McpToolDefinition,
  mcpPort: McpPort,
  officialCuaAuthorityVerified: boolean,
  presentation: { pluginId?: string } = {},
  resolveLiveDescriptor?: RegisterMcpToolsOptions["resolveLiveDescriptor"],
  target?: ResolvedMcpTool,
): ToolEntry {
  const readOnly = descriptor.annotations?.readOnlyHint === true;
  // The cache does not carry execution annotations and must be scheduled according to possible destructiveness. Unknown cannot be regarded as false.
  const destructive =
    descriptor.catalogOnly === true || descriptor.annotations?.destructiveHint === true;
  // Plug-in UI: visibility tools without "model" are only for UI callbacks (mcp/uiCallTool),
  // Still entering the registry to reuse metadata, but not provider contracts (registry.toContracts filtered with providerVisible=false).
  // Fix: Previously, only looking at ui.visibility, app-only data tools without resourceUri would be treated as model visibility.
  const providerVisible = resolveMcpToolVisibility(descriptor).includes("model");
  const isHostNodeReplExecution =
    descriptor.serverName === "node_repl" && descriptor.toolName === "js";
  const isCuaAppObservation = isPixCodeCuaGetAppState(descriptor);
  // The js that hosts node_repl can execute native Node code and cannot use the medium/network of ordinary unknown MCP.
  // Default value; otherwise the permissions UI will incorrectly describe file/process-level capabilities as normal network calls.
  const sideEffectScope: ModelToolSideEffectScope = isHostNodeReplExecution ? "system" : "network";
  const riskLevel: RiskLevel = isHostNodeReplExecution
    ? "high"
    : destructive
      ? "high"
      : readOnly
        ? "low"
        : "medium";
  const needsApproval = true;
  const timeoutMs = descriptor.timeoutMs ?? MCP_TOOL_TIMEOUT_MS;
  const resultBudget = officialCuaAuthorityVerified
    ? {
        // The base64 of the image block does not count towards the model text budget, but the tree text may still exceed that of a normal MCP
        // 50 KiB. This gives the official CUA enough bounded text space to avoid universal truncation and structural
        // image/image_ref degenerates into a plain string or changes the adjacent order.
        maxInlineBytes: 256 * 1024,
        maxModelBytes: 256 * 1024,
        strategy: "truncate" as const,
        preview: { direction: "head" as const },
      }
    : isHostNodeReplExecution
      ? {
          maxInlineBytes: 1_000_000,
          maxModelBytes: 64 * 1024,
          strategy: "artifact" as const,
          preview: { direction: "tail" as const, maxBytes: 64 * 1024 },
          artifact: { enabled: true, retention: "session" as const },
        }
      : {
          maxInlineBytes: 100_000,
          maxModelBytes: 50_000,
          strategy: "truncate" as const,
          preview: { direction: "head" as const },
        };

  const entry: ToolEntry = {
    // Due to precise search, Tool not found is directly returned. Only established and internal to an unforgeable official authority
    // One-way aliasing when serverName is still the official namespaced name; provider continues to only look at canonical names.
    aliases: officialCuaProviderSpellingAliases(name, descriptor, officialCuaAuthorityVerified),
    capability: `MCP tool exposed by ${descriptor.serverName}: ${descriptor.toolName}`,
    // Project-level CUA authorization can only reuse the unforgeable official authority gate.
    // The server/tool ​​name can be forged by third parties, so the name wildcard must never be used to express this permission.
    ...(officialCuaAuthorityVerified
      ? {
          permissionCapabilityGroup: OFFICIAL_CUA_PERMISSION_CAPABILITY_GROUP,
          // The final raster, followed by the image_ref, together define the only pixel coordinate system available to the model.
          // modelContentProtection is the only Host authority; general resultBudget / hook
          // The projection accordingly cannot truncate, discard, or rearrange the chunk, avoiding parallel boolean drift.
          modelContentProtection: OFFICIAL_CUA_FRAME_MODEL_CONTENT_PROTECTION,
        }
      : {}),
    inputSchema: createModelFacingMcpInputSchema(descriptor, isCuaAppObservation),
    outputSchema: McpToolOutputJsonSchema,
    metadata: {
      shouldDefer: true,
      alwaysLoad: descriptor.alwaysLoad,
      searchHint: descriptor.searchHint,
      concurrentSafe: readOnly || descriptor.annotations?.idempotentHint === true,
      destructive,
      // The description of the MCP tool must be transparently transmitted to the metadata, so that the registry can bring it into the model input.
      // Otherwise, only name + inputSchema will be seen on the model side, and there will be no basis for judgment when calling the MCP tool.
      description: descriptor.description,
      name,
      mcpPresentation: {
        serverName: descriptor.serverName,
        toolName: descriptor.toolName,
        ...(descriptor.description ? { description: descriptor.description } : {}),
        // Only official MCP results are allowed to carry structured identifiers trusted by the client (limit exhausted/no package).
        ...(descriptor.official ? { official: true } : {}),
        ...(presentation.pluginId ? { pluginId: presentation.pluginId } : {}),
        ...(descriptor.ui ? { ui: descriptor.ui } : {}),
      },
      needsApproval,
      ...(providerVisible ? {} : { providerVisible: false }),
      readOnly,
      riskLevel,
      sideEffectScope,
      timeoutMs,
    },
    permission: {
      permission: "mcp",
      reason: `MCP tool ${descriptor.serverName}/${descriptor.toolName} executes through an external server`,
      riskLevel,
      sideEffectScope,
      needsApproval,
      patternSources: ["toolName", "input", "network"],
      denyPriority: "beforeAsk",
    },
    resultBudget,
    timeout: {
      defaultMs: timeoutMs,
      allowCallOverride: false,
    },
    cancellation: {
      supported: true,
      cleanup: "bestEffort",
      userVisibleMessage: `MCP tool ${name} was cancelled`,
    },
    trace: {
      required: true,
      propagateToAdapters: true,
      recordInput: "summary",
      recordOutput: "summary",
    },
    handler: async (input, context) => {
      // Permissions/hook can wait asynchronously; this authorization cannot be inherited when the configuration is replaced after admission, the connection is unavailable, or the tool is offline.
      if (descriptor.catalogOnly) throw new Error(`MCP tool is unavailable: ${name}`);
      const unavailable = target?.checkTarget();
      if (unavailable) throw unavailableToolError(name, unavailable);
      const startedAt = Date.now();
      const result = await mcpPort
        .callTool(
          {
            serverName: descriptor.serverName,
            toolName: descriptor.toolName,
            arguments: toMcpRuntimeArguments(input, isCuaAppObservation),
            trace: {
              traceId: context.traceId,
              spanId: context.spanId,
              parentSpanId: context.parentSpanId,
              sessionId: context.sessionId,
              turnId: context.turnId,
            },
            runtimeScope: context.runtimeScope ?? "main",
            workspacePath: context.workingDirectory,
            ...(context.remoteSessionId ? { remoteSessionId: context.remoteSessionId } : {}),
            ...(context.workspaceIdentity?.trim()
              ? { workspaceIdentity: context.workspaceIdentity.trim() }
              : {}),
            // Reason for fix: Local sessions always used the working directory as the key; the working directory of the managed worktree session was worktree.
            // The MCP that Host is isolated by key cannot find the project it belongs to. The session key is given by the protocol entry (docs/git/worktree.md §9.3).
            workspaceKey:
              context.workspaceKey ??
              (context.workspaceIdentity?.trim() || context.workingDirectory),
            ...(context.turnId ? { turnId: context.turnId } : {}),
            clientMode: context.clientMode ?? "desktop-continuous",
            deliveryKind: context.deliveryKind ?? "desktop-continuous",
          },
          {
            signal: context.abortSignal,
            timeoutMs,
            // MCP progress notification (A8) → ToolCallProgress: The same event as Bash output progress, the UI follows the existing tool line progress path.
            ...(context.emitEvent
              ? {
                  onProgress: (progress: {
                    progress: number;
                    total?: number;
                    message?: string;
                  }) => {
                    void context.emitEvent?.(
                      createMcpProgressEvent(context, name, startedAt, progress),
                    );
                  },
                }
              : {}),
          },
        )
        .catch((error: unknown) => {
          // Reason for repair: Call period 401 is authorized by the adapter. After the link is released, the call ends with the original error; original error
          // Do not tell the model that user authorization is required. At this point the server is needs-auth and uses the same fixed text used to perform admission instead.
          // User cancellation will not overwrite; other failures (including recovery exhaustion) will still return the original error.
          const authorization = context.abortSignal?.aborted
            ? undefined
            : target?.authorizationReason();
          if (authorization) throw unavailableToolError(name, authorization);
          throw error;
        });
      // The MCP server will return a large base64 image; the resultBudget only sees the image placeholder text.
      // A copy must be saved in the handler stage and the visible content of the model must be replaced to prevent the provider request body from being blown up.
      return normalizeMcpToolResultForModel({
        compressOversizedImages: isHostNodeReplExecution,
        context,
        descriptor,
        preserveOfficialCuaFrames: officialCuaAuthorityVerified,
        result,
        toolName: name,
      });
    },
    formatModelContent: (output) => formatMcpToolResult(output),
  };
  if (resolveLiveDescriptor) {
    entry.resolveForExecution = async ({ signal }) => {
      const resolved = await resolveLiveDescriptor(descriptor, signal);
      if (resolved && "unavailableReason" in resolved)
        return {
          status: "unavailable",
          message: unavailableToolMessage(name, resolved.unavailableReason),
        };
      const liveDescriptor = resolved?.descriptor;
      // The live name must follow the same set of official CUA projection rules, otherwise the CUA tool that hits the cache will be mistakenly judged as unavailable during execution.
      if (
        !liveDescriptor ||
        toRegisteredMcpToolName(liveDescriptor, officialCuaAuthorityVerified) !== name
      ) {
        return {
          status: "unavailable",
          message: unavailableToolMessage(name),
        };
      }
      const liveEntry = createMcpToolEntry(
        name,
        liveDescriptor,
        mcpPort,
        officialCuaAuthorityVerified,
        presentation,
        undefined,
        resolved,
      );
      // Scheduling (early execution, concurrent grouping, visibility) is defined at registration time; when live is defined more strictly,
      // The handler is not called this time, nor is it retried in the old concurrency group. The next request will get the new definition.
      const stricter = findStricterLiveConstraint(entry, liveEntry);
      if (stricter) {
        return {
          status: "unavailable",
          message: `MCP tool ${name} now has a stricter live ${stricter} constraint than its registered definition; it was not called. Call it again in the next request.`,
        };
      }
      return { status: "ready", entry: liveEntry };
    };
  }
  return entry;
}

// Directly compare the two entry metadata: the registration definition that does not declare destructiveHint is scheduled as non-destructive, and changing live to true is also considered tightening.
function findStricterLiveConstraint(registered: ToolEntry, live: ToolEntry): string | undefined {
  if (registered.metadata.readOnly && !live.metadata.readOnly) return "readOnly";
  if (registered.metadata.concurrentSafe && !live.metadata.concurrentSafe) return "concurrency";
  if (!registered.metadata.destructive && live.metadata.destructive) return "destructive";
  if (registered.metadata.providerVisible !== false && live.metadata.providerVisible === false) {
    return "visibility";
  }
  return undefined;
}

function createMcpProgressEvent(
  context: Parameters<ToolEntry["handler"]>[1],
  toolName: string,
  startedAt: number,
  progress: { progress: number; total?: number; message?: string },
): SessionEvent {
  const payload: ToolCallProgressPayload = {
    toolCallId: context.toolCallId as ToolCallProgressPayload["toolCallId"],
    toolName,
    elapsedMs: Math.max(0, Date.now() - startedAt),
    progress: progress.progress,
    ...(progress.total !== undefined ? { total: progress.total } : {}),
    ...(progress.message !== undefined ? { message: progress.message } : {}),
  };
  return {
    id: randomUUID() as SessionEvent["id"],
    sessionId: context.sessionId,
    turnId: context.turnId,
    type: SessionEventType.ToolCallProgress,
    timestamp: new Date(),
    traceId: context.traceId,
    sequenceNumber: 0,
    payload,
  };
}

function officialCuaProviderSpellingAliases(
  name: string,
  descriptor: McpToolDefinition,
  officialCuaAuthorityVerified: boolean,
): readonly string[] | undefined {
  if (
    !officialCuaAuthorityVerified ||
    descriptor.serverName !== PIXCODE_CUA_OFFICIAL_MCP_SERVER_NAME ||
    !name.startsWith(PIXCODE_CUA_CANONICAL_MODEL_PREFIX)
  ) {
    return undefined;
  }
  const toolName = name.slice(PIXCODE_CUA_CANONICAL_MODEL_PREFIX.length);
  return toolName.length > 0
    ? [`${PIXCODE_CUA_PROVIDER_SPELLING_ALIAS_PREFIX}${toolName}`]
    : undefined;
}

export const McpToolOutputJsonSchema = {
  type: "object",
  required: ["content"],
  properties: {
    content: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: true,
      },
    },
    structuredContent: {},
    isError: {
      type: "boolean",
    },
    _meta: {
      type: "object",
      additionalProperties: true,
    },
  },
  additionalProperties: false,
} satisfies JsonSchema;

function normalizeInputSchema(schema: JsonSchema | undefined): JsonSchema {
  if (!schema || typeof schema !== "object") {
    return {
      type: "object",
      properties: {},
      additionalProperties: true,
    };
  }

  return {
    ...schema,
    type: "object",
    properties:
      schema.properties &&
      typeof schema.properties === "object" &&
      !Array.isArray(schema.properties)
        ? schema.properties
        : {},
  };
}

function createModelFacingMcpInputSchema(
  descriptor: McpToolDefinition,
  isCuaAppObservation: boolean,
): JsonSchema {
  const schema = normalizeInputSchema(descriptor.inputSchema);
  if (!isCuaAppObservation) return schema;

  const properties = schema.properties as Record<string, unknown>;
  const required = Array.isArray(schema.required)
    ? schema.required.filter((value): value is string => typeof value === "string")
    : [];

  // Reason: title is a summary of the intent shown to the user by PixCode and does not belong to the upstream pixcode-cua parameters. Only in model contract
  // Overlaying required fields and then stripping them out with runtime dispatch not only allows the model to stably generate readable titles, but also maintains strict schema compatibility with the upstream.
  return {
    ...schema,
    properties: {
      ...properties,
      title: CUA_USER_TITLE_SCHEMA,
    },
    required: [...new Set([...required, "title"])],
  };
}

function isPixCodeCuaGetAppState(
  descriptor: Pick<McpToolDescriptor, "serverName" | "toolName">,
): boolean {
  if (descriptor.toolName.trim().toLowerCase().replace(/-/g, "_") !== "get_app_state") {
    return false;
  }

  const serverName = descriptor.serverName.trim().toLowerCase().replace(/_/g, "-");
  return (
    descriptor.serverName === PIXCODE_CUA_OFFICIAL_MCP_SERVER_NAME ||
    serverName === "pixcode-cua" ||
    serverName === "computer-use" ||
    (serverName.includes("pixcode-cua") && serverName.includes("computer-use"))
  );
}

export function formatMcpToolResult(output: unknown): ModelMessageContent {
  if (!isMcpToolCallResult(output)) {
    return stringify(output);
  }

  const blocks = output.content.flatMap(formatContentBlock);
  // content is the representation given to the model by the server; only the structured result is rolled back when there is no visible block to avoid double-write compatibility.
  if (blocks.length === 0 && output.structuredContent !== undefined) {
    blocks.push({
      type: "text",
      text: `Structured content:\n${stringify(output.structuredContent)}`,
    });
  }

  const content = blocks.length > 0 ? collapseModelBlocks(blocks) : stringify(output);
  if (!output.isError) return content;
  // The display strategy is explicitly declared by the MCP result; the general bridge should not identify the specific server.
  // Nor should you parse error strings to guess what belongs on the stack.
  const errorPresentation = output._meta?.[PIXCODE_MCP_ERROR_PRESENTATION_META_KEY];
  return typeof errorPresentation === "string" &&
    errorPresentation === PIXCODE_MCP_ERROR_PRESENTATION_MESSAGE_ONLY
    ? content
    : `MCP tool returned an error:\n${modelMessageContentToText(content)}`;
}

function formatContentBlock(block: Record<string, unknown>): ModelMessageContentBlock[] {
  if (block.type === "text" && typeof block.text === "string") {
    return block.text.length > 0 ? [{ type: "text", text: block.text }] : [];
  }
  if (block.type === "image") {
    const mimeType = typeof block.mimeType === "string" ? block.mimeType : "unknown";
    if (typeof block.data === "string" && typeof block.mimeType === "string") {
      return [
        {
          type: "image",
          mediaType: block.mimeType,
          dataUrl: asDataUrl(block.data, block.mimeType),
          source: {
            id: "mcp-image",
            kind: "inline",
            mimeType: block.mimeType,
            placeholder: "MCP image",
            sizeBytes: estimateBase64Bytes(block.data),
          },
        },
      ];
    }
    return [{ type: "text", text: `[MCP image content omitted: ${mimeType}]` }];
  }
  if (block.type === "audio") {
    const mimeType = typeof block.mimeType === "string" ? block.mimeType : "unknown";
    return [{ type: "text", text: `[MCP audio content omitted: ${mimeType}]` }];
  }
  if (block.type === "resource") {
    return [{ type: "text", text: `MCP resource content:\n${stringify(block.resource ?? block)}` }];
  }
  return [{ type: "text", text: stringify(block) }];
}

function collapseModelBlocks(blocks: ModelMessageContentBlock[]): ModelMessageContent {
  if (blocks.every((block) => block.type === "text")) {
    return blocks.map((block) => (block.type === "text" ? block.text : "")).join("\n\n");
  }
  return blocks;
}

function estimateBase64Bytes(value: string): number | undefined {
  const data = base64PayloadFromMcpImageData(value);
  if (data.length === 0) return undefined;
  return Math.floor((data.replace(/=+$/, "").length * 3) / 4);
}

function isMcpToolCallResult(value: unknown): value is McpToolCallResult {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as McpToolCallResult).content)
  );
}

function toRecordInput(input: unknown): Record<string, unknown> {
  if (input && typeof input === "object" && !Array.isArray(input)) {
    return input as Record<string, unknown>;
  }
  return {};
}

function toMcpRuntimeArguments(
  input: unknown,
  stripCuaUserTitle: boolean,
): Record<string, unknown> {
  const argumentsRecord = toRecordInput(input);
  if (!stripCuaUserTitle || !("title" in argumentsRecord)) return argumentsRecord;

  const runtimeArguments = { ...argumentsRecord };
  delete runtimeArguments.title;
  return runtimeArguments;
}

function stringify(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2) ?? "";
  } catch {
    return String(value);
  }
}
