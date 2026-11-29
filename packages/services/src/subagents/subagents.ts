import type {
  PixCodeProvider,
  AgentSummary,
  AgentsListResult,
  AgentCreateParams,
  AgentUpdateParams,
  AgentDeleteParams,
  BuiltInSubagentModelOverrideParams,
  PluginSubagentModelOverrideParams,
  SubagentsListMode,
} from "@pixcode/shared";
import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";

export interface ISubagentsService {
  list(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    provider?: PixCodeProvider;
    mode?: SubagentsListMode;
  }): Promise<AgentsListResult>;

  setEnabled(params: { agentId: string; enabled: boolean }): Promise<void>;

  setBuiltInModelOverride(params: BuiltInSubagentModelOverrideParams): Promise<void>;

  /** Only write complete coverage of user state, without changing the plug-in Markdown. */
  setPluginAgentModelOverride(params: PluginSubagentModelOverrideParams): Promise<void>;

  /** The user-level agent root directory corresponding to the current filtering source (consistent with the built-in scanning order, take the first item of buildUserRoots). */
  getPrimaryUserAgentsDirectory(params: { provider: PixCodeProvider }): Promise<{ path: string }>;

  /** Create new agent file */
  createAgent(params: AgentCreateParams): Promise<{ agent: AgentSummary }>;

  /** Update existing agent files */
  updateAgent(params: AgentUpdateParams): Promise<{ agent: AgentSummary }>;

  /** Delete agent file */
  deleteAgent(params: AgentDeleteParams): Promise<void>;
}

export const ISubagentsService = createServiceDescriptor<ISubagentsService>(
  ServiceChannels.Subagents,
);
