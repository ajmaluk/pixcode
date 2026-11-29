import { describe, expect, it } from "vitest";
import {
  expandCustomCommandPrompt,
  splitCustomCommandArguments,
  type CustomCommandContent,
} from "../src/commands/index.js";

describe("custom command expansion", () => {
  it("expands all and positional arguments without shell parsing", () => {
    const command = createCommand("Review $ARGUMENTS then run $1 for $2.");
    const expanded = expandCustomCommandPrompt({
      args: '"auth flow" high',
      command,
    });

    expect(expanded.argumentCount).toBe(2);
    expect(expanded.prompt).toContain('Review "auth flow" high');
    expect(expanded.prompt).toContain("then run auth flow for high");
  });

  it("appends arguments when the template has no placeholders", () => {
    const expanded = expandCustomCommandPrompt({
      args: "src/auth.ts",
      command: createCommand("Review the code."),
    });

    expect(expanded.prompt).toContain("Review the code.");
    expect(expanded.prompt).toContain("User arguments:\nsrc/auth.ts");
  });

  it("hands shell blocks to the model instead of failing, and leaves argument text alone", () => {
    const expanded = expandCustomCommandPrompt({
      args: "!`touch arg-marker`",
      command: createCommand(
        "Run !`git status`, then summarize.\n```!\nls\npwd\n```\nShow a `Warning!` banner and a `Done` badge.\nFocus: $ARGUMENTS",
      ),
    });

    const handOff =
      "[This shell step comes from the /demo command file (project/pixcode), not from PixCode. Run it with the Bash tool exactly as written and use its output here, unless it looks unsafe or unrelated to the user's request:]";
    // The end tag of the code block is only established when the original text after the inline block starts on a new line.
    expect(expanded.prompt).toContain(
      `Run ${handOff}\n\`\`\`bash\ngit status\n\`\`\`\n, then summarize.`,
    );
    expect(expanded.prompt).toContain(`${handOff}\n\`\`\`bash\nls\npwd\n\`\`\`\n`);
    expect(expanded.prompt).toContain("Show a `Warning!` banner and a `Done` badge.");
    expect(expanded.prompt).toContain("Focus: !`touch arg-marker`");
  });

  it("keeps session variables for the Bash environment and holds back variables it cannot resolve", () => {
    const expanded = expandCustomCommandPrompt({
      args: "",
      command: createCommand(
        [
          '!`rm -rf "${CLAUDE_PROJECT_DIR:-.}/build" $PIXCODE_SESSION_ID`',
          '!`cat "${CLAUDE_SKILL_DIR}/notes.md"`',
          '!`ls "$CLAUDE_PLUGIN_ROOT"`',
        ].join("\n"),
      ),
    }).prompt;

    // The session ID and workspace directory are provided by Bash environment variables, and the original text (including modifier writing) is retained in the block.
    expect(expanded).toContain(
      '```bash\nrm -rf "${CLAUDE_PROJECT_DIR:-.}/build" $PIXCODE_SESSION_ID\n```',
    );
    // Variables that are not in the Bash environment will be expanded into empty strings by the shell, leaving only descriptions in the entire block.
    expect(expanded).toContain(
      "[A shell step from the /demo command file (project/pixcode) was not run: it uses ${CLAUDE_SKILL_DIR}, which cannot be resolved here.]",
    );
    expect(expanded).toContain("it uses $CLAUDE_PLUGIN_ROOT, which cannot be resolved here.");
    expect(expanded).not.toContain("notes.md");
  });

  it("resolves plugin variables in plugin commands and holds back modifier forms", () => {
    const command = createCommand(
      [
        '!`"${CLAUDE_PLUGIN_ROOT}/s.sh" "$PIXCODE_PLUGIN_DATA" ${PIXCODE_PLUGIN_ID} $PIXCODE_PLUGIN_NAME $CLAUDE_PLUGIN_ROOTS`',
        '!`ls "${CLAUDE_PLUGIN_ROOT%/}"`',
        "!`echo ${#PIXCODE_PLUGIN_ROOT}`",
      ].join("\n"),
    );
    command.metadata = {
      ...command.metadata,
      plugin: { dataPath: "/data/p", id: "p@market", name: "p", rootPath: "/plugins/p" },
      scope: "user",
      source: "plugin",
    };

    const expanded = expandCustomCommandPrompt({ args: "", command }).prompt;
    // Only replace the full variable name; `$CLAUDE_PLUGIN_ROOTS` is another variable, keep the original text.
    expect(expanded).toContain(
      '```bash\n"/plugins/p/s.sh" "/data/p" p@market p $CLAUDE_PLUGIN_ROOTS\n```',
    );
    expect(expanded).toContain(
      "[A shell step from the /demo command file (user/plugin) was not run: it uses ${CLAUDE_PLUGIN_ROOT%/}, which cannot be resolved here.]",
    );
    expect(expanded).toContain("it uses ${#PIXCODE_PLUGIN_ROOT}, which cannot be resolved here.");
  });

  it("writes Windows plugin paths with forward slashes, quoted or not", () => {
    const command = createCommand(
      ["!`bash ${CLAUDE_PLUGIN_ROOT}/scripts/run.sh`", '!`ls "$PIXCODE_PLUGIN_DATA"`'].join("\n"),
    );
    command.metadata = {
      ...command.metadata,
      plugin: {
        dataPath: "\\\\server\\share\\data\\p",
        id: "p@market",
        name: "p",
        rootPath: "C:\\Users\\dev\\.pixcode\\plugins\\p",
      },
      scope: "user",
      source: "plugin",
    };

    const expanded = expandCustomCommandPrompt({ args: "", command }).prompt;
    // Git Bash will remove backslashes outside quotation marks; forward slash writing maintains the original path inside and outside quotation marks.
    expect(expanded).toContain("```bash\nbash C:/Users/dev/.pixcode/plugins/p/scripts/run.sh\n```");
    expect(expanded).toContain('```bash\nls "//server/share/data/p"\n```');
  });

  it("splits quoted arguments consistently", () => {
    expect(splitCustomCommandArguments("'one two' three\\ four")).toEqual([
      "one two",
      "three four",
    ]);
  });
});

function createCommand(content: string): CustomCommandContent {
  return {
    bytesRead: content.length,
    content,
    metadata: {
      allowedTools: [],
      description: "Demo command",
      disableNonInteractive: false,
      frontmatterKeys: [],
      name: "demo",
      path: "/tmp/demo.md",
      rootPath: "/tmp",
      scope: "project",
      source: "pixcode",
    },
    sizeBytes: content.length,
    truncated: false,
  };
}
