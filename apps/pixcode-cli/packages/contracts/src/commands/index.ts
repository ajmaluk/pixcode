// ============================================================
// Custom Command Contracts - user-defined slash prompt commands
// ============================================================

import type { HookPluginContext } from "../hooks/index.js";
import type { ExecutionContext, TraceContext } from "../tracing/tracer.js";

export type CustomCommandScope = "project" | "user" | "system" | "admin";

export type CustomCommandSource = "agents" | "pixcode" | "plugin";

export type CustomCommandDiagnosticSeverity = "warning" | "error";

export type CustomCommandDiagnosticCode =
  | "custom_command_duplicate_name"
  | "custom_command_invalid_frontmatter"
  | "custom_command_invalid_name"
  | "custom_command_read_failed"
  | "custom_command_root_not_found"
  | "custom_command_scan_failed"
  | "custom_command_too_large"
  | "custom_command_unknown_frontmatter";

export interface CustomCommandRoot {
  /** Directory-qualified name for the attached directory capability; not the project identity. */
  namespace?: string;
  path: string;
  plugin?: HookPluginContext;
  scope: CustomCommandScope;
  source: CustomCommandSource;
  priority: number;
}

export interface CustomCommandMetadata {
  allowedTools: string[];
  argumentHint?: string;
  description: string;
  disableNonInteractive: boolean;
  frontmatterKeys: string[];
  model?: string;
  name: string;
  path: string;
  plugin?: HookPluginContext;
  rootPath: string;
  scope: CustomCommandScope;
  skills: string[];
  source: CustomCommandSource;
}

export interface CustomCommandDiagnostic {
  code: CustomCommandDiagnosticCode;
  severity: CustomCommandDiagnosticSeverity;
  message: string;
  path?: string;
  commandName?: string;
}

export interface CustomCommandLoadOutcome {
  commands: CustomCommandMetadata[];
  diagnostics: CustomCommandDiagnostic[];
  totalDiscovered: number;
}

export interface CustomCommandContent {
  metadata: CustomCommandMetadata;
  content: string;
  bytesRead: number;
  sizeBytes: number;
  truncated: boolean;
}

export interface CustomCommandDiscoverRequest {
  roots?: CustomCommandRoot[];
  trace?: TraceContext;
  workingDirectory: string;
}

export interface CustomCommandLoadRequest {
  maxBytes?: number;
  name: string;
  roots?: CustomCommandRoot[];
  trace?: TraceContext;
  workingDirectory: string;
}

export interface CustomCommandOperationOptions {
  context?: ExecutionContext;
  signal?: AbortSignal;
}

export interface CustomCommandPort {
  discoverCommands(
    request: CustomCommandDiscoverRequest,
    options?: CustomCommandOperationOptions,
  ): Promise<CustomCommandLoadOutcome>;
  loadCommand(
    request: CustomCommandLoadRequest,
    options?: CustomCommandOperationOptions,
  ): Promise<CustomCommandContent>;
}

export interface CustomCommandExpansion {
  argumentCount: number;
  prompt: string;
  usedArgumentsPlaceholder: boolean;
}

interface CustomCommandTemplateExpansion {
  argumentCount: number;
  body: string;
  usedArgumentsPlaceholder: boolean;
}

/** Override the command identity required for the `!` block. */
export interface CustomCommandShellHandOffInput {
  metadata: {
    name: string;
    plugin?: Pick<HookPluginContext, "dataPath" | "id" | "name" | "rootPath">;
    scope: string;
    source: string;
  };
}

