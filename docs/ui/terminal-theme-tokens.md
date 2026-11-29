# Terminal Theme Tokens

`packages/ui/src/Terminal.tsx` The theme of the xterm is now unified from `packages/ui/src/styles.css` Read terminal exclusive token.

Current access token:

- `--color-terminal-bg`
- `--color-terminal-fg`
- `--color-terminal-cursor`
- `--color-terminal-cursor-accent`
- `--color-terminal-selection`
- `--color-terminal-selection-inactive`
- `--color-terminal-black`
- `--color-terminal-red`
- `--color-terminal-green`
- `--color-terminal-yellow`
- `--color-terminal-blue`
- `--color-terminal-magenta`
- `--color-terminal-cyan`
- `--color-terminal-white`
- `--color-terminal-bright-black`
- `--color-terminal-bright-red`
- `--color-terminal-bright-green`
- `--color-terminal-bright-yellow`
- `--color-terminal-bright-blue`
- `--color-terminal-bright-magenta`
- `--color-terminal-bright-cyan`
- `--color-terminal-bright-white`

Adjustments:

1. Yes. `packages/ui/src/styles.css` The bright color `@theme` And dark. `.dark` . The change corresponds to the token.
2. `Terminal` Reread token and update xterm colours in real time when the theme switch.

Design constraints:

- PixCode Light's terminal background and cursor inverse must be followed `--color-background`, avoids a disconnect between the hard-coding of the terminal area and the background of the work area. Default body, ANSI Colours, selection colours are still adjusted by individual token to ensure that the commands are readable.
- Selection colours give preference to low-transparent blending of brands, avoiding overweighting under dark and dark themes.
- ANSI 16 Colour priority map to the existing semantic color and neutral steps and do not include a separate fractional colour value.
