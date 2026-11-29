# E2E Business scene catalogue specifications

## Targets and borders

Find by 'business field scenes' E2E. The cataloguing does not change product behaviour, assertions, case ID or access rules; Candidates for conversion are required to record the manual review and replay evidence separately.

Desktop WDIO Example in `packages/desktop/test/e2e/`; Browser still executes the acceptance scripts by their respective Runners. CLI/CUA The independent test entry is not merged into the desktop package.

## Contents compacts

```text
packages/desktop/test/e2e/
  <Business Domain>/<Scenario>/<case>.test.ts
  <Business Domain>/<Scenario>/manual-review/pending/<case>.test.ts
  conversation-session/remote/<scene>/...
  helpers/, pages/, reporting/, fixtures/ # Shared test facilities
packages/web/test/e2e/
  remote-control/<scenario>/manual-review/pending/<case>.mjs
  sharing/<scenario>/manual-review/pending/<case>.mjs
```

- Categorized by major assertions and user targets, not by author, version number, recovery batch or operating platform. (b) Cross-scenarios, for example, retain only one copy under the main acceptance target; Document name remains stable.
- `conversation-session` Checks the full business chain in the real session. Independent set-up, plugin shop, browser and time management in the corresponding business area; Message links are added to the settings instead of opening the settings on an ex-route.
- Formal and candidate status by `manual-review/pending` Path expression. The change is only to remove the two tiers of the catalogue and to preserve the business area and scene. The cataloguing does not amount to manual review, correction or Docker access.
- Default running and formally overwrite audit recursive discovery scene directory, excluding any depth `manual-review`; The visible designation candidate is still operational. SSH Environmental gates, remote queues and access to Docker pools remain in their original membership.
- Fixture continues to use stable `<fixture-domain>/<caseName>.json` Index, scene directory does not copy fixture. manifest/provider #Fixture # `spec` (b) Points to the official objective of preserving the scene; Candidate does not write the current sending path. File fixure, marker, request classification and Timing policy unchanged.
- \_Other Organiser \_Other Organiser `import.meta` resource path, fixture metadata, overlay matrix, running command, CI list and time-consuming weight. Historical run products and cover conclusions are not regenerated.
- An example of a new scenario is the selection of an existing scene, and an independent business objective is required to add the catalogue. Shares the helpper without copying the example.

### 2026-1112 Candidates for the Dialogue

Fixed Staging Baseline `b50bd18a752f` Two sets. macOS Host source code is consistent. Of the 80 candidates for this round, 33 completed the formal independence kit and the default re-play were positive, and the two rounds were adopted 45/45 each. conversation-session The remaining 47 pending files, all desktops left 73. Document-by-document path, operating product, specific environmental constraints and failure to pass[Overwrite Matrix](conversation-session-e2e-coverage-matrix.md#2026-11-12-Conversation and Session Candidate Positive). No changes were made to product behaviour, liberalization claims or the addition of Docker preset.

### 2026-11-10 Manual review and correction

30 candidate documents were reviewed in the current round and the user has confirmed manual review. The following 25 files have completed the positive dry run, the official path independent clip replay and the default replay: two rounds of total 50/50 pass, 0 skip. Default playback by 24 files, 49 tests (in this batch)`packages/desktop/.e2e-artifacts/promotion-1110-default`) and SSH 1 file, 1 test `packages/desktop/.e2e-artifacts/local-docker-20261110103028-ab4b1b` Composition. The independent release of the table is located in the `packages/desktop/.e2e-artifacts/`, each file is loaded only `common.json` With yourself fixure. SSH Runner for the independent wheel `E2E_PROVIDER_REPLAY_FIXTURE_MODE=strict-case-local`, Default Wheel `compatible`; Both rounds passed. `harness/remote/run-local-docker.mjs` Starts the official path.

Maintain the original assertion, performance thresholds and business scene catalogue. Two browser files using the official V4 helper; Historical Search Reuse `isIsolatedE2EHomeDir` Fix old basename guard wrongly rejecting default `.e2e-home` Question. Both rounds verified. Default. HOME (a) Historical searches; Still rejecting Normal HOME, does not change the product search logic. 16 document statements without model `providerRequestPolicy: "none"`, the independent retrieving package is a zero model request. Plugin response contract and synthetic data boundary[Plugin Overwrite Matrix](plugin-management-lifecycle-e2e-coverage-matrix.md).

