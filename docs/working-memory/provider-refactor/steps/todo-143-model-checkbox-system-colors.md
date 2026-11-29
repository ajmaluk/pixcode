# Todo 143: model configuration to match colored system components

State: Locallyverify/review has been completed and implemented. 2026-09-12 user authorization to implement and mention MR.

## The demands of borders

- The checkbox color of the input type, modelcapability, along the system: `border-primary bg-primary text-primary-foreground` is selected; `border-input-border bg-input` is not selected.
- PixCode's dark color was chosen for white/black frames, and light was chosen for black/white frames; no longer allowed for the frames to follow the opposite color of the pair.
- Keep the 16 px box, 12 px Check graphics, and the bottom color feedback of the external option button, personal cover borders, sizes, click and keyboard semantics. The text is still mandatory and cannot be cancelled.
- The instruction box is still an interchangeable decorative element; the Checkbox is interchangeable without embedding in existing buttons, and does not modify the universal component or model configuration/save logic.

## Verify and review

- The real-component browser hardware has been added to the system's Checkbox computed style controls, covering the Chinese-language light phone width, the English-language dark desktop width, the optional/unscreened and ordinary/personal coverage options.
- Keep clicks, keyboard single switches, high-light outer layers and text lock assert; view the screenshot, run the related single checks, type checks, lint, architecture checks.
- Mac Electron/real cell phone remote controls are not fully re-run for this pure color modification; the browser plug-in does not pretend to verify the original entire chain.

Root cause: The original `border-current` was colored with `text-primary-foreground` as a collage, causing the margins to be colored and the filling to be colored. Fix the semantics color of the box that is just closed.

## Result

- TDD:new color assert in the old implementation is a failure; two corrected color/interaction with the Todo 141 editor are four combined batches ** 6 / 6 Passed**, related single measurements ** 51 / 51 Passed**
- `pnpm typecheck` (including desktop E 2 E type) `pnpm lint` is approved; lint for existing 42 warnings, 0 errors. The architecture check 0 violations, `git diff --check` is approved.
- `/tmp/pixcode-provider-settings-batch/selected-{390,1200}-0.png`: Deep shade color box/color code that matches the system component. Linux current text library is incomplete, the Chinese script is partially scanned, the font declaration is not accepted visually; it does not affect the color, size and interaction assert that has been executed.
- Review: The production code is a class-subdivision change in a single shared instruction box; both call categories are covered, with no newstate, event, IO, protocol, persistence or modelcapability changes. External personal coverage, text locking, button keyboard semantics and punctuation graphics unchanged, un-embedded interactive controls.
- Unrepeated Mac Electron/real phone shared-host; this is a shared UI color fix without changing the desktop continuous/mobile replayable link.
