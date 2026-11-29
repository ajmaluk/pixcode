# 13 — Manual validation of other platforms

Status: ready-for-human

## Parent

[Preloading tool](../../preinstalled-tools/README.md)

## What to build

Check the machine on the real machine. macOS Platforms other than arm64, with available resources not yet produced. The validation findings determine whether the Platform ' s resources can be accessed in a formal catalog.

This note takes over the remaining work of the two old tickets:

- [Document Tool Preload 12](../document-tool-preinstall/12-other-platform-verification.md): Validation of other platforms.
- [Document Tool Presets 10](../document-tool-preinstall/10-other-platform-packages.md): Resource outputs from other platforms.

### Checklist

- **Windows x64 with arm64**:
  - The entrance shim can pass the correct message with spaces, Chinese, Chinese. `%`,`^`,`&` Parameters; Removing the running entrance does not affect the running call(s)PT-26See. [Windows entrance shim](../../preinstalled-tools/windows-entry-shim.md#Acceptance)).
  - Git Bash, PowerShell, cmd and MCP @stdio can find the entrance; @stdio can find the entrance; @stdio can find the entrance. In Git Bash, `<bin>` Yes. PATH It's in the right place.
  - Pandoc and Poppler can run under x64 simulations (PD-04, PP-06); qpdf Native Runs QP-03).
  - The pre-assessed Python attachments, constraints and entrances can work (PY-11).
  - LibreOffice does not need admin privileges to run, and the package VC++ run library is effective.
- **macOS 13 and 15**:
  - First run Python, Pandoc()darwin-arm64 and darwin-x64 Two packages and rewritten Poppler, without a system bullet window or a secure software bullet window. PY-10, PD-03, PP-07).
  - macOS All tools on x64 can be run.
- **Linux x 64 with arm64**:
  - All tools are run once to identify the shared libraries that are missing.
  - Poppler 26.10. `binary-dir-prefix` Rewrite to validate the installation directory with spaces and Chinese PP-01 and PP-04, confirm that the data subdirectories are accessible; The results of the 11th machine cannot be a substitute for Linux's acceptance.
  - LibreOffice linux-arm64 Still. GLIBC 2.34 Blockage, record conclusions.
- ** Resource output**: completion of target resources for which no outputs were produced.
- ** Main scene**: each platform runs the main scene through a process of 12.

## Acceptance criteria

- [ ] Each of the Platform ' s tools has a record of adoption or failure, with evidence of system versions and architecture.
- [ ] Each failure is subject to the conclusion that the restoration ticket is issued, that alternative sources are used, or that the platform does not enter the catalog.
- [x] Windows `.cmd` Access validation failed (no access was found without a shell caller; The exit code is wrong when running to remove the entry. The scheme has been submitted to the user for confirmation, and the shim can be used instead.

## Blocked by

- [12 — This is it. macOS Arm64. Real resource chain.](12-macos-arm64-full-chain.md)

## Windows Automation Program

Run desktops in Windows login desktop sessions E2E(without reference) SSH; SSH The session is not a desktop session, the Electron window and the screenshot are unreliable. Do it on a layer basis, before the failure of the first layer is positioned before continuing:

1. Prepackaged engineering test: `pnpm test:engineering scripts/preinstalled-tools`.
2. CLI Test: for adapters `preinstalled-tools`,`document-python-entry`,`libreoffice-entry`,`mcp-network` It's from Bootstream. `preinstalled-tool-environment`. Build first `@pixcode/bootstrap...`.
3. A small package of desktops E2E Candidatures, `PIXCODE_E2E_MANUAL_REVIEW=1` One at a time.
4. Real Win32 Resources real-loopback Candidates.
5. PT-26 Entry matrix: cmd, PowerShell, Git Bash, Python list parameters, Node `execFile`, MCP stdio; Parameters contain spaces, Chinese,`%`,`^`,`&`;(a) To remove the running entrance; Git Bash `<bin>` Yes. PATH .

### A little bag.

- macOS The contents, entry targets and assertions of the clips with Linux remain unchanged.
- Windows, no. `/bin/sh`, symbol link and `/usr/bin/curl`. The resources for each tool are `bin/office.mjs`(Node script, parameters/environment assertion for the original sh script, `--fixture-location` And running check requests) and entry targets `bin/<Order>.cmd`.`.cmd` There's only one line. Use it. `%~dp0` Position with directory scripts, use `%~f0` Report your own path, so the file contains only ASCII, not related to the installation directory.
- Access targets change from platform to platform, using example to install records `entries[].target` ♪ Guide the desired path, don't write dead ♪ `bin/soffice`.
- Only POSIX Establishment of a claim (symbol link, enforceable position, `chmod` I'm sorry, I'm sorry, I'm sorry. `ps`,`lsof` Semantics only POSIX Implementation; Windows needs the same kind of failure. `icacls` Refuses to write/ delete, resumes after failure. The sub-situation that cannot create the equivalent failure is literally not covered.
- Test and probe run directly after the entry has been changed to shim `<bin><name>.exe`, or by name PATH Find. The entry target for the package remains `.cmd`, started by shim.
- The Platform for Real Resource Candidates and `resourceId` From `.artifact.json` (a) Reading; macOS Exclusive check (signature, xattr, system LibreOffice path, etc.) only macOS Implementation.
- Candidatures maintained `manual-review/pending`Not right now.

### Known environmental limitations

- Unable to create a symbol link when normal user does not open the developers mode (`EPERM`). General user environment tests for tiers 1-3; And then for Jean. pre-push The affected engineering test can be performed on Windows and the developers model can be activated with the user ' s consent. The batch following the opening time is no longer an "unopened developer mode" environment, as indicated separately in the record.
- It's a trap. `.cmd` Path space failed when target runs through Git Bash (MSYS Quote questions when batching is initiated. It's just a matter of impact. `.cmd` (a) The target kit; The goal of real resources. `.exe`, to be verified separately by level 5. E2E Data root is a path without spaces.
- This machine opens up smart application controls (compulsory mode). 2026-11-03, intercepting unsigned chromedriver, desktop E2E In Start Driver Times `spawn UNKNOWN` Examples of practical steps not to be taken. Before the same chromedriver could run; The reasons for the start of the interception were not confirmed. Unsigned shim created by this body during the same time period is still operational. Users close smart application controls on the same day, and the subsequent batches are no longer subject to this restriction.

## Windows Authentication Records

Machine: Windows 11 Home version built 26200, x 64 (Intel), system ANSI Code page 936, common user, developer mode unopened during the 1st to 3rd floor. Node 24.19.0(`mise.toml` Fixed 24.14.0, `package.json` Request 24), pnpm 10.33.2, Git for Windows 2.66.0, Python 3.12.1. This machine is x64 and cannot overwrite the Windows arm64 x64 simulation (PD-04, PP-06).

### Level 1: Packing engineering test (2026-11-02, first time)

19 documents: 14 passed, 3 failed, 2 jumped; 149 examples: 123 passed, 5 failed, 21 jumped (jumped by platform).

| Examples of failures                                                                                      | Reason                                      | Classification                                                 |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------- |
| `common/conda.test.ts` (b) Closed locks, links across borders; `common/package.test.ts` PE alias template | Create Symbolic Link `EPERM`                | Environment: Unopened Developer Mode                           |
| `common/conda.test.ts` Disable conda metadata and executable payload                                      | The assertion. `mode & 0o111` 73, Windows 0 | Use the example only. POSIX Acquiring an enforceable position. |
| `python/bytecode.test.ts`                                                                                 | Not found `python`                          | Environment: not installed Python; Rerun Once Installed        |

Reruns after opening developer mode (2026-11-02): 19 files 17 pass, 2 skip; 150 examples 129 passed, 21 skipped (including new systems added after) DLL Re-use the example. The use of the enforcement position has been changed to only POSIX The assertion.

### win32-x64 Resource outputs (2026-11-02)

In this machine, the converter produces the output, and the input and output are placed outside the warehouse. Four Windows studies did not previously output on Windows, and closed door-to-door refusals to review unread content; For processing, see submission. `739cf6d6f6`(tool fixes) and `4cdf41dcef`(recipe review).

| Resources   | resourceId                                                         | Archive bytes | Handled door-bargains                                                                                                                                                |
| ----------- | ------------------------------------------------------------------ | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pandoc      | `pandoc-3.13-win32-x64-r1`                                         | 42392809      | None                                                                                                                                                                 |
| qpdf        | `qpdf-12.4.2-win32-x64-r1`(upgraded) `-r2` Change only resourceId) | 4216982       | Upstream build path (OpenSSL build root, MSVC PDB)                                                                                                                   |
| Poppler     | `poppler-26.10.0-win32-x64-r1`                                     | 29851302      | System DLL Lists; HTTPS Source code and freetype permission supplement; 7 upstream building roots                                                                    |
| Python      | `python-3.12.16-20261026-win32-x64-r1`                             | 163392376     | Lock File CRLF;...................................................................................... pip with the structure exception for non-x64 starter templates |
| LibreOffice | `libreoffice-26.8.1-win32-x64-r3`(6th floor) `-r2`)                | 554245658     | Windows missing msituols, output of Mac (2026-11-03); `-r3` Completion MSI Empty directory, see level 4                                                              |

