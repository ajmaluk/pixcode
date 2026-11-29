# Bash Session Startup Script Snapshot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Introduce PixCode-native's session-level Bash startup `.sh` snapshot file, allowing the Bash tool to source a script file generated internally by PixCode and materialized by session/hash before executing the model command.

**Architecture:** The first version only does the `.sh` startup snapshot infrastructure without reopening find/grep alias, changing the main agent provider-visible system prompt, or changing the current tool exposure policy. `core` is only responsible for generating the internal startup descriptor; `adapters` is responsible for safely materializing the descriptor into a `.sh` file and source it; in the future, the embedded search prelude can be accessed as a content fragment of the same startup script, instead of continuing to be inline spliced ​​before each command.

**Tech Stack:** TypeScript, Vitest, `@pixcode/contracts`, `@pixcode/core`, `@pixcode/adapters`, PixCode Bash tool execution boundary.

## Global Constraints

- This plan only implements option 2: PixCode-native true `.sh` startup snapshot, and does not implement `ARGV0=bfs/ugrep` self-distribution.
- Do not re-enable `find()` / `grep()` alias runtime injection; `shouldInjectEmbeddedSearchBashPrelude()` continues to return `false`.
- provider-visible content constant:main agent system prompt No new addition shell snapshot copywriting,tools description / exposure There will be no changes to this plan.
- Bash startup script content can only come from PixCode internal builder; it is forbidden to accept hooks, user input or model commands to directly write to the startup script field.
- CMD and `legacy-shell` do not source `.sh` startup script; POSIX and Git Bash only source.
- The source script path under Git Bash must be converted to Git Bash path.
- The materialized path of the `.sh` file must be located under the PixCode storage/output root, isolated by session, and the file permissions should be limited to owner read/write as much as possible.
- The startup script must be side-effect free unless the internal builder explicitly appends function definitions; the default content of the first version only contains comments/guards and does not change user command behavior.
- Do not persist the absolute `.sh` file path to the session store; it will be rematerialized by the adapter according to the descriptor/content hash after resume.
- No automatic commit or push; leave it to the user for review after execution is completed.

---

## Current State

Currently there are two layers of related capabilities, but there is no real `.sh` snapshot file yet:

- session shell selection snapshot: `apps/pixcode-cli/packages/core/src/runtime/methods/session-shell-environment.ts`
  - Fixed `ExecutionShellSelection` used by the current session.
  - Settings switching shell only affects new sessions.
  - Resume from `runtime:bash_shell_selection` session entry when resume.
- inline Bash prelude: `apps/pixcode-cli/packages/adapters/src/exec/embedded-search-prelude.ts`
  - Currently, embedded search prelude inline can be spelled into command.
  - But runtime injection is turned off via `apps/pixcode-cli/packages/core/src/embedded-search/shell.ts`.

The goal of this plan is to evolve Bash startup from "inline command prefix" to "adapter materializes `.sh` file, then source file", and keeps the current behavior unchanged by default.

## Target Shape

The Bash command before execution conceptually becomes:

```sh
. '/path/to/pixcode/session-startup/<script-id>-<hash>.sh'
<model command>
```

Core interface:

```ts
export interface ExecutionBashStartupScript {
  kind: "session-script";
  id: string;
  content: string;
}
```

The adapter materializer is responsible for:

```ts
export function materializeBashStartupScript(
  startup: ExecutionBashStartupScript,
  options: BashStartupScriptMaterializeOptions,
): MaterializedBashStartupScript | undefined;
```

The core Bash handler is responsible for attaching the session startup descriptor to the Bash tool request:

```ts
bashStartup: createBashSessionStartupScript({
  sessionId: context.sessionId,
});
```

The first version of startup content is a no-op header; if the future embedded prelude flag is turned on, the adapter will merge the embedded search function content into the same `.sh` file.

---

## File Structure

- Modify: `apps/pixcode-cli/packages/contracts/src/interfaces/execution.port.ts`
  - Added `ExecutionBashStartupScript` and `ExecutionRequest.bashStartup`.
