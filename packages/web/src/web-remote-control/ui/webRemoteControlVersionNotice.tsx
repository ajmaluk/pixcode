import { createRoot } from "react-dom/client";
import { Button } from "@pixcode/ui/button";

/** Keep the original page mounted; native modal blocks background elements and other portals, while global shortcuts are intercepted by the entry. */
export function showWebRemoteControlVersionNotice(
  version: string,
  onReload: () => void,
): () => void {
  const dialog = document.createElement("dialog");
  dialog.className =
    "m-auto max-w-md rounded-2xl border border-popover-border bg-popover p-6 text-foreground shadow-lg";
  // Web files are outside shared UI's Tailwind scan directories; use fluid width to avoid relying on ungenerated responsive utilities.
  dialog.style.width = "calc(100% - 2rem)";
  // Open Radix dialogs set pointer-events:none on body; the top-layer native modal must explicitly restore pointer events.
  dialog.style.pointerEvents = "auto";
  dialog.setAttribute("aria-labelledby", "remote-version-title");
  dialog.setAttribute("aria-describedby", "remote-version-description");
  dialog.addEventListener("cancel", (event) => event.preventDefault());
  document.body.append(dialog);
  const noticeRoot = createRoot(dialog);
  noticeRoot.render(
    <div className="flex min-w-0 flex-col gap-4">
      <h2 id="remote-version-title" className="text-ui-lg font-medium">
        {"Desktop version changed"}
      </h2>
      <p
        id="remote-version-description"
        className="text-ui-base text-foreground-subtle break-words"
      >
        {`The desktop is now running ${version}. Task controls are paused. Reload to continue. Unsent attachments will not be retained.`}
      </p>
      <Button autoFocus size="lg" className="self-end" onClick={onReload}>
        {"Reload"}
      </Button>
    </div>,
  );
  dialog.showModal();
  // Events from a native modal still bubble to document/window; stop propagation to block background global shortcut handlers.
  for (const type of [
    "keydown",
    "keyup",
    "keypress",
    "click",
    "pointerdown",
    "focusin",
    "focusout",
  ] as const) {
    dialog.addEventListener(type, (event) => event.stopPropagation());
  }
  return () => {
    noticeRoot.unmount();
    dialog.close();
    dialog.remove();
  };
}
