# UI Polish E2E Coverage Matrix

- Official entrance:`settings/general/settings-ui-polish.test.ts` Include 9 local examples, enter macOS and Windows desktop CI; UP-00 Only in Windows. Far `MP-UI-05-remote` Use `settings/general/settings-ui-polish-ssh.test.ts` Configure by Linux Remote Queue SSH Objective. Linux, no-target line continues to direct back to the local area. `MP-UI-05`.
- MP-UI-06 Validates the scroll area outside a narrow window by 5 px and 16 px to the right of content. 16px The width of the system scroll bar occupancy does not count in the application white.
- MP-UI-06 . The hover and keyboard focus is on the desktop mouse scene. The Windows CI setting spec is clearly stated by the test process as a fine pointer that can be suspended, then validated with the same background by real mouse and keyboard input; Do not depend on whether a Windows service session has a mouse.
- Windows Original Contrast `ci-conversation-windows-335842-1118504-1-1`: Mouse event hit and control entered `:hover`, but browser reports `(hover: hover)` (b) Be transparent about the context for false purposes; Directly CDP The movement also does not change the result. Windows strictly replays after testing process declares mouse ability `ci-conversation-windows-335839-1118492-1-1` Two complete runs of 18/18 passed, MP-UI-06 and UP-00 It was adopted for the first time twice.
- After the split macOS Strictly Playback `settings-polish-20261111160517-57114`:8 Adopted, UP-00 Skipping by Platform; Add a new mouse front check. MP-UI-06 Directed Playback `mp-ui-06-macos-20261111170800-91910` Pass.
- `MP-UI-05-remote` After the split, macOS Electron and Independence Linux arm64 SSH The target is replayed by strict:`local-docker-20261111080720-3f8d1b`.

- Logo style migration: UP-00 Validate Windows Sets the old position of the page with the 18px base, 11px static SVG. Windows has confirmed:`desktop-e2e-20261009065931122-p21208-9f6085045aa4ea21`,1/1; A dark theme screenshot has been checked.

## Todo153: Rethinking the sequence of display and configuration

Basis [Controls](../ui/chat-thought-level-control.md) and [Todo153](../working-memory/provider-refactor/steps/todo-153-thought-level-display-mapping.md), the semantics below are confirmed, the browser candidate is located `packages/ui/test/browser/manual-review/pending/thought-level-display.test.mjs`, fixture uses real sharing controls, Subagent Reasoning Field and Toolbar shortcuts to hook, isolates settings, and does not send model requests.

| Example | Prefix and Actions                                                                                                                                                                      | The assertion.                                                                                                                                             | Status                                                     |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| TL-01   | The same configuration includes shut-down, minimal/low, max/ultra, extra-high／extra_high, default; Desktop 1200/touch cell phones 390, CE and Deep-Soft Subjects; Open Menu and Select | Spec; 8 is passing, pending manual correction.                                                                                                             |
| TL-02   | Select menus, click loops, Ctrl+T, and Subagent fields in order of size and theme above                                                                                                 | Share the configuration order and look back at the end; Shortcut keys do not open the menu; Subagent displays the same text and submits the original value | accepted; Browser 8 is passing, pending manual correction. |

Closed items are in the middle, unknown values are called off, empty/invalid values and single-segregation only are covered by the directed components. Browser screenshots are used for visual examination; This group does not represent complete Electron, remote-controlled reconnection of mobile phones or vendor requests for link validation, and does not automatically transfer to the official desktop E2E.

## 2026-09-12 Current whole page authentication

Replaces the outgoing AddProviderCard target/intelligence switch old location description with this section. MP-UI-01 Validate grouping of four-spectrum templates, return to original selection, DeepSeek, two default members, atomic creation and direct access details; MP-UI-04 From Provider More menus to delete and confirm navigation and personal simultaneous removal; MP-UI-06 Verifys the true editing, cancels, saves, sorts the slots and two visual sign entrances by current help title, ID line smart switch and restore button layout.

