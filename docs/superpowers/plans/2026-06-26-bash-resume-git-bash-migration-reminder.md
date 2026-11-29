# Bash Resume Git Bash Migration Reminder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fixed the issue where the Windows legacy session actually uses Git Bash to execute the Bash tool after resume, but the model still uses the historical CMD syntax and writes out `nul` files.

**Architecture:** Keep the existing session-start shell snapshot contract unchanged: changes to shell settings will still only take effect for new sessions. Only when cold resume finds that the old session has no available shell snapshot and the current auto Git Bash finally takes over execution, a syntax migration reminder is inserted through the existing `shell_environment_change` provider-visible attachment. The implementation is focused on the runtime shell owner and does not change the executor, protocol schema or setup UI.

**Tech Stack:** TypeScript, Vitest, `@pixcode/core` runtime, existing `MessageHistory.addAttachment()`, existing `shell_environment_change` system reminder source.

## Global Constraints

- No new shell hot update semantics are added; switching shell settings within the same session will not affect the current session.
- No new protocol field, no new setting field, no change in Bash executor shell resolve order.
- No new system reminder source is added; the existing `shell_environment_change` is reused to avoid additional migration aspects of provider projection / hydrate / MCS classification.
- reminder is only executed after the legacy/no-usable snapshot resume is taken over by the selection with `source: "auto-detected"` and `dialect: "git-bash"`.
- The reminder copy only states that future Bash commands will currently be executed using Git Bash, and does not teach command writing for a single badcase.
- Reminder must be idempotent; it will not be inserted repeatedly when there is already a `shell_environment_change` attachment in the same session history.
- The existing display drift reminder capability will continue to be retained, but the copy text will be changed from “changed by the user” to a neutral description of the resume scene.
- The comments remain in Chinese, explaining the root cause of the online problem and why the reminder is only inserted in the resume/migration scenario.

---

## File Structure

- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/shell-environment.ts`
  - Responsible for the pure judgment and copywriting construction of shell resume notice.
  - Added `ShellEnvironmentResumeNoticeKind`, which converges "display drift" and "Windows auto Git Bash migration" into a decision function.

- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/session-shell-environment.ts`
  - Maintain runtime shell owner responsibility.
  - Refactor `announceSessionShellEnvironmentDriftAfterResume()` to `announceSessionShellEnvironmentNoticeAfterResume()`.
  - Call the determination and copy functions of `shell-environment.ts` and check for existing `shell_environment_change` attachment before inserting.

- Modify: `apps/pixcode-cli/packages/core/tests/runtime-persistence.test.ts`
  - Override legacy Windows auto Git Bash migration reminder.
  - Override reminder idempotence.
  - Update existing drift/stale shell snapshot test copy.

- Modify: `apps/pixcode-cli/packages/core/tests/runtime-trace.test.ts`
  - Update the old copywriting reverse assertion to ensure that migration/drift reminder will not be mistakenly inserted when a new session initializes Git Bash.

- Modify: `docs/runtime-tools/bash-effective-shell-snapshot.md`
  - Updated resume semantic description: legacy/no usable snapshot + auto Git Bash will insert a syntax migration reminder.
  - To be clear this is not a shell hot update.

---

### Task 1: Lock down legacy Windows auto Git Bash migration reminder with tests

**Files:**

- Modify: `apps/pixcode-cli/packages/core/tests/runtime-persistence.test.ts`

**Interfaces:**

- Consumes:
  - `AgentRuntime.resumeFromStore(): Promise<ResumeSessionResult>`
  - `AgentRuntime.executeTurn(input: string): Promise<unknown>`
  - `providerMessagesToText(messages: readonly ModelInputMessage[]): string`
  - existing test helpers `createRecordingSessionStore()`, `createTestSessionEventStore()`
- Produces:
  - A failed test that proves that auto Git Bash will generate provider-visible shell reminder after legacy session resume.
  - A failing test to prove that repeated resume will not repeatedly insert the same type of reminder.

- [ ] **Step 1: Add failing test** near the Bash shell persistence case in `runtime-persistence.test.ts`

Add this test after `announces legacy cold-resume Bash shell drift when no shell snapshot exists`:

