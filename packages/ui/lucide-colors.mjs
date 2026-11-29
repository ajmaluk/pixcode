import plugin from "tailwindcss/plugin";
import flattenColorPalette from "tailwindcss/lib/util/flattenColorPalette";

// The color class also carries icon drawing information, ensuring that the parent button, nested color and Tailwind state use the same inheritance chain.
export default plugin(({ matchUtilities, theme, addBase, addUtilities }) => {
  matchUtilities(
    {
      text: (value) => {
        if (
          [
            "inherit",
            "currentColor",
            "currentcolor",
            "var(--color-inherit)",
            "var(--color-current)",
          ].includes(value)
        ) {
          return { "--lucide-stroke": "inherit", "--lucide-filter": "inherit" };
        }
        // Tailwind passes color modifiers such as /50 into color-mix; retaining its extra alpha.
        const mixed = value.match(
          /^color-mix\(in oklab, (var\(--color-foreground-subt(?:le|lest)\)) ([\d.]+)%, transparent\)$/,
        );
        const color = mixed?.[1] ?? value;
        const tone =
          color === "var(--color-foreground-subtle)"
            ? "0.6"
            : color === "var(--color-foreground-subtlest)"
              ? "var(--lucide-subtlest-opacity)"
              : null;
        const alpha = mixed ? `calc(${tone} * ${Number(mixed[2]) / 100})` : tone;
        return {
          "--lucide-stroke": tone ? "rgb(from currentColor r g b / 1)" : "currentColor",
          "--lucide-filter": tone ? `opacity(${alpha})` : "initial",
        };
      },
    },
    {
      // Using the token identity to determine the hierarchy cannot compare the color values ​​expanded at build time: the dark and light themes will overwrite it at runtime.
      values: Object.fromEntries(
        Object.keys(flattenColorPalette(theme("colors"))).map((name) => [
          name,
          `var(--color-${name})`,
        ]),
      ),
      type: "color",
    },
  );
  const relativeColorSupport = "@supports (color: rgb(from red r g b / 1))";
  addBase({
    [relativeColorSupport]: {
      // The stroke must be drawn opaque first and then composited over the entire SVG. filter opacity is independently multiplied with existing opacity-*.
      // Limited to Lucide's default stroke entry, other SVG/custom strokes are not involved.
      'svg.lucide[stroke="currentColor"]': {
        stroke: "var(--lucide-stroke, currentColor)",
        filter: "var(--lucide-filter, none)",
      },
      'svg.lucide[stroke="currentColor"][fill="currentColor"]': {
        fill: "var(--lucide-stroke, currentColor)",
      },
    },
  });
  // Solid status points and stop buttons must also be filled with opacity first; non-Lucide fill-current uses the original value.
  addUtilities({
    ".fill-current": {
      [relativeColorSupport]: {
        '&:is(.lucide):where(svg[stroke="currentColor"])': {
          fill: "var(--lucide-stroke, currentColor)",
        },
      },
    },
  });
});
