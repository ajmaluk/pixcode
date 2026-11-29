# Common/programming model: impact and validation

## Interface mode switch site acceptance (2026-10-28)

I'll see you at the contract.[Business site](../monitoring/business-monitoring.md#interface-mode-switch-ui_mode_switch2026-10-28). Follow the official usage. `packages/desktop/test/e2e/ui-shell/navigation/general-coding-mode.test.ts` It's... MODE-01, through real UI operation and at the end `/event/report` Transfer border check fields; MODE-02/03 Continue to verify panels and PTY Reservations.

| scene                                                                              | Expected and evidence                                                                                                 | Current Status                                                                         |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Settings, header menus, Onboarding practical applications                          | 3 existing region, ck, previous_ui_mode / ui_mode correct                                                             | MODE-01 Pass.                                                                          |
| Equivalent selection, refreshing, guiding drafts and closing                       | Do Not Add Events                                                                                                     | MODE-01 Pass.                                                                          |
| Guide external/internal shortcut keys, and subsequent submission of the same value | The model is indeed changed but not reported, and the same value is not reported; Next Menu Event Use Old Time Values | MODE-01 Pass.                                                                          |
| Overwindow broadcast, helipad saving failed                                        | We're not going to repeat it. We're not going to repeat it.                                                           | No corresponding failure/multi-windows in current cycle E2E, check the call chain only |
| Cellular Web and Production Library                                                | (b) Keep the white list of mobile phones and do not add new exits; The service received correctly                     | Cell phone live, production inventory unverified                                       |

Do not resume the retired App business unit measurement. E2E Reads the function to collect only events, wait conditions only to check the number, and after completing the uniform assertion of the type, source, and back-and-forward mode of events, to avoid the field error being packaged in the query as a waiting failure.

Current round macOS Desktop, Chinese, dark theme E2E Pass 2/2 with the operational identifiers `desktop-e2e-20261028091729374-p35453-b6ac858286a53e69` The evidence is... `packages/desktop/.e2e-artifacts/<Run ID>/summary.md`. Windows, Linux, light theme not running. Root type checks, E2E Type check, Lint and structural check passed; The selected result of the affected project test is 0.

## Feature Summary

| Field                         | Value                                                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Developer intent / capability | M1 Disparities in presentation and panel retention of generic and programming modes                                            |
| Change layer                  | presentation, option-source, draft-default, validation, persistence                                                            |
| Operating mode                | implementation-handoff; Complete validation by recognized product semantic                                                     |
| Primary seeds                 | `createPixCodeStore`,`useIsGeneralMode`,`useAppPanels`,`ToolCallBlockComponent`,`ConversationRowView`                          |
| Out of scope                  | Model alerts, product management, uniform file previews, setting button shifts, modifications continuous/replayable Agreements |

## UI Surface Matrix

| User scene / UI entrance            | Shared realization                                       | Presentation/authority owner, default and drop point | Verify / Submit Action                        | Mode Boundary / Isolation Not Variables                                                |
| ----------------------------------- | -------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------- |
| Set Appearance / Header Menu Switch | `settingsCodePreview` / `WorkspaceSidebarFooter`         | PixCodeStore; Default coding; localStorage           | setInterfaceMode / Existing broadcasts        | Desktop/Web (a) Shared; Do not change task mode, model or permission                   |
| View commands and file changes      | `ToolCallBlocks` Four renderers.                         | Original tool node, displayed only by birth          | canToggle/forceOpen, Title and Details Filter | Do not delete the original result; Document click still following the existing preview |
| Thinking / Formal Answer            | `ConversationRowView` / `MessageResponse`                | Original row; Code Preview Prefer                    | Thinking about the originals. forceCodeWrap   | Fluid/completed applications; Do not write back the original                           |
| Status Git / Round Summary          | `conversationStatusPanelModel` / `ConversationTurnGroup` | Original Git and Job Projection                      | Hide Git model / Summary                      | Do not stop Git query or rewrite repository                                            |
| New Review/Terminal                 | `AnimatedSidePanePanel` / quickPick / Terminal           | useAppPanels; Existing labels and terminal status    | Filter Options, Stop New                      | (ii) The reservation is opened; Close or work.                                         |
| External Open                       | `WorkspaceEditorButtonGroup` / openWithEditors           | Installed / With Selection Preferences               | Filter as File Manager                        | Do not overwrite saved editor preferences                                              |
| Dev set up quarantine               | SettingService                                           | Visible home overwrite/ original environment retreat | Yes, I do. get/update                         | Compatibility of original path when not configured                                     |

