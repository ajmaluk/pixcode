# Session Shell Environment Owner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers: executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Bashir Shell session-start Quickshot.provider-visible Shell Shows, Bash executor action, resume restoration and Explore inheritance constricted to a runtime owner, eliminating the complexity of maintaining shell status at multiple levels.

**Architecture:** Retain existing `ExecutionShellSelection` / `resolveEffectiveBashShellSelection()` , but add a new core runtimer: `session-shell-environment.ts`. All runtime internal shell status reading, EnvInfo shell Patch, snapshot persist/restore Both through this owner; pre-conversation Contact rebuild draws a ringless helper, owner calls only helper, no reverse dependence `config.ts` / `context.ts`.bootstrap/protocol Provides only the "current candidate" and no longer maintains an additional preparded status.

**Tech Stack:** TypeScript, Vitest, `@pixcode/contracts`, `@pixcode/adapters`, `@pixcode/core`, `@pixcode/bootstrap`, PixCode Protocol.

## Global Constraints

- Target semantics: Bash shell settings affect only new sessions; A session has been used to create a session shell snapshot.
- Shell setting; The first real user to read a candidate before executing the border.
- Shell and provider-visible `# Environment` Lee. `Shell` Must come from the same session shell environment.
- Resume prioritizes the restoration of durable session shell snapshot; Use current candidate fallback when snapshot is invalid, and by provider-visible Reminder note.
- macOS / Linux shell parsing the status quo: priority zsh/bash; Fish Bash-compatible Shell's not doing anything like that. Parsing failed to go legacy fallback.
- Windows shell resolution remains the status quo: user-specific preferences; Auto priority Git Bash; Leave when you can't find it, Legacy cmd/ComSpec fallback.
- provider-visible Text forbids display of absolute shell path, only display `display.name`.
- It's not done in the plan. remote-scoped settings; UI setting is still the current global setting behavior.
- Not automatically submitting a committee; Wait for user review after code completion and authentication.
- Each task is written/reformed before it is implemented; Final execution `pnpm typecheck`,`pnpm lint`.

---

## Current Problem

Current `freat/shell-fix` There's a lot of right powers, but own spread:

- `apps/pixcode-cli/packages/core/src/runtime/methods/bash-shell-selection.ts` It's just a group. getter/setter, cannot express the full life cycle.
- `apps/pixcode-cli/packages/core/src/runtime/methods/config.ts` I'm in charge of application, updating. pre-conversation context, patch envInfo.
- `apps/pixcode-cli/packages/core/src/runtime/methods/context.ts` Read direct action and pass `effectiveShellDisplayName`.
- `apps/pixcode-cli/packages/core/src/runtime/methods/resume.ts` Read directly snapshot, fallback, drift reminder.
- `apps/pixcode-cli/packages/core/src/runtime/methods/events.ts` Direct Endurance Snapshot.
- `apps/pixcode-cli/packages/bootstrap/src/app/create-app.ts` Maintain Local `bashShellSelectionPrepared`, and runtime internal self-selection status repeats.
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-operations.ts` Yes. create/resume/send Multiple parses and transmits shell candidate.

This leads to the need for the successor maintainer to understand the logic of protocol, bootstream, runtime config, context, resume, prosistence, executor, seven things that can easily continue to be missed. `/goal` I'm not sure if I'm going to be able to do this, I'm going to be able to do this.

## Target Shape

Add a runtime owner:

```ts
// apps/pixcode-cli/packages/core/src/runtime/methods/session-shell-environment.ts
export interface SessionShellEnvironment {
  selection: ExecutionShellSelection;
  promptShell: string;
}

export function getSessionShellEnvironment(
  runtime: AgentRuntimeInternal,
): SessionShellEnvironment | undefined;

export function initializeSessionShellEnvironmentIfNeeded(
  runtime: AgentRuntimeInternal,
  candidate: ExecutionShellSelection,
): boolean;

export function applySessionShellEnvironment(
  runtime: AgentRuntimeInternal,
  selection: ExecutionShellSelection | undefined,
  options?: { refreshPreConversationContext?: boolean },
): void;

export function getContextSourceShellDisplayName(runtime: AgentRuntimeInternal): string | undefined;

export function applySessionShellToEnvInfo<T extends { shell?: string }>(
  envInfo: T | undefined,
  selection: ExecutionShellSelection | undefined,
): T | undefined;
```

The call relationship is condensed to:

```text
settings/current env
        |
        v
bootstrap/protocol resolves candidate selection
        |
        v
runtime.initializeSessionShellEnvironmentIfNeeded(candidate)
        |
        +--> config.bashShellSelection
        +--> EnvInfo.shell / # Environment shell
        +--> Bash tool execution context
        +--> Explore child runtime
        +--> session snapshot persist/restore
