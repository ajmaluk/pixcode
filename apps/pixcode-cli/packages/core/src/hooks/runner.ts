import {
  HookEventName,
  HookOnError,
  HookOutcome,
  SessionEventType,
  isCoreError,
  traceContextToLogContext,
  type HookExecutionDescriptor,
  type HookInput,
  type HookJSONOutput,
  type Logger,
  type SessionEvent,
} from "@pixcode/contracts";
import { mergeHookRunResult, processHookOutput } from "./output.js";
import { sanitizeHookDisplayText } from "./display-metadata.js";
import {
  HOOK_TIMEOUT_ABORT_REASON,
  createHookCancelledError,
  createHookTimeoutError,
  linkAbortSignal,
  matchesAnyHookMatcher,
  readHookErrorMessage,
  resolveHookDescriptor,
  resolveHookFailureOutcome,
  resolveHookRunAdmission,
  verifyHookBeforeDispatch,
} from "./runner-helpers.js";
import type {
  HookRegistration,
  HookCallbackDiagnostics,
  HookCallbackResult,
  HookRunOptions,
  HookRunResult,
  HookRunner,
  HookRunnerOptions,
} from "./types.js";

export class InMemoryHookRunner implements HookRunner {
  private readonly defaultTimeoutMs: number;
  private readonly emitEvent?: (event: SessionEvent) => Promise<void>;
  private readonly hooks: HookRegistration[];
  private readonly logger?: Logger;

  constructor(options: HookRunnerOptions = {}) {
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? 60000;
    this.emitEvent = options.emitEvent;
    this.hooks = [...(options.hooks ?? [])];
    this.logger = options.logger;
  }

  register(hook: HookRegistration): void {
    this.hooks.push(hook);
  }

