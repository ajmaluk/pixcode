export const HIGHSPEED_DIFFUSION_DURATION_MS = 1_400;
const HIGHSPEED_DIFFUSION_FINISH_START_PROGRESS = 0.84;
export const HIGHSPEED_MODEL_SWITCH_START_PROGRESS = 0.8;

interface HighSpeedDiffusionDistanceInput {
  height: number;
  width: number;
  x: number;
  y: number;
}

const clampUnit = (value: number): number => Math.max(0, Math.min(1, value));

/**
 * Parse hex (3/4/6/8 bit) or `rgb()`/`rgba()` serialization of sRGB colors, ignoring transparency;
 * Other color functions return null to avoid misreading components such as `oklch()` as RGB channels.
 */
export function parseHighSpeedCanvasColor(value: string): readonly [number, number, number] | null {
  const normalized = value.trim().toLowerCase();
  const hex = normalized.match(/^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/)?.[1];
  if (hex) {
    const digits = hex.length <= 4 ? [...hex].map((digit) => digit + digit).join("") : hex;
    const channel = (offset: number) => Number.parseInt(digits.slice(offset, offset + 2), 16);
    return [channel(0), channel(2), channel(4)];
  }

  const rgb = normalized.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/);
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
}

/**
 * Give the CSS color token to Canvas to normalize it and parse it into RGB; when the token is missing or Canvas cannot parse it, the background color is returned.
 *
 * Bug root cause: Production builds compress colors by Lightning CSS (such as `#ffffff` → `#fff`, which may also be rewritten as color names),
 * The old handwriting parsing only recognized 6-bit hex, and fell back to the dark side after failure. The diffuse mosaic of the light theme was therefore displayed as dark.
 * Regression constraint: Canvas silently ignores unresolved values ​​(such as `var()`, which CSS.supports accepts) and retains the old
 * fillStyle cannot be judged by the reading after a single assignment; here, two different sentinel colors are used to base each assignment once and read twice.
 * Only consistency indicates that the assignment is accepted, otherwise the default black or the color of the previous token will be regarded as the current result.
 */
export function resolveHighSpeedCanvasColor(
  context: Pick<CanvasRenderingContext2D, "fillStyle">,
  value: string,
  fallback: readonly [number, number, number],
): readonly [number, number, number] {
  const specified = value.trim();
  if (!specified) return fallback;

  context.fillStyle = "#000000";
  context.fillStyle = specified;
  const overBlack = context.fillStyle;
  context.fillStyle = "#ffffff";
  context.fillStyle = specified;
  const overWhite = context.fillStyle;
  if (typeof overBlack !== "string" || overBlack !== overWhite) return fallback;
  return parseHighSpeedCanvasColor(overBlack) ?? fallback;
}

export function resolveHighSpeedDiffusionProgress(elapsedMs: number): number {
  return clampUnit(elapsedMs / HIGHSPEED_DIFFUSION_DURATION_MS);
}

export function shouldCompleteHighSpeedDiffusion(progress: number): boolean {
  return progress >= HIGHSPEED_DIFFUSION_FINISH_START_PROGRESS;
}

export function shouldStartHighSpeedModelSwitch(progress: number): boolean {
  return progress >= HIGHSPEED_MODEL_SWITCH_START_PROGRESS;
}

export function resolveHighSpeedDiffusionDistance({
  height,
  width,
  x,
  y,
}: HighSpeedDiffusionDistanceInput): number {
  const radiusX = Math.max(width / 2, 1);
  const radiusY = Math.max(height / 2, 1);
  const dx = Math.abs((x - width / 2) / radiusX);
  const dy = Math.abs((y - height / 2) / radiusY);

  // The quadruple superellipse makes the four-way push of the long Composer closer to the thick pixel waves in the reference rather than the sharp torus.
  return Math.pow(dx ** 4 + dy ** 4, 0.25);
}
