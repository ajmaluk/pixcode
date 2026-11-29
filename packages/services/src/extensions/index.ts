// Public access to browser security: Export only contracts. Renderer is directed here via @pixcode/services.
export {
  IExtensionsService,
  type ExtensionsContributionsMessage,
} from "#src/extensions/contract.js";
export { IExtensionGrantsService } from "#src/extensions/grants/contract.js";
export {
  IExtensionViewsService,
  type ExtensionDraftAck,
  type ExtensionDraftRequest,
  type ExtensionViewNotification,
  type ExtensionViewOpenAck,
  type ExtensionViewOpenRequest,
  type ExtensionViewRequestInput,
  type PrepareExtensionViewInput,
  type PreparedExtensionView,
} from "#src/extensions/views/contract.js";
