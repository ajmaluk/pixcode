/**
 * Sandbox process spawn env contract: must explicitly carry `ELECTRON_RUN_AS_NODE=1` and inherit the parent process env.
 *
 * Bug root cause (2026-08-19 desktop test): The desktop agent process is run by Electron Helper
 * (process.execPath points to Helper), and the CLI will change ELECTRON_RUN_AS_NODE from itself when starting
 * sanitize in process.env (shared/runtimeEnv.ts to prevent Bash/MCP child processes from mistakenly inheriting).
 * The original spawn child process of harness does not pass env → inherits the cleaned env → Electron Helper does not enter
 * Node mode, full Electron/Chromium app launches and gets stuck on GPU initialization: child process lives but takes forever
 * Silent, run stuck at run-started (journal has no node/actor, no failed settlement). Repair with
 * official-plugin-runtime.ts Same model: spawn env explicitly with ELECTRON_RUN_AS_NODE=1
 * (This variable is invalid in pure Node and has no side effects).
 *
 * Two assertions are indispensable: only asserting flag will miss the wrong modification of "only flag is left in env, and inheritance items such as PATH are discarded";
 * Just asserting inheritance misses flag itself.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import type { spawn as spawnType } from "node:child_process";
import { runWorkflowScript } from "../src/index.js";
import { AutoDriver } from "./auto-driver.js";
import { askSpecsFor, TEST_CWD } from "./helpers.js";
import { InMemoryJournalStore } from "@pixcode/dynamic-workflow";

// Include a layer of real spawn: only options are intercepted, and the child process is started as usual - bridging and settlement all follow the real path.
const spawnCalls: Array<{ options: Record<string, unknown> }> = [];
vi.mock("node:child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  const wrapped: typeof spawnType = ((...args: Parameters<typeof spawnType>) => {
    spawnCalls.push({ options: (args[2] ?? {}) as Record<string, unknown> });
    return actual.spawn(...args);
  }) as typeof spawnType;
  return { ...actual, spawn: wrapped };
});

const SCRIPT = ['const a = agent("a");', 'const r = await a.ask("hello");', "return r;"].join("\n");
const CANARY_KEY = "DWF_SPAWN_ENV_CANARY";

afterEach(() => {
  delete process.env[CANARY_KEY];
  spawnCalls.length = 0;
});

describe("sandbox child spawn env", () => {
  it("spawns the child with ELECTRON_RUN_AS_NODE=1 and the inherited parent env", async () => {
    process.env[CANARY_KEY] = "inherited";

    const journal = new InMemoryJournalStore();
    const driver = new AutoDriver(journal, { asks: { "ask#1": () => ({ type: "text", finalText: "hi" }) } });
    const settlement = await runWorkflowScript({
    cwd: TEST_CWD,
      scriptText: SCRIPT,
      runId: "run",
      caps: { maxConcurrency: 16 },
      askSpecs: askSpecsFor(SCRIPT),
      validate: () => [],
      makeDriver: (sink) => {
        driver.attach(sink);
        return driver;
      },
      timeoutMs: 20000,
    });

    // The real link still needs to be run - env ​​transfer errors (such as overwriting PATH) will be exposed here as failed settlement.
    expect(settlement).toEqual({ status: "completed", artifact: "hi" });

    expect(spawnCalls).toHaveLength(1);
    const env = spawnCalls[0]?.options.env as Record<string, string | undefined> | undefined;
    expect(env).toBeDefined();
    expect(env?.ELECTRON_RUN_AS_NODE).toBe("1");
    expect(env?.[CANARY_KEY]).toBe("inherited");
  });
});