```

---

## File Structure

- Create: `apps/pixcode-cli/packages/core/src/runtime/methods/session-shell-environment.ts`
  - Single owner for session shell environment lifecycle.
- Create: `apps/pixcode-cli/packages/core/src/runtime/methods/context-history-entries.ts`
  - Shared `buildContextHistoryEntries()` Help, avoid. owner/context-refresh Inverse iport `context.ts`.
- Create: `apps/pixcode-cli/packages/core/src/runtime/methods/context-refresh.ts`
  - Shared context-prefix I'm going to have to take a look at this, and I'm going to have to go back and help. model/language/style And shell owner. pre-conversation Common use.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/bash-shell-selection.ts`
  - Delete or reduce to compatibility re-exports after owner migration.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/config.ts`
  - Remove local shell apply/refresh helpers; delegate to owner.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/context.ts`
  - Ask owner for context shell display override.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/resume.ts`
  - Ask owner to restore persisted shell environment and emit drift reminder.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/events.ts`
  - Ask owner to persist current shell environment snapshot.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`
  - Ask owner for inherited child `envInfo.shell` and `bashShellSelection`.
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts`
  - Consume only `getBashShellSelection`; remove `bashShellOverride` fallback after runtime migration.
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts`
  - Consume only `context.bashShellSelection`.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/types.ts`
  - Remove runtime-level `bashShellOverride` once call sites are migrated.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
  - Rename public method from `initializeBashShellSelectionIfNeeded` to `initializeSessionShellEnvironmentIfNeeded`.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/internal-methods.ts`
  - Same method rename for internal interface.
- Modify: `apps/pixcode-cli/packages/bootstrap/src/app/create-app.ts`
  - Remove local `bashShellSelectionPrepared`; runtime owner decides if initialization is needed.
- Modify: `apps/pixcode-cli/packages/bootstrap/src/app/types.ts`
  - Keep `bashShellSelection` as boundary candidate; add optional app-level `platform` if bootstrap default resolution must preserve protocol test/platform injection.
- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-operations.ts`
  - Keep protocol setting-to-selection resolver, but only pass candidate to user execution boundary/send.
- Modify: `docs/runtime-tools/bash-effective-shell-snapshot.md`
  - Update spec to name `session-shell-environment.ts` as single owner.
- Test: `apps/pixcode-cli/packages/core/tests/runtime-trace.test.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-persistence.test.ts`
- Test: `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`
- Test: `apps/pixcode-cli/packages/core/tests/bash-handler.test.ts`
- Test: `apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol.test.ts`

---

### Task 1: Introduce Session Shell Environment Owner

**Files:**

- Create: `apps/pixcode-cli/packages/core/src/runtime/methods/context-history-entries.ts`
- Create: `apps/pixcode-cli/packages/core/src/runtime/methods/context-refresh.ts`
- Create: `apps/pixcode-cli/packages/core/src/runtime/methods/session-shell-environment.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/bash-shell-selection.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/config.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/context.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-trace.test.ts`

**Interfaces:**

- Consumes: `ExecutionShellSelection`
- Produces: `SessionShellEnvironment`, `getSessionShellEnvironment()`, `initializeSessionShellEnvironmentIfNeeded()`, `applySessionShellEnvironment()`, `getContextSourceShellDisplayName()`, `applySessionShellToEnvInfo()`

- [ ] **Step 1: Add failing owner coverage through runtime trace tests**

Add a focused test in `apps/pixcode-cli/packages/core/tests/runtime-trace.test.ts` near existing shell snapshot tests:

```ts
it("initializes session shell environment once and ignores later candidates", async () => {
  const sessionId = createSessionId("runtime-session-shell-owner-once");
  const eventStore = createTestSessionEventStore();
  let requestShellDisplayName: unknown;
  const requests: Array<Array<{ role: string; content: string }>> = [];
  const firstSelection = {
    dialect: "posix" as const,
    display: { name: "zsh" },
    path: "/bin/zsh",
    source: "auto-detected" as const,
  };
  const secondSelection = {
    dialect: "posix" as const,
    display: { name: "bash" },
    path: "/bin/bash",
    source: "auto-detected" as const,
  };

  const runtime = new AgentRuntime(
    sessionId,
    {
      workingDirectory: "/workspace",
    },
    {
      contextSourcePort: {
        async resolveContextSources(request) {
          requestShellDisplayName = request.effectiveShellDisplayName;
          return {
            currentDate: "2026-06-23",
            diagnostics: [],
            envInfo: {
              cwd: "/workspace",
              nodeVersion: "v24.14.0",
              osVersion: "Linux 6.6.0",
              platform: "linux",
              shell: request.effectiveShellDisplayName ?? "fish",
            },
            workingDirectory: "/workspace",
          };
        },
      },
      eventStore,
      modelAdapter: {
        async generateText(request) {
          requests.push(
            request.messages.map((message) => ({
              content: providerContentToText(message.content),
              role: message.role,
            })),
          );
          return {
            finishReason: "stop",
            model: request.model as never,
            providerMetadata: undefined,
            text: "ok",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          };
        },
      } as never,
    },
  );

  expect(runtime.initializeSessionShellEnvironmentIfNeeded(firstSelection)).toBe(true);
  expect(runtime.initializeSessionShellEnvironmentIfNeeded(secondSelection)).toBe(false);

  await runtime.executeTurn("check shell");

  expect(requestShellDisplayName).toBe("zsh");
  expect(providerMessagesToText(requests[0])).toContain("- Shell: zsh");
});
```

