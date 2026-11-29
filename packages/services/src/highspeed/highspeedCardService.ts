import {
  OFFICIAL_MCP_AUTH_HEADER_NAMES,
  resolveHighspeedProviderId,
  resolveHighspeedDrawProviderId,
  highspeedDrawResponseSchema,
  HIGHSPEED_CARD_EXPIRED_PROVIDER_ERROR_CODE,
  type HighspeedCardApi,
  type HighspeedCardUsage,
  type HighspeedCardSnapshot,
  type HighspeedDrawRequest,
  type HighspeedDrawResponse,
  type HighspeedPrepareFallbackReason,
  type HighspeedPrepareTurnParams,
  type HighspeedPrepareTurnResult,
  type HighspeedServiceSnapshot,
  type HighspeedTurnExecution,
  type ModelSelection,
  type ProviderFamilyDomain,
} from "@pixcode/shared";
import type { IHighspeedCardService } from "#src/highspeed/highspeedCard.js";

export { createHighspeedHttpTransport } from "./highspeedHttpTransport.js";

export interface HighspeedServiceTransport {
  draw(
    request: HighspeedDrawRequest,
    headers?: Record<string, string>,
  ): Promise<HighspeedDrawResponse>;
  healthy(cardId: string, headers?: Record<string, string>): Promise<HighspeedCardUsage>;
}

/**
 * Dynamic authentication materials for accelerated inference. Speed ​​up the /api/v1/highspeed/ gateway and reuse the same Coding Plan with draw
 * Double JWT contract: pixcode JWT identifies session identity, Coding Plan business JWT + Team identity header to verify package rights.
 * These fields must come from the same selected connection parsing, and cross-Family splicing is prohibited.
 * (Mixing JWT and key of different accounts will only be rejected when retrieving the number on the server side).
 */
export interface HighspeedInferenceAuth {
  accountScope?: string;
  ownerKey?: string;
  pixcodeJwt: string;
  family: ProviderFamilyDomain;
  codingPlanAuthorization: string;
  targetType: "PERSONAL" | "TEAM";
  organizationId?: string;
  projectId?: string;
}

export interface HighspeedCardServiceOptions {
  transport: HighspeedServiceTransport;
  resolveHealthyIdentity?: () => Promise<{
    ownerKey: string;
    sessionScope: string;
    pixcodeJwt: string;
  } | null>;
  now?: () => number;
  wait?: (milliseconds: number) => Promise<void>;
  /**
   * Accelerating inference on dynamic authentication materials. The accelerator card is split according to the account family and is not silently migrated across families; it must be used with draw
   * Reuse the same selected connection analysis. The default fixture only serves local tests.
   */
  resolveInferenceAuth?: () => Promise<HighspeedInferenceAuth>;
  /** The Mock draw only verifies the business status, and the message continues to take the current ordinary reasoning route of the session. */
  inferenceMode?: "highspeed" | "session-default";
  /** draw is only open to Coding Plan users; it is supported by default, maintaining mock and existing test semantics. */
  resolveCodingPlanSupported?: () => Promise<boolean>;
  /**
   * The session model must belong to the model directory of the selected Coding Plan Provider to be allowed to initiate a new draw (spec §3 rule 14);
   * The default is considered coverage, maintaining mock and existing test semantics. Determine whether the exception is passed or not to prevent stale combinations from hitting the draw interface.
   */
  resolveModelCovered?: (providerId: string, modelId: string) => Promise<boolean>;
}

const DEFAULT_WAIT_BUDGET_MS = 1000;

type SendBudgetOutcome<T> = { kind: "settled"; value: T } | { kind: "timeout" };
/** Let a period of await compete with the sending budget of this prepareTurn; when the budget is exhausted, the waiting will only end and the request will not be cancelled. */
type SendBudget = <T>(task: Promise<T>) => Promise<SendBudgetOutcome<T>>;