  async run(input: HookInput, options: HookRunOptions = {}): Promise<HookRunResult> {
    const matchingHooks = this.hooks.filter(
      (hook) => hook.event === input.hookEventName && matchesAnyHookMatcher(options, hook.matcher),
    );
    const result: HookRunResult = {
      additionalContexts: [],
    };
    const hookInvocationId = crypto.randomUUID();

    // The skipLifecycle hook does not send events and cannot be counted in the client's hookCount waiting for completion.
    // Repair: First parse the admissions of all matchingHooks, and remove skipLifecycle from the participation list
    // After elimination, calculate clientVisibleHookCount to ensure hookCount === the actual number of hooks that will send events.
    //
    // Note: The admission results here are only used for skipLifecycle elimination and hookCount calculation——
    // Both depend on the stable attribute "whether the configuration is enabled". allowed Authorization decisions must not be inherited from this stage
    // Caching: When an event matches multiple sequentially executed Hooks, it occurs during the running of the previous Hook.
    // revoke / policy tightening / trust store reload must take effect immediately for Hooks that have not yet started.
    // Therefore resolveHookRunAdmission is re-called within the loop before each Hook is actually dispatched.
    const participatingHooks: { hook: HookRegistration }[] = [];
    for (const hook of matchingHooks) {
      const admission = resolveHookRunAdmission(hook, input, this.logger);
      if (admission.skipLifecycle) continue;
      participatingHooks.push({ hook });
    }

    const clientVisibleHookCount = participatingHooks.filter(
      ({ hook }) => resolveHookDescriptor(hook, this.defaultTimeoutMs, input).clientVisible,
    ).length;
    let clientVisibleHookIndex = 0;

    for (const [runtimeIndex, { hook }] of participatingHooks.entries()) {
      const descriptor = resolveHookDescriptor(hook, this.defaultTimeoutMs, input);
      const hookIndex = descriptor.clientVisible ? clientVisibleHookIndex++ : runtimeIndex;
      const hookRunId = crypto.randomUUID();
      const startedAt = Date.now();
      // Reparse authorization decisions before dispatch. Prescan results may be out of date - Preorder Hook
      // During execution, user revoke, administrator tightening policy or trust store reload will all change
      // in conclusion. The value of security revision is to perform boundary revalidation, and authorization decisions must not be cached.
      let admission = resolveHookRunAdmission(hook, input, this.logger);
      let verifyFailed = false;
      if (admission.allowed && hook.verifyBeforeDispatch) {
        // Project Hook entry script review (D24): revoke/policy tightening may occur during the waiting period, and must be verified again after passing the review.
        admission = await verifyHookBeforeDispatch(
          hook,
          input,
          hook.timeoutMs ?? this.defaultTimeoutMs,
          options.signal,
          this.logger,
        );
        if (admission.allowed) admission = resolveHookRunAdmission(hook, input, this.logger);
        else verifyFailed = true;
      }
      if (!admission.allowed) {
        // The entry script review of a trusted Hook failed (deleted, unreadable, content changed, timed out) and handled according to Hook error:
        // Missing scripts before repair will trigger onError: deny with non-zero exit. After the review is moved forward, it cannot be changed to silent release (the second round of CR requires confirmation).
        // Untrusted, revoked or user-interrupted are not considered errors and will not be intercepted.
        const denyReason =
          verifyFailed && !hook.async && !options.signal?.aborted
            ? resolveDenyOnErrorReason(
                hook,
                input,
                HookOutcome.Failed,
                admission.reasonCode ?? "workspace_hook_script_unavailable",
              )
            : undefined;
        if (denyReason !== undefined) {
          mergeHookRunResult(
            result,
            processHookOutput(input.hookEventName, preToolUseDenyOutput(denyReason)),
          );
        }
        await this.emitHookEvent(
          SessionEventType.HookRunBlocked,
          input,
          hookInvocationId,
          hookRunId,
          hookIndex,
          clientVisibleHookCount,
          hook,
          descriptor,
          startedAt,
          {
            durationMs: 0,
            errorCode: admission.reasonCode,
            outcome: HookOutcome.Blocked,
            ...(denyReason !== undefined
              ? { blockReason: denyReason }
              : admission.reasonCode
                ? { blockReason: sanitizeHookDisplayText(admission.reasonCode) }
                : {}),
          },
        );
        continue;
      }
      await this.emitHookEvent(
        SessionEventType.HookRunStarted,
        input,
        hookInvocationId,
        hookRunId,
        hookIndex,
        clientVisibleHookCount,
        hook,
        descriptor,
        startedAt,
      );

      if (hook.async) {
        // The life cycle of an async command is independent of the current turn; the output must not reverse the actions that have been continued.
        void this.runBackgroundHook({
          clientVisibleHookCount,
          descriptor,
          hook,
          hookIndex,
          hookInvocationId,
          hookRunId,
          input,
          parentSignal: options.signal,
          runtimeIndex,
          startedAt,
        }).catch((error) => {
          this.logger?.warn("Async hook lifecycle reporting failed", {
            ...traceContextToLogContext({
              traceId: input.traceId,
              sessionId: input.sessionId,
              turnId: input.turnId,
            }),
            error: error instanceof Error ? error.message : String(error),
            event: "hook.run.async_reporting_failed",
            hookEventName: input.hookEventName,
            hookIndex,
            module: "core.hooks",
            source: hook.source,
          });
        });
        continue;
      }

      try {
        const callbackResult = await this.runCallbackWithTimeout(
          hook,
          input,
          runtimeIndex,
          options.signal,
        );
        const { output, diagnostics } = unwrapHookCallbackResult(callbackResult);
        const durationMs = Date.now() - startedAt;
        const processed = processHookOutput(input.hookEventName, output);
        mergeHookRunResult(result, processed);
        const blocked =
          processed.permissionBehavior === "deny" ||
          processed.permissionRequestResult?.behavior === "deny" ||
          processed.preventContinuation ||
          processed.blockRequested;
        // The blocking reason must enter the persistent projection with the final event; only placing it in TurnResult/tooltip will
        // It is lost during replay or mobile recovery, and the user cannot determine which Hook intercepted the request from the Hooks details.
        const blockReason = blocked
          ? sanitizeHookDisplayText(
              processed.stopReason ??
                processed.hookPermissionDecisionReason ??
                (processed.permissionRequestResult?.behavior === "deny"
                  ? processed.permissionRequestResult.message
                  : undefined) ??
                "Hook blocked execution",
            )
          : undefined;
        const safeDiagnostics = blocked ? sanitizeHookDiagnostics(diagnostics) : undefined;
        if (!blocked) this.logAllowedToolCall(input, hook, hookIndex, durationMs);

        await this.emitHookEvent(
          blocked ? SessionEventType.HookRunBlocked : SessionEventType.HookRunCompleted,
          input,
          hookInvocationId,
          hookRunId,
          hookIndex,
          clientVisibleHookCount,
          hook,
          descriptor,
          startedAt,
          {
            durationMs,
            outcome: blocked ? HookOutcome.Blocked : HookOutcome.Success,
            ...(blockReason ? { blockReason } : {}),
            ...(safeDiagnostics?.errorMessage
              ? { errorMessage: safeDiagnostics.errorMessage }
              : {}),
            ...(safeDiagnostics?.stderrPreview
              ? { stderrPreview: safeDiagnostics.stderrPreview }
              : {}),
            ...(safeDiagnostics?.stdoutPreview
              ? { stdoutPreview: safeDiagnostics.stdoutPreview }
              : {}),
          },
        );
      } catch (error) {
        const durationMs = Date.now() - startedAt;
        const outcome = resolveHookFailureOutcome(error);
        const errorMessage = sanitizeHookDisplayText(readHookErrorMessage(error));
        // If the hook itself has an error, it will always be allowed (fail-open): a guard that reads a wrong field and crashes does not exist, and no one knows about it.
        // `onError: "deny"` makes this error the same as "hook intercepted with exit code 2" and passes it to the same deny path downstream.
        const denyReason = resolveDenyOnErrorReason(hook, input, outcome, errorMessage);
        if (denyReason !== undefined) {
          mergeHookRunResult(
            result,
            processHookOutput(input.hookEventName, preToolUseDenyOutput(denyReason)),
          );
        }
        await this.emitHookEvent(
          denyReason === undefined
            ? SessionEventType.HookRunFailed
            : SessionEventType.HookRunBlocked,
          input,
          hookInvocationId,
          hookRunId,
          hookIndex,
          clientVisibleHookCount,
          hook,
          descriptor,
          startedAt,
          {
            durationMs,
            errorCode: isCoreError(error) ? error.code : undefined,
            errorMessage,
            outcome: denyReason === undefined ? outcome : HookOutcome.Blocked,
            stderrPreview: errorMessage,
            ...(denyReason === undefined ? {} : { blockReason: denyReason }),
          },
        );

        this.logger?.warn("Hook execution failed", {
          ...traceContextToLogContext({
            traceId: input.traceId,
            sessionId: input.sessionId,
            turnId: input.turnId,
          }),
          durationMs,
          event: "hook.run.failed",
          hookEventName: input.hookEventName,
          hookIndex,
          matcher: hook.matcher,
          module: "core.hooks",
          ...(denyReason === undefined ? {} : { onError: HookOnError.Deny }),
          outcome,
          source: hook.source,
        });
      }
    }

    return result;
  }

