import { useState } from "react";
import { createRoot } from "react-dom/client";
import { PixCodeIntlProvider } from "@/i18n/IntlProvider.js";
import {
  ProviderFamilyHeader,
  ProviderFamilyPlanModeSwitch,
} from "@/settings/model-provider-section/ProviderFamilyModeHeader.js";
import type { ModelProviderNavItem } from "@/settings/model-provider-section/constants.js";
import { TooltipProvider } from "@/components/ui/tooltip.js";
import "@/styles.css";

const params = new URLSearchParams(location.search);
const name = params.get("name") ?? "Acme Technologies";
const common = {
  oauthProviderId: "account-provider" as const,
  label: name,
  providerName: "account provider",
  provider: null,
  status: "purchased" as const,
  statusActive: true,
};
const items: ModelProviderNavItem[] = [
  {
    ...common,
    key: "team",
    type: "teamPlan",
    presetId: "account:team-coding-plan",
    teamPlanName: name,
  },
  {
    ...common,
    key: "start",
    type: "codingPlan",
    presetId: "account:start-plan",
  },
];
document.documentElement.className =
  params.get("theme") === "light" ? "light theme-pixcode-light" : "dark theme-pixcode-dark";

function Fixture() {
  const [selected, setSelected] = useState(items[0]!);
  return (
    <PixCodeIntlProvider initialLocale={params.get("locale") === "zh-CN" ? "zh-CN" : "en-US"}>
      <main
        style={{
          padding: 16,
          width: "100%",
          minHeight: "100vh",
          maxWidth: Number(params.get("panel") ?? 1000),
          background: "var(--color-background)",
          color: "var(--color-foreground)",
        }}
      >
        <section data-testid="panel" style={{ marginLeft: 48, padding: 16 }}>
          <ProviderFamilyHeader
            selectedNavItem={selected}
            trailingAction={
              <ProviderFamilyPlanModeSwitch
                selectedNavItem={selected}
                navigationItems={items}
                startPlanSubscriptionCount={1}
                onSelectNavItem={setSelected}
              />
            }
          />
        </section>
        <output data-testid="selected">{selected.key}</output>
      </main>
    </PixCodeIntlProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <TooltipProvider>
    <Fixture />
  </TooltipProvider>,
);