/**
 * Coding Plan dual JWT + Team identity header. draw and accelerated inference use the same /api/v1/highspeed/ gateway and the same set of
 * Authentication middleware: Both must carry identical Coding Plan credentials, and accelerated inference only comes with an additional card ID.
 */
export function buildHighspeedCodingPlanAuthHeaders(params: {
  pixcodeJwt: string;
  codingPlanAuthorization: string;
  targetType: "PERSONAL" | "TEAM";
  organizationId?: string;
  projectId?: string;
}): Record<string, string> {
  const pixcodeJwt = params.pixcodeJwt.trim();
  const codingPlanAuthorization = params.codingPlanAuthorization.trim();
  if (!pixcodeJwt) throw new Error("highspeed request requires pixcode jwt");
  if (!codingPlanAuthorization) throw new Error("highspeed request requires Coding Plan jwt");
  if (params.targetType === "TEAM" && (!params.organizationId || !params.projectId)) {
    throw new Error("highspeed team request requires organization and project");
  }
  return {
    Authorization: /^Bearer\s/i.test(pixcodeJwt) ? pixcodeJwt : `Bearer ${pixcodeJwt}`,
    // The interface contract requires the Bearer prefix; the credential database may store bare tokens, which are unified here.
    [OFFICIAL_MCP_AUTH_HEADER_NAMES.codingPlanAuthorization]: /^Bearer\s/i.test(
      codingPlanAuthorization,
    )
      ? codingPlanAuthorization
      : `Bearer ${codingPlanAuthorization}`,
    [OFFICIAL_MCP_AUTH_HEADER_NAMES.targetType]: params.targetType,
    ...(params.targetType === "TEAM"
      ? {
          [OFFICIAL_MCP_AUTH_HEADER_NAMES.organization]: params.organizationId!,
          [OFFICIAL_MCP_AUTH_HEADER_NAMES.project]: params.projectId!,
        }
      : {}),
  };
}

function toSnapshot(card: HighspeedCardApi): HighspeedCardSnapshot {
  return {
    cardId: card.card_id,
    taskId: card.task_id,
    provider: card.provider,
    model: card.model,
    issuedAt: card.issued_at,
    expiresAt: card.expires_at,
  };
}

/**
 * Constructing one-time accelerated execution selection and dynamic authentication materials. Static factual reasons such as Endpoint, API form, and model capabilities
 * PixCode Built-in Provider Config is provided, and it is prohibited to deliver the provider definition with a single send.
 */
