export const PROVIDER_RESPONSIVE_TEAM_NAME = "北京智谱华章科技股份有限公司";

// Use case-specific business data: only provide valid experience rights and do not initiate real purchases or model requests.
// GLM-5-Turbo is retired, shared Start balance defaults to current model GLM-5.3.
export function buildProviderResponsiveStartBalance(model = "GLM-5.3") {
  const now = Math.floor(Date.now() / 1000);
  const planId = "pixcode-v3-start-plan";
  const entitlementId = "E2E_PROVIDER_RESPONSIVE_START";
  return {
    code: 0,
    success: true,
    msg: "ok",
    data: {
      server_time: now,
      plans: [
        {
          plan_id: planId,
          name: "PixCode V3 Start Plan",
          status: "active",
          starts_at: now - 86400,
          ends_at: now + 86400,
          entitlements: [{ entitlement_id: entitlementId, effective_at: 0, show_name: model }],
        },
      ],
      balances: [
        {
          plan_id: planId,
          entitlement_id: entitlementId,
          show_name: model,
          capabilities: [`model:${model.toLowerCase()}`],
          total_units: 1000000000,
          used_units: 0,
          remaining_units: 1000000000,
          available_units: 1000000000,
          expires_at: now + 86400,
        },
      ],
    },
  };
}