The true running acceptance is on level 4. OpenSSL and gettext DLL The installation directory of Windows conda is not rewritten; Resources are not loaded or translated from OpenSSL engines, Modules, a judgement derived from a review that is not known.

**Confirmity ratio** (2026-11-03): use of the same input and warehouse formulation in baseline `babf1736ce` Recreate it once, and compare it to the product of the above table. The formulation that was first produced is the same as this one.

- Bytes in four archives and SHA-256 All agree:
  - Pandoc `8619fded90b54c16d75415b3c8e4f983519b64001cbcb41df3fca1096bcbda9b`
  - qpdf `4b712e2e361daa54d4fb05f32c3f5319e9de1e2ae78835dc22ade1d8cf69c414`
  - Poppler `1bba2df7eeb466957b3bc3ca5fe3095d6ddcfe361ceaff8d3f925468c00c2862`
  - Python `f9c2703514085c9cf66538a4a8385ecaae767196b4b43c2839f861b680159433`
- Pandoc is identical to the production description of qpdf.
- Poppler and Python `runtimeChecks[].timeoutMs` Different. This is because, after the first production, origin relaxed the running checks of the two tools over time. It's a code change, not an uncertainty.
- ** Deficiencies (rehabilitated)**: Python `provenance.bytecode.failed[].compilerOutput` It's not the same for each production. `.bytecode.json` The same is true of the same field. This field contains a temporary directory name and a user directory of your own. `precompile.py` Should have replaced the temporary root directory with `<staging>`but `compileall` Print paths with repr, with a backslash on Windows appear in pairs, and the replacement does not match. This resource has only one file compiled failed (tix) `WmDefault.py`,`TabError` So this is the only one that's affected. I can't believe it. macOS The path with Linux is not a backslash and is not affected.
  - Repair: Replace the path after conversion and the original path with `<staging>`,`auditError` The same rules apply. The byte code engineering test added the assertion: the record contains `<staging>`, does not contain a temporary directory name. This assertion before the restoration failed and passed after the restoration.
  - Return: The same input was used for two consecutive productions after the restoration to archive, make descriptions and `.bytecode.json` Bytes are the same. There is no longer a temporary directory name and a user directory on the record. The archive is consistent with the first production of the above table.

### 2nd floor: CLI Test (2026-11-02, first time)

- First run-in factor `@pixcode/contracts` is not constructed to load; Build `@pixcode/bootstrap...` Back running.
- adapters: 43 examples, 4 pass, 1 fail, 38 skip; Bootstrap: 1 examples to skip. I've been dancing. `skipIf(win32)`, therefore Windows preload PATH Injection, portal search and Bash. CLI Automatically covered by desktop E2E and PT-26 Supplementary.
- Failed:`mcp-network.test.ts`"preserves an existing PATH..."with `#!/bin/sh` Script impersonating node, Windows unenforceable. Codes add running Node directories to the PATH Before. The example is unchanged in relation to realization in this branch and is an established failure and is not related to pre-assembly.

> Below is about `.cmd` The subsection is to replace the record before the shim and to keep the original conclusion. For the status of the entrance, see "Windows entrance instead of shim".

### PT-26 Prediscovered: `.cmd` The entrance is in Africa. ASCII Underpath failed (rehabilitated, to be completed) E2E (Returning)

- Symptoms: When the path to the entrance or the target path is Chinese, the path to which the entry is to be sent is the following: `.cmd` No target is found at the entrance.
- Contrast: the same line of contents UTF-8 Failed at writing under cp936 and cp65001; By System ANSI(GBK) is all written through. Git Bash's sh entrance is normal under the same path.
- GEN:`packages/desktop/src/preinstalled-tools/entries.ts` Here. UTF-8 Write `.cmd`, cmd.exe By System ANSI The code page decodes batch processing content. `chcp` Don't change that.
- Impact: Run Checkers for all tools when Windows user names or custom data directories contain Chinese `runtime`; PowerShell, cmd and MCP I'm sorry. `.cmd` Call failed.
- Processing: confirmed by the user, `.cmd` Change `%~dp0` Relatively positioned, file content only ASCII. Solid and pure ASCII, containing Chinese and spaces, including `%` , target, parameters, environment and file URL Both correct.

### Product defects: `.cmd` Exit code of the lost target at the entrance (rehabilitated, to be completed) E2E (Returning)

Corrigendum: Before this section, write "cmd back exit code 0" under the Chinese path question, which is not really related to the path.

