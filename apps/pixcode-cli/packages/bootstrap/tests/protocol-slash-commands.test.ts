import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolvePixCodeBuiltinPromptCommand } from "../src/builtin-prompt-command.js";
import { resolvePixCodeCustomCommandPrompt } from "../src/custom-command-prompt.js";
import { listProtocolSlashCommands } from "../src/pixcode-protocol/slash-commands.js";

describe("protocol slash command surface", () => {
  it("returns app-supported builtins plus agent-discovered custom commands", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-protocol-slash-"));
    const workspace = join(tempRoot, "workspace");
    const home = join(tempRoot, "home");
    const projectCommands = join(workspace, ".pixcode", "commands");
    const userCommands = join(home, ".pixcode", "commands");

    try {
      await mkdir(projectCommands, { recursive: true });
      await mkdir(userCommands, { recursive: true });
      await writeCommand(projectCommands, "review", "Project review", "Project body.");
      await writeCommand(userCommands, "review", "User review", "User body.");
      await writeCommand(userCommands, "ship", "Ship changes", "Ship $ARGUMENTS.", [
        "argument-hint: [target]",
      ]);
      await writeCommand(userCommands, "model", "Reserved custom model", "Should be hidden.");
      await writeCommand(userCommands, "plan", "Reserved custom plan", "Should be hidden.");
      await writeCommand(userCommands, "offline", "Noninteractive disabled", "Hidden.", [
        "disable-noninteractive: true",
      ]);
      // Custom commands with the same name must not replace the built-in `/workflow` (reserved name): only the built-in line remains in the directory.
      await writeCommand(userCommands, "workflow", "Shadowing workflow", "Should be hidden.");

      // homeDirectory only isolates custom commands; the plug-in storage must also be isolated to avoid reading installed plug-ins on the local machine.
      const commands = await listProtocolSlashCommands({
        // This example only verifies user/project commands; official plugin commands are covered by plugin tests and do not rely on native built resources.
        pluginDiscovery: {
          discoverPlugins: async () => ({
            commandRoots: [],
            diagnostics: [],
            hooks: {},
            mcpServers: {},
            plugins: [],
            skillRoots: [],
          }),
        },
        env: { PIXCODE_ENV: "test", PIXCODE_STORAGE_DIR: join(tempRoot, "storage") },
        homeDirectory: home,
        skipUserConfig: true,
        workingDirectory: workspace,
      });

      expect(commands.map((command) => ({ name: command.name, source: command.source }))).toEqual([
        { name: "goal", source: "builtin" },
        // `/workflow` is the built-in prompt command compiled with the CLI (builtin-workflow-command.ts). App `/` panel
        // Presented in the order of this directory, the product requirements workflow follows the goal (docs/ui/chat-composer-action-menu.md
        // "Workflow Entry"), the order is determined by APP_PROTOCOL_VISIBLE_BUILTIN_SLASH_COMMAND_NAMES.
        { name: "workflow", source: "builtin" },
        { name: "compact", source: "builtin" },
        { name: "init", source: "builtin" },
        { name: "review", source: "custom" },
        { name: "ship", source: "custom" },
      ]);
      expect(commands.find((command) => command.name === "review")?.description).toBe(
        "User review",
      );
      expect(commands.find((command) => command.name === "ship")?.inputHint).toBe("/ship [target]");
      expect(commands.find((command) => command.name === "workflow")?.inputHint).toBe(
        "/workflow [what the workflow should accomplish]",
      );
    } finally {
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  it("expands prompt custom commands without taking over reserved builtins", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-custom-command-prompt-"));
    const workspace = join(tempRoot, "workspace");
    const home = join(tempRoot, "home");
    const userCommands = join(home, ".pixcode", "commands");

    try {
      await mkdir(workspace, { recursive: true });
      await mkdir(userCommands, { recursive: true });
      await writeCommand(userCommands, "review", "Review changes", "Review $ARGUMENTS.");
      await writeCommand(userCommands, "init", "Custom init", "Should not expand.");
      await writeCommand(userCommands, "model", "Reserved model", "Should not expand.");
      await writeCommand(userCommands, "plan", "Reserved Plan action", "Should not expand.");

      const options = {
        env: { PIXCODE_ENV: "test", PIXCODE_STORAGE_DIR: join(tempRoot, "storage") },
        homeDirectory: home,
        skipUserConfig: true,
        workingDirectory: workspace,
      };
      const prompt = await resolvePixCodeCustomCommandPrompt("/review src packages", options);

      expect(prompt).toContain("Run custom command /review.");
      expect(prompt).toContain("Command source: user/pixcode.");
      expect(prompt).toContain("Review src packages.");
      await expect(resolvePixCodeCustomCommandPrompt("/model glm-5", options)).resolves.toBe(
        undefined,
      );
      await expect(resolvePixCodeCustomCommandPrompt("/plan task", options)).resolves.toBe(undefined);
      expect(resolvePixCodeBuiltinPromptCommand("/plan task", { workingDirectory: workspace })).toBe(
        undefined,
      );
      await expect(resolvePixCodeCustomCommandPrompt("/init", options)).resolves.toBe(undefined);
      await expect(resolvePixCodeCustomCommandPrompt("please /review", options)).resolves.toBe(
        undefined,
      );
    } finally {
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  // DWG-03: `/workflow` must not be expanded when grayscale is off. The directory side has been shaved off, but the user can still type the command name by hand,
  // The two paths must give the same conclusion; at the same time, `workflow` is a reserved name, and custom command parsing will not expand it.
  // Commands with the same name from users or plug-ins can neither replace the built-in semantics nor bypass the grayscale gate.
  it("expands builtin /workflow through the builtin resolver only, gated by the feature flag", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-builtin-workflow-"));
    const workspace = join(tempRoot, "workspace");
    const home = join(tempRoot, "home");
    const userCommands = join(home, ".pixcode", "commands");
    try {
      await mkdir(workspace, { recursive: true });
      await mkdir(userCommands, { recursive: true });
      await writeCommand(userCommands, "workflow", "Shadowing workflow", "Should not expand.");
      const options = {
        env: { PIXCODE_ENV: "test", PIXCODE_STORAGE_DIR: join(tempRoot, "storage") },
        homeDirectory: home,
        skipUserConfig: true,
        workingDirectory: workspace,
      };

      const expanded = resolvePixCodeBuiltinPromptCommand("/workflow ship it", {
        dynamicWorkflowEnabled: true,
        workingDirectory: workspace,
      });
      expect(expanded).toContain("Required skills: `dynamic-workflows`.");
      expect(expanded).toContain("ship it");
      expect(expanded).not.toContain("Should not expand.");
      // Absence (TUI / headless) is equivalent to enabling; explicit false is required to disable.
      expect(
        resolvePixCodeBuiltinPromptCommand("/workflow ship it", { workingDirectory: workspace }),
      ).toContain("ship it");
      expect(
        resolvePixCodeBuiltinPromptCommand("/workflow ship it", {
          dynamicWorkflowEnabled: false,
          workingDirectory: workspace,
        }),
      ).toBe(undefined);
      await expect(resolvePixCodeCustomCommandPrompt("/workflow ship it", options)).resolves.toBe(
        undefined,
      );
    } finally {
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  it("expands builtin /init into the workspace AGENTS.md prompt", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-builtin-init-"));
    const workspace = join(tempRoot, "workspace");

    try {
      await mkdir(workspace, { recursive: true });
      const prompt = resolvePixCodeBuiltinPromptCommand("/init include pnpm scripts", {
        workingDirectory: workspace,
      });

      expect(prompt).toContain("built-in /init command");
      expect(prompt).toContain("AGENTS.md");
      expect(prompt).toContain(join(workspace, "AGENTS.md"));
      expect(prompt).toContain(join(workspace, ".pixcode", "AGENTS.md"));
      expect(prompt).toContain(join(workspace, ".agents", "AGENTS.md"));
      expect(prompt).toContain("they already have an instructions file");
      expect(prompt).not.toContain("Do not create CLAUDE.md or AGNENTS.md");
      expect(prompt).toContain("include pnpm scripts");
      expect(resolvePixCodeBuiltinPromptCommand("/review", { workingDirectory: workspace })).toBe(
        undefined,
      );
      expect(
        resolvePixCodeBuiltinPromptCommand("please /init", { workingDirectory: workspace }),
      ).toBe(undefined);
    } finally {
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  it("hands plugin shell blocks to the model with the plugin root resolved", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-plugin-command-shell-"));
    const workspace = join(tempRoot, "workspace");
    const pluginRoot = join(tempRoot, "ralph-loop");
    const commandsRoot = join(pluginRoot, "commands");
    const pluginDataRoot = join(tempRoot, "plugins");
    const configPath = join(tempRoot, "config.json");

    try {
      await mkdir(commandsRoot, { recursive: true });
      await mkdir(join(pluginRoot, ".claude-plugin"), { recursive: true });
      await writeFile(
        join(pluginRoot, ".claude-plugin", "plugin.json"),
        JSON.stringify({ name: "ralph-loop", version: "1.0.0" }),
      );
      await writeCommand(
        commandsRoot,
        "ralph-loop",
        "Start Ralph",
        [
          "Before",
          "```!",
          'echo "${CLAUDE_PLUGIN_ROOT}/scripts/setup-ralph-loop.sh" "$ARGUMENTS" "$CLAUDE_PROJECT_DIR"',
          "```",
          "After",
        ].join("\n"),
      );
      await writeFile(
        configPath,
        JSON.stringify({
          plugins: {
            dirs: [pluginRoot],
            enabled: true,
          },
          storage: {
            dir: pluginDataRoot,
          },
        }),
      );

      // The project configuration will strip plugins.dirs (the root directory of the plugin cannot be introduced into the workspace), and the test plugin can only be loaded through user configuration;
      // homeDirectory points to the temporary directory and does not read native user commands.
      const prompt = await resolvePixCodeCustomCommandPrompt("/ralph-loop build demo", {
        env: { PIXCODE_ENV: "test", PIXCODE_STORAGE_DIR: join(tempRoot, "storage") },
        homeDirectory: join(tempRoot, "home"),
        userConfigPath: configPath,
        workingDirectory: workspace,
      });

      expect(prompt).not.toContain("```!");
      expect(prompt).toContain(`the /ralph-loop command file (user/plugin), not from PixCode.`);
      // The command text comes with "/scripts/...", and the expected value cannot be combined with the platform delimiter using join(); the workspace variables are provided by the Bash environment and remain the original text.
      // Plug-in paths on Windows are rewritten with forward slashes, and expected values ​​are converted according to the same rules; POSIX paths are not affected.
      expect(prompt).toContain(
        `\`\`\`bash\necho "${pluginRoot.replaceAll("\\", "/")}/scripts/setup-ralph-loop.sh" "build demo" "$CLAUDE_PROJECT_DIR"\n\`\`\`\n`,
      );
    } finally {
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  it("hands session variables to Bash and reports missing skill context without execution", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-command-runtime-context-"));
    const home = join(tempRoot, "home");
    const commands = join(home, ".pixcode", "commands");
    try {
      await mkdir(commands, { recursive: true });
      for (const variable of ["CLAUDE_SESSION_ID", "CLAUDE_SKILL_DIR"]) {
        await writeCommand(commands, "runtime-context", "Runtime context", [
          "```!", `echo \"$${variable}\"`, "```",
        ].join("\n"));
        const prompt = await resolvePixCodeCustomCommandPrompt("/runtime-context", {
          env: { PIXCODE_ENV: "test", PIXCODE_STORAGE_DIR: join(tempRoot, "storage") },
          homeDirectory: home,
          skipUserConfig: true,
          workingDirectory: tempRoot,
        });
        if (variable === "CLAUDE_SESSION_ID") {
          expect(prompt).toContain(`echo \"$${variable}\"`);
          expect(prompt).toContain("```bash");
        } else {
          expect(prompt).toContain("was not run");
          expect(prompt).toContain("$CLAUDE_SKILL_DIR, which cannot be resolved here");
        }
        expect(prompt).not.toContain("```!");
      }
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});

async function writeCommand(
  directory: string,
  name: string,
  description: string,
  body: string,
  extraFrontmatter: string[] = [],
): Promise<void> {
  await writeFile(
    join(directory, `${name}.md`),
    ["---", `description: ${description}`, ...extraFrontmatter, "---", "", body].join("\n"),
  );
}
