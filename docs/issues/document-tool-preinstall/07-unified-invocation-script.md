# 07 - Unified Script and Configuration Template (upstream plugin warehouse)

Status: done

## Parent

[01 - Desktop document tool preloading: LibreOffice](01-libreoffice-preinstall.md)

## What to build

A unified LibreOffice script is provided at the upstream plugin repository, through which all document plugins use LibreOffice. This will stabilize the search for the right program and will not alter the user's own LibreOffice every call without interference.

- Find order and failed behavior with spec 01 "Agent is called with the document plugin: every rereading of the current managed records; (b) Provide reasons when not available and use any version of the system (including Dev); We're leaving when there's no program available. setup.md. The desktop is first selected by the user to wait or install when it has a target, followed by a unified script.
- (a) The managed start-up or failure to run (non-zero exit, time-out, unsuccessful reply) runs again with a system program after cleaning; System failure is clearly reported and no reruns are cancelled. Try to use an independent configuration and a new reply each time. The formula error is the result of an existing scan report and does not constitute a failed runback of the LibreOffice process.
- Environmental variables only locate records and do not control installation privileges; No variables at the remote end, Web, CLI, the container remains in its original installation guide.
- PDF Converts the caller to declare the temporary products in his private catalogue and cleans up the files before each attempt at a unified entrance; The system exit was successful but no new results were generated PDF , cannot accept the remaining failure of the managed body. The input and the old delivery files are not cleared.
- Every caller PixCode Special configuration template copied to standalone temporary directory, by `-env:UserInstallation` Import (by file URL Encoding, supporting spaces and Chinese paths), delete after call. Templates contain tables to recalculate macros and font replacement settings. The default configuration directory of the user that does not read or write.
- Excel recalculates first to run through this script, replacing the existing "Back macros to the user default configuration". The current practice is also not in the right place to write on Windows, and the reasons for this are set out in the presentation.
- There is no minimum version of the system program. 26.2.x The managed candidate is first measured and the compatibility and authentic document results are maintained.
- The system program retains the absolute call path found, and the symbol link resolution is used only for file checking; Neither the detection version nor the actual operation should lose the entry name. Returns the use of a real subprocess assigned by entry name, overwrites the valid link and the invalid link.
- The modifications were completed at the upstream plug warehouse; Imports this repository to be performed at 08.

## Acceptance criteria

- [x] The three models of managed, system retreat and non-supervised work in the above order; Reasons and installation options are given when not ready.
- [x] LOP-17(Script level): Output reasons and installation guides when no version is available, and the user decides to wait or install.
- [x] LOP-18(Script level): use the system and indicate it only in its version; No call, Word, WPS Other office software.
- [x] LOP-21(Script level): Recalculating macros comes from the independent configuration that is being called. Cache results are correct, and formula errors are identified.
- [x] LOP-22(Script level): The user is opening its LibreOffice while converting two documents, with output and temporary configurations free of contamination; The user's program is not taken over and the default configuration is unchanged.
- [x] New retreat, one run and system ready/managed for re-entry.

## Blocked by

- [02 — Installation contract and Agent Environmental injection](02-install-contract-and-agent-env.md)

## Authentication

All on board. macOS Arm64 is done.

- Put a system on this machine, LibreOffice, as a test object. Simulation of the managed mode with a test record pointing to it; Remove the environmental variable simulation of unattended mode.
- Tests are supplemented by tests in the upstream plugin warehouse and with real Word, PPT, Excel sample runs three modes.
- LOP-22: Opens the system LibreOffice interface and runs two conversions; Checks that the user's default configuration directory does not change before and after the test.
- Record the command output and products in each mode, attached as evidence to the completion record.

## Comments

### 2026-10-28 – Locally achieved, real experiment blocked

