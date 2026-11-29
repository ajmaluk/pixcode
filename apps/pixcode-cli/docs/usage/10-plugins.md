# 10 · Plugins

Plugins are used to distribute extensions such as skills, custom commands, Hooks, and MCPs. The CLI supports installation and market management and is no longer limited to local directories. The number, version and default enabled status of plug-ins will change, please refer to the list.

## Common commands

```sh
pixcode plugins list --json
pixcode plugins list --available --json
pixcode plugins marketplace list --json
pixcode plugins marketplace add /absolute/path/to/marketplace
pixcode plugins install example-plugin@example-market --scope user
pixcode plugins enable example-plugin@example-market
pixcode plugins disable example-plugin@example-market
pixcode plugins update example-plugin@example-market
pixcode plugins uninstall example-plugin@example-market --keep-data
pixcode plugins marketplace update example-market
pixcode plugins marketplace remove example-market
```

The sample marketplace and plugin must exist first. `--scope` supports `user` and `project`; specify the corresponding working directory when modifying the project enablement configuration. Installing, enabling, updating, and uninstalling are different operations. Once completed, review the inventory and verify with the new process.

`plugins list` can trigger built-in plugin preparation independently without first running a model session. Global shutdown of plugins, lack of resources, or failure to prepare may also result in an empty list; look at diagnostics first, do not use paid prompts as an initialization step.

## Local plugin

```text
example-plugin/
  .pixcode-plugin/plugin.json
  skills/greet/SKILL.md
  commands/hello.md
```

Manifest example:

```json
{
  "name": "example-plugin",
  "version": "0.1.0",
  "description": "Example skills and commands",
  "skills": "skills",
  "commands": "commands"
}
```

For skills and command content, see [Skills](08-skills.md). Run the configuration to enable local directories:

```json
{
  "plugins": {
    "enabled": true,
    "dirs": ["/absolute/path/to/example-plugin"]
  }
}
```

verify:

```sh
pixcode plugins validate /absolute/path/to/example-plugin --json
pixcode plugins list --json
pixcode skills list --json
pixcode commands list --json
```

Plug-ins can carry local executable content. Review its Hooks, MCP commands, dependencies and data access scope before installation. validate only checks the structure and diagnostics, it does not prove that the plug-in is safe or that all functions are available. Fields in the compatible manifest also do not necessarily have runtime implementations; the diagnostics loaded prevail.

## Data and Reproduction

The default directory is `~/.pixcode/cli/plugins/`: market index, installation records, version content in `cache/`, and persistent data in `data/` are managed separately. The enabled state is also saved in the running configuration. Copying the cache alone does not restore the installation and enabled state completely.

When the plug-in needs to be permanently written, use the plug-in data directory and do not change the plug-in code directory. Before uninstalling, confirm whether to retain data, experiment with fixed versions in batches, and archive non-sensitive lists. Do not automatically update markets or plugins in comparison experiments.