Pro Final `provider-20260912-pro-settings-polish4`: WDIO 9 passiing/1 skinped, of which UP-00 Yes. macOS Early return,** does not represent Windows through**; Eight practical implementations were passed and SSH jumped in the absence of an environment. Initial failure is not the basis for a product retreat: testing the missing menu/help title/final DeepSeek directory; There's something else. UP-01 Unclosed menus result in subsequent rollers being stopped by the modular pointer barrier. Tested, complete rolling assertion retained, unmodified. MP-UI-01 Individual execution is also adopted.

Log `/tmp/provider-20260912-pro-settings-polish{,2,3,4}.log` and `/tmp/provider-20260912-pro-create-isolated.log`.390px deep and shallow editing screenshots checked: Title, grouping and operation buttons are located in view mouths, Map is still in multiple rows and the text area is independently rolling; It's not a phone. shared-host Real machine.

## Todo98 Source Map Structure Layout

F98-03(accupted, pending without promotion): reuse `settings/manual-review/pending/provider-model-smart-config.test.ts`, add/edit to read real Built-in Multiline Map, desktop and 390px screenshot; True type the continuous spaces does not trigger background sorting, cancel unwritten, read back as you like when you normally save. Pro `desktop-e2e-20260909-125010-082`: SC90-01 / F98-03 **2/2 Adopted.**F98-01 Scan Real Built-in All Map's structures are broken and simple. F98-02 All 65 AST Compares to the 505 group request, no running time formatter. 390px is only layout simulation and does not pretend to be a live mobile remote-controlled validation. Adds a type 7 control/ Portal negative example and model line keyboard start example.

## Feature Summary

Todo103 candidate returns: MP-UI-06 It's... Hover/Keyboard Focus Colors must wait for the control to be tested CSS Animation is complete, and the final calculation style is read. The transition frame cannot be used as a recommended style, nor can the test be passed by deleting animation, relaxing the colour assertion or extending the fixed sleep. 2026-09-09 Pro originally operated to capture Hover Alpha = 0.047 and focus ultimately alpha = 0.05, which is a test sample competition; The product style remains unchanged from the original award.

| Field                 | Value                                                                                          |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| Change                | Profile menu preference order; model-provider empty and add-provider states                    |
| Change layer          | Presentation + provider connection validation                                                  |
| Operating mode        | implementation-handoff                                                                         |
| User-visible surfaces | Desktop sidebar profile menu; desktop/web model-provider settings                              |
| Existing specs        | `docs/desktop/sidebar-zoom-menu.md`, `docs/model-provider-family-merge.md`                     |
| Out of scope          | Model request traffic, mobile replay recovery, remote workspace runtime, provider billing APIs |

## Impact Brief

### UI Surface Matrix

| Scenario                                 | UI entry                                    | Shared implementation               | State owner / source                      | Validation / gating                                                   | Commit sink                                          | Mode boundary                                      | Isolation invariant                                                      |
| ---------------------------------------- | ------------------------------------------- | ----------------------------------- | ----------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------ |
| Inspect preference order                 | Sidebar avatar menu                         | `WorkspaceSidebarFooter`            | React props + desktop zoom platform state | Zoom is desktop-only                                                  | Existing theme/locale callbacks and desktop commands | Order is shared; zoom remains desktop-only         | Opening the menu must not mutate preferences                             |
| Inspect add-provider guidance            | Settings > Model provider > Add provider    | `AddProviderCard`                   | Local add-provider draft                  | Add action disabled until required fields and a model exist           | Existing model-provider service create action        | Responsive desktop/web layout                      | Hint must not create a second validation rule                            |
| Delete the final editable provider model | Settings > Model provider > Custom provider | `ProviderModelsSection`             | Model-provider registry                   | Empty list is allowed for an existing provider                        | Existing provider update action                      | Desktop/web share UI; no replay semantics involved | Empty models remove chat candidates while preserving the provider editor |
| Resolve a zero-model Coding Plan         | Provider family connection resolver         | `resolveCodingPlanEntitlementState` | Model-provider registry                   | Connection requires credential + endpoint, not a non-empty model list | No UI mutation                                       | Shared pure resolver                               | Empty models must not disconnect entitlement                             |

