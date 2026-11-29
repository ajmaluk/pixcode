# 06 — Rewrite Path and Resign at Installation

Status: done

## Parent

[Preloading tool](../../preinstalled-tools/README.md)

## What to build

The resource can state "document to be rewrited at installation". The builder placeholder in the file is replaced by a real installation directory after the preloading process has been depressed; Yes. macOS Resigned the rewrited program above and then run the check. This way. conda-forge Acquires a program that is loaded to any user directory that can be run.

The promissory notes are used for general purposes only. Python, qpdf and Poppler resources use it in follow-up notes. The rules are set out in the specifications. [Installation services](../../preinstalled-tools/README.md#installation transaction) Step 6.

- ** Listed fields**: addition of optional `rewrite`♪ Each one is ♪ `{path, placeholder, mode}`,`mode` Remove `text` or `binary`.`path` It must be within the resources.
- ** Rewriting time**: rewrite after the necessary document check and before moving to the version of the catalogue.
- ** Rewritten rules**:
  - The placeholder is replaced by the absolute path of the final version of the directory.
  - `binary` Mode: Reservations NUL Termination of the full suffix of the string and the replacement of all placeholders in the paragraph by adding 0 bytes at the end of the entire paragraph and maintaining the original length; None NUL The end of the paragraph is the end of the document. Length Press UTF-8 bytes. Version directory path longer than placeholder, report `unsupported`, the log says two lengths.
  - `text` Mode: Direct replacement.
- ** Resigned**: in macOS Yes, it's been changed. Mach-O Use it. ad-hoc (b) Resign; No document has been rewritten to retain its original signature.
- ** Failed to process**: When a rewrite or re-sign failed, process the corresponding error and clean up the installation.

## Acceptance criteria

- [x] The test resource contains a statement of a rewrited text file Mach-O Procedures. Install a user directory with spaces and Chinese on the path:
  - Runs through the entrance and can read the rewritten path.
  - Yes. macOS Let's go. `codesign --verify` Pass.
- [x] When the path is too long, the card shows " Not supporting the current system for the time being. ) does not publish records or write words.
- [x] When rewriting the aborted or failed, no half-finished products were left, and the old versions installed were not affected.
- [x] No statement. `rewrite` Resources, behaviour.
- [x] Add or rewrite E2E Candidates are endorsed and remain pending.

## Blocked by

- [03 — Multitool compacts, serial preparation and tool-based deletion](03-multi-tool-contract-and-queue.md)

## Authentication

- Root Directory `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`and affected engineering tests.
- Desktop E2E Candidatures on this plane macOS Arm64 play back, don't turn right. rewrite on Linux and Windows [13](13-other-platform-verification.md) Authentication.

## Comments

- \_Other Organiser`fbaf9aacabf19327400c5bed8a9ded10c3480243`(`feat(preinstalled-tools): rewrite resource paths`). Let's go. HEAD Yes. `b7df7810732`, reconciles the current submission to the integrated branch, and the Freshness with the structure baseline is passed; Specifications revised before completion `2443444cf09`, Submit `4569b2025b4`.
- Precise the binary mode NUL String boundary and UTF-8 Byte length, and maintain pending candidate and achieve it. rewrite only for this statusing; No documents are available, no longer than long, no re-signatures have been cancelled or any published records or old access points have been cancelled. Actual rewrite Mach-O Use ad-hoc Remark, and unchanged documents are not resigned.
- Required check passed: root `pnpm typecheck`,`pnpm lint`(172 already warnings, 0 errors), `pnpm architecture:check --changed`(0 violations);`pnpm --filter @pixcode/desktop typecheck:e2e` And rewrite candidate fixture check. No change CLI Product or test code, CLI Independent inspections are not applicable.
- Project:`pnpm test:engineering scripts/preinstalled-tools/catalog.test.ts packages/desktop/test/preinstalledToolsFaultServer.test.ts packages/desktop/test/tsupChunkIsolation.test.ts` 31 adopted. I'm not sure, but I'm sure you'll be here first. unknown-key Passes after failure; The clips are isolated from the report catalogue first. EEXIST and adopted; Real. HTTP Release barrier fails after failure by missing pending behavior.
- Desktop: macOS arm64, App 3.16.3,`conversation-session-preinstalled-tools-rewrite.test.ts` Back through, Run. `desktop-e2e-20261029081204150-p49787-fd19b828f361c709`,1/1. Segregation HOME Chinese and spaces; (b) The physical repositioning of the original program at the fixed entrance; Text, same. NUL Repetition prefix, complete path suffix, none NUL The final paragraph and the general binary are all assertions. Rewritten and unrewritten procedures `codesign --verify --strict` Passed, no rewritten procedure SHA-256 No change.
- Runback prefix: in the repository root directory settings `PIXCODE_E2E_MANUAL_REVIEW=1`,`PIXCODE_E2E_HOME_DIR="$PWD/packages/desktop/.e2e-home-Chinese space"`;`E2E_PROVIDER_REPLAY_FIXTURE_PATH` Use `packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-preinstalled-tools-rewrite.json` pass the standard desktop again E2E Enter to run the pending candidate for rewrite. The device's own clang and codesign generate test programs, without downloading the real tool.
- Failed/cancelled evidence: Superlong path hint "Stand Out to Current System", log log log record installationBytes=195, placeholderBytes=6; The absence of a rewrite file, the real codesign rejection of FinderInfo, shows the failure of the depression. HTTP After the barrier was released, it was observed that the first text had been rewrited before being injected into FinderInfo or cancelled; Failed and cancelled statusing is empty, unpublished target version, old records are consistent and the old qpdf portal is still operational. Successes, excessive lengths and cancellations are viewed and error tips are readable.
- First candidate `desktop-e2e-20261029080144079-p34099-b6efa7ec6023ab8f` Failed, complete record kept: false damage Mach-O Successfully signed by codesign by generic file, without triggering expected malfunctions. Change to reality. Mach-O FinderInfo attribute injected, measured after rerun after 1; Not recorded as first adopted. Initial type check not generated because of new worktree CUA Dist Failed, Run `pnpm build:cua` and adopted; First offline dependent on a known installation ENOENT, unlocked file changes, tools are available for implementation.
- Uncertified: Linux/Windows Original rewrite of platform behaviour related to signature (13); Python, qpdf, Popper's real resource effect (09-12). The promissory note only validates the generic installation link with a small primary kit, and the candidate remains pending, uncorrected. Original successful/failed batches, running logs and inspection logs have been kept in the independent inventory of the current mission, and desktop/resource monopoly has been released.
