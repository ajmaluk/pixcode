# Todo 77: Conjecture of a unified level control style

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> The following Desktop graphics E 2 E are not standardized by the Todo 78, and the Todo is no longer separately edited.

> 2026-09-07: The context of the case is not new. Reasoning container filters do not represent the latest product requirements. Previously, it was determined that the new ZXR has been based on two headed containers, the 88/R 13; the control size and residence requirements for this Todo remain valid.

> state: UI single-testing completed, type check and lint passed; desktop graphics E 2 E waiting for Mac environment to run again)
>
> The date of the event is 2026-09-04
>
> Relation: Small-scale visual finish of the UI polish of the Todo 75 modelettings page.

## The Problem

modelcapabilityoption uses the `outline + lg` style of `Button` shared; the rational level consists of the custom `div` and the native `button`. The two are currently in different heights, angles, backgrounds and text.

```text
modelcapabilityoptionh-8 / rounded-lg / Sharing Outline / The layout
The reasoning level    h-7 / rounded-md / bg-surface / The original button default
```

This is not caused by external containers. The level logic itself does not use the size and alignment of the shared button, so the same model dialogues appear smaller, different colors, and non-editing characters lack a clear level and vertical residence.

## Target

- Use the same height, round angle, default border and background levels to reason with the level and modelcapabilityoption;
- Non-edit level characters are displayed at a vertical level;
- The edit mode, static mode and newbutton switching do not cause high jumps;
- Keeping the drag, clickedit, delete, keyboard operation, order and Personal Override boundary semantics of the logic level;
- The reasoning level is not a checkbox, and the reasoning value, mapping, saving, and running behavior are not changed.

## Implementation of the borders

1. Preferred size and color rule for shared `Button` to avoid duplicating the second set of button systems in Reasoning Editor.
2. Logical level still allows the display Hover delete button in the same outlet; if the full `Button` cannot be directly used, only extract or replicate the necessary `buttonVariants`, without changing the DOM interaction function.
3. Static text buttons use `inline-flex items-center justify-center`; editinput remains the same and is scaled to the content at both the minimum and maximum width.
4. The newbutton is the same as the level outer case; Focus, Hover, drag and disabled statecontinue use the design system semantics color.
5. No external Reasoning container, no adjustment to Mapping, MFJS or Footer layout.

## Verify

- Pre-complete or update `ProviderModelReasoningLevelEditor` single measurements, covering static settings, uniform sizes, edit mode sizes and delete button interactions.
- Updatemodelsettings UI E 2 E, verify only visible structures, actual size consistent with edit/drag behavior, and not binding unnecessary internal class names.
- Verify Chinese/English, dark/light and narrow window layouts.
- The relevant UI single-testing, `pnpm typecheck`, `pnpm lint`; desktop graphics E 2 E are running in the Mac environment.
