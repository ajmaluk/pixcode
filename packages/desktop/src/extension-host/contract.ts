import type { UtilityProcess } from "electron";

// Public contract for the extension-host module (docs/plugins/extension-host.md §4, §12.1).
// The extension process itself (index.ts) is only loaded by utilityProcess.fork and is not imported by other modules;
// Main interacts with it only through the supervisor. Cross-process message shapes are defined in extension-host-protocol.

/**
 * Network exit of settings page (docs/plugins/extension-host.md §12.1, §18.1 H3): HTTP Proxy, No Proxy, Custom CA Path.
 * owner is the settings file (httpProxy, httpProxyNoProxy, httpProxyCaCertPath of AppSettings); the supervisor reads it once each time before starting the extension process.
 */
export interface ExtensionHostNetworkSettings {
  httpProxy?: string;
  noProxy?: string;
  caCertPath?: string;
}

export interface ExtensionHostSupervisorDeps {
  logger: {
    info: (...args: unknown[]) => void;
    warn: (...args: unknown[]) => void;
    error: (...args: unknown[]) => void;
  };
  /** Read the network exit of the settings page; by default, only whitelist variables in the Main environment are used. */
  readNetworkSettings?: () => Promise<ExtensionHostNetworkSettings>;
}

export interface ExtensionHostSupervisor {
  /**
   * Register a Window Host. The connection is made only after receiving its window-ready status; the first ready Window Host starts the extension process.
   * Only one Window Host is matched at the same time; after it exits, it matches the next ready Window Host.
   */
  trackWindowHost(host: UtilityProcess): void;
  /** App exit: send dispose, extended deactivate takes 1 second, and kill after 1.5 seconds. */
  dispose(): Promise<void>;
}
