import type { IProjectService, ServiceDescriptor } from "@pixcode/services";

/** Read-only discovered connection proof; revalidated by the caller after reading, cannot be used for text or write operation authorization. */
export interface AppControlDiscoverySource {
  projects: Pick<IProjectService, "readTree">;
  assertCurrent(): void;
}

/** Rely only on public structures from online sources and do not provide connection or identity binding capabilities to the parser. */
export interface AppControlDiscoveryRegisteredSource {
  services: {
    get(descriptor: ServiceDescriptor<IProjectService>): Pick<IProjectService, "readTree">;
  };
  capabilities?: {
    readonly virtualProjects?: boolean;
    physicalOwner?: () => object;
  };
}

export interface AppControlDiscoveryManagedSource {
  serverInfo: { capabilities: { virtualProjects?: boolean } };
  services: { projectService?: Pick<IProjectService, "readTree"> };
}

export interface AppControlDiscoverySourceResolverOptions {
  registry: {
    getOnlineSource(serverId: string): AppControlDiscoveryRegisteredSource | undefined;
  };
  getSourceServerConnectionManager():
    | {
        listStates(): ReadonlyArray<{ sourceServerId?: string }>;
        getOnlineConnection(serverId: string): AppControlDiscoveryManagedSource | undefined;
      }
    | undefined;
}
