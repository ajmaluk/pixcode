import type { SessionEvent } from "../events/session.events.js";
import type {
  PluginActivationStatus,
  SearchPluginsInput,
  SearchPluginsOutput,
  SuggestPluginInstallInput,
  SuggestPluginInstallOutput,
} from "../tools/plugin-discovery.js";

export interface PluginDiscoveryContext {
  sessionId: string;
  turnId?: string;
  toolCallId: string;
  traceId: string;
  signal: AbortSignal;
  emitEvent?: (event: SessionEvent) => Promise<void>;
}
export interface PluginDiscoveryPort {
  search(input: SearchPluginsInput, context: PluginDiscoveryContext): Promise<SearchPluginsOutput>;
  suggest(
    input: SuggestPluginInstallInput,
    context: PluginDiscoveryContext,
  ): Promise<SuggestPluginInstallOutput>;
}
/** Session refresh is implemented independently; installation completion must not be considered as the tool is available without injection. */
export interface PluginActivationPort {
  activate(
    input: {
      sessionId: string;
      pluginId: string;
      workspacePath: string;
      workspaceIdentity?: string;
      remoteSessionId?: string;
    },
    context: PluginDiscoveryContext,
  ): Promise<PluginActivationStatus>;
}