- [ ] **Step 2: Extract context history entries helper**

Create `apps/pixcode-cli/packages/core/src/runtime/methods/context-history-entries.ts`:

```ts
import {
  systemReminderAttachmentEntry,
  type RuntimeMessageEntry,
} from "../../agent/message-history.js";
import type { ContextBuildResult } from "../deps.js";

export function buildContextHistoryEntries(
  contextResult: ContextBuildResult,
): RuntimeMessageEntry[] {
  return [
    ...contextResult.systemMessages.map((message): RuntimeMessageEntry => ({ message })),
    ...contextResult.metaUserAttachments.map((attachment) =>
      systemReminderAttachmentEntry(attachment.source, attachment.content),
    ),
  ];
}
```

Then in `apps/pixcode-cli/packages/core/src/runtime/methods/context.ts`, remove the local `buildContextHistoryEntries()` function and import:

```ts
import { buildContextHistoryEntries } from "./context-history-entries.js";
```

Also remove now-unused `systemReminderAttachmentEntry` and `RuntimeMessageEntry` imports from `context.ts`.

- [ ] **Step 3: Extract context refresh helper**

Create `apps/pixcode-cli/packages/core/src/runtime/methods/context-refresh.ts`:

```ts
import { countContextPrefixMessages } from "../deps.js";
import type { AgentRuntimeInternal } from "../internal.js";
import { buildContextHistoryEntries } from "./context-history-entries.js";

export function refreshContextModelSnapshot(runtime: AgentRuntimeInternal): void {
  if (!runtime.contextBuilder || !runtime.contextInitialized) {
    // Bugfix: Before the first round of context initialization, model/outputStyle/language changes can only refresh the synchronized preview.
    // Cannot write config-only fallback envInfo to config.envInfo. Otherwise true context source
    // Will assume that envInfo has been explicitly provided externally, skip platform and git detection.
    if (runtime.contextBuilder) {
      runtime.contextBuilder = runtime.createContextBuilderFromSnapshot(
        runtime.createConfigOnlyContextSnapshot(runtime.workingDirectory),
        runtime.memoryContext,
        { persistEnvInfo: false },
      );
    }
    return;
  }

  runtime.contextBuilder = runtime.createContextBuilderFromSnapshot(
    runtime.contextSourceSnapshot ??
      runtime.createConfigOnlyContextSnapshot(runtime.workingDirectory),
    runtime.memoryContext,
  );
  const effectiveContextResult = runtime.contextBuilder.build();
  const activeEntries = runtime.messageHistory.toRuntimeEntries();
  const conversationEntries = activeEntries.slice(countContextPrefixMessages(activeEntries));

  runtime.latestContextBuildResult = effectiveContextResult;
  runtime.messageHistory.replaceMessages([
    ...buildContextHistoryEntries(effectiveContextResult),
    ...conversationEntries,
  ]);
}
```

Then in `apps/pixcode-cli/packages/core/src/runtime/methods/config.ts`, replace the local `refreshContextModelSnapshot()` function with an import:

```ts
import { refreshContextModelSnapshot } from "./context-refresh.js";
```

Update all calls in `config.ts` from:

```ts
refreshContextModelSnapshot.call(this);
```

to:

```ts
refreshContextModelSnapshot(this);
```

- [ ] **Step 4: Create owner module**

Create `apps/pixcode-cli/packages/core/src/runtime/methods/session-shell-environment.ts`:

