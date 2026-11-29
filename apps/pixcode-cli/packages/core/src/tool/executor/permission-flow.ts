import {
  CoreErrorType,
  createCoreError,
  isCoreError,
  traceContextToLogContext,
  type CollaborationMode,
  type PermissionBrokerResult,
  type PermissionRuleset,
  type TraceContext,
  type ToolExecutionSpanWriter,
} from "@pixcode/contracts";
import type { HookRunResult } from "../../hooks/index.js";
import type {
  ExecutableToolCall,
  ToolEntry,
  ToolRuntimePermissionCapabilityContext,
} from "../types.js";
import { resolveToolApproval } from "./approval-gate.js";
import { createErrorResult, createPermissionErrorResult } from "./errors.js";
import { emitPermissionDenied, emitPermissionResolved } from "./events.js";
import { applyPreToolPermissionDecision } from "./hook-flow.js";
import { applyMemoryFilePermission } from "./memory-file-permission.js";
import {
  resolveRuntimePermissionCapability,
  resolveRuntimePermissionContext,
} from "./permission-capability.js";
import { preparePermissionInput } from "./permission-input.js";
import { applyPermissionInputAdjustments } from "./permission-input-adjustments.js";
import { recheckPermissionHookModifiedInput } from "./permission-input-recheck.js";
import { requestPermissionResponse } from "./permission-request.js";
import {
  interpretPermissionResponse,
  type PermissionFlowResult,
  type PermissionResponseTransition,
} from "./permission-response.js";
import {
  loadProjectPermissionRuleset,
  applyGrantedPermissionUpdates,
} from "./permission-rules-persistence.js";
import { buildDefaultPermissionUpdates } from "./permission-suggestions.js";
import type { ToolExecutorDeps } from "./types.js";
import { summarizeInput } from "./utils.js";

const READ_TOOL_NAME = "Read";

type PermissionFlowContext = ToolRuntimePermissionCapabilityContext & {
  workingDirectory: string;
  workspaceRoot: string;
};

/**
 * It only determines whether Read is directly rejected by the mode or permission rules, and does not run hooks, confirm, or send events; the rules are only loaded once.
 * Read does not involve memory file write permission, so it does not go through applyMemoryFilePermission.
 */
export async function areReadsDeniedWithoutPrompt(
  deps: ToolExecutorDeps,
  filePaths: readonly string[],
  traceContext: TraceContext,
): Promise<boolean[]> {
  const entry = deps.registry.get(READ_TOOL_NAME);
  if (!entry) return filePaths.map(() => true);
  const mode = deps.getMode();
  const context = resolvePermissionFlowContext(deps, mode);
  const projectRules = await loadProjectPermissionRuleset(deps);
  return filePaths.map((filePath) => {
    const { decision } = checkStaticToolPermission(deps, {
      context,
      entry,
      executionInput: { file_path: filePath },
      mode,
      projectRules,
      toolName: READ_TOOL_NAME,
    });
    deps.logger?.debug("Tool permission evaluated without prompt", {
      ...traceContextToLogContext(traceContext),
      decision: decision.decision,
      event: "tool.permission.evaluated",
      mode,
      module: "core.tool.executor",
      reason: decision.reason,
      ruleId: decision.ruleId,
      toolName: READ_TOOL_NAME,
    });
    return decision.decision === "deny";
  });
}

function resolvePermissionFlowContext(
  deps: ToolExecutorDeps,
  mode: CollaborationMode,
  preparedContext?: ToolRuntimePermissionCapabilityContext,
): PermissionFlowContext {
  return {
    ...resolveRuntimePermissionContext(deps),
    ...preparedContext,
    mode,
    workingDirectory: preparedContext?.workingDirectory ?? deps.getWorkingDirectory(),
    workspaceRoot: preparedContext?.workspaceRoot ?? deps.getWorkspaceRoot(),
  };
}

// Static judgment of mode and permission rules; tool call and unconfirmed Read judgment are shared to ensure that the conclusions of both sides are consistent.
function checkStaticToolPermission(
  deps: ToolExecutorDeps,
  input: {
    context: PermissionFlowContext;
    entry: ToolEntry;
    executionInput: unknown;
    mode: CollaborationMode;
    projectRules: PermissionRuleset | null;
    toolName: string;
  },
) {
  const { context, entry, executionInput } = input;
  const rulePolicy = entry.resolvePermissionRulePolicy?.(executionInput, context);
  const decision = deps.permissionService.checkPermission(
    {
      toolName: input.toolName,
      input: executionInput,
      riskLevel: entry.metadata.riskLevel,
      mode: input.mode,
      planEnabled: deps.sessionModePort?.isPlanEnabled?.(),
      prePlanMode: deps.sessionModePort?.getPrePlanMode(),
      // Draft pre-approval shares the prepared cwd with the actual tool input and cannot be missed when merging Guarded.
      workingDirectory: context.workingDirectory,
    },
    resolveRuntimePermissionCapability(entry, executionInput, context),
    input.projectRules,
    rulePolicy,
  );
  return { decision, rulePolicy };
}

