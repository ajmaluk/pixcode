import { mkdtempSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createConfig, createConfigWithPluginMigrations } from "../src/config/index.js";
import {
  buildWorkspaceHookBundleSnapshot,
  identifyWorkspaceHookScriptPath,
  readWorkspaceHookProjectSources,
  readWorkspaceHookScriptState,
  readWorkspaceHookScriptStates,
  resolveWorkspaceHookRuntimeRoot,
  type WorkspaceHookDefinition,
} from "@pixcode/shared/workspace-hook-discovery";

/**
 * D24 (ZP-20261110-06): Trust binds direct entry script content.
 * Before the repair, the declaration digest did not contain script content. The old Trust would continue to work when the declaration remained unchanged and only the script was replaced.
 */

const roots: string[] = [];

function makeRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "pixcode-hook-script-entry-"));
  roots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { force: true, recursive: true })));
});

async function writeHooks(workspace: string, hooks: WorkspaceHookDefinition[]): Promise<void> {
  await mkdir(join(workspace, ".git"), { recursive: true });
  await mkdir(join(workspace, ".pixcode"), { recursive: true });
  await writeFile(
    join(workspace, ".pixcode", "config.json"),
    JSON.stringify({ hooks: { enabled: true, events: { SessionStart: [{ hooks }] } } }),
    "utf8",
  );
}

async function snapshotOf(workspace: string) {
  const { sources } = await readWorkspaceHookProjectSources({ workingDirectory: workspace });
  const scriptStates = await readWorkspaceHookScriptStates({ workspacePath: workspace, sources });
  return buildWorkspaceHookBundleSnapshot({
    workspaceIdentity: workspace,
    workspacePath: workspace,
    sources,
    runtimeRoot: resolveWorkspaceHookRuntimeRoot([...sources.map((source) => source.hooks)]),
    scriptStates,
  })!;
}

