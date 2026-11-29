import {
  modelDescriptorOf,
  type ModelRequestSessionType,
  type ModelRetryBudget,
} from "@pixcode/contracts";
import {
  CoreErrorType,
  createCoreError,
  getCurrentModelInvocationContext,
  runWithModelInvocationContext,
  type Model,
  type ModelInvocationContext,
  type ModelRequest,
} from "../deps.js";
import type { AgentRuntimeInternal } from "../internal.js";
import type { RuntimeModelFactoryInput } from "../types.js";
import {
  resolveModelRequestSessionTypeFromTaskType,
  resolveModelRetryBudgetFromTaskType,
} from "./model-request-session-type.js";
import { getOffPeakModelBinding } from "../off-peak/model-binding.js";
import { readSessionFeatures } from "../session-features/contract.js";

export function createRuntimeModel(
  runtime: AgentRuntimeInternal,
  input: Omit<RuntimeModelFactoryInput, "selection"> & {
    selection: RuntimeModelFactoryInput["selection"] | undefined;
    scope?: "session" | "workspace";
    /**
     * Overrides the retry budget parsed by taskType, is only bound to the handle created this time, and does not enter Factory input.
     * Currently only execution scope Selection declared with selectionFallback uses single-attempt.
     */
    retryBudget?: ModelRetryBudget;
  },
): Model {
  const { retryBudget, scope = "session", ...factoryInput } = input;
  // Unbound Session can restore the history; missing selections are only rejected at the execution entry, and the Factory contract is still strict.
  if (!factoryInput.selection) {
    throw createCoreError(CoreErrorType.ConfigurationError, "Select a model before continuing", {
      recoverable: true,
    });
  }
  const model = withRuntimeInvocationLayer(
    runtime,
    runtime.modelFactory({ ...factoryInput, selection: factoryInput.selection }),
    scope === "workspace"
      ? "other"
      : resolveModelRequestSessionTypeFromTaskType(runtime.config.taskType),
    retryBudget,
    // Workspace independent requests will borrow the runtime of a session in the same workspace and cannot carry the capability tag of that session.
    scope !== "workspace",
  );
  return getOffPeakModelBinding(input.requestDependencies)?.wrap(model) ?? model;
}

/**
 * runtime layer calling context.
 *
 * The admission port and retry budget answer "who is adjusting" (which manager manages this runtime and how many retries are allowed), not
 * "Why adjust" (agent step / web_search / compact / title). Design gaps: if they are only in the turn step
 * Injected into the calling context, WebSearch / WebFetch processing / compression / title sidecar and other nine places only set "why to adjust"
 * All call points bypassed the gate - in the actual measured scenario, the manager could not see two-thirds of 429. Now these two fields are in the handle
 * The factory is bound once; the merging sequence of `withModelInvocationContext` allows this layer to overwhelm the calling layer, and there is no call-by-call exit:
 * A runtime that is not subject to gate constraints does not have access ports.
 */
function withRuntimeInvocationLayer(
  runtime: AgentRuntimeInternal,
  model: Model,
  sessionType: ModelRequestSessionType,
  retryBudget: ModelRetryBudget | undefined,
  includeSessionFeatures: boolean,
): Model {
  const layer: ModelInvocationContext = {
    // Reason: Title, Memory, and tool calls have overwritten other according to their purpose, and the host classification has been lost.
    // The session type is uniformly bound to the handle; workspace independent requests remain other even if they borrow the session runtime.
    modelRequestSessionType: sessionType,
    // Execution handles with a rollback statement are explicitly passed into single-attempt, and the rest inherit the taskType default budget.
    modelRetryBudget: retryBudget ?? resolveModelRetryBudgetFromTaskType(runtime.config.taskType),
    ...(runtime.modelRequestAdmission === undefined
      ? {}
      : { modelRequestAdmission: runtime.modelRequestAdmission }),
  };
  // The session capability label is added in the middle of the session, and the parent handle reused by turn model and subagent will be held for a long time, so every time it is called
  // The current collection of owner is read when the handle is created, and the snapshot is not saved when the handle is created. Explicitly write undefined: Do not let the calling layer bring in other values.
  return withOutermostRuntimeLayer(model, () => {
    const features = includeSessionFeatures ? readSessionFeatures(runtime) : [];
    return {
      ...layer,
      modelRequestSessionFeatures: features.length === 0 ? undefined : features,
    };
  });
}

