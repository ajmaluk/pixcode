import {
  ApiError,
  CODING_PLAN_SYSTEM_BUSY,
  DEFAULT_PIXCODE_MODEL_CONTEXT_BUDGET_STRATEGY,
  DYNAMIC_WORKFLOW_MODE_ON_FETCH_FAILURE,
  PIXCODE_DYNAMIC_WORKFLOW_MODE_ENV,
  PIXCODE_VERSION,
  applyDynamicWorkflowUserMode,
  buildRuntimePixCodeApiUrl,
  createDynamicWorkflowClientConfig,
  normalizeDynamicWorkflowMode,
  readValidatedRequestVerificationConfig,
  requestVerificationClaimHeaders,
  resolveDynamicWorkflowClientConfig,
  resolveOptionalPixCodeAuthorization,
  type ApiClient,
  type ApiRequestInit,
  type CodingPlanBillingDiscountConfig,
  type CodingPlanStaticProductsConfig,
  type CodingPlanStaticTeamProduct,
  type CodingPlanStaticTeamProductsConfig,
  type DynamicWorkflowClientConfig,
  type ForceUpdateConfig,
  type ManualClaimPlanClaimRequest,
  type ManualClaimPlanClaimResult,
  type ManualClaimPlanPreviewSnapshot,
  type PixCodeModelContextBudgetStrategy,
  type ProviderFamilyDomain,
  type RequestVerificationClientConfig,
  type RequestVerificationConfig,
  type StartPlanPreviewConfig,
} from "@pixcode/shared";
import type { ModelSelectionView } from "@pixcode/provider";
import type { ICredentialService } from "../credential/credential.js";
import { createServiceLogger } from "../logger/serviceLogger.js";
import type { OAuthAccountMaterial } from "#src/oauth/repo/oauthCredentialRepo.js";
import { readApiJson } from "../providers/api/apiJson.js";
import type {
  ICodingPlanSubscriptionService,
  OffPeakClientConfig,
} from "./codingPlanSubscription.js";

const PIXCODE_CLIENT_CONFIG_API_PREFIX = "/api/v1/client/configs";
const REQUEST_TIMEOUT_MS = 15_000;
const CLIENT_CONFIG_CACHE_TTL_MS = 60 * 60 * 1000;
const PIXCODE_JWT_TOKEN_KEY = "pixcodejwttoken";
const CODING_PLAN_UNAVAILABLE = "coding_plan_unavailable";
const log = createServiceLogger("codingPlanSubscription");

interface CodingPlanSubscriptionServiceDependencies {
  apiClient: ApiClient;
  loadOAuthAccountMaterial: (family: ProviderFamilyDomain) => Promise<OAuthAccountMaterial | null>;
  credentialService: Pick<ICredentialService, "load">;
  resolveOffPeakModelSelectionView?: () => Promise<ModelSelectionView>;
  resolveDynamicWorkflowUserMode?: () => Promise<unknown>;
}

interface RemoteEnvelope<T> {
  code?: number;
  msg?: string;
  success?: boolean;
  data?: T | null;
}

interface ManualClaimPlanPreviewPayload {
  server_time?: number;
  plans?: Array<{
    plan_id?: string;
    name?: string;
    description?: string;
    priority?: number;
    entitlements?: Array<{
      entitlement_id?: string;
      show_name?: string;
      meter?: string;
      unit_type?: string;
      capabilities?: string[];
      grant_units?: number;
      period?: string;
      priority?: number;
      effective_at?: number;
    }>;
  }>;
}

interface ManualClaimPlanClaimPayload {
  server_time?: number;
  message?: unknown;
  plan?: {
    user_plan_id?: string;
    plan_id?: string;
    status?: string;
    starts_at?: number;
    ends_at?: number;
    entitlements?: Array<{
      entitlement_id?: string;
      show_name?: string;
      effective_at?: number;
    }>;
  };
}

