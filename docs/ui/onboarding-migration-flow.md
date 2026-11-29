# Onboarding Migration Flow

## Entry Points

The migration wizard has no welcome view. Every entry opens the first step `Sessions` directly:

- Settings → Data & Stats → Data Sync → `Migrate` (desktop only).
- First run: when the settings-sync detection finds importable content, the wizard opens automatically.
- The occupation onboarding, when the user opts in to migration.

The first step's bottom-left button is `Cancel`; it closes the dialog and marks the first-run prompt as handled. The other steps keep `Back` / `Continue` / `Begin migration` / `Finish`.

The settings sidebar has no separate Onboarding entry. `General` → `Open onboarding` opens the occupation onboarding, not this wizard.

All entries go through the store request `requestOnboardingDialog()`; the dialog is mounted once in `Root.tsx`.

## Current Flow

Onboarding now uses a multi-step wizard:

1. `Sessions`
   - Only selects workspace scope for session migration.
   - Does not start importing.
2. `Agent Settings`
   - Only selects provider / skill / plugin categories.
   - Does not start importing.
3. `Migration`
   - Runs the unified import pipeline.
   - Shows shared progress while running.
   - Reuses the same step to show the final result summary after migration completes.

The current visible step order is:

1. `Sessions`
2. `Skills`
3. `MCP Servers`
4. `Commands`
5. `AGENTS.md`
6. `Migration`

## Session Scan Source

- Desktop onboarding / settings migration scan reads native Claude Code history from `{HOME}/.claude/projects/**/*.jsonl` (also tries `os.homedir()` and `PIXCODE_DATA_BASE_DIR` as HOME candidates).
- Implementation: `packages/services/src/session/claude-native/claudeNativeSessionImportRepo.ts`, wired through `IPixCodeTaskService.scanImportableClaudeSessions`.
- Imported tasks are indexed with `provider: "claude"` and `migrationSource: "claudeCode"`. PixCode Agent task lists filter to `glm` by default but also include rows with `migration_source = claudeCode`, so migrated history appears in the sidebar without mixing in stale non-migrated Claude index rows.

## Claude → PixCode Session Import

Claude Code Native `.jsonl` and PixCode Protocol snapshot ** Not in the same format**, customises at serviceces level when imported:

1. `claudeNativeSessionImportParser.ts` Read jsonl, filter the background / synthetic aid, group multiple sections of ansistant into the "User + Assistant" round `PixCodePersistedMessage[]`.
2. `session/create` Support `importedHistory`, import service creates real PixCode Protocol session, and write post-consolidated historical messages pixcode-cli session store. After Import `taskId` It's true. `sessionId`# So follow-up # `sendPrompt`,`setModel`,`setMode` Both continue to hit the same runtime.
3. `buildImportedClaudeTaskFile.ts` Still generate migration backup snapshot; Cleans source run-state fields before generating, by attribute path, default filter `meta.mode`,`meta.model`,`meta.provider`,`messages[].model`, avoid Claude Code model/model/provider contamination PixCode The current workspace run-time selection.
4. `persistImportedClaudeTask.ts` Writing `~/.pixcode/v2/sessions/{workspaceHash}/{taskId}.json`(legacy snapshot backup) and sync sqlitet task index + `workspace_task_list_changed` Radio. List metadata for the new import path from the real PixCode I'm not going anywhere, but I'm not going to be able to do this. `migrationSource: "claudeCode"`.
5. Original copy of jsonl to `~/.pixcode/v2/agent-config/claude/{workspaceHash}/projects/...`, for the follow-up Claude to continue chat links.

When opening a migrationed task, press real first. PixCode (a) The session is restored; Only when old data does not match the program session will fallback to **legal session JSON** Read-only history recovery.

## Claude User Memory → PixCode Default AGENTS

- The `AGENTS.md` step checks the Claude user memory file at `{HOME}/.claude/CLAUDE.md`.
- If the source file exists, the step can copy that file to `{HOME}/.pixcode/AGENTS.md`.
- `~/.pixcode/AGENTS.md` is the user-level default instruction file. The runtime reads it when present and merges it before the workspace `AGENTS.md` resolved from the current working directory up to the project root.
- This migration is explicit and selected by the user in the wizard. It is not part of the generic skills / commands / MCP import selector because it intentionally overwrites one well-known default instruction file instead of importing only missing resources.
- Before the wizard enters the final `Migration` step, selecting this copy action must open a confirmation dialog. The copy action may replace an existing `{HOME}/.pixcode/AGENTS.md`, so the dialog must clearly say that the default AGENTS configuration will be overwritten.
- The service layer performs the copy against the user's home directory. `workspacePath` / `workspaceIdentity` are only carried for logging / request correlation and must not be used as the target filesystem path.
- Remote and mobile remote-control paths must not introduce a separate runtime for this copy action. The action stays behind the existing host-process settings-sync service boundary.

## Implementation Notes

- `packages/ui/src/onboarding/OnboardingDialog.tsx`
  - Owns the wizard state and unified execution flow.
- `packages/ui/src/onboarding/useOnboardingAgentsFileMigration.ts`
  - Loads the Claude user memory migration status and executes the confirmed copy action.
- `packages/ui/src/onboarding/OnboardingDialogParts.tsx`
  - Owns shared wizard chrome such as sidebar, header, and footer.
- `packages/ui/src/onboarding/OnboardingFlowParts.tsx`
  - Owns per-step content rendering.
- `packages/services/src/settings-sync/settingsSyncService.ts`
  - Owns the filesystem operation that copies `{HOME}/.claude/CLAUDE.md` to `{HOME}/.pixcode/AGENTS.md`.
- `apps/pixcode-cli/packages/adapters/src/context/index.ts`
  - Resolves `{HOME}/.pixcode/AGENTS.md` and workspace `AGENTS.md`, then merges both when both exist.

## UX Rules

- The initial inspection and the manual opening of the same wizard were shared, but the result of the hiccup was only the request to initiate it. Manually open, close, switch the workspace (including education) or unmount the old request; Neither old success nor old failure can switch on the window, reset the selection or overwhelm the migration result.
- Manually open the initial inspection that is still in progress and completes the test and finishing the loating. Can't just keep `open` And leaving permanent loating cannot initiate testing in React status updater.
- The initial alerts and empty tests processed remained closed when no manual takeover was undertaken; The enduring meaning of the chapeau remains unchanged. After starting import, the late detection shall not overwrite import progress or results.

- Selection steps never trigger import immediately.
- Import only starts after entering `Migration`.
- The `AGENTS.md` step is also a selection step. It must not copy files until the user starts migration and confirms the overwrite dialog.
- The `Migration` step owns both the running state and the completed result state.
- The settings page reopens the wizard from Data Sync → `Migrate`, always at the `Sessions` step.