/**
 * Whether there is already a runtime layer in effect in this call chain (outer layer = the runtime that actually initiates the call).
 *
 * Reason for repair: When subagent inherits the parent model, it directly reuses the handle handed over by the parent runtime (`createInheritedSubagentModelFactory`).
 * The handle has the parent's runtime layer tied to it. After the sub-runtime is wrapped in another layer, it is moved closer to the adapter according to the merging order of "this layer overrides the calling layer".
 * The parent layer will overwrite the child layer - the access port, retry budget and session type of the child runtime are all invalid: the subagent's request takes the parent's
 * observer (does not queue, does not look at Retry-After), and the session type is also marked as main. Therefore, the runtime layer is changed to **outer layer first**:
 * When the outer layer has taken effect, the inner layer is transparently transmitted as it is; the runtime layer has been laminated through the calling layer unchanged.
 *
 * The marker is placed in the calling context itself (module-private Symbol key), not in another AsyncLocalStorage: the inner layer may be
 * **Delayed** call - the streamText wrapped in off-peak is an async generator, and it will not be called until the first next(), await ticket exchange
 * Only call the inner layer. Only the calling context will cross the next() boundary via the iterator wrapper of `runWithModelInvocationContext`;
 * The individual ALS is already empty at that point, and the parent layer will re-cover the child layer (MR !3127 review CR-01). The rest of the packaging layers are
 * `{ ...current, ...own }` merges the context, and the object expansion will bring the Symbol key, so the mark is passed all the way to the inner layer.
 */
const RUNTIME_LAYER_APPLIED: unique symbol = Symbol("runtimeLayerApplied");

type MarkedInvocationContext = ModelInvocationContext & { [RUNTIME_LAYER_APPLIED]?: true };

function withOutermostRuntimeLayer(
  model: Model,
  resolveLayer: () => ModelInvocationContext,
): Model {
  const call = <T>(run: () => T): T => {
    const current = getCurrentModelInvocationContext() as MarkedInvocationContext | undefined;
    if (current?.[RUNTIME_LAYER_APPLIED] === true) return run();
    const marked: MarkedInvocationContext = {
      ...current,
      ...resolveLayer(),
      [RUNTIME_LAYER_APPLIED]: true,
    };
    return runWithModelInvocationContext(marked, run);
  };
  const wrapped: Model = {
    providerId: model.providerId,
    modelId: model.modelId,
    displayName: model.displayName,
    properties: model.properties,
    requestCapabilities: model.requestCapabilities,
    optionSpecs: model.optionSpecs,
    options: model.options,
    bind(options) {
      return withOutermostRuntimeLayer(model.bind(options), resolveLayer);
    },
    generateText(request) {
      return call(() => model.generateText(request));
    },
    streamText(request) {
      return call(() => model.streamText(request));
    },
  };
  return Object.freeze(wrapped);
}

export function withModelInvocationContext(
  model: Model,
  createContext: (request: ModelRequest) => ModelInvocationContext,
): Model {
  const wrapped: Model = {
    ...modelDescriptorOf(model),
    bind(options) {
      return withModelInvocationContext(model.bind(options), createContext);
    },
    generateText(request) {
      return runWithModelInvocationContext(
        { ...getCurrentModelInvocationContext(), ...createContext(request) },
        () => model.generateText(request),
      );
    },
    streamText(request) {
      return runWithModelInvocationContext(
        { ...getCurrentModelInvocationContext(), ...createContext(request) },
        () => model.streamText(request),
      );
    },
  };
  return Object.freeze(wrapped);
}