```ts
import { countContextPrefixMessages } from "../deps.js";
import type { ExecutionShellSelection } from "../deps.js";
import type { AgentRuntimeInternal } from "../internal.js";
import { refreshContextModelSnapshot } from "./context-refresh.js";

export interface SessionShellEnvironment {
  selection: ExecutionShellSelection;
  promptShell: string;
}

export function getSessionShellEnvironment(
  runtime: AgentRuntimeInternal,
): SessionShellEnvironment | undefined {
  const selection = runtime.config.bashShellSelection;
  if (!selection) return undefined;
  return {
    promptShell: selection.display.name,
    selection,
  };
}

export function getSessionShellSelection(
  runtime: AgentRuntimeInternal,
): ExecutionShellSelection | undefined {
  return getSessionShellEnvironment(runtime)?.selection;
}

export function getContextSourceShellDisplayName(
  runtime: AgentRuntimeInternal,
): string | undefined {
  return getSessionShellEnvironment(runtime)?.promptShell;
}

export function initializeSessionShellEnvironmentIfNeeded(
  runtime: AgentRuntimeInternal,
  candidate: ExecutionShellSelection,
): boolean {
  if (getSessionShellEnvironment(runtime)) {
    return false;
  }
  // Reason for fix: Bash shell is a session-start snapshot. All entries only express the "current candidate value",
  // The runtime is uniformly responsible for initializing before the first real user execution to avoid bifurcation of the prompt shell and execution shell.
  applySessionShellEnvironment(runtime, candidate, { refreshPreConversationContext: true });
  return true;
}

export function applySessionShellEnvironment(
  runtime: AgentRuntimeInternal,
  selection: ExecutionShellSelection | undefined,
  options: { refreshPreConversationContext?: boolean } = {},
): void {
  runtime.config.bashShellSelection = selection;
  delete runtime.config.bashShellOverride;

  if (options.refreshPreConversationContext !== false) {
    refreshPreConversationShellContext(runtime, selection);
  }
}

export function applySessionShellToEnvInfo<T extends { shell?: string }>(
  envInfo: T | undefined,
  selection: ExecutionShellSelection | undefined,
): T | undefined {
  if (!envInfo || !selection?.display.name) return envInfo;
  return {
    ...envInfo,
    shell: selection.display.name,
  };
}

function refreshPreConversationShellContext(
  runtime: AgentRuntimeInternal,
  selection: ExecutionShellSelection | undefined,
): void {
  if (
    !selection ||
    !runtime.contextBuilder ||
    !runtime.contextInitialized ||
    !runtime.contextSourceSnapshot ||
    runtime.sessionPersisted
  ) {
    return;
  }

  const activeEntries = runtime.messageHistory.toRuntimeEntries();
  if (activeEntries.length !== countContextPrefixMessages(activeEntries)) {
    return;
  }

  runtime.config.envInfo = applySessionShellToEnvInfo(runtime.config.envInfo, selection);
  runtime.contextSourceSnapshot = {
    ...runtime.contextSourceSnapshot,
    envInfo: applySessionShellToEnvInfo(runtime.contextSourceSnapshot.envInfo, selection)!,
  };
  refreshContextModelSnapshot(runtime);
}
```

- [ ] **Step 5: Convert old helper to compatibility wrapper**

Replace `apps/pixcode-cli/packages/core/src/runtime/methods/bash-shell-selection.ts` with:

```ts
export {
  applySessionShellEnvironment as setEffectiveBashShellSelection,
  getSessionShellSelection as getEffectiveBashShellSelection,
} from "./session-shell-environment.js";
```

This keeps existing call sites compiling while later tasks migrate names.

- [ ] **Step 6: Rename runtime public initialization method in-place**

In `agent-runtime.ts`, `internal-methods.ts`, and `methods/index.ts`, replace the old method name in-place:

```ts
initializeSessionShellEnvironmentIfNeeded(selection: ExecutionShellSelection): boolean;
```

Do not keep a temporary public alias for `initializeBashShellSelectionIfNeeded`; update call sites in this same task so there is only one runtime API name.

- [ ] **Step 7: Run focused test**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-trace.test.ts
```

Expected: runtime trace tests pass. The new test proves the owner API initializes once and produces the provider-visible shell display used by context.

---

### Task 2: Move Runtime Context Mutation Into The Owner

**Files:**

- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/config.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/context.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/internal-methods.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-trace.test.ts`

**Interfaces:**

- Consumes: owner functions from Task 1
- Produces: public runtime method `initializeSessionShellEnvironmentIfNeeded(selection): boolean`

- [ ] **Step 1: Verify there is no config/owner import cycle**

Confirm these import directions:

```text
config.ts -> session-shell-environment.ts
config.ts -> context-refresh.ts
session-shell-environment.ts -> context-refresh.ts
context-refresh.ts -> context-history-entries.ts
context.ts -> session-shell-environment.ts
context.ts -> context-history-entries.ts
```

There must be no import from `session-shell-environment.ts` to `config.ts`, and no import from `context-refresh.ts` to `context.ts`.

- [ ] **Step 2: Replace config shell apply logic**

In `config.ts`, remove local `applyBashShellSelection()`, `initializeBashShellSelectionIfNeeded()`, `refreshPreConversationShellContext()`, and `updateEnvInfoShell()`.

Import the owner:

```ts
import {
  applySessionShellEnvironment,
  initializeSessionShellEnvironmentIfNeeded as initializeSessionShellEnvironment,
} from "./session-shell-environment.js";
```

Update `updateConfig()` shell branch:

```ts
if ("bashShellSelection" in patch || "bashShellOverride" in patch) {
  applySessionShellEnvironment(this, patch.bashShellSelection ?? patch.bashShellOverride, {
    refreshPreConversationContext: true,
  });
}
```

Add exported method:

```ts
export function initializeSessionShellEnvironmentIfNeeded(
  this: AgentRuntimeInternal,
  selection: ExecutionShellSelection,
): boolean {
  return initializeSessionShellEnvironment(this, selection);
}
```

