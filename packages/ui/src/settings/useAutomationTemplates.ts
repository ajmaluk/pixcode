import { useEffect, useMemo } from "react";
import { isValidCronExpr, type IClientScenesService } from "@pixcode/services";
import {
  isClientScenesBusinessError,
  useClientScenesResource,
} from "@/hooks/useClientScenesResource.js";
import { logger } from "@/logger.js";
import {
  mapClientScenesToAutomationTemplates,
  type AutomationTemplateCatalog,
} from "@/settings/automationTemplateCatalog.js";

export type AutomationTemplateCatalogState = AutomationTemplateCatalog & {
  loading: boolean;
};

export function useAutomationTemplates(
  clientScenesService: IClientScenesService,
): AutomationTemplateCatalogState {
  const { scenes, loading, error } = useClientScenesResource(clientScenesService);
  const catalog = useMemo(
    () => mapClientScenesToAutomationTemplates(scenes, isValidCronExpr),
    [scenes],
  );

  useEffect(() => {
    if (!error) return;
    if (isClientScenesBusinessError(error)) {
      logger.warn(
        "[automation-templates] Client Scenes returns failure, retaining manual creation entry",
        {
          code: error.code,
          message: error.responseMessage,
        },
      );
      return;
    }
    logger.warn(
      "[automation-templates] Client Scenes request failed, retain the manual creation entry",
      {
        error: error.message,
      },
    );
  }, [error]);

  useEffect(() => {
    if (catalog.rejectedScheduledTemplateIds.length === 0) return;
    logger.warn(
      "[automation-templates] Scheduled templates with empty titles or schedules that cannot be safely edited have been rejected",
      {
        templateIds: catalog.rejectedScheduledTemplateIds,
      },
    );
  }, [catalog.rejectedScheduledTemplateIds]);

  return {
    ...catalog,
    loading,
  };
}
