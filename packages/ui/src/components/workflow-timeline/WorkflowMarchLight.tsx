/**
 * Traveling edge light: The edge along which control flow enters a running station,
 * Overlay a 1.5px, rounded path in the SVG, and use a `userSpaceOnUse` gradient stroke - from fully transparent at the beginning of the path to 80%
 * It is full of warning color, so it is the brightest at the other end of the lamp and fades towards the direction of the control flow, as if the lamp illuminates the way it came. It doesn’t move: it’s said while traveling
 * In the past (control flow away from this edge), the action belonged to the running lamp (the pulse of `wf-lamp-running`). Previously it was a scrolling along the path
 * The warning colored dotted line reads like "still rushing from the previous station to this station."
 *
 * The gradient is spread along x (the x at the first and last points of the path); the arcs, bifurcations, and converging curves of the timeline are all horizontal except for two short vertical segments, which is enough.
 * The path with the same x at the beginning and end (not included in the ridge, but keep it in mind) is laid out along y. `id` is given by the caller and must be unique in the same SVG.
 */
export interface MarchLightProps {
  /** The path to light; the arc given is the one truncated by 6px, stopping at the base of the arrow. */
  d: string;
  /** The starting point of the path (the end from which the control flow comes). */
  from: { x: number; y: number };
  /** The end of the path (the end of the running light). */
  to: { x: number; y: number };
  id: string;
}

export function MarchLight({ d, from, id, to }: MarchLightProps) {
  const alongY = from.x === to.x;
  return (
    <>
      <defs>
        <linearGradient
          gradientUnits="userSpaceOnUse"
          id={id}
          x1={alongY ? 0 : from.x}
          x2={alongY ? 0 : to.x}
          y1={alongY ? from.y : 0}
          y2={alongY ? to.y : 0}
        >
          <stop offset={0} stopColor="var(--color-warning)" stopOpacity={0} />
          <stop offset={0.8} stopColor="var(--color-warning)" />
        </linearGradient>
      </defs>
      <path
        className="wf-lit"
        d={d}
        data-testid="workflow-march-light"
        fill="none"
        stroke={`url(#${id})`}
      />
    </>
  );
}
