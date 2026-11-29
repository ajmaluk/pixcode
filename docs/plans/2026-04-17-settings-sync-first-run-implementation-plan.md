# Start settings sync (configuration class import) Plan

> ** Status: Historical plan, not written down. ** Dependency ACP/More Agent The draft and the paper. `settings-sync` Modules have been decommissioned or not created; This paper only keeps the decision-making context and cannot serve as an entry point for current realization.

Update: 2026-04-17

## Pre-implementation review

The original plan was based on what was later deleted. `docs/plans/2026-04-17-settings-sync-first-run-design.md`; The design can only be traced back to Git history.

An engineering constraint that needs to be meted out as soon as possible:

- When each source configuration is imported, only a "minimal security map" is done, without seeking to copy the full semantics of the source system to one-on-one PixCode.

Reason:

- `providers / skills / plugins` The three configurations are based on different configurations
- Existing warehouses already have mirrors, drop-off disks, active status management logic.
- If a "full and direct copy + compatible interpretation" logic is invented on a temporary basis in the sync function, the risk of subsequent maintenance will be significantly higher.

This time, therefore, the following elements have been adopted:

- Source Repo for Discovery and Reading
- `settings-sync` Service is responsible for integration and tasking.
- Target is always reused for existing business service or repo capability

## Batch Policy

Press `executing-plans` Rule, default to perform the first three tasks before stopping to report the results.

Batch 1: Task 1 ~ Task 3

Reporting upon completion:

- Achieved content
- Validation Results
- Remaining risks

## Task 1: Define shared type and RPC Channel

### Objective

Yes. `settings-sync` Creates an independent shared interface that avoids direct sharing of internal structures by UI/services.

### Modify File

- Modify: `packages/shared/src/channels.ts`
- Create: `packages/shared/src/settings-sync.ts`
- Modify: `packages/shared/src/index.ts`

### Steps towards realization

1. Yes. `ServiceChannels` Increase `SettingsSync`
2. New `settings-sync.ts`, defines the following types:
   - `SettingsSyncAgent`
   - `SettingsSyncCategory`
   - `SettingsSyncCategorySummary`
   - `SettingsSyncAgentSummary`
   - `SettingsSyncDiscoveryResult`
   - `SettingsSyncSelection`
   - `SettingsSyncProgressEvent`
   - `SettingsSyncImportResult`
   - `SettingsSyncFirstRunPromptState`
3. Type name is neutral and does not bind UI status fields
4. From `packages/shared/src/index.ts` Export these types

### Authentication

- `pnpm typecheck --filter @pixcode/shared` If you do not support it, take the root. `pnpm typecheck`

## Task 2: Create a serviceces skeleton and registration link

### Objective

Take it. `settings-sync` Service access to the existing channel-- > accessor-- > proxy link.

### Modify File

- Create: `packages/services/src/settings-sync/settingsSync.ts`
- Create: `packages/services/src/settings-sync/settingsSyncService.ts`
- Create: `packages/services/src/settings-sync/types.ts`
- Modify: `packages/services/src/accessor.ts`
- Modify: `packages/services/src/index.ts`
- Modify: `packages/services/src/node.ts`
- Modify: `packages/client/src/remoteServiceAccess.ts`

### Steps towards realization

1. Yes. `settingsSync.ts` Definition in `ISettingsSyncService` and `createServiceDescriptor`
2. Yes. `types.ts` defines the type of in-service support:
   - Source repo entry
   - Organisation
   - Mission results
3. Yes. `settingsSyncService.ts` Minimum skeletons achieved in the middle:
   - `detect()` Return empty result
   - `importSelected()` Return empty statistics
   - `getFirstRunPromptState()` and `markFirstRunPromptHandled()` For now. settingService
4. Yes. `accessor.ts`,`index.ts`,`node.ts`,`remoteServiceAccess.ts` Register and Export Complete

### Authentication

- Root `pnpm typecheck`

## Task 3: Complete the initial status

### Objective

Allows the "first reminder only once" to be clearly durable, without matching the import results.

### Modify File

- Modify: `packages/services/src/setting/setting.ts`
- Modify: `packages/services/src/setting/settingService.ts`

### Steps towards realization

1. Yes. `AppSettings` Add the following:
   - `settingsSyncFirstRunPromptHandled?: boolean`
2. Yes. `settingService` Keeps old settings compatible
3. Yes. `settingsSyncService` Provides two call paths:
   - Read prompt state
   - Writing Handled state
4. Annotations:
   - It's a "indicator if it's consumed" not a "involvement success"

### Authentication

- Root `pnpm typecheck`
- Root `pnpm lint`

## Task 4: Achieving the source's discovery capability

### Objective

Discovery. `Claude Code / Codex / OpenCode` /Skills/Plugins source configuration.

### Modify File

- Create: `packages/services/src/settings-sync/repo/claudeSettingsSyncSourceRepo.ts`
- Create: `packages/services/src/settings-sync/repo/codexSettingsSyncSourceRepo.ts`
- Create: `packages/services/src/settings-sync/repo/opencodeSettingsSyncSourceRepo.ts`
- Create: `packages/services/src/settings-sync/repo/shared.ts`
- Modify: `packages/services/src/settings-sync/settingsSyncService.ts`

