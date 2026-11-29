import { PixCodeAppLogo } from "@pixcode/ui/app-logo";

/** Header brand for pre-connection pages: same logo icon as desktop + "PixCode" text, static and non-clickable. */
export function WebRemoteControlBrand({ className }: { className?: string }) {
  return (
    <span className={["inline-flex items-center gap-2", className].filter(Boolean).join(" ")}>
      <PixCodeAppLogo className="size-5" />
      <span className="text-ui-xs font-medium">PixCode</span>
    </span>
  );
}
