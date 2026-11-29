# Computer Use Plugin Display Name Code

## Background

CUA The history of the plugin whose name is `pixcode-cua`, and Browner Use's internal slug is `browser-use`. The current official directory has been put CUA Showname is set as `Computer Use` but installed plugins, capability groups and partial confirmation files are still formatted directly into old manifest names `Zcode Cua`, which makes two official plugins of user-visible naming style inconsistent.

## Objective

- Visible to all users CUA Plugin name is used uniformly `Computer Use`; In Chinese `computer control`.
- Users who need slug to see context `computer-use`(e.g. MCP , no more, `pixcode-cua` Display as product name.
- model-facing Skill Use canonical name `computer-use` Qualified name `computer-use:computer-use`; Producer and consumer Skill Directorys, synchronized scripts and protocols must remain under the same name.
- Hold `@pixcode/pixcode-cua` Package name, producer repository, producer pin, source path and macOS Helper Bundle education remains unchanged; This time no old plugin ID or old Skill A name compatible with an alias.

## Programme

1. Continue with the social markspace list `displayName`/`displayNameI18n` As an authoritative source for display names, not copy a display field that will cross the directory.
2. Sets the list of installed plugins, bread crumbs, unmount confirmation, Skills/Commands/Subagents/Hooks/MCP The capacity groups are all through the same set of lists display-name (a) A logical presentation of the resolution; No listing third party plugins continue to be downgraded in the original slug format.
3. CUA Repository only adjusts user-oriented plugin titles, README/launcher Logs and other documents, will model-facing Skill From `pixcode-computer-use` Rename As `computer-use`; I don't know. `name: computer-use`, `mcpServers.computer-use`, the name of the package and the running time protocol field remain unchanged.

## No Variables

- Install, disable, unmount, update, permissions broker injection and MCP Runtime namespace still press `computer-use@pixcode-plugins-official` and `plugin:computer-use:computer-use` Association.
- SkillPort found official Skill It must be. `computer-use:computer-use`; No further publication. `pixcode-cua:pixcode-computer-use` And not both of them. Skill.
- Display name changes cannot change the running links of the desktopend continuous or Web remote replayable, or change skills, commands, subagent provenance/Permission to judge.
- UI must safely return to the original canonical slug, without falsifying or coding the names of other plugins, when missing or unable to resolve the marktplace listing.

## Authentication

- Unit Test Overwrite CUA Listing displays the description in Chinese and English, as well as the list of installed plugins using the list of names.
- z-code Run `pnpm typecheck`,`pnpm lint` and affected UI/Plugin Single Test.
- CUA Run `pnpm typecheck`,`pnpm lint` and affected scripts/written contract tests.