interface PixCodeClientConfigEnvelope {
  code?: number;
  msg?: string;
  success?: boolean;
  data?: {
    configs?:
      | (RequestVerificationClientConfig & {
          forceUpdate?: ForceUpdateConfig | null;
          codingPlanBillingDiscount?: CodingPlanBillingDiscountConfig;
          codingPlanStaticProducts?: CodingPlanStaticProductsConfig;
          codingPlanStaticTeamProducts?: CodingPlanStaticTeamProductsConfig;
          startPlanPreview?: StartPlanPreviewConfig | null;
          offPeak?: {
            enable_offpeak_task?: boolean;
          } | null;
          modelContextBudget?: {
            strategy?: unknown;
          } | null;
          dynamicWorkflow?: {
            mode?: unknown;
          } | null;
        })
      | null;
  } | null;
}

function readServerTimeMilliseconds(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value * 1_000
    : undefined;
}

function resolveClientPlatformKey(): string {
  return `${process.platform}-${process.arch}`;
}

export function resolveCodingPlanClientConfigUrl(env: NodeJS.ProcessEnv): URL {
  return new URL(buildRuntimePixCodeApiUrl(env, PIXCODE_CLIENT_CONFIG_API_PREFIX));
}

function readRemoteErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message || error.name;
  }
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") {
      return message;
    }
  }
  return String(error);
}

function isUnrenderableRemoteErrorMessage(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  return (
    normalized.startsWith("<!doctype") ||
    /<\s*(html|head|body|script|style|title|meta)\b/.test(normalized) ||
    normalized.includes("errors.aliyun.com") ||
    normalized.includes("request has been blocked") ||
    normalized.includes("unexpected token '<'") ||
    normalized.includes("unexpected end of json input") ||
    normalized.includes("invalid json response")
  );
}

