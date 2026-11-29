import { ControlShortcutBadge } from "@/ControlShortcutBadge.js";
import { cn } from "@/components/lib/utils.js";

/** Each key retains an independent keycap, and reuses the style and platform font of the shortcut key prompts for all applications. */
function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <ControlShortcutBadge
      // Reason: The old keycaps use undefined muted color tokens, which are actually rendered transparently; the shared shortcut key logos are uniformly reused.
      className={cn("pointer-events-none min-w-4 select-none justify-center gap-1", className)}
      {...props}
    />
  );
}

/** Keycap combination container: Arrange multiple keys in one combination horizontally (gap-1), such as ⌘ + K. */
function KbdGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="kbd-group"
      className={cn("inline-flex items-center gap-1", className)}
      {...props}
    />
  );
}

export { Kbd, KbdGroup };
