import type { EmbeddedBrowserPermissionContract } from "@desktop/main/embedded-browser-permission-contract/contract.js";

/** The assembly method is passed into the existing factory and dependency, and the life cycle is not started again through the contract. */
export function exampleEmbeddedBrowserPermission(
  contract: EmbeddedBrowserPermissionContract,
  ...args: Parameters<EmbeddedBrowserPermissionContract["applyEmbeddedBrowserPermissionPolicy"]>
) {
  return contract.applyEmbeddedBrowserPermissionPolicy(...args);
}
