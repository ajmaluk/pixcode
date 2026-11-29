import {
  ApiError,
  DEFAULT_PIXCODE_ENDPOINT_ORIGIN,
  normalizePixCodeEndpointOrigin,
  rewritePixCodeEndpointUrl,
  type ApiClient,
  type ApiRequestInit,
} from "@pixcode/shared";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import { buildPixCodeSourceHeaders } from "../sourceHeaders.js";
import { withRequestIdHeader } from "./requestIdHeaders.js";

const log = createServiceLogger("node-api-client");

interface NodeApiClientOptions {
  fetchImpl?: typeof fetch;
  /** Only the refresh closure that has been verified for the current associated business request is returned; the call must not replay the original business request. */
  resolveAssociatedCredentialRefresh?: (
    input: string | URL,
    headers: Headers,
  ) => Promise<(() => Promise<void>) | null>;
  onPixCodeJwtInvalid?: (input: string | URL, headers: Headers) => void;
  isPixCodeJwtRequest?: (input: string | URL, headers: Headers) => boolean | Promise<boolean>;
  isBusinessUnauthorizedRequest?: (
    input: string | URL,
    headers: Headers,
  ) => boolean | Promise<boolean>;
  businessUnauthorizedObservationTimeoutMs?: number;
  resolveBusinessCredentialValidationRequest?: (
    input: string | URL,
    headers: Headers,
  ) => Promise<{ url: string; authorization: string; emptyBodyMeansInvalid: boolean } | null>;
  resolvePixCodeEndpointOrigin?: () => Promise<string> | string;
  /** Real-time interface language in the host memory; synchronous reading, X-Client-Language fallback process Intl locale when not injected or has no value. */
  resolveClientLanguage?: () => string | undefined;
}

const DEFAULT_BUSINESS_UNAUTHORIZED_OBSERVATION_TIMEOUT_MS = 1000;
const MAX_BUSINESS_UNAUTHORIZED_OBSERVATION_BYTES = 64 * 1024;

function waitWithAbort<T>(promise: Promise<T>, signal?: AbortSignal | null): Promise<T> {
  if (!signal) return promise;
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(new DOMException("The operation was aborted.", "AbortError"));
    const cleanup = () => signal.removeEventListener("abort", abort);
    signal.addEventListener("abort", abort, { once: true });
    promise.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (error: unknown) => {
        cleanup();
        reject(error);
      },
    );
    if (signal.aborted) {
      cleanup();
      abort();
    }
  });
}

function readChunkWithinTimeout(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  timeoutMs: number,
  signal?: AbortSignal | null,
): Promise<{ done: boolean; value?: Uint8Array } | null> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  return waitWithAbort(Promise.race([reader.read(), timeout]), signal)
    .catch(() => null)
    .finally(() => clearTimeout(timer));
}

function resolveMethod(init?: ApiRequestInit): string {
  return (init?.method ?? "GET").toUpperCase();
}

function resolveUrl(input: string | URL): string {
  return typeof input === "string" ? input : input.toString();
}

async function readBusinessAuthenticationResponse(
  response: Response,
  timeoutMs: number,
  signal?: AbortSignal | null,
): Promise<"unauthorized" | "empty" | null> {
  // The business interface encapsulates login expiration into HTTP 200. You cannot just look at the status; read the copy to avoid taking away the caller's text.
  // Continuous SSE does not have a full JSON body and observers cannot wait for the end of the stream or introduce resume semantics.
  if (response.headers.get("content-type")?.toLowerCase().startsWith("text/event-stream"))
    return null;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    if (signal?.aborted) return null;
    const body = response.clone().body;
    if (!body) return "empty";
    reader = body.getReader();
    const decoder = new TextDecoder();
    const deadline = Date.now() + timeoutMs;
    let bytes = 0;
    let text = "";
    while (true) {
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) return null;
      const result = await readChunkWithinTimeout(reader, remainingMs, signal);
      if (!result) return null;
      if (result.done) break;
      if (!result.value) return null;
      bytes += result.value.byteLength;
      if (bytes > MAX_BUSINESS_UNAUTHORIZED_OBSERVATION_BYTES) return null;
      text += decoder.decode(result.value, { stream: true });
    }
    text += decoder.decode();
    if (bytes === 0) return "empty";
    const payload: unknown = JSON.parse(text);
    return typeof payload === "object" &&
      payload !== null &&
      "code" in payload &&
      payload.code === 401
      ? "unauthorized"
      : null;
  } catch {
    // Empty text/HTML/damaged JSON can only prove that the request is abnormal and cannot be used to clean up the login state.
    return null;
  } finally {
    // The observation copy is best-effort; it is canceled in time when it times out, exceeds the limit, or fails to parse, and the connection cannot be occupied.
    if (reader) void reader.cancel().catch(() => undefined);
  }
}

