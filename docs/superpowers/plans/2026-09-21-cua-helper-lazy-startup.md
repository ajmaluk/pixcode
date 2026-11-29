# CUA Helper lazy start Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agent-facing CUA credentials become pure data injection - Host startup and Agent spawn zero Helper IO; Helper is pulled up on demand by the first CUA call (SDK) or user explicit action (settings page/authorization flow), macOS and Windows are unified.

**Architecture:** Darwin already has M7 lazy start baseline, and this plan is to narrow its authorization flow residue (spawn constant injection into stable socket); Windows will be migrated from "spawn acquire + waitForTransport(1s)" to "stable pipe name + recipe env injection + SDK first tune from fork". Finally delete all wait/probe bodies on the spawn side (`buildCuaProductHelperAgentEnv` etc.).

**Tech Stack:** TypeScript (pnpm monorepo ×2), Vitest, Node child_process fork, Electron (ELECTRON_RUN_AS_NODE).

**Spec:** `docs/cua-permission-broker/2026-09-21-cua-helper-lazy-startup-spec.md` (The plan starts from spec, the executor must read spec at the same time)

## Global Constraints

**z-code repository (this worktree: `/Users/dev/orca/workspaces/z-code/petrel`, branch `feat/cua-helper-lazy-startup`)**

- Before each task, `node scripts/check-workspace-freshness.mjs` is passed and `git status --short` is used to clean it before starting; keep other people's changes.
- Required verification: `pnpm typecheck`, `pnpm lint`, `pnpm architecture:check --changed`, affected unit tests (root `pnpm test:unit:affected` does not replace CLI tests with desktop E2E).
- Commits comply with [Conventional Commits](../../docs/git/ai-agent-commit-message-guidelines.md) (Why/What/Risk text), **Never use `--no-verify`**.
- No comments are written for new code (explicitly requested by the user; necessary root cause explanations are only written in the commit message and spec).
- Always use `git -C <path>` across worktrees, never `cd`.
- Disable running oxfmt on the entire file (`fmt:check` baseline itself is red; only its own newly added lines will be formatted).
- Linux is not considered; platform behavior outside of darwin/win32 remains status quo.

**pixcode-cua warehouse (producer, worktree: `/Users/dev/.codex/worktrees/cua-refactor/pixcode-cua`)**

- Submissions must bring lore trailers: title + narrative paragraph + `Confidence:` + `Scope-risk:` + `Tested:`/`Not-tested:`; local preflight
  `python3 scripts/validate_lore_commit.py --range origin/main..HEAD`. If any item `commit_lore_review` is missing, it will be red, and failure will cause
  dist/js_eval/helper_lifecycle/package_smoke/e2e are all skipped (it seems that only one job failed, but in fact the entire pipeline was not tested).
- `dist/` is git-tracked and is the package itself: if you change src, you must rebuild dist with the same commit. Confirm `node_modules` before rebuilding
  It is not a soft link (the worktree is usually soft linked to the main clone; if it is, `rm node_modules` is removed and `corepack pnpm install --frozen-lockfile` is used).
- producer pin It can only be changed using a script:`pnpm --filter @pixcode/pixcode-cua-plugin bump:producer <whole40Bitsha>`(exist z-code warehouse run;
  In the producer worktree scenario, first `export PIXCODE_CUA_REPO=/Users/dev/.codex/worktrees/cua-refactor/pixcode-cua`).
  Manually changing the SHA of `pnpm-workspace.yaml` will be rejected by `check-cua-baseline.mjs`; the pin target must have been pushed to the remote end. **Must be all sha** (short prefix will create mixed sha).
- Push immediately after both warehouses are submitted (the historical lesson of concurrent session amend swallowing commit; pin only trusts the remote ref).

**Cross warehouse contract**

- recipe env key name: `PIXCODE_CUA_WIN_HELPER_RECIPE` (producer helperConstants constant + z-code literal with the same name, consistent in both places).
- fork argv:`[entryPath, "--socket", <Stablizepipename>, "--parent-pid", <hostPid>]`(fork of child side
  `process.argv.slice(2)` is exactly 4 yuan, satisfying the `parseWindowsDevHelperConfig` check).
- fork env: `ELECTRON_RUN_AS_NODE=1`, `[HELPER_ADDON_ENV]=addonPath` (HELPER_ADDON_ENV is
  `"PIXCODE_CUA_HELPER_ADDON"`), `commandEnv` whitelist merge.

## File Structure

**z-code warehouse**

| Documents                                                           | Actions     | Responsibilities                                                                         |
| ------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------- |
| `packages/services/src/node.ts`                                     | Modify      | resolveSpawnEnv lazy branch (Task 1/6), getStatus win32 (Task 7), delete corpse (Task 9) |
| `packages/services/src/cua-permission-broker/stableCuaTransport.ts` | Create      | Stable pipe name singleton + win32 recipe parsing cache (Task 5)                         |
| `packages/services/test/cuaPermissionBrokerProductAgentEnv.test.ts` | Modify      | Test convergence corresponding to each task                                              |
| `packages/services/test/agentProxyEnv.test.ts`                      | Verify-only | Its source text guard is anchored `resolveSpawnEnv: async (`, must not be destroyed      |

**pixcode-cua warehouse**