- [ ] **Step 3: Make context consume owner, not raw config**

In `context.ts`, replace:

```ts
const bashShellSelection = getEffectiveBashShellSelection(this);
```

with:

```ts
const shellDisplayName = getContextSourceShellDisplayName(this);
```

and pass:

```ts
effectiveShellDisplayName: shellDisplayName,
```

This keeps `ContextSourceRequest.effectiveShellDisplayName` as a dumb transport field; the owner remains the only runtime shell decision point.

- [ ] **Step 4: Verify runtime public method has a single name**

Confirm `agent-runtime.ts`, `internal-methods.ts`, and `methods/index.ts` only expose:

```ts
initializeSessionShellEnvironmentIfNeeded(selection: ExecutionShellSelection): boolean;
```

and no longer expose:

```ts
initializeBashShellSelectionIfNeeded(selection: ExecutionShellSelection): boolean;
```

Update any remaining bootstrap/tests call sites to use `initializeSessionShellEnvironmentIfNeeded`.

- [ ] **Step 5: Run focused runtime tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-trace.test.ts tests/context-builder.test.ts
```

Expected: runtime trace and context builder tests pass.

---

### Task 3: Move Snapshot Persistence And Resume Restore Into The Owner

**Files:**

- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/session-shell-environment.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/bash-shell-snapshot.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/events.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/resume.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-persistence.test.ts`

**Interfaces:**

- Consumes: `readPersistedBashShellSelectionSnapshot()`, `resolveBashShellSnapshotForResume()`, `persistBashShellSelectionSnapshot()`
- Produces: `persistSessionShellEnvironmentSnapshot(runtime, traceContext)`, `restoreSessionShellEnvironmentSelectionForResume(runtime, options)`, and `announceSessionShellEnvironmentDriftAfterResume(runtime, options)`

- [ ] **Step 1: Add owner persistence wrappers**

In `session-shell-environment.ts`, add:

```ts
import type { EnvInfo, TraceContext } from "../deps.js";
import {
  persistBashShellSelectionSnapshot,
  readPersistedBashShellSelectionSnapshot,
  resolveBashShellSnapshotForResume,
  type BashShellSnapshotRestore,
} from "./bash-shell-snapshot.js";
import {
  buildShellEnvironmentChangeReminder,
  hasShellDisplayChanged,
} from "./shell-environment.js";

export async function persistSessionShellEnvironmentSnapshot(
  runtime: AgentRuntimeInternal,
  traceContext: TraceContext,
): Promise<void> {
  await persistBashShellSelectionSnapshot({
    logger: runtime.logger,
    selection: getSessionShellSelection(runtime),
    sessionId: runtime.sessionId,
    sessionStore: runtime.sessionStore,
    traceContext,
  });
}

export async function restoreSessionShellEnvironmentSelectionForResume(
  runtime: AgentRuntimeInternal,
  options: {
    currentSelection: ExecutionShellSelection | undefined;
    traceContext: TraceContext;
  },
): Promise<BashShellSnapshotRestore> {
  const restore = resolveBashShellSnapshotForResume({
    currentSelection: options.currentSelection,
    logger: runtime.logger,
    restore: await readPersistedBashShellSelectionSnapshot({
      logger: runtime.logger,
      sessionId: runtime.sessionId,
      sessionStore: runtime.sessionStore,
      traceContext: options.traceContext,
    }),
    traceContext: options.traceContext,
  });

  if (restore.status === "restored" || restore.status === "fallback") {
    applySessionShellEnvironment(runtime, restore.selection, {
      refreshPreConversationContext: false,
    });
  }

  return restore;
}

export function announceSessionShellEnvironmentDriftAfterResume(
  runtime: AgentRuntimeInternal,
  options: {
    persistedEnvInfo: EnvInfo | undefined;
    restore: BashShellSnapshotRestore;
  },
): void {
  if (
    options.restore.status !== "restored" &&
    hasShellDisplayChanged(options.persistedEnvInfo?.shell, getSessionShellSelection(runtime))
  ) {
    // Reason for repair: The old session does not have an available runtime/bash_shell_selection snapshot, or the snapshot expires
    // Only the current fallback selection can be used. History # Environment still shows the old shell and must be replaced
    // provider-visible reminder to prevent the model from mistakenly thinking that Bash is still executing under the old shell.
    runtime.messageHistory.addAttachment(
      "shell_environment_change",
      buildShellEnvironmentChangeReminder(getSessionShellSelection(runtime)),
    );
  }
}
```

- [ ] **Step 2: Simplify events persistence**

In `events.ts`, replace direct `persistBashShellSelectionSnapshot(...)` with:

```ts
await persistSessionShellEnvironmentSnapshot(this, traceContext);
```

Remove direct imports of `persistBashShellSelectionSnapshot` and `getEffectiveBashShellSelection`.

- [ ] **Step 3: Simplify resume restore**

