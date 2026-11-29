/**
 * browser-local-preview Standard call example:agent If you write code by imitation, what should be imitated here is the one that should be imitated.
 */
import type { BrowserLocalPreviewContract } from "@desktop/main/browser-local-preview/contract.js";

export async function exampleBrowserLocalPreview(
  contract: BrowserLocalPreviewContract,
): Promise<string> {
  return contract.resolveNavigation("file:///Users/dev/preview/index.html");
}