- The phenomenon: the target is `.exe` , check the same paragraph from running `cmd /d /s /c` The PowerShell, Git Bash call the portal, and all it gets is zero. Just... `call` Called to get seven. Pure ASCII The same goes for the path.
- Contrast: absolute path writing before modification and `%~dp0` It's the same. Take it off. `setlocal` It's the same, so it's not. `%~dp0` Changes introduced.
- Impact: Real resources target `.exe`. Specifications require running checks on non-zero exit reports `runtime`, but the failure can only be detected by a match of output before repair; Agent And plug-ins will see the failure of the tool as a success.
- Processing: confirmation by users, end of sentence to read `& call exit /b %%errorlevel%%`. The measurements cmd, PowerShell get seven, and when it succeeds, it gets zero.
- Blank blind zone: The goal of the little bag is to `.cmd`, returns the exit code correctly, so a small candidate cannot detect the problem and must use real resources or `.exe` Target validation.

### PT-26 Part result: Run delete `.cmd`(failure; User confirmed reservation `.cmd`, as known limits)

- Organisation `.cmd` Target's running out. `SLEEP_DONE`) but cmd then reports "No batch file found" and the caller gets exit code 1, not target 5.
- Contrast: Pre-modification `& exit /b` The same goes for 1 and 4 other single-line endings, and many of them lose normal exit codes. Just... `& call exit /b %%errorlevel%%` The exit code can be retained, so it is retained for the time being.
- The original "single-line writing will not cause error because of cmd rereading" specification is invalid and corrected.
- User confirms not to change shim executable, keep `.cmd`, the specification "known risks" is recorded as known limits.

### Product defect: Run-checking `cmd /c` Command Line `%` Written `%%`(Recovered, to be completed) E2E (Returning)

`installation.ts` Run-check for `quotePreinstalledCmdValue` Spell. `cmd /c` Command line. The order line is not batching. `%%` Don't fold. Directory Name `%` The entrance (exit 1) is now not available, and it is normal not to change. The conversion has been removed. Leg: Command line is as follows: `%NAME%` And the session where the variable exists will still be spread cmd.

### Level 3: Tracer Candidate (2026-11-02, first failed)

- Evidence:`packages/desktop/.e2e-artifacts/desktop-e2e-20261102071028512-p2080-1a3f46fe0020b9df` 1 Failing, 1 minute 13.5 seconds.
- It's already before failure: two tools are ready by queue, screenshot `lop-tracer-preparing`,`lop-tracer-checking`,`lop-tracer-ready` Generated.
- Failed point: UI remove qpdf not reached `not-installed`. Preload Process Logs as `Tool deletion not completed {"toolId":"qpdf","error":"Error: Process occupancy check not completed"}`. No logs. `cause`, so the direct cause of this operation is extrapolated from the independent reproduction below.

### Level 3: Tracer Candidate Second (2026-11-02, products repaired, failed)

- Evidence:`packages/desktop/.e2e-artifacts/desktop-e2e-20261102073815138-p21932-e880376966aa6681` 1 Failing, 40.9 seconds.
- Failed: Stopped earlier than the first, at the first restart of App. `e2e-electron-reload.ts` Report! `Electron reload The old process tree does not contain main pid: pid=13096` It's not done yet. The log showed that pid 13096 was alive and the first steps were taken.
- Reason not confirmed. The old father pid on the ancestral chain of the testing process was suspected to be reused, leading to the removal of the main, but there was no 13096 in the existing ancestral chain, and it was not possible to check out the intermediate process.

### Level 3: Tracer Candidate Third (2026-11-02, passed, not first)

- Evidence:`packages/desktop/.e2e-artifacts/desktop-e2e-20261102074427870-p11380-2194965204b69fa3` One passing, one minute, 32.9 seconds. The same code was not changed and the second instalment restart was not repeated.
- Overwrite: Delete, restart, redownload after the record has been removed, resume after preloading process, continue after activity has been cancelled, `.cmd` The entrance is called. The candidate's entrance target is `.cmd` I can't prove it. `.exe` Target exit code.

### Product defects: Windows used the probe to consistently "unverified" on the machine. E2E Remove link through)

Repair (user confirmation scheme B): remove the owner of the removal process; Process names that cannot be read against process names are only occupied if they are the same as the files in the version directory. (b) The number of single measurements is approximately 0.7 seconds; Free directory passes, `CTFMON.EXE` The directories of the files, the directories with running programs, are rejected, and the program exits and passes. Here are the records before the restoration.

`packages/desktop/src/preinstalled-tools/removal.ts` It's... `windowsProcesses()` The results are presented below. Two reasons are independent of each other, and only one will fail:

1. Timeout: 15-18 seconds at a time, over `PROCESS_PROBE_TIMEOUT_MS` Ten seconds. `Get-CimInstance` Only about 260 milliseconds, about 16 seconds spent on calling each of 175 no-path processes `GetOwnerSid`.
2. This user process with no path: 6 (e. g. `ctfmon`,`TabTip`,`ChsIME`,`taskhostw`,`DefenderSessionHelper`), cannot read path without power, all `unknown=true`, the code therefore drops " Unable to confirm the program path of this user process ".

Impact: Each occupancy check on this machine failed, so the tool could not be deleted (the card hint is being used) Agent Use) and start clean-up will not take back the old version. Other Windows machines are unknown; The above-mentioned process includes a system-based self-contained component, which is expected to be widespread.

### Product defect: Git Bash `<bin>` No, I'm not. PATH I'm not sure if I'm going anywhere. `pdftotext` It was a bit of a shock to me. agent-switch♪ I'm going through ♪ I'm going through ♪

- E2E Evidence:`agent-switch` First (%)`desktop-e2e-20261102085442336-p13948-952f921508db7c47`Here `pathFirst` The claim is a failure. Expectations `<bin>` Actually... `<data root>\bin`.
- GEN:`shell-init-snapshot.ts` Use under Git Bash `bash -lc` ..the output is a snapshot PATH. Git Bash login profile put `~/bin`,`/ucrt64/bin`,`/usr/bin` Wait in front, let's see. `<bin>` Line 9. This confirms the inference in the specification "known risks".
- Impact: The same way in which you interpret it, `pdftotext` To Git himself. `/ucrt64/bin/pdftotext`(Xpdf 4.06, not Poppler). `qpdf`,`pandoc`,`pdftoppm`,`pdfimages`,`pdfinfo` And two special entrances still arrive. `<bin>`, but users `~/bin` The same name program in it will also be ahead of you.
- This resolution is a script re-emergence that has not run with the real Poppler resource.

### Product defects: the target process remains and occupies the version directory after the running check has been cancelled or timed out (recovered, controls passed)

Fix (user confirmation): Cancel and timeout on Windows `taskkill /T /F` Ends the process tree, waits for the stdio to return after closing. Less than 100 milliseconds delay release after the test process tree has ended, delete the report immediately `EPERM`, so the directory cleanup is used `rm` Take your own retest. Script validation: Canceled and timed out after the target has been withdrawn, directory can be deleted, normal output and exit code 7 retained. Legacy: Only end when output exceeds 1 MB `cmd.exe`. Here are the records before the restoration.