| Official entrance (relative) `packages/desktop/test/e2e/`)                                 | Number of tests | Independent release.                 |
| ------------------------------------------------------------------------------------------ | --------------: | ------------------------------------ |
| `bots/delivery/bot-large-attachment.test.ts`                                               |              12 | `promotion-1110-explicit-01`         |
| `browser/files/browser-download-navigation-address.test.ts`                                |               1 | `promotion-1110-explicit-02`         |
| `browser/files/browser-local-html-preview.test.ts`                                         |               1 | `promotion-1110-explicit-03`         |
| `plugins/extensions/plugin-extension-entries.test.ts`                                      |               2 | `promotion-1110-explicit-04`         |
| `plugins/extensions/plugin-extension-host-runtime.test.ts`                                 |               1 | `promotion-1110-explicit-05`         |
| `plugins/extensions/plugin-extension-jarvis-host.test.ts`                                  |               2 | `promotion-1110-explicit-06`         |
| `plugins/extensions/plugin-extension-logs.test.ts`                                         |               1 | `promotion-1110-explicit-07`         |
| `plugins/extensions/plugin-extension-mention.test.ts`                                      |               2 | `promotion-1110-explicit-08`         |
| `plugins/extensions/plugin-extension-network.test.ts`                                      |               1 | `promotion-1110-explicit-09`         |
| `plugins/extensions/plugin-extension-plugin-project.test.ts`                               |               1 | `promotion-1110-explicit-10`         |
| `plugins/extensions/plugin-extension-session-approvals.test.ts`                            |               1 | `promotion-1110-explicit-11-final`   |
| `plugins/extensions/plugin-extension-sessions-read.test.ts`                                |               2 | `promotion-1110-explicit-12`         |
| `plugins/extensions/plugin-extension-sessions-write.test.ts`                               |               2 | `promotion-1110-explicit-13`         |
| `plugins/extensions/plugin-extension-settings.test.ts`                                     |               1 | `promotion-1110-explicit-14`         |
| `plugins/extensions/plugin-extension-start-draft.test.ts`                                  |               1 | `promotion-1110-explicit-15`         |
| `plugins/extensions/plugin-extension-views.test.ts`                                        |               1 | `promotion-1110-explicit-16`         |
| `plugins/extensions/plugin-store-extension-compat.test.ts`                                 |               1 | `promotion-1110-explicit-17`         |
| `settings/agent/settings-agent-behavior.test.ts`                                           |               3 | `promotion-1110-explicit-18`         |
| `settings/general/settings-navigation-search.test.ts`                                      |               4 | `promotion-1110-explicit-19`         |
| `ui-shell/composer/draft-greeting-layout.test.ts`                                          |               1 | `promotion-1110-explicit-20`         |
| `ui-shell/navigation/sidebar-rich-content-performance.test.ts`                             |               2 | `promotion-1110-explicit-21`         |
| `ui-shell/navigation/sidebar-toggle-performance.test.ts`                                   |               2 | `promotion-1110-explicit-22`         |
| `workspace/projects/project-native-directory-picker.test.ts`                               |               1 | `promotion-1110-explicit-23`         |
| `ui-shell/navigation/command-center-history-search.test.ts`                                |               3 | `promotion-1110-explicit-24`         |
| `conversation-session/remote/connection/conversation-session-remote-draft-prewarm.test.ts` |               1 | `local-docker-20261110102824-d5e7e3` |

The remaining 5 files were kept and failed to separate the records from unverified:

| Can not open message                                         | Outcome of the current round and unovercovered entries                                                                                                                                       |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `plugin-extension-sessions.test.ts`                          | Failed: set the sidebar start-up page after return is invisible; The cancelled start-up page authorized line and audit field were not completed. Evidence:`desktop-e2e-20261110-091822-523`. |
| `office-preview-security.test.ts`                            | OPS01/03 Adopted; OPS02 Wait. XLSX Canvas timeout, subsequent extra-chain and sheet jump not executed. The evidence is as above.                                                             |
| `conversation-session-streaming-history-performance.test.ts` | Failed: Compact requests lack of fixture, release service returns 500, no fluid performance and subsequent navigation assertion. Evidence:`promotion-1110-pending-extra`.                    |
| `windows-tray-export-logs.test.ts`                           | Not implemented: currently macOS, requires Windows live machines; Cannot count platform kip as pass.                                                                                         |
| `conversation-session-snapshot-retention.test.ts`            | Not implemented: independent `node:test + CDP` (a) Production of examples for use in renderer; Formal runner access is not complete and cannot move in directly WDIO.                        |