### Ranked Relationships

| Rank           | Relationship                                           | Reason                                                                            | Evidence                                        |
| -------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------- | ----------------------------------------------- |
| must-inspect   | Provider settings -> model-provider service            | Deleting the final model persists through the existing provider update path       | `ModelProviderSection`, `ProviderModelsSection` |
| must-inspect   | Coding Plan visibility -> provider connection resolver | The regression was caused by treating `models.length` as a connection requirement | `providerFamilyConnectionVisibility.ts`         |
| should-inspect | Add-provider footer -> add-provider draft validation   | Guidance and disabled action must agree                                           | `AddProviderCard.tsx`                           |
| conditional    | Profile menu -> desktop zoom commands                  | Zoom appears only in Electron desktop mode                                        | `WorkspaceSidebarFooter.tsx`                    |
| invariant-only | Provider settings -> chat model picker                 | Zero models means no selectable chat model, without changing plan identity        | `docs/model-provider-family-merge.md`           |

### Codegraph Evidence

The repository declares `surface.provider-settings -> service.model-provider` as a `must-inspect` edge in the feature graph. A live codegraph tool is not available in this checkout, so depth-2 verification uses direct imports/callers and existing E2E helpers. The sidebar profile menu is a graph-drift candidate because its preference surface is not yet declared in the curated feature graph; this test task does not change its state or persistence contract.

## Boundary Decisions

| Decision                         | Status   | Included                                                                        | Pruned / reason                                                                                                                                              |
| -------------------------------- | -------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| UP-01 profile menu order         | accepted | Visible top-level order in desktop mode                                         | Theme and locale value changes: existing behavior, unchanged by this branch                                                                                  |
| MP-UI-01 add-provider footer     | accepted | Divider, info hint, DOM/visual left-right order, disabled action                | Provider request/send: already covered by P0-02                                                                                                              |
| MP-UI-02 empty editable provider | accepted | Delete the final custom-provider model; empty hint and Add Model remain visible | Coding Plan models are server-synced/read-only, so zero-model connection stays resolver-unit coverage; Team/Start/PixCode variants are pairwise unit-covered |
| Locale variants                  | pruned   | One runtime locale plus exact zh/en locale unit assertions                      | Layout uses the same message id and responsive flex contract                                                                                                 |
| Theme variants                   | pruned   | Semantic classes asserted by unit test                                          | No theme-specific branch or raw color was added                                                                                                              |
| Mobile/remote runtime            | pruned   | Responsive class contract remains unit-covered                                  | No process, protocol, replay, owner, or workspace identity change                                                                                            |

## Accepted Cases

2026-09-08 Todo93 C93-01~12 (achieved / validated): The package identity is not valid only once, and only when the target is clicked; Override duplicate refreshing, identity switching, start baseline, unknown/pending, the old button contest and the condition failed. Old Todo88 R06 / SPMC-08 The "up-to-date automatic switch" is expected to be replaced and history adopted without representation of a new contract; The link has been kept to cover and complement the true click, without writing/reading the disk statement before clicking; Pro desktop-e2e-20260908-101239-586 4/4 adopted. Full scene and quarantine. E2E I'll see you in person. [Todo93](../working-memory/provider-refactor/steps/todo-93-account-plan-loss-manual-switch.md).

2026-09-08 Final award: setting aside todo92 G92 Group restoration examples and `provider-model-group-reset.test.ts` Example for experimental use. The formal plan should read Todo92 F92-01~08: Individual overwhelm borders item by item, slotting whole and Mapping independent, Hover/Focus on background, MFJS No pre-check box, constriction of the packaging title; With Todo90 M90-01~08 Joint validation of "Intelligent Configuration" on/off, mandatory, unnamed, cancelled and saved. The final contract has been made and the joint acceptance has been adopted, and the old Air preview is not counted as evidence; Do not show " Customize. Restore recommended ", without grouping or global recovery buttons.

