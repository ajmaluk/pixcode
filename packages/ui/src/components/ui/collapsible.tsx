import { Collapsible as CollapsiblePrimitive } from "radix-ui";
import { cn } from "@/components/lib/utils.js";

function Collapsible({ ...props }: React.ComponentProps<typeof CollapsiblePrimitive.Root>) {
  return <CollapsiblePrimitive.Root data-slot="collapsible" {...props} />;
}

function CollapsibleTrigger({
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.CollapsibleTrigger>) {
  return <CollapsiblePrimitive.CollapsibleTrigger data-slot="collapsible-trigger" {...props} />;
}

function CollapsibleContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.CollapsibleContent>) {
  return (
    <CollapsiblePrimitive.CollapsibleContent
      data-slot="collapsible-content"
      className={cn(
        "overflow-hidden",
        "data-[state=open]:animate-collapsible-down data-[state=closed]:animate-collapsible-up data-[state=closed]:[animation-fill-mode:forwards] transition-none duration-300 ease-in-out",
        "data-[state=open]:[&>div]:animate-in data-[state=open]:[&>div]:fade-in-0",
        "data-[state=closed]:[&>div]:animate-out data-[state=closed]:[&>div]:fade-out-0 data-[state=closed]:[&>div]:[animation-fill-mode:forwards]",
        className,
      )}
      {...props}
    >
      <div className="transition-none duration-300 ease-in-out [--radix-collapsible-content-height:initial] [--radix-collapsible-content-width:initial]">
        {/* The collapsed size is only consumed by the outer height animation; inheritance into a large detail subtree will be done when the measurement is updated.
            Make irrelevant descendants recalculate styles. Inheritance is truncated internally, nested folds still use their own measurements. */}
        {/* Bugfix: Large session resize trace shows collapsible animation layer when only duration/ease is set.
            The browser will use the default transition-property: all animation scrollbar-color, and trigger non-synthetic animation when dragging the window.
            CSS transitions are explicitly disabled here, leaving only animate-in/out keyframe animations. */}
        {/* A group with the same name of nested content will match the ancestor open, overwriting the fade-out of the current closed one.
            Animation only operates on immediate sublayers by the current content's data-state, maintaining height/transparency layering. */}
        {children}
      </div>
    </CollapsiblePrimitive.CollapsibleContent>
  );
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent };
