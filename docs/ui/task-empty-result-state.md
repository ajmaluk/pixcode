# Task Empty Result State

## Background

Task The old interface returns to an almost empty chat area when created but no visible messages are available. Users can still see the mode capsules in the input area, for example `Plan`, easily misinterpreted as "the plan panel has a state but its content is not retrofitted".

## Normative

- The new draft still displays the previously welcomed status.
- History is in `creating` / `restoring` / `submitting` The stage is still showing.
- The chat area displays light empty result tips when the message is bound, message empty, no visible error and is not restored.
- The empty result hint indicates only that the current round does not generate a displayable content and does not interpret the mode capsule as a plan content.
- The file must be i18n, with the style using the semantic token of the design system, compatible with desktops, Web, cell phone narrow screens, light and dark themes.
