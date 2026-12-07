# Draft empty-state logo animation

Status: implemented with this change.

## Product rule

The new-task draft background uses the same PixCode orb animation as the working
indicator: a rotating sphere of dots that morphs into the P mark, holds, and returns.
There is no second animation implementation and no static-only background on devices
that permit motion.

- The working indicator continues to render the animation at 20px in the brand color.
- The draft background renders the same animation at the large background size,
  inheriting the subtle foreground color, with the existing bottom fade mask.
- `prefers-reduced-motion: reduce` renders the static P mark, matching the previous
  background.
- The animation is decorative (`aria-hidden`), creates no focusable nodes, and must not
  change layout or the greeting/input positions.

## Owner and interfaces

`packages/ui/src/components/ai-elements/chat-loading.tsx > ChatLoadingOrbs` owns the
orb geometry, morph timing, reduced-motion handling, and rendering. It accepts a
className/tone override so the draft background can reuse it without duplicating the
animation. `packages/ui/src/v4/ConversationDraftEmptyState.tsx` consumes it as the
background mark.

## Acceptance

1. The draft empty state shows the dot sphere rotating and morphing into the PixCode P.
2. The working indicator's 20px animation and brand color are unchanged.
3. Reduced motion shows a static P and no animation frame loop.
4. The greeting and composer do not shift when the background morphs.
5. No additional timers or animation implementations are introduced.