In `resume.ts`, replace the direct snapshot read/resolve/apply block before context initialization with:

```ts
const shellRestore = await restoreSessionShellEnvironmentSelectionForResume(this, {
  currentSelection: getSessionShellSelection(this),
  traceContext,
});
```

Then after `hydrateMessageHistoryFromSession(...)`, replace `announceLegacyBashShellDriftIfNeeded(...)` with:

```ts
announceSessionShellEnvironmentDriftAfterResume(this, {
  persistedEnvInfo,
  restore: shellRestore,
});
```

This timing matters: `messageHistory` is reset and hydrated during resume, so the provider-visible drift attachment must be added after hydration, not during the early selection restore.

- [ ] **Step 4: Keep `bash-shell-snapshot.ts` as storage codec only**

After Step 3, `bash-shell-snapshot.ts` should only know how to:

- persist serialized selection
- read serialized selection
- validate persisted selection usability
- resolve stale persisted selection against a current fallback candidate

It must not mutate runtime config or message history.

- [ ] **Step 5: Run persistence tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-persistence.test.ts
```

Expected: tests cover restored snapshot, stale snapshot fallback, legacy session drift reminder, and invalid snapshot fallback.

---

### Task 4: Collapse Bootstrap And Protocol Initialization Around Runtime Owner

**Files:**

- Modify: `apps/pixcode-cli/packages/bootstrap/src/app/create-app.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/app/types.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/app/input-facade.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/app/session-facade.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/app/workflow-methods.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/app/workflow-facade.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/app/script-workflow-methods.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-operations.ts`
- Test: `apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol.test.ts`

**Interfaces:**

- Consumes: `runtime.initializeSessionShellEnvironmentIfNeeded(candidate)`
- Produces: one user execution boundary implementation with no local duplicate prepared flag

- [ ] **Step 1: Add app-level platform injection for default shell resolution**

In `apps/pixcode-cli/packages/bootstrap/src/app/types.ts`, add to `PixCodeAppOptions`:

```ts
platform?: NodeJS.Platform | string;
```

In `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts`, pass protocol platform through when creating app options:

```ts
platform: context.deps.platform,
```

Keep existing `env: context.deps.env` behavior unchanged.

- [ ] **Step 2: Remove local prepared state from app bootstrap**

In `create-app.ts`, delete:

```ts
let bashShellSelectionPrepared = Boolean(
  runtimeConfig.bashShellSelection ?? runtimeConfig.bashShellOverride,
);
```

Replace `initializeBashShellSelection()` with:

```ts
const resolveDefaultShellSelection = (): ExecutionShellSelection =>
  resolveEffectiveBashShellSelection({
    env: options.env ?? process.env,
    platform: options.platform ?? process.platform,
  }).selection;