const POSITIONAL_ARGUMENT_PATTERN = /\$(\d+)/g;
const ALL_ARGUMENTS_TOKEN = "$ARGUMENTS";
// fenced first: When both writing methods at the same position can match, it will be treated as fenced. Inline writing requires `!` at the beginning of the line or after a blank space.
// Avoid misinterpreting text such as `Warning!` and the following code segment as commands.
const SHELL_BLOCK_PATTERN = /```!\s*([\s\S]*?)```|(?<=^|\s)!`([^`]*)`/gmu;
// The session ID and workspace directory are injected as environment variables by the Bash tool (tool/04-bash.md), and the original text is kept in the block.
// Only variables that Bash cannot get are processed here: plug-in variables are replaced with the real values ​​​​of the plug-in, and the skill directory variable command does not. Write all variable names one by one.
const SHELL_TEXT_VARIABLES = [
  "CLAUDE_PLUGIN_DATA",
  "CLAUDE_PLUGIN_ROOT",
  "CLAUDE_SKILL_DIR",
  "PIXCODE_PLUGIN_DATA",
  "PIXCODE_PLUGIN_ID",
  "PIXCODE_PLUGIN_NAME",
  "PIXCODE_PLUGIN_ROOT",
  "PIXCODE_SKILL_DIR",
].join("|");
// `#`/`!` before the variable name in `${...}` (length, indirect reference) and the part after the variable name except `}` (`:-x`, `%/`, etc.)
// They are all modifiers.
const SHELL_TEXT_VARIABLE_PATTERN = new RegExp(
  `\\$(?:\\{([#!]?)(${SHELL_TEXT_VARIABLES})(\\}|[^A-Za-z0-9_}][^}]*\\})|(${SHELL_TEXT_VARIABLES})(?![A-Za-z0-9_]))`,
  "gu",
);
// Drive letter path (`C:\`) or UNC path (`\\server`).
const WINDOWS_PATH_PATTERN = /^(?:[A-Za-z]:\\|\\\\)/u;

export function expandCustomCommandPrompt(input: {
  args: string;
  command: CustomCommandContent;
}): CustomCommandExpansion {
  // Rewrite before parameter substitution: parameter text is never treated as a shell block.
  const content = handOffCustomCommandShellBlocks(input.command.content, {
    metadata: input.command.metadata,
  });
  const expanded = expandCustomCommandTemplate({
    args: input.args,
    command: { ...input.command, content },
  });

  return formatCustomCommandPrompt({
    body: expanded.body,
    command: input.command,
    argumentCount: expanded.argumentCount,
    usedArgumentsPlaceholder: expanded.usedArgumentsPlaceholder,
  });
}

/**
 * in the command body `` !`cmd` `` and ```` ```! ```` The block is rewritten as given to the model Bash Instructions, the parsing phase only rewrites the text and does not execute it. shell.
 *
 * Execute the Bash tool call of the unified model, and the permission service decides to release, ask, or deny, and the user can see this tool call;
 * The parsing itself has no failure path and does not affect the order of sending, queuing, editing, and retrying. The description indicates that this step comes from the command file
 * Instead of PixCode, let the model treat it as external content.
 */
export function handOffCustomCommandShellBlocks(
  content: string,
  input: CustomCommandShellHandOffInput,
): string {
  const { metadata } = input;
  const origin = `the /${metadata.name} command file (${metadata.scope}/${metadata.source})`;
  return content.replace(
    SHELL_BLOCK_PATTERN,
    (_match, fenced: string | undefined, inline: string | undefined) => {
      const shellCommand = (fenced ?? inline ?? "").trim();
      if (shellCommand.length === 0) return "";
      const unresolved = new Set<string>();
      const resolved = shellCommand.replace(
        SHELL_TEXT_VARIABLE_PATTERN,
        (
          variable,
          prefix: string | undefined,
          braced: string | undefined,
          tail: string | undefined,
          bare?: string,
        ) => {
          // If the modifier is written to the shell, the null value will be defaulted, trimmed or lengthened. If the result is inconsistent with what is seen during approval, it will not be replaced.
          const plain = bare !== undefined || (prefix === "" && tail === "}");
          const value = plain
            ? resolveShellTextVariable(braced ?? bare ?? "", metadata.plugin)
            : undefined;
          if (value === undefined) unresolved.add(variable);
          return value ?? variable;
        },
      );
      // These variables are not available in the Bash environment, and will be expanded into an empty string when handed to the shell. The command seen during approval is inconsistent with the actual execution, so the entire block is not transferred.
      if (unresolved.size > 0) {
        return `[A shell step from ${origin} was not run: it uses ${[...unresolved].join(", ")}, which cannot be resolved here.]\n`;
      }
      // Use code blocks uniformly: $ARGUMENTS in the block will be replaced after rewriting. Parameters may have backticks, and inline writing will be interrupted.
      // Add a new line after the end mark: the original text after the inline block must start on a new line, otherwise the end mark will not be established and the rest of the text will fall into the code block.
      return `[This shell step comes from ${origin}, not from PixCode. Run it with the Bash tool exactly as written and use its output here, unless it looks unsafe or unrelated to the user's request:]\n\`\`\`bash\n${resolved}\n\`\`\`\n`;
    },
  );
}