2026-09-08 Todo 89 W89-05/W89-08(accapted): Missing individual models in isolation configuration contextWindow , the settings page can still be opened for editing, saving repair, start-up and deletion; Repeated additions are rejected by the authentic writing entry, and the window and input are maintained after failure and cannot be repeated by members. Inheritance member delete protected by DOM/Services are covered by example. New Pending `settings/manual-review/pending/provider-settings-write-recovery.test.ts` No formal door ban before manual review. The configuration source is the configuration of the resolution snapshot, not the execution of the Registry; Unrehabilitated models cannot appear in the implementable options. This is the Todo89 and the current Provider spec is the same as the old table in the history of this page Service/Read only account number model descriptions. The actual running records are shown in the receiving and inspection form of Todo89.

2026-09-07 Todo 88 / R08, R13 Completion: Model edit bullet windows explicitly keep two common groups, "Debate Settings" containing slotting and "Maping" and "Advanced Settings" containing MFJS; Not the old folded high zone. Follow the recommended switch in the saving/cancellation line, and the small screen follows the same sheet operating component line break. MP-UI-06 Update: Closure followed by subsequent cancellation and reopening followed; (a) Save after closing, reopen and keep the original editor; Fixed cutback and then edit Mapping to save the new value. Validation of actual permanence, not just a draft or CSS. Continue to cover long, prefixed models ID, C-E/D-Soft theme, 390px editing layout; When you open the photo capability, you set the model line and the common selection menu to display visual tags. Adds a new authentication to be run by Pro, instead of using the old evidence below as pass.

| Case     | Setup                                 | Action                 | Assertions                                                                                             | Evidence                     | Status   |
| -------- | ------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------- | -------- |
| UP-01    | Desktop workspace ready               | Open avatar menu       | Language, theme, zoom appear in the committed top-level order                                          | Electron DOM + unit          | promoted |
| MP-UI-01 | Default provider settings             | Open Add provider      | Four Zhipu templates grouped; template/custom creation opens persisted detail; outer page scroll works | Electron DOM/geometry + unit | promoted |
| MP-UI-02 | Custom provider starts with one model | Delete its final model | Empty dashed hint and Add Model action remain visible                                                  | Seeded files + Electron DOM  | promoted |

## Coverage Goal

- Every changed branch in `providerFamilyConnectionVisibility.ts` is covered by unit tests.
- Every added render branch and class contract in `AddProviderCard.tsx` and `ProviderCardSections.tsx` is covered by unit tests and one real Electron path.
- The sidebar order is covered by an Electron DOM-order assertion; callback and desktop zoom command behavior remain covered by their existing tests.
- Targeted V8 coverage is measured for the four changed source files. `100%` is a goal for changed lines and branches; unreachable framework/bootstrap code is reported rather than hidden.

## E2E Handoff

- Formal spec: `packages/desktop/test/e2e/settings/general/settings-ui-polish.test.ts`
- Provider fixture: none; the case seeds local provider/settings files and performs no model request.
- Timing: ordinary UI waits (`fast-text` equivalent), no stream timing.
- Docker preset: settings/default desktop suite after manual review and promotion.
- Human review confirmed on 2026-08-19; settings-domain promotion completed without conversation fixtures.

## Runtime Evidence

- Formal Electron run after promotion: `desktop-e2e-20260819044246639-p7031-0eaf856fbfb1eeae`
- Formal result: 3/3 passed without `PIXCODE_E2E_MANUAL_REVIEW`.
- Formal artifact: `packages/desktop/.e2e-artifacts/desktop-e2e-20260819044246639-p7031-0eaf856fbfb1eeae/summary.md`.
- Electron manual-review run: `desktop-e2e-20260819042607776-p64629-52e741b6f1da02f5`
- Result: 3/3 passed (UP-01, MP-UI-01, MP-UI-02).
- Artifact: `packages/desktop/.e2e-artifacts/desktop-e2e-20260819042607776-p64629-52e741b6f1da02f5/summary.md`.
- No provider request is made, so no replay fixture or timing class is required.
- Targeted V8 run covered 100% of executable lines added by this branch in the four changed source files; whole-file percentages are intentionally not presented as 100% because those components contain unrelated legacy paths.

