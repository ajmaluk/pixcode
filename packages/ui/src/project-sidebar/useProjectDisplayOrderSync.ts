import { useEffect, useMemo } from "react";
import type { VirtualProject } from "@/project-sidebar/contract.js";
import { useBaseWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { logger } from "@/logger.js";

/**
 * Report the actual order of items displayed in the desktop sidebar (top area first, local and remote hosts mixed) to the Window Host.
 *
 * Reason for the bug: The manual order of the sidebar only exists in the localStorage preference of the renderer, and the Host/remote projects.position is not intentionally written.
 * (The remote position is shared by multiple control terminals, and the positions of different Hosts cannot be compared). Mobile phone remote control can only be arranged by position.
 * After dragging the desktop, the order of the two ends does not match, and refreshing will not change it. Only the display projection is reported here, which is superimposed by the Host to the mobile phone's readTree and broadcasted
 * state:projects; does not change position, nor does it change the sorting source of the desktop itself. Mobile Web is not reported to avoid overwriting the desktop order.
 */
export function useProjectDisplayOrderSync(
  projects: readonly Pick<VirtualProject, "hostId" | "id">[],
  enabled: boolean,
) {
  const controller = useBaseWorkspaceServices().windowControllerService;
  const order = useMemo(
    () =>
      JSON.stringify(
        projects.map((project) => ({ hostId: project.hostId, projectId: project.id })),
      ),
    [projects],
  );
  useEffect(() => {
    if (!enabled || !controller) return;
    controller
      .setProjectDisplayOrder({
        order: JSON.parse(order) as { hostId: string; projectId: string }[],
      })
      .catch((error: unknown) =>
        logger.warn("[ProjectSidebar] sync project display order failed", error),
      );
  }, [controller, enabled, order]);
}
