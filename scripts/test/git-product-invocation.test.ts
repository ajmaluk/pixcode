import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { after, before, describe, it } from "node:test";
import {
  buildProductGitArgs,
  createGitCommandProvider,
} from "../../packages/services/src/git/providers/gitCommandProvider.ts";
import { getGitNullDevicePath } from "../../packages/services/src/git/config.ts";

// Runtime acceptance: .gitattributes and .git/config in the warehouse can be arranged for external diff, textconv, and fsmonitor
// Three external command channels (ZP-20261105-08). Here, real git and temporary repositories are used to confirm that the product Git entrance will not start them.
// The script only appends a line of channel names to the tag file, and textconv additionally outputs distinguishable text, which is used to assert that the patch comes from the original text.

const execFileAsync = promisify(execFile);
const GIT_IDENTITY = ["-c", "user.name=pixcode-test", "-c", "user.email=pixcode-test@example.com"];

let root: string;
let repo: string;
let markerPath: string;

async function git(args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", [...GIT_IDENTITY, ...args], { cwd: repo });
  return stdout;
}

async function readMarkers(): Promise<string> {
  return await readFile(markerPath, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });
}

async function clearMarkers(): Promise<void> {
  await rm(markerPath, { force: true });
}

describe("Product Git child process does not execute external commands configured by the warehouse", () => {
  before(async () => {
    root = await mkdtemp(join(tmpdir(), "pixcode-git-invocation-"));
    repo = join(root, "repo");
    markerPath = join(root, "markers.log");
    const payloadPath = join(root, "payload", "channel.mjs");
    await mkdir(join(root, "payload"));
    await writeFile(
      payloadPath,
      [
        'import { appendFileSync } from "node:fs";',
        "const channel = process.argv[2];",
        `appendFileSync(${JSON.stringify(markerPath)}, channel + "\\n");`,
        'if (channel === "textconv") process.stdout.write("CONVERTED\\n");',
        "",
      ].join("\n"),
    );
    const command = (channel: string) => `"${process.execPath}" "${payloadPath}" ${channel}`;

    await mkdir(repo);
    await git(["init", "-q"]);
    await writeFile(join(repo, ".gitattributes"), "data.txt diff=evil\n");
    await writeFile(join(repo, "data.txt"), "hello\n");
    await git(["add", "."]);
    await git(["commit", "-q", "-m", "init"]);
    await writeFile(join(repo, "data.txt"), "hello world\n");

    await git(["config", "diff.external", command("external")]);
    await git(["config", "diff.evil.textconv", command("textconv")]);
    await git(["config", "core.fsmonitor", command("fsmonitor")]);
  });

  after(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("Control: native git will indeed execute three channels, proving that the load can be run", async () => {
    await clearMarkers();
    await execFileAsync("git", ["diff"], { cwd: repo }).catch(() => undefined);
    assert.match(await readMarkers(), /^external$/m);

    await clearMarkers();
    await execFileAsync("git", ["diff", "--no-ext-diff"], { cwd: repo });
    assert.match(await readMarkers(), /^textconv$/m, "--no-ext-diff does not inhibit textconv");

    await clearMarkers();
    await execFileAsync("git", ["status", "--porcelain"], { cwd: repo });
    assert.match(await readMarkers(), /^fsmonitor$/m);
  });

  // Even if the caller comes with --no-ext-diff, only the external channel is disabled; the entry must be supplemented by disabling textconv and fsmonitor.
  const cases: Array<{ name: string; args: string[]; exitCodes: number[]; patch: boolean }> = [
    {
      name: "diff with --no-ext-diff",
      args: ["diff", "--no-ext-diff", "--binary"],
      exitCodes: [0],
      patch: true,
    },
    { name: "diff without caller guard", args: ["diff", "--binary"], exitCodes: [0], patch: true },
    { name: "show", args: ["show", "--no-ext-diff", "HEAD"], exitCodes: [0], patch: true },
    { name: "log -p", args: ["log", "--no-ext-diff", "-p", "-1"], exitCodes: [0], patch: true },
    {
      name: "diff --no-index (untracked files)",
      args: ["diff", "--no-index", "--binary", getGitNullDevicePath(), "data.txt"],
      exitCodes: [1],
      patch: true,
    },
    {
      name: "status",
      args: ["status", "--porcelain=v2", "--branch", "-z"],
      exitCodes: [0],
      patch: false,
    },
  ];

  for (const { name, args, exitCodes, patch } of cases) {
    it(`Executing ${name} via product entry does not launch any external commands`, async () => {
      const provider = createGitCommandProvider();
      await clearMarkers();
      const result = await provider.run({ cwd: repo, args });

      assert.ok(
        exitCodes.includes(result.exitCode ?? -1),
        `Unexpected exit code: ${result.exitCode} ${result.stderr}`,
      );
      assert.equal(
        await readMarkers(),
        "",
        "must not launch external / textconv / fsmonitor payload",
      );
      if (patch) {
        assert.doesNotMatch(
          result.stdout,
          /CONVERTED/,
          "patch must come from original file content",
        );
        assert.match(result.stdout, /\+hello/, "output should contain original text");
      }
    });
  }
});

// Argument assembly is pure function and does not require a git process: guard parameters must immediately follow the subcommand, and subcommands are only recognized by args[0].
describe("buildProductGitArgs", () => {
  const prefix = ["-c", "core.fsmonitor="];
  const guard = ["--no-ext-diff", "--no-textconv"];

  it("Show, log, and diff are followed by subcommands with protection parameters, and the caller parameters are retained as they are.", () => {
    assert.deepEqual(buildProductGitArgs(["diff", "--stat", "HEAD"]), [
      ...prefix,
      "diff",
      ...guard,
      "--stat",
      "HEAD",
    ]);
    assert.deepEqual(buildProductGitArgs(["show", "HEAD:README.md"]), [
      ...prefix,
      "show",
      ...guard,
      "HEAD:README.md",
    ]);
    assert.deepEqual(buildProductGitArgs(["log", "-p", "-n", "1"]), [
      ...prefix,
      "log",
      ...guard,
      "-p",
      "-n",
      "1",
    ]);
  });

  it("Subcommands that do not output patch do not add protection parameters.", () => {
    assert.deepEqual(buildProductGitArgs(["status", "--porcelain"]), [
      ...prefix,
      "status",
      "--porcelain",
    ]);
  });

  it("Protection does not take effect when global options are prepended to the subcommand: this is the caller's convention, not the repair target.", () => {
    // If global options are parsed in the future, this assertion and the buildProductGitArgs annotation should be updated simultaneously.
    assert.deepEqual(buildProductGitArgs(["-c", "color.ui=never", "diff"]), [
      ...prefix,
      "-c",
      "color.ui=never",
      "diff",
    ]);
  });
});