## 2026-09-08 Todo90 / Todo92 Evidence of final execution

Pro `desktop-e2e-20260908-110541-867`: 3 specs / 9 cases adopted; SC90-01 New print-out to overwrite the addition of fixed mode, empty input rejection, unwrite, edit rerun and keep disabled, original MP-UI-06 Continue to verify editing, slotting, Mapping, Model Sesection Consumption, Extension 390px Double Theme/CEFACT Hover/Focus, title, no words. The rest UP-01, MP-UI-01～05, Todo89 W89-05/08 Fix the entrance back through.

M90-01～08, F92-01~08 Covered with 317 related monometrics and the above-mentioned representative ~Full case cut and unverified end see Todo90 § 8/ Todo92 §7. Source life cycle, identity, failure to inject controlled use Promise/Real Runtime writes tests, not copying all account combinations. New examples retained `settings/manual-review/pending/provider-model-smart-config.test.ts`, does not automatically correct. Pro screenshot `packages/desktop/.e2e-artifacts/todo90-92/model-editor-{dark,light}-390.png` Checked; It's not an Air history preview, nor is it a remote-controlled verification of a real phone.

## Menu radius migration (2026-09-04)

The following is a fixed source code and historical operating evidence of the statusing; Todo103 The complete candidacy still needs to be shared and not to inherit the historic "pass" for this adoption.

- Spec: [DESIGN.md Radius](../../DESIGN.md#radius).
- Scope: shared DropdownMenu, ContextMenu and Select expanded panels use `lg`; items (including checkbox/radio items and submenu triggers) use `md`; submenu shells restart at `lg`. Select triggers are unchanged.
- Accepted: UP-01 additionally reads computed radii from the opened profile menu (8px shell, 6px items at the default root size). Shared component contract tests cover all three implementations and submenu variants.
- Desktop and mobile Web share these primitives and theme-independent radius utilities. This change adds no process, clientMode, deliveryKind, stream or recovery behavior.
- Separate mobile and cross-OS visual runs remain outside this targeted desktop check.

### Migration verification

- Red: the new shared-radius and business-override contract tests failed against the old styles.
- Green: 22 targeted unit tests passed; `pnpm typecheck`, `pnpm --filter @pixcode/desktop typecheck:e2e`, and `pnpm lint` passed (41 existing lint warnings, no errors).
- macOS Electron: `settings-ui-polish.test.ts`, 3/3 passed, including computed menu shell/option radii. Run: `desktop-e2e-20260904075731227-p32863-d53541f289639947`.
- Windows caption and automation/off-peak menu overrides were removed so these surfaces inherit shared radii. ContextMenu, Select, checkbox/radio items and submenus have contract coverage; their individual runtime paths and mobile/Windows/Linux visual checks were not run in this change.

## macOS Root frame background (2026-09-04)

UP-01 Yes. macOS Increase `DesktopWindowFrame` Computation background transparent assertion. This is the historical validation of the transparent background rule at the time; The current root background rule is [DESIGN.md](../../DESIGN.md#color-usage-rules) (b) The historical adoption of this paragraph is not regarded as a current act, subject to this rule; Monometric Overwrite macOS The background branch of Windows, Linux and Web. Change only the root background style and do not change the sub-area background or remote control behaviour.

- Authentication: Before modification macOS Single tests failed and the four sub-units of the platform were individually tested; The whole-port type check, E2E Type check and Lint pass (41 warned, 0 error).
- macOS Electron: 3/3 Passed, root frame calculation background `rgba(0, 0, 0, 0)`; Run ID:`desktop-e2e-20260904082702490-p81892-0a8af92f6cb52575`.
- Windows/Linux/Web The background branch has been singled out and no independent platform visual validation has been performed; Sets the page to the wrong page to repeat the same component, without page-by-page cut-off.

2026-10-09 Platform dimensions: UP-00 Windows settings page 6px exterior, 8px round corner and right top operator group aligned, run `desktop-e2e-20261009070918592-p12424-e7971ff15e21066b`.
