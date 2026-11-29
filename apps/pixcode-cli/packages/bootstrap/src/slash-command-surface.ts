import { BUILTIN_PIXCODE_SLASH_COMMAND_HELP_ENTRIES } from "@pixcode/shared";

/**
 * App `/` panels and plus menus are displayed in this order (the UI does not maintain a sorting whitelist). `workflow` follows `goal`: both
 * The entrance to "Open a piece of work" (docs/ui/chat-composer-action-menu.md "Workflow Entrance"); it is subject to the grayscale gate.
 * Culled at assembly time by pixcode-protocol/slash-commands.ts.
 */
export const APP_PROTOCOL_VISIBLE_BUILTIN_SLASH_COMMAND_NAMES = [
  "goal",
  "workflow",
  "compact",
  "init",
] as const;

// Plan is provided by the Composer local operation, and the name is reserved in case a custom command takes over the entry.
const EXTRA_RESERVED_SLASH_COMMAND_NAMES = ["compress", "plan"] as const;

const RESERVED_SLASH_COMMAND_NAMES = new Set(
  BUILTIN_PIXCODE_SLASH_COMMAND_HELP_ENTRIES.flatMap((entry) => [
    entry.name,
    ...(entry.aliases ?? []),
  ]).concat([...EXTRA_RESERVED_SLASH_COMMAND_NAMES]),
);

export function normalizePixCodeSlashCommandName(name: string): string {
  return name.trim().replace(/^\/+/, "").toLowerCase();
}

export function isReservedPixCodeSlashCommandName(name: string): boolean {
  return RESERVED_SLASH_COMMAND_NAMES.has(normalizePixCodeSlashCommandName(name));
}
