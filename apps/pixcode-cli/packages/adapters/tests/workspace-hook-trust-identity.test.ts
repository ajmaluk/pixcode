// CLI adapter for Hook Trust identity (docs/specs/workspace-hook-trust.md D23).
// Verify with real git staging repository + managed worktree layout <dataBaseDir>/.pixcode/worktrees/<4hex>/<repo>:
// - The adapter and the shared resolver get the same Trust identity;
// - Runtime snapshot (createConfig) is normalized to the source warehouse path in the worktree, and bundleDigest is consistent with the source warehouse;
// - Forged reverse links are not inherited; the remote identity retains the host namespace and path to the execution directory (CR-01).
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { buildRemoteWorkspaceIdentity } from "@pixcode/shared";
import {
  createConfig,
  resolveWorkspaceHookTrustIdentityForWorkspace,
} from "../src/config/index.js";

const execFileAsync = promisify(execFile);
const roots: string[] = [];
const BUCKET = "3f2a";
const REPO = "repo";
const SSH = { kind: "ssh", host: "example.test", port: 22, username: "coder" } as const;
const SERVER = { kind: "server", serverId: "example-server", url: "https://example.com" } as const;

afterEach(async () => {
  await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

async function git(cwd: string, ...args: string[]): Promise<void> {
  await execFileAsync(
    "git",
    ["-c", "user.name=PixCode Test", "-c", "user.email=test@example.com", ...args],
    { cwd },
  );
}

/** The source warehouse submits a workspace Hook, and then creates a detached worktree according to the managed layout. */
async function managedWorktreeFixture() {
  // The macOS temporary directory /var is a soft link to /private/var; the resolver is determined by realpath, and the fixture also uses realpath.
  const root = await realpath(await mkdtemp(join(tmpdir(), "pixcode-hook-trust-identity-")));
  roots.push(root);
  const source = join(root, "projects", REPO);
  const dataBaseDir = join(root, "data");
  const worktree = join(dataBaseDir, ".pixcode", "worktrees", BUCKET, REPO);
  await mkdir(join(source, ".pixcode"), { recursive: true });
  await mkdir(join(source, "packages", "app"), { recursive: true });
  await writeFile(join(source, "packages", "app", "README.md"), "app\n");
  await writeFile(
    join(source, ".pixcode", "config.json"),
    JSON.stringify({
      hooks: {
        enabled: true,
        events: {
          SessionStart: [
            { matcher: "startup", hooks: [{ type: "command", command: "./start.sh" }] },
          ],
        },
      },
    }),
  );
  await git(source, "init", "-q");
  await git(source, "add", ".");
  await git(source, "commit", "-q", "-m", "init");
  await mkdir(join(dataBaseDir, ".pixcode", "worktrees", BUCKET), { recursive: true });
  await git(source, "worktree", "add", "-q", "--detach", worktree);
  return { dataBaseDir, env: { PIXCODE_DATA_BASE_DIR: dataBaseDir }, root, source, worktree };
}

describe("resolveWorkspaceHookTrustIdentityForWorkspace", () => {
  it("The managed worktree and its subdirectories are normalized to the corresponding paths in the source warehouse; the source warehouse and unmanaged directories maintain their own paths", async () => {
    const value = await managedWorktreeFixture();
    await expect(
      resolveWorkspaceHookTrustIdentityForWorkspace({
        workspacePath: value.worktree,
        env: value.env,
      }),
    ).resolves.toBe(value.source);
    await expect(
      resolveWorkspaceHookTrustIdentityForWorkspace({
        workspacePath: join(value.worktree, "packages", "app"),
        env: value.env,
      }),
    ).resolves.toBe(join(value.source, "packages", "app"));
    await expect(
      resolveWorkspaceHookTrustIdentityForWorkspace({
        workspacePath: value.source,
        env: value.env,
      }),
    ).resolves.toBe(value.source);
    // When PIXCODE_DATA_BASE_DIR points elsewhere, the same path is not under the managed root directory and is not inherited.
    await expect(
      resolveWorkspaceHookTrustIdentityForWorkspace({
        workspacePath: value.worktree,
        env: { PIXCODE_DATA_BASE_DIR: join(value.root, "other-data") },
      }),
    ).resolves.toBe(value.worktree);
  });

  it("When forging gitdir reverse links, they are not inherited and return to the worktree's own path.", async () => {
    const value = await managedWorktreeFixture();
    const adminDir = join(value.source, ".git", "worktrees", REPO);
    await writeFile(join(adminDir, "gitdir"), `${join(value.root, "elsewhere", ".git")}\n`);
    await expect(
      resolveWorkspaceHookTrustIdentityForWorkspace({
        workspacePath: value.worktree,
        env: value.env,
      }),
    ).resolves.toBe(value.worktree);
  });

  // SG-01: Use the shared constructor to generate the identity, and the Windows drive letter path will be normalized to /C:/..., consistent with parser.
  it("The remote identity with the same path is returned as is, without local resolution and worktree inheritance.", async () => {
    const value = await managedWorktreeFixture();
    const identity = buildRemoteWorkspaceIdentity(value.worktree, SSH);
    await expect(
      resolveWorkspaceHookTrustIdentityForWorkspace({
        workspacePath: value.worktree,
        workspaceIdentity: identity,
        env: value.env,
      }),
    ).resolves.toBe(identity);
  });

  // CR-01 regression: The remote identity with inconsistent paths has returned to the local bare path or the source warehouse path, which can hit the local authorization.
  it("The path is inconsistent or the remote identity containing .. retains the host namespace, and the path is the execution directory.", async () => {
    const value = await managedWorktreeFixture();
    const resolveWith = (workspaceIdentity: string) =>
      resolveWorkspaceHookTrustIdentityForWorkspace({
        workspacePath: value.worktree,
        workspaceIdentity,
        env: value.env,
      });
    const mismatchedSsh = await resolveWith(buildRemoteWorkspaceIdentity("/workspace/repo", SSH));
    const mismatchedServer = await resolveWith(
      buildRemoteWorkspaceIdentity("/workspace/repo", SERVER),
    );
    expect(mismatchedSsh).toBe(buildRemoteWorkspaceIdentity(value.worktree, SSH));
    expect(mismatchedServer).toBe(buildRemoteWorkspaceIdentity(value.worktree, SERVER));
    expect(mismatchedSsh).not.toBe(mismatchedServer);
    for (const identity of [mismatchedSsh, mismatchedServer]) {
      expect(identity).not.toBe(value.worktree);
      expect(identity).not.toBe(value.source);
    }

    // The shared constructor does not fold `..`, and you also get /C:/... paths starting with / on Windows, and the use case semantics are consistent across platforms.
    const dotted = buildRemoteWorkspaceIdentity(`${value.worktree}/../${REPO}`, SERVER);
    await expect(resolveWith(dotted)).resolves.toBe(
      buildRemoteWorkspaceIdentity(value.worktree, SERVER),
    );
  });

  // The third round of CR-01 regression: The identity with remote: prefix but failed to resolve once entered the local branch and hit the local or source warehouse authorization.
  it("Unresolvable remote: identity returned unchanged, without entering local and managed worktree branches", async () => {
    const value = await managedWorktreeFixture();
    for (const identity of [
      "remote:ssh:example.test:22:coder:relative",
      "remote:server:example-server:relative",
      "remote:unknown:/workspace/repo",
    ]) {
      for (const workspacePath of [value.source, value.worktree]) {
        await expect(
          resolveWorkspaceHookTrustIdentityForWorkspace({
            workspacePath,
            workspaceIdentity: identity,
            env: value.env,
          }),
        ).resolves.toBe(identity);
      }
    }
  });

  it("The identity generated by the Windows drive letter path using the shared constructor can resolve and retain the drive letter.", async () => {
    const windowsPath = "C:\\Users\\dev\\repo";
    const identity = buildRemoteWorkspaceIdentity(windowsPath, SSH);
    expect(identity).toBe("remote:ssh:example.test:22:coder:/C:/Users/dev/repo");
    await expect(
      resolveWorkspaceHookTrustIdentityForWorkspace({
        workspacePath: windowsPath,
        workspaceIdentity: identity,
      }),
    ).resolves.toBe(identity);
  });
});

describe("Trust identity of Runtime snapshot", () => {
  it("In worktree, snapshot identity is the source warehouse path, and bundleDigest is the same as the source warehouse.", async () => {
    const value = await managedWorktreeFixture();
    const build = async (workingDirectory: string) =>
      createConfig({
        env: value.env,
        skipUserConfig: true,
        workingDirectory,
        workspaceHookTrustIdentity: await resolveWorkspaceHookTrustIdentityForWorkspace({
          workspacePath: workingDirectory,
          env: value.env,
        }),
      }).sources.project.workspaceHookSnapshot;
    const inWorktree = await build(value.worktree);
    const inSource = await build(value.source);
    expect(inWorktree?.workspaceIdentity).toBe(value.source);
    expect(inSource?.workspaceIdentity).toBe(value.source);
    expect(inWorktree?.bundleDigest).toBe(inSource?.bundleDigest);
    expect(inWorktree?.hooks.map((hook) => hook.hookDeclarationDigest)).toEqual(
      inSource?.hooks.map((hook) => hook.hookDeclarationDigest),
    );
  });

  it("Same rule as shared resolver when no pre-resolved Trust identity is provided", async () => {
    const value = await managedWorktreeFixture();
    const snapshotIdentity = (workspaceIdentity?: string) =>
      createConfig({
        env: value.env,
        skipUserConfig: true,
        workingDirectory: value.worktree,
        workspaceIdentity,
      }).sources.project.workspaceHookSnapshot?.workspaceIdentity;
    const remote = buildRemoteWorkspaceIdentity(value.worktree, SSH);
    expect(snapshotIdentity()).toBe(value.worktree);
    expect(snapshotIdentity(value.source)).toBe(value.worktree);
    expect(snapshotIdentity(buildRemoteWorkspaceIdentity("/workspace/repo", SSH))).toBe(remote);
    expect(snapshotIdentity(remote)).toBe(remote);
  });
});