- Commit: Promissory notes have not yet been submitted. The upstream baseline is `6fc732bae4f8fd498834aff9ce9b54e399188d32` This warehouse branch has been integrated into submission `52f68a5f029`. Stable and GUI Validation not complete, therefore, is maintained `in-progress` and no changes submitted.
- Add upstream `plugins/spreadsheets/scripts/pixcode_libreoffice.py`(b) Independent configuration templates and call compacts; Excel recalculates to use a unified script. Source plugins, manual, marktplace, UI package and build tags synchronized to release to release `0.2.2`. The other three document plugins are still in 08 with their import in this repository.
- Original scripts write macros to the default configuration directory, Windows also misusing Linux paths; It also considers exit code 124 as success. Controlled subprocesses have been reproduced 124 and then output access, the new path has clearly failed and the original file has been kept, and the default macro directory is not created. The new path only recognizes the successful endorsement of the macro and prohibits the automatic updating of the document macro and external links.
- Controlled priority, minimum version of system filter, non-attended installation guide, stand-alone configuration, Chinese spaces path, use of tags, deletion of staggered with reloading, cancellation and timeout, and call parameters overlaying protected script returns. Windows Query Test uses the controlled platform boundary, priority `soffice.com` and handles uppercase environment variables, which do not mean that they have been run in Windows.
- Update spec 01 and then implement the unified script boundary; Minimum System Version `26.8.1` Still waiting to be validated. Resource view compliant with 02 `resourceBasePath` In the contract, delete access in the strict order of first-instance, rereading identity.
- Validation pass: This warehouse `pnpm typecheck`,`pnpm lint`(172 items already warning, 0 error)`pnpm architecture:check --changed`; Upstream affected scripts 17/17, Python grammar check, cataloguing of plugins (36 plugins), package return 3/3 (including two archive consistency). No desktop running E2E.
- Python import cache will be loaded when packing ZIP, returned and excluded `__pycache__`,`.pyc`,`.pyo`; No byte code brought in. Spreadseets UI build and version statusing completed; A full UI construction failed at a non-openpencil storebook dependent on the integrity check, stopped the construction and restored the unrelated creation directory.
- Limited running evidence: Existing LibreOfficeDev to simulate managed records and convert them to true DOCX/PPTX, generate one page each PDF; Upon call, the temporary configuration, the use of the tags, is cleared and the default user configuration does not exist. However, in Chinese the word is missing, the macro does not produce a reply (vnd calls timed out, direct Macro calls exit 0 still does not reply). Basic ScriptProvider was not found in the service register of the bookle; The reasons for the failure and the implementation of the template remain to be reviewed in the official stabilization version and the results of this development cannot be considered accepted and accepted.
- (a) No authentication and blocking: the installation permit for the LibreOffice system has not yet been received; The official stable version of three modes, real formula cache and error recognition, user access GUI "Segregated, minimum, Chinese-language, Windows/Linux The actual operation was not completed. No systems software installation, upstream delivery or house delivery were implemented.

### 2026-10-28 – 08 Cumulative migration supplement

- 08 Unsubmitted sources completed old, unsupervised/developed versions compatible, PDF/XLSX CLI It's... SIGTERM Finish, and remove protection between OS sub-process creation and return handle.
- The cumulative return of new and existing operations 24/24 passed; True and stable acceptances are still blocked. Based on the cumulative sources and patches of 08, early snapshots of 07 can no longer be covered.

### 2026-10-28 — Review of repairs and cancellation of returns

- POSIX When the controlled starter exits first and the subprocess continues to hold the conduit, the old cleaning branch skips the process group and removes the call marks and configuration earlier. The public walk-in entrance has failed to be timed out, the cancellations failed to be repeated, and then the process group was terminated and cleared pending the closing of the pipeline; No time or fixed waiting shall be used as evidence of withdrawal.
- When a record is valid but the access is not executed or the format is not valid, the old leaking startup error is achieved and the valid system program is shielded. Only the failure of the process to create is now reversed, with the release of the managed use tag; Document processing failed without retrying. Returns cover both the cancellation and the independent configuration of the retreat.
- Python 3.9's existing mission transmission will be lost. `CancelledError` The news, SIGTERM So the error returned 130. Old Source TREE Public PDF CLI Recovered; CLI Keep signal reasons outside the cycle of events, public CLI Return confirmed clearance completed and returned 143.
- Upstream Python 3.12 Runback 30/30 passes; Python 3.9 helper returns 23 passes and 1 skips for missing openpyxl. The starter for Windows is still incomplete: `taskkill /T` Reliance on survival root processes, not introduced this time in Win32 Job Project; This is a known attribution limitation and not just a non-performance test.
- Real and steady. GUI In Chinese and formulae, the acceptance block has not been lifted and the status remains unchanged from the non-submission requirement. The current source and summary is based on the import record of 08.