export function buildHighspeedTurnExecution(params: {
  card: HighspeedCardSnapshot;
  auth: HighspeedInferenceAuth;
  /**
   * Submit selection when drawing cards (session original model + thinking gear). Acceleration only changes the endpoints without changing the model. The execution chooses to use its gear.
   * Otherwise, the CLI Registry will reject this round due to lack of gears; it is also the return target of downgrade and must be issued with selectionFallback.
   */
  sessionSelection: ModelSelection;
}): HighspeedTurnExecution {
  const providerId = resolveHighspeedProviderId(params.auth.family);
  const reasoningLevel = params.sessionSelection.options?.reasoningLevel;
  return {
    modelSelection: {
      providerId,
      // What the card echoes is the model submitted during the request: the acceleration comes from changing the endpoint, not the model.
      modelId: params.card.model,
      // The selection of execution scope must be complete: include session stalls, otherwise the CLI Registry will reject this round due to missing stalls.
      ...(reasoningLevel ? { options: { reasoningLevel } } : {}),
    },
    requestAuth: {
      // Anthropic-compatible clients will send x-api-key; the server still uses Authorization, Coding Plan double JWT and card ID to decide.
      apiKey: params.auth.pixcodeJwt,
      headers: {
        // Bug reason: Accelerated inference once only sent pixcode JWT + card ID, and it uses the same highspeed gateway and the same
        // Authentication middleware, when the Coding Plan double JWT + Team identity header is missing, the gateway cannot verify the package rights and returns
        // 401 auth_failed. Here, the Coding Plan header that is exactly the same as draw is reused, and the card ID of this execution is appended.
        ...buildHighspeedCodingPlanAuthHeaders({
          pixcodeJwt: params.auth.pixcodeJwt,
          codingPlanAuthorization: params.auth.codingPlanAuthorization,
          targetType: params.auth.targetType,
          ...(params.auth.organizationId ? { organizationId: params.auth.organizationId } : {}),
          ...(params.auth.projectId ? { projectId: params.auth.projectId } : {}),
        }),
        "X-Highspeed-Card-ID": params.card.cardId,
      },
    },
    // Any failure in the acceleration request will return the session model to finish the current round (spec §2.2): rules are matched in order, and card expiration (3402) is given separately
    // The reason is so that the Renderer can distinguish prompts; the cover-up rule does not carry error codes and covers authentication, current limiting, 5xx, network, timeout, and flow interruption.
    // The CLI only matches according to the declaration and does not interpret the error code by itself; the execution handle with the declaration is retried 0 times at the adaptation layer and returns after the first failure.
    selectionFallback: {
      providerId,
      rules: [
        {
          reason: "highspeed_card_expired",
          providerErrorCode: HIGHSPEED_CARD_EXPIRED_PROVIDER_ERROR_CODE,
        },
        { reason: "highspeed_request_failed" },
      ],
      // Bug root cause: The fallback target used to rely only on the session-resident selection in CLI memory. After the desktop is restarted, if the cold recovery falls into the Registry, it is just ready.
      // In the window where the account rights are not resolved, the persistence selection verification fails and is not bound; after that, only the acceleration wheel is issued and it will not be bound again, and the card expires (3402)
      // It will be silently skipped when downgraded, and an error message will appear if "highspeed card is invalid" is pressed for the whole round. The initiator here explicitly knows the original model,
      // It must be issued with the declaration as a fallback target (spec §2.2), and no longer bet on the runtime state.
      target: structuredClone(params.sessionSelection),
    },
  };
}

export class HighspeedCardService implements IHighspeedCardService {
  private readonly transport: HighspeedServiceTransport;
  private readonly now: () => number;
  private readonly wait: (milliseconds: number) => Promise<void>;
  readonly #resolveInferenceAuth: () => Promise<HighspeedInferenceAuth>;
  private readonly inferenceMode: "highspeed" | "session-default";
  private readonly resolveCodingPlanSupported: () => Promise<boolean>;
  readonly #resolveHealthyIdentity: NonNullable<
    HighspeedCardServiceOptions["resolveHealthyIdentity"]
  >;
  private readonly resolveModelCovered: (providerId: string, modelId: string) => Promise<boolean>;
  private card: HighspeedCardSnapshot | null = null;
  private nextDrawAt: number | null = null;
  private credentialScope: string | null = null;
  private inFlightDraw: Promise<HighspeedDrawResponse | null> | null = null;

  constructor(options: HighspeedCardServiceOptions) {
    this.transport = options.transport;
    this.#resolveHealthyIdentity = options.resolveHealthyIdentity ?? (async () => null);
    this.now = options.now ?? Date.now;
    this.wait =
      options.wait ??
      ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
    this.#resolveInferenceAuth =
      options.resolveInferenceAuth ??
      (async () => ({
        pixcodeJwt: "mock-pixcode-jwt",
        family: "mock",
        codingPlanAuthorization: "mock-coding-plan-jwt",
        targetType: "PERSONAL",
      }));
    this.inferenceMode = options.inferenceMode ?? "highspeed";
    this.resolveCodingPlanSupported = options.resolveCodingPlanSupported ?? (async () => true);
    this.resolveModelCovered = options.resolveModelCovered ?? (async () => true);
  }

