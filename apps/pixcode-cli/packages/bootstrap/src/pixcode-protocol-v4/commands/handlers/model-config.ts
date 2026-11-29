// Model configuration command group: switchModelConfig (transported from the old server-operations.switchModelConfig semantics)
// + switchCollaborationMode(additive, UI mode selector)
// + applyRequestedSessionConfig (createSession.config consumer utility).
// One file per command group: handler pure function (host, envelope) → CommandResult|undefined,
// The decision-making logic directly drives the core (app.setModel / app.setMode / runtime.emit*) without going through the old protocol op.
import type { CollaborationMode, ModelSelection } from "@pixcode/contracts";
import type {
  CommandEnvelope,
  CommandPayloadMap,
  CommandResult,
} from "@pixcode/shared/pixcode-protocol-v4";
import { V4CommandNoopError } from "../../v4-gateway.js";
import { runSessionModelConfigMutation } from "../../model-config-mutation.js";
import { requireRecord } from "../record-access.js";
import type { V4CommandCoreHost, V4SessionRecordView } from "../types.js";

/** Noop reasonCode for same-value switching. */
const CONFIG_UNCHANGED = "config.unchanged";

/**
 * The target Provider is not in the current Environment Registry. Gateway maps it as failed ACK;
 * The caller needs to refresh the current Environment's Provider Config instead of re-pushing the Host Snapshot to the Worker.
 */
class V4ProviderNotInRegistryError extends Error {
  readonly reasonCode = "provider.notInRegistry";
  constructor(providerId: string) {
    super(`provider "${providerId}" is not in the workspace model registry`);
  }
}

/**
 * Before cutting the model, confirm that the target Provider already exists in the current Environment Registry. `applied:false` converts to
 * Structured domain error (gateway → failed ACK). Host maintains the old Entry behavior when no capabilities are injected.
 */
async function ensureProviderClientReady(
  host: V4CommandCoreHost,
  sessionId: string,
  providerId: string,
): Promise<void> {
  if (!host.ensureProviderAvailable) return;
  const outcome = await host.ensureProviderAvailable(sessionId, providerId);
  if (!outcome.available && outcome.reason === "provider_not_in_registry") {
    throw new V4ProviderNotInRegistryError(providerId);
  }
  // session_not_found and other reasons: requireRecord has been verified on the handler side first, and the theory is not up to date;
  // Don’t throw away the whole thing (let subsequent setModel take the existing path/report an error) to avoid swallowing the real positioning.
}

function createModelSelection(provider: string, model: string, thought: string | undefined) {
  return {
    providerId: provider,
    modelId: model,
    ...(thought ? { options: { reasoningLevel: thought } } : {}),
  };
}

function readActualThought(
  record: V4SessionRecordView,
  fallbackSelection?: ModelSelection,
): string {
  const thought = record.app.getThoughtLevel();
  if (thought !== undefined) return thought;
  return fallbackSelection?.options?.reasoningLevel ?? "";
}

/** switchCollaborationMode command value range (command.ts z.enum has the same origin; auto is not included for non-users). */
const SWITCHABLE_MODES: ReadonlySet<string> = new Set(["build", "edit", "plan", "yolo", "guarded"]);

/**
 * switchModelConfig: switch session model selection. When crossing models, replace app.setModel with provider client + model.
 * When using the same model, thought is the explicit thinking depth switch, and then the ModelSelected - v4 projected config area is reissued.
 * The modelChange marker that is updated and switched halfway depends on this event (reducer onModelSelected).
 *
 * Behavioral equivalence description: The old protocol path does not have an active turn guard (switching is also allowed during operation), and is not added here to keep it consistent.
 */
