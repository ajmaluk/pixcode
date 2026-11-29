import type { PixCodeProvider, SkillsPromptContext, SkillsListResult } from "@pixcode/shared";
import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";

export interface ISkillsService {
  list(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    provider?: PixCodeProvider;
  }): Promise<SkillsListResult>;
  setEnabled(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    provider?: PixCodeProvider;
    scope?: "workspace" | "user" | "plugin";
    skillId: string;
    enabled: boolean;
  }): Promise<void>;
  buildPromptContext(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    provider?: PixCodeProvider;
    prompt: string;
  }): Promise<SkillsPromptContext>;
  /** Copy the specified skill to the general directory (.pixcode/skills), and return the path of the new skill after success. */
  copyToCommon(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    skillId: string;
  }): Promise<{ newPath: string }>;
  /** Removes the specified skill from the universal directory (only works if the skill is located in .pixcode/skills). */
  removeFromCommon(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    skillId: string;
  }): Promise<void>;
  /**
   * Remove local skills (workspace/user scope only; plugin scope denies).
   * Delete the directory where the skill is located, and only allow hits to the .pixcode/skills or .agents/skills root. If it exceeds the limit, it will be rejected.
   */
  deleteSkill(params: {
    workspacePath: string;
    workspaceIdentity?: string;
    skillId: string;
  }): Promise<void>;
}

export const ISkillsService = createServiceDescriptor<ISkillsService>(ServiceChannels.Skills);
