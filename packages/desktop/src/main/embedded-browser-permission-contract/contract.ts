/** Type contract for existing entry; no second state or forwarding implementation is created. */
export interface EmbeddedBrowserPermissionContract {
  applyEmbeddedBrowserPermissionPolicy: typeof import("@desktop/main/embeddedBrowserPermissionPolicy.js").applyEmbeddedBrowserPermissionPolicy;
}
