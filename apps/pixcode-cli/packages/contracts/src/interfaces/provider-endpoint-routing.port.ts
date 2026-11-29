import type { TraceContext } from "../tracing/tracer.js";

export interface ProviderEndpointRoutingDecision {
  headers?: Readonly<Record<string, string>>;
  routed: boolean;
  url: string;
}

export interface ProviderEndpointRoutingResolveOptions {
  apiKeyId?: string;
  signal?: AbortSignal;
  trace?: TraceContext;
}

/**
 * Dynamic endpoint decision boundaries for the model provider transport.
 *
 * Implementations MAY refresh the remote configuration on demand, but MUST not modify or persist the provider baseURL.
 */
export interface ProviderEndpointRoutingPort {
  resolve(
    requestUrl: string,
    options?: ProviderEndpointRoutingResolveOptions,
  ): Promise<ProviderEndpointRoutingDecision>;
}