function readHeaderKeys(headers: RequestInit["headers"] | undefined): string[] {
  if (!headers) {
    return [];
  }
  return [...new Headers(headers).keys()].sort();
}

function isRequestForEndpoint(input: string | URL, endpointOrigin: string): boolean {
  try {
    return new URL(resolveUrl(input)).origin === normalizePixCodeEndpointOrigin(endpointOrigin);
  } catch {
    return false;
  }
}

function withPixCodeEndpointHeaders(
  headers: RequestInit["headers"] | undefined,
  endpointOrigin: string,
  clientLanguage: string | undefined,
): RequestInit["headers"] {
  const next = new Headers(buildPixCodeSourceHeaders({ clientLanguage }));
  if (headers) {
    new Headers(headers).forEach((value, key) => {
      next.set(key, value);
    });
  }

  if (next.get("HTTP-Referer") === DEFAULT_PIXCODE_ENDPOINT_ORIGIN) {
    next.set("HTTP-Referer", endpointOrigin);
  }
  return next;
}

function resolveRequestHeaders(
  requestInput: string | URL,
  headers: RequestInit["headers"] | undefined,
  endpointOrigin: string,
  clientLanguage: string | undefined,
): RequestInit["headers"] | undefined {
  if (!isRequestForEndpoint(requestInput, endpointOrigin)) {
    return headers;
  }

  // For PixCode backend requests, only part of the business paths used to be manually replenished.
  // Unified injection by endpoint origin at the ApiClient exit to avoid missing links such as OAuth/config/billing/snapshot.
  return withPixCodeEndpointHeaders(headers, endpointOrigin, clientLanguage);
}

export class NodeApiClient implements ApiClient {
  private readonly fetchImpl?: typeof fetch;
  private readonly resolveAssociatedCredentialRefresh?: NodeApiClientOptions["resolveAssociatedCredentialRefresh"];
  private readonly resolvePixCodeEndpointOrigin?: () => Promise<string> | string;
  private readonly resolveClientLanguage?: NodeApiClientOptions["resolveClientLanguage"];
  private readonly onPixCodeJwtInvalid?: (input: string | URL, headers: Headers) => void;
  private readonly isPixCodeJwtRequest?: NodeApiClientOptions["isPixCodeJwtRequest"];
  private readonly isBusinessUnauthorizedRequest?: NodeApiClientOptions["isBusinessUnauthorizedRequest"];
  private readonly businessUnauthorizedObservationTimeoutMs: number;
  private readonly resolveBusinessCredentialValidationRequest?: NodeApiClientOptions["resolveBusinessCredentialValidationRequest"];
  private readonly businessValidations = new Map<
    string,
    {
      promise: Promise<boolean>;
      controller: AbortController;
      subscribers: number;
    }
  >();

  constructor(options: NodeApiClientOptions = {}) {
    this.fetchImpl = options.fetchImpl;
    this.resolveAssociatedCredentialRefresh = options.resolveAssociatedCredentialRefresh;
    this.onPixCodeJwtInvalid = options.onPixCodeJwtInvalid;
    this.isPixCodeJwtRequest = options.isPixCodeJwtRequest;
    this.isBusinessUnauthorizedRequest = options.isBusinessUnauthorizedRequest;
    this.resolveBusinessCredentialValidationRequest =
      options.resolveBusinessCredentialValidationRequest;
    this.businessUnauthorizedObservationTimeoutMs =
      options.businessUnauthorizedObservationTimeoutMs ??
      DEFAULT_BUSINESS_UNAUTHORIZED_OBSERVATION_TIMEOUT_MS;
    this.resolvePixCodeEndpointOrigin = options.resolvePixCodeEndpointOrigin;
    this.resolveClientLanguage = options.resolveClientLanguage;
  }