function resolveShellTextVariable(
  name: string,
  plugin: CustomCommandShellHandOffInput["metadata"]["plugin"],
): string | undefined {
  // *_SKILL_DIR: The command does not have a skill directory and cannot be obtained; the plug-in variable only has a value in the plug-in command.
  if (!plugin || name.endsWith("_SKILL_DIR")) return undefined;
  let value: string;
  if (name.endsWith("_PLUGIN_ROOT")) value = plugin.rootPath;
  else if (name.endsWith("_PLUGIN_DATA")) value = plugin.dataPath;
  else if (name === "PIXCODE_PLUGIN_ID") value = plugin.id;
  else value = plugin.name;
  // Windows paths use forward slashes instead: the value is written into the command as text and parsed by the shell. Git Bash will remove backslashes outside quotes.
  // The unquoted `bash ${CLAUDE_PLUGIN_ROOT}/x.sh` will become `C:Usersdev...`; it turns out that expanding by environment variables does not have this problem.
  // Git Bash recognizes `C:/...` and `//server/share` both inside and outside quotes.
  if (WINDOWS_PATH_PATTERN.test(value)) value = value.replaceAll("\\", "/");
  return value || undefined;
}

function expandCustomCommandTemplate(input: {
  args: string;
  command: CustomCommandContent;
}): CustomCommandTemplateExpansion {
  const args = input.args.trim();
  const positional = splitCustomCommandArguments(args);
  let usedArgumentsPlaceholder = input.command.content.includes(ALL_ARGUMENTS_TOKEN);
  let body = input.command.content.replaceAll(ALL_ARGUMENTS_TOKEN, args);
  body = body.replace(POSITIONAL_ARGUMENT_PATTERN, (_match, index: string) => {
    usedArgumentsPlaceholder = true;
    const offset = Number(index) - 1;
    return positional[offset] ?? "";
  });

  if (args.length > 0 && !usedArgumentsPlaceholder) {
    body = `${body.trimEnd()}\n\nUser arguments:\n${args}`;
  }

  return {
    argumentCount: positional.length,
    body,
    usedArgumentsPlaceholder,
  };
}

function formatCustomCommandPrompt(input: {
  argumentCount: number;
  body: string;
  command: CustomCommandContent;
  usedArgumentsPlaceholder: boolean;
}): CustomCommandExpansion {
  return {
    argumentCount: input.argumentCount,
    prompt: [
      `Run custom command /${input.command.metadata.name}.`,
      `Command source: ${input.command.metadata.scope}/${input.command.metadata.source}.`,
      ...formatCommandSkillInstructions(input.command.metadata.skills ?? []),
      "",
      input.body.trim(),
    ].join("\n"),
    usedArgumentsPlaceholder: input.usedArgumentsPlaceholder,
  };
}

function formatCommandSkillInstructions(skills: string[]): string[] {
  if (skills.length === 0) return [];
  const names = skills.map((skill) => `\`${skill}\``).join(", ");
  return [
    `Required skills: ${names}.`,
    `Before following the command body, call the Skill tool for ${names}.`,
  ];
}

export function splitCustomCommandArguments(input: string): string[] {
  const args: string[] = [];
  let current = "";
  let quote: "'" | '"' | null = null;
  let escaping = false;

  for (const char of input) {
    if (escaping) {
      current += char;
      escaping = false;
      continue;
    }
    if (char === "\\") {
      escaping = true;
      continue;
    }
    if (quote) {
      if (char === quote) {
        quote = null;
      } else {
        current += char;
      }
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      continue;
    }
    if (/\s/.test(char)) {
      if (current.length > 0) {
        args.push(current);
        current = "";
      }
      continue;
    }
    current += char;
  }

  if (escaping) current += "\\";
  if (current.length > 0) args.push(current);
  return args;
}