| Documents                                    | Actions | Responsibilities                                                |
| -------------------------------------------- | ------- | --------------------------------------------------------------- |
| `src/tools/computer-use-runtime.ts`          | Modify  | `ensureStandaloneHelperLaunched` Add win32 fork branch (Task 3) |
| `src/broker/helperConstants.ts`              | Modify  | Added `PIXCODE_CUA_WIN_HELPER_RECIPE_ENV` constant (Task 3)     |
| `src/broker/server/cuaProductMcpResolver.ts` | Modify  | Remove `warmHelperForBuiltInPlugin` Warmup (Task 3)             |
| `test/computer-use-runtime.win-fork.test.ts` | Create  | win32 fork branch single test (Task 3)                          |
| `dist/**`                                    | Rebuild | Same as commit rebuild (Task 4)                                 |

---

### Task 1: Move the darwin branch of resolveSpawnEnv forward (MR1)

**Files:**

- Modify: `packages/services/src/node.ts:2175-2186`
- Test: `packages/services/test/agentProxyEnv.test.ts` (append a source-guard test)

**Interfaces:**

- Consumes: `defaultCuaProductHelperLifecycle.peek()`, `isDefaultCuaProductHelperCurrent`, `getOrCreateDefaultCuaProductHelper` (all exist, signature remains unchanged).
- Produces: spawn side helper selection semantics - darwin is always `undefined`; win32 maintains the status quo for the time being (changed in Task 6).

- [ ] **Step 1: Write failed source-guard test**

Append at the end of `agentProxyEnv.test.ts` (use the existing source code text extraction mode of the file; note that the guard must first assert that the extraction result is not empty, otherwise not.toContain will never be true - this is a pitfall that this warehouse has already stepped on):

```ts
describe("node.ts lazy CUA spawn helper selection", () => {
  const source = readFileSync(resolve(__dirname, "../src/node.ts"), "utf8");
  const spawnEnvStart = source.indexOf("resolveSpawnEnv: async (");

  it("locates the resolveSpawnEnv closure at all", () => {
    expect(spawnEnvStart).toBeGreaterThanOrEqual(0);
  });

  it("short-circuits darwin to undefined before the peeked-host branch (MC-3)", () => {
    expect(spawnEnvStart).toBeGreaterThanOrEqual(0);
    const cuaBlock = source.slice(spawnEnvStart, spawnEnvStart + 4000);
    const darwinShortCircuit = 'process.platform === "darwin"\n            ? undefined';
    const darwinIdx = cuaBlock.indexOf(darwinShortCircuit);
    expect(darwinIdx).toBeGreaterThanOrEqual(0);
    const peekedIdx = cuaBlock.indexOf("peekedHelper && isDefaultCuaProductHelperCurrent");
    expect(peekedIdx).toBeGreaterThan(darwinIdx);
  });
});
```

- [ ] **Step 2: Run test to confirm failure**

Run: `pnpm vitest run packages/services/test/agentProxyEnv.test.ts`
Expected: Added case FAIL (the current situation is that the peeked branch is before the darwin decision).

- [ ] **Step 3: Change node.ts branch order**

Put `node.ts:2176-2186` to the current situation:

```ts
const peekedHelper = defaultCuaProductHelperLifecycle.peek()?.helper;
const helper = !cuaPluginEnabled
  ? undefined
  : peekedHelper && isDefaultCuaProductHelperCurrent(peekedHelper)
    ? peekedHelper
    : process.platform === "darwin"
      ? undefined
      : await getOrCreateDefaultCuaProductHelper(context);
```

Change to (darwin short-circuit mentioned first, comment block synchronously replaced with a single line pointing to the new spec):

```ts
const peekedHelper = defaultCuaProductHelperLifecycle.peek()?.helper;
const helper = !cuaPluginEnabled
  ? undefined
  : process.platform === "darwin"
    ? undefined
    : peekedHelper && isDefaultCuaProductHelperCurrent(peekedHelper)
      ? peekedHelper
      : await getOrCreateDefaultCuaProductHelper(context);
```

At the same time put the top `// M7 Lazy startup:…` Replace the comment block with a single line:
`// Lazy startup specification (docs/cua-permission-broker/2026-09-21-cua-helper-lazy-startup-spec.md):darwin spawn constant stability socket, hosting host Not participating spawn Credentials;win32 At MR2 Still walking acquire.`

- [ ] **Step 4: Run the test to confirm it passed**

Run: `pnpm vitest run packages/services/test/agentProxyEnv.test.ts`
Expected: PASS (including all existing case-anchors `resolveSpawnEnv: async (` not moved).

- [ ] **Step 5: Run affected area verification**

Run: `pnpm typecheck && pnpm lint && pnpm architecture:check --changed && pnpm vitest run packages/services/test/cuaPermissionBrokerProductAgentEnv.test.ts`
Expected: All green (existing cases in this file should not be affected - they test the lifecycle layer, not the spawn branch order).

- [ ] **Step 6: Commit**

```bash
git add packages/services/src/node.ts packages/services/test/agentProxyEnv.test.ts
git commit -m "$(cat <<'EOF'
fix(services): keep darwin agent spawn off the managed helper path

Why:
- Authorization flow remains after M7 lazy start: darwin spawn still runs when peeked host exists
  The warm probe of buildCuaProductHelperAgentEnv (the Helper hangs for 1 second),
  Violates the invariant of the lazy startup specification "spawn injects zero Helper IO"

What:
- darwin branch short circuit advance: constant undefined (stable socket injection path already exists),
  peeked host only serves the permission panel and restart, and no longer participates in spawn credentials

Risk:
- The spawn in the authorization flow window is changed to the stable socket, and the SDK pulls standalone (spec §3.6 coexistence window,
  The selection has been confirmed); vitest/lint/typecheck/arch is all green
EOF
)"
```

---

### Task 2: MR1 closing verification and push

