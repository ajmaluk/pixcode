export interface ArmsUserIdentitySyncDeps {
  /** Device dimension id, reported directly as ARMS user.name */
  deviceMid: string;
  /** Write ARMS user configuration (default wrapping armsRum.setConfig("user", ...)) */
  setUser: (user: { name: string }) => void;
}

export interface ArmsUserIdentitySync {
  /** Write deviceMid into ARMS user.name (with duplicates removed) */
  refresh: () => void;
}

/**
 * Main process ARMS RUM user identity synchronization: uniformly report device_mid as user.name.
 *
 * Do not write user.id: SDK will skip config.user.id during event merging and force it to be rewritten to an internal random value.
 * Cannot be injected; user.name is not masked. And because setConfig("user", ...) replaces the user key as a whole
 * (Non-field merging), only { name } is passed here, deliberately without id, keeping the same as appARMSBootstrap.init
 * user.name Write in a consistent way to avoid repeated overwriting.
 */
export function createArmsUserIdentitySync(deps: ArmsUserIdentitySyncDeps): ArmsUserIdentitySync {
  let lastWrittenName: string | null = null;

  function refresh(): void {
    if (deps.deviceMid === lastWrittenName) {
      return;
    }
    lastWrittenName = deps.deviceMid;
    deps.setUser({ name: deps.deviceMid });
  }

  return { refresh };
}
