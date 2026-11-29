// Presentation layer schema of pixcode-protocol-v4 toolCall.
// Detached from rows.ts: rows.ts triggers oxlint max-lines(400) after the increments on both sides are superimposed.
// This file only contains a pure display union that does not depend on rowBaseFields. rows.ts depends on it in one direction and has no loop.
import { z } from "zod";
import { bashOutputDisplaySchema } from "../bash-output-display.js";
import { timestampSchema } from "./core.js";
import { OFFICIAL_MCP_TOOL_ERROR_CODES } from "../official-mcp-tool-error.js";
import { cuaRequestAccessStatusSchema } from "./cuaPermission.js";
import { mcpToolDisplayUiSchema } from "../mcp-apps/schemas.js";
import { toolCallCreateWorkflowDisplaySchema } from "./create-workflow-display.js";
import {
  toolCallEvalWorkflowSnippetDisplaySchema,
  toolCallGetWorkflowRunDisplaySchema,
  toolCallListModelsDisplaySchema,
  toolCallListWorkflowRunsDisplaySchema,
  toolCallSavedWorkflowListDisplaySchema,
  toolCallResumeWorkflowRunDisplaySchema,
} from "./workflow-observation-display.js";

// toolCall's structured display model of final state output (port from feat; CUA tool depends on kind: "cua" branch
// errorCode/suggestedAction/media(screenshot) and other structured content is brought to the renderer). before consume-main
// Missing this union + toolOutputSchema.display field - the protocol layer zod verification will display the entire display issued by the agent
// strip, the UI will never be able to get display?.kind==="cua", and the CUA tool call will degenerate into fallback rendering.
export const toolResultDisplaySchema = z.discriminatedUnion("kind", [
  bashOutputDisplaySchema,
  z.object({
    kind: z.literal("file_diff"),
    filePath: z.string().min(1),
    additions: z.number().int().nonnegative(),
    deletions: z.number().int().nonnegative(),
    structuredPatch: z.array(
      z.object({
        oldStart: z.number().int(),
        oldLines: z.number().int(),
        newStart: z.number().int(),
        newLines: z.number().int(),
        lines: z.array(z.string()),
      }),
    ),
    truncated: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal("local_agent_message"),
    status: z.enum(["success", "failed"]),
    error: z.string().optional(),
    message: z.string().optional(),
  }),
  z.object({
    kind: z.literal("task_stop"),
    taskId: z.string().min(1),
    taskType: z.string().min(1),
    command: z.string().min(1).optional(),
    message: z.string().min(1),
    truncated: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal("task_output"),
    retrievalStatus: z.enum(["success", "not_ready", "timeout"]),
    taskStatus: z.string().min(1).max(64).optional(),
    output: z.string().min(1).max(2_000).optional(),
    truncated: z.literal(true).optional(),
  }),
  z.object({
    kind: z.literal("respond_to_coordinator"),
    status: z.enum(["success", "failed"]),
  }),
  z.object({
    kind: z.literal("cua"),
    schemaVersion: z.literal(1),
    toolName: z.string().min(1),
    status: z.enum(["success", "failed"]),
    // The old v1 snapshot once carried ToolCallRow.input repeatedly; it will only continue to be accepted for historical playback.
    input: z.string().optional(),
    structuredContent: z.string().optional(),
    text: z.string().optional(),
    errorCode: z.string().optional(),
    suggestedAction: z.string().optional(),
    permissionStatus: cuaRequestAccessStatusSchema.optional(),
    targetApp: z
      .object({
        schemaVersion: z.literal(1),
        displayName: z.string().trim().min(1).max(512).optional(),
        iconLocators: z
          .array(
            z.discriminatedUnion("kind", [
              z
                .object({
                  kind: z.literal("darwin-bundle-id"),
                  value: z.string().trim().min(1).max(512),
                })
                .strict(),
              z
                .object({
                  kind: z.literal("windows-executable-path"),
                  value: z.string().trim().min(1).max(32_768),
                })
                .strict(),
              z
                .object({
                  kind: z.literal("windows-aumid"),
                  value: z.string().trim().min(1).max(512),
                })
                .strict(),
            ]),
          )
          .max(3),
      })
      .strict()
      .optional(),
    media: z
      .array(
        z.object({
          mimeType: z.string().min(1),
          data: z.string().min(1).max(349_528).optional(),
          artifactUri: z.string().min(1).optional(),
        }),
      )
      .max(4)
      .optional(),
    truncated: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal("mcp_tool"),
    serverName: z.string().min(1).max(256),
    toolName: z.string().min(1).max(256),
    description: z
      .string()
      .min(1)
      .max(4 * 1024)
      .optional(),
    // Same origin as toolCallMcpDisplaySchema: if not declared here, zod will issue the agent as unavailable
    // Silently strip is removed, and the official MCP quota prompt is invalid on the v4 link (same as the pitfall of display strip at the top of this document).
    unavailable: z
      .object({ code: z.enum(OFFICIAL_MCP_TOOL_ERROR_CODES) })
      .strict()
      .optional(),
    // Plug-in UI metadata; reused with mcpToolResultDisplayPayloadSchema of CLI contracts, see mcp-apps/schemas.ts.
    ui: mcpToolDisplayUiSchema.optional(),
  }),
  // buildToolOutput inserts the CLI side ToolResultDisplayPayload into toolOutput.display as it is,
  // And this union is strict - create_workflow is not among the members, and the display of CreateWorkflow will be replaced by the entire section.
  // Reject/stripped, the tool card degrades into plain text. The member tables on both sides must be synchronized (same as contracts
  // toolResultDisplayPayloadSchema), so directly reuse the same schema on the toolCall side.
  toolCallCreateWorkflowDisplaySchema,
  // Five display kind + ResumeWorkflowRun recovery cards for observation workflow tools (same as above: with contracts
  // Side synchronization, missing member = whole block stripped).
  toolCallGetWorkflowRunDisplaySchema,
  toolCallListWorkflowRunsDisplaySchema,
  toolCallEvalWorkflowSnippetDisplaySchema,
  toolCallSavedWorkflowListDisplaySchema,
  toolCallListModelsDisplaySchema,
  toolCallResumeWorkflowRunDisplaySchema,
]);
export type ToolResultDisplay = z.infer<typeof toolResultDisplaySchema>;