**Files:** No new changes (verification tasks).

- [ ] **Step 1: Full required verification**

Run: `pnpm typecheck && pnpm lint && pnpm architecture:check --changed && pnpm test:unit:affected`
Expected: All green; if there is existing red (not introduced this time), it is reported separately according to AGENTS.md and cannot be mixed.

- [ ] **Step 2: Push**

```bash
git push -u origin feat/cua-helper-lazy-startup
```

(MR creation is triggered by the user and is not included in this plan.)

---

### Task 3: producer——win32 fork branch + delete preheating (MR2-producer)

**Repository:** `/Users/dev/.codex/worktrees/cua-refactor/pixcode-cua`, **New branch** `feat/win-lazy-fork` (based on origin/main, shallow clone first `git fetch --deepen=300`).

**Files:**

- Modify: `src/tools/computer-use-runtime.ts`
- Modify: `src/broker/helperConstants.ts`
- Modify: `src/broker/server/cuaProductMcpResolver.ts:390-409` (`warmHelperForBuiltInPlugin` and its call site)
- Create: `test/computer-use-runtime.win-fork.test.ts`

**Interfaces:**

- Produces: win32 behavior of `ensureStandaloneHelperLaunched(socketPath, env, options?)` (options parameter for test injection fork implementation); `PIXCODE_CUA_WIN_HELPER_RECIPE_ENV = "PIXCODE_CUA_WIN_HELPER_RECIPE"` (helperConstants export).

- [ ] **Step 1: helperConstants add constants**

In the env constant area of ​​`src/broker/helperConstants.ts` (near `HELPER_ADDON_ENV`) add:

```ts
export const PIXCODE_CUA_WIN_HELPER_RECIPE_ENV = "PIXCODE_CUA_WIN_HELPER_RECIPE";
```

- [ ] **Step 2: Write failed win32 fork single test**

`test/computer-use-runtime.win-fork.test.ts` (modeled after the `__testing` pattern of `test/computer-use-runtime.dev-helper-refresh.test.ts`):

```ts
import { describe, expect, it, vi } from "vitest";
import {
  HELPER_ADDON_ENV,
  PIXCODE_CUA_WIN_HELPER_RECIPE_ENV,
} from "../src/broker/helperConstants.js";

const { __testing } = await import("../src/tools/computer-use-runtime.js");

const RECIPE = {
  command: "C:\\app\\PixCode.exe",
  entryPath: "C:\\app\\resources\\tools\\cua-helper\\entry.cjs",
  root: "C:\\app\\resources\\tools\\cua-helper",
  addonPath: "C:\\app\\resources\\tools\\cua-helper\\addon.node",
  commandEnv: { PIXCODE_CUA_X: "1" },
  hostPid: 4242,
};

function makeForkSpy() {
  const fork = vi.fn(() => ({ unref: () => {}, pid: 999 })) as never;
  return { fork, calls: () => (fork as unknown as { mock: { calls: unknown[][] } }).mock.calls };
}

describe("ensureStandaloneHelperLaunched win32 fork", () => {
  it("no-ops without a recipe env", async () => {
    const { fork, calls } = makeForkSpy();
    await __testing.ensureStandaloneHelperLaunched("\\\\.\\pipe\\pixcode-cua-x", {}, { fork });
    expect(calls()).toHaveLength(0);
  });

  it("no-ops on invalid recipe JSON", async () => {
    const { fork, calls } = makeForkSpy();
    await __testing.ensureStandaloneHelperLaunched(
      "\\\\.\\pipe\\pixcode-cua-x",
      {
        [PIXCODE_CUA_WIN_HELPER_RECIPE_ENV]: "{not-json",
      },
      { fork },
    );
    expect(calls()).toHaveLength(0);
  });

  it("forks with the stable pipe, host pid and addon env", async () => {
    const { fork, calls } = makeForkSpy();
    await __testing.ensureStandaloneHelperLaunched(
      "\\\\.\\pipe\\pixcode-cua-x",
      {
        [PIXCODE_CUA_WIN_HELPER_RECIPE_ENV]: JSON.stringify(RECIPE),
      },
      { fork },
    );
    expect(calls()).toHaveLength(1);
    const [command, argv, options] = calls()[0] as [string, string[], Record<string, unknown>];
    expect(command).toBe(RECIPE.command);
    expect(argv).toEqual([
      RECIPE.entryPath,
      "--socket",
      "\\\\.\\pipe\\pixcode-cua-x",
      "--parent-pid",
      "4242",
    ]);
    expect(options).toMatchObject({
      cwd: RECIPE.root,
      detached: true,
      stdio: "ignore",
    });
    expect((options.env as Record<string, string>)[HELPER_ADDON_ENV]).toBe(RECIPE.addonPath);
    expect((options.env as Record<string, string>).ELECTRON_RUN_AS_NODE).toBe("1");
    expect((options.env as Record<string, string>).PIXCODE_CUA_X).toBe("1");
  });

  it("swallows fork failures so the warmup retry reports the real error", async () => {
    const fork = vi.fn(() => {
      throw new Error("EBUSY");
    }) as never;
    await expect(
      __testing.ensureStandaloneHelperLaunched(
        "\\\\.\\pipe\\pixcode-cua-x",
        {
          [PIXCODE_CUA_WIN_HELPER_RECIPE_ENV]: JSON.stringify(RECIPE),
        },
        { fork },
      ),
    ).resolves.toBeUndefined();
  });
});
```

- [ ] **Step 3: Run test to confirm failure**