  /**
   * Release also leaves traces: PreToolUse hooks configured by users, projects, and plug-ins record an info when a tool call is released. Originally there were only
   * Interception and failed placement, a guard that silently lets everything go is indistinguishable from "no guard installed" in the log. Built-in hooks are not remembered
   * (They are hung on other events and are of the same magnitude as the message flow); only generated on tool calls configured with PreToolUse hook.
   */
  private logAllowedToolCall(
    input: HookInput,
    hook: HookRegistration,
    hookIndex: number,
    durationMs: number,
  ): void {
    if (input.hookEventName !== HookEventName.PreToolUse) return;
    if (hook.sourceKind === undefined || hook.sourceKind === "internal") return;
    this.logger?.info("PreToolUse hook allowed tool call", {
      ...traceContextToLogContext({
        traceId: input.traceId,
        sessionId: input.sessionId,
        turnId: input.turnId,
      }),
      durationMs,
      event: "hook.run.allowed",
      hookIndex,
      matcher: hook.matcher,
      module: "core.hooks",
      source: hook.source,
      sourceKind: hook.sourceKind,
      toolCallId: input.toolCallId,
      toolName: input.toolName,
    });
  }

  private async runBackgroundHook(options: {
    clientVisibleHookCount: number;
    descriptor: HookExecutionDescriptor;
    hook: HookRegistration;
    hookIndex: number;
    hookInvocationId: string;
    hookRunId: string;
    input: HookInput;
    parentSignal: AbortSignal | undefined;
    runtimeIndex: number;
    startedAt: number;
  }): Promise<void> {
    const {
      clientVisibleHookCount,
      descriptor,
      hook,
      hookIndex,
      hookInvocationId,
      hookRunId,
      input,
      parentSignal,
      runtimeIndex,
      startedAt,
    } = options;
    try {
      await this.runCallbackWithTimeout(hook, input, runtimeIndex, parentSignal);
      await this.emitHookEvent(
        SessionEventType.HookRunCompleted,
        input,
        hookInvocationId,
        hookRunId,
        hookIndex,
        clientVisibleHookCount,
        hook,
        descriptor,
        startedAt,
        {
          durationMs: Date.now() - startedAt,
          outcome: HookOutcome.Success,
        },
      );
    } catch (error) {
      const durationMs = Date.now() - startedAt;
      const outcome = resolveHookFailureOutcome(error);
      const errorMessage = sanitizeHookDisplayText(readHookErrorMessage(error));
      await this.emitHookEvent(
        SessionEventType.HookRunFailed,
        input,
        hookInvocationId,
        hookRunId,
        hookIndex,
        clientVisibleHookCount,
        hook,
        descriptor,
        startedAt,
        {
          durationMs,
          errorCode: isCoreError(error) ? error.code : undefined,
          errorMessage,
          outcome,
          stderrPreview: errorMessage,
        },
      );
      this.logger?.warn("Async hook execution failed", {
        ...traceContextToLogContext({
          traceId: input.traceId,
          sessionId: input.sessionId,
          turnId: input.turnId,
        }),
        durationMs,
        event: "hook.run.async_failed",
        hookEventName: input.hookEventName,
        hookIndex,
        matcher: hook.matcher,
        module: "core.hooks",
        source: hook.source,
      });
    }
  }

