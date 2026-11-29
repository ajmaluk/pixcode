# Settings Header Action Buttons

## Background

Page-setting skills, command, MCP The server has a high frequency operation on the right side of the description. In order to reduce visual jumps between different settings, these header tool buttons need to be unified into compact icon buttons.

## Interactive norms

- Add, import, open directory, sync, refresh and manage pure icon operations at the top right corner of the list `Button variant="ghost" size="icon-md"`(28px).
- Only semantic icons are shown in buttons, text is passed `ControlHintTooltip` Show.
- Buttons must keep the same text as `aria-label` To ensure that accessibility and internationalization are not lost.
- Icon Size Use `size-3.5`, and consistent with the new, imported, refreshed button of the skills page.
- Use the adjacent operation buttons at the top of the same list page `gap-2`(8px).

## Current Overwrite

- Skills: New skills, imported skills, updated list of skills.
- Memory: Refresh the project memory list.
- Command: New command, open the user command directory, refresh the list of commands.
- Model Settings: Update list of model suppliers.
- MCP Server: New MCP Servers.
- Plugins, hooks, sub-intelligence: The pure icon operation for the top right corner of the list.