- E2E Evidence:`controls` First (%)`desktop-e2e-20261102091527629-p1936-267b98ebd2220a9d`). Run check midpoint cancelled, `rm` Version Directory `EBUSY`, status is `failed` I can't make it. `not-installed`.
- Comparison of experiments (and `installation.ts` Same. `cmd /d /s /c` Call. Target is real. `.exe`, confirm that the target is activated and then triggers: both cancellations and calls are returned on time, but the target process is still alive and the deleted version of the directory is reported `EBUSY`.
- Can not open message `execFile` It's... `signal` and `timeout` It's over. `cmd.exe`, don't end its start-up target.
- Impact: Failed to cancel card displays, version catalogue residue; The carcass tools continue to consume resources after the clock has expired.

### Level 3: candidate for remaining small packages (2026-11-02)

The evidence's here. `packages/desktop/.e2e-artifacts/` Down. One run at a time, and the failure before the batch is passed is retained.

| Candidates     | Result                                                                                                                                       | By batch of evidence                                                       | Previous Failure                                                                                                                                   |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| upgrade        | Adoption of the third instalment                                                                                                             | `desktop-e2e-20261102084815547-p25176-c0def20ca74089a3`                    | 125% down content difference 2 pixels (auxiliary function tolerance differential); Ingredient kits are missing `.exe`(According script code error) |
| agent-switch   | Adoption of the second instalment                                                                                                            | `desktop-e2e-20261102090559572-p3920-9253fa7f3080ff76`                     | Git Bash PATH Deficiencies                                                                                                                         |
| startup        | Adoption of the second instalment                                                                                                            | `desktop-e2e-20261102091044625-p20644-a48e1480b3f6972a`                    | Git Bash PATH Deficiencies                                                                                                                         |
| controls       | Adoption of the second instalment                                                                                                            | `desktop-e2e-20261102093117147-p22684-bc95ba05c74c1b54`                    | Target residue after active inspection aborted                                                                                                     |
| faults         | Passage of 1st batch (product code modified during operation); The final code returns below.                                                 | `desktop-e2e-20261102092242040-p20904-4adf1af46f4bff88`                    | None                                                                                                                                               |
| delete         | Adoption of the second instalment                                                                                                            | `desktop-e2e-20261102094012179-p16528-ddc716fcdab0f3ce`                    | Use directory names `:`;`chmod 000` \_Other Organiser POSIX Implementation                                                                         |
| env            | Adoption of the first instalment                                                                                                             | `desktop-e2e-20261102094513785-p13164-5a84e990eff547ef`                    | None                                                                                                                                               |
| clear-data     | Adoption of the first instalment                                                                                                             | `desktop-e2e-20261102094935794-p9044-d08aa5cba3c6a45d`                     | None                                                                                                                                               |
| empty-catalog  | 2nd operation passed (No conclusion due to memory stress for 1st time system stopped)                                                        | `desktop-e2e-20261102095612242-p19828-270dd1749278bbeb`                    | None                                                                                                                                               |
| remote-context | Environmental obstruction: missing `PIXCODE_E2E_SSH_HOST` Examples include those where practical steps have not been taken. Unverified PT-19 | None (run record) `desktop-e2e-20261102100718027-p16264-55f4f83f649267a4`) | None                                                                                                                                               |

See above for the results of the tracker. The goal for the entry is to get a job. `.cmd` I can't prove it. `.exe` Target behaviour.

Final Code Return (Git Bash) PATH, process tree, directory deleted after retrying:

- traccer: Passed. `desktop-e2e-20261102101102321-p5868-b67ef1cded722829`.
- @save_save_sa: #save #save pic.twitter.com/scxxxxxx #save pic.twitter.com/scxxxxxxx #scxxxxxxxxxxxxxxxx #scxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx `desktop-e2e-20261102101519393-p23876-6922a17cec2106e1`.
- Faults: Passed by example `test-results.ndjson` For passed, 4 minutes 21 seconds), but runner exit code 1. This is due to the consolidation of reports after the use of examples `e2e-reporting-summary.ts:571` Throws when aggregate performance sampling `Cannot read properties of undefined (reading 'reduce')` It's not for pre-loading, it's not fixed. Evidence `desktop-e2e-20261102104051246-p1864-60cd1736d1ff6754`.
- One return batch was halted owing to system tension and the implementation environment was inconclusive and then reruned.

### Windows entrance to shim (2026-11-02-02-03)

User confirmed Windows entry from 'sh script '+ `.cmd` Replace with shim Executable `<name>.exe` Add Configuration `<name>.shim`. See the reason and the design. [Windows entrance shim](../../preinstalled-tools/windows-entry-shim.md). As above `.cmd` The conclusions are valid only for the old entrance.

The tool chain: Video 2022 Build Towers. MSVC 19.44, Windows SDK 10.0.26100, CMake with VS installation. This machine is built only for x64, arm64, unconstructed.

** Engineering test** (%)`packages/desktop/test/preinstalledEntryShim.test.ts` 15 Divisions, all adopted for the first time: parameters contain spaces, Chinese, Chinese `%`,`^`,`&`,`"`, empty string and end-reverse slash reach the target as it is; Fixed parameters and environment in configuration (set, default, unset); Quit code 0, 5 and `0xC0000005`; Configure missing, format error, unknown field, version not supported, exit code when target does not exist and cause; The end of shim ends with the end of the target and its offspring and the version of the catalogue can be deleted; (a) To retain the descendants of the target at the normal end of its term; The new call cannot be found when the call is running to drop the entry, and the call is running to return the target exit code; Replace configuration and shim in operation; Target is: `.cmd`; Repeats the bytes.

**PT-26 Call matrix** (evidence) `.scratch/win-verify/pt26-shim-matrix-run{1,2}.json`, not entered:

| Caller                                 | Result                                                                   |
| -------------------------------------- | ------------------------------------------------------------------------ |
| Node `execFile` Call by Name           | 8 parameters are consistent                                              |
| Python `subprocess.run` List Parameter | 8 parameters are consistent                                              |
| Python `shutil.which`                  | Found it. `pixcode-probe.EXE`                                            |
| cross-spawn(MCP Start with stdio)      | 8 parameters are consistent                                              |
| Git Bash                               | 8 Parameters are consistent; `command -v` Find the entrance; Quit Code 7 |
| cmd                                    | 8 Parameters are consistent; Quit Code 7                                 |
| PowerShell                             | 8 Parameters are consistent; Quit Code 7                                 |

The entry directory path contains Chinese, spaces and `%`. The first two discrepancies were the probe itself: Python press. GBK Print results, press the probe UTF-8 Decoding (plus) `-X utf8` (b) Subsequent unanimity; Cmd `%errorlevel%` Commencing before the order is executed (after a delay of 7). pdf2image pre-assessed Poppler rendering is left to level 4 with real resources.

** Level 3 regression** (worktree branch) `feat/preinstalled-tools-windows-shim`):

