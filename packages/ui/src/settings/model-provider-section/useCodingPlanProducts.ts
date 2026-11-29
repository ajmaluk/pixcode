/* eslint-disable max-lines -- The Coding Plan package needs to centrally handle static packages, remote trial calculations, cache and login state rollback to avoid breaking up the shared state. */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CODING_PLAN_SYSTEM_BUSY,
  isCodingPlanModelProviderId,
  type CodingPlanBatchPreviewResponse,
  type CodingPlanProductPreviewPayment,
  type CodingPlanStaticProduct,
  type CodingPlanStaticProductsConfig,
} from "@pixcode/shared";
import { useOptionalServices } from "@/hooks/useServices.js";
import { logger } from "@/logger.js";
import {
  normalizeCodingPlanCardCopyItems,
  type CodingPlanProductDisplay,
} from "@/settings/model-provider-section/codingPlanProductPresentation.js";
import type { CodingPlanProviderId } from "@/settings/model-provider-section/constants.js";

interface CodingPlanProductsState {
  snapshot: CodingPlanProductsSnapshot | null;
  loading: boolean;
  error: string | null;
}

type CodingPlanProductsSnapshot = Omit<CodingPlanBatchPreviewResponse, "productList"> & {
  productList: CodingPlanProductDisplay[];
};

const CODING_PLAN_OAUTH_REQUIRED_ERROR = "coding_plan_oauth_required";
const CODING_PLAN_PRODUCTS_CACHE_TTL_MS = 30_000;
const CODING_PLAN_STATIC_PRODUCTS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
let productRequestCache = new WeakMap<object, Map<string, Promise<CodingPlanProductsSnapshot>>>();
let productSnapshotCache = new WeakMap<
  object,
  Map<string, { snapshot: CodingPlanProductsSnapshot; expiresAt: number }>
>();
let productCacheGeneration = new WeakMap<object, Map<string, number>>();
let staticProductsConfigCache = new WeakMap<
  object,
  { config: CodingPlanStaticProductsConfig; expiresAt: number }
>();
let staticProductsConfigRequest = new WeakMap<object, Promise<CodingPlanStaticProductsConfig>>();

function getServiceCache<T>(
  cache: WeakMap<object, Map<string, T>>,
  service: object,
): Map<string, T> {
  const existing = cache.get(service);
  if (existing) return existing;
  const created = new Map<string, T>();
  cache.set(service, created);
  return created;
}