  private async runCallbackWithTimeout(
    hook: HookRegistration,
    input: HookInput,
    hookIndex: number,
    parentSignal?: AbortSignal,
  ): Promise<HookJSONOutput | HookCallbackResult | void> {
    const timeoutMs = hook.timeoutMs ?? this.defaultTimeoutMs;
    const controller = new AbortController();
    const unlink = linkAbortSignal(parentSignal, controller);
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      return await new Promise<HookJSONOutput | HookCallbackResult | void>((resolve, reject) => {
        if (controller.signal.aborted) {
          reject(createHookCancelledError());
          return;
        }

        timer = setTimeout(() => {
          controller.abort(HOOK_TIMEOUT_ABORT_REASON);
          reject(createHookTimeoutError(timeoutMs));
        }, timeoutMs);
        timer.unref?.();

        controller.signal.addEventListener(
          "abort",
          () => {
            reject(
              controller.signal.reason === HOOK_TIMEOUT_ABORT_REASON
                ? createHookTimeoutError(timeoutMs)
                : createHookCancelledError(),
            );
          },
          { once: true },
        );

        Promise.resolve(hook.callback(input, { hookIndex, signal: controller.signal })).then(
          resolve,
          reject,
        );
      });
    } finally {
      if (timer) clearTimeout(timer);
      unlink();
    }
  }

  private async emitHookEvent(
    type: SessionEventType,
    input: HookInput,
    hookInvocationId: string,
    hookRunId: string,
    hookIndex: number,
    hookCount: number,
    hook: HookRegistration,
    descriptor: HookExecutionDescriptor,
    startedAt: number,
    extra: Partial<SessionEvent["payload"] & Record<string, unknown>> = {},
  ): Promise<void> {
    if (!this.emitEvent) return;
    await this.emitEvent({
      id: crypto.randomUUID() as any,
      sessionId: input.sessionId,
      turnId: input.turnId,
      type,
      timestamp: type === SessionEventType.HookRunStarted ? new Date(startedAt) : new Date(),
      traceId: input.traceId,
      sequenceNumber: 0,
      payload: {
        agentName: input.agentName,
        descriptor,
        hookEventName: input.hookEventName,
        hookIndex,
        hookCount,
        hookInvocationId,
        hookRunId,
        hookSource: hook.source,
        matcher: hook.matcher,
        requestId: "requestId" in input ? input.requestId : undefined,
        startedAt,
        toolCallId: "toolCallId" in input ? input.toolCallId : undefined,
        toolName: "toolName" in input ? input.toolName : undefined,
        ...extra,
      },
    });
  }
}