| Candidates                                                                 | Result                            | Evidence                                                |
| -------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------- |
| tracer                                                                     | Adoption of the third instalment  | `desktop-e2e-20261102161335058-p15512-726dfd98d6f49157` |
| upgrade, startup, controls, faults, delete, env, clear-data, empty-catalog | Adopted in their first instalment | See `.scratch/win-verify/shim-layer3-summary.txt`       |
| agent-switch                                                               | Adoption of the second instalment | `desktop-e2e-20261102170807937-p21980-909369d2570a3da8` |
| release-isolation                                                          | Skip: Examples only macOS Run     | `desktop-e2e-20261102170328448-p15388-3a844cbbe10b75a1` |

Previous failures:

- Tracker 1 Batch `desktop-e2e-20261102155314571-p10412-da020f5e7bd6d043`: Preloading process newspaper "Leaves Windows entrance shim". The root is Main. Just press. `import.meta.dirname` Supersed shim path, desktop E2E From `.e2e-cache/<run>/app` Could not find running Main. Pressed Agent Increase in binary practices `process.cwd()` Candidates. Refuses writing when shim is missing, does not return `.cmd`, meet the specifications.
- Tracker 2 Batch `desktop-e2e-20261102160537496-p21132-d4d0388d42694a37`: qpdf adopted; Libreoffice Run Checker `spawn …\check-XXXXXX\pixcode-soffice.exe ENOENT`. The path is exactly 260 characters, more than `MAX_PATH`; qpdf is the same type of path 244 characters. Cause of worktree path plus belt runId It's... E2E Data Catalogue. Take it. `PIXCODE_E2E_HOME_DIR` Points to a short path under the user directory after passing. It is an environmental issue, and the products remain unchanged.
- agent-switch 1st instalment (in millions of euros)`desktop-e2e-20261102162635798-p24068-0d8a561fc6220916`: Plug-in to assert expectations `bin\qpdf`Actual `bin\qpdf.exe`. Changed to an entry path support function.

**rebase returns** (2026-11-03): origin adds 4 and submits 2 local returns to `ba579a05ee` Go on. Just... README"Runcheck" is a text conflict that retains the main sentence of shim, plus two additional sub-items added by origin. After:

- (a) Root directory type checks pass; him with fault-server 23 engineering tests passed and 2 jumped by platform; Format, Lint, Plugin Consistency pass.
- Tracer: origin reruns because it changes the spelling of the datalog download address. After rebase 1st (total 4th) was adopted, `desktop-e2e-20261103013921724-p20744-a437919f2d69339e`.
- Proxy: origin's new candidate, Windows was adopted when it first started running, `desktop-e2e-20261103014344842-p18852-f391901e908bd4bd`.
- The remaining candidates did not rerun on the new baseline. Their results in the above table are from the baseline before rebase.

Known risks (user confirmed retention, not addressed in the current period); See the specifications. [Windows entrance shim](../../preinstalled-tools/windows-entry-shim.md#windows-entrance-shim): Run-check entrance is located at `<data root>\.pixcode\preinstalled-tools\<publish identity>\tools\<tool>\staging\<uuid>\check-XXXXXX\<Entrance>.exe`, the default data root is about 130 characters. The custom data catalogue will be exceeded when it is deep `MAX_PATH` Run the inspection report. `runtime`. Old `.cmd` Whether or not the entrance is similarly restricted is not known.

Uncertified: arm64 shim; Ctrl+C forwarding (interactive console required); App signature after shim (in this unsigned environment); The real resource is run through the shim level (4th floor).

** Review and amendment: Targets entered into operation at creation** (2026-11-03): The original target was up and up, then into operation and then back into operation. him ends between creation and commissioning, and the target stops in a stand-up state, is not in the operation, and will remain in the version directory. Replace with `PROC_THREAD_ATTRIBUTE_JOB_LIST` Directly into operation at creation, and add a new project test "shim ends immediately after the start of the target, the target is not residual and the version catalogue can be deleted". Only macOS cross-compiled x 64 and arm64 with zig on top `-Wall -Wextra -Werror`) does not run on Windows. The above shim engineering test and the third layer result are from the pre-modification shim and require rerun on Windows x64.

**Windows x64 as amended return** (2026-11-03, baseline) `babf1736ce`):

- Use on Windows MSVC Rebuild x64 shim. Import table no longer exists `AssignProcessToJobObject` and `ResumeThread` Yes. `InitializeProcThreadAttributeList` and `UpdateProcThreadAttribute`.
- All 16 of the shim engineering tests were passed, including the addition of a "shim goal is terminated as soon as it is started, the target is not left behind and the version catalogue can be deleted".
- Level 3, one at a time:

| Candidates    | Result                                                                  | Evidence                                                |
| ------------- | ----------------------------------------------------------------------- | ------------------------------------------------------- |
| tracer        | Adoption of the first instalment                                        | `desktop-e2e-20261103063516360-p23720-2e9ddd9003829140` |
| proxy         | Adoption of the first instalment                                        | `desktop-e2e-20261103064220345-p22260-03d88d75261d8487` |
| upgrade       | Adoption of the first instalment                                        | `desktop-e2e-20261103064653420-p24100-b18495ce1dfa9930` |
| agent-switch  | Adoption of the first instalment                                        | `desktop-e2e-20261103065329233-p18908-c8cd8aa0e03e32cd` |
| startup       | 2nd operation passed (No conclusion due to system tensions in 1st time) | `desktop-e2e-20261103071046833-p11076-39db565e57f74173` |
| controls      | Passes the first time after turning off smart application control       | `desktop-e2e-20261103085427194-p6452-e7b20f651bd54328`  |
| faults        | Passes the first time after turning off smart application control       | `desktop-e2e-20261103090148919-p12712-97cd4af2b261afe3` |
| delete        | Passes the first time after turning off smart application control       | `desktop-e2e-20261103091012372-p22268-843bf20d19f75df6` |
| env           | Passes the first time after turning off smart application control       | `desktop-e2e-20261103091530348-p20792-1eb002235fdf93b1` |
| clear-data    | Passes the first time after turning off smart application control       | `desktop-e2e-20261103092000744-p25252-2e31ebaf3645f3fd` |
| empty-catalog | Passes the first time after turning off smart application control       | `desktop-e2e-20261103092359696-p13056-c103ade9e27f4dd8` |

- Rewrite macOS Run; python-resource Use real resources, level 4. The two are not on the floor.
- The 11 candidates on the 3rd floor have all passed on the new shim, all running for the first time and passing without retrying.

### Level 4: real-loopback(2026-11-03, 10th adoption)

Mac delivered `libreoffice-26.8.1-win32-x64-r2` Check first on this machine: archive bytes versus SHA-256 Consistent with the description; The description is verified by schema and is consistent with the formulation item by item; The archive contains only ordinary documents and directories; 27 required documents, 10 VC++ DLL All of them; Main and main DLL A valid signature with the Document Foundation.

Candidatures From `.cmd` The entry is changed to the shim entrance. The real resource is running with a series of bugs that have been discovered and modified:

- Two claims are true on Windows: the comparison is an unexpanded entry path, which is not available on Windows. For comparison read comparison `<name>.exe`.
- A packager for the probe with Git `bin\bash.exe` (a) Parsing command names; ♪ It's putting ♪ `/ucrt64/bin` Put it back. PATH At the top, Git. `pdftotext` Find them first. Change it. PATH It's... `usr\bin\bash.exe`.
- Preload Python not set `PYTHONUTF8`, code page 936 for read-and-write exchange files, data root in Chinese Times `UnicodeDecodeError`. For visible UTF-8.
- The plugin's subprocess audit could not always be found on Windows pdftoppm: Windows `subprocess` Argv has been spelled as a line string before the audit, and `executable` Yes. `None`; Original is the method of breaking a string into a single character. Change the name of the program to the first parameter of the command line.

| Numbers | Lose it.                                                                             | Reason                                   | Evidence                                                |
| ------- | ------------------------------------------------------------------------------------ | ---------------------------------------- | ------------------------------------------------------- |
| 1       | Pandoc Run check timed out (10.04 seconds)                                           | Not confirmed, see below                 | `desktop-e2e-20261103092915565-p24280-63409162783ad282` |
| 2       | `pdftotext` Unsolved to preload entrance                                             | Plugin: Packaging bash                   | `desktop-e2e-20261103094404924-p24312-4feb0a0f8f7be72f` |
| 3       | Word Turn PDF returns 0, no output, no PDF                                           | soffice.bin Collapse, see below          | `desktop-e2e-20261103100520071-p11424-7d7db6aed860fbaa` |
| 4       | pdftoppm asserts no record                                                           | Plugin: Sub-process Audit                | `desktop-e2e-20261103104216324-p15372-fb65cb7f3074bd91` |
| 5       | PPT Turn. PDF returns 0, no output, no PDF                                           | soffice.bin Collapse, same as the third. | `desktop-e2e-20261103105817471-p14044-2d7589e0dd4bd3de` |
| 6       | 5th meeting, same; This time, we're going to have to crash and dump the whole thing. | soffice.bin Collapse, same as the third. | `desktop-e2e-20261103113747208-p6148-b1e8f40331689a8b`  |
| 7       | Python unpacked more than 180 seconds, not reached ready                             | Diffender scan, see below                | `desktop-e2e-20261103152744985-p16068-eff11cf62566bcf3` |
| 8       | Pandoc Run check timed out (10.04 seconds)                                           | Diffender scan, see below                | `desktop-e2e-20261103154028706-p10176-7574467ef8afcb47` |
| 9       | App read on startup `DevToolsActivePort` Report! `EBUSY`                             | E2E Framework, see below                 | `desktop-e2e-20261103160437337-p24248-4984ca7c9f3570fa` |
| 10      | Passes (14 minutes 11 seconds)                                                       | —                                        | `desktop-e2e-20261103161119504-p1836-27d72667f75bb932`  |

LibreOffice 10 times `-r3` Description of the maximum of 60 seconds with Pandoc: 5 tools installed and published; Pandoc runs a check of about 10.7 seconds, and presses the original limit of 10 seconds will fail; Word and PPT Parallel conversions all output PDF No system application log. `soffice.bin` Collapse, crash dump directory no new dump.

From the seventh time onward with Mac `-r3`. Check: Archival bytes versus SHA-256 Consistent with the description; The description is verified by schema and is consistent with the formulation item by item; and `-r2` It's just a bad description. resourceId bytes of files and SHA-256; Archive entries and `-r2` Only 11 empty directories more than that, exactly. MSI Eleven items of CreateFolder, all of which are of the same type, size and path for the remaining entries; The identity and source documents in the archive are consistent with the description. 7th and 8th both failed before LibreOffice was installed, cause of failure and `-r3` Doesn't matter.

Steps taken before the 6th were adopted: 5 tools were installed and released, 16 entrances were deciphered to preload, Office rotated PDFOld DOC Convert, recalculate the workbook.

**Resource deficiencies: MSI Empty directory missing, LibreOffice and start first crash** (formulation repaired to `-r3`)

- Symptoms: co-conversion of probes Word and PPT. Occasionally one returns 0, stdout with stderr empty, does not generate PDF. Application log records for the same time system `soffice.bin` Crash: `KERNELBASE.dll` The anomaly code. `0x00000000` Offset `0xc408a`.
- Repossession (private symbols for the LibreOffice official symbol server): `Desktop::Main` → `SynchronizeExtensionRepositories` → `ExtensionManager::reinstallDeployedExtensions` Throw the unfinished. `WrappedTargetRuntimeException`:`[context="shared"] caught unexpected com.sun.star.ucb.NameClashException: folder exists and overwrite forbidden` The conflict is called `uno_packages`; And then... `SalAbort`.`soffice.com` Still returns 0.
- Gene: Shared extended warehouse cache `share/uno_packages/cache` In Install Directory `louno.ini` It's... `UNO_SHARED_PACKAGES_CACHE`) is not included in the private configuration directory that is called every time. Official MSI Build with CreateFolder Tables `share/uno_packages/cache/uno_packages`; It's from the production. `msiextract` Only extract files, and these empty directories are missing. When the new configuration directory is first fully launched, `cleanExtensionCache` Clear extension caches and reload extensions; Both processes create the missing directory simultaneously, and then the created party collapses. This is how every conversion starts, quits and restarts. `soffice.bin` Reason.
- Revert (inline, same r2 resource converted Word and PPT):

| Conditions                                                     | Parallel Conversions | Crash |
| -------------------------------------------------------------- | -------------------- | ----- |
| E2E New installation                                           | 8                    | 3     |
| The directory has been built by LibreOffice previously running | 18                   | 0     |
| Delete per Round `share/uno_packages`                          | 12                   | 2     |
| Restoring to MSI empty directory structure                     | 16                   | 0     |

Two crashes of local storage and E2E The call pad, it's totally the same. Restore As MSI After the structure, the running directory is empty and LibreOffice does not write the installation directory.

- Restoration: Press when produced MSI .. CreateFolder, Directory, Component, File to complete empty directories in the application directory. [LibreOffice resource specification](../../preinstalled-tools/libreoffice.md). Export only x64 and arm64 with Windows Insteller MSI Table checks, both of which receive the same 11 directories (in thousands of United States dollars)`share/autotext/` Next 8 Language Catalogues and `share/uno_packages` Three floors. `win32-x64`,`win32-arm64` Formula as `-r3`.
- Unprocessed: Helper is only successful by the return code. `soffice.bin` There is also silence in the event of collapse for other reasons. Lets helper check the conversion output for the product to decide.

**Resource defect: Windows Defender first scan exceeded Pandoc 's running check ceiling** (rehabilitated, cap changed to 60 seconds)

