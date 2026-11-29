export interface RemoteAssetNetworkPort {
  fetch: typeof globalThis.fetch;
}

export function resolveRemoteAssetFetch(
  network: RemoteAssetNetworkPort | undefined,
): typeof globalThis.fetch {
  // Desktop Host remote asset downloads previously used global fetch directly, bypassing proxy settings.
  // Standalone server has no Desktop settings authority, so keep direct connection as the contract when uninjected.
  return network?.fetch ?? globalThis.fetch.bind(globalThis);
}
