// import { GripHorizontal, GripVertical } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import {
  Group,
  Panel,
  Separator,
  useDefaultLayout,
  type GroupProps,
  type Layout,
  type PanelProps,
  type SeparatorProps,
} from "react-resizable-panels";

export const WORKSPACE_VERTICAL_RESIZE_HANDLE_CLASS_NAME = cn(
  "aria-[orientation=vertical]:w-1 aria-[orientation=vertical]:translate-x-0 aria-[orientation=vertical]:my-0 aria-[orientation=vertical]:h-full",
  "hover:bg-transparent data-[separator=hover]:bg-transparent data-[separator=active]:bg-transparent focus-visible:bg-transparent",
  "aria-[orientation=vertical]:[mask-image:none] aria-[orientation=vertical]:[-webkit-mask-image:none]",
  "after:pointer-events-none after:absolute after:rounded-full after:bg-foreground-subtlest/50 platform-mac-desktop:after:bg-resize-handle platform-windows-desktop:after:bg-resize-handle platform-linux-desktop:after:bg-resize-handle after:opacity-0 after:transition-opacity after:content-[''] after:inset-y-[var(--workspace-panel-radius,var(--radius-xl))] after:w-0.5",
  "hover:after:opacity-100 data-[separator=hover]:after:opacity-100 data-[separator=active]:after:opacity-100 focus-visible:after:opacity-100",
);

/* ------------------------------------------------------------------ */
/*  ResizablePanelGroup                                                */
/* ------------------------------------------------------------------ */

/**
 * The layout percentages should sum to 100. In a frame where the group width is extremely narrow, multiple collapsible panels may be collapsed together to all 0s;
 * Once this layout is persisted, the library will be restored to its original state every time it is mounted and cannot heal itself (the file panel will go black), and will be discarded during reading and writing.
 */
function isUsableLayout(layout: Layout | undefined): layout is Layout {
  if (!layout) return false;
  const sizes = Object.values(layout);
  if (sizes.length === 0 || !sizes.every(Number.isFinite)) return false;
  const total = sizes.reduce((sum, size) => sum + size, 0);
  return total > 99 && total < 101;
}

/**
 * PanelGroup wrapper with localStorage persistence.
 * Pass in the layoutId to automatically save/restore the layout; if you don't pass it in, it won't be persisted.
 * panelIds is used for panels that support conditional rendering (must be passed when the number of panels changes).
 */
function ResizablePanelGroup({
  className,
  layoutId,
  panelIds,
  ...props
}: Omit<GroupProps, "defaultLayout" | "onLayoutChange" | "onLayoutChanged"> & {
  /** Persistence key, corresponding to the id of useDefaultLayout */
  layoutId: string;
  /** When conditionally rendering a panel, you need to pass the ID list of the currently visible panel. */
  panelIds?: string[];
}) {
  const { defaultLayout, onLayoutChange } = useDefaultLayout({
    id: layoutId,
    panelIds,
  });

  return (
    <Group
      className={cn("flex h-full w-full", className)}
      defaultLayout={isUsableLayout(defaultLayout) ? defaultLayout : undefined}
      // onLayoutChanged will write to localStorage immediately after each layout change.
      // When the window is resized, PanelGroup will continuously generate hundreds or thousands of layout updates, and the built-in library must be used.
      // debounce's onLayoutChange to avoid synchronization persistence from amplifying the pressure on the main thread.
      onLayoutChange={(layout) => {
        if (isUsableLayout(layout)) onLayoutChange(layout);
      }}
      {...props}
    />
  );
}

/* ------------------------------------------------------------------ */
/*  ResizablePanel                                                     */
/* ------------------------------------------------------------------ */

const ResizablePanel = Panel;
type ResizablePanelProps = PanelProps;

/* ------------------------------------------------------------------ */
/*  ResizableHandle                                                    */
/* ------------------------------------------------------------------ */

function ResizableHandle({ className, ...props }: SeparatorProps) {
  return (
    <Separator
      // Separator of react-resizable-panels does not expose data-orientation,
      // The actual output is aria-orientation, and the direction is opposite to PanelGroup.
      // The data-[orientation=...] written before has never been hit, so w-px / h-px seems to "not take effect".

      className={cn(
        "group/handle relative flex shrink-0 items-center justify-center bg-transparent outline-none transition-colors focus:outline-none focus-visible:outline-none focus-visible:bg-border-hover/60 focus-visible:ring-0",
        "hover:bg-border-hover/60 data-[separator=hover]:bg-border-hover/60 data-[separator=active]:bg-border-hover z-10",

        // react-resizable-panels will actively focus on the current Separator when pointerdown occurs.
        // If the focus style is not taken over here, Chromium will draw a default yellow highlight for the focusable role=separator.
        // The color is restored after the terminal/browser is opened. Essentially, it is just that the focus has been transferred, not that the layout has been repaired by itself.
        "aria-[orientation=vertical]:translate-x-px",
        "aria-[orientation=vertical]:my-6",
        "aria-[orientation=vertical]:w-px",
        "aria-[orientation=vertical]:h-[calc(100%-48px)]",
        "aria-[orientation=vertical]:[mask-image:linear-gradient(to_bottom,transparent_0%,black_18%,black_82%,transparent_100%)]",
        "aria-[orientation=vertical]:[-webkit-mask-image:linear-gradient(to_bottom,transparent_0%,black_18%,black_82%,transparent_100%)]",

        "aria-[orientation=horizontal]:translate-y-px",
        "aria-[orientation=horizontal]:mx-6",
        "aria-[orientation=horizontal]:h-px",
        "aria-[orientation=horizontal]:w-[calc(100%-48px)]",
        "aria-[orientation=horizontal]:[mask-image:linear-gradient(to_right,transparent_0%,black_18%,black_82%,transparent_100%)]",
        "aria-[orientation=horizontal]:[-webkit-mask-image:linear-gradient(to_right,transparent_0%,black_18%,black_82%,transparent_100%)]",

        className,
      )}
      {...props}
    >
      {/* <div
        className="z-10 flex items-center justify-center rounded-sm
          text-on-surface-muted/40
          transition-colors
          group-data-[orientation=horizontal]/handle:h-6
          group-data-[orientation=horizontal]/handle:w-3
          group-data-[orientation=vertical]/handle:h-3
          group-data-[orientation=vertical]/handle:w-6"
      >
        <GripVertical
          size={12}
          className="group-data-[orientation=vertical]/handle:hidden"
        />
        <GripHorizontal
          size={12}
          className="hidden group-data-[orientation=vertical]/handle:block"
        /> 
      </div>*/}
    </Separator>
  );
}

export { ResizablePanelGroup, ResizablePanel, ResizableHandle, type ResizablePanelProps };
