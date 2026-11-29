# Settings Plugins Stable Status and Subagents Scope Emphasis

## Goal

Plugins management capacity has completed the Beta phase and set up pages without displaying the Beta logo; At the same time, the scope limits for creating or editing the workspace do not currently support the Subagents panel.

## Scope

- Plugins Sets the main title of the page to display only the title and no more `Beta` / `test` The logo.
- Subagents sets out a page describing the basis of the text retention; Range limit hint moves to the left of the saving button that adds the subagent form.
- Limit the range hint to preset theinfo icon and use the `text-foreground`, maintain the English i18n.

## UI Requirements

- Plugins sets content area titles and left set navigator settings without displaying beta status.
- Subagents limit file to show on the left side of the new subagent form save button, display the information icon in front and use `text-foreground`, the Chinese string cannot be hard encoded.
- Keeps the title under the moving end and narrow layouts in a normal layout, without the logo.

## Non-goals

- Do not change plugin protocol, install logic or marktplace data.
- No new subagents working area creation or editing capability is added.
