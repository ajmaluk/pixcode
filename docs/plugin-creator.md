# Plugin Creation Entry and Plugin Creator

## Product Contract

2026-09-16: the plugin marketplace and plugin management User view share an "Add" menu with only two items, "Create plugin" and "Add plugin marketplace"; no record-skill item is provided. The Workspace configuration view shows no marketplace write entry, and the empty-state "Browse plugins" retains its original behavior.

Creating a plugin only opens a new task draft, prefilled with the canonical reference to the `plugin-creator` Skill provided by official `plugin-creator@pixcode-plugins-official` and one trailing space. It does not auto-send, switch models, or install or enable a plugin. It uses standard Root new-task orchestration and its draft persistence.

```text
Click create -> resolve Root new-task target -> that workspace's skillsService.list
                                      |
                        validate target/attachment unchanged
                                      |
                  exact match official skill + enabled + valid path
                                      |
                  Root validates expectedWorkspaceKey -> startDraft
                                      |
                  initialPrompt + initialPromptMention -> Composer
```

Repeated creation is disabled while a request is in progress; when workspace identity, remote attachment, or service instance changes or the entry unmounts, an old result does not commit. A missing/disabled skill, disconnection, or load failure gives an explicit prompt and keeps the current task. Identity is `workspaceIdentity?.trim() || workspacePath`, and paths always come from the target host; mobile uses only visible workspaces, while desktop follows the focused pane. Continuous/replayable, runtime, and accepted queue are unchanged.

Adding a plugin marketplace reuses the existing store dialog and store mutation. The management page opens the marketplace and dialog through optional navigation `intent: "add-marketplace"`; success switches to the personal segment, and failure retains input and errors.

### Unofficial Marketplace Risk Confirmation

A manually added marketplace belongs to personal sources. The dialog explicitly prompts: an unofficial marketplace may contain malicious plugins and harm the device; before adding, the source must be verified and risk precautions taken. The English risk consequence uses "harm your device". Both prompt and confirmation box provide Chinese and English copy, reusing theme semantic colors and Checkbox.

Each time the dialog opens, the confirmation box defaults to unchecked. Addition is allowed only when the source is non-empty and the user checks "I understand the risk, and have verified the source and taken risk precautions". Button clicks and input-box Enter share this restriction; IME candidate confirmation still does not submit. Repeated addition is prohibited during submission, failure retains the source and this confirmation, closing or success clears the confirmation, and it is not persisted.

```text
Open dialog → unconfirmed → checked and source non-empty → allow submission
                                      ↓
                              submitting → failure: retain input and confirmation
                                      → success: close and clear confirmation
Any close → clear confirmation → reconfirm on next open
```

Confirmation state belongs only to the add dialog. Desktop manual entry, directory selection, drag-and-drop, and Web manual entry all share the submission entry; official marketplace initialization, plugin installation, service protocol, and marketplace storage are unchanged.

## Plugin Search

The marketplace page and management page share matching rules: current-language names/descriptions, original names, complete IDs, and marketplace names still support text search; original names and all display names in a listing support toneless full pinyin and initial-letter substrings, ignoring case and spaces in pinyin. The English interface can also find the Chinese name "飞书" with `feishu`, `fei shu`, or `fs`. Complete-ID association for same names across marketplaces is retained, with no alias table, typo tolerance, or sorting change added; chat input skill search is unchanged.

## Skill Content and Distribution

The independent built-in content plugin `plugin-creator`, version 0.1.1, is enabled by default, with Chinese name "Plugin Creator". It is distributed with Desktop, CLI/SEA, and server/remote Agent assets, and all scripts/references must exist.

The Skill is organized by a scaffold -> optional components -> validate -> install/update flow; its body routes to scripts and reference material. Scaffolding uses the Node standard library and asynchronous IO, defaults to `<cwd>/plugins/<slug>`, normalizes names to lowercase hyphens, and keeps the directory name consistent with the manifest. Existing files are rejected for overwrite by default, and only explicit force can update selected files; marketplace-unrelated fields and entry order are retained. Components declare only paths actually generated.

It generates PixCode `.pixcode-plugin/plugin.json`; the marketplace listing carries display names and i18n. 2026-09-17 convergence: by default it delivers source code, a test marketplace manifest, and manual add/install/update/trial guidance, with the user completing marketplace and installation operations in the UI. Ordinary desktop users do not need to install the CLI or Node; an existing development runtime may optionally use helper scripts, and without a runtime file tools prepare source and JSON. Structure, resource paths, and placeholders are checked; only when a usable development CLI already exists is `pixcode plugins validate` additionally called, and when it is not executed no claim is made that protocol validation passed.

## Local Dev Marketplace Closed Loop

The current stage's delivery is: source implementation → executable checks and capability smoke → dev manifest → the user manually adds the marketplace, installs/updates, and trials it in a new task. Sending only a skill reference still requires first clarifying the purpose; when explicitly only source is wanted, no marketplace is additionally generated. The Skill does not automatically register, install, update, or enable a plugin, does not require the user to execute CLI commands, and introduces no new internal tool or runtime entry.

