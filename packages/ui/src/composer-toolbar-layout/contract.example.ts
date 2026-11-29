import type { ComposerToolbarLayoutContract } from "@/composer-toolbar-layout/contract.js";

/** Provide layout functions from existing entries without introducing a second set of observers or states. */
export function exampleComposerToolbarLayout(
  contract: ComposerToolbarLayoutContract,
  root: HTMLElement,
): void {
  contract.fit(root);
}