Validation of current cycle macOS Electron, SSH Linux arm64 service end and available browsers/real shared-host Path, not equal to cell phone live or Windows/Linux Desktop authentication. Docker preset or three platforms CI access is not added.

Code check: Desktop E2E Passed with root type inspections, Lint, architecture inspections, review coverage; Lint 's 671 warnings are not in this change document. Testing and JSON Format, path and fixure contract check passed.

### 2026-11-11 Rule of response language

User confirmed manual review. The following 2 files are positive, with the full path stand-alone clips replaying 3/3 and default replaying 3/3 pass, 0 skipping; All the products are located in... `packages/desktop/.e2e-artifacts/`.

| Official entrance (relative) `packages/desktop/test/e2e/`)                 | Number of tests | Independent release.              | Default Release Back              |
| -------------------------------------------------------------------------- | --------------: | --------------------------------- | --------------------------------- |
| `conversation-session/context/conversation-session-reply-language.test.ts` |               2 | `desktop-e2e-20261111-150547-179` | `desktop-e2e-20261111-150744-654` |
| `settings/agent/settings-agent-behavior-reply-language.test.ts`            |               1 | `desktop-e2e-20261111-150938-754` | `desktop-e2e-20261111-151050-649` |

- Reply Language (Present)RL01–RL09, non-MCS and MCS (Dual variants) `e2e:promote --reviewed --apply` Turn around. `audit:conversation-session-coverage` Adopted; Independent Reload Only `common.json` With this example fixture.
- SAB04 Manual conversion by existing setup domain: `fixtures/cases/settings/` and `fixtures/upstream/settings/` of the United Nations, the Declaration `providerRequestPolicy: "none"`; Neither round of angent logs has a model request.
- Only verify this round macOS Electron; Windows was born before rebase to status, Linux and the cell phone were not verified. RL is here. `conversation-session/**` Down with the CI. conversation-session The operation of the inventory; SAB04 Not on the CI list; Docker preset is not added.

## Operational domain navigation

| Contents                                                                      | Scope of operations                     | Number of documents |
| ----------------------------------------------------------------------------- | --------------------------------------- | ------------------: |
| [auth-config](../../packages/desktop/test/e2e/auth-config/)                   | Login and evidence                      |                  12 |
| [automations](../../packages/desktop/test/e2e/automations/)                   | Time and Free Task Management           |                   7 |
| [bots](../../packages/desktop/test/e2e/bots/)                                 | Bot Message Access and Delivery         |                  18 |
| [browser](../../packages/desktop/test/e2e/browser/)                           | Internal Browser                        |                  17 |
| [coding-plan](../../packages/desktop/test/e2e/coding-plan/)                   | Packages, promotions and entitlements   |                   8 |
| [conversation-session](../../packages/desktop/test/e2e/conversation-session/) | Business links in sessions              |                 581 |
| [feedback](../../packages/desktop/test/e2e/feedback/)                         | Help, feedback and logs                 |                   6 |
| [git](../../packages/desktop/test/e2e/git/)                                   | Git Submit and Work Tree                |                   2 |
| [infrastructure](../../packages/desktop/test/e2e/infrastructure/)             | Start and test running facilities       |                   5 |
| [plugins](../../packages/desktop/test/e2e/plugins/)                           | Plugin Management and Extension         |                  38 |
| [remote-control](../../packages/desktop/test/e2e/remote-control/)             | Desktop Remote Control Entry            |                   5 |
| [resource-manager](../../packages/desktop/test/e2e/resource-manager/)         | Resource management and telemetry       |                   5 |
| [settings](../../packages/desktop/test/e2e/settings/)                         | Settings, model providers and shortcuts |                  26 |
| [ui-shell](../../packages/desktop/test/e2e/ui-shell/)                         | Main interface, sidebar and panel       |                  27 |
| [usage-stats](../../packages/desktop/test/e2e/usage-stats/)                   | Use statistics                          |                   1 |
| [workspace](../../packages/desktop/test/e2e/workspace/)                       | Project Workspaces and Files            |                  14 |

Session Remote scene is located at `conversation-session/remote/`, continues to retain the session fixure contract; `remote-control` Checks desktop end remote switches and login portals.

## Desktop Classification Index

The numbers are snapshots of 2026-11-09 at the time of cataloguing and are not included in the current round; No, it's not. `it` Number or through number. 759 WDIO Documents (533 official, 226 candidates) and 13 browsers receiving scripts; Examples of candidates that have not been implemented or that have failed remain as they were.

