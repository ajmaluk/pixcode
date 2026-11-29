import { BUILTIN_PIXCODE_SLASH_COMMAND_HELP_ENTRIES, type PixCodeSlashCommand } from "@pixcode/shared";
import { BUILTIN_WORKFLOW_COMMAND_NAME } from "../builtin-workflow-command.js";
import {
  listPixCodeCustomCommands,
  type ListPixCodeCustomCommandsOptions,
} from "../custom-commands.js";
import {
  APP_PROTOCOL_VISIBLE_BUILTIN_SLASH_COMMAND_NAMES,
  isReservedPixCodeSlashCommandName,
} from "../slash-command-surface.js";

export interface ListProtocolSlashCommandsOptions extends ListPixCodeCustomCommandsOptions {
  /**
   * Dynamic workflow gray gate (docs/dynamic-workflow/launch.md "Gray release"). **Only explicit false
   * Only removed** Built-in `workflow`: CLI's own directory assembly (TUI / caller not participating in grayscale) lacks this field,
   * Must remain as is. The protocol server always passes an explicit boolean from appRuntimePreferences.
   */
  dynamicWorkflowEnabled?: boolean;
}

export async function listProtocolSlashCommands(
  options: ListProtocolSlashCommandsOptions = {},
): Promise<PixCodeSlashCommand[]> {
  // Grayscale off: Composer's plus menu and `/` panel only read this directory, and when deleted, both entries disappear together (DWG-03).
  // `workflow` is a built-in command and a reserved name. User/plug-in custom commands with the same name will disappear together in the reserved filter below.
  // It will not leak back to the directory by using the identity of the custom command when the door is closed.
  const builtins = listAppProtocolBuiltinSlashCommands().filter(
    (command) =>
      options.dynamicWorkflowEnabled !== false || command.name !== BUILTIN_WORKFLOW_COMMAND_NAME,
  );
  let customCommands: Awaited<ReturnType<typeof listPixCodeCustomCommands>>["commands"] = [];
  try {
    const outcome = await listPixCodeCustomCommands(options);
    customCommands = outcome.commands;
  } catch {
    // Failure to discover custom commands should not block session snapshots; retain executable built-in protocol commands.
    customCommands = [];
  }

  return [
    ...builtins,
    ...customCommands
      .filter((command) => !command.disableNonInteractive)
      .filter((command) => !isReservedPixCodeSlashCommandName(command.name))
      .map((command) => ({
        description: command.description,
        inputHint: `/${command.name}${command.argumentHint ? ` ${command.argumentHint}` : ""}`,
        name: command.name,
        source: "custom" as const,
      })),
  ];
}

/** App `/` panels are displayed in the order of this directory; the order of built-in sections is determined by APP_PROTOCOL_VISIBLE_BUILTIN_SLASH_COMMAND_NAMES. */
function listAppProtocolBuiltinSlashCommands(): PixCodeSlashCommand[] {
  const sharedBuiltins = APP_PROTOCOL_VISIBLE_BUILTIN_SLASH_COMMAND_NAMES.flatMap((name) => {
    const command = BUILTIN_PIXCODE_SLASH_COMMAND_HELP_ENTRIES.find((entry) => entry.name === name);
    if (!command) return [];
    return [
      {
        description: command.summary,
        inputHint: command.usage,
        name: command.name,
        source: "builtin" as const,
      },
    ];
  });
  return sharedBuiltins;
}
