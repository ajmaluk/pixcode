"use client";

import { useEffect, useRef, useState, type ComponentPropsWithoutRef } from "react";
import { cn } from "@/components/lib/utils.js";
import { formatRunningWorkDuration } from "@/lib/workDuration.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";

export interface ChatLoadingProps extends ComponentPropsWithoutRef<"div"> {
  loading: boolean;
  initialElapsedMs?: number;
  size?: "default" | "sm";
}

// Sphere density is independent of the P dot grid so glyph spacing changes do not affect the orb; geometry is generated once.
const ORB_P_POINTS = [
  [5.81, 2.38],
  [6.57, 2.38],
  [7.33, 2.38],
  [8.1, 2.38],
  [8.86, 2.38],
  [9.62, 2.38],
  [10.38, 2.38],
  [11.14, 2.38],
  [11.9, 2.38],
  [12.67, 2.38],
  [13.43, 2.38],
  [14.19, 2.38],
  [5.05, 3.14],
  [5.81, 3.14],
  [6.57, 3.14],
  [7.33, 3.14],
  [8.1, 3.14],
  [8.86, 3.14],
  [9.62, 3.14],
  [10.38, 3.14],
  [11.14, 3.14],
  [11.9, 3.14],
  [12.67, 3.14],
  [13.43, 3.14],
  [14.19, 3.14],
  [14.95, 3.14],
  [15.71, 3.14],
  [4.29, 3.9],
  [5.05, 3.9],
  [5.81, 3.9],
  [6.57, 3.9],
  [7.33, 3.9],
  [8.1, 3.9],
  [8.86, 3.9],
  [9.62, 3.9],
  [10.38, 3.9],
  [11.14, 3.9],
  [11.9, 3.9],
  [12.67, 3.9],
  [13.43, 3.9],
  [14.19, 3.9],
  [14.95, 3.9],
  [15.71, 3.9],
  [16.48, 3.9],
  [4.29, 4.67],
  [5.05, 4.67],
  [5.81, 4.67],
  [6.57, 4.67],
  [7.33, 4.67],
  [8.1, 4.67],
  [8.86, 4.67],
  [9.62, 4.67],
  [10.38, 4.67],
  [11.14, 4.67],
  [11.9, 4.67],
  [12.67, 4.67],
  [13.43, 4.67],
  [14.19, 4.67],
  [14.95, 4.67],
  [15.71, 4.67],
  [16.48, 4.67],
  [17.24, 4.67],
  [3.52, 5.43],
  [4.29, 5.43],
  [5.05, 5.43],
  [5.81, 5.43],
  [6.57, 5.43],
  [7.33, 5.43],
  [8.1, 5.43],
  [8.86, 5.43],
  [9.62, 5.43],
  [10.38, 5.43],
  [11.14, 5.43],
  [11.9, 5.43],
  [12.67, 5.43],
  [13.43, 5.43],
  [14.19, 5.43],
  [14.95, 5.43],
  [15.71, 5.43],
  [16.48, 5.43],
  [17.24, 5.43],
  [3.52, 6.19],
  [4.29, 6.19],
  [5.05, 6.19],
  [5.81, 6.19],
  [6.57, 6.19],
  [7.33, 6.19],
  [8.1, 6.19],
  [8.86, 6.19],
  [9.62, 6.19],
  [10.38, 6.19],
  [11.14, 6.19],
  [11.9, 6.19],
  [12.67, 6.19],
  [13.43, 6.19],
  [14.19, 6.19],
  [14.95, 6.19],
  [15.71, 6.19],
  [16.48, 6.19],
  [17.24, 6.19],
  [18.0, 6.19],
  [13.43, 6.95],
  [14.19, 6.95],
  [14.95, 6.95],
  [15.71, 6.95],
  [16.48, 6.95],
  [17.24, 6.95],
  [18.0, 6.95],
  [13.43, 7.71],
  [14.19, 7.71],
  [14.95, 7.71],
  [15.71, 7.71],
  [16.48, 7.71],
  [17.24, 7.71],
  [18.0, 7.71],
  [13.43, 8.48],
  [14.19, 8.48],
  [14.95, 8.48],
  [15.71, 8.48],
  [16.48, 8.48],
  [17.24, 8.48],
  [18.0, 8.48],
  [5.05, 9.24],
  [5.81, 9.24],
  [6.57, 9.24],
  [7.33, 9.24],
  [8.1, 9.24],
  [8.86, 9.24],
  [9.62, 9.24],
  [10.38, 9.24],
  [11.14, 9.24],
  [11.9, 9.24],
  [12.67, 9.24],
  [13.43, 9.24],
  [14.19, 9.24],
  [14.95, 9.24],
  [15.71, 9.24],
  [16.48, 9.24],
  [17.24, 9.24],
  [18.0, 9.24],
  [4.29, 10.0],
  [5.05, 10.0],
  [5.81, 10.0],
  [6.57, 10.0],
  [7.33, 10.0],
  [8.1, 10.0],
  [8.86, 10.0],
  [9.62, 10.0],
  [10.38, 10.0],
  [11.14, 10.0],
  [11.9, 10.0],
  [12.67, 10.0],
  [13.43, 10.0],
  [14.19, 10.0],
  [14.95, 10.0],
  [15.71, 10.0],
  [16.48, 10.0],
  [17.24, 10.0],
  [3.52, 10.76],
  [4.29, 10.76],
  [5.05, 10.76],
  [5.81, 10.76],
  [6.57, 10.76],
  [7.33, 10.76],
  [8.1, 10.76],
  [8.86, 10.76],
  [9.62, 10.76],
  [10.38, 10.76],
  [11.14, 10.76],
  [11.9, 10.76],
  [12.67, 10.76],
  [13.43, 10.76],
  [14.19, 10.76],
  [14.95, 10.76],
  [15.71, 10.76],
  [16.48, 10.76],
  [17.24, 10.76],
  [3.52, 11.52],
  [4.29, 11.52],
  [5.05, 11.52],
  [5.81, 11.52],
  [6.57, 11.52],
  [7.33, 11.52],
  [8.1, 11.52],
  [8.86, 11.52],
  [9.62, 11.52],
  [10.38, 11.52],
  [11.14, 11.52],
  [11.9, 11.52],
  [12.67, 11.52],
  [13.43, 11.52],
  [14.19, 11.52],
  [14.95, 11.52],
  [15.71, 11.52],
  [16.48, 11.52],
  [2.76, 12.29],
  [3.52, 12.29],
  [4.29, 12.29],
  [5.05, 12.29],
  [5.81, 12.29],
  [6.57, 12.29],
  [7.33, 12.29],
  [8.1, 12.29],
  [8.86, 12.29],
  [9.62, 12.29],
  [10.38, 12.29],
  [11.14, 12.29],
  [11.9, 12.29],
  [12.67, 12.29],
  [13.43, 12.29],
  [14.19, 12.29],
  [14.95, 12.29],
  [15.71, 12.29],
  [2.76, 13.05],
  [3.52, 13.05],
  [4.29, 13.05],
  [5.05, 13.05],
  [5.81, 13.05],
  [6.57, 13.05],
  [7.33, 13.05],
  [8.1, 13.05],
  [8.86, 13.05],
  [9.62, 13.05],
  [10.38, 13.05],
  [11.14, 13.05],
  [11.9, 13.05],
  [12.67, 13.05],
  [13.43, 13.05],
  [14.19, 13.05],
  [2.76, 13.81],
  [3.52, 13.81],
  [4.29, 13.81],
  [5.05, 13.81],
  [5.81, 13.81],
  [6.57, 13.81],
  [2.76, 14.57],
  [3.52, 14.57],
  [4.29, 14.57],
  [5.05, 14.57],
  [5.81, 14.57],
  [2.76, 15.33],
  [3.52, 15.33],
  [4.29, 15.33],
  [5.05, 15.33],
  [2.0, 16.1],
  [2.76, 16.1],
  [3.52, 16.1],
  [4.29, 16.1],
  [2.0, 16.86],
  [2.76, 16.86],
  [3.52, 16.86],
  [2.0, 17.62],
] as const;
const ORB_POINT_COUNT = ORB_P_POINTS.length;
const ORB_P_TARGETS = new Map(
  ORB_P_POINTS.map((point, index) => [
    Math.floor((index * ORB_POINT_COUNT) / ORB_P_POINTS.length),
    point,
  ]),
);
const ORB_SPHERE = Array.from({ length: ORB_POINT_COUNT }, (_, index) => {
  const y = 1 - (index / (ORB_POINT_COUNT - 1)) * 2;
  const radius = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = Math.PI * (3 - Math.sqrt(5)) * index;
  return [Math.cos(theta) * radius, y, Math.sin(theta) * radius] as const;
});
const easeOrbMorph = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function ChatLoadingOrbs({
  className,
  toneClassName = "text-brand",
}: {
  className?: string;
  /** The working indicator uses brand; the draft background inherits the subtle foreground. */
  toneClassName?: string;
} = {}) {
  const groupRef = useRef<SVGGElement>(null);
  useEffect(() => {
    const dots = Array.from(groupRef.current?.querySelectorAll("circle") ?? []);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frameId = 0;
    let startedAt = performance.now();
    const setDot = (dot: SVGCircleElement, x: number, y: number, r: number, opacity: number) => {
      dot.setAttribute("cx", x.toFixed(2));
      dot.setAttribute("cy", y.toFixed(2));
      dot.setAttribute("r", r.toFixed(2));
      dot.setAttribute("opacity", opacity.toFixed(2));
    };
    const frame = (now: number) => {
      const elapsed = (now - startedAt) % 8240;
      // Only the pure-sphere phase is extended; morph speed and P hold time stay unchanged.
      const morph =
        elapsed < 5000
          ? 0
          : elapsed < 6296
            ? easeOrbMorph((elapsed - 5000) / 1296)
            : elapsed < 7160
              ? 1
              : elapsed < 7952
                ? 1 - easeOrbMorph((elapsed - 7160) / 792)
                : 0;
      const angle = (now / 2500) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      dots.forEach((dot, index) => {
        const sphere = ORB_SPHERE[index];
        const target = ORB_P_TARGETS.get(index);
        if (!sphere) return;
        const [sx, sy, sz] = sphere;
        const orbX = 10 + 8.5 * (sx * cos + sz * sin);
        const orbY = 10 - 8.5 * sy;
        const depth = (-sx * sin + sz * cos + 1) / 2;
        const orbOpacity = index % 3 === 0 ? 0.35 + 0.6 * depth : 0;
        const stagger =
          morph === 0 || morph === 1
            ? morph
            : Math.max(0, Math.min(1, morph + (index / dots.length - 0.5) * 0.06));
        const [px, py] = target ?? [orbX, orbY];
        const dx = px - orbX;
        const dy = py - orbY;
        const length = Math.hypot(dx, dy) || 1;
        const arc = Math.sin(Math.PI * stagger) * 0.45 * (index % 2 ? 1 : -1);
        setDot(
          dot,
          orbX + dx * stagger - (dy / length) * arc,
          orbY + dy * stagger + (dx / length) * arc,
          0.32,
          orbOpacity + ((target ? 1 : 0) - orbOpacity) * stagger,
        );
      });
      frameId = window.requestAnimationFrame(frame);
    };
    const updateMotion = () => {
      window.cancelAnimationFrame(frameId);
      if (reducedMotion.matches) {
        dots.forEach((dot, index) => {
          const target = ORB_P_TARGETS.get(index);
          const [x, y] = target ?? [10, 10];
          setDot(dot, x, y, 0.32, target ? 1 : 0);
        });
      } else {
        startedAt = performance.now();
        frameId = window.requestAnimationFrame(frame);
      }
    };
    updateMotion();
    reducedMotion.addEventListener("change", updateMotion);
    return () => {
      window.cancelAnimationFrame(frameId);
      reducedMotion.removeEventListener("change", updateMotion);
    };
  }, []);
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className={cn("size-5 shrink-0 overflow-visible", toneClassName, className)}
    >
      <g
        ref={groupRef}
        fill="currentColor"
        style={{
          filter: "drop-shadow(0 0 0.2px color-mix(in srgb, currentColor 25%, transparent))",
        }}
      >
        {ORB_SPHERE.map((_, index) => {
          const target = ORB_P_TARGETS.get(index);
          return (
            <circle
              key={index}
              cx={target?.[0] ?? 10}
              cy={target?.[1] ?? 10}
              r={0.32}
              opacity={target ? 1 : 0}
            />
          );
        })}
      </g>
    </svg>
  );
}