- Symptoms: The Pandoc operation check takes only two hours, approximately 0.24 seconds or 9.2-10.04 seconds. 4 of the 8 times slow, 1st and 8th times above the 10 seconds limit, report `runtime`. I was here. E2E 6 conditions (direct call, shim, Electron) utilityProcess, E2E The user directory variables, the large number of disks, the way the product is unpacked) are reproduced in 0.05 to 0.5 seconds, and not in any of them.
- Evidence (Defender Log) `MPLog`, admin permission to read: Defender real time protection against new unpacking in status `pandoc.exe`(approximately 240 MB) Recorded expansive scan. 1st 11328 ms, 2nd 8593 ms, 6th 8609 ms. The sixth inspection began at 11:46:16, the scan ended at 11:46:25.42 and the inspection ended at the same second (9.27 seconds). The eighth log had not been included in the document at the time it was removed.
- Ghen: The process was initiated before the first big program that was written, the Defender scand the whole file. The 10-second cap does not leave a margin for this. User machine defaulted to open Defender, so new installation will occasionally fail, not just affect E2E.
- Fix: Pandoc run check cap changed to 60 seconds, same as Poppler, see [Pandoc resource specifications](../../preinstalled-tools/pandoc.md). Just change. `runtimeChecks`, reconvert win32-x64 ..the same bytes as the original archive. resourceId.
- No confirmation: Why is there no scan for the 3rd to 5th time; Whether the scan results remain valid after the renaming of the directory, i.e., whether the first call to the portal is to wait.

** Other records**

- Unpacking time: in the same Defender log, every time E2E The Electron process produces approximately 43400 files, and Defender cumulatively scans 460-500 seconds, with an estimated impact of 100%. The longest single file is LibreOffice `mergedlo.dll` And Python's. numpy/openblas DLL. Python resources are thus released on Windows for 2.4 to 2.7 minutes; 7th time over E2E Each tool has 180 seconds to wait. E2E The ceiling has been relaxed to 300 seconds. The first installation by the user is also long overdue. 2026-11-04 by [15](15-python-resource-trim.md) Optimization: When the test directory is deleted and only 0-grade byte code is compiled, it is not possible to use the test catalogue. `-r2` This is an hour or so before you unlock the package.
- 9th: E2E Frame Round `DevToolsActivePort` ♪ Time only ♪ `ENOENT` Read as not ready while Chromium writes files `EBUSY`, App failed to start. Recovered: `EBUSY` The inquiry continues as it is not ready, and the project scope of the starter is covered.
- The 10th time is 14 minutes and 11 seconds, with a maximum of 15 minutes, with less than 1 minute remaining. \_Other Organiser real-loopback It's... WDIO The outer layer and the usual budget were relaxed to 25 minutes, while the remaining pre-filled candidates were still 15 minutes. The 11th pass after liberalization (13 minutes, 36 seconds, for example)`desktop-e2e-20261103234317299-p11948-ac49efac5c1caca7`); Not this time. `EBUSY`, the path to repair is covered by the engineering test.
- Stderr every conversion. `Could not find platform independent libraries <prefix>`. It appears only in the soffice switch stderr, which is transmitted from the Python, where LibreOffice carries its own Python, whereper; It's not about pre-assessing Python resources.
- Sign: the LibreOffice and Pandoc programs are signed; The program in the qpdf, Popper and Python resources was not signed. Unsigned preload before this machine closes smart application controls `python.exe` (b) Operation is not stopped; qpdf does not run with Poppler in this state. Whether the programs were stopped when users turned on the smart application controls was not verified.

### Win32 r3 Resource outputs (2026-11-03, macOS)

Yes. macOS Written on arm64, msituols 0.106_1, gcab 1.6. x64 for submission `a6341e4ed06` Production; Arm64 for submission `87b73711a3e` ...the formulation, i.e. `a6341e4ed06` Add the arm64 formulation review described below.

| Resources                           | Bytes     | SHA-256                                                            | Complete Directory |
| ----------------------------------- | --------- | ------------------------------------------------------------------ | ------------------ |
| `libreoffice-26.8.1-win32-x64-r3`   | 554245658 | `aae7e65d6dde1f614b1ee19a74c151fccd935a01cd53e6e3db58e88853c87247` | 11                 |
| `libreoffice-26.8.1-win32-arm64-r3` | 542378208 | `f4e94d8e2c4c7ae297ef2380a6ddce5c0b52243a72ef765b40b3ae8e00ae375c` | 11                 |

- X64 Make a new directory, and then make it again. `.tar.gz` and `.artifact.json` Same bytes. Arm64 did not duplicate.
- Two. `validation.runtime` Both. `not-run`. x64 Hand over Windows focused on the 4th floor; Arm64 cannot run this machine, only do structural checks.

**arm64 formulation first examined under the current door ban**

- Arm64 No previous output: ticket 07 was recorded as "not starting downloading or production" and the expression "r2 output" in the specifications was incorrectly written and corrected. The formula only states the help page example path, which is first produced in `Argon2OptDll.dll` It's... PDB Path `E:\build\workdir\…` It's all rejected.
- Method of review: use `stageWindowsApplication` Real temporary storage, scanning all files and listing all violations at one time, according to the same rule as the construction path door and the PE architecture door. Check with the same scan x 64: The results are fully consistent with the existing statements of the x64 formulation and the scan is consistent with the door-bargaining judgement.
- Result: 248 files containing 3 upstream prefixes out of 268 PEs `E:/lo/libo-core`,`E:/build`,`D:/a/_work/1/s`(The latter is embedded) CAB of 9 arm64 CRT It's... PDB Path), All with Checked MSI Same bytes. Ten of the PEs that don't match the architecture are all pip/distlib With setuptools x86/x64 Launcher template, unreachable.
- Difference to x 64: arm64 MSI Does not contain CLI-UNO. NET Synopsis, `spsupp_x86.dll`,`twain32shim.exe`, no lowercases `e:/build` Prefixes, and there are no exceptions to these structures. Arm64 Native Template `t64-arm.exe`,`w64-arm.exe`,`cli-arm64.exe`,`gui-arm64.exe`) Structure matches, not declared.
- The formulation is supplemented by the three prefixes mentioned above and the 10 precise exceptions, and the production is prohibited by the entire sector.
- Download: Converter individual file download limit of 10 minutes, arm64 MSI(approximately 344 MiB) Timeout at current network speed. Change `curl` Download, check by formula SHA-256 , and then enter the input directory; Check again before converter is used, summary check with GPG Signature. Whether the ceiling needs to be adjusted is not decided.

**Windows side check arm64 `-r3`** (2026-11-04, Windows x 64, structural check only, not running)

- Number of bytes filed 542378208 and SHA-256 `f4e94d8e…ae375c` Consistent with the description; Description verified by schema; MSI The signature is consistent with fingerprints, fonts, source packages, and 10 structural exceptions to the warehouse arm64 formulation; The file does not have Mark of the Web.
- Archive 20,931 entries containing only normal files and directories, with no absolute path or `..`;11 CreateFolder directories are available and empty; 26 required documents and 10 documents with structural exceptions; Total byte of the document `installedSizeBytes` Same; Embedded identity corresponds to the source document and description.
- Undo `soffice.com`,`soffice.bin`,`soffice.exe`,`sal3.dll`,`mergedlo.dll`,`vcruntime140.dll`,`python.exe`: PE structures ARM64; All signatures are valid. The Documents Foundation, six in the first six, `vcruntime140.dll` For Microsoft.
- Unverified: arm64 real machine running.