export function useCodingPlanProducts(
  providerId: CodingPlanProviderId,
  options?: { remotePreviewEnabled?: boolean },
) {
  const services = useOptionalServices();
  const service = services?.codingPlanSubscriptionService;
  const supportedProvider = isCodingPlanModelProviderId(providerId);
  const enabled = supportedProvider && options?.remotePreviewEnabled !== false;
  const staticSnapshot = useMemo(() => buildStaticProductsSnapshot(providerId), [providerId]);
  const [state, setState] = useState<CodingPlanProductsState>(() => ({
    snapshot: null,
    loading: supportedProvider,
    error: null,
  }));

  const refresh = useCallback(
    async (options?: { force?: boolean }) => {
      if (!supportedProvider) {
        setState({
          snapshot: staticSnapshot,
          loading: false,
          error: "unsupported",
        });
        return;
      }
      if (!enabled) {
        const loadedStaticSnapshot = service
          ? await loadCodingPlanStaticProductsSnapshotForTest(providerId, service)
          : staticSnapshot;
        setState({
          // Paid batch-preview is prohibited when not logged in/not connected, but static packages must still be displayed.
          // Previously, an empty snapshot + loading was returned here, causing the package list to be stuck in the loading state.
          snapshot: loadedStaticSnapshot,
          loading: false,
          error: null,
        });
        return;
      }
      if (!service) {
        setState({
          snapshot: staticSnapshot,
          loading: false,
          error: "service_unavailable",
        });
        return;
      }

      setState((current) => ({
        // After the static package is changed to remote configuration, there is no local data to check when viewing the package list for the first time;
        // The snapshot must be kept empty during the request configuration and trial calculation, so that the outer layer can display the entire loading state instead of flashing the empty list first.
        snapshot: options?.force === true ? current.snapshot : null,
        loading: true,
        error: null,
      }));

      let loadedStaticSnapshot = staticSnapshot;
      try {
        const staticProducts = await loadCodingPlanStaticProductListForTest(providerId, service);
        loadedStaticSnapshot = buildStaticProductsSnapshotFromList(providerId, staticProducts);
        const snapshot = await loadCodingPlanProducts(
          providerId,
          service,
          options?.force === true,
          staticProducts,
        );
        setState({
          snapshot,
          loading: false,
          error: null,
        });
      } catch (error) {
        const message = normalizeErrorMessage(error);
        logger.warn("[useCodingPlanProducts] Failed to read Coding Plan package", {
          providerId,
          error: message,
        });
        setState((current) => ({
          // If manual refresh fails, the previous valid preview cannot be overwritten with a static package.
          // soldOut/canPurchase/forbidden only exists in batch-preview. After overwriting, the period list will miscalculate "sold out" as available for subscription.
          snapshot: resolveCodingPlanProductsFailureSnapshot(
            current.snapshot,
            loadedStaticSnapshot,
          ),
          loading: false,
          error: message,
        }));
      }
    },
    [enabled, providerId, service, staticSnapshot, supportedProvider],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return {
    ...state,
    refresh,
  };
}

export async function loadCodingPlanProductsForTest(
  providerId: CodingPlanProviderId,
  service: NonNullable<ReturnType<typeof useOptionalServices>>["codingPlanSubscriptionService"],
  force: boolean,
  staticProducts?: CodingPlanStaticProduct[],
): Promise<CodingPlanProductsSnapshot> {
  const now = Date.now();
  const requestCache = getServiceCache(productRequestCache, service);
  const snapshotCache = getServiceCache(productSnapshotCache, service);
  const generationCache = getServiceCache(productCacheGeneration, service);
  const generation = force
    ? invalidateCodingPlanProductsCache(providerId, service)
    : (generationCache.get(providerId) ?? 0);
  const cachedSnapshot = snapshotCache.get(providerId);
  if (!force && cachedSnapshot && cachedSnapshot.expiresAt > now) {
    return cachedSnapshot.snapshot;
  }

  const cachedPromise = requestCache.get(providerId);
  if (!force && cachedPromise) {
    return cachedPromise;
  }

  // React strict mode and setting page status refresh will repeatedly mount the package card for a short period of time.
  // The package preview interface will occasionally return "System Busy" for continuous requests; here, ongoing requests are merged and only successful results are cached.
  // Manual refresh, login/connection success and purchase completion all use force to bypass the cache to avoid long-term staleness of transaction status.
  // Successful login/connection must also make the old non-login trial calculation request lose the write cache qualification to prevent it from overwriting the new login state trial calculation result after returning late.
  const promise = loadBatchPreviewWithStaticProducts(providerId, service, staticProducts ?? []);
  requestCache.set(providerId, promise);

  try {
    const snapshot = await promise;
    if ((generationCache.get(providerId) ?? 0) === generation) {
      snapshotCache.set(providerId, {
        snapshot,
        expiresAt: now + CODING_PLAN_PRODUCTS_CACHE_TTL_MS,
      });
    }
    return snapshot;
  } finally {
    if (requestCache.get(providerId) === promise) {
      requestCache.delete(providerId);
    }
  }
}

export async function loadCodingPlanStaticProductsSnapshotForTest(
  providerId: CodingPlanProviderId,
  service: NonNullable<ReturnType<typeof useOptionalServices>>["codingPlanSubscriptionService"],
): Promise<CodingPlanProductsSnapshot> {
  const staticProducts = await loadCodingPlanStaticProductListForTest(providerId, service);
  return buildStaticProductsSnapshotFromList(providerId, staticProducts);
}

const loadCodingPlanProducts = loadCodingPlanProductsForTest;

export function resolveCodingPlanProductsFailureSnapshot(
  currentSnapshot: CodingPlanProductsSnapshot | null,
  fallbackSnapshot: CodingPlanProductsSnapshot,
): CodingPlanProductsSnapshot {
  return currentSnapshot ?? fallbackSnapshot;
}

export function clearCodingPlanProductsCacheForTest() {
  productRequestCache = new WeakMap();
  productSnapshotCache = new WeakMap();
  productCacheGeneration = new WeakMap();
  staticProductsConfigCache = new WeakMap();
  staticProductsConfigRequest = new WeakMap();
}

function invalidateCodingPlanProductsCache(providerId: CodingPlanProviderId, service: object) {
  const generationCache = getServiceCache(productCacheGeneration, service);
  const nextGeneration = (generationCache.get(providerId) ?? 0) + 1;
  generationCache.set(providerId, nextGeneration);
  getServiceCache(productRequestCache, service).delete(providerId);
  getServiceCache(productSnapshotCache, service).delete(providerId);
  return nextGeneration;
}

async function loadBatchPreviewWithStaticProducts(
  providerId: CodingPlanProviderId,
  service: NonNullable<ReturnType<typeof useOptionalServices>>["codingPlanSubscriptionService"],
  staticProducts: CodingPlanStaticProduct[],
): Promise<CodingPlanProductsSnapshot> {
  const previewSnapshot = await service.batchPreview({ providerId });
  const previewByProductId = new Map(
    previewSnapshot.productList.map((product) => [product.productId, product]),
  );
  const productList =
    staticProducts.length > 0
      ? buildStaticProductDisplayList(staticProducts).map((product) =>
          mergeStaticProductWithPreview(product, previewByProductId.get(product.productId)),
        )
      : previewSnapshot.productList.map((product) => ({
          ...product,
          hasPreview: true,
        }));

  return {
    ...previewSnapshot,
    productList: filterCodingPlanPurchaseProducts(providerId, productList),
  };
}

function buildStaticProductsSnapshot(providerId: CodingPlanProviderId): CodingPlanProductsSnapshot {
  return buildStaticProductsSnapshotFromList(providerId, []);
}

function buildStaticProductsSnapshotFromList(
  providerId: CodingPlanProviderId,
  staticProducts: CodingPlanStaticProduct[],
): CodingPlanProductsSnapshot {
  return {
    productList: filterCodingPlanPurchaseProducts(
      providerId,
      buildStaticProductDisplayList(staticProducts),
    ),
    isSubscribed: false,
    isAuthenticated: null,
  };
}

function buildStaticProductDisplayList(
  products: CodingPlanStaticProduct[],
): CodingPlanProductDisplay[] {
  return products.map((product) => {
    const descriptionItems = normalizeCodingPlanCardCopyItems(
      typeof product.description === "string"
        ? product.description.split(/\r?\n/)
        : product.description,
    );
    return {
      ...product,
      // The presentation model still requires newline strings for the old card logic to read, while retaining structured entries,
      // Otherwise, the single tooltip delivered by client/configs will be lost during normalization.
      productDescription:
        descriptionItems.length > 0
          ? descriptionItems.map((item) => item.text).join("\n")
          : typeof product.description === "string"
            ? product.description
            : undefined,
      descriptionItems,
      equity: normalizeCodingPlanCardCopyItems(product.equity ?? []),
      hasPreview: false,
    };
  });
}

export async function loadCodingPlanStaticProductListForTest(
  providerId: CodingPlanProviderId,
  service: NonNullable<ReturnType<typeof useOptionalServices>>["codingPlanSubscriptionService"],
): Promise<CodingPlanStaticProduct[]> {
  try {
    const config = await loadCodingPlanStaticProductsConfig(service);
    // The package description is maintained uniformly by the remote client/configs, and the front-end can no longer be overwritten by Lite/Pro/Max.
    // Otherwise, the settings page will still display the old copy after the remote update.
    return config[providerId] ?? [];
  } catch (error) {
    logger.warn(
      "[useCodingPlanProducts] Failed to read the static package of the remote Coding Plan",
      {
        providerId,
        error: normalizeErrorMessage(error),
      },
    );
    return [];
  }
}

function filterCodingPlanPurchaseProducts<
  TProduct extends { productId: string | null | undefined },
>(_providerId: CodingPlanProviderId, products: TProduct[]): TProduct[] {
  return products;
}

async function loadCodingPlanStaticProductsConfig(
  service: NonNullable<ReturnType<typeof useOptionalServices>>["codingPlanSubscriptionService"],
): Promise<CodingPlanStaticProductsConfig> {
  const now = Date.now();
  const cached = staticProductsConfigCache.get(service);
  if (cached && cached.expiresAt > now) {
    return cached.config;
  }
  const cachedRequest = staticProductsConfigRequest.get(service);
  if (cachedRequest) {
    return cachedRequest;
  }

  if (typeof service.getStaticProducts !== "function") {
    return {};
  }

  // Static packages come from remote client/configs, but only need to be requested when the user actually views the list of packages;
  // Here we do one-day memory caching and merging of ongoing requests to avoid page re-rendering or repeated configuration of multiple provider cards.
  const request = service.getStaticProducts();
  staticProductsConfigRequest.set(service, request);
  try {
    const config = await request;
    staticProductsConfigCache.set(service, {
      config,
      expiresAt: now + CODING_PLAN_STATIC_PRODUCTS_CACHE_TTL_MS,
    });
    return config;
  } finally {
    if (staticProductsConfigRequest.get(service) === request) {
      staticProductsConfigRequest.delete(service);
    }
  }
}

function mergeStaticProductWithPreview(
  staticProduct: CodingPlanProductDisplay,
  previewProduct: CodingPlanProductPreviewPayment | undefined,
): CodingPlanProductDisplay {
  if (!previewProduct) {
    return {
      ...staticProduct,
      hasPreview: false,
    };
  }

  return {
    ...staticProduct,
    inCurrentPeriod: previewProduct.inCurrentPeriod,
    lastValid: previewProduct.lastValid,
    effectiveTime: previewProduct.effectiveTime,
    originalAmount: previewProduct.originalAmount,
    discountAmount: previewProduct.discountAmount,
    payAmount: previewProduct.payAmount,
    monthlyOriginalAmount: previewProduct.monthlyOriginalAmount,
    monthlyRenewAmount: previewProduct.monthlyRenewAmount,
    monthlyPayAmount: previewProduct.monthlyPayAmount,
    renewAmount: previewProduct.renewAmount,
    canPurchase: previewProduct.canPurchase,
    soldOut: previewProduct.soldOut,
    hasFirstTimeSubscriptionPromo: previewProduct.hasFirstTimeSubscriptionPromo,
    delay: previewProduct.delay,
    canRepurchase: previewProduct.canRepurchase,
    forbidden: previewProduct.forbidden,
    campaignDiscountDetails: previewProduct.campaignDiscountDetails,
    hasPreview: true,
  };
}

export function normalizeErrorMessage(error: unknown): string {
  const message = readErrorMessage(error);
  if (isCodingPlanSystemBusyMessage(message)) {
    // The payment interface may return WAF HTML or JSON parsing errors.
    // This type of content cannot be displayed directly to users, and a unified prompt indicates that the system is busy.
    return CODING_PLAN_SYSTEM_BUSY;
  }
  if (isCodingPlanOAuthRequiredMessage(message)) {
    // The package/payment interface still relies on the OAuth login state.
    // When the token expires, is damaged, or is missing, the user must be guided to log in/connect again, and the original token error on the backend cannot be directly displayed.
    return CODING_PLAN_OAUTH_REQUIRED_ERROR;
  }
  return message;
}

export function isCodingPlanOAuthRequiredError(error: string): boolean {
  return error === CODING_PLAN_OAUTH_REQUIRED_ERROR || isCodingPlanOAuthRequiredMessage(error);
}

export function isCodingPlanSystemBusyError(error: string): boolean {
  return error === CODING_PLAN_SYSTEM_BUSY || isCodingPlanSystemBusyMessage(error);
}

function readErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message || error.name;
  }
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) {
      return message;
    }
  }
  return String(error);
}

function isCodingPlanSystemBusyMessage(message: string): boolean {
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

function isCodingPlanOAuthRequiredMessage(message: string): boolean {
  const normalized = message.toLowerCase();
  return (
    normalized.includes("oauth_required") ||
    /\b401\b|\b403\b/.test(normalized) ||
    normalized.includes("unauthorized") ||
    normalized.includes("forbidden") ||
    normalized.includes("token expired") ||
    normalized.includes("expired or incorrect") ||
    normalized.includes("invalid token") ||
    normalized.includes("access token")
  );
}
