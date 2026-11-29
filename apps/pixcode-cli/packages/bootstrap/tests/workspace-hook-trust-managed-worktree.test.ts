// CLI side Hook Trust identity access (docs/specs/workspace-hook-trust.md D23, docs/git/worktree.md §6.2).
// Real git temporary warehouse + PIXCODE_DATA_BASE_DIR temporary directory, press <dataBaseDir>/.pixcode/worktrees/<4hex>/<repo>
// The layout creates a managed worktree and verifies that the Trust CLI, protocol grant, and active session overloads all work against the Trust identity.
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InMemoryWorkspaceHookPolicyProvider } from "@pixcode/core";
import { buildRemoteWorkspaceIdentity } from "@pixcode/shared";
import {
  grantWorkspaceHookTrust,
  inspectWorkspaceHookTrust,
} from "../src/workspace-hook-trust-cli.js";
import { grantWorkspaceHookTrustForProtocol } from "../src/pixcode-protocol/workspace-hook-trust.js";
import { notifyWorkspaceHookTrustGrantSessions } from "../src/pixcode-protocol/server.js";

const execFileAsync = promisify(execFile);
const roots: string[] = [];
const BUCKET = "3f2a";
const REPO = "repo";

afterEach(async () => {
  vi.unstubAllEnvs();
  await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

async function git(cwd: string, ...args: string[]): Promise<void> {
  await execFileAsync(
    "git",
    ["-c", "user.name=PixCode Test", "-c", "user.email=test@example.com", ...args],
    { cwd },
  );
}

async function fixture() {
  // The resolver is determined by realpath; the macOS temporary directory is a soft link, and the fixture uses realpath.
  const root = await realpath(await mkdtemp(join(tmpdir(), "pixcode-hook-trust-worktree-")));
  roots.push(root);
  const source = join(root, "projects", REPO);
  const dataBaseDir = join(root, "data");
  const worktree = join(dataBaseDir, ".pixcode", "worktrees", BUCKET, REPO);
  const userConfigPath = join(root, "config.json");
  await writeFile(
    userConfigPath,
    JSON.stringify({
      storage: { dir: join(root, "user-data") },
      hooks: { enabled: true, events: {} },
    }),
  );
  await mkdir(join(source, ".pixcode"), { recursive: true });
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
  // The entry script must exist for authorization (D24); when submitted to the warehouse, the content in the worktree is the same, and the digest is also the same.
  await writeFile(join(source, "start.sh"), "echo start\n");
  await git(source, "init", "-q");
  await git(source, "add", ".");
  await git(source, "commit", "-q", "-m", "init");
  await mkdir(join(dataBaseDir, ".pixcode", "worktrees", BUCKET), { recursive: true });
  await git(source, "worktree", "add", "-q", "--detach", worktree);
  const env = { PIXCODE_DATA_BASE_DIR: dataBaseDir };
  return { dataBaseDir, env, root, source, userConfigPath, worktree };
}

async function trustSourceHook(value: Awaited<ReturnType<typeof fixture>>) {
  const pending = await inspectWorkspaceHookTrust({
    workspacePath: value.source,
    userConfigPath: value.userConfigPath,
    env: value.env,
  });
  const digest = pending.items[0]!.hookDeclarationDigest;
  await grantWorkspaceHookTrust({
    workspacePath: value.source,
    userConfigPath: value.userConfigPath,
    env: value.env,
    hookDeclarationDigests: [digest],
  });
  return digest;
}

describe("Workspace Hook Trust: The managed worktree inherits the source repository", () => {
  it("When the source warehouse already has a Trust record, the same statement in the worktree is directly trusted, and identity is the source warehouse path.", async () => {
    const value = await fixture();
    const digest = await trustSourceHook(value);

    const status = await inspectWorkspaceHookTrust({
      workspacePath: value.worktree,
      userConfigPath: value.userConfigPath,
      env: value.env,
    });
    expect(status.workspacePath).toBe(value.worktree);
    expect(status.workspaceIdentity).toBe(value.source);
    expect(status.reasonCode).toBe("workspace_hooks_trusted_persistent");
    expect(status.items).toEqual([
      expect.objectContaining({ hookDeclarationDigest: digest, trustState: "trusted_persistent" }),
    ]);
  });

  it("When forging a gitdir reverse link, it is not inherited, and the statement in the worktree returns to pending", async () => {
    const value = await fixture();
    await trustSourceHook(value);
    await writeFile(
      join(value.source, ".git", "worktrees", REPO, "gitdir"),
      `${join(value.root, "elsewhere", ".git")}\n`,
    );

    const status = await inspectWorkspaceHookTrust({
      workspacePath: value.worktree,
      userConfigPath: value.userConfigPath,
      env: value.env,
    });
    expect(status.workspaceIdentity).toBe(value.worktree);
    expect(status.reasonCode).toBe("workspace_hooks_pending_trust");
  });

  it("The remote identity with the same path is used as the Trust identity without local resolution.", async () => {
    const value = await fixture();
    const identity = buildRemoteWorkspaceIdentity(value.worktree, {
      kind: "ssh",
      host: "example.test",
      port: 22,
      username: "coder",
    });
    const status = await inspectWorkspaceHookTrust({
      workspacePath: value.worktree,
      workspaceIdentity: identity,
      userConfigPath: value.userConfigPath,
      env: value.env,
    });
    expect(status.workspaceIdentity).toBe(identity);
  });

  // CR-01 regression: The bare path in the independent store has been authorized; the remote identity with inconsistent paths has returned to the bare path and directly hit.
  it("The remote identity does not match the local bare path or the existing authorization of the source repository.", async () => {
    const value = await fixture();
    const digest = await trustSourceHook(value);
    const ssh = { kind: "ssh", host: "example.test", port: 22, username: "coder" } as const;
    const server = { kind: "server", serverId: "example-server", url: "https://example.com" } as const;
    const cases = [
      { workspacePath: value.source, identity: buildRemoteWorkspaceIdentity("/workspace/repo", ssh) },
      { workspacePath: value.source, identity: buildRemoteWorkspaceIdentity("/workspace/repo", server) },
      {
        workspacePath: value.source,
        identity: buildRemoteWorkspaceIdentity(`${value.source}/../${REPO}`, server),
      },
      { workspacePath: value.worktree, identity: buildRemoteWorkspaceIdentity("/workspace/repo", ssh) },
      { workspacePath: value.source, identity: buildRemoteWorkspaceIdentity(value.source, ssh) },
    ];
    const identities = new Set<string>();
    for (const { workspacePath, identity } of cases) {
      const status = await inspectWorkspaceHookTrust({
        workspacePath,
        workspaceIdentity: identity,
        userConfigPath: value.userConfigPath,
        env: value.env,
      });
      expect(status.workspaceIdentity).not.toBe(value.source);
      expect(status.workspaceIdentity).not.toBe(value.worktree);
      expect(status.items).toEqual([
        expect.objectContaining({ hookDeclarationDigest: digest, trustState: "pending_trust" }),
      ]);
      identities.add(status.workspaceIdentity);
    }
    // SSH and server do not share records; the same execution directory of the same host gets the same key.
    expect(identities).toEqual(
      new Set([
        buildRemoteWorkspaceIdentity(value.source, ssh),
        buildRemoteWorkspaceIdentity(value.source, server),
        buildRemoteWorkspaceIdentity(value.worktree, ssh),
      ]),
    );
  });

  it("Agreement grant evaluates the policy by Trust identity in the worktree and writes to the source warehouse record", async () => {
    const value = await fixture();
    vi.stubEnv("PIXCODE_DATA_BASE_DIR", value.dataBaseDir);
    const pending = await inspectWorkspaceHookTrust({
      workspacePath: value.worktree,
      userConfigPath: value.userConfigPath,
      env: value.env,
    });
    const policyProvider = new InMemoryWorkspaceHookPolicyProvider({
      mode: "user_decides",
      policyRevision: "test:user-decides:v1",
    });
    const getPolicy = vi.spyOn(policyProvider, "getPolicy");
    const grant = vi.fn((input: Parameters<typeof grantWorkspaceHookTrust>[0]) =>
      grantWorkspaceHookTrust({ ...input, userConfigPath: value.userConfigPath }),
    );

    await expect(
      grantWorkspaceHookTrustForProtocol(
        {
          workspace: { workspacePath: value.worktree, workspaceKey: value.worktree },
          bundleDigest: pending.bundleDigest!,
          hookDeclarationDigest: pending.items[0]!.hookDeclarationDigest,
        },
        { grant, policyProvider },
      ),
    ).resolves.toEqual({ accepted: true });
    expect(getPolicy).toHaveBeenCalledWith(value.source);
    const sourceStatus = await inspectWorkspaceHookTrust({
      workspacePath: value.source,
      userConfigPath: value.userConfigPath,
      env: value.env,
    });
    expect(sourceStatus.reasonCode).toBe("workspace_hooks_trusted_persistent");
  });

  it("Trust grant notifies the source warehouse and worktree session under the same Trust identity, skipping irrelevant workspaces", async () => {
    const value = await fixture();
    vi.stubEnv("PIXCODE_DATA_BASE_DIR", value.dataBaseDir);
    const session = (workspacePath: string) => {
      const reload = vi.fn(async () => undefined);
      return {
        reload,
        record: {
          app: { reloadWorkspaceHookTrust: reload },
          workspace: { workspaceKey: workspacePath, workspacePath },
        } as never,
      };
    };
    const inSource = session(value.source);
    const inWorktree = session(value.worktree);
    const other = session(join(value.root, "other"));

    await notifyWorkspaceHookTrustGrantSessions({
      grantedWorkspace: { workspaceKey: value.source, workspacePath: value.source },
      sessions: new Map([
        ["s-source", inSource.record],
        ["s-worktree", inWorktree.record],
        ["s-other", other.record],
      ]),
    });
    expect(inSource.reload).toHaveBeenCalledTimes(1);
    expect(inWorktree.reload).toHaveBeenCalledTimes(1);
    expect(other.reload).not.toHaveBeenCalled();
  });
});