- Create: `apps/pixcode-cli/packages/core/src/tool/handlers/bash-startup.ts`
  - Generate session startup descriptor dedicated to Bash tool.
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts`
  - Comes with `bashStartup` in `createExecutionRequest()`.
- Create: `apps/pixcode-cli/packages/adapters/src/exec/bash-startup-script.ts`
  - Materialize startup `.sh` file, generate source command, handle POSIX/Git Bash/CMD differences.
- Modify: `apps/pixcode-cli/packages/adapters/src/exec/embedded-search-prelude.ts`
  - Tear out the prelude content builder and keep existing `applyEmbeddedSearchPrelude()` compatibility tests.
- Modify: `apps/pixcode-cli/packages/adapters/src/exec/index.ts`
  - Apply startup script source before cwd capture; preserve existing output root logic.
- Create: `apps/pixcode-cli/packages/adapters/tests/bash-startup-script.test.ts`
  - Override materialize/source/quoting/Git Bash/CMD skip.
- Modify: `apps/pixcode-cli/packages/adapters/tests/embedded-search-prelude.test.ts`
  - Added content builder merge semantics.
- Modify: `apps/pixcode-cli/packages/adapters/tests/exec.test.ts`
  - Add real shell source `.sh` to execute integration tests.
- Modify: `apps/pixcode-cli/packages/core/tests/bash-handler.test.ts`
  - Override Bash request with no-op startup descriptor and without embedded prelude.
- Modify: `apps/pixcode-cli/packages/core/tests/embedded-search-shell.test.ts`
  - Confirm that alias injection is still disabled.
- Modify: `docs/runtime-tools/bash-effective-shell-snapshot.md`
  - Added contract description for session startup `.sh` snapshot.

---

### Task 1: Add Execution Bash Startup Contract

**Files:**

- Modify: `apps/pixcode-cli/packages/contracts/src/interfaces/execution.port.ts`

**Interfaces:**

- Produces: `ExecutionBashStartupScript`
- Produces: `ExecutionRequest.bashStartup?: ExecutionBashStartupScript`
- Consumes: existing `ExecutionRequest`, `ExecutionEmbeddedSearchPrelude`

- [ ] **Step 1: Add the contract type**

In `apps/pixcode-cli/packages/contracts/src/interfaces/execution.port.ts`, insert the new interface after `ExecutionEmbeddedSearchPrelude`:

```ts
export interface ExecutionBashStartupScript {
  /**
   * Internal Bash startup script generated by PixCode. The adapter materializes
   * this into a session/hash-scoped .sh file and sources it before the Bash
   * tool command. This must never accept user hook or model-provided content.
   */
  kind: "session-script";
  /** Stable logical script id. The adapter sanitizes this before using it in paths. */
  id: string;
  /** Complete script content generated by internal builders. */
  content: string;
}
```

- [ ] **Step 2: Add request field**

In the same file, add this field to `ExecutionRequest` after `bashPrelude`:

```ts
  /**
   * Internal Bash startup script used by the Bash tool only. The adapter may
   * materialize this to a .sh file and source it before command execution.
   * This must not be accepted from hooks or generic command runners.
   */
  bashStartup?: ExecutionBashStartupScript;
```

- [ ] **Step 3: Keep `bashPrelude` compatible**

Do not remove `bashPrelude` in this task. It remains the structured embedded-search input so the adapter can later combine it into the same startup script.

- [ ] **Step 4: Run contracts typecheck**

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/contracts typecheck
```

Expected: command exits 0.

---

### Task 2: Add Core Bash Startup Descriptor Builder

**Files:**

- Create: `apps/pixcode-cli/packages/core/src/tool/handlers/bash-startup.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts`
- Test: `apps/pixcode-cli/packages/core/tests/bash-handler.test.ts`
- Test: `apps/pixcode-cli/packages/core/tests/embedded-search-shell.test.ts`

**Interfaces:**

