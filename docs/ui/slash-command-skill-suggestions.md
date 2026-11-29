# Slash Command Skill Suggestions

## Background

Users are used to entering in chat input boxes `/` Search available capabilities. Skill For the time being only `$` Trigger panel display, leading to user access `/` The available skills are not available at the time of the menu and are not considered to be available.

## Product syntax

- `/` The panel continues to serve as a capability discovery portal to display the results of the slash committees, skills, and subagents.
- From `/` Insert content to the existing panel selection when using the skill `$skill` Semantics of memention; Do Not Add `/skill` Command protocol, and do not allow angent side to mistook skill as a card slash command.
- Skill Reuse List `$` The enabled panel, provider filter, folding and localization of the panel to avoid inconsistencies in the display of the two entry points.
- Shows empty query in group order by commands, skills, subagents; With query, re-use the existing fuzzy search within each group, the global keyboard default still selects the best item on a uniform rating.

## Boundary

- This change only affects the serialization of the proposed panel and decision without modification `@pixcode/protocol`, session plan, tap queue, snapshot or remote control replayable/continuous Semantics.
- Desktops and Web remote controls are read through existing shared stils; Remote workspace continues from existing `workspaceIdentity` Tie up the logical isolation.
- If the skill store is not loaded or wrongly reported, `/` Panels only display load/write status in skill groups without blocking commands and subagents.

## Receiving and Inspection

- Input `/` You can see the startup of the skill group.
- Input `/code` It matches. `code-review` This kind of skill.
- Generate the existing skill contribution markdown in the input box after selecting skill, with the same value as the sending path from `$` Panel selects the skill.
- `/` The panel can still be displayed `/goal`,`/compact`,`/init` I'm not sure if I'm going to be able to do this.