Run: `pnpm vitest run test/computer-use-runtime.win-fork.test.ts`
Expected: FAIL (win32 branch does not exist / `options` parameter does not exist).

- [ ] **Step 4: Implement win32 branch**

`src/tools/computer-use-runtime.ts`:

1. `ensureStandaloneHelperLaunched` adds a third parameter `options: { fork?: typeof import("node:child_process").fork } = {}`, `__testing` exports synchronization signature.
2. Change the front part of the function body to:

```ts
async function ensureStandaloneHelperLaunched(
  socketPath: string,
  env: NodeJS.ProcessEnv,
  options: { fork?: (command: string, args: string[], opts: unknown) => { unref(): void } } = {},
): Promise<void> {
  if (process.platform === "win32") {
    await ensureWindowsHelperForked(socketPath, env, options.fork);
    return;
  }
  if (process.platform !== "darwin") return;
  // ...existing darwin implementation unchanged...
```

3. Add a new private function (same file, after darwin implementation):

```ts
async function ensureWindowsHelperForked(
  socketPath: string,
  env: NodeJS.ProcessEnv,
  forkImpl?: (command: string, args: string[], opts: unknown) => { unref(): void },
): Promise<void> {
  const raw = env[PIXCODE_CUA_WIN_HELPER_RECIPE_ENV]?.trim();
  if (!raw) return;
  let recipe: {
    command: string;
    entryPath: string;
    root: string;
    addonPath: string;
    commandEnv: Record<string, string>;
    hostPid: number;
  };
  try {
    recipe = JSON.parse(raw);
  } catch {
    return;
  }
  if (
    typeof recipe.command !== "string" ||
    !recipe.command ||
    typeof recipe.entryPath !== "string" ||
    !recipe.entryPath ||
    typeof recipe.root !== "string" ||
    !recipe.root ||
    typeof recipe.addonPath !== "string" ||
    !recipe.addonPath ||
    !recipe.commandEnv ||
    typeof recipe.commandEnv !== "object" ||
    !Number.isInteger(recipe.hostPid) ||
    recipe.hostPid <= 0
  ) {
    return;
  }
  const { fork } = await import("node:child_process");
  const run = forkImpl ?? fork;
  try {
    const child = run(
      recipe.command,
      [recipe.entryPath, "--socket", socketPath, "--parent-pid", String(recipe.hostPid)],
      {
        cwd: recipe.root,
        detached: true,
        stdio: "ignore",
        env: {
          ...process.env,
          ...recipe.commandEnv,
          [HELPER_ADDON_ENV]: recipe.addonPath,
          ELECTRON_RUN_AS_NODE: "1",
        },
      },
    ) as unknown as { unref(): void };
    child.unref();
  } catch {
    // Pull up best-effort: If it fails, hand it over to the warmup retry loop and use the real broker error to close (the same caliber as darwin LS open).
  }
}
```

(`HELPER_ADDON_ENV`, `PIXCODE_CUA_WIN_HELPER_RECIPE_ENV` added import from helperConstants.)

- [ ] **Step 5: Run the test to confirm it passed**

Run: `pnpm vitest run test/computer-use-runtime.win-fork.test.ts test/computer-use-runtime.dev-helper-refresh.test.ts`
Expected: PASS (both old and new are green - darwin path is untouched).

- [ ] **Step 6: Delete warmHelperForBuiltInPlugin**

`src/broker/server/cuaProductMcpResolver.ts`: Delete the `warmHelperForBuiltInPlugin` function (about lines 390-397) and the only call point in `resolveMcpServersImpl` (about lines 406-408) `if (!host.running) { warmHelperForBuiltInPlugin(); return servers; }` → directly `return servers;`). Synchronously delete/adjust existing tests that reference it (`rg -n warmHelperForBuiltInPlugin test/ src/` to find all).

Run: `pnpm vitest run` (full volume, producer size is controllable)
Expected: All green.

- [ ] **Step 7: Full producer verification**

Run: `pnpm vitest run && pnpm typecheck 2>/dev/null || npx tsc -p tsconfig.json --noEmit`
(Based on the actual scripts in producer package.json; if the typecheck script does not exist, use tsc to run it directly.)
Expected: All green.

- [ ] **Step 8: Rebuild dist and submit with lore**

First confirm that node_modules is not a soft link: if `readlink node_modules` is empty, build directly; otherwise:

```bash
rm node_modules && corepack pnpm install --frozen-lockfile
```

(Without -rf, without the trailing slash - penetration will delete the master clone.)

```bash
node -e "console.log(Object.keys(require('./package.json').scripts))" # Confirm the build script name (expected to include build)
corepack pnpm run build # Use the actual script name confirmed in the previous step to output dist/
python3 scripts/validate_lore_commit.py --range origin/main..HEAD
git -C /Users/dev/.codex/worktrees/cua-refactor/pixcode-cua add src test dist
git -C /Users/dev/.codex/worktrees/cua-refactor/pixcode-cua commit -m "$(cat <<'EOF'
feat(lazy-start): fork the Windows helper on first broker use

Agent spawn no longer acquires the managed helper on win32; the SDK forks
it on the first CUA call using a host-minted stable pipe name delivered
via PIXCODE_CUA_WIN_HELPER_RECIPE. The child is detached with
--parent-pid pointing at the host so its lifetime follows the host, not
the forking agent; concurrent first calls lose the pipe-bind race
harmlessly. warmHelperForBuiltInPlugin prewarming is removed — an eager
start contradicts the lazy-start invariant that only first use, explicit
user action, or permission maintenance may start the helper.

Confidence: high
Scope-risk: moderate
Tested: pnpm vitest run (win-fork + dev-helper-refresh + resolver suites)
EOF
)"
git -C /Users/dev/.codex/worktrees/cua-refactor/pixcode-cua push -u origin feat/win-lazy-fork
```