describe("identifyWorkspaceHookScriptPath", () => {
  // The recognition result depends on the platform (command is not recognized on Windows): Here, the assertion is fixed according to POSIX, and the Windows use case passes "win32" separately.
  // The same assertion is guaranteed to be true on Windows CI.
  const command = (value: string, shell?: true | string) =>
    identifyWorkspaceHookScriptPath(
      {
        type: "command",
        command: value,
        ...(shell === undefined ? {} : { shell }),
      },
      "linux",
    );
  const processHook = (value: string, args?: string[]) =>
    identifyWorkspaceHookScriptPath(
      { type: "process", command: value, ...(args ? { args } : {}) },
      "linux",
    );

  it.each([
    ["./scripts/x.sh", "scripts/x.sh"],
    ["scripts/x.sh --log=out.log", "scripts/x.sh"],
    ["bash .pixcode/hook.sh", ".pixcode/hook.sh"],
    ["bash hook.sh", "hook.sh"],
    ["node .pixcode/audit.mjs --log=.pixcode/audit.log", ".pixcode/audit.mjs"],
    ["python3 tools/check.py arg", "tools/check.py"],
    ['"$CLAUDE_PROJECT_DIR"/hooks/x.sh', "hooks/x.sh"],
    ['bash "$PIXCODE_PROJECT_DIR"/x.sh', "x.sh"],
  ])("command %s → %s", (value, expected) => {
    expect(command(value)).toBe(expected);
    expect(command(value, true)).toBe(expected);
  });

  it.each([
    "echo hello",
    "x.sh",
    "true",
    "cd scripts && ./x.sh",
    "./x.sh | tee out.log",
    "./x.sh > out.log",
    "bash -c ./x.sh",
    "node --experimental-strip-types x.ts",
    "python -m tool",
    "npx some-tool",
    "npm run hook",
    "'./x.sh'",
    "./x.sh $(date)",
    "/abs/x.sh",
    "../x.sh",
    "bash ../x.sh",
    "./a/../x.sh",
    "${PIXCODE_PROJECT_DIR}/../x.sh",
    "/bin/bash x.sh",
    "bash",
    "~/x.sh",
    ".\\x.ps1",
  ])("command %s is not recognized", (value) => {
    expect(command(value)).toBeUndefined();
  });

  // CR SG-01: Newline is the shell's command separator. It was swallowed during whitespace segmentation, and multi-line commands were mistakenly recognized as only binding the first line of script.
  it.each(["bash good.sh\nnode other.js", "bash good.sh\r\nnode other.js", "./good.sh\n"])(
    "multiline command %j is not recognized",
    (value) => {
      expect(command(value)).toBeUndefined();
    },
  );

  // Round 2 CR-01: Splitting by \s will swallow non-ASCII whitespace, the shell will not split words according to them, and the files bound and executed will be different;
  // % will be expanded by cmd.exe. Round 2 SG-01: Paths containing : are drive letter relative or alternate data streams on Windows.
  it.each([
    "bash .pixcode/check.sh\u00a0run",
    "./.pixcode/check.sh\u00a0",
    "bash\u3000good.sh",
    "bash good.sh\varg",
    "bash good.sh\farg",
    "node .pixcode/%OS%.js",
    "node C:hook.js",
    "node sub/x:y.js",
  ])("%j is not recognized", (value) => {
    expect(command(value)).toBeUndefined();
  });

  // The third round of CR-01: The first token may be the assignment prefix of the shell; cmd.exe uses the unquoted , = as the delimiter and removes the leading @.
  // These writing methods used to treat the assignment or the entire string as the script path, the bound file was not the actually executed file, or the legal Hook was misjudged as missing.
  it.each([
    "ENV=decoy/ok bash .pixcode/h.sh",
    "PYTHONPATH=tools/lib python3 tools/check.py",
    "node,.pixcode/h.js",
    "python=.pixcode/h.py",
    "@scripts/hook.cmd",
    "bash @scripts/h.sh",
    "bash a,b/h.sh",
  ])("The assignment prefix and cmd.exe separated writing method %j is not recognized", (value) => {
    expect(command(value)).toBeUndefined();
  });

  it("--flag=value in the parameter does not affect recognition", () => {
    expect(command("scripts/x.sh --log=out/a.log")).toBe("scripts/x.sh");
  });

  // The fourth round of CR-01: On Windows, the command is executed by cmd.exe, which uses / as a switch. First, find node.cmd and other programs with the same name in cwd.
  // Character rules are no longer used to approximate cmd.exe: the command type on Windows does not recognize the entry, returning to declaration-level trust (spec §12.9).
  it.each(["scripts/x.sh", "./x.sh", "node .pixcode/h.js", "bash .pixcode/hook.sh"])(
    "command %j on Windows is not recognized",
    (value) => {
      expect(
        identifyWorkspaceHookScriptPath({ type: "command", command: value }, "win32"),
      ).toBeUndefined();
    },
  );

  it("On Windows, the process interpreter writing method and direct execution with extension are still recognized; direct execution without extension is not recognized.", () => {
    const win = (command: string, args?: string[]) =>
      identifyWorkspaceHookScriptPath(
        { type: "process", command, ...(args ? { args } : {}) },
        "win32",
      );
    expect(win("node", [".pixcode/h.js"])).toBe(".pixcode/h.js");
    expect(win("./tools/check.exe")).toBe("tools/check.exe");
    // When there is no extension, Windows will press PATHEXT to add .cmd/.exe, and the bound file will not be executed.
    expect(win("./tools/check")).toBeUndefined();
  });

  it.each(["bash +x/h.sh", "./a+b.sh", "bash a@b/h.sh"])(
    "script token %j outside [A-Za-z0-9_./-] is not recognized",
    (value) => {
      expect(command(value)).toBeUndefined();
    },
  );

  // The fifth round of SG-01: Unquoted directory variables in command will be split by the shell according to the spaces in cwd; ${VAR} will be replaced by text first,
  // The " $ backticks in cwd will still be interpreted by the shell. Only the "$VAR"/ notation expanded by the shell within quotes remains.
  // Items to be confirmed in the fifth round: The pathless name after the interpreter may be a subcommand (node ​​inspect x.js loads x.js) and must have an extension.
  it.each([
    "${PIXCODE_PROJECT_DIR}/x.sh",
    "$PIXCODE_PROJECT_DIR/x.sh",
    'bash "${PIXCODE_PROJECT_DIR}"/x.sh',
    "bash $CLAUDE_PROJECT_DIR/x.sh",
    "bash hook",
    "node inspect payload.js",
  ])("command %j is not recognized", (value) => {
    expect(command(value)).toBeUndefined();
  });

  it("The pathless name after the process interpreter must have an extension.", () => {
    expect(processHook("node", ["inspect", "payload.js"])).toBeUndefined();
    expect(processHook("bash", ["hook"])).toBeUndefined();
    expect(processHook("node", ["hook.mjs"])).toBe("hook.mjs");
  });

  it("tab-separated commands are still recognized", () => {
    expect(command("bash\tgood.sh\targ")).toBe("good.sh");
  });

  it.each([
    ["node", ["C:hook.js"]],
    ["C:hook.js", []],
  ] as const)("process %s %j containing a colon is not recognized", (file, args) => {
    expect(processHook(file, [...args])).toBeUndefined();
  });

  it("Custom shell string not recognized", () => {
    expect(command("./x.sh", "/bin/zsh")).toBeUndefined();
  });

  it.each([
    [["node", [".pixcode/audit.mjs", "--log=.pixcode/audit.log"]], ".pixcode/audit.mjs"],
    [["./scripts/x.sh", ["a b"]], "scripts/x.sh"],
    [["${PIXCODE_PROJECT_DIR}/x.sh", []], "x.sh"],
    [["bash", ["${CLAUDE_PROJECT_DIR}/x.sh"]], "x.sh"],
  ] as const)("process %j → %s", ([file, args], expected) => {
    expect(processHook(file, [...args])).toBe(expected);
  });

  it.each([
    ["node", ["--inspect", "x.js"]],
    ["node", []],
    ["git", ["status"]],
    ["x.sh", []],
    ["/usr/bin/x", []],
    ["node", ["../x.js"]],
    ["node", ["${CLAUDE_PLUGIN_ROOT}/x.js"]],
  ] as const)("process %s %j is not recognized", (file, args) => {
    expect(processHook(file, [...args])).toBeUndefined();
  });
});

