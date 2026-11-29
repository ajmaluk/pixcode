/**
 * side-pane-full-view Standard call example: shell only passes controller Issue orders, show and hide all from fullView Read-only derived.
 */
import type {
  SidePaneFullViewController,
  SidePaneFullViewHostMode,
} from "@/side-pane-full-view/contract.js";

export function exampleSidePaneFullView(controller: SidePaneFullViewController): {
  mode: SidePaneFullViewHostMode;
  sidebarVisible: (isSidebarVisible: boolean) => boolean;
} {
  // A panel tab switches back to the panel surface when activated; a dialog tab/menu "Open in full view" switches to the dialog surface.
  controller.setSurface("side-pane");
  const fullView = controller.fullView;
  return {
    mode: !fullView ? "normal" : fullView.surface === "conversation" ? "conversation" : "floating",
    sidebarVisible: (isSidebarVisible) => isSidebarVisible && fullView === null,
  };
}
