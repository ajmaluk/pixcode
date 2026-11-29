// `plugins/listUiSurfaces`: Workspace-level read-only projection,
// Returns a valid entry for the enabled plugin manifest `ui.surfaces[]`. The same file as plugin-reference-catalog.ts: plugins.ts has been accessed.
import {
  pixcodePluginsListUiSurfacesParamsSchema,
  type PixCodePluginUiSurface,
  type PixCodePluginsListUiSurfacesResult,
} from "@pixcode/shared";
import type { PluginMetadata } from "@pixcode/contracts";
import { resolvePixCodePlugins } from "../plugins.js";
import { parseParams, type PixCodeProtocolAgentServerContext } from "./server-types.js";

export function listPluginUiSurfacesFromPlugins(
  plugins: readonly PluginMetadata[],
): PixCodePluginUiSurface[] {
  const surfaces: PixCodePluginUiSurface[] = [];
  for (const plugin of plugins) {
    // Disabling the plug-in has no runtime MCP and the entrance is unavailable; the parsing is still retained in the metadata for display on the management page.
    if (!plugin.enabled) continue;
    for (const surface of plugin.uiSurfaces ?? []) {
      surfaces.push({
        pluginId: plugin.id,
        pluginName: plugin.name,
        id: surface.id,
        title: surface.title,
        ...(surface.icon ? { icon: surface.icon } : {}),
        server: surface.server,
        resourceUri: surface.resourceUri,
        availability: surface.availability,
      });
    }
  }
  return surfaces;
}

export async function listPluginUiSurfaces(
  context: PixCodeProtocolAgentServerContext,
  rawParams: unknown,
): Promise<PixCodePluginsListUiSurfacesResult> {
  const params = parseParams(pixcodePluginsListUiSurfacesParamsSchema, rawParams);
  const outcome = await resolvePixCodePlugins({
    logger: context.logger,
    pluginPreparation: context.deps?.pluginPreparation,
    pluginDiscovery: context.deps?.pluginDiscovery,
    workspaceIdentity: params.workspace.workspaceIdentity,
    remoteSessionId: params.workspace.remoteSessionId,
    workingDirectory: params.workspace.workspacePath,
  });
  return { surfaces: listPluginUiSurfacesFromPlugins(outcome.plugins) };
}
