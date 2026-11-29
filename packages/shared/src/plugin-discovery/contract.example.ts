import { pluginInstallRequestPayloadSchema } from "./contract.js";
/** The client only displays validated official IDs and request actions, and does not receive download URLs. */
export function readInstallCard(payload: unknown) {
  return pluginInstallRequestPayloadSchema.safeParse(payload);
}
