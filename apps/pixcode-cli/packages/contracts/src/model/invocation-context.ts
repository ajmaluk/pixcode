import type { RequestVerificationReason } from "@pixcode/shared";
import { AsyncLocalStorage } from "node:async_hooks";
import type { PixCodeProviderAccountAccess } from "@pixcode/shared";
import type { ModelApiCallObservation } from "../telemetry/index.js";
import type { TraceContext } from "../tracing/tracer.js";
import type {
  ModelRequestAdmission,
  ModelRequestSessionType,
  ModelRetryBudget,
  ModelStatusSink,
  ModelStreamRecoveryStatus,
} from "./index.js";

/**
 * Capability tags used by the session, the adapter writes the attribution header `x-pixcode-session-features`
 * (docs/design/v2/model/session-features-header.md).
 * The vocabulary list is only appended and not renamed; obsolete tags retain constants and do not reuse names. Value must be lowercase snake_case.
 */
export const ModelRequestSessionFeature = {
  /** The model code calls the browser runtime via node_repl, regardless of success or failure; the old path (core built-in js tool) is not used. */
  BrowserUse: "browser_use",
  /** The model code calls the Computer Use runtime via node_repl, or calls the older computer-use MCP tool, regardless of success or failure. */
  ComputerUse: "computer_use",
  /**
   * The official command endpoint receives a request to create a Sites deployment for this session (`POST /api/v1/sites/{siteId}/deployments`),
   * Don't look at the results.
   */
  SiteDeploy: "site_deploy",
  /** The model calls ToolSearch (named LocalToolSearch in local mode) and executes successfully. */
  ToolSearchCalled: "tool_search_called",
  /** The actual effective mode of ToolSearch requested by the main loop is local. */
  ToolSearchLocal: "tool_search_local",
  /** The actual effective mode of ToolSearch requested by the main loop is native. */
  ToolSearchNative: "tool_search_native",
  /** The model calls CreateWorkflow and successfully starts the background run. */
  WorkflowAuto: "workflow_auto",
  /**
   * The model calls CreateWorkflow and has settlement results, regardless of success or failure; permission denied (permission_denied) and the tool is not registered
   * (tool_not_found) does not count. Appears with WorkflowAuto on successful launch.
   */
  WorkflowAutoAttempt: "workflow_auto_attempt",
  /** Built-in `/workflow` commands entered by the user are expanded into workflow templates. */
  WorkflowCmd: "workflow_cmd",
} as const;

export type ModelRequestSessionFeature =
  (typeof ModelRequestSessionFeature)[keyof typeof ModelRequestSessionFeature];

const MODEL_REQUEST_SESSION_FEATURE_VALUES: ReadonlySet<string> = new Set(
  Object.values(ModelRequestSessionFeature),
);

export function isModelRequestSessionFeature(value: unknown): value is ModelRequestSessionFeature {
  return typeof value === "string" && MODEL_REQUEST_SESSION_FEATURE_VALUES.has(value);
}

/**
 * Call-level execution information between Runtime and Adapter.
 *
 * It does not belong to the business ModelRequest and does not allow ordinary callers to change the provider or model identity based on it.
 * Runtime is only set at unified model call boundaries, and Adapter reads within the same asynchronous call chain.
 */
export interface ModelInvocationContext {
  metadata?: Record<string, unknown>;
  modelCall?: ModelApiCallObservation;
  modelRequestSessionType?: ModelRequestSessionType;
  /**
   * This session has used capability tags; the runtime layer reads the current set of owners on each call. Adapter writes controlled attribution
   * header, provider static headers are not allowed to be overridden; default or empty collection is not sent.
   */
  modelRequestSessionFeatures?: readonly ModelRequestSessionFeature[];
  /** Retry the budget gear; the runtime is determined by taskType, and the adapter relaxes the abandonment conditions for transient failures accordingly. */
  modelRetryBudget?: ModelRetryBudget;
  /** Admission port; runtime is brought in from deps, and the adapter tries to acquire first every time. */
  modelRequestAdmission?: ModelRequestAdmission;
  statusSink?: ModelStatusSink;
  traceContext?: TraceContext;
  streamIdleTimeoutRetryNumber?: number;
  streamRecovery?: ModelStreamRecoveryStatus;
  preserveProviderStreamBoundaries?: boolean;
  refreshRuntimeHeadersBeforeAttempt?: (input: {
    accountAccess?: PixCodeProviderAccountAccess;
    expectedAccountScope?: string;
    rejectedProjectTokenFingerprint?: string;
    attempt: number;
    reason?: RequestVerificationReason;
    abortSignal?: AbortSignal;
    providerId: string;
    modelId: string;
    traceContext?: TraceContext;
  }) => Promise<{
    headersApplied: boolean;
    requestAuth?: ModelRequestAuth;
  }>;
}

/** Adapter dynamic authentication material used for a single physical request attempt. */
export interface ModelRequestAuth {
  accountScope?: string;
  apiKey?: string;
  apiKeyId?: string;
  headers?: Record<string, string>;
}

export interface ModelRequestAuthSourceInput {
  attempt: number;
  abortSignal?: AbortSignal;
  providerId: string;
  modelId: string;
  traceContext?: TraceContext;
}

/** Execution scope authentication source that is bound when the Model is created and parsed before each physical request attempt. */
export interface ModelRequestAuthSource {
  resolve(input: ModelRequestAuthSourceInput): Promise<ModelRequestAuth | undefined>;
}

export interface ModelRequestDependencies {
  /** The existence of the attribute indicates that the current Model must obtain request-level authentication; if the Source is missing, it is also fail-closed. */
  requestAuth?: {
    source?: ModelRequestAuthSource;
  };
}

const modelInvocationStorage = new AsyncLocalStorage<ModelInvocationContext>();

export function getCurrentModelInvocationContext(): ModelInvocationContext | undefined {
  return modelInvocationStorage.getStore();
}

export function runWithModelInvocationContext<T>(context: ModelInvocationContext, run: () => T): T {
  const result = modelInvocationStorage.run(context, run);
  if (!isAsyncIterable(result)) return result;

  const source = result;
  return {
    [Symbol.asyncIterator]() {
      const iterator = source[Symbol.asyncIterator]();
      return {
        next: (value?: unknown) =>
          modelInvocationStorage.run(context, () => iterator.next(value as never)),
        return: (value?: unknown) =>
          modelInvocationStorage.run(context, () =>
            iterator.return
              ? iterator.return(value as never)
              : Promise.resolve({ done: true, value }),
          ),
        throw: (error?: unknown) =>
          modelInvocationStorage.run(context, () =>
            iterator.throw ? iterator.throw(error) : Promise.reject(error),
          ),
      };
    },
  } as T;
}

function isAsyncIterable(value: unknown): value is AsyncIterable<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    Symbol.asyncIterator in value &&
    typeof (value as AsyncIterable<unknown>)[Symbol.asyncIterator] === "function"
  );
}
