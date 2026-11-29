import { useMemo } from "react";
import type { IProjectService } from "@/project-sidebar/contract.js";

/** Directory query follows the host route of the project. The mobile phone does not need a desktop-specific attachment, nor does it borrow the file service of the current tab. */
export function useProjectDirectoryServices(service: IProjectService, hostId?: string) {
  return useMemo(
    () => ({
      services: {
        systemService: {
          info: async () => ({ homedir: (await service.readDirectory({ hostId })).path }),
        },
        fileService: {
          readdir: async (params: { path: string; includeHidden?: boolean }) =>
            (await service.readDirectory({ ...params, hostId })).entries,
        },
      },
    }),
    [service, hostId],
  );
}