describe("readWorkspaceHookScriptState", () => {
  it("Ordinary file record sha256, non-existence is recorded as missing, directory is recorded as unverifiable", async () => {
    const workspace = makeRoot();
    await writeFile(join(workspace, "x.sh"), "echo one\n", "utf8");
    await mkdir(join(workspace, "dir"));

    const file = await readWorkspaceHookScriptState(workspace, "x.sh");
    expect(file).toEqual({ kind: "file", sha256: expect.stringMatching(/^[a-f0-9]{64}$/u) });
    expect(await readWorkspaceHookScriptState(workspace, "nope.sh")).toEqual({ kind: "missing" });
    expect(await readWorkspaceHookScriptState(workspace, "x.sh/child")).toEqual({
      kind: "missing",
    });
    expect(await readWorkspaceHookScriptState(workspace, "dir")).toEqual({ kind: "unverifiable" });

    const aborted = new AbortController();
    aborted.abort();
    expect(await readWorkspaceHookScriptState(workspace, "x.sh", aborted.signal)).toEqual({
      kind: "unverifiable",
    });
  });
});

describe("workspace hook snapshot binding entry script (D24)", () => {
  it("The declaration digest changes when only the script content is changed; it remains unchanged when only the data file is changed.", async () => {
    const workspace = makeRoot();
    await writeHooks(workspace, [
      // The process writing method binds the entry on all platforms, and the same is true on Windows CI.
      { type: "process", command: "bash", args: [".pixcode/hook.sh", "--log=.pixcode/hook.log"] },
    ]);
    await writeFile(join(workspace, ".pixcode", "hook.sh"), "echo one\n", "utf8");
    await writeFile(join(workspace, ".pixcode", "hook.log"), "a\n", "utf8");

    const before = await snapshotOf(workspace);
    expect(before.hooks[0]?.scriptEntry).toEqual({
      path: ".pixcode/hook.sh",
      state: { kind: "file", sha256: expect.any(String) },
    });

    await writeFile(join(workspace, ".pixcode", "hook.log"), "a\nb\n", "utf8");
    const dataChanged = await snapshotOf(workspace);
    expect(dataChanged.hooks[0]?.hookDeclarationDigest).toBe(before.hooks[0]?.hookDeclarationDigest);

    await writeFile(join(workspace, ".pixcode", "hook.sh"), "echo two\n", "utf8");
    const scriptChanged = await snapshotOf(workspace);
    expect(scriptChanged.hooks[0]?.hookDeclarationDigest).not.toBe(
      before.hooks[0]?.hookDeclarationDigest,
    );
  });

  it("The declaration of the unrecognized entry does not have a scriptEntry, and the digest is the same as when the script is not read.", async () => {
    const workspace = makeRoot();
    await writeHooks(workspace, [{ type: "command", command: "cd .pixcode && ./hook.sh" }]);
    const { sources } = await readWorkspaceHookProjectSources({ workingDirectory: workspace });
    const runtimeRoot = resolveWorkspaceHookRuntimeRoot([...sources.map((s) => s.hooks)]);
    const withStates = await snapshotOf(workspace);
    const withoutStates = buildWorkspaceHookBundleSnapshot({
      workspaceIdentity: workspace,
      workspacePath: workspace,
      sources,
      runtimeRoot,
    })!;
    expect(withStates.hooks[0]?.scriptEntry).toBeUndefined();
    expect(withStates.hooks[0]?.hookDeclarationDigest).toBe(
      withoutStates.hooks[0]?.hookDeclarationDigest,
    );
  });

  it("If the entry does not exist, it is recorded as missing; the digest changes after the file appears.", async () => {
    const workspace = makeRoot();
    await writeHooks(workspace, [{ type: "process", command: "sh", args: ["scripts/x.sh"] }]);
    const missing = await snapshotOf(workspace);
    expect(missing.hooks[0]?.scriptEntry).toEqual({
      path: "scripts/x.sh",
      state: { kind: "missing" },
    });

    await mkdir(join(workspace, "scripts"));
    await writeFile(join(workspace, "scripts", "x.sh"), "echo hi\n", "utf8");
    const created = await snapshotOf(workspace);
    expect(created.hooks[0]?.scriptEntry?.state.kind).toBe("file");
    expect(created.hooks[0]?.hookDeclarationDigest).not.toBe(
      missing.hooks[0]?.hookDeclarationDigest,
    );
  });

  it("Entries that can identify the entry when scriptStates is not provided are marked as unverifiable and the old digest is not returned.", async () => {
    const workspace = makeRoot();
    await writeHooks(workspace, [{ type: "process", command: "sh", args: ["x.sh"] }]);
    await writeFile(join(workspace, "x.sh"), "echo hi\n", "utf8");
    const { sources } = await readWorkspaceHookProjectSources({ workingDirectory: workspace });
    const snapshot = buildWorkspaceHookBundleSnapshot({
      workspaceIdentity: workspace,
      workspacePath: workspace,
      sources,
      runtimeRoot: resolveWorkspaceHookRuntimeRoot([...sources.map((s) => s.hooks)]),
    })!;
    expect(snapshot.hooks[0]?.scriptEntry).toEqual({
      path: "x.sh",
      state: { kind: "unverifiable" },
    });
  });

  it("Runtime asynchronous entry and Settings formula get the same scriptEntry; synchronous createConfig is unverifiable", async () => {
    const home = makeRoot();
    const workspace = makeRoot();
    await writeHooks(workspace, [{ type: "process", command: "node", args: ["hook.mjs"] }]);
    await writeFile(join(workspace, "hook.mjs"), "console.log(1)\n", "utf8");
    const options = {
      workingDirectory: workspace,
      userConfigPath: join(home, ".pixcode", "cli", "config.json"),
      env: {},
    };

    const runtime = (await createConfigWithPluginMigrations(options)).sources.project
      .workspaceHookSnapshot!;
    const settings = await snapshotOf(workspace);
    expect(runtime.hooks[0]?.scriptEntry).toEqual(settings.hooks[0]?.scriptEntry);
    expect(runtime.hooks[0]?.scriptEntry?.state.kind).toBe("file");

    const sync = createConfig(options).sources.project.workspaceHookSnapshot!;
    expect(sync.hooks[0]?.scriptEntry?.state).toEqual({ kind: "unverifiable" });
  });
});
