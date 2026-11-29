/** The page only needs stable identification, and the internal key containing the workspace path and session identity cannot be directly delivered. */
export async function pluginUiStateKey(surfaceKey: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(surfaceKey));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