async function readCodingPlanApiJson<T>(
  apiClient: ApiClient,
  input: string | URL,
  init?: ApiRequestInit,
): Promise<T> {
  try {
    return await readApiJson<T>(apiClient, input, init);
  } catch (error) {
    const message = readRemoteErrorMessage(error);
    if (isUnrenderableRemoteErrorMessage(message)) {
      if (error instanceof ApiError) {
        throw new ApiError({
          message: CODING_PLAN_SYSTEM_BUSY,
          url: error.url,
          method: error.method,
          status: error.status,
          responseHeaders: error.responseHeaders,
          cause: error.cause,
        });
      }
      throw new Error(CODING_PLAN_SYSTEM_BUSY);
    }
    throw error;
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidCardCopyConfigItem(value: unknown): boolean {
  if (typeof value === "string") {
    return value.trim().length > 0;
  }
  if (!value || typeof value !== "object") {
    return false;
  }
  const item = value as Record<string, unknown>;
  return (
    isNonEmptyString(item.text) && (item.tooltip === undefined || typeof item.tooltip === "string")
  );
}

function isValidCardCopyConfig(value: unknown): boolean {
  return value === undefined || (Array.isArray(value) && value.every(isValidCardCopyConfigItem));
}

function isCodingPlanStaticTeamProduct(value: unknown): value is CodingPlanStaticTeamProduct {
  if (!value || typeof value !== "object") {
    return false;
  }
  const product = value as Record<string, unknown>;
  return (
    isNonEmptyString(product.productId) &&
    isNonEmptyString(product.productName) &&
    (product.tier === "LITE" || product.tier === "PRO" || product.tier === "MAX") &&
    (product.subscribeMode === "CONTINUOUS" || product.subscribeMode === "ONE_TIME") &&
    (product.subscribePeriod === "MONTHLY" ||
      product.subscribePeriod === "QUARTERLY" ||
      product.subscribePeriod === "YEARLY") &&
    isNonEmptyString(product.purchaseMethodName) &&
    product.priceCurrency === "CNY" &&
    isValidCardCopyConfig(product.equity) &&
    isValidCardCopyConfig(product.description)
  );
}

function assertClientConfigOk(payload: PixCodeClientConfigEnvelope): void {
  if (payload.code !== undefined && payload.code !== 0) {
    throw new Error(payload.msg?.trim() || "PixCode client config request failed");
  }
}

function unwrapClientConfigProducts(
  payload: PixCodeClientConfigEnvelope,
): CodingPlanStaticProductsConfig {
  assertClientConfigOk(payload);
  const products = payload.data?.configs?.codingPlanStaticProducts;
  if (!products || typeof products !== "object") {
    throw new Error("PixCode client config missing Coding Plan products");
  }
  return products;
}

function unwrapClientConfigTeamProducts(
  payload: PixCodeClientConfigEnvelope,
): CodingPlanStaticTeamProductsConfig {
  assertClientConfigOk(payload);
  const products: unknown = payload.data?.configs?.codingPlanStaticTeamProducts;
  if (!products || typeof products !== "object") {
    throw new Error("PixCode client config missing Coding Plan team products");
  }
  for (const providerProducts of Object.values(products)) {
    if (
      !Array.isArray(providerProducts) ||
      !providerProducts.every(isCodingPlanStaticTeamProduct)
    ) {
      throw new Error("PixCode client config has invalid Coding Plan team products");
    }
  }
  return products as CodingPlanStaticTeamProductsConfig;
}

function unwrapClientConfigBillingDiscount(
  payload: PixCodeClientConfigEnvelope,
): CodingPlanBillingDiscountConfig | undefined {
  assertClientConfigOk(payload);
  const configs = payload.data?.configs;
  if (!configs || !("codingPlanBillingDiscount" in configs)) {
    return undefined;
  }
  return configs.codingPlanBillingDiscount;
}

function isValidStartPlanPreviewEntitlement(
  entitlement: StartPlanPreviewConfig["entitlements"][number],
): boolean {
  return (
    typeof entitlement?.grantUnits === "number" &&
    typeof entitlement.meter === "string" &&
    typeof entitlement.period === "string" &&
    typeof entitlement.showName === "string" &&
    typeof entitlement.unitType === "string"
  );
}

function unwrapClientConfigStartPlanPreview(
  payload: PixCodeClientConfigEnvelope,
): StartPlanPreviewConfig | null {
  assertClientConfigOk(payload);
  const preview = payload.data?.configs?.startPlanPreview;
  if (!preview) {
    return null;
  }
  if (
    typeof preview.planId !== "string" ||
    typeof preview.name !== "string" ||
    !Array.isArray(preview.entitlements)
  ) {
    throw new Error("PixCode client config invalid Start Plan preview");
  }
  return {
    planId: preview.planId,
    name: preview.name,
    entitlements: preview.entitlements.filter(isValidStartPlanPreviewEntitlement),
  };
}

function unwrapClientConfigForceUpdate(
  payload: PixCodeClientConfigEnvelope,
): ForceUpdateConfig | null {
  assertClientConfigOk(payload);
  const forceUpdate = payload.data?.configs?.forceUpdate;
  if (!forceUpdate) {
    return null;
  }
  const minimalVersion = forceUpdate.minimalVersion;
  if (typeof minimalVersion !== "string" || minimalVersion.trim() === "") {
    return null;
  }
  return { minimalVersion: minimalVersion.trim() };
}

const EMPTY_OFF_PEAK_MODEL_SELECTION_VIEW: ModelSelectionView = Object.freeze({
  revision: 0,
  providers: Object.freeze([]),
});

export function resolveOffPeakClientConfig(
  payload: PixCodeClientConfigEnvelope,
  env: NodeJS.ProcessEnv,
  modelSelectionView: ModelSelectionView = EMPTY_OFF_PEAK_MODEL_SELECTION_VIEW,
): OffPeakClientConfig {
  const hasModels = modelSelectionView.providers.some((provider) => provider.models.length > 0);
  if (env["PIXCODE_OFFPEAK_MOCK"] === "1") {
    return {
      enabled: hasModels,
      modelSelectionView,
      codingPlanActive: env["PIXCODE_OFFPEAK_MOCK_NO_PLAN"] !== "1",
    };
  }
  const raw = payload.data?.configs?.offPeak;
  return {
    enabled: raw?.enable_offpeak_task === true && hasModels,
    modelSelectionView,
  };
}

function unavailable(): never {
  throw new Error(CODING_PLAN_UNAVAILABLE);
}

/**
 * PixCode does not have any built-in Coding Plan subscription provider: platform-level client/configs reading
 * (Forced updates, dynamic workflow, idle tasks, request verification) Continue to use PixCode’s own interface,
 * The purchase and enterprise package interfaces are uniformly returned as unavailable.
 */
export function createCodingPlanSubscriptionService(
  dependencies: CodingPlanSubscriptionServiceDependencies,
): ICodingPlanSubscriptionService {
  const { apiClient, credentialService, resolveOffPeakModelSelectionView } = dependencies;
  let clientConfigKey = "";
  let clientConfigSnapshot: PixCodeClientConfigEnvelope | null = null;
  let clientConfigSnapshotExpiresAt = 0;
  let clientConfigRequest: Promise<PixCodeClientConfigEnvelope> | null = null;

  async function getClientConfigs(): Promise<PixCodeClientConfigEnvelope> {
    const authorization = await resolveOptionalPixCodeAuthorization(() =>
      credentialService.load(PIXCODE_JWT_TOKEN_KEY),
    );
    const url = resolveCodingPlanClientConfigUrl(process.env);
    url.searchParams.set("app_version", PIXCODE_VERSION);
    url.searchParams.set("platform", resolveClientPlatformKey());
    const key = JSON.stringify([url.toString(), authorization]);
    if (clientConfigKey !== key) {
      clientConfigKey = key;
      clientConfigSnapshot = null;
      clientConfigSnapshotExpiresAt = 0;
      clientConfigRequest = null;
    }
    if (clientConfigSnapshot && clientConfigSnapshotExpiresAt > Date.now()) {
      return clientConfigSnapshot;
    }
    if (clientConfigRequest) return clientConfigRequest;

    const request = readCodingPlanApiJson<PixCodeClientConfigEnvelope>(apiClient, url, {
      method: "GET",
      redirect: "error",
      timeoutMs: REQUEST_TIMEOUT_MS,
      ...(authorization ? { headers: { Authorization: authorization } } : {}),
    });
    clientConfigRequest = request;
    try {
      const payload = await request;
      if (clientConfigRequest === request) {
        clientConfigSnapshot = payload;
        clientConfigSnapshotExpiresAt = Date.now() + CLIENT_CONFIG_CACHE_TTL_MS;
      }
      return payload;
    } finally {
      if (clientConfigRequest === request) clientConfigRequest = null;
    }
  }

  function clearClientConfigSnapshot(): void {
    clientConfigSnapshot = null;
    clientConfigSnapshotExpiresAt = 0;
  }

  return {
    batchPreview: async () => unavailable(),
    getStaticProducts: async () => unwrapClientConfigProducts(await getClientConfigs()),
    getStaticTeamProducts: async () => unwrapClientConfigTeamProducts(await getClientConfigs()),
    getStartPlanPreview: async () => unwrapClientConfigStartPlanPreview(await getClientConfigs()),
    async getManualClaimPlanPreviews(): Promise<ManualClaimPlanPreviewSnapshot> {
      const token = (await credentialService.load(PIXCODE_JWT_TOKEN_KEY))?.trim();
      const url = new URL(
        buildRuntimePixCodeApiUrl(process.env, "/api/v1/pixcode-plan/billing/preview"),
      );
      url.searchParams.set("app_version", PIXCODE_VERSION);
      url.searchParams.set("platform", resolveClientPlatformKey());
      const payload = await readCodingPlanApiJson<RemoteEnvelope<ManualClaimPlanPreviewPayload>>(
        apiClient,
        url,
        {
          method: "GET",
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          timeoutMs: REQUEST_TIMEOUT_MS,
        },
      );
      if (payload.code !== undefined && payload.code !== 0) {
        throw new Error(payload.msg?.trim() || "manual_claim_preview_failed");
      }
      if (!payload.data) {
        throw new Error(payload.msg?.trim() || "manual_claim_preview_missing_data");
      }
      const data = payload.data;
      const serverTime = readServerTimeMilliseconds(data.server_time);
      const plans = (data.plans ?? []).flatMap((plan) => {
        const planId = plan.plan_id?.trim() ?? "";
        if (!planId) return [];
        return [
          {
            planId,
            name: plan.name?.trim() || planId,
            description: plan.description?.trim() ?? "",
            priority: Number.isFinite(plan.priority) ? (plan.priority ?? 0) : 0,
            entitlements: (plan.entitlements ?? []).flatMap((entitlement) => {
              const entitlementId = entitlement.entitlement_id?.trim() ?? "";
              if (!entitlementId) return [];
              return [
                {
                  entitlementId,
                  showName: entitlement.show_name?.trim() ?? "",
                  meter: entitlement.meter?.trim() ?? "",
                  unitType: entitlement.unit_type?.trim() ?? "",
                  capabilities: entitlement.capabilities ?? [],
                  grantUnits: Number.isFinite(entitlement.grant_units)
                    ? (entitlement.grant_units ?? 0)
                    : 0,
                  period: entitlement.period?.trim() ?? "",
                  priority: Number.isFinite(entitlement.priority) ? (entitlement.priority ?? 0) : 0,
                  ...(Number.isFinite(entitlement.effective_at)
                    ? { effectiveAt: entitlement.effective_at }
                    : {}),
                },
              ];
            }),
          },
        ];
      });
      return { ...(serverTime === undefined ? {} : { serverTime }), plans };
    },
    async claimManualPlan(
      request: ManualClaimPlanClaimRequest,
    ): Promise<ManualClaimPlanClaimResult> {
      const token = (await credentialService.load(PIXCODE_JWT_TOKEN_KEY))?.trim();
      if (!token) {
        return { success: false, code: 401, message: "" };
      }
      const payload = await readCodingPlanApiJson<
        Omit<RemoteEnvelope<ManualClaimPlanClaimPayload>, "code"> & { code?: number | string }
      >(
        apiClient,
        new URL(buildRuntimePixCodeApiUrl(process.env, "/api/v1/pixcode-plan/billing/claim")),
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            ...requestVerificationClaimHeaders(request),
            "X-PixCode-App-Version": PIXCODE_VERSION,
            "X-Platform": resolveClientPlatformKey(),
          },
          body: JSON.stringify({ plan_id: request.planId }),
          timeoutMs: REQUEST_TIMEOUT_MS,
        },
      );
      const rawCode = payload.code;
      const code =
        typeof rawCode === "number"
          ? rawCode
          : typeof rawCode === "string" && /^\d+$/.test(rawCode)
            ? Number(rawCode)
            : -1;
      const serverTime = readServerTimeMilliseconds(payload.data?.server_time);
      if (code !== 0 || !payload.data?.plan) {
        const failureEndsAt = payload.data?.plan?.ends_at;
        return {
          success: false,
          code,
          message: typeof payload.data?.message === "string" ? payload.data.message : "",
          ...(serverTime === undefined ? {} : { serverTime }),
          ...(Number.isFinite(failureEndsAt) ? { failureEndsAt } : {}),
        };
      }
      const plan = payload.data.plan;
      return {
        success: true,
        code,
        message: payload.msg?.trim() ?? "",
        ...(serverTime === undefined ? {} : { serverTime }),
        plan: {
          userPlanId: plan.user_plan_id?.trim() ?? "",
          planId: plan.plan_id?.trim() || request.planId,
          status: plan.status?.trim() ?? "",
          ...(Number.isFinite(plan.starts_at) ? { startsAt: plan.starts_at } : {}),
          ...(Number.isFinite(plan.ends_at) ? { endsAt: plan.ends_at } : {}),
          entitlements: (plan.entitlements ?? []).flatMap((entitlement) => {
            const entitlementId = entitlement.entitlement_id?.trim() ?? "";
            if (!entitlementId) return [];
            return [
              {
                entitlementId,
                showName: entitlement.show_name?.trim() ?? "",
                ...(Number.isFinite(entitlement.effective_at)
                  ? { effectiveAt: entitlement.effective_at }
                  : {}),
              },
            ];
          }),
        },
      };
    },
    async getOffPeakClientConfig(options?: {
      forceRefresh?: boolean;
    }): Promise<OffPeakClientConfig> {
      if (process.env["PIXCODE_OFFPEAK_MOCK"] === "1") {
        const modelSelectionView = await resolveOffPeakModelSelectionView?.();
        return resolveOffPeakClientConfig({}, process.env, modelSelectionView);
      }
      if (options?.forceRefresh) {
        clearClientConfigSnapshot();
      }
      const payload = await getClientConfigs();
      const modelSelectionView = await resolveOffPeakModelSelectionView?.();
      return resolveOffPeakClientConfig(payload, process.env, modelSelectionView);
    },
    async getDynamicWorkflowClientConfig(options?: {
      forceRefresh?: boolean;
    }): Promise<DynamicWorkflowClientConfig> {
      if (normalizeDynamicWorkflowMode(process.env[PIXCODE_DYNAMIC_WORKFLOW_MODE_ENV])) {
        return resolveDynamicWorkflowClientConfig({ remote: undefined, env: process.env });
      }
      if (options?.forceRefresh) {
        clearClientConfigSnapshot();
      }
      let offer: DynamicWorkflowClientConfig;
      try {
        const payload = await getClientConfigs();
        offer = resolveDynamicWorkflowClientConfig({
          remote: payload.data?.configs?.dynamicWorkflow,
          env: process.env,
        });
      } catch (error) {
        log.warn(
          undefined,
          "Failed to read dynamic workflow grayscale configuration, load processing on demand",
          {
            errorMessage: error instanceof Error ? error.message : String(error),
          },
        );
        offer = createDynamicWorkflowClientConfig(
          DYNAMIC_WORKFLOW_MODE_ON_FETCH_FAILURE,
          "default",
        );
      }
      const resolveUserMode = dependencies.resolveDynamicWorkflowUserMode;
      return resolveUserMode ? applyDynamicWorkflowUserMode(offer, await resolveUserMode()) : offer;
    },
    async getModelContextBudgetStrategy(): Promise<PixCodeModelContextBudgetStrategy> {
      return DEFAULT_PIXCODE_MODEL_CONTEXT_BUDGET_STRATEGY;
    },
    getBillingDiscount: async () => unwrapClientConfigBillingDiscount(await getClientConfigs()),
    async getRequestVerificationConfig(): Promise<RequestVerificationConfig | null> {
      const payload = await getClientConfigs();
      if ((payload.code !== undefined && payload.code !== 0) || payload.success === false) {
        throw new Error("Request verification configuration is invalid");
      }
      return readValidatedRequestVerificationConfig(payload.data?.configs);
    },
    getForceUpdateConfig: async () => unwrapClientConfigForceUpdate(await getClientConfigs()),
    productInfo: async () => unavailable(),
    preview: async () => unavailable(),
    createSign: async () => unavailable(),
    updateSign: async () => unavailable(),
    checkPayment: async () => unavailable(),
    checkPendingOrders: async () => unavailable(),
    queryStripeCards: async () => unavailable(),
    bindStripeCard: async () => unavailable(),
    unbindStripeCard: async () => unavailable(),
    payStripe: async () => unavailable(),
    checkPaypalSupport: async () => unavailable(),
    createPaypalSetupToken: async () => unavailable(),
    subscribePaypal: async () => unavailable(),
    getEnterprisePricing: async () => unavailable(),
    getEnterpriseBalance: async () => unavailable(),
    calculateEnterpriseOrder: async () => unavailable(),
    createEnterpriseOrder: async () => unavailable(),
    getEnterprisePendingOrders: async () => unavailable(),
    cancelEnterpriseOrder: async () => unavailable(),
    continueEnterpriseOrderPayment: async () => unavailable(),
    checkEnterpriseOrderStatus: async () => unavailable(),
  };
}
