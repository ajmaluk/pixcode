import type { IPixCodeSessionService } from "@pixcode/services";
import { useServices } from "@/hooks/useServices.js";
import { useWorkspaceServices } from "@/hooks/useWorkspaceServices.js";

export function usePixCodeSessionService(
  workspacePath?: string,
  preferredRemoteSessionId?: string | null,
  workspaceIdentity?: string | null,
): IPixCodeSessionService {
  // Fix rules-of-hooks: unconditionally call two hooks to avoid changes in the order of hook calls when workspacePath is switched.
  const contextServices = useServices();
  const workspaceServices = useWorkspaceServices(
    workspacePath,
    preferredRemoteSessionId,
    workspaceIdentity,
  );
  const services = workspacePath ? workspaceServices : contextServices;
  return services.pixcodeSessionService;
}
