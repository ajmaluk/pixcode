import type { HttpClientPort, Logger } from "@pixcode/contracts";

/** Runtime environment injected by bootstrap; implementations must not modify the Provider's persistence configuration. */
export interface ProviderEndpointRoutingFactoryOptions {
  endpointOrigin: string;
  appVersion?: string;
  httpClient: HttpClientPort;
  logger?: Logger;
  readPixCodeJwt?: () => Promise<string | null>;
  sourceHeaders?: () =>
    | Promise<Readonly<Record<string, string>>>
    | Readonly<Record<string, string>>;
}
