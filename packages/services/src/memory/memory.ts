import type { Memory, MemoryConfig } from "@pixcode/shared";
import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";

export const PROJECT_MEMORY_PREVIEW_LIMIT_EXCEEDED_ERROR_CODE =
  "PROJECT_MEMORY_PREVIEW_LIMIT_EXCEEDED";
export const PROJECT_MEMORY_FILE_CHANGED_ERROR_CODE = "PROJECT_MEMORY_FILE_CHANGED";

export interface ProjectMemoryFileSummary {
  name: string;
  /** Verified by the MemoryService and restricted to the actual path within the local Project Memory root directory. */
  path: string;
  kind: "index" | "item";
  size: number;
  updatedAt: number;
}

export interface ProjectMemoryWorkspaceSummary {
  id: string;
  label: string;
  updatedAt: number;
  files: ProjectMemoryFileSummary[];
}

export interface IMemoryService {
  /**
   * Load the memory file of the specified agent
   * @param workspacePath workspace path
   * @param agentId agent ID (such as 'claude', 'gemini', etc.)
   */
  loadMemory(params: {
    workspacePath: string;
    agentId: string;
  }): Promise<{ memory: Memory | null }>;

  /**
   * Save memory configuration
   */
  saveMemory(params: {
    workspacePath: string;
    agentId: string;
    config: MemoryConfig;
  }): Promise<void>;

  /**
   * Clear memory contents
   */
  clearMemory(params: { workspacePath: string; agentId: string }): Promise<void>;

  /**
   * Get the user-level memory directory path and make sure the directory exists
   */
  getUserMemoryDirectory(): Promise<{ path: string }>;

  /** List the Project Memory viewable in the current local profile. */
  listProjectMemories(): Promise<ProjectMemoryWorkspaceSummary[]>;

  /** Read a Project Memory Markdown file as is. */
  readProjectMemoryFile(params: {
    workspaceId: string;
    fileName: string;
  }): Promise<{ content: string; updatedAt: number }>;
}

export const IMemoryService = createServiceDescriptor<IMemoryService>(ServiceChannels.Memory);