## Shared And Divergent Behavior

Share components to read the same mode preferences. The candidate filtering and presentation rules are implemented separately by the entrance; Opened tab and terminal to maintain independent owner. No remote configuration, runtime submission or semantic restoration is added. (b) The retention limit for a non-native editor/browser for Web; The cell phone does not repeat the original start-up capability of Desktop.

## Feature Relationships

| Rank           | From -> Semantic edge -> To                                         | Reasons and evidence                                        |
| -------------- | ------------------------------------------------------------------- | ----------------------------------------------------------- |
| must-inspect   | - Prefer - > projects-to > Dialogue/set-up/panel entrance           | All useIsGeneralMode Caller with createQuickPickCommands    |
| must-inspect   | Mode Switch - > must-not-mutate - > Open panel status               | useAppPanels Return original sidePaneState / isTerminalOpen |
| should-inspect | Mode - > projects-to - Code change, Git area.                       | MessageResponse, conversationStatusPanelModel               |
| conditional    | Dev Environment - > persists-to - > Independent Setup Directory     | SettingService.resolveUserHomeDir                           |
| invariant-only | UI preferences-- must-remain-isolated-from -> Agent / remote stream | Shared protocol, runtime, relay no change                   |
| evidence-only  | Single / Pending UI E2E -> covered-by - > Table Cases               | A single test is not a remote-to-end certificate.           |

## State Owners And Commit Sinks

For more details. [Function spec](../ui/general-coding-mode.md) the status map. PixCodeStore owns mode; useAppPanels/taskSidePaneMemory Have panels; TerminalSsession owns PTY; CLI/runtime Cannot initialise Evolution's mail component. Sets the service environment restoration to change only the configuration under the visible Dev home.

## Must-Preserve Invariants

Mode Switches Do Not Close PTY, do not lose tabs and selected items, do not change the original text, do not change the preference for changing lines, do not trigger model requests, do not spread replayable cell phones back to desktop consinuous.

## Codegraph Evidence

Current tool environment does not have codegraph service or CLI; No codegraph depth 2 scans performed. The exact RG and current diff tracks the shared symbol, the direct caller and the test, and cannot be claimed to have completed the code map scan.

## Graph Drift Candidates / Graph Delta

An existing semantic map does not contain an interface mode; Registered in confirmed range, preferences owner and entry relationships. The graph does not record the unimplemented proposal for "Unified open file content by filename ". The code seed's mechanical solvency is independently verified, and codegraph authentication is still not available.

## Boundary Decisions / Clarification Log

- accepted: user requires a common/programming model; General hidden technology portal, keep the panel that has been opened.
- accepted: User confirms that it is currently available and enters the pre-submission test, document stage; Do not submit or send.
- ignored: Unified preview of file name, currently maintained patch/file Rules; The discussion is not mistaken for this new addition.
- pruned: Full organization of different models/providers, mode not requested; is represented by UI preferences and tools.
- Pruned: Themes x language x workspace in full; This round of desktops covers the default theme in Chinese, and the long-distance identity hooks are used to save shared status, with original multiplatforms and mobile phones left for physical environment validation.

## Accepted Cases / Coverage Matrix

| ID      | Setup                                                      | Action                              | Asserves / Non-UI Evidence                                                                               | Verify access and status                 |
| ------- | ---------------------------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| MODE-01 | Unvalued/old/unlawful                                      | Initialization and Switches         | Default/compatibility correct, save preferences, no echoes                                               | unit passed                              |
| MODE-02 | Coding, bottom terminal with git/terminal Tabs are on.     | coding -> general -> coding         | Same tab id, active item, folding status; Closures remain available; New Controlled                      | hook passed; pending Electron 2/2 passed |
| MODE-03 | General, empty side panel                                  | View start-up page/add/command menu | None review/terminal, New button hides, browser entrance retains                                         | unit passed; pending Electron 2/2 passed |
| MODE-04 | Implementation/modification tool, running/completed/failed | Switch Mode                         | Details Visibility Change, Failed Status Retention, Original Node Unmodified                             | unit passed                              |
| MODE-05 | Think about the original connection. The answer is code.   | Projection and Cutback              | Thinking about restoring the original connection; Reply line break does not overwrite saving preferences | unit passed                              |
| MODE-06 | Git status and installed editor                            | Switch Mode                         | Git hides, file manager retains                                                                          | unit passed                              |
| MODE-07 | Visible Dev home / Normal home                             | Update Settings                     | Write target settings only. Do not contaminate real home                                                 | service unit passed                      |

