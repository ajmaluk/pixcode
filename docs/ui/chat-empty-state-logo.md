# New Task Empty State Logo

## Background

New Task . The empty status title is the first screen hint for the user to start creating a job after entering the project, and needs to be added without compromising the readability of the text and the stability of the layout PixCode Brand logo.

## Programme

- Yes. `ChatViewEmptyState` Add Decorative behind Text PixCode SVG logo.
- Logo Keep Original `400x320px` Scale, move the end through `min(72vw, 25rem)` Adapt to contraction and avoid horizontal spills.
- Logo sideography use `currentColor` I'm the one who inherited the outer packaging. `foreground-subtlest` Semantic Colour, and supersede `opacity-70` Bienvenue `foreground` Lowers the level, automatically matching bright and dark themes.
- Logo outer packagings fixed `400:320` Scales, setting standard through Tailwind armed crime programs CSS Mask and `-webkit-mask-image` From top to height `70%` Full transparency and compatibility. Electron/Chromium Render path to avoid writing the mask directly in SVG Elemental.
- Logo relative header up `-mt-10`, to keep decorative graphics mainly behind and above the title, and to reduce the visual interference of the input area by fading out of the bottom area.
- Logo Usage `aria-hidden` and `pointer-events-none`, does not participate in accessible reading or intercept input.
- Text is covered above logo by a higher level, which is used `text-3xl` Lined fonts enhance an empty brand sense and maintain the current international profile and layout.
