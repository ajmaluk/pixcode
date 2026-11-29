import type { IPlatformService } from "@pixcode/shared";
import type { IOAuthService } from "@pixcode/services";
import { resolveOAuthProviderIdByPreset } from "./utils.js";
import {
  reportAppTelemetryEvent,
  resolvePresetModelProviderTelemetryLabel,
} from "@/lib/appTelemetry.js";
import { logger } from "@/logger.js";

export async function startPresetSubscriptionLogin(params: {
  presetId: string;
  oauthService: IOAuthService;
  platform: IPlatformService;
  clearPending: () => void;
}) {
  const oauthProviderId = resolveOAuthProviderIdByPreset(params.presetId);
  if (!oauthProviderId) {
    return;
  }

  try {
    const { authorizeUrl, state, provider } = await params.oauthService.startOAuth(oauthProviderId);
    params.platform.registerOAuthState({ state, provider });
    params.platform.openExternal(authorizeUrl);
    logger.info("[ModelProviderSection] Model Provider App OAuth login initiated", {
      presetId: params.presetId,
      provider,
    });
  } catch (error) {
    logger.error("[ModelProviderSection] Initiating model provider App OAuth login failed", {
      presetId: params.presetId,
      error,
    });
    params.clearPending();
  }
}

export async function reportPresetSubscriptionSuccess(params: {
  platform: IPlatformService;
  presetId: string;
}) {
  await reportAppTelemetryEvent(
    params.platform,
    {
      elementName: "add_model_success",
      eventRegion: "app_setting",
      eventType: "ck",
      eventExtraDetail: {
        login_default: "1",
        model_provider: resolvePresetModelProviderTelemetryLabel(params.presetId),
      },
    },
    "ModelProviderSection",
  );
}