(If the dist reconstruction contains existing trailing spaces, causing `--check-diff` to report red: that is the existing baseline on main, not introduced this time - distinguish it truthfully, and do not change irrelevant files for the purpose.)

---

### Task 4: z-code - Stable pipe names and recipe modules

**Files:**

- Create: `packages/services/src/cua-permission-broker/stableCuaTransport.ts`
- Create: `packages/services/test/stableCuaTransport.test.ts`

**Interfaces:**

- Produces:
  - `getStableCuaPipeName(): string` - process-level singleton, first call cast with `mintBrokerSocketPath({ env: process.env })` (same origin as `defaultSocketPathFactory` of `windowsCuaHelperHostSupport.ts`, import path `@pixcode/pixcode-cua/broker/socketPath`, copy the existing import of this file).
  - `resolveStableCuaWinRecipe(): Promise<StableCuaWinRecipe | null>`——`{ command, entryPath, root, addonPath, commandEnv }`; Internal `resolveWindowsCuaRuntime()` (`#src/cua-permission-broker/windowsCuaDevRuntime.js`), cached successfully, returns null and warn on failure Once; concurrent calls share the same in-flight promise.

- [ ] **Step 1: Write failing tests**

```ts
import { afterEach, describe, expect, it, vi } from "vitest";

const { getStableCuaPipeName, __resetStableCuaTransportForTest } =
  await import("../src/cua-permission-broker/stableCuaTransport.js");

describe("stableCuaTransport", () => {
  afterEach(() => __resetStableCuaTransportForTest());

  it("mints one pipe name per process and returns it forever", () => {
    const first = getStableCuaPipeName();
    expect(first).toBeTruthy();
    expect(getStableCuaPipeName()).toBe(first);
  });

  it("returns null recipe when runtime resolution fails", async () => {
    vi.doMock("../src/cua-permission-broker/windowsCuaDevRuntime.js", () => ({
      resolveWindowsCuaRuntime: vi.fn().mockRejectedValue(new Error("unsupported-platform")),
    }));
    const { resolveStableCuaWinRecipe } =
      await import("../src/cua-permission-broker/stableCuaTransport.js");
    expect(await resolveStableCuaWinRecipe()).toBeNull();
    vi.doUnmock("../src/cua-permission-broker/windowsCuaDevRuntime.js");
  });
});
```

- [ ] **Step 2: Run test to confirm failure**

Run: `pnpm vitest run packages/services/test/stableCuaTransport.test.ts`
Expected: FAIL (module does not exist).

- [ ] **Step 3: Implementation**

```ts
import { mintBrokerSocketPath } from "@pixcode/pixcode-cua/broker/socketPath";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import { resolveWindowsCuaRuntime } from "#src/cua-permission-broker/windowsCuaDevRuntime.js";

const logger = createServiceLogger("stable-cua-transport");

export interface StableCuaWinRecipe {
  command: string;
  entryPath: string;
  root: string;
  addonPath: string;
  commandEnv: Record<string, string>;
}

let stablePipeName: string | null = null;
let recipePromise: Promise<StableCuaWinRecipe | null> | null = null;

export function getStableCuaPipeName(): string {
  stablePipeName ??= mintBrokerSocketPath({ env: process.env });
  return stablePipeName;
}

export function resolveStableCuaWinRecipe(): Promise<StableCuaWinRecipe | null> {
  recipePromise ??= resolveWindowsCuaRuntime()
    .then((runtime) => ({
      command: runtime.command,
      entryPath: runtime.entryPath,
      root: runtime.root,
      addonPath: runtime.addonPath,
      commandEnv: runtime.commandEnv,
    }))
    .catch((error: unknown) => {
      logger.warn(
        undefined,
        `Windows CUA helper recipe unavailable: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    });
  return recipePromise;
}

export function __resetStableCuaTransportForTest(): void {
  stablePipeName = null;
  recipePromise = null;
}
```

- [ ] **Step 4: Run the test to confirm it passed**

Run: `pnpm vitest run packages/services/test/stableCuaTransport.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/services/src/cua-permission-broker/stableCuaTransport.ts packages/services/test/stableCuaTransport.test.ts
git commit -m "$(cat <<'EOF'
feat(services): add process-stable CUA pipe name and win recipe cache

Why:
- Win32 lazy startup requires the pipe name injected by spawn env and the actual bind name of the helper
  Consistent (spec invariant 5), and recipe parsing results are reused across spawns

What:
- getStableCuaPipeName process-level singleton (mintBrokerSocketPath one-time casting)
- resolveStableCuaWinRecipe wraps resolveWindowsCuaRuntime, cached successfully,
  Fail warn once and return null (fail-closed is handled by spawn env branch)