- Consumes: `SessionId`
- Produces: `createBashSessionStartupScript(input): ExecutionBashStartupScript`
- Produces: Bash `ExecutionRequest.bashStartup`

- [ ] **Step 1: Add failing Bash handler assertion**

In `apps/pixcode-cli/packages/core/tests/bash-handler.test.ts`, extend the existing Bash execution request test or add a focused test:

```ts
it("attaches a session Bash startup script without enabling embedded search aliases", async () => {
  const executionRequests: ExecutionRequest[] = [];
  const executionPort = createRecordingExecutionPort({
    onRun: (request) => {
      executionRequests.push(request);
      return createCompletedExecutionResult({ stdout: "ok\n" });
    },
  });

  await bashHandler(
    { command: "echo ok" },
    createBashToolContext({
      executionPort,
      sessionId: "session-startup-test" as SessionId,
    }),
  );

  expect(executionRequests).toHaveLength(1);
  expect(executionRequests[0]?.bashStartup).toMatchObject({
    kind: "session-script",
    id: "session-startup-test:bash-startup",
  });
  expect(executionRequests[0]?.bashStartup?.content).toContain(
    "Generated by PixCode for Bash tool session startup.",
  );
  expect(executionRequests[0]?.bashPrelude).toBeUndefined();
});
```

Use the local helper names that already exist in `bash-handler.test.ts`; if the helper names differ, keep the same assertion shape and wire it into the existing test fixture.

- [ ] **Step 2: Run the focused test and verify failure**

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/core exec vitest run tests/bash-handler.test.ts -t "attaches a session Bash startup script"
```

Expected: fails because `bashStartup` is not populated yet.

- [ ] **Step 3: Create descriptor builder**

Create `apps/pixcode-cli/packages/core/src/tool/handlers/bash-startup.ts`:

```ts
import type { ExecutionBashStartupScript, SessionId } from "@pixcode/contracts";

export function createBashSessionStartupScript(input: {
  sessionId: SessionId;
}): ExecutionBashStartupScript {
  return {
    kind: "session-script",
    id: `${input.sessionId}:bash-startup`,
    content: [
      "# Generated by PixCode for Bash tool session startup.",
      "# This file is sourced before each Bash tool command in this session.",
      "# It is intentionally side-effect free unless internal builders append functions.",
      "",
    ].join("\n"),
  };
}
```

- [ ] **Step 4: Wire Bash handler**

In `apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts`, import the builder:

```ts
import { createBashSessionStartupScript } from "./bash-startup.js";
```

Then add `bashStartup` inside `createExecutionRequest()`:

```ts
    bashStartup: createBashSessionStartupScript({
      sessionId: context.sessionId,
    }),
```

Keep the existing `bashPrelude` conditional unchanged:

```ts
    ...(bashPrelude ? { bashPrelude } : {}),
```

- [ ] **Step 5: Confirm embedded search alias flag remains disabled**

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/core exec vitest run tests/embedded-search-shell.test.ts
```

Expected: passes and still asserts `shouldInjectEmbeddedSearchBashPrelude()` is `false`.

- [ ] **Step 6: Run Bash handler tests**

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/core exec vitest run tests/bash-handler.test.ts
```

Expected: all Bash handler tests pass.

---

### Task 3: Materialize `.sh` Startup Script in Adapter

**Files:**

- Create: `apps/pixcode-cli/packages/adapters/src/exec/bash-startup-script.ts`
- Test: `apps/pixcode-cli/packages/adapters/tests/bash-startup-script.test.ts`

**Interfaces:**

- Consumes: `ExecutionBashStartupScript`
- Consumes: `ExecutionShellDialect | "legacy-shell"`
- Produces: `materializeBashStartupScript()`
- Produces: `applyBashStartupScriptSource()`

- [ ] **Step 1: Add materializer tests**

Create `apps/pixcode-cli/packages/adapters/tests/bash-startup-script.test.ts`:

```ts
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyBashStartupScriptSource,
  materializeBashStartupScript,
} from "../src/exec/bash-startup-script.js";