async function switchModelConfig(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["switchModelConfig"];
  const record = requireRecord(host, envelope.sessionId);
  return runSessionModelConfigMutation(record.app, async () => {
    // previous must be snapshotted within the serialization critical section and before setModel. registry fallback may be ranked before this command
    // Previously, reading before queuing would get the expired previous and split the noop/event order from the runtime truth value.
    const previousSelection = record.app.runtime.getSessionModelSelection();
    const previousModelSelection =
      previousSelection &&
      createModelSelection(
        previousSelection.providerId,
        previousSelection.modelId,
        previousSelection.options?.reasoningLevel,
      );
    const previousThought = readActualThought(record, previousSelection);
    const modelIdentityChanged =
      previousSelection?.providerId !== payload.provider ||
      previousSelection?.modelId !== payload.model;
    const requestedThought = payload.thought.trim();
    const thoughtChanged =
      Boolean(requestedThought) && requestedThought !== previousSelection?.options?.reasoningLevel;
    // Same value switching closure: hit runtime current value → noop ACK (config.unchanged),
    // It cannot be swallowed silently with accepted - after the seeds are aligned, "UI display value = runtime true value" is established.
    // The client distinguishes between "effective" and "originally this value" based on this.
    if (!modelIdentityChanged && !thoughtChanged) {
      throw new V4CommandNoopError(CONFIG_UNCHANGED);
    }
    // Before setModel, the current Environment Registry confirms that the target Provider is available.
    await ensureProviderClientReady(host, record.app.sessionId, payload.provider);
    let actualThought = previousThought;
    let nextModelSelection: ModelSelection;
    if (modelIdentityChanged) {
      // Reason: Changing the model first and then writing the gear will leave half of the modifications when the second step fails. Complete selection by facade
      // Verify once and save; only the subsequent selections of the session are changed, the running wheel and the frozen Model/Submission of the queue are not modified.
      // The slots are from compatible callers; the identity entry leaves sparse selections and still fails when publishing a ModelSelected.
      // Complete default gears from target Registry metadata before modification, do not inherit old model gears or update in two steps.
      const targetThought =
        requestedThought ||
        record.app.getModelOption?.({
          providerId: payload.provider,
          modelId: payload.model,
        })?.reasoning?.defaultLevel;
      nextModelSelection = createModelSelection(payload.provider, payload.model, targetThought);
      const result = await record.app.setModel(nextModelSelection);
      actualThought = targetThought || result.thoughtLevel || readActualThought(record);
    } else {
      // The same provider/model indicates explicit user change; illegal values ​​fail before any model changes.
      const result = await record.app.setThoughtLevel(requestedThought);
      actualThought = result.thoughtLevel;
      nextModelSelection = createModelSelection(payload.provider, payload.model, actualThought);
    }
    await record.app.runtime.emitModelSelected({
      modelSelection: nextModelSelection,
      ...(actualThought ? { effectiveReasoningLevel: actualThought } : {}),
      previousModelSelection,
      supportedThoughtLevels: record.app.listThoughtLevels(),
      // The trace link structure is transparently transmitted from the record (session root trace) and is not associated with the traceId if it is not created at the command layer.
      traceContext: record.traceContext,
    });
    return undefined;
  });
}

/**
 * switchCollaborationMode: Switch agent collaboration mode (plan/build/edit/yolo).
 * app.setMode uniformly updates independent execution status, persists and publishes SessionModeChanged.
 * The command layer will no longer reissue the second event.
 * v4 projection reducer onSessionModeChanged updates config.mode accordingly.
 * Same value switch → noop ACK: silent return undefined will be regarded as accepted, if the projection seed is missing
 * It will be superimposed into a user-visible problem of "no response when clicking full access" - CLI thinks it is yolo
 * Returning early, the projection still stops at the seed build, and the client cannot tell the difference. Therefore an explicit ACK is required.
 */
async function switchCollaborationMode(
  host: V4CommandCoreHost,
  envelope: CommandEnvelope,
): Promise<CommandResult | undefined> {
  const payload = envelope.payload as CommandPayloadMap["switchCollaborationMode"];
  const record = requireRecord(host, envelope.sessionId);
  const mode = payload.mode as CollaborationMode;
  const previousMode = record.app.getMode();
  if (previousMode === mode && !record.app.runtime.getPlanEnabled()) {
    throw new V4CommandNoopError(CONFIG_UNCHANGED);
  }
  await record.app.setMode(mode);
  return undefined;
}

/**
 * createSession.config consumes sharedware ("createSession.config must be consumed"):
 * Merging with "request config to override runtime default" will only take effect on the parts that are different from the current runtime value.
 * And reissue events that have the same source as the switch command (ModelSelected / SessionModeChanged) - the log is self-sufficient,
 * The projection has an existing reducer closure and does not rely on the second writing path.
 *
 * Why use the event instead of changing the seed directly: the publisher has been created during the createSessionRecord event wiring.
 * The seed reads the runtime default before the application requests config; event reissue not only corrects the projection, but also allows
 * The fact "what model is used for the first launch" is entered into the log (cold recovery replay can be restored). When the first selection prev is empty
 * The reducer does not produce modelChange marker (onModelSelected "The first selection does not count as a switch"), and there is no noise.
 *
 * Partial failure semantics: The session has been created successfully, and the failure of config application should not be caused by createSession (record leak
 * Replacing a failed ACK is not worth it) - after the caller catches it, it is downgraded to warn, and the session keeps the runtime default.
 */
export async function applyRequestedSessionConfig(
  host: V4CommandCoreHost,
  record: V4SessionRecordView,
  config: NonNullable<CommandPayloadMap["createSession"]["config"]>,
): Promise<void> {
  await runSessionModelConfigMutation(record.app, async () => {
    const previousSelection = record.app.runtime.getSessionModelSelection();
    const previousModelSelection =
      previousSelection &&
      createModelSelection(
        previousSelection.providerId,
        previousSelection.modelId,
        previousSelection.options?.reasoningLevel,
      );
    const previousThought = readActualThought(record, previousSelection);
    const requestedSelection = config.modelSelection;
    const targetProvider =
      requestedSelection?.providerId ?? config.provider?.trim() ?? previousSelection?.providerId;
    const targetModel =
      requestedSelection?.modelId ?? config.model?.trim() ?? previousSelection?.modelId;
    const targetThought =
      requestedSelection?.options?.reasoningLevel ?? config.thought?.trim() ?? "";
    const modelIdentityChanged =
      targetProvider !== previousSelection?.providerId ||
      targetModel !== previousSelection?.modelId;
    const thoughtChanged =
      Boolean(targetThought) &&
      targetThought !==
        (requestedSelection ? previousSelection?.options?.reasoningLevel : previousThought);
    if (targetProvider && targetModel && (modelIdentityChanged || thoughtChanged)) {
      // When the first Provider is not in the Registry, provider.notInRegistry is thrown, and the capture at createSession is downgraded to
      // warn (the session keeps the runtime default and is not created continuously), the semantics are consistent with the existing config application failure.
      await ensureProviderClientReady(host, record.app.sessionId, targetProvider);
      let actualThought = previousThought;
      if (modelIdentityChanged) {
        const result = await record.app.setModel(`${targetProvider}/${targetModel}`);
        actualThought = result.thoughtLevel ?? readActualThought(record);
      }
      if (targetThought && record.app.listThoughtLevels().includes(targetThought)) {
        const result = await record.app.setThoughtLevel(targetThought);
        actualThought = result.thoughtLevel;
      } else if (requestedSelection?.options?.reasoningLevel) {
        // Explicit options for formally structured Selection must fail-closed; only old flat config
        // Maintain the published compatibility behavior of "use default if not supported by target".
        await record.app.setThoughtLevel(targetThought);
      }
      if (modelIdentityChanged || actualThought !== previousThought) {
        // The draft warmup config may carry thoughts from the previous model. Reserved if the target model does not support it
        // The compatible gear that has been parsed by setModel still publishes target model events to avoid creating a runtime/projection split session.
        await record.app.runtime.emitModelSelected({
          modelSelection: createModelSelection(
            targetProvider,
            targetModel,
            targetThought && record.app.listThoughtLevels().includes(targetThought)
              ? targetThought
              : undefined,
          ),
          ...(actualThought ? { effectiveReasoningLevel: actualThought } : {}),
          previousModelSelection,
          supportedThoughtLevels: record.app.listThoughtLevels(),
          traceContext: record.traceContext,
        });
      }
    }
  });

  // mode: payload.config.mode is a wide string (schema default compatible), and the value range ends here.
  const mode = config.mode;
  if ((mode && SWITCHABLE_MODES.has(mode)) || config.planEnabled !== undefined) {
    await record.app.runtime.setExecutionState(
      {
        ...(mode && SWITCHABLE_MODES.has(mode) ? { mode } : {}),
        ...(config.planEnabled !== undefined ? { planEnabled: config.planEnabled } : {}),
      },
      record.traceContext,
    );
  }

  // followupMode: The runtime default is queue (the initial value of the projection is the same), only the non-default value needs to be written explicitly——
  // runtime.setFollowupMode has no identical value guard (unconditional append event), and explicitly passing "queue" will cause idle delta.
  if (config.followupMode && config.followupMode !== "queue") {
    await record.app.setFollowupMode(config.followupMode);
  }
}

export const modelConfigHandlers = { switchModelConfig, switchCollaborationMode };
