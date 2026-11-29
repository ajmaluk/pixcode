import { mkdtempSync } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, addAbortSignal } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  readWorkspaceHookScriptStates,
  workspaceHooksConfigSchema,
  type WorkspaceHookSourceInput,
} from "@pixcode/shared/workspace-hook-discovery";

/**
 * CR-01 (!3691): discovery's read budget was once just a cancel signal, stat/open/handle.stat did not respond to it,
 * When the script is on an unresponsive file system, session initialization and Settings loading wait indefinitely.
 * This injects pending file operations, asserts that unverifiable is returned after the budget expires, and late-opened handles are still closed.
 */

const hang = vi.hoisted(() => ({
  target: "" as "" | "stat" | "open" | "handleStat" | "stream",
  late: undefined as undefined | (() => void),
  lateHandleClosed: false,
  inFlightStats: 0,
  maxInFlightStats: 0,
}));

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  const never = () => new Promise<never>(() => undefined);
  return {
    ...actual,
    stat: (async (...args: Parameters<typeof actual.stat>) => {
      if (hang.target === "stat") return never();
      hang.inFlightStats += 1;
      hang.maxInFlightStats = Math.max(hang.maxInFlightStats, hang.inFlightStats);
      try {
        // Allow several rounds of event loops to give concurrent reads a chance to overlap.
        await new Promise((resolve) => setImmediate(resolve));
        return await actual.stat(...args);
      } finally {
        hang.inFlightStats -= 1;
      }
    }) as typeof actual.stat,
    open: (async (...args: Parameters<typeof actual.open>) => {
      if (hang.target === "open") {
        // The handle is returned only after the budget expires, simulating a late open.
        await new Promise<void>((resolve) => {
          hang.late = resolve;
        });
      }
      const handle = await actual.open(...args);
      if (hang.target === "open") {
        return Object.assign(Object.create(handle) as FileHandle, {
          close: async () => {
            hang.lateHandleClosed = true;
            await handle.close();
          },
        });
      }
      if (hang.target === "stream") {
        // The read stream hangs but responds to a cancel signal (consistent with fs streams); handle closing is logged.
        return Object.assign(Object.create(handle) as FileHandle, {
          createReadStream: (options?: { signal?: AbortSignal }) => {
            const stream = new Readable({ read() {} });
            return options?.signal ? addAbortSignal(options.signal, stream) : stream;
          },
          close: async () => {
            hang.lateHandleClosed = true;
            await handle.close();
          },
        });
      }
      if (hang.target !== "handleStat") return handle;
      return Object.assign(Object.create(handle) as FileHandle, {
        stat: never,
        close: () => handle.close(),
      });
    }) as typeof actual.open,
  };
});

const roots: string[] = [];

afterEach(async () => {
  hang.target = "";
  hang.late = undefined;
  hang.lateHandleClosed = false;
  hang.inFlightStats = 0;
  hang.maxInFlightStats = 0;
  vi.useRealTimers();
  await Promise.all(roots.splice(0).map((root) => rm(root, { force: true, recursive: true })));
});

async function fixture(): Promise<{ workspace: string; sources: WorkspaceHookSourceInput[] }> {
  const { writeFile, mkdir } = await vi.importActual<typeof import("node:fs/promises")>(
    "node:fs/promises",
  );
  const workspace = mkdtempSync(join(tmpdir(), "pixcode-hook-script-deadline-"));
  roots.push(workspace);
  await mkdir(join(workspace, ".pixcode"), { recursive: true });
  await writeFile(join(workspace, "x.sh"), "echo hi\n", "utf8");
  const hooks = workspaceHooksConfigSchema.parse({
    enabled: true,
    events: { SessionStart: [{ hooks: [{ type: "process", command: "sh", args: ["x.sh"] }] }] },
  });
  return {
    workspace,
    sources: [
      {
        canonicalPath: join(workspace, ".pixcode", "config.json"),
        baseDir: workspace,
        discoveryOrder: 0,
        configFileKind: ".pixcode/config.json",
        explicitProjectConfig: false,
        editable: true,
        hooks,
      },
    ],
  };
}