// §4.4.5 toolCall. The final state output is uniformly head+tail truncated (R-10) for all outputs, and truncated.ref is pulled when needed.
//
// ⚠ display has no gate at the envelope level (`.optional().catch(undefined)`): parsing it will degenerate into "This card does not have
// Load" instead of failing the entire row, the entire frame, or the entire subscription. Four embedding points share this rule—this document’s
// toolOutputSchema, toolCallRow of rows.ts, confirmation preview of snapshot.ts, workflow-row-meta.ts
// Startup line graph; spec see docs/v4-refactor/10-protocol-spec.md §4.4.5 and
// docs/v4-refactor/04-sync-and-recovery.md Closure Rule 11.
//
// Root cause (2026-09-21, sess_4142de31): display is a decoration load, but it grows in the key envelope of liveness. CLI gives
// Two lineage keys are added to the run line of `list_workflow_runs`, and the mirror on this side cannot keep up → the entire frame is
// `proto.frameAssemblyInvalidPayload` reject → recovery ladder retry on same content → session stuck at
// `fault.subscription.recoveryFailed`; and each snapshot replays the same inventory load, and the session never heals itself. Same accident
// 2026-09-17 This has happened once (`providerStop` of `get_workflow_run`), and only that field was modified at that time.
//
// Strictness has not been lost, just returned to the layer where it should be: rendering side readToolResultDisplay
// (packages/ui/src/ToolCallBlocks/toolResultDisplay.ts) It is originally parsed strictly according to kind one by one. If it fails,
// Returning undefined, the card degenerates into plain text - this is exactly the behavior that the spec has always promised. The door on the envelope level is the second door that is repeated.
// Door, the only unique effect is to kill the session.
//
// Member schemas are still `.strict()`: they define "shapes recognized by this client", catch only downgrades "not recognized" from fatal to
// No card. The price is that skew becomes silent, and the compensation method is parity testing on the construction side and the mirror side, rather than letting online subscriptions discover it.
export const toolOutputSchema = z.object({
  text: z.string(),
  display: toolResultDisplaySchema.optional().catch(undefined),
  truncated: z
    .object({
      totalBytes: z.number(),
      ref: z.string(),
    })
    .optional(),
});
export type ToolOutput = z.infer<typeof toolOutputSchema>;

