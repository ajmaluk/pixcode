import { pixcodeProtocolMethods, pixcodeRuntimeCapabilitiesSchema } from "@pixcode/shared";
import type { PixCodeProtocolClient } from "../pixcodeProtocolClient.js";

const residentRowsChecks = new WeakMap<object, Promise<boolean>>();
/** The rowsRange of the old CLI will strip the residency and cold restore; confirm that the execution side knows it before forwarding the read-only hot session request. */
export function supportsResidentRowsRange(
  client: Pick<PixCodeProtocolClient, "request">,
): Promise<boolean> {
  const existing = residentRowsChecks.get(client);
  if (existing) return existing;
  const check = client
    .request(pixcodeProtocolMethods.runtimeCapabilities, {}, pixcodeRuntimeCapabilitiesSchema)
    .then((result) => result.residentRowsRange === true)
    .catch(() => {
      residentRowsChecks.delete(client);
      return false;
    });
  residentRowsChecks.set(client, check);
  return check;
}