Risk:
- Purely new module, no consumer; single test covers singleton and failure path
EOF
)"
```

---

### Task 5: z-code——spawn env win32 lazy branch

**Files:**

- Modify: `packages/services/src/node.ts:2175-2225` (Task 1 modified block)
- Test: `packages/services/test/agentProxyEnv.test.ts`

**Interfaces:**

- Consumes: `getStableCuaPipeName` / `resolveStableCuaWinRecipe` of Task 4; existing `resolveBrokerSocketPath`, `BROKER_SOCKET_ENV`, `PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY`, `BROKER_UNAVAILABLE_ENV`, `randomBytes`.
- Produces: win32 spawn no longer calls `getOrCreateDefaultCuaProductHelper`; env contains `PIXCODE_CUA_BROKER_SOCKET`, `PIXCODE_CUA_PLUGIN_AUTHORITY`, `PIXCODE_CUA_WIN_HELPER_RECIPE`.

- [ ] **Step 1: Write a failure test (source-guard, first assert that the anchor point is not empty)**

Add the following to lazy describe in `agentProxyEnv.test.ts`:

```ts
it("keeps win32 spawn off the acquire path (MC-4)", () => {
  expect(spawnEnvStart).toBeGreaterThanOrEqual(0);
  const cuaBlock = source.slice(spawnEnvStart, spawnEnvStart + 6000);
  expect(cuaBlock).toContain("getStableCuaPipeName()");
  expect(cuaBlock.indexOf("getStableCuaPipeName()")).toBeLessThan(
    cuaBlock.indexOf("getOrCreateDefaultCuaProductHelper(context)"),
  );
  expect(cuaBlock).toContain("PIXCODE_CUA_WIN_HELPER_RECIPE");
});
```

(The `getOrCreateDefaultCuaProductHelper(context)` literal no longer appears within the resolveSpawnEnv block - the LessThan assertion is naturally valid and semantically correct when indexOf returns -1.)

- [ ] **Step 2: Run test to confirm failure**

Run: `pnpm vitest run packages/services/test/agentProxyEnv.test.ts`
Expected: FAIL.

- [ ] **Step 3: Rewrite the spawn env CUA block**

After Task 1 is modified, the helper selection and subsequent consumption are deleted as a whole (no more transition state):

- Delete the three variables `peekedHelper`, `helper`, `cuaProductHelperHost` and the `cuaProductHelperWorkspaceRegistry.setEnabled(context, Boolean(cuaProductHelperHost))` line;
- Delete the two branches `else if (cuaProductHelperHost && helper) { …buildCuaProductHelperAgentEnv… }` and `else if (cuaPluginEnabled && defaultCuaProductHelperLifecycle.disposed)` (the call point of `buildCuaProductHelperAgentEnv` disappears, and the function body is left to be deleted by Task 8).

The lazy injection branch is changed to be universal for both platforms (replacing the existing `if (!helper && cuaPluginEnabled && process.platform === "darwin")` block):

```ts
let cuaProductHelperEnv: Record<string, string> = {};
if (
  !helper &&
  cuaPluginEnabled &&
  (process.platform === "darwin" || process.platform === "win32")
) {
  const brokerSocket =
    process.platform === "win32" ? getStableCuaPipeName() : resolveBrokerSocketPath();
  cuaProductHelperEnv = {
    [BROKER_SOCKET_ENV]: brokerSocket,
    [PIXCODE_CUA_PLUGIN_AUTHORITY_ENV_KEY]: randomBytes(16).toString("hex"),
  };
  if (process.platform === "win32") {
    const recipe = await resolveStableCuaWinRecipe();
    if (recipe) {
      cuaProductHelperEnv["PIXCODE_CUA_WIN_HELPER_RECIPE"] = JSON.stringify({
        ...recipe,
        hostPid: process.pid,
      });
    } else {
      cuaProductHelperEnv = {
        [BROKER_UNAVAILABLE_ENV]: "broker_unavailable: windows helper recipe could not be resolved",
      };
    }
  }
  cuaProductHelperWorkspaceRegistry.setEnabled(context, false);
}
```

Subsequent `else if (cuaProductHelperHost && helper) { …buildCuaProductHelperAgentEnv… }` and other branches have been deleted along with the variables (see above). `randomBytes` is already used in the current lazy branch (node.ts:2203), no need to add import. Add imports at the top: `getStableCuaPipeName`, `resolveStableCuaWinRecipe` (`#src/cua-permission-broker/stableCuaTransport.js`).

- [ ] **Step 4: Run tests and affected areas**

Run: `pnpm vitest run packages/services/test/agentProxyEnv.test.ts packages/services/test/cuaPermissionBrokerProductAgentEnv.test.ts`
Expected: agentProxyEnv PASS; cases that directly test spawn injection into the old path in cuaPermissionBrokerProductAgentEnv (such as "injects the Helper broker socket, token and plugin authority...", "marks pixcode-cua unavailable..." series) are expected to turn red - these belong to Task 8 Convergence range, **This step allows existing reds**, but it must be confirmed one by one that the red cause is "the measured path has been deleted", record the list, and there must be no other reds.

- [ ] **Step 5: typecheck/lint**

Run: `pnpm typecheck && pnpm lint && pnpm architecture:check --changed`
Expected: Green (`buildCuaProductHelperAgentEnv` is still exported and continuously referenced by this task).

- [ ] **Step 6: Commit**

```bash
git add packages/services/src/node.ts packages/services/test/agentProxyEnv.test.ts
git commit -m "$(cat <<'EOF'
feat(services): inject stable CUA credentials at win32 spawn without IO

Why:
- win32 spawn originally await acquire + waitForTransport(1s), and the grace race
  Waiting for a complete startup instead of the tuple that is actually needed (structural waste)

What:
- win32 spawn constant injection stable pipe name + spawn casting authority + fork recipe env;
  Recipe parsing failed fail-closed to BROKER_UNAVAILABLE
- spawn no longer acquires the managed host; the darwin branch continues to use Task 1’s stable socket injection

Risk:
- Directly test the old spawn injection path in cuaPermissionBrokerProductAgentEnv.test.ts
  case temporarily red, Task 8 converges uniformly (list has been recorded)
EOF
)"
```