describe("bash startup script materializer", () => {
  it("writes a hash-scoped script and sources it before the command", () => {
    const rootDir = mkdtempSync(join(tmpdir(), "pixcode-bash-startup-"));
    try {
      const materialized = materializeBashStartupScript(
        {
          kind: "session-script",
          id: "session/with spaces:bash-startup",
          content: "pixcode_startup_marker() { echo startup-ok; }\n",
        },
        {
          rootDir,
          sessionId: "session/with spaces",
          shellDialect: "posix",
        },
      );

      expect(materialized).toBeDefined();
      expect(materialized?.path).toContain("session-with-spaces");
      expect(readFileSync(materialized!.path, "utf8")).toBe(
        "pixcode_startup_marker() { echo startup-ok; }\n",
      );
      expect(statSync(materialized!.path).isFile()).toBe(true);

      const command = applyBashStartupScriptSource("pixcode_startup_marker", materialized!);
      expect(command).toBe(`. '${materialized!.path}'\npixcode_startup_marker`);
    } finally {
      rmSync(rootDir, { force: true, recursive: true });
    }
  });

  it("skips CMD and legacy shell dialects", () => {
    const rootDir = mkdtempSync(join(tmpdir(), "pixcode-bash-startup-"));
    try {
      for (const shellDialect of ["cmd", "legacy-shell"] as const) {
        expect(
          materializeBashStartupScript(
            {
              kind: "session-script",
              id: "startup",
              content: "echo no\n",
            },
            {
              rootDir,
              sessionId: "session",
              shellDialect,
            },
          ),
        ).toBeUndefined();
      }
    } finally {
      rmSync(rootDir, { force: true, recursive: true });
    }
  });

  it("converts materialized Windows paths for Git Bash source commands", () => {
    const materialized = {
      path: "C:\\Users\\me\\AppData\\Local\\PixCode\\startup.sh",
      shellPath: "/c/Users/me/AppData/Local/PixCode/startup.sh",
    };

    expect(applyBashStartupScriptSource("echo ok", materialized)).toBe(
      ". /c/Users/me/AppData/Local/PixCode/startup.sh\necho ok",
    );
  });
});
```

- [ ] **Step 2: Run tests and verify failure**

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters exec vitest run tests/bash-startup-script.test.ts
```

Expected: fails because `bash-startup-script.ts` does not exist.

- [ ] **Step 3: Implement materializer**

Create `apps/pixcode-cli/packages/adapters/src/exec/bash-startup-script.ts`:

```ts
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ExecutionBashStartupScript, ExecutionShellDialect } from "@pixcode/contracts";
import { windowsPathToGitBashPath } from "@pixcode/contracts";

type StartupShellDialect = ExecutionShellDialect | "legacy-shell";

export interface BashStartupScriptMaterializeOptions {
  rootDir: string;
  sessionId: string;
  shellDialect?: StartupShellDialect;
}

export interface MaterializedBashStartupScript {
  path: string;
  shellPath: string;
}

export function materializeBashStartupScript(
  startup: ExecutionBashStartupScript | undefined,
  options: BashStartupScriptMaterializeOptions,
): MaterializedBashStartupScript | undefined {
  if (!startup || startup.kind !== "session-script") return undefined;
  if (!supportsBashStartupScript(options.shellDialect)) return undefined;
  if (startup.content.length === 0) return undefined;

  const sessionDir = join(options.rootDir, "bash-startup", sanitizePathSegment(options.sessionId));
  mkdirSync(sessionDir, { recursive: true });

  const hash = hashContent(startup.content);
  const fileName = `${sanitizePathSegment(startup.id)}-${hash}.sh`;
  const path = join(sessionDir, fileName);

  if (!existsSync(path) || readFileSync(path, "utf8") !== startup.content) {
    writeFileSync(path, startup.content, { encoding: "utf8", mode: 0o600 });
    try {
      chmodSync(path, 0o600);
    } catch {
      // Windows may not preserve POSIX mode bits; the file remains in PixCode-owned storage.
    }
  }

  return {
    path,
    shellPath: options.shellDialect === "git-bash" ? windowsPathToGitBashPath(path) : path,
  };
}

export function applyBashStartupScriptSource(
  command: string,
  materialized: MaterializedBashStartupScript | undefined,
): string {
  if (!materialized) return command;
  return [`. ${shellQuote(materialized.shellPath)}`, command].join("\n");
}

function supportsBashStartupScript(shellDialect: StartupShellDialect | undefined): boolean {
  return shellDialect === "posix" || shellDialect === "git-bash";
}

function hashContent(content: string): string {
  return createHash("sha256").update(content).digest("hex").slice(0, 16);
}

function sanitizePathSegment(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]+/gu, "-").replace(/^-+|-+$/gu, "") || "unknown";
}

function shellQuote(value: string): string {
  if (/^[A-Za-z0-9_/:=.,@%+-]+$/u.test(value)) return value;
  return `'${value.replaceAll("'", "'\\''")}'`;
}
```

