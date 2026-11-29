// The Window Host side implements the entrance, which is transferred out by @pixcode/services/node.
export {
  createWindowHostExtensions,
  type WindowHostExtensions,
  type WindowHostExtensionsDeps,
} from "#src/extensions/windowHostExtensions.js";
export {
  createCapabilityHandlers,
  createCapabilityGateway,
  type CapabilityBackends,
  type CapabilityCallContext,
  type CapabilityHandler,
  type CapabilityHandlerMap,
} from "#src/extensions/capabilityGateway.js";
