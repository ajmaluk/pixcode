import { describe, expect, it, vi } from "vitest";
import type { IProjectService, ProjectTree } from "../src/project/contract.js";
import type { WindowHostControllerTaskRow } from "@pixcode/shared/pixcode-protocol-v4";
import {
  buildPendingInteractionSignature,
  createWebRemoteProjectTreeActivityBridge,
  overlayProjectTreeTaskActivity,
} from "../src/window-project-directory/webRemoteProjectTreeActivity.js";

function row(
  taskId: string,
  counts?: { permissionCount: number; userInputCount: number },
  workspaceIdentity?: string,
): WindowHostControllerTaskRow {
  return {
    address: { taskId, workspacePath: "/w", ...(workspaceIdentity ? { workspaceIdentity } : {}) },
    activity: counts
      ? { phase: "idle", lastActivityAt: 1, hasBackgroundWork: false, pendingInteractions: counts }
      : undefined,
  } as unknown as WindowHostControllerTaskRow;
}

function tree(...taskIds: string[]): ProjectTree {
  return {
    tasks: taskIds.map((taskId) => ({ taskId, workspacePath: "/w" })),
  } as unknown as ProjectTree;
}

describe("overlayProjectTreeTaskActivity", () => {
  it("Count and mark tasks with pending interactions, giving priority to permissions", () => {
    const result = overlayProjectTreeTaskActivity(tree("a", "b", "c"), [
      row("a", { permissionCount: 1, userInputCount: 2 }),
      row("b", { permissionCount: 0, userInputCount: 1 }),
      row("c", { permissionCount: 0, userInputCount: 0 }),
    ]);
    expect(result.tasks[0]).toMatchObject({
      pendingInteractions: { permissionCount: 1, userInputCount: 2 },
      pendingInteraction: { kind: "permission" },
    });
    expect(result.tasks[1]).toMatchObject({ pendingInteraction: { kind: "userInput" } });
    expect(result.tasks[2]).not.toHaveProperty("pendingInteractions");
  });

  it("Remote tasks are matched according to workspaceIdentity and are not linked to local tasks with the same path.", () => {
    const result = overlayProjectTreeTaskActivity(tree("a"), [
      row("a", { permissionCount: 1, userInputCount: 0 }, "remote:ssh:h:/w"),
    ]);
    expect(result.tasks[0]).not.toHaveProperty("pendingInteractions");
  });
});

describe("buildPendingInteractionSignature", () => {
  it("Regardless of row order, non-interactive rows are ignored", () => {
    const a = row("a", { permissionCount: 1, userInputCount: 0 });
    const b = row("b", { permissionCount: 0, userInputCount: 1 });
    expect(buildPendingInteractionSignature([a, b, row("c")])).toBe(
      buildPendingInteractionSignature([b, a]),
    );
  });
});

describe("createWebRemoteProjectTreeActivityBridge", () => {
  it("Reference counting subscription; broadcast only when signature changes", () => {
    let rows: WindowHostControllerTaskRow[] = [];
    let onChange: (() => void) | undefined;
    const unsubscribe = vi.fn();
    const subscribeRows = vi.fn((listener: () => void) => {
      onChange = listener;
      listener(); // Consistent with projection subscription: subscribing means replaying a snapshot.
      return { dispose: unsubscribe };
    });
    const notifyProjectChange = vi.fn();
    const bridge = createWebRemoteProjectTreeActivityBridge({
      readRows: () => rows,
      subscribeRows,
      notifyProjectChange,
    });

    const first = bridge.retain();
    const second = bridge.retain();
    expect(subscribeRows).toHaveBeenCalledTimes(1);
    expect(notifyProjectChange).not.toHaveBeenCalled();

    rows = [row("a", { permissionCount: 1, userInputCount: 0 })];
    onChange?.();
    onChange?.();
    expect(notifyProjectChange).toHaveBeenCalledTimes(1);

    first.dispose();
    first.dispose();
    expect(unsubscribe).not.toHaveBeenCalled();
    second.dispose();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("decorate only rewrites readTree, and other methods are transparently passed", async () => {
    const base = {
      readTree: vi.fn(async () => tree("a")),
      readProjects: vi.fn(async () => []),
    } as unknown as IProjectService;
    const bridge = createWebRemoteProjectTreeActivityBridge({
      readRows: () => [row("a", { permissionCount: 0, userInputCount: 3 })],
      subscribeRows: () => ({ dispose() {} }),
      notifyProjectChange: () => {},
    });
    const decorated = bridge.decorate(base);
    expect((await decorated.readTree()).tasks[0]).toMatchObject({
      pendingInteractions: { permissionCount: 0, userInputCount: 3 },
    });
    await decorated.readProjects();
    expect(base.readProjects).toHaveBeenCalledTimes(1);
  });
});