function unwrapHookCallbackResult(result: HookJSONOutput | HookCallbackResult | void): {
  output: HookJSONOutput | undefined;
  diagnostics: HookCallbackDiagnostics | undefined;
} {
  if (isHookCallbackResult(result)) {
    return { output: result.output, diagnostics: result.diagnostics };
  }
  return { output: result as HookJSONOutput | undefined, diagnostics: undefined };
}

function isHookCallbackResult(value: unknown): value is HookCallbackResult {
  return Boolean(
    value &&
    typeof value === "object" &&
    "kind" in value &&
    (value as { kind?: unknown }).kind === "hookCallbackResult",
  );
}

function sanitizeHookDiagnostics(
  diagnostics: HookCallbackDiagnostics | undefined,
): HookCallbackDiagnostics | undefined {
  if (!diagnostics) return undefined;
  const sanitize = (value: string | undefined): string | undefined => {
    const trimmed = value?.trim();
    return trimmed ? sanitizeHookDisplayText(trimmed).slice(0, 4000) : undefined;
  };
  const errorMessage = sanitize(diagnostics.errorMessage);
  const stderrPreview = sanitize(diagnostics.stderrPreview);
  const stdoutPreview = sanitize(diagnostics.stdoutPreview);
  if (!errorMessage && !stderrPreview && !stdoutPreview) return undefined;
  return {
    ...(errorMessage ? { errorMessage } : {}),
    ...(stderrPreview ? { stderrPreview } : {}),
    ...(stdoutPreview ? { stdoutPreview } : {}),
  };
}

export function createInMemoryHookRunner(options?: HookRunnerOptions): InMemoryHookRunner {
  return new InMemoryHookRunner(options);
}

/**
 * `onError: "deny"` only takes effect on PreToolUse and when the hook is actually run and an error occurs. User interruption does not count as an error:
 * Turning it into an interception makes "cancel" look like a policy rejection. Returns the reason for interception; returns undefined if not intercepted.
 */
function resolveDenyOnErrorReason(
  hook: HookRegistration,
  input: HookInput,
  outcome: HookOutcome,
  errorMessage: string,
): string | undefined {
  if (hook.onError !== HookOnError.Deny) return undefined;
  if (input.hookEventName !== HookEventName.PreToolUse) return undefined;
  if (outcome === HookOutcome.Cancelled) return undefined;
  return sanitizeHookDisplayText(
    `PreToolUse hook failed and its onError is "deny", so the tool call is blocked: ${errorMessage}`,
  );
}

/** Identical to the interception of exit code 2 (createExitCodeBlockOutput of configured-runner-callback.ts). */
function preToolUseDenyOutput(reason: string): HookJSONOutput {
  return {
    continue: false,
    reason,
    hookSpecificOutput: {
      hookEventName: HookEventName.PreToolUse,
      permissionDecision: "deny",
      permissionDecisionReason: reason,
    },
  };
}