const initializeSessionShellEnvironment = (candidate?: ExecutionShellSelection): void => {
  const selection = candidate ?? resolveDefaultShellSelection();
  getRuntime().initializeSessionShellEnvironmentIfNeeded(selection);
};
```

This makes runtime config the only initialized/not-initialized truth.

- [ ] **Step 3: Update resume boundary**

In `resumeFromStore()`, keep current fallback behavior but call the renamed function:

```ts
initializeSessionShellEnvironment();
const result = await runtime.resumeFromStore({ traceContext: resumeTraceContext });
```

This current selection is only a fallback candidate; persisted snapshot wins inside runtime owner.

- [ ] **Step 4: Update user execution boundary**

In `prepareUserExecutionBoundary`, replace:

```ts
initializeBashShellSelection(boundaryOptions?.bashShellSelection);
```

with:

```ts
initializeSessionShellEnvironment(boundaryOptions?.bashShellSelection);
```

Do not add special cases for `/goal`, workflow, or deferred draft here; they should all call this single boundary.

- [ ] **Step 5: Keep protocol resolver as candidate producer only**

In `server-operations.ts`, keep `resolveProtocolBashShellSelection()` but treat its result as a candidate:

```ts
const bashShellSelectionCandidate = resolveProtocolBashShellSelection(
  context,
  params.integratedTerminalShell,
);
```

Pass it to `record.app.sendInput(..., { bashShellSelection: bashShellSelectionCandidate })`.

Do not pass shell selection through `session/create` for non-resume draft creation.

- [ ] **Step 6: Update protocol tests**

In `pixcode-protocol.test.ts`, assert:

- deferred `session/create` does not initialize shell selection
- first `session/send` initializes shell selection from current setting candidate
- second `session/send` with a different candidate does not overwrite runtime selection
- cold `session/resume` restores persisted snapshot when present
- cold legacy resume uses current candidate as fallback and emits shell drift reminder only when prompt-visible shell changed

Use existing test helpers around lines where `recordShellInitialization()` is already present; remove assertions that depend on local bootstrap `bashShellSelectionPrepared`.

- [ ] **Step 7: Run bootstrap protocol tests**

Run:

```bash
pnpm --filter @pixcode/bootstrap exec vitest run tests/pixcode-protocol.test.ts
```

Expected: protocol tests pass.

---

### Task 5: Remove Runtime `bashShellOverride` As A State Source

**Files:**

- Modify: `apps/pixcode-cli/packages/core/src/runtime/types.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/internal-methods.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/types.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/impl.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/types.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts`
- Test: `apps/pixcode-cli/packages/core/tests/bash-handler.test.ts`

**Interfaces:**

- Consumes: `ExecutionShellSelection`
- Produces: only one runtime field: `bashShellSelection`

- [ ] **Step 1: Remove runtime config override field**

In `AgentRuntimeConfig`, delete:

```ts
bashShellOverride?: ExecutionShellOverride | undefined;
```

Keep `ExecutionShellOverride` in `@pixcode/contracts` because the low-level execution boundary still names `shellOverride` on `ExecutionCommand`.

- [ ] **Step 2: Update runtime updateConfig patch type**

In `agent-runtime.ts`, `internal-methods.ts`, and `config.ts`, remove `"bashShellOverride"` from the `Pick<AgentRuntimeConfig, ...>` lists.

In `config.ts`, shell branch becomes:

```ts
if ("bashShellSelection" in patch) {
  applySessionShellEnvironment(this, patch.bashShellSelection, {
    refreshPreConversationContext: true,
  });
}
```

- [ ] **Step 3: Update tool execution context**

In `call-runner.ts`, replace:

```ts
bashShellSelection: deps.getBashShellSelection?.() ?? deps.bashShellSelection,
bashShellOverride: deps.getBashShellOverride?.() ?? deps.bashShellOverride,
```

with:

```ts
bashShellSelection: deps.getBashShellSelection?.() ?? deps.bashShellSelection,
```

Remove `bashShellOverride` from executor dependency types.

- [ ] **Step 4: Update Bash handler**

In `bash.ts`, replace:

```ts
const shellSelection = context.bashShellSelection ?? context.bashShellOverride;
```

with:

```ts
const shellSelection = context.bashShellSelection;
```

Keep the execution command field name:

```ts
shellOverride: shellSelection,
```

because `ExecutionCommand` is the adapter boundary and already documents that this is Bash-only.

- [ ] **Step 5: Run Bash handler tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/bash-handler.test.ts
```

Expected: Bash tests pass and no call site still references runtime-level `bashShellOverride`.

- [ ] **Step 6: Confirm no stale runtime override refs**

Run:

```bash
rg -n "bashShellOverride|getBashShellOverride" apps/pixcode-cli/packages/core apps/pixcode-cli/packages/bootstrap
```

Expected: no hits in core/bootstrap runtime state. Hits in contracts/adapters are acceptable only for the low-level `ExecutionCommand.shellOverride` boundary.

---

### Task 6: Update Explore Inheritance Through The Owner

**Files:**

- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`
- Test: `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`

**Interfaces:**

- Consumes: `getSessionShellEnvironment()`
- Produces: child `envInfo.shell` and child `bashShellSelection` from the same parent environment

- [ ] **Step 1: Replace direct selection reads**

In `subagent.ts`, replace:

```ts
const bashShellSelection = getEffectiveBashShellSelection(this);
const childEnvInfo = {
  ...baseChildEnvInfo,
  ...(bashShellSelection ? { shell: bashShellSelection.display.name } : {}),
};
```

with:

```ts
const shellEnvironment = getSessionShellEnvironment(this);
const childEnvInfo = {
  ...baseChildEnvInfo,
  ...(shellEnvironment ? { shell: shellEnvironment.promptShell } : {}),
};
const bashShellSelection = shellEnvironment?.selection;
```

- [ ] **Step 2: Keep child runtime config minimal**

When creating child `AgentRuntime`, pass only:

```ts
bashShellSelection,
envInfo: childEnvInfo,
```

Do not pass any shell override alias.

- [ ] **Step 3: Run Explore tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/subagent-explore.test.ts
```

Expected: Explore child prompt shell and Bash execution selection both inherit parent session-start shell.

---

### Task 7: Update Documentation And Remove Superseded Mental Model

**Files:**

- Modify: `docs/runtime-tools/bash-effective-shell-snapshot.md`
- Modify: `docs/superpowers/plans/2026-06-19-bash-effective-shell-snapshot.md`

**Interfaces:**

- Produces: docs that name the single owner and mark old plan as historical

- [ ] **Step 1: Update runtime tool spec**

In `docs/runtime-tools/bash-effective-shell-snapshot.md`, add a new section after "core contract":

```md
## Runtime Owner

`apps/pixcode-cli/packages/core/src/runtime/methods/session-shell-environment.ts` is the sole owner of the session shell environment.

It is responsible for:

- Initialize session-start shell snapshot.
- Apply provider-visible display name to `EnvInfo.shell`.
- Provide `ExecutionShellSelection` for Bash executor.
- Persistence and recovery `runtime/bash_shell_selection`.
- Insert `shell_environment_change` attachment during legacy / stale resume fallback.

Bootstrap, protocol, services, and UI can only provide the current candidate selection and cannot directly modify the shell environment of the initialized session.
```