---

### Task 6: z-code——getStatus win32 alignment (MC-9)

**Files:**

- Modify: `packages/services/src/node.ts:1894-1971` (getStatus) and `node.ts:1037-1055` (mintSocketPath is injected at the creation of win32 host)

**Interfaces:**

- Consumes: `getStableCuaPipeName` of Task 4; existing `probeStableCuaHelperSocket`, `getOrCreateDefaultCuaProductHelper`, `callBrokerMethod`.
- Produces: win32 getStatus = probe → host fork (stable pipe) → permission_status true → idle downgrade.

> Note: `getStatus` is a closure in `createNodeServices`, and none of the tests in this file directly access it (test list can prove it);
> There is no single test in this task, and the behavior verification belongs to the real machine list of Task 9 (the getStatus behavior on the darwin side remains unchanged along M7, and there is no real machine on the win32 side).

- [ ] **Step 1: Implementation**

1. Add `mintSocketPath: () => getStableCuaPipeName()` to the options of `createWindowsCuaHelperHost({…})` in `node.ts:1037-1055` (passed in through the win32 branch of `createDefaultCuaProductHelper`, keeping the remaining options unchanged).
2. Platform short-circuit replacement at the beginning of getStatus:

```ts
if (process.platform !== "darwin" && process.platform !== "win32") {
  return {
    available: false,
    reason: "CUA permissions are only available on macOS and Windows.",
  };
}
```

3. The darwin-exclusive `launchStandaloneCuaHelperForStatus` call site (about 1929-1932) is changed to platform dispatch:

```ts
let stable = await probeStableCuaHelperSocket();
if (!stable) {
  stable =
    process.platform === "darwin"
      ? await launchStandaloneCuaHelperForStatus()
      : await launchWindowsCuaHelperForStatus();
}
```

4. Added `launchWindowsCuaHelperForStatus` (placed after `launchStandaloneCuaHelperForStatus`, same-level closure):

```ts
const launchWindowsCuaHelperForStatus = async (): Promise<string | null> => {
  try {
    const managed = await getOrCreateDefaultCuaProductHelper(undefined);
    if (managed) void managed.host.start().catch(() => {});
  } catch {
    // Pull up best-effort; failure will be uniformly downgraded by the following polling timeout.
  }
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const ready = await probeStableCuaHelperSocket();
    if (ready) return ready;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return null;
};
```

(`probeStableCuaHelperSocket` uses `createConnection`, and named pipe is also applicable, no need to change.)

- [ ] **Step 2: Verify that there is no regression**

Run: `pnpm typecheck && pnpm lint && pnpm architecture:check --changed && pnpm vitest run packages/services/test/cuaPermissionBrokerProductAgentEnv.test.ts`
Expected: Green (red is still limited to the list recorded in Task 5; no new tests are added for this task, and behavioral verification belongs to the actual machine of Task 9).

- [ ] **Step 3: Commit**

```bash
git add packages/services/src/node.ts
git commit -m "$(cat <<'EOF'
feat(services): serve win32 CUA permission status via stable pipe

Why:
- The win32 settings page previously directly returned "only available on macOS", and users could not get any status;
  Lazy startup specification §3.5 requires the two platforms to unify probe→pull up on demand→true value→idle downgrade

What:
- getStatus supports win32: probe stable pipe, otherwise managed host fork (injection
  stable mintSocketPath, the same pipe as the SDK self-pulling convergence), downgraded after 5s polling idle:true
- Platform short circuit changed to darwin+win32 whitelist

Risk:
- getStatus is a services closure and has no single test touch surface (no existing tests directly test it);
  Windows real machine has not been verified (development machine macOS), MC-9 is returned to the real machine list, MR marked
EOF
)"
```

---

### Task 7: z-code——producer pin bump

**Files:**

- Modify (script automatic): `apps/pixcode-cli/packages/pixcode-cua-plugin/upstream.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, etc. bump script touch surfaces.

- [ ] **Step 1: Confirm that the producer branch has been pushed**

Run: `git -C /Users/dev/.codex/worktrees/cua-refactor/pixcode-cua ls-remote origin feat/win-lazy-fork`
Expected: Output remote ref and complete sha (Task 3 has been pushed).

- [ ] **Step 2: Atomic bump (full 40-bit sha)**

```bash
export PIXCODE_CUA_REPO=/Users/dev/.codex/worktrees/cua-refactor/pixcode-cua
pnpm --filter @pixcode/pixcode-cua-plugin bump:producer <full 40-bit sha from previous step>
```

**It is forbidden** to manually change the SHA of `pnpm-workspace.yaml` (`check-cua-baseline.mjs` will reject it), **It is forbidden** to change the short prefix.

- [ ] **Step 3: Installation and Verification**

```bash
pnpm install --frozen-lockfile && pnpm typecheck && pnpm lint && pnpm architecture:check --changed
```

- [ ] **Step 4: Commit**

```bash
git add apps/pixcode-cli/packages/pixcode-cua-plugin/upstream.json pnpm-workspace.yaml pnpm-lock.yaml
# Based on the list of files actually changed by the bump script (confirm one by one with git status and only submit the script products)
git commit -m "$(cat <<'EOF'
chore(cua): bump pixcode-cua producer for win32 lazy fork

Why:
- The SDK fork capability of lazy start win32 branch and warmHelper deletion are both in producer
  feat/win-lazy-fork, need to pin to this commit

What:
- Synchronize pin/lock/contract via bump:producer atomic command and self-verify