```ts
it("announces Windows Git Bash syntax migration for legacy cold-resume sessions", async () => {
  const sessionId = createSessionId("runtime-persistence-windows-git-bash-migration");
  const store = createRecordingSessionStore();
  const workingDirectory = "/tmp/pixcode-runtime-windows-git-bash-migration";
  const firstRuntime = new AgentRuntime(
    sessionId,
    {
      currentDate: "2026-06-26",
      envInfo: {
        cwd: workingDirectory,
        platform: "win32",
        shell: "CMD",
        osVersion: "Windows 11",
        nodeVersion: "v24.14.0",
      },
      workingDirectory,
    },
    {
      eventStore: createTestSessionEventStore(),
      modelAdapter: {
        async generateText() {
          return {
            text: "first answer",
            finishReason: "stop",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          };
        },
      } as never,
      sessionStore: store,
    },
  );
  await firstRuntime.executeTurn("persisted prompt");

  let resumedMessages: ModelInputMessage[] = [];
  const resumedRuntime = new AgentRuntime(
    sessionId,
    {
      bashShellSelection: {
        dialect: "git-bash",
        display: { name: "Git Bash" },
        id: "auto:git-bash",
        label: "Git Bash",
        path: "C:\\Program Files\\Git\\bin\\bash.exe",
        source: "auto-detected",
      },
      currentDate: "2026-06-26",
      workingDirectory,
    },
    {
      eventStore: createTestSessionEventStore(),
      modelAdapter: {
        async generateText(request) {
          resumedMessages = request.messages;
          return {
            text: "resumed answer",
            finishReason: "stop",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          };
        },
      } as never,
      sessionStore: store,
    },
  );

  await resumedRuntime.resumeFromStore();
  await resumedRuntime.executeTurn("resumed prompt");

  const providerText = providerMessagesToText(resumedMessages);
  expect(providerText).toContain("- Shell: CMD");
  expect(providerText).toContain("The Bash tool shell is Git Bash.");
});
```

