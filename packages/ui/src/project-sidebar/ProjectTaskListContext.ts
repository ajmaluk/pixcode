import { createContext } from "react";
import type { ProjectTask } from "@/project-sidebar/contract.js";

/** The list display configuration only comes from the sidebar owner; it does not host the Host row collection or session running state. */
export const ProjectTaskListContext = createContext<{
  isWebRemoteControl?: boolean;
  activeWorkspaceKey?: string;
  mobileActiveTaskKey?: string | null;
  onOpenTaskFiles?: (task: ProjectTask, remoteSessionId?: string) => Promise<void>;
  onPin?: (task: ProjectTask, pinned: boolean, commit: () => Promise<unknown>) => Promise<void>;
}>({});
