/**
 * remote-resident-rows-range Standard call example:Host Forward read-only hot session rowsRange First confirm the capabilities of the execution end.
 */
import type { PixCodeProtocolClient } from "../pixcodeProtocolClient.js";
import { supportsResidentRowsRange } from "./contract.js";

export async function exampleResidentRowsRange(
  client: Pick<PixCodeProtocolClient, "request">,
): Promise<"forward" | "reject"> {
  // The old CLI will strip the residency and perform cold recovery. If it is not supported, the host will directly reject it and will not forward it.
  return (await supportsResidentRowsRange(client)) ? "forward" : "reject";
}
