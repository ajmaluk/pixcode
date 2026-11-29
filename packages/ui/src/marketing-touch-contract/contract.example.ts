import type { MarketingTouchControllerContract } from "@/marketing-touch-contract/contract.js";

/** The assembly method is passed into the existing factory and dependency, and the life cycle is not started again through the contract. */
export function exampleMarketingTouchController(
  contract: MarketingTouchControllerContract,
  ...args: Parameters<MarketingTouchControllerContract["createMarketingTouchController"]>
) {
  return contract.createMarketingTouchController(...args);
}