| Field / scene                                                                                                           | Formal WDIO | Candidates WDIO | Browser script |
| ----------------------------------------------------------------------------------------------------------------------- | ----------: | --------------: | -------------: |
| [auth-config/credentials](../../packages/desktop/test/e2e/auth-config/credentials/)                                     |           1 |               4 |              0 |
| [auth-config/login](../../packages/desktop/test/e2e/auth-config/login/)                                                 |           3 |               1 |              0 |
| [auth-config/session](../../packages/desktop/test/e2e/auth-config/session/)                                             |           3 |               0 |              0 |
| [automations/off-peak](../../packages/desktop/test/e2e/automations/off-peak/)                                           |           3 |               0 |              0 |
| [automations/schedule](../../packages/desktop/test/e2e/automations/schedule/)                                           |           3 |               0 |              0 |
| [automations/workflows](../../packages/desktop/test/e2e/automations/workflows/)                                         |           1 |               0 |              0 |
| [bots/channels](../../packages/desktop/test/e2e/bots/channels/)                                                         |           6 |               1 |              0 |
| [bots/delivery](../../packages/desktop/test/e2e/bots/delivery/)                                                         |           4 |               1 |              0 |
| [bots/runtime](../../packages/desktop/test/e2e/bots/runtime/)                                                           |           6 |               0 |              0 |
| [browser/design](../../packages/desktop/test/e2e/browser/design/)                                                       |           5 |               0 |              0 |
| [browser/files](../../packages/desktop/test/e2e/browser/files/)                                                         |           1 |               2 |              0 |
| [browser/permissions](../../packages/desktop/test/e2e/browser/permissions/)                                             |           2 |               0 |              0 |
| [browser/settings](../../packages/desktop/test/e2e/browser/settings/)                                                   |           1 |               0 |              0 |
| [browser/tabs](../../packages/desktop/test/e2e/browser/tabs/)                                                           |           4 |               2 |              0 |
| [coding-plan/account](../../packages/desktop/test/e2e/coding-plan/account/)                                             |           3 |               0 |              0 |
| [coding-plan/highspeed](../../packages/desktop/test/e2e/coding-plan/highspeed/)                                         |           0 |               2 |              0 |
| [coding-plan/upgrade](../../packages/desktop/test/e2e/coding-plan/upgrade/)                                             |           3 |               0 |              0 |
| [conversation-session/attachments](../../packages/desktop/test/e2e/conversation-session/attachments/)                   |          11 |               1 |              0 |
| [conversation-session/automations](../../packages/desktop/test/e2e/conversation-session/automations/)                   |           9 |               2 |              0 |
| [conversation-session/background](../../packages/desktop/test/e2e/conversation-session/background/)                     |           8 |               2 |              0 |
| [conversation-session/branching](../../packages/desktop/test/e2e/conversation-session/branching/)                       |          10 |               3 |              0 |
| [conversation-session/browser-use](../../packages/desktop/test/e2e/conversation-session/browser-use/)                   |           5 |               2 |              0 |
| [conversation-session/composer](../../packages/desktop/test/e2e/conversation-session/composer/)                         |          12 |               3 |              0 |
| [conversation-session/context](../../packages/desktop/test/e2e/conversation-session/context/)                           |          10 |               2 |              0 |
| [conversation-session/editing](../../packages/desktop/test/e2e/conversation-session/editing/)                           |           5 |               2 |              0 |
| [conversation-session/entitlements](../../packages/desktop/test/e2e/conversation-session/entitlements/)                 |           7 |               0 |              0 |
| [conversation-session/execution](../../packages/desktop/test/e2e/conversation-session/execution/)                       |          10 |               2 |              0 |
| [conversation-session/goals](../../packages/desktop/test/e2e/conversation-session/goals/)                               |           9 |               1 |              0 |
| [conversation-session/history](../../packages/desktop/test/e2e/conversation-session/history/)                           |           5 |               1 |              0 |
| [conversation-session/hooks](../../packages/desktop/test/e2e/conversation-session/hooks/)                               |           2 |               1 |              0 |
| [conversation-session/models](../../packages/desktop/test/e2e/conversation-session/models/)                             |          40 |               5 |              0 |
| [conversation-session/permissions](../../packages/desktop/test/e2e/conversation-session/permissions/)                   |          16 |               0 |              0 |
| [conversation-session/planning](../../packages/desktop/test/e2e/conversation-session/planning/)                         |           9 |               0 |              0 |
| [conversation-session/plugins](../../packages/desktop/test/e2e/conversation-session/plugins/)                           |          18 |               3 |              0 |
| [conversation-session/presentation](../../packages/desktop/test/e2e/conversation-session/presentation/)                 |          16 |               9 |              0 |
| [conversation-session/projects](../../packages/desktop/test/e2e/conversation-session/projects/)                         |          14 |              10 |              0 |
| [conversation-session/queue](../../packages/desktop/test/e2e/conversation-session/queue/)                               |          13 |               2 |              0 |
| [conversation-session/remote/configuration](../../packages/desktop/test/e2e/conversation-session/remote/configuration/) |           7 |              12 |              0 |
| [conversation-session/remote/connection](../../packages/desktop/test/e2e/conversation-session/remote/connection/)       |          15 |              21 |              0 |
| [conversation-session/remote/data-sync](../../packages/desktop/test/e2e/conversation-session/remote/data-sync/)         |           0 |              15 |              0 |
| [conversation-session/remote/execution](../../packages/desktop/test/e2e/conversation-session/remote/execution/)         |           8 |               7 |              0 |
| [conversation-session/remote/installation](../../packages/desktop/test/e2e/conversation-session/remote/installation/)   |           7 |              21 |              0 |
| [conversation-session/remote/mobile](../../packages/desktop/test/e2e/conversation-session/remote/mobile/)               |           0 |               8 |              0 |
| [conversation-session/remote/navigation](../../packages/desktop/test/e2e/conversation-session/remote/navigation/)       |          17 |              13 |              0 |
| [conversation-session/runtime](../../packages/desktop/test/e2e/conversation-session/runtime/)                           |          11 |              10 |              0 |
| [conversation-session/session-control](../../packages/desktop/test/e2e/conversation-session/session-control/)           |           3 |               4 |              0 |
| [conversation-session/sharing](../../packages/desktop/test/e2e/conversation-session/sharing/)                           |           3 |               2 |              0 |
| [conversation-session/smoke](../../packages/desktop/test/e2e/conversation-session/smoke/)                               |           2 |               0 |              0 |
| [conversation-session/subagents](../../packages/desktop/test/e2e/conversation-session/subagents/)                       |          19 |               2 |              0 |
| [conversation-session/task-management](../../packages/desktop/test/e2e/conversation-session/task-management/)           |          20 |               4 |              0 |
| [conversation-session/telemetry](../../packages/desktop/test/e2e/conversation-session/telemetry/)                       |           4 |               2 |              0 |
| [conversation-session/tools](../../packages/desktop/test/e2e/conversation-session/tools/)                               |          29 |               1 |              0 |
| [conversation-session/workflows](../../packages/desktop/test/e2e/conversation-session/workflows/)                       |          25 |               0 |              9 |
| [feedback/help](../../packages/desktop/test/e2e/feedback/help/)                                                         |           3 |               0 |              0 |
| [feedback/logs](../../packages/desktop/test/e2e/feedback/logs/)                                                         |           1 |               1 |              0 |
| [feedback/upload](../../packages/desktop/test/e2e/feedback/upload/)                                                     |           1 |               0 |              0 |
| [git/commit](../../packages/desktop/test/e2e/git/commit/)                                                               |           1 |               0 |              0 |
| [git/worktrees](../../packages/desktop/test/e2e/git/worktrees/)                                                         |           0 |               1 |              0 |
| [infrastructure/lifecycle](../../packages/desktop/test/e2e/infrastructure/lifecycle/)                                   |           1 |               0 |              0 |
| [infrastructure/smoke](../../packages/desktop/test/e2e/infrastructure/smoke/)                                           |           4 |               0 |              0 |
| [plugins/extensions](../../packages/desktop/test/e2e/plugins/extensions/)                                               |           0 |              15 |              0 |
| [plugins/installation](../../packages/desktop/test/e2e/plugins/installation/)                                           |           6 |               4 |              0 |
| [plugins/marketplace](../../packages/desktop/test/e2e/plugins/marketplace/)                                             |           6 |               2 |              0 |
| [plugins/runtime](../../packages/desktop/test/e2e/plugins/runtime/)                                                     |           3 |               1 |              0 |
| [plugins/telemetry](../../packages/desktop/test/e2e/plugins/telemetry/)                                                 |           1 |               0 |              0 |
| [remote-control/authentication](../../packages/desktop/test/e2e/remote-control/authentication/)                         |           1 |               2 |              0 |
| [remote-control/connection](../../packages/desktop/test/e2e/remote-control/connection/)                                 |           0 |               1 |              1 |
| [resource-manager/network](../../packages/desktop/test/e2e/resource-manager/network/)                                   |           1 |               0 |              0 |
| [resource-manager/processes](../../packages/desktop/test/e2e/resource-manager/processes/)                               |           1 |               0 |              0 |
| [resource-manager/storage](../../packages/desktop/test/e2e/resource-manager/storage/)                                   |           1 |               0 |              0 |
| [resource-manager/telemetry](../../packages/desktop/test/e2e/resource-manager/telemetry/)                               |           2 |               0 |              0 |
| [settings/agent](../../packages/desktop/test/e2e/settings/agent/)                                                       |           2 |               1 |              1 |
| [settings/general](../../packages/desktop/test/e2e/settings/general/)                                                   |           4 |               1 |              0 |
| [settings/mcp](../../packages/desktop/test/e2e/settings/mcp/)                                                           |           1 |               2 |              0 |
| [settings/providers](../../packages/desktop/test/e2e/settings/providers/)                                               |          11 |               0 |              0 |
| [settings/shortcuts](../../packages/desktop/test/e2e/settings/shortcuts/)                                               |           3 |               0 |              0 |
| [ui-shell/composer](../../packages/desktop/test/e2e/ui-shell/composer/)                                                 |           2 |               1 |              0 |
| [ui-shell/marketing](../../packages/desktop/test/e2e/ui-shell/marketing/)                                               |           6 |               0 |              0 |
| [ui-shell/navigation](../../packages/desktop/test/e2e/ui-shell/navigation/)                                             |           5 |               4 |              0 |
| [ui-shell/panels](../../packages/desktop/test/e2e/ui-shell/panels/)                                                     |           5 |               1 |              0 |
| [ui-shell/performance](../../packages/desktop/test/e2e/ui-shell/performance/)                                           |           0 |               0 |              1 |
| [ui-shell/permissions](../../packages/desktop/test/e2e/ui-shell/permissions/)                                           |           1 |               0 |              0 |
| [ui-shell/updates](../../packages/desktop/test/e2e/ui-shell/updates/)                                                   |           0 |               0 |              1 |
| [usage-stats/application](../../packages/desktop/test/e2e/usage-stats/application/)                                     |           1 |               0 |              0 |
| [workspace/files](../../packages/desktop/test/e2e/workspace/files/)                                                     |           3 |               1 |              0 |
| [workspace/projects](../../packages/desktop/test/e2e/workspace/projects/)                                               |           0 |               1 |              0 |
| [workspace/recovery](../../packages/desktop/test/e2e/workspace/recovery/)                                               |           1 |               0 |              0 |
| [workspace/runtime](../../packages/desktop/test/e2e/workspace/runtime/)                                                 |           7 |               1 |              0 |