### Pre-deportation inspection: Python bytes test relies on the Python environment (2026-11-03)

The first time you push a shim branch, pre-push Press `merge-base(origin/staging, HEAD)` Check. Check. `scripts/preinstalled-tools/python/bytecode.test.ts`. The branch did not change the test and the code on which it relied. It failed twice at this time, because of the environment:

- PATH Top `python` It's the app store's seating program, the test paper "Python was not found". Python 3.12. PATH At the front, this step goes through.
- Use the Python trackback with Chinese installation path (for example)`new Installation path`) This path in the actual stderr is not coded. Python, use system code page 936 when writing stderr to the conduit, and press the test UTF-8 Read. Set `PYTHONUTF8=1` After that.

Conclusion: Running this test on Chinese Windows requires real Python on PATH Go, and set up `PYTHONUTF8=1`. It has not yet been decided whether to test its own fixed code.

## Comments

### macOS x64 Resource Completion (2026-11-05)

- Target for current round: Python, qpdf, Pandoc, Popper, LibreOffice macOS x64 Archive and description for subsequent release on the test server.
- Follow the current version selection, minimum macOS 13.0 Rules on door prohibition, source and signature verification, structural exceptions and re-routing. Create and check resources first, without modifying the App built-in catalog.
- Start: Pandoc 3.8.1 r1 is archived but the description is still the time frame for the old operation check; Python only has formulas with wheel locks; qpdf, popper only enter locks; LibreOffice Existing x64 r1 uses the old contract and needs to be recreated in the current r2 formulation.
- Each product must check its actual size. SHA-256, current schema, target structure and formula identity. Add a full recipe from the actual reliance on closed packages and the source for review; Cannot be released by file extension or directory batch only.
- Build and validate records to indicate the host hardware, the process structure and whether Rosetta is used, respectively. Maintaining Python ' s existing platform/structure matching inspection; The construction or simulation of running evidence on the current machine is not a substitute for the original installation and document process acceptance of Intel Mac.
- Current phase: five resources have been produced and remain unpublished; Intel Mac has not been completed.

| Tools       | macOS x64 Resources                     | Archive bytes | Outcome of the current round                                                                                                                                                                                      |
| ----------- | --------------------------------------- | ------------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Python      | `python-3.12.16-20261026-darwin-x64-r2` |     120880454 | Current schema, structure, running checks, 16 mainly dependent on import pass; Basic directory 9092 files and links without additions or deletions after running                                                  |
| qpdf        | `qpdf-12.4.2-darwin-x64-r1`             |       4018112 | Repositioning, version checking, PDF Inspection, AES-256 Encrypted and decrypted.                                                                                                                                 |
| Pandoc      | `pandoc-3.8.1-darwin-x64-r1`            |      23349609 | Current reprogramming; Chinese Markdown/Word Text Converting and Reading Through                                                                                                                                  |
| Poppler     | `poppler-26.10.0-darwin-x64-r1`         |      33280521 | Run check, Chinese CMap text extraction and rendering pass; Change to normal. `binary` Negative control set after text empty                                                                                      |
| LibreOffice | `libreoffice-26.8.1-darwin-x64-r2`      |     340209618 | Official GPG and applied signatures, 218 Mach-O 10 non-operational templates adopted; Parallel to the Unified Plugin Entry Word/PPT Turn. PDF, formula is recalculated, sourced from managed, formula cache is 18 |

- This round of running evidence is derived from the Rosetta x64 process on the arm64 mainframe, not the Intel Mac original acceptance. Python is produced using the same version x 64 Node, which is checked through the original matching; No platform door barriers changed for converters.
- qpdf, Popper's full recipe from actual x64 relying on closed bags. Upstream build prefixes are cross-checked with fixed-source files by by-the-word; Poppler completes the same version, verified by the original package metadata HTTPS Source code and license entry. There is no relaxation of the universal path, permit or framework door.
- The first production of Python was intercepted by the upstream construction path of Pillo. Completes the statements of the source/object file, the sample document and the default directories of the two libraries by the actual bytes of the wheel and checks the four pip templates. Encryption, ARC4Local DTD and XSLT Passes when the upstream default directory does not exist. The first production of LibreOffice was stopped by the non-operational PE template of pip; Press Signed DMG Document by document to complete 10 exceptions, original `.app` No change.
- Two separate productions were completed and the actual archiving was completed for all five resources SHA-256, bytes and descriptions are consistent bytes. Upload directory by `<toolId>/<resourceId>/` Collapse archive, describe and pass the current schema's catalog entries, with a general list and SHA256SUMS.
- 2026-11-05, five macOS x64 Archive and its description have been uploaded to the test server according to the existing directory structure. Check the temporary directory and then move into the download directory; Recount ten files at the back remote end SHA-256 All the same as the locals. Five files and five descriptions. HTTP The checks were 200, describing bytes and the size of the archives. Existing macOS Arm64, Windows x64 Resource Retention, App embedded catalog unmodified.
- Retain the running boundary: the first version of LibreOffice was not completed in 30 seconds; Rerun 7.58 seconds by which sample is at dyld loading dependency stage, without easing the time limit. Directly using empty configuration conversion failed; The original application was successfully compared, and the actual plugins were integrated to provide pre-configuration and recalculation. Direct calls to represent document plugins cannot be made by skipping the unified entrance.
- The original call contrast also rewrites 25 Python cache files in the test copy, resulting in their signatures being invalidated; The copy has been kept in isolation and the archives have not changed. The official unified access is duplicated by clean copies removed from the archives, and the applicable signatures before and after conversion and recalculation are valid and no control side effects are attributed to resource production.
- Inspection: Root typecheck, Lint (665 articles with warning, 0 error, achitecure (0 description) and 4 documents/19 for the testing of affected works. First time typecheck due to absence of workspace session-control Reliance on links failed, freezing the offline installation of links to locked files and passing; No files locked. Format, currently changed terminological scan and diff check pass; Open-source alarms only have two files with a coverpage and a package script.
- Intel Mac, especially. macOS 13 First start, security alert, real App installation and full process acceptance of five tool plugins. Other platforms, official catalogs, CDN Publication and legal findings are not within the scope of the current round. Full archive, description, source review, positive and negative logs kept in the current round `preinstalled-tools-macos-x64-20261105` The product catalogue.

### I'm looking forward to confirmation.

- 2026-10-29, to be confirmed: whether the desktop side supports Windows 10 arm64. If supported, their x64 simulation limits would need to be checked and a separate decision would be made to add the "minimum system version" field to the resource list to intercept resources that cannot be implemented before downloading. No additional field will be added during the period; Runcheck failed to flatten `runtime` Report, log records. `binaryArch` and `hostArch`. This item records only subsequent confirmations, and no genuine validation of promissory notes has been carried out.