describe("readWorkspaceHookScriptStates deadline (CR-01)", () => {
  it.each(["stat", "open", "handleStat"] as const)(
    "%s returns unverifiable when the budget expires while suspended instead of waiting forever",
    async (target) => {
      const { workspace, sources } = await fixture();
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      hang.target = target;
      const pending = readWorkspaceHookScriptStates({ workspacePath: workspace, sources });
      await vi.advanceTimersByTimeAsync(5_000);
      const states = await pending;
      expect([...states.values()]).toEqual([{ kind: "unverifiable" }]);
    },
  );

  it("Handles returned after the budget expires are still closed, and late results do not change the returned status.", async () => {
    const { workspace, sources } = await fixture();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    hang.target = "open";
    const pending = readWorkspaceHookScriptStates({ workspacePath: workspace, sources });
    // Wait until the read actually enters open before advancing the deadline; otherwise the deadline may be triggered before open under parallel load.
    // The late open never started, and the handle closing could not be asserted (which caused this use case to fail when running multiple files in parallel).
    await vi.waitFor(() => expect(hang.late).toBeDefined());
    await vi.advanceTimersByTimeAsync(5_000);
    const states = await pending;
    expect([...states.values()]).toEqual([{ kind: "unverifiable" }]);

    hang.late?.();
    await vi.waitFor(() => expect(hang.lateHandleClosed).toBe(true));
    expect([...states.values()]).toEqual([{ kind: "unverifiable" }]);
  });

  it("When the read stream is suspended, the budget expires and returns unverifiable, and the handle is closed.", async () => {
    const { workspace, sources } = await fixture();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    hang.target = "stream";
    const pending = readWorkspaceHookScriptStates({ workspacePath: workspace, sources });
    await vi.advanceTimersByTimeAsync(5_000);
    expect([...(await pending).values()]).toEqual([{ kind: "unverifiable" }]);
    await vi.waitFor(() => expect(hang.lateHandleClosed).toBe(true));
  });
});

/**
 * The sixth round of verification items: When there are a large number of different scripts, limit the number of files opened at the same time to prevent EMFILE from affecting other I/O in the process.
 * The handle cannot be forcibly closed when handle.stat is suspended (fstat cannot be cancelled), and each suspended file occupies at most one handle.
 * And the number of pending reads is subject to the same concurrency limit; this is written into the spec and is not asserted here.
 */
describe("readWorkspaceHookScriptStates concurrency upper limit", () => {
  it("Simultaneous readings do not exceed the upper limit, and all results are correct.", async () => {
    const { writeFile, mkdir } = await vi.importActual<typeof import("node:fs/promises")>(
      "node:fs/promises",
    );
    const workspace = mkdtempSync(join(tmpdir(), "pixcode-hook-script-many-"));
    roots.push(workspace);
    await mkdir(join(workspace, "s"), { recursive: true });
    const hookList = [];
    for (let index = 0; index < 40; index += 1) {
      await writeFile(join(workspace, "s", `h${index}.sh`), `echo ${index}\n`, "utf8");
      hookList.push({ type: "process", command: "sh", args: [`s/h${index}.sh`] });
    }
    const hooks = workspaceHooksConfigSchema.parse({
      enabled: true,
      events: { SessionStart: [{ hooks: hookList }] },
    });
    const states = await readWorkspaceHookScriptStates({
      workspacePath: workspace,
      sources: [
        {
          canonicalPath: join(workspace, ".pixcode", "config.json"),
          baseDir: workspace,
          discoveryOrder: 0,
          configFileKind: ".pixcode/config.json",
          explicitProjectConfig: false,
          editable: true,
          hooks,
        },
      ],
    });
    expect(states.size).toBe(40);
    expect([...states.values()].every((state) => state.kind === "file")).toBe(true);
    expect(hang.maxInFlightStats).toBeGreaterThan(1);
    expect(hang.maxInFlightStats).toBeLessThanOrEqual(8);
  });
});