- [ ] **Step 4: Run materializer tests**

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters exec vitest run tests/bash-startup-script.test.ts
```

Expected: all tests pass.

---

### Task 4: Wire Startup Script Into Node Execution Adapter

**Files:**

- Modify: `apps/pixcode-cli/packages/adapters/src/exec/index.ts`
- Test: `apps/pixcode-cli/packages/adapters/tests/exec.test.ts`
- Test: `apps/pixcode-cli/packages/adapters/tests/bash-startup-script.test.ts`

**Interfaces:**

- Consumes: `ExecutionRequest.bashStartup`
- Produces: Bash command whose first line sources the materialized startup script

- [ ] **Step 1: Add integration test for real shell source**

In `apps/pixcode-cli/packages/adapters/tests/exec.test.ts`, add a POSIX-only integration test near existing shell execution tests:

```ts
const posixOnly = process.platform === "win32" ? it.skip : it;

posixOnly("sources Bash startup script before executing the command", async () => {
  const outputRootDir = mkdtempSync(join(tmpdir(), "pixcode-exec-startup-"));
  try {
    const adapter = new NodeExecutionAdapter({
      outputRootDir,
      platform: process.platform,
      processEnv: process.env,
    });

    const result = await adapter.run({
      command: {
        mode: "shell",
        command: "pixcode_startup_marker",
        shellProfile: "posix-bash",
      },
      bashStartup: {
        kind: "session-script",
        id: "integration-startup",
        content: "pixcode_startup_marker() { echo startup-ok; }\n",
      },
      cwd: process.cwd(),
      timeoutMs: 30_000,
    });

    expect(result.status).toBe("completed");
    expect(result.stdout.text.trim()).toBe("startup-ok");
  } finally {
    rmSync(outputRootDir, { force: true, recursive: true });
  }
});
```

Add missing imports at the top if this file does not already have them:

```ts
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
```

- [ ] **Step 2: Run integration test and verify failure**

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters exec vitest run tests/exec.test.ts -t "sources Bash startup script"
```

Expected: fails because adapter does not source `bashStartup` yet.

- [ ] **Step 3: Import startup helpers in adapter**

In `apps/pixcode-cli/packages/adapters/src/exec/index.ts`, add:

```ts
import {
  applyBashStartupScriptSource,
  materializeBashStartupScript,
} from "./bash-startup-script.js";
```

- [ ] **Step 4: Replace inline-only prelude application with startup materialization**

In `NodeExecutionAdapter.spawnChild()`, after `resolvedCommand` is computed and before `createCwdCapturePlan(...)`, compute a request with startup applied:

```ts
const requestWithStartup = this.applyBashStartupToExecutionRequest(
  request,
  resolvedCommand.cwdDialect,
);
```

Then use `requestWithStartup` for cwd capture:

```ts
const capturePlan = createCwdCapturePlan(requestWithStartup, {
  dialect: resolvedCommand.cwdDialect,
  platform: this.platform,
});
```

Keep the later `resolveExecutionCommand(capturePlan.command, ...)` flow unchanged.