- Source continues defaulting to `plugins/<slug>/` in the current workspace. The dev manifest defaults to sibling `plugins/marketplace.json`; an explicit directory/marketplace choice takes priority.
- With Node, the existing helper may be used, with marketplace name `dev-<parent workspace name>-<first 8 characters of the normalized marketplace root SHA256>`. Without Node, a manifest is generated with file tools according to the reference specification, choosing an explicit name starting with `dev-` and saving it in the manifest, with later updates following that name. An existing manifest is preferentially reused; if the helper is used afterward, that marketplace file is explicitly passed in. On encountering the same name from a different source, a conflict is reported without implicitly taking over or removing the marketplace.
- The manifest updates only the corresponding listing and does not regenerate plugin source; it synchronizes manifest name, version, and description, provides accurate display names and Chinese metadata, and retains unrelated entries, fields, and order. The existing helper's atomic writes, locks, and path protection remain unchanged.
- Manual add path: `Plugin marketplace → Add → Add plugin marketplace`, paste the marketplace root's absolute path (the default workspace's `plugins/`, not a single plugin subdirectory), read the risk prompt and check confirmation, then click Add; after success, find the actual marketplace name and plugin in the `Personal` segment, then click Install.
- Marketplace operations are executed by the existing UI and plugin service, and the registry and installation records remain Host user-level inventory. Mobile/remote scenarios use paths on the target Host and do not select unrelated directories on the phone or current local machine. Known/installed/cache internal files are not edited.
- To modify an existing plugin, first increment the semantic version and synchronize the listing, then guide the user from the marketplace page gear into `Marketplace sources`, click `Refresh this marketplace` for the corresponding marketplace, then open plugin details and click `Update`, and trial it in a new task. Existing explicit disable choices are retained; an installed copy is not source, and no hot loading is claimed.
- A completion reply lists the absolute paths of source, marketplace root, and manifest, the actual marketplace name/complete pluginId/source version, manual operation steps, and expected results. Before operation, it explicitly writes "Marketplace awaiting manual addition, plugin awaiting installation, trial awaiting verification"; when an installation exists but was not verified this round, it writes that status is unverified.
- New-task trial prompts use only discoverable plugin/skill selection methods; when not installed, no installation path or installed skill reference is fabricated. On add failure, source is retained and UI errors are requested to continue locating the issue; cancellation or no user feedback is not treated as completion.

```text
Source directory (user-maintained)
  → manifest / capability validation
  → dev marketplace.json (file tools or available helper)
  → deliver accurate paths and operation guidance
  → user adds/refreshes marketplace in UI → installs/updates plugin
  → check in personal marketplace/management page → user trials in a new task
```

Acceptance for the current instruction: without a global CLI/Node, source, manifest, and UI steps can be delivered; first-add and existing-plugin-update paths are clear; cancellation/failure/not-yet-trialed retain real status. Existing isolated CLI integration tests prove only helper scripts and installation mechanisms, not that an ordinary user has completed the manual flow. This change adds no UI/backend protocol.

## Acceptance and Impact

| Case                   | State/action                                                         | Assertion                                                                                                                                                                                                  |
| ---------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PLM-LC-018             | Chinese/English management lists and search                          | Complete ID associates the listing, names/descriptions/feedback are consistent, original names and Chinese are searchable, and untranslated text retains the original                                      |
| PLM-LC-019             | Add menus/creation in two places                                     | Two menu items; real skill chip and trailing space; not sent; remount restores the same draft                                                                                                              |
| PLM-LC-020             | Add source success/failure/cancel                                    | One navigation consumption; when unchecked, neither button nor Enter submits; reconfirm after closing; success goes to the personal segment; failure retains input and confirmation; cancel writes nothing |
| creator-boundary       | Repeated clicks, identity/attachment switching, disabled/missing     | Only the current target commits once, and errors have no prefill/enablement side effects                                                                                                                   |
| creator-assets         | Node/SEA/Desktop/remote                                              | Manifest, skill, scripts, and references are complete and discoverable                                                                                                                                     |
| creator-scaffold       | Minimal, skill, MCP, hook, marketplace, update                       | PixCode validation passes; illegal input, out-of-bounds, duplicates/overwrites, and TODOs are rejected                                                                                                     |
| creator-dev-market     | Create/update dev listing, same-name workspaces and write contention | Stable ID, unrelated data and source retained; source conflicts, duplicates, out-of-bounds, and lock occupation are rejected; exclusive temp-file failure does not delete existing files                   |
| creator-dev-workflow   | Actual CLI creation, registration, installation, version update      | Available/installed IDs and versions are consistent; installation directory is separate from source; content updates take effect and explicit disabling is retained                                        |
| creator-manual-handoff | No CLI/Node, first add, existing plugin update, cancel/failure       | Gives real directories and UI steps; no automatic registration/installation; no fabricated installation references; incomplete status is explicit                                                          |

UI/draft owners: management and store components are responsible for display/entry, Root for new tasks, and the Composer draft store for prefill facts; Skill/Plugin content follows target-host discovery. The shared menu, prefill builder, and search in two places are must-inspect, while runtime is invariant-only. Codegraph was used for old-workspace locating; the implementation workspace has no index, so current source is read by located files. The architecture gate's ui/pixcode-cli are currently non-managed, and passing the gate cannot replace semantic checks.

