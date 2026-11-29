import { ExtensionError, type ExtensionModel } from "@pixcode/shared/extension-host";
import type { IModelSelectionService } from "#src/model-provider/providerFacadeServices.js";
import type { ServiceLogger } from "#src/logger/serviceLogger.js";

// Capability models.list backend (docs/plugins/extension-host.md §18.1 H9, ① call existing services):
// Read the input box model selector from the same view (IModelSelectionService.getView), the hidden provider has been filtered by it.

export interface ModelsBackendDeps {
  /** Window Host's model selection service; if there is no model selection service, models.list will report unavailable. */
  modelSelection: Pick<IModelSelectionService, "getView"> | undefined;
  logger: Pick<ServiceLogger, "debug">;
}

export interface ModelsBackend {
  list(): Promise<ExtensionModel[]>;
}

export function createModelsBackend(deps: ModelsBackendDeps): ModelsBackend {
  return {
    async list() {
      if (!deps.modelSelection) {
        throw new ExtensionError("unavailable", "model selection is unavailable");
      }
      const view = await deps.modelSelection.getView();
      // The same as the selector: the display name of the provider defaults to providerId, and the model label is modelId.
      const models = view.providers.flatMap((provider) =>
        provider.models.map((model) => ({
          id: `${provider.providerId}/${model.modelId}`,
          providerId: provider.providerId,
          modelId: model.modelId,
          label: model.modelId,
          providerName: provider.providerName?.trim() || provider.providerId,
        })),
      );
      deps.logger.debug(undefined, `models.list returned ${models.length} models`);
      return models;
    },
  };
}
