# 08 · Skills and Custom Commands

Skills are task descriptions that are loaded on demand; they do not automatically increase operating system permissions. The commands in the skill are still subject to the current tools, permissions, and running environment.

## Write a skill

Create `.agents/skills/greet/SKILL.md` in the project:

```markdown
---
name: greet
description: Used when the user asks for greetings, greetings in one sentence.
---

Please greet the user with a sentence and add READY at the end.
```

The current default discovery paths include `.pixcode/skills` and `.agents/skills` for users and projects. The Git workspace looks for the skills directory at the root of the work tree; sibling `.pixcode` takes precedence over `.agents`. Enabled plugins can also contribute skills. Duplicate names and metadata budgets will affect the final visible collection, use the checklist to check sources:

```sh
pixcode skills list --cwd /absolute/path/to/project --json
pixcode commands list --cwd /absolute/path/to/project --json
```

`skills.roots` can add skill root directories. `features.skill`, `skills.enabled`, plug-in enablement status and individual overrides in the run configuration will all affect the results. Use the new process to verify after modification; do not regard the presence of SKILL.md on the disk as being loaded.

## Calling and custom commands

Ordinary prompts can describe tasks and allow the model to be used according to skill descriptions; the explicit calling format and whether the command exists are subject to `commands list`, `skills list` and the help of the corresponding build. `commands/hello.md` in the plugin can define custom slash commands:

```markdown
---
description: short greeting
argument-hint: "[name]"
---

Please say hello to $ARGUMENTS.
```

After the plug-in is loaded, you can use `pixcode --prompt "/hello reader"`. Custom commands will be expanded into instructions to participate in model calls and should not be confused with the output of local return commands such as `/help`.

Batch tasks should have fixed skill versions and enablement lists. When an unskilled control group is needed, check the user directory, project directory, and plug-in contributions at the same time to avoid contaminating the development machine environment.
