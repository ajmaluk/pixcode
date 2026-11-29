import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type DragEventHandler,
  type RefObject,
} from "react";

/**
 * ConversationComposer File drop interface exposed to the outer conversation surface.
 *
 * The controller only routes to the existing composer within the renderer; no second upload state machine is created.
 * Nor does it change the desktop continuous / web-remote-replayable transport boundaries.
 */
export interface ConversationDropTargetController {
  active: boolean;
  kind: "attachment" | "workspace" | null;
  onDragOver: DragEventHandler<HTMLElement>;
  onDragLeave: DragEventHandler<HTMLElement>;
  onDrop: DragEventHandler<HTMLElement>;
}

/** Register the current owner; cleaning can only cancel this binding, but cannot clear subsequent Composers. */
export type RegisterConversationDropTarget = (
  controller: ConversationDropTargetController,
) => () => void;

type DropTargetDisplay = Pick<ConversationDropTargetController, "active" | "kind">;
type DropTargetBinding = { controller: ConversationDropTargetController };

function createDropTargetForwarders(current: RefObject<DropTargetBinding | null>) {
  return {
    onDragOver: ((event) =>
      current.current?.controller.onDragOver(event)) as DragEventHandler<HTMLElement>,
    onDragLeave: ((event) =>
      current.current?.controller.onDragLeave(event)) as DragEventHandler<HTMLElement>,
    onDrop: ((event) => current.current?.controller.onDrop(event)) as DragEventHandler<HTMLElement>,
  };
}

/** The parent surface only saves the display state and stable forwarding entry; the actual callback is only held by the current binding. */
export function useConversationDropTarget(upstream?: RegisterConversationDropTarget) {
  const current = useRef<DropTargetBinding | null>(null);
  const [display, setDisplay] = useState<DropTargetDisplay | null>(null);
  const forwarders = useMemo(() => createDropTargetForwarders(current), []);
  const register = useCallback<RegisterConversationDropTarget>(
    (controller) => {
      const binding = { controller };
      current.current = binding;
      const releaseUpstream = upstream?.(controller);
      // Reason for the bug: The parent component state saves the original callback, and its shared closure strings previous Composer/SessionPane into a historical chain.
      // Only display scalars are copied; the old closure, even if it holds the forward entry, can only access the current owner.
      setDisplay((previous) =>
        previous?.active === controller.active && previous.kind === controller.kind
          ? previous
          : { active: controller.active, kind: controller.kind },
      );
      return () => {
        releaseUpstream?.();
        if (current.current !== binding) return;
        current.current = null;
        setDisplay(null);
      };
    },
    [upstream],
  );
  const controller = useMemo<ConversationDropTargetController | null>(
    () => (display ? { ...display, ...forwarders } : null),
    [display, forwarders],
  );
  return [controller, register] as const;
}
