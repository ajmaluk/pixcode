import type {
  HighspeedCardSnapshot,
  HighspeedMessageMeta,
  HighspeedPrepareTurnResult,
  ModelSelection,
} from "@pixcode/shared";
import type { CommandPayloadMap } from "@pixcode/shared/pixcode-protocol-v4";

/** Same origin as the protocol payload, preventing Renderer from maintaining another execution material shape. */
type HighspeedModelExecution = NonNullable<CommandPayloadMap["sendText"]["modelExecution"]>;

export type HighspeedTurnPreparer = (
  taskId: string,
  submissionSelection?: ModelSelection,
) => Promise<HighspeedPrepareTurnResult | null>;

/** Fields that can participate in Highspeed prepare selection parsing in session projections/drafts (structure compatible with snapshot config). */
export interface HighspeedPrepareSelectionSource {
  readonly provider?: string;
  readonly model?: string;
  readonly thought?: string;
  readonly modelSelection?: ModelSelection;
}

/**
 * Parse Highspeed prepare's provider/model/reasoningLevel (spec §3 rule 15):
 * It has the same origin as the modelSelection submitted this time - the model the user just switched must drive admission when it is sent for the first time.
 * It is forbidden to overwrite the submitted selection into a card model after drawing cards using the old combination in the session projection. Press when submit selection is missing
 * Session projection → Draft → Initial draft falls back field by field; returns null if provider or model cannot be parsed.
 */
export function resolveHighspeedPrepareSelection(input: {
  submissionSelection?: ModelSelection;
  projectedConfig?: HighspeedPrepareSelectionSource | null;
  draftConfig?: HighspeedPrepareSelectionSource | null;
  initialDraftConfig?: HighspeedPrepareSelectionSource | null;
}): { provider: string; model: string; reasoningLevel?: string } | null {
  const { submissionSelection } = input;
  const fallbacks = [input.projectedConfig, input.draftConfig, input.initialDraftConfig];
  const provider = submissionSelection?.providerId ?? fallbacks.find((c) => c?.provider)?.provider;
  const model = submissionSelection?.modelId ?? fallbacks.find((c) => c?.model)?.model;
  if (!provider || !model) return null;
  const reasoningLevel =
    submissionSelection?.options?.reasoningLevel ??
    fallbacks
      .map((c) => c?.thought || c?.modelSelection?.options?.reasoningLevel)
      .find((value) => !!value);
  return { provider, model, ...(reasoningLevel ? { reasoningLevel } : {}) };
}

export type HighspeedSendContext = {
  override: ReturnType<typeof buildHighspeedRuntimeOverride>;
  acceleratedCard?: HighspeedCardSnapshot;
};

/**
 * Mock extraction still retains accelerated metadata, but does not have Highspeed execution materials.
 * Therefore, only the message metadata is written, and the inference continues with the ordinary provider/model of the current session.
 *
 * Accelerating this cycle is expressed through the standard modelSelection + modelExecution{selectionScope:"execution"}:
 * Static facts such as endpoints come from Built-in Provider Config. Credentials only belong to this execution and do not write session permanent selections.
 * See docs/highspeed/highspeed-access-mode-migration.md.
 */
export function buildHighspeedRuntimeOverride(
  result: HighspeedPrepareTurnResult | null | undefined,
): {
  highspeedMeta?: HighspeedMessageMeta;
  modelSelection?: ModelSelection;
  modelExecution?: HighspeedModelExecution;
} {
  if (result?.kind !== "accelerated") return {};
  const highspeedMeta: HighspeedMessageMeta = {
    schemaVersion: 1,
    ...result.card,
  };
  if (!result.execution) return { highspeedMeta };
  return {
    highspeedMeta,
    modelSelection: result.execution.modelSelection,
    modelExecution: {
      selectionScope: "execution",
      requestAuth: result.execution.requestAuth,
      selectionFallback: result.execution.selectionFallback,
    },
  };
}

/**
 * Unify the Highspeed result assembly before sending to avoid maintaining payload and Renderer statistics cards separately for each sending path.
 * The CLI is still the final admission authority; here we only split the results of the same prepare into two types of existing consumption data.
 */
export async function prepareHighspeedSendContext(
  taskId: string,
  prepareTurn: HighspeedTurnPreparer,
  submissionSelection?: ModelSelection,
): Promise<HighspeedSendContext> {
  const result = await prepareTurn(taskId, submissionSelection);
  return {
    override: buildHighspeedRuntimeOverride(result),
    ...(result?.kind === "accelerated" ? { acceleratedCard: result.card } : {}),
  };
}

/** Sending waiting budget: The maximum amount of time you can wait to draw a card before releasing it for normal sending (spec §1, §3). */
export const HIGHSPEED_SEND_WAIT_BUDGET_MS = 1000;
/**
 * The normal Decode TPS read wait limit on the send path. One RPC round trip sufficient to cover the Service cache hit
 * (Including mobile web websocket round-trip), it is deliberately not enough to wait for a real monitor network request.
 */
export const HIGHSPEED_REGULAR_TPS_WAIT_BUDGET_MS = 300;

/**
 * Decorative reading on the sending path (regularTps only determines time-saving display, not authentication, selection or inference correctness):
 * Wait at most min (300ms, 1s sending budget remaining), timeout or failure will return undefined, allowing sendText to submit immediately.
 * The request itself is not canceled - the service layer will merge concurrency and cache for 5 minutes. The timeout will be continued to complete to warm up the cache, and the next round will be hit directly.
 *
 * Root cause of the bug: Previously, after prepareTurn was selected, synchronously await the read, and the monitor side timed out in 15s and sent the promise in 1s.
 * Stretched to a maximum of 16s (spec §3 rule 12, §9.4).
 */
export async function readRegularTpsWithinSendBudget(params: {
  read: () => Promise<number | undefined>;
  /** The number of milliseconds consumed in this sending from entering prepare to now is used to deduct the remaining budget. */
  elapsedMs: number;
  onError?: (error: unknown) => void;
  onTimeout?: (budgetMs: number) => void;
  wait?: (milliseconds: number) => Promise<void>;
}): Promise<number | undefined> {
  const budgetMs = Math.max(
    0,
    Math.min(
      HIGHSPEED_REGULAR_TPS_WAIT_BUDGET_MS,
      HIGHSPEED_SEND_WAIT_BUDGET_MS - params.elapsedMs,
    ),
  );
  // Hang up the catch first: regardless of whether you wait for the result or not, the failure during background completion cannot become an unhandled rejection.
  const reading = (async () => params.read())().then(
    (value) => ({ kind: "value" as const, value }),
    (error: unknown) => {
      params.onError?.(error);
      return { kind: "error" as const };
    },
  );
  if (budgetMs === 0) {
    params.onTimeout?.(0);
    return undefined;
  }
  const wait =
    params.wait ??
    ((milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
  const outcome = await Promise.race([
    reading,
    wait(budgetMs).then(() => ({ kind: "timeout" as const })),
  ]);
  if (outcome.kind === "timeout") {
    params.onTimeout?.(budgetMs);
    return undefined;
  }
  return outcome.kind === "value" ? outcome.value : undefined;
}