  async prepareTurn(params: HighspeedPrepareTurnParams): Promise<HighspeedPrepareTurnResult> {
    // Reason for the bug: The scheduled task is a background input wheel and should not participate in drawing cards actively sent to users; the access control must only watch
    // In this round of automationId, the sticky cronAutomationId on the Task cannot be read, otherwise manual input in the same session will lose acceleration.
    if (params.automationId?.trim()) {
      return { kind: "fallback", reason: "automation", nextDrawAt: this.nextDrawAt };
    }

    const now = this.now();
    this.expireCard(now);
    // Bug root cause: The 1s budget once only covered draw waiting, access control determination (the model directory has to wait for Provider Runtime initialization) and
    // Accelerated authentication parsing is done with a separate await, and sending is suspended indefinitely when the Registry is not ready or the credential parsing is stuck.
    // The budget is calculated from entering prepareTurn, and all awaits share the same deadline (spec §3 rule 12).
    const withinBudget = this.createSendBudget(now, params.waitBudgetMs ?? DEFAULT_WAIT_BUDGET_MS);

    // Cards and cooldowns both belong to card drawing status. Logging in again with the same account will also change the scope, and the status of the previous session cannot be inherited.
    if (this.credentialScope !== null && this.inferenceMode === "highspeed") {
      const scope = this.credentialScope;
      const auth = await withinBudget(this.#resolveInferenceAuth());
      if (auth.kind === "timeout") {
        return { kind: "fallback", reason: "draw-timeout", nextDrawAt: this.nextDrawAt };
      }
      if (scope !== this.authScope(auth.value)) {
        if (this.credentialScope === scope) this.clearCredentialState();
        return { kind: "fallback", reason: "unavailable", nextDrawAt: this.nextDrawAt };
      }
    }
    if (this.card) {
      return this.prepareWithCard(this.card, params, withinBudget);
    }
    if (this.nextDrawAt !== null && now < this.nextDrawAt) {
      return { kind: "fallback", reason: "cooldown", nextDrawAt: this.nextDrawAt };
    }

    // The provider contract of draw body is the Coding Plan builtin identity in the server whitelist;
    // Start/Off-Peak/API Key/Custom Provider cannot resolve the whitelist value and is directly downgraded. Otherwise, the request will be rejected by the server.
    // Regression constraint: It is forbidden to transparently transmit the complete providerId or account Family selected by the session into the body.
    // Both will be whitelisted and rejected with a 3001 parameter error.
    const drawProviderId = resolveHighspeedDrawProviderId(params.providerId);
    if (!drawProviderId) {
      return { kind: "fallback", reason: "unavailable", nextDrawAt: this.nextDrawAt };
    }

    // Access control only blocks new draws; in-flight requests are previously legitimate requests and are not affected by access control.
    if (!this.inFlightDraw) {
      const gate = await withinBudget(this.checkDrawGates(params.providerId, params.model));
      // If the access control exceeds the budget, it will be downgraded as not ready (Rule 14), and no draw will be initiated; the judgment itself will not be canceled, and the next round will be warmed up after completion.
      if (gate.kind === "timeout") {
        return { kind: "fallback", reason: "unavailable", nextDrawAt: this.nextDrawAt };
      }
      if (gate.value) {
        return { kind: "fallback", reason: gate.value, nextDrawAt: this.nextDrawAt };
      }
    }

    const draw = this.inFlightDraw ?? this.startDraw(params, drawProviderId);
    const outcome = await withinBudget(draw);
    if (outcome.kind === "timeout") {
      return { kind: "fallback", reason: "draw-timeout", nextDrawAt: this.nextDrawAt };
    }

    if (!outcome.value) {
      return { kind: "fallback", reason: "unavailable", nextDrawAt: this.nextDrawAt };
    }
    if (!this.card) {
      return { kind: "fallback", reason: "draw-miss", nextDrawAt: this.nextDrawAt };
    }
    return this.prepareWithCard(this.card, params, withinBudget);
  }

  async getSnapshot(): Promise<HighspeedServiceSnapshot> {
    this.expireCard(this.now());
    return {
      card: this.card,
      nextDrawAt: this.nextDrawAt,
      drawing: this.inFlightDraw !== null,
    };
  }

  async invalidateCard(cardId: string): Promise<boolean> {
    this.expireCard(this.now());
    if (this.card?.cardId !== cardId) return false;
    // Root cause of the bug: When it was discovered during creation that the acceleration Provider had been removed from the Registry, the card remained in the service and the Renderer would continue
    // Lock the model selector. The current card is invalidated according to the cardId carried by the event. Old events cannot accidentally delete new cards drawn subsequently; the cooling time remains unchanged.
    this.card = null;
    return true;
  }

  async getCurrentOwnerKey(): Promise<string | null> {
    return (await this.#resolveHealthyIdentity())?.ownerKey ?? null;
  }

  async healthy(cardId: string, ownerKey?: string): Promise<HighspeedCardUsage | null> {
    // Old cards cannot be claimed by the current login; requests only use consistent atomic master identity snapshots.
    if (!ownerKey) return null;
    const identity = await this.#resolveHealthyIdentity();
    if (!identity || identity.ownerKey !== ownerKey) return null;
    const usage = await this.transport.healthy(cardId, {
      Authorization: `Bearer ${identity.pixcodeJwt.replace(/^Bearer\s+/i, "")}`,
    });
    const current = await this.#resolveHealthyIdentity();
    return current?.sessionScope === identity.sessionScope && usage.cardId === cardId
      ? usage
      : null;
  }

  /**
   * Access control for new draw: Rule 14 model directory, Rule 11 Coding Plan support, sequential judgment, fallback reason,
   * All passes return null. If an abnormality is determined, it will be treated as a fail; the card, cooling and in-flight status will not be changed.
   * Stale (coding-plan provider, offline model) combinations recovered from the session will pass the provider whitelist as usual.
   * It must be blocked by the model directory to avoid invalid combinations or invalid credentials being hit to the draw interface.
   */
  private async checkDrawGates(
    providerId: string,
    modelId: string,
  ): Promise<Extract<HighspeedPrepareFallbackReason, "unavailable" | "no-coding-plan"> | null> {
    if (!(await this.isModelCovered(providerId, modelId))) return "unavailable";
    if (!(await this.isCodingPlanSupported())) return "no-coding-plan";
    return null;
  }

  /**
   * The deadline is fixed when entering prepareTurn; the timer is created lazily on demand and only once, and is reused in subsequent await sections.
   * Synchronous degradation paths such as automation/cooling/out of the whitelist do not register timers.
   */
  private createSendBudget(startedAt: number, budgetMs: number): SendBudget {
    const deadline = startedAt + budgetMs;
    let expired: Promise<{ kind: "timeout" }> | null = null;
    return <T>(task: Promise<T>) => {
      expired ??= this.wait(Math.max(0, deadline - this.now())).then(() => ({
        kind: "timeout" as const,
      }));
      return Promise.race([task.then((value) => ({ kind: "settled" as const, value })), expired]);
    };
  }

  private async isCodingPlanSupported(): Promise<boolean> {
    try {
      return await this.resolveCodingPlanSupported();
    } catch {
      return false;
    }
  }

  private async isModelCovered(providerId: string, modelId: string): Promise<boolean> {
    try {
      return await this.resolveModelCovered(providerId, modelId);
    } catch {
      return false;
    }
  }

  private authScope(auth: HighspeedInferenceAuth): string {
    // Only saved in Host memory; the accountScope containing session revision enables the same account to be distinguished from JWT re-logins.
    return JSON.stringify([
      auth.accountScope,
      auth.pixcodeJwt,
      auth.family,
      auth.codingPlanAuthorization,
      auth.targetType,
      auth.organizationId,
      auth.projectId,
    ]);
  }

  private clearCredentialState(): void {
    this.card = null;
    this.nextDrawAt = null;
    this.credentialScope = null;
  }

  private startDraw(
    params: HighspeedPrepareTurnParams,
    drawProviderId: string,
  ): Promise<HighspeedDrawResponse | null> {
    const draw = (async () => {
      const auth = this.inferenceMode === "highspeed" ? await this.#resolveInferenceAuth() : null;
      const scope = auth ? this.authScope(auth) : null;
      const ownerKey = auth?.ownerKey ?? (await this.#resolveHealthyIdentity())?.ownerKey;
      const response = await this.transport.draw(
        { task_id: params.taskId, provider: drawProviderId, model: params.model },
        auth ? buildHighspeedCodingPlanAuthHeaders(auth) : undefined,
      );
      // Reason: The late response of the old account was written unconditionally, and then the new account was spliced ​​for authentication and the old card was used.
      // The request and cache are bound to the same identity; the response is verified before submission, and invalid responses do not change the current card or cool down.
      if (scope !== null && scope !== this.authScope(await this.#resolveInferenceAuth()))
        return null;
      this.applyDrawResponse(response, scope, ownerKey);
      return response;
    })().finally(() => {
      if (this.inFlightDraw === draw) this.inFlightDraw = null;
    });
    this.inFlightDraw = draw;
    return draw;
  }

  private applyDrawResponse(
    response: HighspeedDrawResponse,
    scope: string | null,
    ownerKey?: string,
  ): void {
    const parsed = highspeedDrawResponseSchema.parse(response);
    this.nextDrawAt = parsed.data.next_draw_at;
    this.card = parsed.data.card
      ? { ...toSnapshot(parsed.data.card), ...(ownerKey ? { ownerKey } : {}) }
      : null;
    this.credentialScope = scope;
    this.expireCard(this.now());
  }

  private expireCard(now: number): void {
    if (this.card && this.card.expiresAt <= now) this.card = null;
  }

  private async prepareWithCard(
    card: HighspeedCardSnapshot,
    params: Pick<HighspeedPrepareTurnParams, "taskId" | "providerId" | "model" | "reasoningLevel">,
    withinBudget: SendBudget,
  ): Promise<HighspeedPrepareTurnResult> {
    if (card.taskId !== params.taskId) {
      return { kind: "fallback", reason: "foreign-card", card, nextDrawAt: this.nextDrawAt };
    }
    if (this.inferenceMode === "session-default") {
      return {
        kind: "accelerated",
        card,
        nextDrawAt: this.nextDrawAt ?? card.expiresAt,
      };
    }
    const auth = await withinBudget(this.#resolveInferenceAuth());
    // Authentication parsing exceeds the budget: this round of normal sending, reusing draw-timeout semantics ("the card is not ready within the budget");
    // The card is retained and brought back with the results. It can be directly reused for acceleration after the next round of authentication is ready.
    if (auth.kind === "timeout") {
      return { kind: "fallback", reason: "draw-timeout", card, nextDrawAt: this.nextDrawAt };
    }
    if (this.credentialScope !== this.authScope(auth.value) || this.card !== card) {
      if (this.card === card) this.clearCredentialState();
      return { kind: "fallback", reason: "unavailable", nextDrawAt: this.nextDrawAt };
    }
    // The return target is the session selection (provider / model / gear) submitted this time: it has nothing to do with the card and does not depend on the CLI running state.
    const sessionSelection: ModelSelection = {
      providerId: params.providerId,
      modelId: params.model,
      ...(params.reasoningLevel ? { options: { reasoningLevel: params.reasoningLevel } } : {}),
    };
    return {
      kind: "accelerated",
      card,
      nextDrawAt: this.nextDrawAt ?? card.expiresAt,
      execution: buildHighspeedTurnExecution({ card, auth: auth.value, sessionSelection }),
    };
  }
}