- [ ] **Step 2: Run the new test and verify it fails**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-persistence.test.ts -t "Windows Git Bash syntax migration"
```

Expected: FAIL because provider text does not contain the new Git Bash migration reminder.

- [ ] **Step 3: Add the idempotence failing test**

Add this test after the migration test:

```ts
it("does not duplicate the Windows Git Bash migration reminder after repeated resume", async () => {
  const sessionId = createSessionId("runtime-persistence-windows-git-bash-migration-once");
  const store = createRecordingSessionStore();
  const workingDirectory = "/tmp/pixcode-runtime-windows-git-bash-migration-once";
  const firstRuntime = new AgentRuntime(
    sessionId,
    {
      currentDate: "2026-06-26",
      envInfo: {
        cwd: workingDirectory,
        platform: "win32",
        shell: "CMD",
        osVersion: "Windows 11",
        nodeVersion: "v24.14.0",
      },
      workingDirectory,
    },
    {
      eventStore: createTestSessionEventStore(),
      modelAdapter: {
        async generateText() {
          return {
            text: "first answer",
            finishReason: "stop",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          };
        },
      } as never,
      sessionStore: store,
    },
  );
  await firstRuntime.executeTurn("persisted prompt");

  const createResumedRuntime = (capture: (messages: ModelInputMessage[]) => void) =>
    new AgentRuntime(
      sessionId,
      {
        bashShellSelection: {
          dialect: "git-bash",
          display: { name: "Git Bash" },
          id: "auto:git-bash",
          label: "Git Bash",
          path: "C:\\Program Files\\Git\\bin\\bash.exe",
          source: "auto-detected",
        },
        currentDate: "2026-06-26",
        workingDirectory,
      },
      {
        eventStore: createTestSessionEventStore(),
        modelAdapter: {
          async generateText(request) {
            capture(request.messages);
            return {
              text: "resumed answer",
              finishReason: "stop",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          },
        } as never,
        sessionStore: store,
      },
    );

  let firstResumeMessages: ModelInputMessage[] = [];
  const firstResume = createResumedRuntime((messages) => {
    firstResumeMessages = messages;
  });
  await firstResume.resumeFromStore();
  await firstResume.executeTurn("first resumed prompt");

  let secondResumeMessages: ModelInputMessage[] = [];
  const secondResume = createResumedRuntime((messages) => {
    secondResumeMessages = messages;
  });
  await secondResume.resumeFromStore();
  await secondResume.executeTurn("second resumed prompt");

  const firstProviderText = providerMessagesToText(firstResumeMessages);
  const secondProviderText = providerMessagesToText(secondResumeMessages);
  const reminder = "The Bash tool shell is Git Bash.";
  expect(firstProviderText.match(new RegExp(escapeRegExp(reminder), "g")) ?? []).toHaveLength(1);
  expect(secondProviderText.match(new RegExp(escapeRegExp(reminder), "g")) ?? []).toHaveLength(1);
});
```

Also add this helper near `providerMessagesToText()`:

```ts
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
```

- [ ] **Step 4: Run the two new tests and verify they fail**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-persistence.test.ts -t "Git Bash migration"
```

Expected: FAIL because implementation does not yet insert the migration reminder and does not yet have idempotence logic.

---

### Task 2: Refactor shell resume reminder judgment and copywriting

**Files:**

- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/shell-environment.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/session-shell-environment.ts`

**Interfaces:**

- Consumes:
  - `BashShellSnapshotRestore["status"]`
  - `ExecutionShellSelection`
  - `runtime.messageHistory.toRuntimeEntries()`
  - `runtime.messageHistory.addAttachment("shell_environment_change", body)`
- Produces:
  - `getShellEnvironmentResumeNoticeKind(options): ShellEnvironmentResumeNoticeKind | undefined`
  - `buildShellEnvironmentResumeNotice(kind, selection): string`
  - `announceSessionShellEnvironmentNoticeAfterResume(runtime, options): void`

- [ ] **Step 1: Replace shell reminder helpers in `shell-environment.ts`**

Change `apps/pixcode-cli/packages/core/src/runtime/methods/shell-environment.ts` to this shape:

```ts
import type { ExecutionShellSelection } from "../deps.js";
import type { BashShellSnapshotRestore } from "./bash-shell-snapshot.js";

export type ShellEnvironmentResumeNoticeKind = "display_change" | "windows_git_bash_auto_migration";

export function getShellEnvironmentResumeNoticeKind(options: {
  persistedShell: string | undefined;
  restoreStatus: BashShellSnapshotRestore["status"];
  selection: ExecutionShellSelection | undefined;
}): ShellEnvironmentResumeNoticeKind | undefined {
  if (!options.selection || options.restoreStatus === "restored") {
    return undefined;
  }

  if (isWindowsGitBashAutoMigration(options.selection)) {
    return "windows_git_bash_auto_migration";
  }

  return hasShellDisplayChanged(options.persistedShell, options.selection)
    ? "display_change"
    : undefined;
}

export function buildShellEnvironmentResumeNotice(
  kind: ShellEnvironmentResumeNoticeKind,
  selection: ExecutionShellSelection,
): string {
  if (kind === "windows_git_bash_auto_migration") {
    return "The Bash tool shell is Git Bash.";
  }

  return `The Bash tool shell is ${selection.display.name}.`;
}

export function hasShellDisplayChanged(
  previousShell: string | undefined,
  selection: ExecutionShellSelection | undefined,
): selection is ExecutionShellSelection {
  const previousDisplayName = normalizeShellDisplayName(previousShell);
  const nextDisplayName = normalizeShellDisplayName(selection?.display.name);
  return previousDisplayName !== undefined && nextDisplayName !== undefined
    ? previousDisplayName !== nextDisplayName
    : false;
}

function isWindowsGitBashAutoMigration(selection: ExecutionShellSelection): boolean {
  return selection.dialect === "git-bash" && selection.source === "auto-detected";
}

function normalizeShellDisplayName(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}
```

- [ ] **Step 2: Refactor `session-shell-environment.ts` announce function**

Update imports:

```ts
import {
  buildShellEnvironmentResumeNotice,
  getShellEnvironmentResumeNoticeKind,
} from "./shell-environment.js";
```

Replace `announceSessionShellEnvironmentDriftAfterResume()` with:

```ts
export function announceSessionShellEnvironmentNoticeAfterResume(
  runtime: AgentRuntimeInternal,
  options: {
    persistedEnvInfo: EnvInfo | undefined;
    restore: BashShellSnapshotRestore;
  },
): void {
  const selection = getSessionShellSelection(runtime);
  const noticeKind = getShellEnvironmentResumeNoticeKind({
    persistedShell: options.persistedEnvInfo?.shell,
    restoreStatus: options.restore.status,
    selection,
  });
  if (!selection || !noticeKind || hasShellEnvironmentChangeAttachment(runtime)) {
    return;
  }

  // Reason for fix: When the old Windows session does not have a shell snapshot available, it may be caused by auto Git Bash after upgrading.
  // Take over Bash execution. Historical context may still cause the model to continue to use old shell habits, so it must be
  // Add a provider-visible shell reminder after resume; you can use snapshot to restore without inserting it to avoid
  // Break the contract that "shell setting changes only take effect in new sessions".
  runtime.messageHistory.addAttachment(
    "shell_environment_change",
    buildShellEnvironmentResumeNotice(noticeKind, selection),
  );
}

function hasShellEnvironmentChangeAttachment(runtime: AgentRuntimeInternal): boolean {
  return runtime.messageHistory
    .toRuntimeEntries()
    .some((entry) => entry.metadata?.source === "shell_environment_change");
}
```

- [ ] **Step 3: Update the resume caller**

In `apps/pixcode-cli/packages/core/src/runtime/methods/resume.ts`, replace the import and call:

```ts
import {
  announceSessionShellEnvironmentNoticeAfterResume,
  getSessionShellSelection,
  restoreSessionShellEnvironmentSelectionForResume,
} from "./session-shell-environment.js";
```

And:

```ts
announceSessionShellEnvironmentNoticeAfterResume(this, {
  persistedEnvInfo,
  restore: shellRestore,
});
```

- [ ] **Step 4: Run the new tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-persistence.test.ts -t "Git Bash migration"
```

Expected: PASS for the two migration tests.

---

### Task 3: Update existing shell drift test, keeping old capabilities but changing to neutral copywriting

**Files:**

- Modify: `apps/pixcode-cli/packages/core/tests/runtime-persistence.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/runtime-trace.test.ts`

**Interfaces:**

- Consumes:
  - new `buildShellEnvironmentResumeNotice("display_change", selection)` text:
    `The Bash tool shell is ${selection.display.name}.`
- Produces:
  - Existing legacy display drift behavior remains covered.
  - Existing new-session Git Bash initialization does not accidentally emit a resume reminder.

- [ ] **Step 1: Update missing snapshot drift expectation**

In `runtime-persistence.test.ts`, update:

```ts
expect(providerText).toContain(
  "The Bash tool shell was changed by the user. Future Bash commands will run using CMD.",
);
```

to:

```ts
expect(providerText).toContain("The Bash tool shell is CMD.");
```

- [ ] **Step 2: Update stale snapshot drift expectation**

In `runtime-persistence.test.ts`, update:

```ts
expect(providerText).toContain(
  "The Bash tool shell was changed by the user. Future Bash commands will run using zsh.",
);
```

to:

```ts
expect(providerText).toContain("The Bash tool shell is zsh.");
```

- [ ] **Step 3: Update runtime trace negative assertion**

In `runtime-trace.test.ts`, replace the old negative assertion:

```ts
expect(requestText).not.toContain(
  "The Bash tool shell was changed by the user. Future Bash commands will run using Git Bash.",
);
```

with:

```ts
expect(requestText).not.toContain("The Bash tool shell is Git Bash.");
expect(requestText).not.toContain("The Bash tool shell is Git Bash.");
```

- [ ] **Step 4: Run focused shell persistence and trace tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-persistence.test.ts -t "shell"
pnpm --filter @pixcode/core exec vitest run tests/runtime-trace.test.ts -t "Shell"
```

Expected: PASS. If `runtime-trace.test.ts -t "Shell"` matches no tests because test names changed, run the whole file:

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-trace.test.ts
```

Expected: PASS.

---

### Task 4: Update documentation to clarify legacy Windows Git Bash migration is not shell hot update

**Files:**

- Modify: `docs/runtime-tools/bash-effective-shell-snapshot.md`

**Interfaces:**

- Consumes:
  - Existing document sections `core contract`, `Prompt with caching`, `non-target`
- Produces:
  - Updated runtime contract docs that explain the new reminder trigger and non-trigger cases.

- [ ] **Step 1: Update `core contract` legacy resume bullet**

Replace:

```md
- legacy session If there is no persistent selection, or the persistent selection has expired, it can only be restored according to the current automatic parsing logic best-effort; when the shell of the historical `# Environment` is inconsistent with the current execution shell, the model must be informed through the `shell_environment_change` attachment.
```

with:

```md
- legacy session If there is no persistent selection, or the persistent selection has expired, it can only be restored according to the current automatic parsing logic best-effort; when the shell of the historical `# Environment` is inconsistent with the current execution shell, the model must be informed through the `shell_environment_change` attachment. When a Windows legacy session is taken over by the current auto Git Bash, even if the historical `# Environment` does not have a reliable shell field, a Git Bash shell reminder will be inserted to prevent the model from continuing to use the old shell habit.
```

- [ ] **Step 2: Update `Prompt with caching`**

After:

```md
Switching shells will not append the `shell_environment_change` attachment to the existing session. Because Bash execution still uses session-start selection, the initial `# Environment` seen by the model remains consistent with the real Bash execution environment.
```

Add:

```md
The exception is the cold resume of legacy/no-usable snapshot: this type of session does not have a stable session-start shell selection to resume, and the runtime can only continue execution with the currently parsed selection. If auto Git Bash is eventually taken over on Windows, a short reminder will be inserted through `shell_environment_change` to tell the model that subsequent Bash commands are currently executed using Git Bash. This is not a shell hot update within the same session, nor will it read the latest user settings and overwrite existing snapshots.
```

- [ ] **Step 3: Run documentation diff review**

Run:

```bash
git diff -- docs/runtime-tools/bash-effective-shell-snapshot.md
```

Expected: Diff only documents legacy/no-usable snapshot resume reminder behavior and does not claim existing sessions hot update shell.

---

### Task 5: Final verification

**Files:**

- Verify only; no additional modifications expected.

**Interfaces:**

- Consumes:
  - All changes from Tasks 1-4
- Produces:
  - Evidence that runtime behavior, provider-visible reminder projection, and docs are coherent.

- [ ] **Step 1: Run focused tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-persistence.test.ts -t "shell"
pnpm --filter @pixcode/core exec vitest run tests/runtime-trace.test.ts
```

Expected: PASS.

- [ ] **Step 2: Run system reminder source tests**

Run:

```bash
pnpm --filter @pixcode/core exec vitest run tests/system-reminder-source.test.ts
```

Expected: PASS. This verifies reusing `shell_environment_change` did not break descriptor assumptions.

- [ ] **Step 3: Run package typecheck**

Run:

```bash
pnpm --filter @pixcode/core typecheck
```

Expected: PASS.

- [ ] **Step 4: Run repo-required checks before commit**

Run:

```bash
pnpm typecheck
pnpm lint
```

Expected: PASS. If these are too slow or blocked by unrelated existing workspace changes, capture the exact failure and do not claim full verification.

- [ ] **Step 5: Inspect staged diff**

Run:

```bash
git diff -- apps/pixcode-cli/packages/core/src/runtime/methods/shell-environment.ts \
  apps/pixcode-cli/packages/core/src/runtime/methods/session-shell-environment.ts \
  apps/pixcode-cli/packages/core/src/runtime/methods/resume.ts \
  apps/pixcode-cli/packages/core/tests/runtime-persistence.test.ts \
  apps/pixcode-cli/packages/core/tests/runtime-trace.test.ts \
  docs/runtime-tools/bash-effective-shell-snapshot.md
```

Expected:

- No changes to executor shell resolve order.
- No new protocol/settings fields.
- No new system reminder source.
- Only one resume announcement path exists in `session-shell-environment.ts`.
- Git Bash migration reminder text is limited to legacy/no usable snapshot resume paths.

- [ ] **Step 6: Commit**

Run:

```bash
git add apps/pixcode-cli/packages/core/src/runtime/methods/shell-environment.ts \
  apps/pixcode-cli/packages/core/src/runtime/methods/session-shell-environment.ts \
  apps/pixcode-cli/packages/core/src/runtime/methods/resume.ts \
  apps/pixcode-cli/packages/core/tests/runtime-persistence.test.ts \
  apps/pixcode-cli/packages/core/tests/runtime-trace.test.ts \
  docs/runtime-tools/bash-effective-shell-snapshot.md
git commit -m "fix(cli): remind legacy windows sessions about git bash syntax"
```

Expected: Commit succeeds with only the planned files.

---

## Self-Review

- Spec coverage: The plan covers legacy/no-usable snapshot resume, Windows auto Git Bash migration, idempotence, existing display drift preservation, docs, and verification.
- Placeholder scan: No placeholder markers or open-ended “handle edge cases” steps remain.
- Type consistency: The plan reuses existing `ExecutionShellSelection`, `BashShellSnapshotRestore`, `MessageHistory.addAttachment()`, and existing `shell_environment_change` source. It does not introduce protocol/settings/schema fields.
- Complexity check: The plan intentionally avoids new persistent session entries and avoids adding a second reminder source. Repeated `if` logic is centralized in `getShellEnvironmentResumeNoticeKind()`, leaving `session-shell-environment.ts` as the single runtime owner that decides whether to attach a resume notice.