export async function resolveToolPermission(
  deps: ToolExecutorDeps,
  toolCall: ExecutableToolCall,
  entry: ToolEntry,
  executionInput: unknown,
  preToolHookResult: HookRunResult,
  mode: CollaborationMode,
  traceContext: TraceContext,
  signal?: AbortSignal,
  telemetry?: ToolExecutionSpanWriter,
  preparedContext?: ToolRuntimePermissionCapabilityContext,
): Promise<PermissionFlowResult> {
  const context = resolvePermissionFlowContext(deps, mode, preparedContext);
  let projectRules: PermissionRuleset | null;
  try {
    projectRules = await loadProjectPermissionRuleset(deps);
  } catch (error) {
    return {
      allowed: false,
      result: createErrorResult(
        toolCall,
        createCoreError(CoreErrorType.StorageError, "Failed to load project permission rules", {
          cause: error instanceof Error ? error : undefined,
          recoverable: true,
        }),
      ),
    };
  }
  let firstInput = true;
  let hooksAvailable = true;
  let permissionWaitMs = 0;
  // Root cause: Recursive reentry will rerun Hook and treat the question and answer answer as a new operation; explicit conversion only re-evaluates new input.
  while (true) {
    if (signal?.aborted)
      return {
        allowed: false,
        result: createErrorResult(
          toolCall,
          createCoreError(CoreErrorType.ToolCancelled, "Tool execution cancelled", {
            recoverable: true,
          }),
        ),
      };
    const { decision: staticDecision, rulePolicy } = checkStaticToolPermission(deps, {
      context,
      entry,
      executionInput,
      mode,
      projectRules,
      toolName: toolCall.name,
    });
    let decision = staticDecision;
    if (firstInput && decision.approvalMode !== "user-once") {
      decision = applyPreToolPermissionDecision(decision, preToolHookResult, mode);
    }
    firstInput = false;
    decision = applyMemoryFilePermission({
      decision,
      executionInput,
      memoryRoot: deps.getMemoryRoot?.(),
      toolName: toolCall.name,
      workingDirectory: context.workingDirectory,
      workspaceRoot: context.workspaceRoot,
    });
    // Reason for repair: The unified approval process lost the original log contract; the associated fields were restored, and the input still only recorded the structure summary.
    deps.logger?.debug("Tool permission evaluated", {
      ...traceContextToLogContext(traceContext),
      decision: decision.decision,
      event: "tool.permission.evaluated",
      inputSummary: summarizeInput(toolCall.input),
      mode,
      module: "core.tool.executor",
      reason: decision.reason,
      riskLevel: decision.riskLevel,
      ruleId: decision.ruleId,
      sideEffectScope: decision.sideEffectScope,
      status:
        decision.decision === "allow"
          ? "completed"
          : decision.decision === "ask"
            ? "waiting"
            : "failed",
      toolCallId: toolCall.id,
      toolName: toolCall.name,
    });
    if (decision.allowed) {
      telemetry?.setPermissionDecision(permissionWaitMs ? "granted" : "not_required");
      return { allowed: true, executionInput, permissionWaitMs };
    }
    if (decision.decision === "deny") {
      telemetry?.setPermissionDecision("denied");
      await emitPermissionDenied(deps, toolCall, decision.reason, traceContext);
      deps.logger?.warn("Tool permission denied", {
        ...traceContextToLogContext(traceContext),
        decision: decision.decision,
        event: "tool.permission.denied",
        mode,
        module: "core.tool.executor",
        reason: decision.reason,
        ruleId: decision.ruleId,
        status: "failed",
        toolCallId: toolCall.id,
        toolName: toolCall.name,
      });
      return {
        allowed: false,
        result: createPermissionErrorResult(toolCall, decision.reason, {
          mode,
          ruleId: decision.ruleId,
        }),
      };
    }

    // Tool preview can only control normal approval and cannot cover Guarded's single confirmation.
    const toolApproval =
      decision.approvalMode === "user-once"
        ? { gate: "ask" as const }
        : resolveToolApproval(deps, toolCall, entry, executionInput, traceContext);
    // It is determined that the built-in option policy (MCP query under Plan) overrides the policy declared by the tool.
    const approval =
      decision.optionsPolicy && toolApproval.gate === "ask"
        ? { ...toolApproval, optionsPolicy: decision.optionsPolicy }
        : toolApproval;
    if (approval.gate === "proceed") {
      telemetry?.setPermissionDecision("not_required");
      return { allowed: true, executionInput, permissionWaitMs };
    }

    const requestId = "perm_" + crypto.randomUUID();
    const startedAt = Date.now();
    const suggestedPermissionUpdates =
      decision.approvalMode === "user-once"
        ? []
        : (rulePolicy?.suggestedPermissionUpdates ??
          buildDefaultPermissionUpdates(
            toolCall.name,
            executionInput,
            entry.permissionCapabilityGroup,
          ));
    telemetry?.markPermissionRequested();
    let transition: PermissionResponseTransition;
    let resolved: PermissionBrokerResult;
    try {
      let outcome = await requestPermissionResponse({
        deps,
        toolCall,
        input: executionInput,
        decision,
        mode,
        requestId,
        traceContext,
        suggestedPermissionUpdates,
        approval,
        runHooks: hooksAvailable && decision.approvalMode !== "user-once",
        signal,
      });
      hooksAvailable = false;
      let rewrite: PermissionResponseTransition | undefined;
      // Non-guarded retains the published Hook/project/Memory scope and authorization semantics.
      if (mode !== "guarded" && outcome.source === "hook" && outcome.result.decision === "modify") {
        const normalized = preparePermissionInput(
          outcome.result.modifiedInput ?? executionInput,
          entry,
          deps,
        );
        const recheck = recheckPermissionHookModifiedInput({
          context,
          deps,
          entry,
          mode,
          modifiedInput: normalized,
          projectRules,
          toolCall,
        });
        if (recheck.permissionDecision?.decision === "ask") {
          // The old branch calls the broker again with the same requestId, and a late response may approve the new input.
          // The original project/Memory re-judgment scope is retained, and the life cycle is changed to the same End→New transformation.
          rewrite = { kind: "rewrite", input: normalized };
        } else {
          executionInput = normalized;
          outcome = {
            source: "hook",
            result: {
              ...outcome.result,
              modifiedInput: undefined,
              decision: recheck.permissionDecision?.decision === "deny" ? "deny" : "allow",
              reason: recheck.permissionDecision?.reason ?? outcome.result.reason,
            },
          };
        }
      }
      transition =
        rewrite ??
        interpretPermissionResponse({
          deps,
          toolCall,
          entry,
          input: executionInput,
          mode,
          decision,
          outcome,
          requestId,
        });
      resolved = { ...outcome.result, resolvedAt: outcome.result.resolvedAt ?? new Date() };
    } catch (error) {
      const coreError = isCoreError(error)
        ? error
        : createCoreError(
            mode === "guarded" ? CoreErrorType.ToolExecutionFailed : CoreErrorType.PermissionDenied,
            "Permission request failed",
            {
              cause: error instanceof Error ? error : undefined,
              context: { requestId, toolCallId: toolCall.id, toolName: toolCall.name },
              recoverable: true,
            },
          );
      resolved = { decision: "deny", reason: coreError.message, resolvedAt: new Date() };
      transition = {
        kind: "complete",
        result: { allowed: false, result: createErrorResult(toolCall, coreError) },
      };
    }
    permissionWaitMs += Math.max(0, Date.now() - startedAt);
    // Only here ends the request: verification error, cancellation, rewrite and normal response all send a final state.
    await emitPermissionResolved(deps, toolCall, requestId, resolved, traceContext);
    deps.logger?.info("Tool permission resolved", {
      ...traceContextToLogContext(traceContext),
      event: "tool.permission.resolved",
      module: "core.tool.executor",
      requestId,
      mode,
      ruleId: decision.ruleId,
      decision: resolved.decision,
      reason: resolved.reason,
      status:
        resolved.decision === "allow" || resolved.decision === "modify" ? "completed" : "failed",
      toolCallId: toolCall.id,
      toolName: toolCall.name,
    });
    if (transition.kind === "rewrite") {
      executionInput = transition.input;
      continue;
    }
    const result = transition.result;
    telemetry?.setPermissionDecision(result.allowed ? "granted" : "denied");
    if (!result.allowed) return result;
    if (signal?.aborted)
      return {
        allowed: false,
        result: createErrorResult(
          toolCall,
          createCoreError(CoreErrorType.ToolCancelled, "Tool execution cancelled", {
            recoverable: true,
          }),
        ),
      };
    const updateFailure = await applyGrantedPermissionUpdates({
      deps,
      permissionUpdates: resolved.permissionUpdates,
      requestId,
      sessionPermissionUpdates: resolved.sessionPermissionUpdates,
      toolCall,
      traceContext,
    });
    if (updateFailure) return { allowed: false, result: updateFailure };
    const adjusted = applyPermissionInputAdjustments({
      deps,
      entry,
      toolCall,
      executionInput: result.executionInput,
      adjustments: resolved.inputAdjustments,
      traceContext,
    });
    if (!adjusted.ok) return { allowed: false, result: adjusted.result };
    return {
      ...result,
      executionInput: adjusted.executionInput,
      permissionWaitMs,
      ...(adjusted.applied === undefined ? {} : { inputAdjustments: adjusted.applied }),
    };
  }
}
