// session/releaseUnderDirectory (docs/git/worktree.md §8.3): The CLI is the sole arbiter of resident sessions and their availability.
// Host uses it to uninstall all resident sessions of cwd located in the worktree before deleting the managed worktree: none are uninstalled when any session is busy.
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { pixcodeProtocolMethods, type PixCodeProtocolMessage } from "@pixcode/shared";
import { PixCodeProtocolAgentServer } from "../src/pixcode-protocol/server.js";
import { createFakeApp } from "./helpers/fake-pixcode-app.js";

const PROJECT = join("/fixture", "repo");
const WORKTREE = join("/fixture", "worktrees", "3f2a", "repo");

async function request(server: PixCodeProtocolAgentServer, method: string, params: unknown) {
  const response = await server.handleMessage({ id: 1, method, params } as PixCodeProtocolMessage);
  if (!response || !("result" in response)) throw new Error(JSON.stringify(response));
  return response.result;
}

/** Two sessions: one cwd in the worktree subdirectory and one in the project home directory. */
async function boot() {
  const apps: Array<ReturnType<typeof createFakeApp>> = [];
  const server = new PixCodeProtocolAgentServer({
    createPixCodeApp: (options) => {
      const app = createFakeApp(options);
      apps.push(app);
      return app;
    },
  });
  await request(server, pixcodeProtocolMethods.sessionCreate, {
    workspace: { workspacePath: join(WORKTREE, "packages", "ui"), workspaceKey: PROJECT },
  });
  await request(server, pixcodeProtocolMethods.sessionCreate, {
    workspace: { workspacePath: PROJECT, workspaceKey: PROJECT },
  });
  const [inWorktree, inProject] = apps as [
    ReturnType<typeof createFakeApp>,
    ReturnType<typeof createFakeApp>,
  ];
  return { server, inWorktree, inProject };
}

describe("session/releaseUnderDirectory", () => {
  it("Only uninstall idle sessions in the directory where cwd is located", async () => {
    const { server, inWorktree, inProject } = await boot();
    const closeWorktree = vi.spyOn(inWorktree, "close");
    const closeProject = vi.spyOn(inProject, "close");
    expect(
      await request(server, pixcodeProtocolMethods.sessionReleaseUnderDirectory, {
        directory: WORKTREE,
      }),
    ).toEqual({ released: [inWorktree.sessionId], busy: [] });
    expect(closeWorktree).toHaveBeenCalled();
    expect(closeProject).not.toHaveBeenCalled();
  });

  it("When any session is busy, all will not be uninstalled and the busy session will be returned.", async () => {
    const { server, inWorktree } = await boot();
    const close = vi.spyOn(inWorktree, "close");
    vi.spyOn(inWorktree.runtime, "hasResidencyBlockingWork").mockReturnValue(true);
    expect(
      await request(server, pixcodeProtocolMethods.sessionReleaseUnderDirectory, {
        directory: WORKTREE,
      }),
    ).toEqual({ released: [], busy: [inWorktree.sessionId] });
    expect(close).not.toHaveBeenCalled();
  });

  it("Returns an empty result if there are no resident sessions in the directory.", async () => {
    const { server } = await boot();
    expect(
      await request(server, pixcodeProtocolMethods.sessionReleaseUnderDirectory, {
        directory: join("/fixture", "worktrees", "9999", "repo"),
      }),
    ).toEqual({ released: [], busy: [] });
  });
});
