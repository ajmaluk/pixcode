# Todo 30: Provider settings page scrolling boundary tips

> State: Finished
>
> The date of the event is 2026-08-27
>
> Source: Provider settings page Real experience feedback

## 1. The problem is

The Provider settings page has allowed the Provider navigation on the left and the details on the right to scroll independently, but macOS default may hide the system scrolling bar. When the fixed-altitude container is cut off at the full line, users can easily mistake the following for nothing more.

This Todo does not change the rolling area, container height, Provider/Model sequence or configurationsave, only adding conditional rolling boundary prompts.

## 2. Interacting with each other

```text
No overflow
└─ No display prompt

The top and bottom are contained
└─ Only the bottom of the display is hidden

Located in the middle
├─ The top of the display is gradually disappearing
└─ The bottom of the display is gradually hidden

Located at the bottom
└─ Only the top of the display is hidden
```

- The two rows are measured and updated respectively, and do not share rolling states.
- Keeping the system rolling, not forcing a permanent stay, not adding words or arrows;
- The process of making a drop-down is not to accept event pointers, to block model operations, drag or Provider selection.
- Using semantics, Card colors are consistent under PixCode Light / PixCode Dark;
- Content changes, container scale and window scale re-measurements;
- Roll listening uses a passive listener and avoids the same border state that causes repeated React rendering.

## 3. Verify

- The pure function covers the zero overflow, top, middle, bottom and 1 px errors;
- The `top/bottom` prompt state after rolling the component test cover;
- The layout test demonstrates that the navigation and details of the Provider are using the same component;
- Regression Provider/Model drag, independent rolling left and right, detailed feedback banners and narrow screen layout;
- The user interface is oriented to perform tests, typecheck, lint, format check and `git diff --check`.

## 4. Implementing the result

- The new `ScrollEdgeShadowViewport`, with the same set of boundary measurements and semantics, is used to make the two sets of colors appear more or less similar.
- Listen to the passive scroll of the current viewport and observe changes in viewport/content size with `ResizeObserver`;
- The same `top/bottom` state keeps the original object, avoiding meaningless React render during rolling;
- The backdrop is a subset of the `pointer-events-none`, with the details of the feedback banner continuing to be higher level.
- 322 Provider settings related test, full storage typecheck and lint passed; lint only retains the warning before this wheel.