Corresponding E2E remains in plugins/manual-review/pending and needs manual review before separate promotion; desktop widescreen Chinese light and narrow-screen English dark cover display, remote-control identity is covered by targeted unit tests, and when real mobile/SSH has not run it must be listed as awaiting verification.

## Local Verification (2026-09-16)

The following are verification records for the earlier helper/CLI and UI implementation; current manual delivery rules are above, and these records do not indicate that a user has executed addition, installation, or trial.

- 66 UI targeted unit tests, 54 bootstrap tests, 92 distribution-asset tests, and 6 Node scaffold/SEA tests passed; all five scaffolds — minimal, Skills, MCP, hooks, and combined — passed validation by the actually built PixCode CLI.
- Electron E2E `plugin-localization-creator.test.ts` passed: menus in two places, real reference with trailing space/focus, not sent, draft recovery after returning, Chinese and pinyin search, and add-source success/failure retaining input/cancel; covering 1440px Chinese light and 480px English dark. 480px is Electron's minimum window width and enters the shared UI mobile breakpoint; it does not replace real mobile remote-control verification.
- The current baseline WDIO-injected custom agent command does not support storage startup. This round used a temporary WDIO configuration clearing `PIXCODE_AGENT_SERVER_COMMAND` and `PIXCODE_AGENT_SERVER_ARGS_JSON` (including worker runnerEnv), reusing the original hooks and built bundle to restore built-in Agent startup; production runtime and repository E2E configuration were unchanged.
- Root typecheck, CLI typecheck, root lint (47 pre-existing warnings, 0 errors in the first verification), and architecture checks passed. The first full CLI lint did not pass: the 103 reported files were completely identical to initial staging baseline `94cc393296`; CLI scripts and definitions changed this time lint separately with 0 warnings and 0 errors.
- The feature graph retains 4 pre-existing dangling edges with no new dangling edges, and new code seeds all exist; this worktree has no Codegraph index. No formal installation package was generated and no real SSH/mobile was connected; distribution asset manifests and packaging fixtures were verified, and remote identity/attachment switching is covered by targeted unit tests.
- Extended gates added the creator manifest in the remote deployment fixture, old create-button assertions, and E2E isolation paths; corresponding regressions passed. After merging staging `c32957bdad`, 92 UI/navigation targeted tests, root typecheck, lint (51 warnings, 0 errors), and architecture checks passed; the Electron E2E run record is `desktop-e2e-20260916-110001-302`. When starting the MR helper locally through uv, ensure its subprocess PATH preferentially uses Node 24.14.0, avoiding Homebrew Node 26 overriding the repository runtime.
- Dev closed-loop increment: 8 Node helper unit tests, 24 bootstrap distribution/installation-state tests, and 2 SEA asset tests passed; the actually built CLI completed registration, installation of 0.1.0, disabling, refresh, and update to 0.1.1 in isolated storage, checking source/installed-copy separation and installed-content changes. Root and CLI typecheck, root lint, and architecture checks passed; full CLI lint still has pre-existing failures, and changed files lint separately with 1 pre-existing warning and 0 errors.
- Skill boundary static review: a bare reference first clarifies purpose; source-only/registration-only follows user choice; normal development completes local registration and installation; updates do not re-scaffold, modify cache, or restore explicit disabling; conflicts stop and retain source. No model-driven new-task acceptance was run, and CLI integration tests do not equal the model successfully using the new capability.
- When updating the MR, staging `2772217134` was merged, the SEA manifest retained both Guide 0.2.0 and Creator 0.1.1, and content-plugin fixtures were completed. After the merge, 51 Node/SEA packaging tests, 24 bootstrap tests, and 65 UI targeted tests passed; the rebuilt CLI development closed loop, root and CLI typecheck, root lint (52 warnings, 0 errors), and architecture checks passed.

## Manual Delivery Instruction Verification (2026-09-17)

- This round modified only 5 Markdown files; no tool, runtime, UI, or protocol was added. The add dialog's directory input, personal segment, marketplace-source refresh, and plugin-detail update entries were checked.
- Skill metadata, 4 local document links, and 5 JSON examples passed checks; the user installation reference document contains no CLI commands. First creation, missing CLI/Node, existing plugin update, cancel/failure, installation references, and awaiting-verification status were statically reviewed item by item.
- 2 existing creator distribution tests, root typecheck, and root lint (52 warnings, 0 errors) passed; no APP E2E was added or rerun, and no claim is made that the model has completed the user's manual flow under the new instructions.

## Plugin Creator Icon

Official `plugin-creator@pixcode-plugins-official` uses local `packages/ui/src/assets/plugin-icons/plugin-creator.png` in store cards, installed rows, details, and management lists: blue gradient rounded blocks with a white plus sign on a transparent background, continuing the existing document-plugin icon style. An old image in existing cache is overridden by this official identity's local icon, while same-named plugins from other marketplaces retain their own listing icons.
