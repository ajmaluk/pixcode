import { describe, expect, it } from "vitest";
import {
  WORKTREE_CWD_LOCAL_ONLY,
  buildWorkspaceRef,
  resolveResumeWorkspaceRef,
  resolveWorkspaceRefFromId,
  workspaceRefWithCwd,
} from "../src/pixcode-protocol/workspace.js";

describe("resolveWorkspaceRefFromId", () => {
  it("WSL identity with explicit user restores real working directory", () => {
    const workspaceIdentity = "remote:wsl:Ubuntu-24.04:dev:/home/dev/coding/DEMO-ERP-NEW";

    expect(resolveWorkspaceRefFromId(workspaceIdentity)).toEqual({
      workspaceIdentity,
      workspaceKey: workspaceIdentity,
      workspacePath: "/home/dev/coding/DEMO-ERP-NEW",
    });
  });

  it("Local workspacePath maintains fallback semantics", () => {
    expect(resolveWorkspaceRefFromId("/Users/dev/workspace")).toEqual({
      workspaceIdentity: undefined,
      workspaceKey: "/Users/dev/workspace",
      workspacePath: "/Users/dev/workspace",
    });
  });

  it("Illegal remote identity must not fall back to local path", () => {
    expect(() => resolveWorkspaceRefFromId("remote:wsl:Ubuntu-24.04")).toThrow(
      "Invalid remote workspace identity",
    );
  });
});

describe("workspaceRefWithCwd (managed worktree: the workspace key remains unchanged, only the execution path is changed)", () => {
  const project = buildWorkspaceRef({ workspacePath: "/Users/dev/project" });
  const cwd = "/Users/dev/.pixcode/worktrees/3f2a/project";

  it("Local workspace: key keeps the project, workspacePath is replaced with cwd", () => {
    expect(workspaceRefWithCwd(project, cwd)).toEqual({
      workspaceKey: "/Users/dev/project",
      workspacePath: cwd,
    });
  });

  it.each([
    resolveWorkspaceRefFromId("remote:ssh:example.test:22:coder:/workspace/project"),
    // Keys with illegal remote prefixes are also rejected as local-only.
    { workspaceKey: "remote:wsl:Ubuntu-24.04", workspacePath: "/workspace/project" },
  ])("Remote workspace structured denial", (workspace) => {
    expect(() => workspaceRefWithCwd(workspace, cwd)).toThrow(
      expect.objectContaining({ reasonCode: WORKTREE_CWD_LOCAL_ONLY }),
    );
  });
});

describe("resolveResumeWorkspaceRef (cold recovery: identity is Host, path is storage cwd)", () => {
  const stored = { directory: "/Users/dev/.pixcode/worktrees/3f2a/project" };

  it("Host carries the local workspace: key to obtain the request, and the path to obtain the storage directory.", () => {
    expect(
      resolveResumeWorkspaceRef(buildWorkspaceRef({ workspacePath: "/Users/dev/project" }), stored),
    ).toEqual({
      workspaceIdentity: undefined,
      workspaceKey: "/Users/dev/project",
      workspacePath: stored.directory,
    });
  });

  it("No workspace requested: rebuild by storage (remote identity retained)", () => {
    expect(resolveResumeWorkspaceRef(undefined, stored)).toEqual(
      buildWorkspaceRef({ workspacePath: stored.directory }),
    );
    const workspaceID = "remote:ssh:example.test:22:coder:/workspace/project";
    expect(
      resolveResumeWorkspaceRef(undefined, { workspaceID, directory: "/workspace/project" }),
    ).toEqual(buildWorkspaceRef({ workspaceIdentity: workspaceID, workspacePath: "/workspace/project" }));
  });

  it("Remote request workspace is used as is", () => {
    const requested = resolveWorkspaceRefFromId("remote:ssh:example.test:22:coder:/workspace/project");
    expect(resolveResumeWorkspaceRef(requested, { directory: "/workspace/project" })).toBe(requested);
  });

  it("The request path is the same directory as the storage directory: use the path representation of the current attachment", () => {
    const requested = buildWorkspaceRef({ workspacePath: "/Users/dev/project/" });
    expect(resolveResumeWorkspaceRef(requested, { directory: "/Users/dev/project" })).toBe(
      requested,
    );
  });
});