- [ ] **Step 5: Add private adapter method**

In `NodeExecutionAdapter`, add:

```ts
  private applyBashStartupToExecutionRequest(
    request: ExecutionRequest,
    cwdDialect: ExecutionShellDialect,
  ): ExecutionRequest {
    if (
      request.command.mode !== "shell" ||
      request.command.shellProfile !== "posix-bash"
    ) {
      return request;
    }

    const rootDir =
      this.options.outputRootDir ?? resolveDefaultOutputRootDir(this.options.processEnv);
    const sessionId = sanitizePathSegment(String(request.trace?.sessionId ?? "unknown-session"));
    const materialized = materializeBashStartupScript(request.bashStartup, {
      rootDir,
      sessionId,
      shellDialect: cwdDialect,
    });
    const command = applyBashStartupScriptSource(request.command.command, materialized);
    if (command === request.command.command) return request;

    return {
      ...request,
      command: {
        ...request.command,
        command,
      },
    };
  }
```

At this stage, leave `applyBashPreludeToExecutionRequest(...)` in the file. Task 5 will migrate embedded prelude content into the same materialization path.

- [ ] **Step 6: Run adapter startup tests**

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters exec vitest run tests/bash-startup-script.test.ts tests/exec.test.ts -t "startup"
```

Expected: startup-related tests pass.

---

### Task 5: Merge Embedded Prelude Content Into Startup Script Path

**Files:**

- Modify: `apps/pixcode-cli/packages/adapters/src/exec/embedded-search-prelude.ts`
- Modify: `apps/pixcode-cli/packages/adapters/src/exec/index.ts`
- Modify: `apps/pixcode-cli/packages/adapters/tests/embedded-search-prelude.test.ts`
- Modify: `apps/pixcode-cli/packages/adapters/tests/bash-startup-script.test.ts`

**Interfaces:**

- Produces: `buildEmbeddedSearchPreludeContent(prelude, options): string | undefined`
- Preserves: `applyEmbeddedSearchPrelude(command, prelude, options): string`

- [ ] **Step 1: Add content builder test**

In `apps/pixcode-cli/packages/adapters/tests/embedded-search-prelude.test.ts`, add:

```ts
it("can build prelude content without appending the user command", () => {
  const content = buildEmbeddedSearchPreludeContent({
    kind: "embedded-search",
    backend: {
      kind: "internal-cli",
      command: "pixcode",
      args: ["__internal-search"],
    },
  });

  expect(content).toContain("unalias find 2>/dev/null || true");
  expect(content).toContain('command pixcode __internal-search find "$@"');
  expect(content).not.toContain("grep needle file.txt");
});
```

Update the import:

```ts
import {
  applyEmbeddedSearchPrelude,
  buildEmbeddedSearchPreludeContent,
} from "../src/exec/embedded-search-prelude.js";
```

- [ ] **Step 2: Run test and verify failure**

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters exec vitest run tests/embedded-search-prelude.test.ts -t "build prelude content"
```

Expected: fails because `buildEmbeddedSearchPreludeContent` does not exist.

- [ ] **Step 3: Refactor embedded prelude builder**

In `apps/pixcode-cli/packages/adapters/src/exec/embedded-search-prelude.ts`, add:

```ts
export function buildEmbeddedSearchPreludeContent(
  prelude?: ExecutionEmbeddedSearchPrelude,
  options: EmbeddedSearchPreludeOptions = {},
): string | undefined {
  if (prelude?.kind !== "embedded-search") return undefined;
  if (!supportsPosixShellFunctionPrelude(options.shellDialect)) return undefined;

  const backend = normalizeBackendForShell(prelude.backend, options.shellDialect);
  return [
    "unalias find 2>/dev/null || true",
    "unalias grep 2>/dev/null || true",
    createFindFunction(backend),
    createGrepFunction(backend),
  ].join("\n");
}
```

Then rewrite `applyEmbeddedSearchPrelude()` as:

```ts
export function applyEmbeddedSearchPrelude(
  command: string,
  prelude?: ExecutionEmbeddedSearchPrelude,
  options: EmbeddedSearchPreludeOptions = {},
): string {
  const content = buildEmbeddedSearchPreludeContent(prelude, options);
  return content ? [content, command].join("\n") : command;
}
```

- [ ] **Step 4: Combine startup and embedded prelude content in adapter**

In `apps/pixcode-cli/packages/adapters/src/exec/index.ts`, import:

```ts
import { buildEmbeddedSearchPreludeContent } from "./embedded-search-prelude.js";
```

Then update `applyBashStartupToExecutionRequest()` to materialize combined content:

```ts
const embeddedPreludeContent = buildEmbeddedSearchPreludeContent(request.bashPrelude, {
  shellDialect: cwdDialect,
});
const startup =
  request.bashStartup || embeddedPreludeContent
    ? {
        kind: "session-script" as const,
        id: request.bashStartup?.id ?? "embedded-search-startup",
        content: [request.bashStartup?.content, embeddedPreludeContent]
          .filter((part): part is string => Boolean(part && part.length > 0))
          .join("\n"),
      }
    : undefined;

const materialized = materializeBashStartupScript(startup, {
  rootDir,
  sessionId,
  shellDialect: cwdDialect,
});
```

After this is wired, remove the old `applyBashPreludeToExecutionRequest()` call from `spawnChild()` so there is only one Bash startup path.

- [ ] **Step 5: Preserve current disabled behavior**

Confirm core still does not send `bashPrelude` while the flag is disabled:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/core exec vitest run tests/embedded-search-shell.test.ts tests/bash-handler.test.ts
```

Expected: tests pass and Bash request has `bashStartup` but no `bashPrelude`.

- [ ] **Step 6: Run adapter prelude tests**

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters exec vitest run tests/embedded-search-prelude.test.ts tests/bash-startup-script.test.ts
```

Expected: all tests pass.

---

### Task 6: Document Runtime Contract

**Files:**

- Modify: `docs/runtime-tools/bash-effective-shell-snapshot.md`
- Modify: `docs/superpowers/plans/2026-06-26-bash-session-startup-script-snapshot.md`

**Interfaces:**

- Produces: documented owner boundaries and acceptance criteria.

- [ ] **Step 1: Add `.sh` startup snapshot section**

In `docs/runtime-tools/bash-effective-shell-snapshot.md`, add a section after the existing session shell owner section:

```md
## Bash Startup `.sh` Snapshot

Bash tool execution may source a PixCode-generated session startup script before running the model command. This script is internal execution infrastructure; it is not provider-visible prompt content and does not change the tool schema.

- `core` produces an `ExecutionBashStartupScript` descriptor for Bash tool requests.
- `adapters` materializes the descriptor under PixCode-owned storage using a session/hash-scoped path.
- POSIX and Git Bash shells source the materialized `.sh` file before the user command.
- CMD and legacy shell fallback do not source `.sh` files.
- The startup script content must come only from PixCode internal builders.
- The first implementation keeps the script side-effect free; embedded search aliases remain disabled unless the dedicated runtime flag is changed.

This file path is not persisted as session state. Resume reconstructs the descriptor and lets the adapter materialize the script again.
```

- [ ] **Step 2: Add plan completion note**

At the bottom of this plan, update the execution status section after implementation:

```md
## Execution Notes

- Provider-visible main system prompt remained unchanged.
- Runtime find/grep alias injection remained disabled.
- Bash startup `.sh` file is sourced only for POSIX/Git Bash shell profiles.
```

- [ ] **Step 3: Run doc grep checks**

Run:

```bash
rg -n "Bash Startup `.sh` Snapshot|ExecutionBashStartupScript|embedded search aliases remain disabled" docs/runtime-tools/bash-effective-shell-snapshot.md docs/superpowers/plans/2026-06-26-bash-session-startup-script-snapshot.md
```

Expected: all three phrases are present in docs.

---

### Task 7: Final Verification

**Files:**

- No source edits unless verification exposes a concrete failure.

**Interfaces:**