Risk:
- The script self-verification passed; producer CI verified on the remote branch
EOF
)"
```

---

### Task 8: z-code - Remove spawn side bodies and test convergence

**Files:**

- Modify: `packages/services/src/node.ts` (`buildCuaProductHelperAgentEnv` 1123-1281, constant 566, related import)
- Modify: `packages/services/test/cuaPermissionBrokerProductAgentEnv.test.ts` (redlist of convergence Task 5 records)

**Interfaces:**

- Produces: `buildCuaProductHelperAgentEnv` removed from node.ts export surface; `CUA_PRODUCT_HELPER_SPAWN_READY_DEADLINE_MS` removed. `getOrCreateDefaultCuaProductHelper` is reserved (getStatus/restartHelper/resolver is still used).

- [ ] **Step 1: Locate all references**

Run:

```bash
rg -n "buildCuaProductHelperAgentEnv|CUA_PRODUCT_HELPER_SPAWN_READY_DEADLINE_MS|trackCuaProductHelperStartup|cuaProductHelperAgentEnvRetryAt|cuaProductHelperReservedSpawns|cuaProductHelperTransportSpawns" packages/ apps/ --type ts | rg -v node_modules
```

Expected: node.ts definition + cuaPermissionBrokerProductAgentEnv.test.ts test. If other consumers (such as desktop main) appear, stop and verify - spec assumes that there are no other consumers. If the assumption is not true, upgrade instead of forcibly deleting.

- [ ] **Step 2: Delete implementation and constants**

Delete the entire function of `buildCuaProductHelperAgentEnv`, `CUA_PRODUCT_HELPER_SPAWN_READY_DEADLINE_MS` Constants, and companion symbols that exist only for it (`trackCuaProductHelperStartup`, `cuaProductHelperAgentEnvRetryAt`, `cuaProductHelperReservedSpawns`, `cuaProductHelperTransportSpawns`, `CUA_PRODUCT_HELPER_AGENT_ENV_RETRY_MS` - according to the Step 1 list, are still used by getStatus/restart References retained).

- [ ] **Step 3: Test for convergence**

The red list recorded in Task 5 is processed one by one: the cases that directly test the deleted functions are deleted; the cases that test the resolver/lifecycle behavior and are still valid are retained and the fixtures are modified (for example, the marker-related cases are changed to only test the resolver side semantics). **Every time a case is deleted, list the name in the commit body**.

- [ ] **Step 4: Full verification**

Run: `pnpm typecheck && pnpm lint && pnpm architecture:check --changed && pnpm vitest run packages/services/test`
Expected: All green.

- [ ] **Step 5: Commit**

```bash
git add -A packages/services
git commit -m "$(cat <<'EOF'
refactor(services): remove the spawn-path helper wait machinery

Why:
- After the lazy start specification is implemented, buildCuaProductHelperAgentEnv and its wait/probe/marker
  All consumers are unreachable (darwin Task 1 and win32 Task 5 have been cut away)

What:
- Removed buildCuaProductHelperAgentEnv, SPAWN_READY_DEADLINE constants and just for it
  Existing companion state; convergence corresponding test case: <itemize deleted case names>

Risk:
- getOrCreateDefaultCuaProductHelper reserved (getStatus/restart/resolver consumption);
  services full single test/typecheck/lint/arch green
EOF
)"
```

---

### Task 9: End-to-end native verification (darwin actual measurement + Windows annotation)

**Files:** No code changes.

- [ ] **Step 1: darwin real machine cold start verification (MC-1/2/3)**

```bash
PIXCODE_CUA_DEV_MODE=1 pnpm run dev:desktop
```

Press [Run CUA Helper locally](../../docs/cua-permission-broker/local-dev-helper-runbook.md) to verify:

1. After the app is started, there is no "PixCode Computer Use" process in Activity Monitor (lazy startup is not triggered).
2. Open a new dialog to let the model adjust computer-use → Helper process appear and the call is successful (MC-2).
3. After completing the permission authorization flow on the settings page, spawn the new agent → `PIXCODE_CUA_BROKER_SOCKET` in the new agent env is a stable path rather than random (MC-3; you can check with the dev log).

- [ ] **Step 2: desktop E2E evaluation**

Evaluate by [.agents/skills/e2e-case-lifecycle/SKILL.md](../../.agents/skills/e2e-case-lifecycle/SKILL.md)
`docs/testing/cua-e2e-case-catalog.md` Whether the case needs to be added/revised (the spawn timing assertion cannot be observed at the E2E layer is truthfully marked; all Windows paths are marked "to be implemented on Windows real machine").

- [ ] **Step 3: Summarize unverified items**

Listed in the final MR description: Windows full link (fork/pipe/setting page/MC-4~7/9) is waiting for the actual machine; producer CI job status; local machine verified list.

---

### Task 10: Closing - spec status and push

**Files:**

- Modify: `docs/cua-permission-broker/2026-09-21-cua-helper-lazy-startup-spec.md` (the status section is changed to Implemented + actual measurement conclusion)

- [ ] **Step 1: Update spec §Status**

The status is changed to "MR1/MR2 has been implemented; darwin has passed the actual test (MC-1/2/3); Windows is waiting for the actual machine (MC-4~9)" and the date is attached.

- [ ] **Step 2: Final verification + push**

```bash
pnpm typecheck && pnpm lint && pnpm architecture:check --changed
git add docs/cua-permission-broker/2026-09-21-cua-helper-lazy-startup-spec.md
git commit -m "docs(cua): mark lazy startup spec implemented for mac"
git push
```

MR creation is decided by the user (start separately when following the pixcode-mr process).
