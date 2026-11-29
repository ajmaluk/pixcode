import type { Logger, ModelRequestObservation } from "@pixcode/contracts";
import type { RegistryProviderConfig } from "@pixcode/provider";

export interface ModelRequestObservationSource {
  take(requestId: string): ModelRequestObservation[];
}

export interface ModelRequestSecurityPort extends ModelRequestObservationSource {
  protectTransport(input: {
    providerId: string;
    providerConfig: {
      access: RegistryProviderConfig["access"];
      baseURL: string;
      apiKey?: string;
      headers?: Record<string, string>;
    };
    transport: typeof globalThis.fetch;
  }): typeof globalThis.fetch;
}

/** Processes only share reusable resources, and each model executor still holds independent request status. */
export interface ModelRequestSecurityState {
  createExecution(options: { logger?: Logger }): ModelRequestSecurityPort;
}