- Consumes: all previous task outputs.
- Produces: review-ready working tree.

- [ ] **Step 1: Run focused tests**

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/contracts typecheck
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters exec vitest run tests/bash-startup-script.test.ts tests/embedded-search-prelude.test.ts tests/exec.test.ts
pnpm --dir apps/pixcode-cli --filter @pixcode/core exec vitest run tests/bash-handler.test.ts tests/embedded-search-shell.test.ts tests/context-builder.test.ts tests/main-tool-pool.test.ts tests/subagent-explore.test.ts
```

Expected: all commands exit 0.

- [ ] **Step 2: Run package typechecks**

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/contracts typecheck
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters typecheck
pnpm --dir apps/pixcode-cli --filter @pixcode/core typecheck
```

Expected: all commands exit 0.

- [ ] **Step 3: Run lint on touched source**

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters exec oxlint src/exec/bash-startup-script.ts src/exec/embedded-search-prelude.ts src/exec/index.ts
pnpm --dir apps/pixcode-cli --filter @pixcode/core exec oxlint src/tool/handlers/bash-startup.ts src/tool/handlers/bash.ts src/embedded-search/shell.ts
```

Expected: both commands exit 0.

- [ ] **Step 4: Confirm provider-visible prompt did not change**

Run:

```bash
git diff -- apps/pixcode-cli/packages/core/src/context apps/pixcode-cli/packages/core/src/context/sections apps/pixcode-cli/packages/core/tests/context-builder.test.ts
```

Expected: no diff caused by this plan. If there is a diff, it must be unrelated and already present before executing this plan.

- [ ] **Step 5: Confirm alias runtime remains disabled**

Run:

```bash
rg -n "const ENABLE_EMBEDDED_SEARCH_BASH_PRELUDE = false|shouldInjectEmbeddedSearchBashPrelude" apps/pixcode-cli/packages/core/src/embedded-search/shell.ts apps/pixcode-cli/packages/core/tests/embedded-search-shell.test.ts
```

Expected:

- `ENABLE_EMBEDDED_SEARCH_BASH_PRELUDE = false` is present.
- test still asserts `shouldInjectEmbeddedSearchBashPrelude()` returns `false`.

- [ ] **Step 6: Hygiene check**

Run:

```bash
git diff --check
git status --short
```

Expected:

- `git diff --check` exits 0.
- `git status --short` only shows intended files from this plan and any pre-existing user changes.

---

## Acceptance Criteria

- Bash tool requests include an internal `bashStartup` descriptor.
- Adapter materializes `bashStartup` to a `.sh` file under PixCode-owned storage.
- POSIX and Git Bash Bash-tool executions source the materialized script before the model command.
- CMD and legacy shell executions skip `.sh` startup sourcing.
- Git Bash receives a Git Bash-compatible source path.
- Existing embedded search prelude logic can produce script content, but runtime alias injection remains disabled by flag.
- Main agent provider-visible system prompt remains unchanged by this plan.
- `Glob/Grep` provider-visible tool exposure policy remains unchanged by this plan.
- No absolute startup script path is persisted to session store.
- Focused tests and typechecks pass.

## Self-Review Checklist

- [ ] No task changes provider-visible main system prompt.
- [ ] No task re-enables `find()` / `grep()` alias injection.
- [ ] `ExecutionBashStartupScript` is clearly internal-only.
- [ ] Adapter owns filesystem materialization and path conversion.
- [ ] Core does not import adapter prelude builders.
- [ ] `embedded-search-prelude.ts` remains backward compatible for existing tests.
- [ ] Startup script source happens before cwd capture wrapper so command execution observes startup definitions.
- [ ] CMD/legacy fallback behavior does not become a spawn error.
- [ ] Docs explain the difference between shell selection snapshot and `.sh` startup snapshot.

## Execution Notes

- Provider-visible main system prompt remained unchanged.
- Runtime find/grep alias injection remained disabled.
- Bash startup `.sh` file is sourced only for POSIX/Git Bash shell profiles.
