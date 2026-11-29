import { DesktopWindowControls } from "@/DesktopWindowControls.js";

/** Full page overlay will cover the workspace window control and restore the Windows/Linux window entry using the platform tag of the root node. */
export function DesktopOverlayWindowControls() {
  return (
    <div className="absolute right-1 top-1 z-30 mt-px mr-px hidden h-12 items-center px-2 [app-region:no-drag] platform-windows-desktop:flex platform-linux-desktop:flex">
      <DesktopWindowControls />
    </div>
  );
}