  private async confirmBusinessCredentialInvalid(
    input: string | URL,
    headers: Headers,
    response: Response,
    evidence: "unauthorized" | "empty" | null,
    signal?: AbortSignal | null,
  ): Promise<boolean> {
    if (signal?.aborted) return false;
    const check = await this.resolveBusinessCredentialValidationRequest?.(input, headers);
    if (!check || signal?.aborted) return false;
    const requestUrl = new URL(input),
      identityUrl = new URL(check.url);
    if (requestUrl.origin === identityUrl.origin && requestUrl.pathname === identityUrl.pathname)
      return response.status === 200 && evidence === "empty" && check.emptyBodyMeansInvalid;
    const key = JSON.stringify([check.url, check.authorization]);
    let entry = this.businessValidations.get(key);
    if (!entry) {
      const controller = new AbortController();
      const validationSignal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(this.businessUnauthorizedObservationTimeoutMs),
      ]);
      // Empty pricing/PAT response or ordinary 403 cannot log out directly. Use transport to verify identity and do not trigger observers recursively.
      const validation = Promise.resolve()
        .then(async () => {
          try {
            const identity = await waitWithAbort(
              (this.fetchImpl ?? globalThis.fetch)(check.url, {
                method: "GET",
                redirect: "error",
                headers: withRequestIdHeader({
                  Authorization: check.authorization,
                  "Content-Type": "application/json",
                }),
                signal: validationSignal,
              }),
              validationSignal,
            );
            if (identity.status === 401) return true;
            if (identity.status !== 200 && identity.status !== 403) return false;
            const result = await readBusinessAuthenticationResponse(
              identity,
              this.businessUnauthorizedObservationTimeoutMs,
              validationSignal,
            );
            return (
              result === "unauthorized" ||
              (identity.status === 200 && result === "empty" && check.emptyBodyMeansInvalid)
            );
          } catch {
            // If the verification is offline, timed out or the format is unknown, only the login can be retained; detection failure cannot be used as evidence of authentication failure.
            return false;
          }
        })
        .finally(() => {
          if (this.businessValidations.get(key)?.promise === validation)
            this.businessValidations.delete(key);
        });
      entry = { promise: validation, controller, subscribers: 0 };
      this.businessValidations.set(key, entry);
    }
    entry.subscribers += 1;
    try {
      return await waitWithAbort(entry.promise, signal);
    } finally {
      // Verification has been waiting independently. After the original request is canceled, it is still pending and may be logged out; each subscriber closes independently.
      // Only the last one to leave will cancel the shared transport to avoid affecting concurrent requests that are still waiting.
      entry.subscribers -= 1;
      if (entry.subscribers === 0) {
        entry.controller.abort();
        if (this.businessValidations.get(key) === entry) this.businessValidations.delete(key);
      }
    }
  }

  async request(input: string | URL, init?: ApiRequestInit): Promise<Response> {
    const endpointOrigin = this.resolvePixCodeEndpointOrigin
      ? await this.resolvePixCodeEndpointOrigin()
      : undefined;
    const activeEndpointOrigin = endpointOrigin ?? DEFAULT_PIXCODE_ENDPOINT_ORIGIN;
    const requestInput = rewritePixCodeEndpointUrl(input, activeEndpointOrigin);
    const url = resolveUrl(requestInput);
    const method = resolveMethod(init);
    const timeoutMs = init?.timeoutMs;
    const controller = timeoutMs && timeoutMs > 0 ? new AbortController() : null;
    let didTimeout = false;
    const timer =
      controller && timeoutMs
        ? setTimeout(() => {
            didTimeout = true;
            controller.abort();
          }, timeoutMs)
        : null;

    try {
      const signal = controller
        ? init?.signal
          ? AbortSignal.any([init.signal, controller.signal])
          : controller.signal
        : init?.signal;
      if (signal?.aborted) {
        throw new DOMException("The operation was aborted.", "AbortError");
      }
      const fetchImpl = this.fetchImpl ?? globalThis.fetch;
      // X-Client-Language has taken the process Intl locale: no LANG will fall back to en-US when starting from the Dock, and does not follow the interface language.
      // The host injects a real-time interface language into the memory; reads synchronously, does not introduce I/O, and does not change the cancellation and timeout semantics of requests.
      const requestHeaders = withRequestIdHeader(
        resolveRequestHeaders(
          requestInput,
          init?.headers,
          activeEndpointOrigin,
          this.resolveClientLanguage?.(),
        ),
      );
      if (isRequestForEndpoint(requestInput, activeEndpointOrigin)) {
        // Debugging instructions: Only the header key is recorded here to avoid sensitive values ​​such as Authorization/token from being recorded.
        log.debug(undefined, "pixcode endpoint request headers prepared", {
          headerKeys: readHeaderKeys(requestHeaders),
          method,
          url,
        });
      }
      const { authFailurePolicy, ...fetchInit } = init ?? {};
      let refreshAssociatedCredential: (() => Promise<void>) | null = null;
      if (authFailurePolicy !== "caller-handled" && this.resolveAssociatedCredentialRefresh) {
        try {
          // Attribution is captured before the network; the same token cannot take over the refresh of old requests in another generation of logins.
          refreshAssociatedCredential = await waitWithAbort(
            this.resolveAssociatedCredentialRefresh(requestInput, new Headers(requestHeaders)),
            signal,
          );
        } catch {
          if (signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
          log.debug(undefined, "associated OAuth request classification did not complete");
        }
      }
      const response = await fetchImpl(requestInput, {
        ...fetchInit,
        headers: requestHeaders,
        ...(signal ? { signal } : {}),
      });
      if (refreshAssociatedCredential && [200, 401, 403].includes(response.status)) {
        // Read-only response copy, background supplementary association. Does not wait for profile, nor replay the payment/original request or override its errors.
        const evidence =
          response.status === 401
            ? Promise.resolve("unauthorized" as const)
            : readBusinessAuthenticationResponse(
                response,
                this.businessUnauthorizedObservationTimeoutMs,
                signal,
              );
        void evidence
          .then(async (result) => {
            if (result === "unauthorized" && !signal?.aborted) {
              await refreshAssociatedCredential();
              log.info(undefined, "associated OAuth rejection recovery completed");
            }
          })
          .catch(() => {
            log.debug(undefined, "associated OAuth profile refresh did not complete");
          });
      }
      if (
        authFailurePolicy !== "caller-handled" &&
        [200, 401, 403].includes(response.status) &&
        this.onPixCodeJwtInvalid
      ) {
        try {
          await waitWithAbort(
            (async () => {
              const requestHeadersForObservation = new Headers(requestHeaders);
              const isCurrentPixCodeJwtRequest = await this.isPixCodeJwtRequest?.(
                requestInput,
                requestHeadersForObservation,
              );
              if (isCurrentPixCodeJwtRequest) {
                let invalid = response.status === 401;
                if (
                  !invalid &&
                  (await this.isBusinessUnauthorizedRequest?.(
                    requestInput,
                    requestHeadersForObservation,
                  ))
                ) {
                  const evidence = await readBusinessAuthenticationResponse(
                    response,
                    this.businessUnauthorizedObservationTimeoutMs,
                    signal,
                  );
                  invalid = evidence === "unauthorized";
                  if (
                    !invalid &&
                    (response.status === 403 || (response.status === 200 && evidence === "empty"))
                  )
                    invalid = await this.confirmBusinessCredentialInvalid(
                      requestInput,
                      requestHeadersForObservation,
                      response,
                      evidence,
                      signal,
                    );
                }
                if (invalid && !signal?.aborted)
                  this.onPixCodeJwtInvalid?.(requestInput, requestHeadersForObservation);
              }
            })(),
            signal,
          );
        } catch (error) {
          if (signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
          log.warn("pixcode jwt invalid response observation failed", { error });
        }
      }
      if (signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
      return response;
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }

      if (error instanceof DOMException && error.name === "AbortError") {
        throw new ApiError({
          message:
            didTimeout && timeoutMs ? `Request timed out after ${timeoutMs}ms` : error.message,
          url,
          method,
          cause: error,
        });
      }

      const message = error instanceof Error ? error.message : String(error);
      throw new ApiError({
        message,
        url,
        method,
        cause: error,
      });
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }
}

export function createNodeApiClient(options: NodeApiClientOptions = {}): ApiClient {
  return new NodeApiClient(options);
}
