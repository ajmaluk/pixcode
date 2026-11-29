import type { CodingPlanProviderId } from "@/settings/model-provider-section/constants.js";

// Dead code cleanup: The native purchasing component CodingPlanPricingCards and its supporting resolver have been shipped with
// CodingPlanPurchasePanel is offline together (the purchase process is switched to the embedded official website webview).
// This file only retains the login parameter types and package product source resolution that are still used by the settings page.

export type CodingPlanLoginOptions = {
  forceOAuth?: boolean;
};

export function resolveCodingPlanUpgradeProductsProviderId(
  providerId: CodingPlanProviderId,
): CodingPlanProviderId {
  return providerId;
}