// The progress of the tool running (): MCP `notifications/progress` is projected onto the line via the ToolCallProgress event.
// Fraction is inferred from payload progress/total (do not fill in when total is missing); bytes / previewLine is reserved for shell output progress.
export const toolProgressSchema = z.object({
  bytes: z.number().optional(),
  previewLine: z.string().optional(),
  fraction: z.number().min(0).max(1).optional(),
  total: z.number().optional(),
  message: z.string().max(200).optional(),
  updatedAt: timestampSchema,
});
export type ToolProgress = z.infer<typeof toolProgressSchema>;

/**
 * The target application identity of the node_repl cell (Computer Use tool card icon). with CLI contracts
 * `nodeReplCuaAppDisplaySchema` must be in the same set - strict on both sides. One missing field will strip off the entire display.
 */
const toolCallNodeReplCuaAppDisplaySchema = z
  .object({
    appKey: z.string().trim().min(1).max(2_048),
    displayName: z.string().trim().min(1).max(512).optional(),
  })
  .strict();

const toolCallNodeReplImageDisplaySchema = z
  .object({
    kind: z.literal("node_repl_images"),
    // images Optional: CUA’s pure action cell does not have screenshots, but it still needs to carry the app identity. The kind name remains unchanged,
    // Changing the name will cause the entire persisted row to fail validation in this strict union.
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
      .max(2)
      .optional(),
    app: toolCallNodeReplCuaAppDisplaySchema.optional(),
    truncated: z.boolean().optional(),
    source: z.literal("browser_turn_end").optional(),
  })
  .strict();

const toolCallTaskOutputDisplaySchema = z
  .object({
    kind: z.literal("task_output"),
    retrievalStatus: z.enum(["success", "not_ready", "timeout"]),
    taskStatus: z.string().min(1).max(64).optional(),
    output: z.string().min(1).max(2_000).optional(),
    truncated: z.literal(true).optional(),
  })
  .strict();

const toolCallRespondToCoordinatorDisplaySchema = z
  .object({
    kind: z.literal("respond_to_coordinator"),
    status: z.enum(["success", "failed"]),
  })
  .strict();

const toolCallMcpDisplaySchema = z
  .object({
    kind: z.literal("mcp_tool"),
    serverName: z.string().min(1).max(256),
    toolName: z.string().min(1).max(256),
    description: z
      .string()
      .min(1)
      .max(4 * 1024)
      .optional(),
    /**
     * A structured identifier issued by the official Server MCP when it determines that this call is unavailable (limit exhausted/no coding plan).
     * The CLI side is only populated when the official source + isError, and the UI prompts above the input box accordingly.
     * mcpToolResultDisplayPayloadSchema must be synchronized with CLI contracts - strict on both sides,
     * Adding one less point will cause the entire row to fail the verification.
     */
    unavailable: z
      .object({ code: z.enum(OFFICIAL_MCP_TOOL_ERROR_CODES) })
      .strict()
      .optional(),
    ui: mcpToolDisplayUiSchema.optional(),
  })
  .strict();

export const toolCallDisplaySchema = z.discriminatedUnion("kind", [
  toolCallNodeReplImageDisplaySchema,
  toolCallTaskOutputDisplaySchema,
  toolCallRespondToCoordinatorDisplaySchema,
  toolCallMcpDisplaySchema,
  toolCallCreateWorkflowDisplaySchema,
  toolCallGetWorkflowRunDisplaySchema,
  toolCallListWorkflowRunsDisplaySchema,
  toolCallEvalWorkflowSnippetDisplaySchema,
  toolCallSavedWorkflowListDisplaySchema,
  toolCallListModelsDisplaySchema,
  toolCallResumeWorkflowRunDisplaySchema,
]);
export type ToolCallDisplay = z.infer<typeof toolCallDisplaySchema>;
