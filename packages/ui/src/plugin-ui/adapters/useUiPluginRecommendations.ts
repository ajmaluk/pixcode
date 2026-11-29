import { useEffect, useState } from "react";
import type { ClientConfigSnapshot } from "@pixcode/shared";
import { useOptionalServices } from "@/hooks/useServices.js";
import { logger } from "@/logger.js";

/** Cache and request are merged into the Host configuration service; only the display projection of the current entry is held here. */
export function useUiPluginRecommendations(enabled: boolean) {
  const service = useOptionalServices()?.clientConfigService;
  const [snapshot, setSnapshot] = useState<{
    service: typeof service;
    recommendations: ClientConfigSnapshot["uiPluginRecommendations"];
  }>();
  useEffect(() => {
    let active = true;
    setSnapshot(undefined);
    if (enabled && service) {
      void service.getSnapshot().then(
        ({ uiPluginRecommendations }) => {
          if (active) setSnapshot({ service, recommendations: uiPluginRecommendations ?? [] });
        },
        () => {
          if (active) {
            setSnapshot({ service, recommendations: [] });
            logger.warn("[plugin-ui] Failed to read recommended configuration");
          }
        },
      );
    }
    // After the service is switched or the portal is closed, old requests cannot re-issue recommendations.
    return () => {
      active = false;
    };
  }, [enabled, service]);
  const current = enabled && snapshot?.service === service ? snapshot : undefined;
  // Empty arrays cannot differentiate between those that have not yet been returned and those that are confirmed and have no recommendation, so as to avoid flashing the empty state during cold start.
  return {
    recommendations: current?.recommendations ?? [],
    loading: enabled && Boolean(service) && !current,
  };
}