## Planning Handoff / E2E Handoff Notes

- UI E2E:`ui-shell/manual-review/pending/general-coding-mode.test.ts`; No model request, no response required.
- Existing dialogue data rendering is covered by a component sheet; This is not a fake model output to impersonate a real network.
- E2E Use independent test home and frame run-scoped Process; Do not operate an example of user development.
- New E2E Keepping; Whether or not to move to a docker suit is treated separately and according to the life cycle.
- There is no need to repeat the semantic confirmation. To be completed: original Windows/Linux Photo from the Facebook page of the website, used under a Creative Commons license

## Verification Results

2026-09-11, macOS arm64, Node 24.14.0 / pnpm 10.33.2; Baseline `042a36cad2`.

- Remove the link single measure before the thought filter: run a change file for the actual working tree `vitest related --run` 410 documents passed, 4119 passed / 3 skinped. It's not just a comparison. HEAD The result of the empty range.
- Removes the orientation single measure before the thought filter: 8 files, 121 are all passed (overlapping the association single measure, no stacking). Covers preferences for integration, endurance, no echo on broadcast, panel owner, display of running/complete/failure tools, reflection on fences, response code containers/copy/line break-in, Git projection, editor filtering and Dev home isolation.
- Independent Electron: This page pending spec 2/2 adopted. Actual creation of review, side and bottom terminals, toggle mode to verify tab id/Selection unchanged, already existing PTY (b) Output independent tagging, closing valid; Checks the settings/headers menu/upholstering preferences.
- `pnpm lint`:0 errors,41 warnings; Not found in new file.
- `pnpm typecheck`,`pnpm --filter @pixcode/desktop typecheck:e2e`,`pnpm architecture:check --changed`: Through, new non-compliance with structure 0.
- `pnpm verify:pre-push`\_: adopted; Compared phases of the committee because it has not yet been created `origin/staging..HEAD` Empty and skip. The task tree link alone test above validates the current non-submitted code and must still go through the book again when the true push is applied.
- Document change format checks: 44 documents were adopted; Three big ones. catalog/matrix Yes. HEAD There is also a formatting problem, adding only this coverage index and not reordering all of its historical tables. `git diff --check` Pass.
- Baseline check: work is approaching the stage of the current round; Eventually. `--no-fetch` Check for synchronization. Finally online setch cause `git.example.invalid:443` The connection fails overtime, and the remote end should be refreshed before submission/push.
- Graph YAML, node relationships and code seed files/signs existential validation pass; No codegraph scans performed.

### Remove the authentication after the thought code filter

By the latest product, delete the thought code filter function and its seven filters. `ReasoningRowView` Restoring original connection with statusing; Do not change the original Markdown rendering and folding behavior.

- Directed Run `interfaceMode.test.ts`,`v4ConversationRowViewUserEdit.test.ts`,`messageResponseStreamdownMode.test.ts`: 3 documents, 83 adopted.
- `pnpm lint`:0 errors,41 warnings;`pnpm typecheck`,`pnpm architecture:check --changed`(0 images) and `git diff --check` Pass.
- This round is not running again, Electron. E2E, As explained above E2E The result comes from before the filter was removed.

### File Right-Key Menu Range Adjustment

(b) Revert the mode filtering and temporary testing of the right-click menu of the answer file, as determined by the latest product; Responds to file links, left-bar file tree to maintain the original full external application candidate and remote availability limit. The top Open button is kept as a mode filter.

3 documents, 48 adopted after withdrawal; lint (0 errors, 41 warnings), typecheck, structural inspection and `git diff --check` Pass.

### Authentication after Syncging (2026-09-11)

- From `042a36cad2` Quick to the current round of online access `origin/staging`:`87d6a7b2fc` 81 submissions included.
- Unsubmitted changes and full restoration of 8 untracked functionality files; Two dialogue-tested directory documents conflicted with upstream content and additional mode chapters. Demo Directory `mode-output-demo1/` Reservations.
- `pnpm install --frozen-lockfile --prefer-offline`,`pnpm typecheck`,`pnpm lint`(0 errors, 41 warnings), structural inspections (0 images), baseline freshness inspections and `git diff --check` Pass.
- Work tree-related monometry: 413 files, 410 papers / 3 failed; 4157 passed / 4 timeout / 3 skipped. Timeout involves auto-update, settings write and SSH Configure to read.
- After the first round, `--maxWorkers=1` Repeat the 3 test documents listed above: 93/93 was adopted in full, no timeout restrictions were relaxed and no corresponding business logic was modified. The two rounds overlap and do not add up.
- Current round unrun complete Electron E2E; Previous E2E The evidence is the old baseline. Could not close temporary folder:%s