## Web Browser Acceptance

`remote-control` (b) Distinction between anatomy, projects, transfers; `sharing` It's divided into authentification, content, workflows. 18 entry scripts with 4 scenes helper/fixture Move together, keep the original start-up and candidate status.

## Run Example

```bash
# Formal scenario collection; by default, candidates will continue to be excluded and remote cases that do not meet environmental access restrictions will be excluded.
pnpm --filter @pixcode/desktop test:e2e -- --spec './test/e2e/conversation-session/queue/**/*.test.ts'

# Single formal use case.
pnpm --filter @pixcode/desktop test:e2e -- --spec './test/e2e/conversation-session/composer/conversation-session-first-send.test.ts'

# Preview of candidates for regularization: retain the editing scene and do not automatically approve the review.
pnpm --filter @pixcode/desktop e2e:promote -- --spec './test/e2e/conversation-session/editing/manual-review/pending/conversation-session-edit.test.ts'
```

## Migration and acceptance

1. Ensure that there is no new, missing or duplicated documentation, formal/candidature collections, Docker preset, remote queues and CI weights before and after migration.
2. Operating engineering returns, validation of nested discoveries, candidate exclusions, environmental door barriers, formal target for fixture, retrofitting and access paths.
3. Run E2E Type check, root type check, Lint, structure check, fixture check and session cover audit; Checks old path residue and file resource resolution.
4. Verify smoke and representative after moving with real desktop runner case-local replay; Browser script checks resources and module paths. The directory migration certification does not expand the existing platform or business cover statement.

Related processes:[Session development process](conversation-session-e2e-development-workflow.md),[Container Run](desktop-e2e-container.md),[Formal Overwrite Matrix](conversation-session-e2e-coverage-matrix.md).
