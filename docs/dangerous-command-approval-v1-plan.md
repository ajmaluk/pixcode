# Guarded Permission Mode V1

## Batch Deletion Supplement (2026-09-24)

Only the recognition layer expands, without refactoring the approval core: rm recursive or explicit batch, CMD rd/rmdir /s, CMD del/erase, find -delete, Git clean with effective force, and Windows Robocopy /MIR or /PURGE. rm recursive and batch share the original ruleId; other new IDs are in the catalog below.

- rm no longer requires force; at least two targets or an unquoted/unescaped glob also confirms. File existence, duplicates, and glob expansion count are not checked. A single ordinary file, a single purely dynamic target, and quoted/escaped literal globs add no confirmation; `rm -- -r` does not hit, while `rm -- -r -f` hits because of two targets. Help/interactive options cannot cancel known dangerous evidence.
- CMD switches are case-insensitive; rd/rmdir requires `/s`, and del/erase confirms when it has a target; no target and standalone `/?` queries do not hit, and `/p` cannot substitute for single approval. POSIX/Git Bash empty-directory rmdir is not included.
- find is POSIX/Git Bash only: skip predicates and output parameters by declared arity, and `-exec/-execdir/-ok/-okdir` payloads are only skipped without recursive matching; unknown arity stops analysis, retaining prior reliable `-delete` hits without inferring whether expressions actually match.
- Robocopy is CMD/Git Bash only: reliably located `/L` listing does not confirm; `/JOB` files are not expanded, and unknown parameters cannot generate a listing exemption. Git clean removes the condition requiring `-d` or a pathspec, retaining original help, dry-run, and cancellation order.
- Per-word facts add internal `hasUnquotedGlob`, retaining original dynamic/position semantics; dialect passes to rule dispatch without interpreting POSIX paths or rmdir as CMD.
- Still excluded: PowerShell, brace/variable/command-substitution expansion, scripts, implicit configuration, rimraf/shred/truncate, remote deletion, and Git partial rollback; wrappers remain only env/time/sudo, and xargs/find-exec/npx do not expand. No-hit/unsupported follows original policy and does not mean safe.
- The matcher applies only to Bash: MCP tools (including node_repl's `js`) do not pass through it and pass under YOLO base policy in Guarded; inline code in Bash such as `node -e` / `python -c` returns unsupported and likewise passes. This is a known coverage limitation (recorded 2026-11-05) and does not mean those calls are safe.

Parameter-ownership regression: CMD `rd/s/q target`, `rd target/s/q`, and `del/q file` are recognized as built-in command glued switches, while slashes in quoted paths and redirection targets are not split into switches. Git Bash Robocopy recognizes static `/c/...` drive paths without thereby relaxing unknown-switch or `/JOB` parameter counts. rm retains GNU-style dangerous-option scanning, with batch counting also covering BSD semantics where `--help` and similar after the first target are filenames; it does not probe platform or filesystem and confirms when a batch-deletion interpretation exists.

Follow-up scope confirmation: BSD find's declared `-d/-x` are consumed as zero-parameter prefix options, and `find -d . -type f -delete` and `find -x . -type f -delete` should hit. Robocopy bare-glob file-filter parameters are not supplemented for now: for example, Git Bash `robocopy src dst *.txt /MIR` may still return unsupported and execute under YOLO base policy; this is a known coverage limitation and does not mean the command is safe.

The path is unchanged: matcher → Bash ToolEntry.userApprovalRule → PermissionService → executor/broker → single approve/reject → original tool result. UI, mode/Plan, subtasks, automation, persistence, and protocol are unchanged.

Acceptance corresponds to DCA-V1-19..25: positive/negative examples for seven classes plus Guarded reject/approve and YOLO controlled execution; Hook allow does not substitute for approval, cancel does not execute, zero project-rule writes, and pending cleanup. Native semantic validation all occurs in temporary owned directories; Windows CMD/Git Bash and Desktop UI evidence are separate. New Desktop cases remain manual-review/pending and can be formalized only after manual review; historical passes are not evidence for this round.

This round's run evidence (2026-09-24):

- Recognition tests were red first: 24 of the original implementation's 35 failed; after this round's three parameter-ownership fixes added regressions, 14 of 58 failed, then fixes turned them green. Final selected core 14 suites / 512 tests and bootstrap 8 suites / 52 tests pass. Approvals/rejections for the seven classes and this round's regressions all passed through a real in-memory broker's pending/resolve, checking late approval invalidity, handler 0/1 times, and zero project-rule writes; the YOLO control adds no requests.
- `node apps/pixcode-cli/packages/core/tests/fixtures/guarded-deletion-oracle.mjs`: macOS Bash 12 items pass (including four BSD rm trailing-option-shaped filenames); the same script ran CMD/Git Bash validation through SSH on a Windows test machine (connection example: `dev@192.0.2.10`), with 24 items passing and temporary directories cleaned. This round's 6 Windows regression actual execution commands were simultaneously fed to the matcher for checking: CMD glued switches and Git Bash Robocopy absolute drive paths hit, `/L` does not. This does not impersonate Windows Desktop E2E. Robocopy colon values, XF/XD lists, and L semantics were checked against both [Microsoft documentation](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/robocopy) and native command results.
- Desktop pending 5/5 and formal Guarded 16/16 pass, report `desktop-e2e-20260924091043202-p16067-b339773b57c600dd`. That joint run's Hook case, because pending automatically enabled manual-review recording, reported `spawn ffmpeg ENOENT` at close-out and cannot count as a whole-round pass; without code changes, the same build separately replayed Hook formally 1/1 passing, report `desktop-e2e-20260924091351270-p21173-3b35333ac8b83c4d`. New case-local fixture checks pass without formalization.
- Root typecheck, lint (213 warnings / 0 errors), E2E/core typecheck, changed production-file CLI lint, and architecture checks pass. The full CLI script cannot run directly without turbo; this round's `pnpm --dir apps/pixcode-cli -r typecheck` passes for all packages, the earlier bootstrap type blocker did not recur, and dependencies were not modified. Recursive CLI lint and core lint still fail on unmodified files' max-lines. Coverage audit remains blocked by unmodified Highspeed fixture ledger metadata inconsistency; the feature graph's prior 4 dangling edges match HEAD, and this round does not modify the graph.
- Follow-up find targeted fix: three new `-d/-x/-d -x` regression groups failed first; after the fix, matcher/command/approval groups total 364 passing, covering predicate parameters, exec payloads, unknown arity, Guarded approve/reject/cancel, and YOLO control. macOS native oracle 15/15, with the three new actual find commands paired against the matcher; Robocopy bare glob remains unsupported. Root and CLI package-level full type checks, root lint, changed-file CLI lint, and architecture checks pass, while full CLI lint remains blocked by existing max-lines. This round does not change approval/UI, rerun Desktop E2E or Windows native tests, or update their historical evidence.

This round does not fix the above out-of-scope baseline issues. Full gates have not passed, production ready is not claimed, and nothing auto-commits/pushes; new E2E awaits manual review, and Linux native execution and Windows Desktop/mobile UI were not run. State and approval core are unmodified.

## Interface Copy (2026-09-23)

The interface name for `guarded` is "Autonomous mode" (localized), with the single-line description below it "Ask when there's risk". Desktop/mobile Composer and Automation/OffPeak share localized translations and the mode catalog; internal mode values, CLI commands, permission semantics, defaults, and save/restore are unchanged, continuing to use light blue and the Edit icon. Acceptance covers localized names, single-line description, and unchanged mode values.

## Approval E2E Recording Dependency Fix (2026-09-17)

The formalized Hook case's default replay reproduced the issue: after business assertions completed, forced recording close-out failed with `spawn ffmpeg ENOENT` (failure report (local report `desktop-e2e-20260917-105436-295`)). Recording is manual-review evidence, not an approval-feature prerequisite; recording and two 3-second reading pauses enable only with existing `PIXCODE_E2E_MANUAL_REVIEW=1`, with the encoder still using `PIXCODE_E2E_FFMPEG_PATH` / PATH. Default replay retains screenshots, interaction traces, and all business assertions, creates no recording, and does not mark generated video. Manual recording failure continues to error and is not caught and swallowed.

Verification: default replay without ffmpeg configured passes 1/1 (local report `desktop-e2e-20260917-110126-662`), with artifact `video_capture_mode=null` and no video; explicit manual-recording replay passes 1/1 (local report `desktop-e2e-20260917-110306-504`), with artifacts marked `electron_capture_page` and non-empty video. Both paths retain all approval and provider result assertions. E2E/root typecheck, lint (195 warnings / 0 errors), fixture check, architecture, and coverage audit pass; no production code or provider fixture changed.

## Guarded Visual Distinction (2026-09-17)

Only presentation changes: the Guarded trigger uses existing `icon-blue` light blue (including hover/expanded states), the icon reuses Edit's `ShieldCheckIcon`, and menu items synchronously use that icon. Current old Edit is default foreground in the shared component and is not modified this round; YOLO keeps orange `warning` and `ShieldAlertIcon`. Names, candidates, defaults, permission semantics, and persistence are unchanged.

The sole change point is shared `ConfigSelect`, covering Desktop/mobile Composer, Automation, and OffPeak forms; theme tokens are reused without new CSS variables or end-side branches. Following DCA-V1-13, component regressions and existing Guarded E2E icon/color assertions were added before modifying the presentation mapping; no provider fixture was added.

Verification: new Chinese/English component assertions went red then green, with related 4 suites / 70 tests passing; Desktop E2E 16/16 (local report `desktop-e2e-20260917-104756-745`) verifies menu icons, Guarded/YOLO trigger actual computed colors, and the original approval loop. E2E/root typecheck, lint (195 warnings / 0 errors), and architecture checks pass. Mobile was not retested on a real device, using the same shared component and theme tokens.

## E2E Formalization Scope (2026-09-17)

The user confirmed formalizing `conversation-session-guarded` (16 cases) and `conversation-session-permission-hook-rewrite` (1 case). Existing V4 helpers, case-local fixtures, and all execution-count, permission-rule, late-response, and provider tool_result assertions are retained; only formal paths and their relative references migrate, without modifying production behavior.

Formalization uses `e2e:promote --reviewed` preview and transactional apply; coverage-audit failure must roll back. To clear the confirmed baseline documentation blocker, only D19/I74/I75 automation abbreviation registrations are completed, statistics synchronized, and expired audit documents regenerated; those other cases' coverage states do not change and audit rules are not relaxed. Formal cases must pass fixture check, common + case-local replay, default replay, type checking, lint, and architecture checks.

This round formalizes only the existing desktop loop and does not mark the whole DCA-V1 contract complete: real mobile recovery, unattended scheduler real-device loops, and similar items remain for pre-release confirmation by user decision. Docker suite admission is outside this scope; test-directory migration does not equal Windows Desktop or mobile acceptance.

This round's actual acceptance (macOS, formal paths): independent common + case-local replay Guarded 16/16 (local report `desktop-e2e-20260917-103040-969`) and Hook rewrite 1/1 (local report `desktop-e2e-20260917-103358-154`) both pass; the two specs' default replay joint run passes 17/17 (local report `desktop-e2e-20260917-103558-120`), with no flaky/skip/infra failure. Recording used existing `PIXCODE_E2E_FFMPEG_PATH` pointing to locally available ffmpeg, without changing the recording helper.

Both fixture checks, Desktop E2E/root typecheck, lint (195 warnings / 0 errors), architecture check (0 violations), and diff check pass. Global coverage audit is now 101 formal admitted / 0 rejected, 0 contract gaps, 0 stale generated docs; no other baseline pending cases were formalized. Verbatim comparison confirms tests changed only helper/file-fixture relative paths, with all assertions and provider fixtures unchanged; the Guarded fixture check's existing output marker `E2E_GUARDED_PARENT_DONE` warning remains.

## Feature Summary / Clarification Record

On 2026-09-15, targeted replacement followed the confirmed new boundaries, based on merged staging 65e60809b7. Before replacement, the complete workspace (including untracked) was backed up as stash d4e1e36e29ebc6044600bf5bd81f70bf0f6ca7ae. No wholesale reset, no old implementation restoration, and no automatic commit or push. The 09-10/11 run records below are historical evidence only, not this round's acceptance.

Add guarded (dangerous-command confirmation), enabled by explicit selection. The user confirmed nine rules, subtask inheritance, and PowerShell exclusion; no product undecided items remain. guarded = YOLO base policy + explicit dangerous-command single user approval; original yolo/build/edit/plan/auto keep original behavior, with auto still unimplemented. Defaults are not modified, existing tasks/automation/configurations are not migrated, and no protection boolean or database migration is added. It is not a complete Auto Mode classifier and does not promise unknown-syntax safety.

### Staging Merge Compatibility (2026-09-18)

- Retain independent Plan state: `guarded + planEnabled=true` remains Plan-restricted; entering/exiting Plan retains guarded permission without restoring the old mode=plan state switch.
- Ordinary approval retains staging tool previews, session authorization, and Full access; dangerous requests' `user-once` constraint takes priority and provides no project/session permanent-allow rules. The main task may be explicitly switched by the user in the new approval box to full access after risk confirmation, while subtasks and standalone workflows do not open that switch; this tool response remains allow-once and is not passed by `prepareApproval.proceed`.
- New workflow tools' `alwaysAsk`, previews, and session authorization follow staging behavior; deleted old CLI workflow commands are not restored. Ordinary subtasks continue passing through the same broker registration signal and innermost origin.
- The mode menu retains independent Plan checking and draft semantics, and the permission list still replaces Edit with Guarded; historical edit can echo back, and Guarded retains blue and the Edit icon.

```text
Submit {mode: guarded, planEnabled} → Runtime sole execution state
  → Plan on: existing Plan permission adjudication
  → Plan off: dangerous hit → user-once → registered broker → single approve/reject
                        Ordinary request → existing tool preview / Hook / Full access
```

Merge verification: root typecheck, CLI all-package typecheck, root lint (206 warnings / 0 errors), architecture check, coverage audit, and E2E typecheck pass. Core first round 13 suites / 241 tests, plus Guarded approval and matcher regressions 2 suites / 213 tests (overlapping, not additive); bootstrap 7 suites / 37 tests and shared/UI 2 suites / 9 tests pass. Desktop E2E passes 17/17, report `desktop-e2e-20260917-165215-454`, with no flaky/infra failure. Windows/real mobile recovery and unattended scheduler were not rerun this round.

Full CLI lint still fails on staging's existing `max-lines` errors: contracts browser-control, session-store, workflow, event-reducer, model, and debug analyzer/App. The first six non-reducer files match staging, event-reducer adds only single-approval fields, and staging itself already exceeded the threshold; unrelated modules are not split in this merge, and this commit does not claim full CLI lint passes.

Second check: against both merge parents and AUTO_MERGE, independent review found no merge-introduced regressions. An additional 51 suites / 723 tests all pass, covering independent Plan, mode and queue saving, workflow approval/session authorization, Full access races and projection, Memory/CUA permissions, tool executors, Guarded nine rules, and subtasks/Q&A. Root typecheck, lint (206 warnings / 0 errors), and architecture checks pass again; this round modifies no production logic, Desktop E2E uses the above post-merge 17/17 evidence, and the boundary that Windows/real mobile/scheduler were not rerun remains unchanged.

Changed layers: validation, option-source, commit-effect, persistence/recovery mode pass-through.

### Withdrawn Version-Compatibility Branches and Impact List (2026-09-16)

The user confirmed Desktop and CLI ship in-package and version mismatch is not a supported scenario for this feature. First withdraw the Host branch that backfilled `switchCollaborationMode` after an empty Guarded `createSession` succeeded, then per user request withdraw `firstInput.mode` completion and old-schema simulation tests. The Host restores original creation forwarding logic, retaining existing OffPeak flag injection; no additional CAS/retry layer is added for the excluded requirement.

- **Feature Summary**: `validation / commit-effect`; local withdrawal, with other uncommitted changes receiving impact-only audit. The nine matchers, shared approval core, defaults, and mode menu are unchanged.
- **UI Surface Matrix / State Owners**: Desktop/mobile Composer drafts remain UI-held, `agentConversationTransport -> sendConversationCommandV4 -> CommandInbox -> createSession` shares Host forwarding, and CLI/runtime owns session/mode; after an empty-session ACK, the original caller continues sendText/commands. config.mode and firstInput.mode pass through as-is, and automation records are not rewritten.
- **Shared And Divergent Behavior / Invariants**: Empty Guarded creation no longer sends extra requests, and the Host does not backfill firstInput.mode; config.mode, strict Submission schema, blocking on actual configuration-application failure, desktop continuous/mobile replayable, workspaceIdentity isolation, and existing permission lifecycle are retained. No new state, configuration, protocol, or persistence is added.

```text
Empty Guarded createSession(config.mode) -> CLI applies configuration -> returns original ACK -> original caller submits input
```

| Feature Relationships / rank                                   | Code facts and handling                                                                                                                                        |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| must-inspect: Host post-creation mode backfill                 | `pixcodeAgentService.ts::sendConversationCommandV4`: withdraw the extra request; service tests assert createSession is sent only once                          |
| must-inspect: Host firstInput mode completion                  | Withdrawn; missing mode is not injected, explicit caller mode is not overwritten, and mode resolution remains with the original CLI creation/Submission path   |
| evidence-only: old schema simulation                           | Deleted oldModeSchema test stub and old-version rejection cases; retained regressions for normal creation sending once and payload forwarding as-is            |
| should-inspect: CLI configuration-application failure blocking | `session-mgmt.ts::createSession` prevents continued execution after configuration failure; this is real failure handling, not version probing, and is retained |
| invariant-only: strict mode and old-value restore              | Mode enum, save/restore, historical edit/full-auto, and broker registered/approvalMode contracts are not Desktop/CLI version probing and are retained          |

**Codegraph Evidence**: no codegraph tool is currently available, so diff (including untracked) and direct call-site tracing to depth two are used; main seeds are the two Host functions above, SessionPane creation branches, and CLI createSession/applyRequestedSessionConfig. Service tests verify command counts, and existing Guarded pending E2E verifies user selection/approval/provider result; it cannot be claimed to force-cover the no-prewarm attachment branch. **Graph Drift Candidates / Graph Delta**: the graph's existing Guarded mode and approval invariants do not depend on version probing, so no nodes or edges need changes; old runtime binary acceptance is removed from this feature's current requirements, with historical run records retained but not current requirements. **Unresolved Questions**: this version-compatibility withdrawal has no remaining undecided items; it does not expand to configuration-failure handling, permission policy, or historical-data compatibility.

This round's verification: both withdrawals first changed service assertions, reproducing failures for extra switchCollaborationMode sending and firstInput.mode backfill respectively, then deleted the corresponding branches; the Host production file now matches HEAD. Services/shared/Composer groups pass 58 tests. Root typecheck, lint (43 warnings / 0 errors), architecture check (0 violations), format checks for two code files, and diff check pass. UI/E2E specs were not changed and Desktop E2E was not rerun; the no-prewarm attachment UI branch remains unaccepted and is not claimed covered by existing draft E2E. Nothing was committed or pushed.

### Menu Replacement and Compatibility Close-Out (2026-09-15)

User confirmation: Guarded replaces only the Edit entry in the menu, not YOLO, and does not migrate existing edit sessions/configurations. This round's changed layer is option-source plus restoring original observability; permission policy, approval timing, and defaults do not change.

| Entry/relationship                                | Candidates, display, and submission                                                                                                        | Sole authority/compatibility boundary                                                                                                      | Priority       |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| Desktop/mobile Composer → shared mode catalog     | build/guarded/plan/yolo; drafts submit with Submission                                                                                     | Original edit drafts/restore values still display edit and do not become build/guarded through catalog filtering                           | must-inspect   |
| Automation/OffPeak forms → same candidate catalog | New selections exclude edit; unmodified old edit saves as-is                                                                               | Recorded separately, without writing current conversation or global defaults                                                               | must-inspect   |
| TUI /mode suggestions and shortcut cycling        | plan/build/guarded/yolo; mode commands submit only on explicit selection                                                                   | Runtime authority; explicit old /mode edit and --mode edit remain compatible                                                               | should-inspect |
| Session/config/protocol normalization             | Optional menus are not restore-value allow-lists; edit continues to be accepted                                                            | Original permissions, Plan round-trips, and persistence do not migrate                                                                     | invariant-only |
| full-auto/full_auto aliases                       | Restore maps to yolo, with guarded mapped separately                                                                                       | Does not affect other providers' existing aliases                                                                                          | must-inspect   |
| executor → logger                                 | Restore original levels and event/module/status/reason and trace/tool association fields for evaluated/denied/resolved/hook_race_forfeited | Logs are derived observability and do not participate in approval; inputSummary includes only types/key names/lengths, not input body text | must-inspect   |

```text
Mode catalog (new selections) -> Composer/forms/TUI -> original submission path -> runtime.mode
Historical edit (compatibility value) -------------------------------> original edit policy
Approval lifecycle ------------------------------------> original structured logs
```

Dimensions: entry × new selection/historical edit × guarded/yolo; pruning: no permission-algorithm, Shell-grammar, database-migration, or remote-recovery changes, and no new full permutations. Desktop continuous and mobile replayable do not change state or routing. DCA-V1-13 adds accepted subscenarios: the menu has no edit and has guarded/yolo; after selecting Guarded, the existing dangerous-command rejection loop still holds; old edit schema, config projection, Composer/automation echo, and Runtime policy are unchanged; alias forward/reverse mappings do not drift. Menu UI reuses existing pending E2E without modifying formalized keyboard Q&A cases or adding provider fixtures. Log regression uses a real executor and capturing logger covering allow/ask/deny, broker allow/reject, and Hook-failure waiting for broker; it asserts fields, levels, counts, input summaries without body text, and handler 0/1 times. Code-graph tooling is unavailable, so shared catalog/normalization, form builder, TUI catalog, and executor direct call sites were checked (depth 2). Graph delta is mode-menu seeds and the invariant "hiding edit does not affect restore"; no new state owner or undecided product questions. E2E remains manual-review/pending, with evidence appended after running and not marked covered early.

Close-out verification: 341 related unit/integration tests pass on local macOS (UI/shared/services 151, core 111, bootstrap 48, adapters 19, CLI 3, TUI 8, Guarded graph 1), including failure-first alias, menu, and log contract regressions. Desktop 17/17 with 0 flaky/infra: Guarded 16 cases (menu assertions added before rm rejection) and the original Bash project-authorization case pass, report summary.md (local report `desktop-e2e-20260915132447238-p43341-2120e3d1d2daaee9`). Real CLI logs show restored resolved event/module/status and trace/request/tool association fields. Root typecheck, Desktop typecheck:e2e, CLI core/tui/cli typecheck, lint (43 warnings/0 errors), architecture check, and fixture check pass; fixtures still have existing output-marker warnings. The graph group's old node/edge total assertions and coverage audit still have existing statistics/generated-document drift, without modifying unrelated baselines this round. The original Q&A keyboard E2E failure was not fixed/reverified this round; Windows, real mobile recovery, scheduler, and other unaccepted items remain unchanged. All changes were unstaged, uncommitted/unpushed, with no user-data migration.

## Command Catalog / Boundary Decisions

| ruleId (prefix safety.bash.) | Explicit hits                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------- |
| remove-critical-path         | rm recursive, or at least two targets/unquoted unescaped glob; path risk is not analyzed    |
| system-storage               | dd, mount, umount, mkfs/mkfs.\*; except declared help/version and no-argument mount listing |
| git-reset-hard               | git reset --hard                                                                            |
| git-clean-force              | Effective force, except genuine dry-run                                                     |
| git-push-force               | Effective force/force-with-lease/mirror/+refspec, except genuine dry-run                    |
| git-discard-tree             | checkout -f or checkout/restore whole rollback of ., ./, :/; except staged-only restore     |
| git-stash-clear              | git stash clear                                                                             |
| git-worktree-force-remove    | git worktree remove -f/--force, including repeated force                                    |
| rsync-delete                 | delete/del/delete-before/during/delay/after/excluded, except genuine dry-run                |
| cmd-remove-tree              | CMD rd/rmdir /s; except standalone help                                                     |
| cmd-delete-files             | CMD del/erase actual deletion calls; except no target and standalone help                   |
| find-delete                  | POSIX/Git Bash find -delete action, without interpreting exec payloads                      |
| robocopy-delete              | CMD/Git Bash robocopy /MIR or /PURGE, except reliable /L listing                            |

POSIX bash/zsh uses a limited common grammar, Git Bash uses the existing Bash AST; CMD uses independent limited parsing without borrowing Bash quoting rules. Per-word literalness, dynamism, and position are retained, extracting only direct calls, sequence, AND/OR, and pipelines. Strings/comments/redirection targets are not commands. Dynamic targets do not erase explicit rm recursive+force.

CMD REM comment recognition must exclude redirection targets: in `>rem git reset --hard`, rem is a filename and the subsequent Git command still needs matching; genuine `rem git reset --hard` keeps comment semantics. No rules are added and unsupported and old-mode policies do not change.

First-batch wrappers are only env/time/sudo, consuming options through a declarative arity table that must include time -o file. Git supports prefix parameters such as -C/--git-dir/--work-tree/-c (-c is skipped by value arity only, without interpreting configuration content). Unknown parameters do not guess arity; scripts, functions, loops, dynamic executables, command substitution, Git alias/config semantics, pathspec files, and PowerShell payloads are not expanded. The existing 10000-character parse limit applies.

Results are matched/notMatched/unsupported: reliably located independent hits take priority over other local unsupported results; structures that cannot be reliably extracted do not fabricate hits. No-hit/unsupported retains YOLO base policy; parse faults add no ask, and user cancellation still terminates execution.

### Command Semantics and Exemption Contracts (2026-09-15 review fix)

Shell AST proves only words, boundaries, and positions, not how the invoked program interprets argv. This round's root cause was treating rm trailing `--help/--version` as query exits through generic option scanning; native macOS rm treats them as filenames after the first path. The fix retains the nine-item catalog and approval core without adding platform probing, executable resolution, or unknown-syntax approval.

- rm is an existence rule for recursive + force within a limited grammar and does not infer whether the command truly deletes; `--help/--version/-i` do not cancel hits. Thus `rm -rf --help` also confirms, a conservative tradeoff in the original contract. `rm --help` has no recursive + force and still does not hit; `-rf` after `--` remains only an operand.
- Generic option parsing must explicitly declare `stop-at-operand` or `interspersed`, with no default. Wrappers and Git prefix parameters stop at the first operand; rm existence rules, Git subcommands, and rsync continue scanning under declared grammars. This is a recognition contract and does not mean command implementations are identical across operating systems.
- New exemptions must state owning command, valid option position, arity, cancellation priority, and independent verification basis; help behavior on one platform cannot derive all implementations. Parameter values, operands after `--`, and same-named words in other commands cannot generate exemptions.

| Rule                      | Hit-eliminating conditions checked this round                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| rm recursive + force      | No query/interactive-option exemption; this round deletes the rm help/version exemption                                   |
| system-storage            | Only standalone single-parameter `--help/--version` and no-argument mount; help words in other parameters are not scanned |
| git reset --hard          | Git help and explicit other reset modes/patch; rm scanning semantics are not borrowed                                     |
| git clean force           | Git help and effective dry-run; exclude parameter values and paths after `--` do not generate dry-run                     |
| git push force            | Git help and effective dry-run; force/lease/mirror reduce by their corresponding cancellation options                     |
| git discard tree          | Git help; restore staged-only; checkout force cancellation does not erase an independent whole-tree target                |
| git stash clear           | Git help; stash drop is out of scope                                                                                      |
| git worktree force remove | Git help and effective no-force; repeated force still hits                                                                |
| rsync delete              | Declared dry-run/help/version; filter/exclude parameter values and operands after `--` generate no exemption              |

Verification has two layers: core covers the above contract positive/negative examples, parameter positions, and wrappers; the macOS native rm oracle verifies only within mkdtemp-owned directories that trailing help words are still deleted. Desktop pending E2E changes the rm rejection sample to trailing help/version and asserts target content unchanged, no Bash sentinel, zero project-rule writes, and provider receives rejection. Original YOLO/approved ordinary rm controls remain. The oracle and GUI evidence are not combined here as complete acceptance for all command implementations; Windows/mobile and other original pending items are unchanged.

### Unknown Options, Trailing Redirection, and Missing Shell Selection (2026-09-17 review fix)

This review found three classes of gaps where commands "should hit but fall back to YOLO silent execution", all in the recognition layer, without changing the approval core, nine-item catalog, defaults, or protocol.

**Option scanning policy is a two-dimensional declaration**: `ordering` (`stop-at-operand` | `interspersed`) × `unknown` (`abort` | `continue`), with no default.

- Wrappers (env/time/sudo) and Git prefix parameters use `stop-at-operand` + `abort`: an unknown option's arity decides which word starts the real command, and if it cannot be guessed the whole result is `unsupported`. `time --unknown rm -rf build` remains `unsupported`.
- rm, rsync, and Git subcommands use `interspersed` + `continue`: unknown options only mark `unsupported`, do not consume the next word or enter recognized `flags`, and scanning continues. Recognized evidence such as recursive+force / `--delete` / `--force` does not become invalid because an unknown word follows.
- Callers converge by "hit priority": first judge rules with recognized options; hit → `matched`; no hit with an unknown encountered → `unsupported`; otherwise `notMatched`. This implements §Command Catalog's "reliably located independent hits take priority over other local unsupported results" within a single command.
- Conservative direction: an unknown value-taking option's value may be treated as an independent flag, with the worst result being one extra prompt. The residual risk is that value exactly equaling a cancellation word (such as `-n`); it is accepted and recorded without introducing arity guessing for it.

The option table itself adds only Git prefix parameters (`-c <key=val>`, `-p`/`-P`, `--bare`, `--exec-path[=path]`, etc.): prefix parameters use the abort strategy, and unrecognized ones make the whole result unsupported, the only place the table must expand. rm, rsync, and Git subcommand tables remain as-is—under the continue strategy, unknown options in `rm -rfx`, `rsync --delete --info=progress2`, `git push --force --no-verify`, and `git checkout -f -t` only add an unsupported marker outside matched, while `bash.ts` consumes only matched, so expanding tables has zero runtime impact and does not add maintenance surface for test-label precision.

**CMD trailing redirection**: `git reset --hard 2>nul` and `git reset --hard > out.txt` previously made the whole result `unsupported`. The root cause was EOF close-out misjudging "redirection target word not yet flushed" as "missing target". Contract: only when no target word has started after a redirection operator is the target missing (`git reset --hard >` remains `unsupported`); when a target word has started accumulating, close-out flush discards it as a redirection target and the command matches normally.

**Missing Shell selection**: `bashShellSelection` being `undefined` is infrastructure state, not a syntax boundary. Consistent with existing `isRuntimeReadOnlyBashCommand`, missing selection matches under POSIX grammar; explicit `legacy-shell` remains `unsupported`. No platform probing is introduced.

**Windows fallback shell (2026-11-17)**: when Windows cannot find Git Bash, selection was formerly `legacy-shell`, dangerous commands uniformly returned `unsupported`, and Guarded executed directly. That fallback is now `dialect=cmd` (`path=ComSpec ?? cmd.exe`) and matches under CMD grammar, the same as manually selected CMD; `legacy-shell` remains only for POSIX `/bin/sh` fallback. See [Bash Effective Shell Snapshot](runtime-tools/bash-effective-shell-snapshot.md).

**Out-of-scope examples**: `timeout`/`nohup`/`nice`/`exec`/`command`/`xargs` prefixes (outside the wrapper allow-list) and CMD `format`. `git clean -f/-fx/-fX`, CMD rd/rmdir /s, and del/erase excluded in this section's 09-17 old catalog are now included by the 09-24 supplement contract; the current catalog above takes priority over historical fix records.

## Sole Authority and Event Order

```text
runtime.mode -> this permission snapshot(mode, input, cwd) + existing session Shell selection
                         |
               guarded ? +---- no --> original permission path
                         |
                    Limited command rules
                      /       \
                  matched     no-hit/unsupported
                     |             |
                 user-once       YOLO base policy
                     |
             User approves current requestId
                     |
             Execute same input/shell/cwd

Hook modified input -> normalize/schema -> rejudge -> new requestId when needed
Broker approves modified input -> normalize/schema -> fix new input -> execute
desktop continuous -----------\
                               > Same CLI/broker authority
mobile replayable recovery -------/
```

The executor fixes this run's mode/input/cwd, Shell reuses existing session selection; ToolEntry produces dynamic approval capability and PermissionService consumes it, without copying the matcher at the entry. Explicit approvalMode=user-once runs through broker/event/projection and does not substitute an empty suggestion list for capability. After a hit, project allow, PreToolUse allow, and PermissionRequest Hook cannot substitute for approval; dangerous requests go directly to broker, while ordinary requests retain existing Hook/broker race, Memory, and prefix semantics.

Hook/broker input modifications both return to unified normalize/schema. Hook rewrites require permission rejudgment; the old requestId ends, and a new requestId is generated when the new input needs confirmation. In Guarded, a trusted broker's allow/modify + modifiedInput means the user has already approved the modified input, without rejudging permission or requesting approval again; it still fixes this run's mode/cwd and clones and freezes the normalized input for execution. Shell reuses existing session selection without extra clone or freeze. Illegal input does not execute; dangerous requests' permissionUpdates reject without persisting. No broker, timeout, cancellation, illegal response, or fault does not execute. Switching mode does not approve pending requests, and the next call uses the new mode. Deny feedback's final provider-visible tool_result is retained.

### Withdrawn Duplicate Shell Snapshot

The existing session shell owner initializes selection before the first real input, existing values are not hot-updated by settings, and cold restore restores the persisted selection before execution. Switching Git Bash/CMD during approval is not an existing product path, so executor matching and handler directly reuse that selection without adding per-call Shell clone/freeze. The fictional test scenario directly modifying `shell.dialect` is withdrawn, changed to verify the same session selection passes through as-is; input/mode/cwd, cancellation, approval lifecycle, and desktop continuous/mobile replayable are unchanged, with no configuration migration.

This round's acceptance: regression assertions changed first, with 3 failures in the old implementation; after withdrawal, core 7 suites / 293 tests and bootstrap 2 suites / 16 tests pass. Root and core typecheck, format checks for two code files, architecture check (0 violations), and diff check pass; root lint is 43 warnings / 0 errors. Production changes only net-delete 5 lines in call-runner.ts, without modifying UI/E2E specs or rerunning Desktop E2E or Windows real-device tests; coverage status remains pending. Nothing was committed or pushed.

Q&A results are not operation rewrites: when the original request's trusted `sideEffectScope=userInteraction` and the response comes from broker, `modifiedInput` means filling in the answer; after validation the handler executes without reinitiating Q&A; Hook input modifications still rejudge. Purpose comes from the existing permission decision and source from the executor's responder race; response payloads cannot self-report exemption, and no protocol/persistence fields are added. Desktop continuous and mobile replayable continue consuming the same request terminal state without changing transport or pending ownership. Regression covers preset/custom/empty answers, illegal answers, rejection, and Hook modification; a new pending-review Guarded E2E verifies Q&A answers enter the next model request without changing the formalized keyboard Q&A case.

Mode values run through contracts/shared strict schema, V4 submission/command, CLI/TUI menus, session save/restore, automation, and Enter/ExitPlanMode. Desktop/CLI run as same-version in-package components without adding old-runtime capability probing; real configuration/submission failures still cannot silently execute. Existing options wire shape is reused, and new cross-boundary fields must have strict schema.

## Subtask Inheritance / Shared And Divergent Behavior

Centralized derivation rule: when parent=guarded and an ordinary/Explore/nested subagent's original child mode=yolo, change it to guarded; otherwise unchanged. Dynamic workflow (dwf) subagents inherit the initiating session's permission mode (not only guarded): at run creation, `run-launched` records `subagentPermissionMode` (such as `"guarded"`), and all that run's subagents (including after resume/restart) run in that mode; under guarded, dangerous commands request the user through the parent session broker as `user-once`, with origin marking the subagent (`docs/dynamic-workflow/launch.md` "Permissions inside a run"). Old `/workflow` expert/script workflow children remain excluded, keep internal yolo, and do not integrate dangerous approval; no workflow launch/resume may switch a guarded parent task to yolo. Explicit plan/edit are retained; existing yolo automation is unchanged, and only automation selecting guarded itself enables it. When nobody is online but broker/runtime remains alive, pending is retained awaiting online approval; timeout/cancel/process exit does not convert to allow.

The current baseline ordinary subagent runtime explicitly sets `subagents.enabled=false`, so an ordinary child creating another child has no reachable execution path; this round adds no nesting capability. The derivation function retains composable semantics, and run evidence covers ordinary/Explore/custom foreground, ordinary background, and workflow→Agent existing representative paths without claiming to verify nonexistent ordinary multi-level nesting.

## Unified Approval Lifecycle (2026-09-15)

Synchronous broker registration is the default contract; protocol brokers needing asynchronous preparation provide a `registered` completion signal on the Promise returned this time. The executor waits for it before publishing events; the signal stores no authorization or pending copy and expresses only that the original broker registration table can respond. Cancellation/failure before registration completes must also close out without being blocked by registration waiting; late registration completion cannot publish an ended request again.

Implementations wrapping another broker (such as subtask routing to the parent session's broker) must explicitly forward the inner `registered`, with return type using the contract's intersection type; they cannot rely on identity pass-through such as "happens to return the same Promise object", otherwise any `async`/`.then` rewrite silently drops the signal and falls back to the synchronous-registration assumption (2026-09-17 review fix).

Within the same tool call, first permission judgment and post-Hook-rewrite rejudgment share the same `preparedContext` (mode, bashShellSelection, workingDirectory snapshot); rejudgment must not fall back to a reduced context containing only runtimeScope/cwd, avoiding the guarded matcher silently failing on the rejudgment path.

Replace the independent requestUserOnce pipeline and recursive resolveToolPermission reentry: the same executor drives preparation, permission judgment, registration/publishing, waiting, response conversion, and terminal state. Hook input rewrites only reprepare/rejudge without repeating the executed Hook chain; broker-approved modifications only reprepare without rejudging permission. Broker holds pending and executor holds this execution snapshot, without adding protocol-state copies.

```text
prepare(mode,input,cwd; sessionShell) -> decide -> allow/deny
                                  |
                                 ask -> register -> publish -> response -> close
                                                               |            |
                              broker approval/answer -> validate -> execute |
                                           Hook rewrite <-------------------+
                                              |
                                         prepare -> decide -> new requestId
```

Request purpose comes from trusted permission capability and response source from the real responder; broker Q&A answers only complete interaction, while Hook modifications remain request rewrites. First model validation retains original error feedback; all Hook/broker modifications undergo normalize + schema without repeatedly calling ToolEntry.validateInput after rewriting. Tool semantic precheck still executes only on first model input, before PreToolUse; handler's own validation is unchanged. Unmodified approval executes the original snapshot; Hook rewrite first closes out the old ID, then judges the new input; broker approval of modified input closes out the original request and directly executes the new snapshot without extra prompting. Dangerous requests cannot persist authorization. Cancellation, timeout, no broker, illegal responses, and infrastructure errors do not execute, retaining existing structured error types without masquerading as user rejection. Every request sends only one terminal state, must be registered and respondable when visible, and late/duplicate responses cannot approve a new ID.

### Broker Post-Modification Approval Semantics Convergence (2026-09-15)

User confirmation adjusts only Guarded broker responses: allow/modify + modifiedInput is this run's approval of the final input, not a proposal pending approval. The responder race's source governs, and Hook is forbidden from bypassing rejudgment by self-reporting broker through response fields. Old modes' existing modifiedInput acceptance scope, Hook deny/ask rejudgment, Q&A completion, initial tool prohibition conditions, and handler validation are unchanged; no UI edit entry, change prompt, protocol field, or persistence state is added. CLI/broker remains the sole pending owner, and desktop-continuous and mobile replayable routing are unchanged.

Acceptance: broker dangerous A→dangerous B allow/modify requests only once and executes B once; schema-illegal/persistence responses/cancellation execute zero times; mode/cwd snapshots do not drift and Shell reuses session selection; Hook A→B still rejudges with a new ID and old responses are invalid; a real protocol broker closes out the same projection and produces the correct tool result. The current desktop has no operation-input edit control, so fabricated UI operations cannot impersonate end-to-end coverage for that branch; existing Guarded and Hook-replacement Desktop E2E are reverified, with rewrite approval verified by protocol integration tests.

This round's result: regressions were added first, with core/bootstrap allow and modify totaling 4 cases failing under old behavior; after minimal production-branch changes, related 14 suites / 222 tests pass. Root typecheck, core/bootstrap typecheck, Desktop E2E typecheck, and architecture checks pass; root lint is 43 warnings / 0 errors, and targeted lint for three changed code/test files is 0 warnings / 0 errors. Coverage audit remains blocked by existing D19/I74/I75, A-J statistics, and three generated-document drifts, without expanding fixes to unrelated baselines.

Close-out check: format checks for three code/test files pass and git diff --check passes; whole-file format checks for spec, case catalog, and coverage matrix still warn, and no full formatting was run on large documents containing other tasks' changes.

Desktop joint run 20260915153836774 (local report `desktop-e2e-20260915153836774-p59686-b1102287e558dd4f`) is 16 passed / 1 failed: Hook replacement passes, while Guarded's RM case fails at mode-menu selection before sending the prompt. Guarded rerun as-is 20260915154205099 (local report `desktop-e2e-20260915154205099-p62115-c388109bef724697`) remains 15 passed / 1 failed, stopping at the same prerequisite position; menus were not changed and assertions were not weakened, and this round's E2E is not claimed all-green. Both specs remain manual-review/pending; Windows, mobile, scheduler, and other original pending items are unchanged.

Guarded execution requests use the existing strict mode field. Guarded configuration failure at creation blocks firstInput; empty sessions apply mode through existing createSession.config and return the original ACK without backfilling mode probing. Actual mode switching still uses existing strict commands, and the Host no longer additionally completes firstInput.mode. Desktop continuous and mobile replayable consume the same CLI authority; mobile disconnect does not cancel a live runtime request. After CLI restart, hydrate's existing cancelled/interrupted semantics apply without restoring old execution nodes.

Retain the matcher, mode pass-through, and ordinary subagent routing; replace the shared approval core; withdraw workflow child inheritance. The accepted test endpoint is correct task visible -> user response -> original request ends -> handler 0/1 times -> provider tool_result, not substituting a mock broker call.

## UI Surface Matrix / State Owners

### Confirmation Replacement After Hook Rewrite: Manual Interaction Acceptance (2026-09-15)

This round adds only Desktop `desktop-continuous` E2E without changing production approval semantics. It uses build mode, a project Write ask rule, and a real PermissionRequest command Hook: the model requests writing A, and the Hook rewrites it to B after the barrier releases; after the old request ends, B must reconfirm with a new requestId in the same tool call's composer dock. The test generates A's approval through a real UI click, stashes only that original command at the renderer MessagePort, and delivers it as-is after B becomes visible, verifying the late A approval does not execute B. Finally it really clicks B's Allow once; A does not exist, B's content is correct, PostToolUse runs once, the provider receives a successful tool_result, and project rules are unchanged.

```text
A confirmation visible → UI clicks A (delay only that command) → release Hook barrier → B confirmation visible
                                                        ↓
                      Deliver old A approval → B still waits → UI approves B → execute once
```

CLI/broker remains the sole authorization owner; the test only observes DOM, records real protocol IDs, and delays the client's original packet, without manufacturing permission events or modifying business state. It records Electron capturePage video and retains screenshots for A/B/after late response/completion stages; it records DOM replacement time without exaggerating "no dual windows" into no flicker. The case remains manual-review/pending under DCA-V1-06's old-mode rejudgment representative; it does not cover mobile replayable, Windows, or the Guarded broker rewrite-approval branch, the latter independently accepted in the previous section.

Manual viewing rhythm: after condition assertions pass for A and B confirmation cards, each stays an extra 3 seconds before clicking. That pause is only for recording readability and does not carry state synchronization or success judgment; condition waits, old-response invalidation, zero/single execution, and provider result assertions remain. The upper tool history row currently still shows the model's original A while the lower approval card changes to B; this round improves demonstration readability only without modifying that production display behavior.

| Scenario        | Entry/shared source                     | Authority and submission                            | Must isolate                                              |
| --------------- | --------------------------------------- | --------------------------------------------------- | --------------------------------------------------------- |
| Mode selection  | V4 Composer/mobile/TUI/CLI mode catalog | Draft or runtime.mode, existing submission commands | Other tasks and defaults                                  |
| Automation mode | Existing edit/create configuration      | automation record -> runtime                        | Does not write back to current conversation               |
| Approval        | V4/TUI/broker options                   | CLI pending/requestId -> executor                   | UI does not compute dangerousness; no project persistence |
| Mobile recovery | shared-host projection                  | Existing owner routing                              | Replayable does not replace continuous                    |

Broker owns pending; executor owns input snapshots; sessionStore owns project rules; projection is derived fact. workspaceIdentity?.trim() || workspacePath is the identity key, and execution uses workspacePath. No second state/queue is added.

## Feature Relationships / Codegraph Evidence

| rank           | Shared starting points and direct paths                          | Depth                           |
| -------------- | ---------------------------------------------------------------- | ------------------------------- |
| must-inspect   | Bash AST -> ToolEntry -> PermissionService -> permission-flow    | 2-3                             |
| must-inspect   | mode schema/catalog -> submission/command -> runtime/persistence | 2                               |
| must-inspect   | workflow/subagent factory -> child mode/executor                 | 2                               |
| should-inspect | broker/event -> buildProtocolPermissionOptions -> V4/TUI         | 2                               |
| invariant-only | continuous/replayable/workspace identity                         | 1                               |
| evidence-only  | Existing permission/BPR/PVD tests                                | Does not represent new coverage |

Codegraph is unavailable, so source call sites were checked. Graph Drift: the prior all-mode interception plan is replaced by this contract. Graph Delta: stable capability IDs are unchanged; mode isolation and inheritance invariants and real code seeds are updated without registering future files.

## Dimensions / Pruning / Accepted Cases

Dimensions: mode×match, mode×child, input version×response, Shell×syntax, surface×recovery. Pruning: no complete script/implicit-environment simulation and no full flags×platform×provider GUI permutations. Unknown adds no ask.

DCA-V1-01/03..08 convert to the guarded contract; 02 remains PowerShell pruned; 09..12 restore Git/rsync expansion; 13..15 cover mode pass-through, inheritance, and original yolo control. Accepted is not covered, and unrun evidence must not inherit the old stash.

## Implementation / E2E Handoff

1. Spec/catalog/matrix/tool-chain come first, with failing tests before production implementation.
2. Mode path -> matcher -> shared approval -> multi-end projection, without rewriting the prefix registry.
3. Each rule has at least one real rejection loop; approval paths use isolated directories/controlled handlers. Check handler counts, file/rule storage, and final provider tool_result.
4. New cases first go to manual-review/pending; case-local synthetic fixtures state reasons, using ordinary fast-text and controlled cancel/late timing. Files uniformly use .pixcode-e2e/<case>. Promotion occurs only after manual review.
5. Windows Git Bash/CMD must have real run evidence; missing runners are explicitly pending verification. Mobile recovery tests do not impersonate physical-network E2E.
6. Run targeted unit/integration, CLI typecheck, desktop typecheck:e2e, pnpm typecheck/lint, architecture checks, and coverage audit. Graph baseline statistics drift is listed separately and not mixed into feature fixes.

## This Round's Verification (2026-09-15)

The following are local macOS results after targeted replacement, without inheriting historical covered status. 666 unit/integration tests and 16 Desktop E2E pass, still not equal to complete cross-platform, multi-end, and scheduling acceptance.

| Verification               | Results and actual endpoints                                                                                                                                                                                                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| core 19 suites             | 353 passed: guarded-\*, permission service/broker/race, Memory, Plan, Bash, executor error/trace, ordinary subtask interaction/events, queue intent, CUA original-permission control                                                                               |
| bootstrap 11 suites        | 160 passed: real V4 registry/command/projection immediate responses, Q&A and reject/cancel; workflow/script child controlled execution still requires parent approval; strict configuration failure, automation pass-through, SQLite cold restore, queue promotion |
| services + shared 3 suites | 125 passed: automationRepo, pixcodeAgentService.v4, guardedMode. The old runtime test is an actual subprocess simulating the old strict schema, not an old-version binary                                                                                          |
| adapters 1 suite           | 19 passed: session-store-model-selection-codec saved values and decoding                                                                                                                                                                                           |
| TUI 2 files                | 8 passed: approval options/forged project response rejection, mode suggestions and keyboard selection, using tsx + node:test                                                                                                                                       |
| feature graph targeted     | 1 passed, 3 unrelated tests not run; real code seeds and isolation boundaries hold, without executing a codegraph impact scan                                                                                                                                      |
| Desktop E2E                | 16/16 passed, 0 flaky/skip/infra failure; final runId is desktop-e2e-20260915101434963-p76460-ac7d9f68efd32292                                                                                                                                                     |
| Gates                      | Root pnpm typecheck, desktop typecheck:e2e, CLI core/bootstrap/cli/tui typecheck, pnpm lint (43 warnings/0 errors), architecture:check --changed (0 violations), and git diff --check pass                                                                         |
| Local quality/fixtures     | Independent lint for 6 approval executor files is 0 warnings/0 errors, 11 core/test files from this round are formatted; fixture check passes, with only the output marker E2E_GUARDED_PARENT_DONE not belonging to the request matcher warning                    |

Desktop report: final summary.md (local report `desktop-e2e-20260915101434963-p76460-ac7d9f68efd32292`). Nine dangerous-command classes reject individually, with no execution sentinel for the whole Bash; isolated-directory approval and original YOLO control each execute once; preset/custom/empty answers/rejection and ordinary child approval results enter real provider requests. Each E2E compares SQLite project permission rulesets and confirms zero writes. All remain manual-review/pending, without promotion or covered marking.

This round also passed the first 16 desktop replays (desktop-e2e-20260915100036387-p61529-1f9fd964072a1a29), then added registration-cancel regression and reran the final version above. When Bootstrap and Desktop full builds ran simultaneously, 6 cases hit the existing 5-second timeout; after builds completed, the same 11 suites reran with --no-file-parallelism and 160 passed (13.51s), without increasing test timeouts or changing assertions.

Root lint's 43 warnings, core full-directory lint's 10 warnings, and bootstrap full-directory lint's 26 warnings are all outside this round's new logic. Bootstrap's original lint script reported No files found due to ignore rules, so exec oxlint src --no-ignore actually scanned with 0 errors; unscanned results were not treated as passing.

### Incomplete Gates and Run Evidence

- **Coverage audit did not pass**: the merged baseline already has D19's "—", I74's pending path, and I75's "same as above" not registered abbreviations; A-J totals/accepted/missing/referenced statistics are 181/178/53/77 versus actual 184/181/56/80; three generated decision documents are stale. Each was compared against HEAD without changing unrelated entries. Current pending fixture metadata has 0 rejected and formal contracts 0 gaps.
- **Expanded baseline regression has 1 failure**: subagent-background.test.ts strict snapshot batches still assert messages exclude system-reminder, but merged-baseline incoming-message.ts has added that safety wrapper. The production module and that test both match HEAD and reproduce when rerun separately; the other 25 pass. Notification semantics are not modified and assertions are not deleted to mask the baseline issue.
- **Windows Git Bash/CMD**: only limited parser unit tests exist, with no Windows runner actual-shell evidence; macOS results cannot substitute.
- **Mobile/restart**: real protocol/registry/projection and cancellation are verified, but mobile disconnect/reconnect, multi-end competition, and hydrate loops after real Runtime process restart have not run. Existing clientMode/deliveryKind, owner/stale-run, and workspaceIdentity routing remain, without adding pending copies.
- **Automation real scheduling**: record persistence, protocol pass-through, and live broker pending with nobody online are verified; scheduler → Host → CLI real-device scheduling followed by online approve/reject is incomplete. Controlled broker waiting cannot count as real scheduler acceptance.
- **Queued execution**: existing assertions cover creation-configuration failure zero execution, SQLite cold restore, and queue mode retention/promotion; no complete run evidence yet covers queued automatic consumption through to a dangerous handler. Old runtime mismatch is excluded by the in-package distribution boundary and no longer requires old-binary acceptance; firstInput old-schema simulation tests were deleted.

### Reproduction Commands (updated 2026-09-17 to formal paths)

```sh
E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-guarded.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/task-management/conversation-session-guarded.test.ts'
pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec './test/e2e/conversation-session/task-management/conversation-session-guarded.test.ts'
pnpm --filter @pixcode/bootstrap exec vitest run --no-file-parallelism tests/guarded-interaction-lifecycle.test.ts tests/guarded-permission-options.test.ts tests/guarded-projection.test.ts tests/guarded-workflow.test.ts tests/automation-port.test.ts tests/v4-native-session-mgmt.test.ts tests/v4-native-model-config.test.ts tests/v4-native-interaction-background.test.ts tests/workflow-effective-selection.test.ts tests/session-selection-cold-resume.test.ts tests/v4-native-queue.test.ts
pnpm typecheck
pnpm --filter @pixcode/desktop typecheck:e2e
pnpm --filter @pixcode/core --filter @pixcode/bootstrap --filter @pixcode/cli --filter @pixcode/tui typecheck
pnpm lint
pnpm architecture:check --changed
pnpm audit:conversation-session-coverage
```

### Change Volume and Backup

Counted for the whole workspace relative to HEAD, including staged, unstaged, and untracked; fixtures count as tests and feature graph as documentation, excluding build/E2E artifacts:

| Category              | Files | Added | Deleted | Net added |
| --------------------- | ----: | ----: | ------: | --------: |
| Production code       |    73 |  1314 |     489 |       825 |
| Tests / fixtures      |    27 |  3348 |     273 |      3075 |
| Documentation / graph |     5 |   286 |       0 |       286 |

Relative to the complete pre-replacement backup, production is 15 files +604/-663, net -59 lines; this includes deleting standalone approval-once.ts, converging old permission-response/rejudgment branches, and adding unified request/input preparation boundaries. Mode/matcher base capabilities are retained. The complete backup stash d4e1e36e29ebc6044600bf5bd81f70bf0f6ca7ae remains; the old stash was not restored, nothing was committed or pushed, and no model calls/database migrations/user-configuration migrations were added.

Historical 09-10/11's 11 desktop results remain only as an old report (local report `desktop-e2e-20260910155146785-p680-77d38a5a440d10e6`) and do not count toward this round's acceptance.

## Matcher Review Fix Acceptance (2026-09-15, independent of the approval replacement record above)

- Production code modifies only `guarded/command.ts`, `options.ts`, `git.ts`, and `wrappers.ts`, this round +20/-11, net +9 lines; it deletes the rm query exemption and makes callers explicitly declare scanning policy. Approval core, modes, protocol, defaults, and persistence are unmodified.
- Tests went red then green: 7 failed before implementation changes, including Guarded deny yet successful execution, no user request, three-dialect missed matches, and the real macOS rm oracle; after the fix, 6 suites / 182 tests all pass. Three-dialect word-order/wrapper combinations are parser-contract evidence, not Windows runtime evidence.
- Existing positive/negative examples were strengthened, with supported negative examples explicitly requiring `notMatched` rather than passing through `unsupported`; clean/push/rsync parameter-value and genuine-exemption and cancellation-priority controls were added. Native `/bin/rm` deletes only mkdtemp-owned targets, verifying trailing help words are indeed filenames.
- Desktop pending E2E: 16/16, 0 flaky, 0 infra failure; rm target files/directories remain after rejection, no Bash sentinel exists, project rules are unchanged, and the provider receives a real rejection; ordinary approval, original YOLO, Q&A, and ordinary child controls pass. This round's report (local report `desktop-e2e-20260915112613933-p58677-ff66706217d193de`). Fixture contract check passes, with only the existing output marker `E2E_GUARDED_PARENT_DONE` warning.
- Root `pnpm typecheck`, core typecheck, desktop E2E typecheck, root lint (43 warnings/0 errors), core lint (10 warnings/0 errors), and architecture check (0 violations) pass; warnings are outside this round's modified files.
- Coverage audit remains blocked by baseline D19/I74/I75 abbreviations, A-J statistics, and 3 stale generated docs, checked against HEAD; this round's pending fixture metadata has 0 rejected. Windows, mobile recovery, scheduler, and old-binary pending items remain unchanged, without formalization or covered marking and without commit/push.
