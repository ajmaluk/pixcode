import { expandCustomCommandPrompt } from "@pixcode/contracts";
import { loadPixCodeCustomCommand, type ListPixCodeCustomCommandsOptions } from "./custom-commands.js";
import { isReservedPixCodeSlashCommandName } from "./slash-command-surface.js";

const CUSTOM_COMMAND_NOT_FOUND_PATTERN = /not found/i;
const PROMPT_CUSTOM_COMMAND_PATTERN = /^\/([^\s]+)(?:\s+([\s\S]*))?$/;

export async function resolvePixCodeCustomCommandPrompt(
  input: string,
  options: ListPixCodeCustomCommandsOptions = {},
): Promise<string | undefined> {
  const invocation = parsePromptCustomCommandInvocation(input);
  // Reserved names (including built-in `workflow`) directly return undefined here, which is the same as "command does not exist": the built-in command is
  // Expand builtin-prompt-command.ts first. What is rejected here is the path to bypass the built-in semantics (or grayscale gate) by using a custom command with the same name.
  if (!invocation || isReservedPixCodeSlashCommandName(invocation.name)) {
    return undefined;
  }

  try {
    const command = await loadPixCodeCustomCommand({
      ...options,
      name: invocation.name,
    });
    // Parsing only rewrites the text: `!` block and hands it to the model for execution by the Bash tool, see handOffCustomCommandShellBlocks in contracts.
    return expandCustomCommandPrompt({
      args: invocation.args,
      command,
    }).prompt;
  } catch (error) {
    if (error instanceof Error && CUSTOM_COMMAND_NOT_FOUND_PATTERN.test(error.message)) {
      return undefined;
    }
    throw error;
  }
}

function parsePromptCustomCommandInvocation(input: string): { args: string; name: string } | null {
  const match = PROMPT_CUSTOM_COMMAND_PATTERN.exec(input.trim());
  if (!match?.[1]) {
    return null;
  }
  return {
    args: match[2]?.trim() ?? "",
    name: match[1].toLowerCase(),
  };
}