### Mode of operation and evidence

For the first time, clean construction was performed (required to store dependent installed):

```bash
PIXCODE_E2E_MANUAL_REVIEW=1 \
PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE="$PWD/config/provider/pixcode-builtin.json" \
  mise exec -- pnpm --filter @pixcode/desktop test:e2e -- \
  --spec './test/e2e/ui-shell/manual-review/pending/general-coding-mode.test.ts'
```

This round is complete. E2E Build, only frames are used for subsequent modification of tests `PIXCODE_E2E_SKIP_BUILD=1 PIXCODE_E2E_SKIP_AGENT_BUILD=1` Reuse construction. Visible provider config to prevent test start-up back to unfinishable remote configurations; No model response will be changed, and no request for dialogue will be sent.

Electron, pass the report: `packages/desktop/.e2e-artifacts/desktop-e2e-20260910161155755-p86485-1e1dbe00b0b94651/summary.md`.

Local results are located in `.cache/concise-professional/`:`prep-related.log`,`mode-unit-final.log`,`mode-e2e.log`,`prep-lint.log`,`prep-typecheck.log`,`prep-e2e-typecheck.log`,`prep-prepush.log`. Logs are local authentication products and are not included in submissions.

Failure diagnosis: Initial running card initialization at startup configuration; One time webDriver session created timeout. The first draft of the model test is still in use. DOM Click to open Radix trigger, and then toggle consecutively without waiting for the old menu to exit. This will eventually change to a real click and wait for the old menu to be unloaded; No fixed sleep has been added, nor has the product logic been modified for these test issues.

### Undeclared Overwrite

Windows/Linux Native run, live mobile remote control, other languages/themes, Docker replay/CI Could not close temporary folder:%s New E2E Continues to keep sending and cannot be written as official CI coverage; The document link file preview is still outside the scope of this exercise. `mode-output-demo1/` It is a manual test product, which is kept locally and excludes submission.

### MR Preparation for Retest (2026-09-14)

- Baseline:`c71d91499b` Objective `origin/staging` Yes. `2408407197`; Online baseline check passed.
- `pnpm typecheck`,`pnpm lint`(42 warnings, 0 errors), structural checks (0 images) and `git diff --check` Pass.
- First round of separate measurements of association: 418 documents adopted, 4163 adopted, 3 skipped; Could not close temporary folder:%s E2E Starts the process to complete the Electron installation, and the two files are running back and forth, 74/74, through.
- The current Electron mode is used for example 2/2 passing. Revaluing the two interactive assumptions that test itself: xterm hides textarea without direct access; The Radix menu exits the animation before clicking on the browser entrance. Change to wait for the menu to unload, click on the visible terminal and verify the focus without modifying the product to achieve or add a fixed sleep.
- Adoption of the report: `packages/desktop/.e2e-artifacts/desktop-e2e-20260914125059185-p5323-92d9bc8a33e5b101/summary.md`; Screenshot:`packages/desktop/.e2e-artifacts/general-coding-mode/general-mode-pty.png`. All local certification products, and transcribed images delivered with MR annexes.
- Overwrite macOS, Chinese, default dark themes; Cell phones are remote control. Windows/Linux, other language/theme end-to-end combinations are still not validated. Continue complete on push pre-push Hook, don't skip the door.

### UI Shell, make an example.

User confirmed receipt and inspection and will be in the same file MODE-01 and MODE-02/03 The two tests are on the way. `packages/desktop/test/e2e/ui-shell/navigation/general-coding-mode.test.ts`, fixes the helper relative path and syncs the directory and matrix references. Keeps the pending path and status above as a historical validation record.

Existing `e2e:promote` Scripts only support conversation-session, dry run refused ui-shell Paths; This time, it moved directly by original field, without changing scripts or moving into the wrong field. Use example only UI and local PTY, no model requests sent, therefore no case-local Model response. The official path is not used `PIXCODE_E2E_MANUAL_REVIEW`. Docker preset admission is not implemented, does not declare Docker CI overwrite.

Convert to Authentication: macOS Formal path 2/2 Passed (not opened) manual-review), report `packages/desktop/.e2e-artifacts/desktop-e2e-20260914135304096-p28302-df659cf52d0d2fbd/summary.md`.typecheck, desktop typecheck: e2e, lint, structural check passed. Additional implementation breach failed; \_Other Organiser HEAD The audit output is identical and confirmed as the existing statistical/generated file drift, and no new audit was reported as a failure.