### 2026-10-28 – Official stabilization of the collection and restoration of real experiments

- Official 26.8.1 DMG We've got a full print. GPG; The procedure was reported as LibreOffice 26.8.1.1. Three modes of managed, system retreat, non-administered, and unprepared alert, Word/PPT/PDFOld DOC Turn. DOCX And there are real products of formula caches and mistakes. Minimum system regression 26.8.1 is based on its own only. macOS arm64; The rule of compatibility of the old version of the non-supervised version was not tightened.
- Templates to keep Basic words `output` as a variable, GUI Shows "Symbol excepted" clearly, calling without a head start and therefore timed out. Real. CLI When Red returned, he changed his name only. `receiptStream`; Actual SUM Cache to 5, `#DIV/0!` Report correctly as a formula error.
- Default no-head backend unrecognized PingFang, this time macOS Subprocess Default Selection Original `osx`, preserves the explicit caller selection. Previously Always=false does not participate PDF Replace, replace, replace VCL (a) Missing font candidates; The real output retains PingFang, missing SimSun/SimHei, using the pack noto liner/non-lined liner. No system fonts installed.
- Official DMG . Part pyc time is not consistent with source code. The old path calls the official Python macro to rewrite the signature file; This LibreOffice sub-process writing byte code is prohibited after the real red returns. The pre- and post-recovery codesign is valid without deleting the signature, re-signing or lowering the check.
- The new fixed target log address has been merged with 03. System GUI Two real conversions are executed over and over at the time of opening, process/usage is independent and cleared after completion, and the default configuration is the same; Only close the blank opened by this task GUI.
- Upstream regression 36/36 was adopted, of which 4 used the official procedure of certification; Pack 3/3 and 36 plugins verified. Source TREE `faf055a9b621b804b150f562482c8e7ae828173b` is the source not submitted, not the committee. Four helper/template bytes.
- Achieving the final integration that remains to be achieved CLI Check with committee. The attribution limits for the subtrees from which the Windows launcher first exits, the original PowerShell and other platform operations are still included in 12. The real evidence is saved in the current round of results runtime-acceptance, Red and Green Return, Font Rendering and Signing Log.

- This round will be used for existing ones. headless-only The developed version reproduces the compatible regression of the blind selection back-end and now selects the osx only when there are primary plugins attached to the program. (a) True and inclusive return passage; It does not count as official stable version acceptance. The final 36 upstream items consist of 4 official stable versions running and 1 existing unheaded version compatible.

### 2026-10-28 – Final local acceptance and acceptance

- Upstream achieved by local submissions `2c549e1da220d26ce92cfdbe7648e945ee2c27df`, submit TREE It's exactly the same as the source of the return through 36/36. The official stable version of three modes, macrobacks, formula caches and errors, Chinese fonts, Chinese fonts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese scripts, Chinese GUI The check before and after the simultaneous issuance and signature has been passed. This machine has to be finished with the acceptance, and Status is done. Windows sub-tree attribution and other platform operations are still recorded in 12, not counted as passing.

### 2026-10-28 — Final submission record

- Main integration group: `8d5b8529d7d9b42db91fedb561f6a330ca54810d`; Upstream `2c549e1da220d26ce92cfdbe7648e945ee2c27df`. Final source audit, root inspection, CLI Inspection passed with the inspection of the 87/87 nodal project; Not sent or published.
