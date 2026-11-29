import { createWindowTopicResourceRelay } from "./contract.js";

/** The host injects the real-time connection parsing function, and calls the dispose of the returned object when the window is released. */
export function exampleWindowTopicResourceRelay(
  deps: Parameters<typeof createWindowTopicResourceRelay>[0],
) {
  return createWindowTopicResourceRelay(deps);
}