### Steps towards realization

1. Provide a unified return structure for each source:
   - Whether source found
   - Discovered item list for each category
2. `skills` Finds that priority is given to reusing the existing skills directory rules, without re-engineering paths
3. `plugins` Prefer to existing native root /mirror root rule
4. `providers` Found by source workspace/user config entry for minimum reading
5. aggregate in service `Agent -> Category` Summary

### Authentication

- Add a single or minimum smoke test for service
- Root `pnpm typecheck`

## Task 5: Achieve import task model and process events

### Objective

Converts the user selection to a stable sequence task queue and output a driver-driven UI progress event.

### Modify File

- Modify: `packages/services/src/settings-sync/types.ts`
- Modify: `packages/services/src/settings-sync/settingsSyncService.ts`

### Steps towards realization

1. Take it. `selection` Convert `agent/category` \_Other Organiser
2. Filter entries that are not ticked or discovered
3. Defines the status for each task:
   - `pending`
   - `running`
   - `success`
   - `skipped`
   - `failed`
4. Every mission starts and ends. `onProgress`
5. Summary `successCount / skippedCount / failedCount`

### Authentication

- Single-validation task sequence and aggregated statistics

## Task 6: Make Providers Import

### Objective

Completed `Providers` From source to PixCode , and adhere to " Skip if you exist."

### Modify File

- Modify: `packages/services/src/settings-sync/settingsSyncService.ts`
- Optional Modify: `packages/services/src/model-provider/*` Only when re-use helper is necessary

### Steps towards realization

1. Read source program entry from Discovery result
2. and PixCode Conflict judgement for the current provider list
3. Only existing model processor landing capability is called for missing items
4. Do not write provider storage files directly in the sync service

### Authentication

- Single-check to overwrite "Import Missing Items / Skip Existing Items"

## Task 7: Make Skills and Plugins Import

### Objective

Completed `Skills`,`Plugins` Two types of import and consistency with existing mirror/enabled systems.

### Modify File

- Modify: `packages/services/src/settings-sync/settingsSyncService.ts`
- Optional Modify: Relevant `skillsService` / `plugins*Repo` Helper, only when reuse is insufficient

### Steps towards realization

1. `Skills`: Replicate/image missing skills based on existing source catalogue rules PixCode Controlled position
2. `Plugins`: Minimal import based on existing plugin mirrors or marketplace installation information
3. Harmonized entries exist `skipped`
4. Failures do not block other tasks

### Authentication

- Monometric Overwrite skills/plugins Two types of success/jump/fail

## Task 8: Add UI Hook and First Starter status machine

### Objective

Creates a separate UI-side synchronous stream without entering the existing settings page logic.

### Modify File

- Create: `packages/ui/src/hooks/useSettingsSync.ts`
- Create: `packages/ui/src/settings-sync/SettingsSyncFirstRunDialog.tsx`
- Create: `packages/ui/src/settings-sync/SettingsSyncDiscoveryStep.tsx`
- Create: `packages/ui/src/settings-sync/SettingsSyncSelectionStep.tsx`
- Create: `packages/ui/src/settings-sync/SettingsSyncImportingStep.tsx`
- Create: `packages/ui/src/settings-sync/SettingsSyncCompleteStep.tsx`

### Steps towards realization

1. Hook manage fourth-stage status
2. Component uses the existing design tokens and buttons
3. Collapse List with `Agent -> Category`
4. At least one is allowed for import

### Authentication

- Component test overwrite step switching and button availability

## Task 9: Access Root Initial Trigger Logic

### Objective

Only pops up an import wizard once when the import entry is actually opened for the first time and there is an importable entry.

### Modify File

- Modify: `packages/ui/src/Root.tsx`
- Optional Modify: `packages/ui/src/root/useRootPlatformEffects.ts`
- Optional Modify: Relevant app-shell Initialize Entry

### Steps towards realization

1. Checking after root:
   - Is this the first time you've opened the scene?
   - Prompt state if consumed
   - `detect()` Is there an importable classification
2. Hang out dialog when condition is met
3. Harmonize tags after user click " Not Import " or import successfully
4. Add UI logger to facilitate the initial time series.

### Authentication

- Manually verify that first opening/jump/restart does not pop up

## Task 10: Back-up testing and end-of-service validation

### Objective

Complete core monometry, component testing and final static verification.

### Modify File

- Create/Modify: Correspond to test files

### Steps towards realization

1. Overwrite character, import summary, initial prept state
2. Overwrite UI Four-Step and Main Button Disable Logic
3. Run:
   - `pnpm typecheck`
   - `pnpm lint`

## Batch 1 Scope of implementation

This round begins with:

- Task 1: Define shared type and RPC Channel
- Task 2: Create a serviceces skeleton and registration link
- Task 3: Complete the initial status

Stop reporting after completion and wait for the next feedback.