- [ ] **Step 2: Mark old plan as superseded**

At the top of `docs/superpowers/plans/2026-06-19-bash-effective-shell-snapshot.md`, add:

```md
> Superseded by `docs/superpowers/plans/2026-06-23-session-shell-environment-owner.md`.
> This document records the original shell snapshot implementation plan; the current refactor plan centralizes lifecycle ownership in `session-shell-environment.ts`.
```

- [ ] **Step 3: Run markdown grep sanity**

Run:

```bash
rg -n "bashShellOverride|effectiveShellDisplayName|session-shell-environment|runtime/bash_shell_selection" docs/runtime-tools docs/superpowers/plans/2026-06-19-bash-effective-shell-snapshot.md docs/superpowers/plans/2026-06-23-session-shell-environment-owner.md
```

Expected: docs mention `bashShellOverride` only as a removed runtime concept or low-level execution boundary; docs name `session-shell-environment.ts` as owner.

---

### Task 8: Full Verification

**Files:**

- No source edits unless tests reveal a missed migration.

**Interfaces:**

- Produces: verified refactor with same behavior and lower complexity

- [ ] **Step 1: Run focused package tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run \
  tests/runtime-trace.test.ts \
  tests/runtime-persistence.test.ts \
  tests/subagent-explore.test.ts \
  tests/bash-handler.test.ts
```

Expected: all selected core tests pass.

- [ ] **Step 2: Run bootstrap tests**

Run:

```bash
pnpm --filter @pixcode/bootstrap exec vitest run tests/pixcode-protocol.test.ts
```

Expected: protocol shell initialization, deferred draft, resume, and send tests pass.

- [ ] **Step 3: Run adapter tests if shell resolver changed**

If Task 2 touched `apps/pixcode-cli/packages/adapters/src/exec/bash-shell-provider.ts` or `apps/pixcode-cli/packages/adapters/src/exec/index.ts`, run:

```bash
pnpm --filter @pixcode/adapters exec vitest run tests/exec.test.ts tests/fs-context.test.ts
```

Expected: adapters tests pass.

- [ ] **Step 4: Run repo-wide required checks**

Run:

```bash
pnpm typecheck
pnpm lint
```

Expected: both pass.

- [ ] **Step 5: Final behavior audit**

Run:

```bash
rg -n "initializeBashShellSelectionIfNeeded|bashShellSelectionPrepared|getBashShellOverride|bashShellOverride" apps/pixcode-cli/packages/core apps/pixcode-cli/packages/bootstrap
```

Expected:

- no `initializeBashShellSelectionIfNeeded`
- no `bashShellSelectionPrepared`
- no `getBashShellOverride`
- no runtime-level `bashShellOverride`

Run:

```bash
rg -n "getSessionShellEnvironment|initializeSessionShellEnvironmentIfNeeded|restoreSessionShellEnvironmentSelectionForResume|announceSessionShellEnvironmentDriftAfterResume|persistSessionShellEnvironmentSnapshot" apps/pixcode-cli/packages/core apps/pixcode-cli/packages/bootstrap
```

Expected:

- owner functions are used by context, config, resume, events, subagent, and bootstrap user execution boundary
- protocol/services do not directly mutate runtime shell state

## Acceptance Criteria

- New session: shell selection is undefined until first real user execution boundary.
- First send: current setting candidate initializes session shell environment once.
- Later send in same session: changed setting candidate is ignored.
- Bash tool execution and `# Environment` Shell use the same `ExecutionShellSelection.display.name`.
- deferred draft: prewarm does not freeze shell setting; first send does.
- `/goal`, expert workflow, script workflow: call the same user execution boundary before first persisted/executed state.
- resume with valid snapshot: uses persisted shell and does not insert drift reminder.
- resume with stale snapshot: does not pass stale path to executor; falls back to current candidate and inserts drift reminder if historical Shell differs.
- legacy resume without snapshot: uses current candidate and inserts drift reminder only when historical Shell differs.
- Explore child runtime: inherits parent session shell environment for both prompt and Bash execution.
- No runtime state path still treats `bashShellOverride` as a second source of truth.
- `pnpm typecheck` and `pnpm lint` pass.

## Self-Review Checklist

- [ ] Every shell lifeless behavior can point to `session-shell-environment.ts` One of the own funcing.
- [ ] bootstrap/protocol Only selects and does not maintain an "initialized" local state.
- [ ] There is no logic for each other to spell the shell display.
- [ ] provider-visible Shell name still does not contain absolute path.
- [ ] Windows/macOS/Linux Fallback did not become hard spawner.
- [ ] Neither the document nor the test requires the maintainer to understand the old multiple international mode.
