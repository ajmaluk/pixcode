# 08 — Document Plug-in for pre-assembly Python

Status: done

## Parent

[Preloading tool](../../preinstalled-tools/README.md)

## What to build

Four Document Python Scripts run and Python Package installed first `pixcode-python` It's no longer available. `python3`. There's no preset Python, so act like before. The plugin will not need to be changed when Python resources are ready. See the rules. [Python Specification](../../preinstalled-tools/python.md#plugin-call-rules).

- ** Annotations document**: SKILL.md Python calls in documents such as routes, references, etc., in a single writing `"$(command -v pixcode-python || command -v python3)"`. Run scripts, `-m pip install` And the launch of the unified entrance will be modified.
- **Script**:
  - Base setup with env_check script, parsed at the beginning `PY` Use it all back. `$PY`.
  - PowerShell. Script first. `pixcode-python`, no original selection logic found.
  - Use Python in code `sys.executable` The place where the package is installed does not change.
- ** The rule that arises is problematic**: for each plugin setup.md And what does Python do when it's wrong? Agent Explains the reason, and then lets the user choose this step to use your own Python, or closes the Python switch. Do not return automatically.
- ** Project gate ban**: skills and scripts of four plugins cannot appear naked except for the expression above `python` or `python3` Call. The door-to-door rules are intended to indicate how to distinguish between orders and ordinary text.
- ** Version**: four plugins upgraded with consistent version numbers.

## Acceptance criteria

- [x] (a) Door-ban; The intentional addition of a strip call was refused by the door.
- [x] CLI Test (at least one representative command per plugin, including env_check):
  - PATH No, I didn't. `pixcode-python` , the command is used `python3`.
  - Put it in a fake. `pixcode-python` After the entrance, the next order will be to use it.
- [x] The unified entrance was launched as new and the unified entrance regression test was still passed.
- [x] Faraway and independent. CLI Packing plugins are consistent with desktops and act the same as before.

## Blocked by

- [02 — Agent Use LibreOffice via a fixed entry directory](02-agent-bin-entry-libreoffice.md)

## Authentication

- CLI:`pnpm --dir apps/pixcode-cli typecheck`,`lint`, and testing of affected packages, including plugin packing and SEA Asset testing.
- Root Directory `pnpm lint` With affected engineering tests.

## Comments

- 2026-10-29: Achieved `de9e495df942f296ae9e07a228ed3950419e1d1f`. Bash command for four plugins, setup/env_check Prefer with the call hint `pixcode-python`; Original PowerShell Example and script pass `Get-Command` Select. Complete Python failed to restore guidance and correspondence Skill Pointer. documents/presentations/spreadsheets Raise to `0.2.6`, pdf rise to `0.2.7`, package, plugins, desktop seed and SEA Seed version is consistent.
- Implemented and adopted: root directory `pnpm typecheck`,`pnpm lint`(172 with warnings, 0 mistakes), `pnpm architecture:check --changed`(0 violations);`pnpm test:engineering scripts/check-document-python.test.ts scripts/check-document-libreoffice.test.ts`(8 items); CLI `typecheck`,`lint`(71 with warnings and 9 with original number of marches diagnosed, 0 errors)CLI Two checks in the warehouse root directory. `PATH="$PWD/node_modules/.bin:$PATH" pnpm --dir apps/pixcode-cli <Order>` Execute, complete the hoisted Turbo command search path.
- CLI Return:`pnpm --dir apps/pixcode-cli --filter @pixcode/adapters exec vitest run tests/document-python-entry.test.ts tests/preinstalled-tools.test.ts tests/libreoffice-entry.test.ts`(16 items); `pnpm --dir apps/pixcode-cli --filter @pixcode/bootstrap exec vitest run tests/plugins.test.ts`(48 items); `node --test apps/pixcode-cli/packages/cli/tests/sea-official-plugin-assets.test.mjs apps/pixcode-cli/packages/cli/tests/build-sea.test.mjs`(45 items). Four actual Bash commands and three env_checks cover the system interpreter first, the pre-loading entrance is added to the next command, and the system interpreter is not automatically converted to the system interpreter if the entry is not running; 02 The return of the unified entrance remains through.
- Project door is disabled and accessed to root `pnpm lint`. Evidence of failure and subsequent passage has been retained: distribution of old orders in the catalogue, deliberate insertion of nudity calls, quotation marks of nudity interpreter, transfer of Markdown forms, and inconsistent plugin versions. Python AST Bash Syntax: Skill the metadata and newly restored links, the grammatical type of PowerShell code fence, `git diff --check` All have been reconciled; Open-source word 0 found.
- Environment and failure record: twice offline frozen record in new workstream vite/esbuild \_Other Organiser ENOENT, did not modify the locking file; The dependency installed allows for running checks. CLI typecheck for the first time because Turbo's not here. PATH It did not start, after completion of the command path. Plugin found and SEA Re-entry of new worktree construction products that were initially missing; Completion model-option-map, node-repl-host, four document plugins, browser-use and pixcode-site Everything's passed after the product. Both original failures and success logs remain independent `preinstalled-tools-generic-20261029/08` The first results were not rewrited in the validation work.
- Unverified: Native Windows PowerShell/cmd Implementation is reserved for 13; Real preloading Python, package installation and document master process left to 09, 12. Noteholder not running desktop E2E, non-downloading of real resources, unimplemented user environment, and dependent installation; Selects the boundary with a controlled interpreter double-checking command.

- 2026-10-30 review amendment`513191aa4a2`: 9 Bash of 3 plugins when neither source exists setup/env_check The portal and 3 PowerShell setup failed to give the desktop preloading hint before the network or installation action. Four. Skill The entry point indicates the branch of the uninterpreter; setup.md Keeps the installed path of the manual system after the user has selected, and the interpreter can continue after it is visible, without requesting the removal of the desktop environment variable. There are no independent setup scripts to complete the manual steps in its description. Use the previous guidance when you do not have desktop variables. documents/presentations/spreadsheets Yes. `0.2.7`, pdf `0.2.8`, package, human, official definition and SEA Seed unanimous.
- This is a red green and running evidence: 9 missing branches of the desktop failed before passing; CLI Shell contains nine unmanaged branches and three examples sourced/Reactivate scenes after manual installation, 28 passes. Affected total 37 items, Bootstream plugin 48 items, SEA 45 adopted; Projectgate Bans and conda/catalog Total 31 adopted. Isolation. PATH/HOME Actual running 18 Bash times and keeping the full output, without moving or unloading host Python, without downloading or installing real resources.
- This root `typecheck`,`lint`. Structural inspections and CLI `typecheck`,`lint` Adopted; The root is 172. CLI 71 with warning, all 0 error. CLI typecheck 27 hits cache, 6 actual assignments. Bash Syntax: Skill Metadata and new narrative links, PowerShell pre-departures and UTF-8 BOM Reconciled. Native Windows PowerShell/cmd, other platforms, desktop playback and real documents are not rerunable this time; The historical results have been kept as they were and have not been expanded.
