# Settings Command Source Filter

Set the command partition of the page by PixCode Agent Source management user-defined slash command.

## Source

- `pixcodeAgent`: user command directory as `~/.pixcode/commands`, the item command directory is as `<workspace>/.pixcode/commands`. Relocation service level retained. `claudeCli`,`opencodeCli`,`geminiCli` Descriptor, which is used to read the old directory in a visible way and to test the old file format, but UI is no longer exposed to these sources. Unpaved `agentSource` , all reading and writing will go by default `pixcodeAgent`.

## File Format

- `pixcodeAgent` Use the Markdown command file to support the frontmatter `description` and `argument-hint`.
- Old `claudeCli`,`opencodeCli`,`geminiCli` The format is only visible and compatible and is not used as an entry to the product.

## Service Compact

`ICommandsService` It's... `list`,`writeCommandFile`,`updateCommandFile`,`deleteCommandFile` and `getPrimaryUserCommandsDirectory` Support options `agentSource`. Use default when not passed `pixcodeAgent`,`list` Only return without transmission PixCode Agent Command.

`UserCommand.id` Include source, domain and command name, such as:

- `pixcodeAgent:global:/review`

This way you can keep a distinction from history ID while the new UI is only around PixCode Agent Command to work.
