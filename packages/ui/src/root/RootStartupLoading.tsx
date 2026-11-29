import type { ReactNode } from "react";
import { cn } from "@/components/lib/utils.js";

interface RootStartupLoadingProps {
  label: string;
  children?: ReactNode;
  busy?: boolean;
}

export function RootStartupLoading({ label, children, busy = true }: RootStartupLoadingProps) {
  return (
    <div
      // The web shell keeps html/body/#root transparent for Electron; React replaces the HTML startup shell.
      // This blocking state must carry the theme background itself, or remote links would show the browser white background while Root recovers.
      className="flex h-full min-h-dvh flex-col items-center justify-center gap-6 bg-background text-foreground"
      role="status"
      aria-busy={busy}
      aria-label={label}
      data-testid="root-startup-loading"
    >
      <PixCodeStartupLogoBadge />
      {children}
    </div>
  );
}

/** Shared brand mark for startup and onboarding, keeping background, border, radius, and mark ratio consistent. */
export function PixCodeStartupLogoBadge({
  animated = true,
  size = "default",
}: {
  animated?: boolean;
  size?: "default" | "titlebar";
}) {
  return (
    <div
      data-desktop-logo-badge={size === "titlebar" ? "true" : undefined}
      className={cn(
        "relative flex items-center justify-center bg-[linear-gradient(180deg,#000000_0%,#151718_100%)] text-[#ffffff] before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] before:border before:border-[rgba(255,255,255,0.1)] before:content-['']",
        size === "titlebar"
          ? "size-5 rounded shadow-sm/20 before:border-white/20"
          : "size-24 rounded-3xl shadow-xl/20",
      )}
    >
      {animated && size === "default" ? (
        <>
          <style>{`
            @property --pixcode-badge-angle { syntax: "<angle>"; initial-value: 0deg; inherits: false; }
            @keyframes pixcode-badge-shimmer-spin { to { --pixcode-badge-angle: 360deg; } }
            .pixcode-badge-shimmer {
              position: absolute; inset: 0; border-radius: inherit; padding: 1px; pointer-events: none;
              background: conic-gradient(from var(--pixcode-badge-angle), transparent 0deg, transparent 250deg, rgba(255,255,255,0.65) 300deg, transparent 350deg);
              -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
              -webkit-mask-composite: xor; mask-composite: exclude;
              animation: pixcode-badge-shimmer-spin 2.4s linear infinite;
            }
            @media (prefers-reduced-motion: reduce) { .pixcode-badge-shimmer { animation: none; } }
          `}</style>
          <span aria-hidden="true" className="pixcode-badge-shimmer" />
        </>
      ) : null}
      {/* Button gives SVGs a default size; the compact logo restores auto height to keep the mark ratio. */}
      <PixCodeStartupLogo
        className={size === "titlebar" ? "size-auto w-3.25" : "h-auto w-14"}
        animated={animated}
      />
    </div>
  );
}

export function PixCodeStartupLogo({
  className,
  animated = true,
}: {
  className?: string;
  animated?: boolean;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="118"
      height="100"
      fill="none"
      viewBox="56 72 392 388"
      className={cn("shrink-0 text-current", className)}
      aria-hidden="true"
      focusable="false"
    >
      {animated ? (
        <animate
          attributeName="opacity"
          begin="3s"
          dur="1.8s"
          repeatCount="indefinite"
          values="1;0.4;1"
        />
      ) : null}
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M173 88H312a120 120 0 0 1 0 240h-98q-12 0-21 8L94.4 423.1Q72 443 78.2 413.6L102.5 300Q116.6 234 170 234h132a26 26 0 0 0 0-52H121q-17 0-9.1-15.1L143.8 105.7Q153 88 173 88Z"
      />
    </svg>
  );
}