export function ChatLoading({
  loading,
  initialElapsedMs = 0,
  className,
  size: _size,
  ...props
}: ChatLoadingProps) {
  const { intl, locale } = usePixCodeIntl();
  const [elapsedMs, setElapsedMs] = useState(initialElapsedMs);
  const baselineRef = useRef<{ elapsedMs: number; startedAt: number } | null>(null);
  useEffect(() => {
    if (!loading) {
      baselineRef.current = null;
      return;
    }
    const now = performance.now();
    const previous = baselineRef.current;
    baselineRef.current = {
      elapsedMs: Math.max(
        initialElapsedMs,
        previous ? previous.elapsedMs + now - previous.startedAt : 0,
      ),
      startedAt: now,
    };
  }, [loading, initialElapsedMs]);
  useEffect(() => {
    if (!loading) return;
    // Frequent upstream elapsed updates used to cancel the timer repeatedly; keep the calibration baseline separate from the refresh lifecycle.
    const tick = () => {
      const baseline = baselineRef.current;
      if (baseline) setElapsedMs(baseline.elapsedMs + performance.now() - baseline.startedAt);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [loading]);
  if (!loading) return null;
  return (
    <div
      role="status"
      aria-label={intl.formatMessage({ id: "common.loading" })}
      data-pixcode-chat-loading-animate="true"
      {...props}
      className={cn("inline-flex w-fit items-center gap-2", className)}
    >
      {/* Keep the same 16px icon slot as summaries so swapping the animation does not shift text alignment. */}
      <span data-chat-loading-icon className="flex size-4 shrink-0 items-center justify-center">
        <ChatLoadingOrbs />
      </span>
      <span className="animated-gradient-text animated-gradient-text-foreground text-ui-base font-normal motion-reduce:animate-none!">
        {intl.formatMessage({ id: "chat.loading.working" })}
      </span>
      <span
        aria-hidden="true"
        className="font-mono text-ui-caption tabular-nums text-foreground-subtle"
      >
        {formatRunningWorkDuration(
          elapsedMs,
          (descriptor) => intl.formatMessage(descriptor),
          locale,
        )}
      </span>
    </div>
  );
}
