import {
  pixcodeProtocolMethods,
  pixcodePluginsReferenceCatalogResultSchema,
  type PixCodePluginsReferenceCatalogParams,
} from "@pixcode/shared";
import type { PixCodeProtocolClient } from "#src/pixcode-agent/pixcodeProtocolClient.js";

/** The old protocol strictly verifies the response; the new display field has an independent entrance, and only -32601 can prove that the old Agent does not support it. */
export async function requestPluginReferenceCatalog(
  client: Pick<PixCodeProtocolClient, "request">,
  params: PixCodePluginsReferenceCatalogParams,
) {
  try {
    return await client.request(
      pixcodeProtocolMethods.pluginsReferenceCatalogWithCategory,
      params,
      pixcodePluginsReferenceCatalogResultSchema,
    );
  } catch (error) {
    if (!(typeof error === "object" && error !== null && "code" in error && error.code === -32601))
      throw error;
    return client.request(
      pixcodeProtocolMethods.pluginsReferenceCatalog,
      params,
      pixcodePluginsReferenceCatalogResultSchema,
    );
  }
}
