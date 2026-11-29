# 15 — Python Resource Crop: delete the test directory and compile only 0-grade bytes

Status: done

## Parent

[Preloading tool](../../preinstalled-tools/README.md). See the rules. [Python resource specification](../../preinstalled-tools/python.md)"Resources content" section.

## Background

Windows Defense Protects Real-time to scan every newly written file. The Defender log shows that about 43,400 files are written at a full installation, scanned cumulatively for 460 to 500 seconds. Python resources are released on Windows for 2.4-2.7 minutes. See [13](13-other-platform-verification.md).

2026-11-04 Reconciliation `python-3.12.16-20261026-win32-x64-r1`:

| Contents                                                        | Number of documents | Expand Size |
| --------------------------------------------------------------- | ------------------- | ----------- |
| All                                                             | 23,286              | 520 MB      |
| `.opt-1.pyc`,`.opt-2.pyc`                                       | 9,538               | 174 MB      |
| site-packages Medium `tests` Contents (excluding previous line) | 3,235               | 59 MB       |
| The rest of the new rules.                                      | **10,513**          | **286 MB**  |

- `tests` All 19 directories. They're all here. site-packages , which belongs to certifi, which is embedded in pandas, numpy, matplotlib, mpl_toolkits and pip. There's no standard library in the resources. `test/` Table of contents.
- Test directory external references `tests` There are only two of them, which do not affect the operation, see specifications.
- No plugs, no entrances, no running checks. `-O` or `-OO` Run Python.

## What to build

- The converter removes the pre-assembly before compiling bytes site-packages Medium `tests` , from the corresponding `RECORD` Remove the entries from these files. Resource description `provenance.removedTests` Lists the directories, files and bytes that are deleted, item by item.
- Byte code only compiles an optimisation level 0. Byte-coded `optimizationLevels` Turn into `[0]`.
- Check: Remove steps through the entire process site-packages I'm not staying. `tests` Table of contents. Byte audit of the original "no unaudited pyc" check remained unchanged, residual `.opt-1.pyc`,`.opt-2.pyc` It's gonna make the production fail. PBS The package only contains a level 0 pyc. "Every one that can be compiled `.py` The corresponding grade 0 pyc "no change.
- Six Goals Recipe Resource Identity From `-r1` Raise to `-r2`. The content has changed. We can't follow the original. resourceId.
- (a) The statement in recide (structure exception, upstream path prefix, etc.) failed to package the deleted document according to generic specifications; Delete the corresponding statement before making it.
- Synchronize Update `scripts/preinstalled-tools/python/README.md` bytes is specified.

## Acceptance criteria

- [x] Project test prefixed, failed: deleted `tests` Contents `testing`,`_testing`,`test` Reservations, `RECORD` Sync, record, generate 0-degree caches only. Changed and adopted (Windows; POSIX The layout is already used. macOS Arm64 Enforcement Adopted, see"macOS Arm64 Record"). The residual opt pyc was rejected by the byte code audit of the original "unaudited pyc" check, and no new examples were added to the promissory notes.
- [x] Windows x64 Recreate `-r2`: Satisfactory PY-12; Press 13, level 4 to run again. real-loopback Adopted; Recording Python's time-consuming, and `-r1` 2.4-2.7 min comparison. See "Windows x64 Records".
- [x] macOS Arm64 Reproduction `-r2`: Satisfactory PY-12; Press [12](12-macos-arm64-full-chain.md) The process reruns the main scene. See: macOS Arm64 Record.
- [x] Other objectives use the new rules directly when producing outputs. New rules written in converter (`layout.mjs`,`precompile.py` Six targets are all recipe `-r2` This will be followed by any platform production under the new rules and will not require additional steps.
- [x] Replace the specification volume section with the `-r2` The measured number.

## Windows x64 Records

2026-11-04, Windows 11 Home Edition built 26200, x64, same machine as 13, level 4, Defender real-time protective. Submit `bdafbb0929`.

Production\*\*: `python-3.12.16-20261026-win32-x64-r2` It's made twice. `.tar.gz`,`.artifact.json`,`.bytecode.json` Same bytes.

| Item                    | `-r1`       | `-r2`                                                              |
| ----------------------- | ----------- | ------------------------------------------------------------------ |
| Number of regular files | 23,286      | 10,513                                                             |
| Archive bytes           | 163,392,376 | 104,928,844                                                        |
| Bytes installed         | 519,876,327 | 285,738,435                                                        |
| Archive SHA-256         | —           | `787009cdd6268ca32bbe896d1aa8883c52e73359d172cd66163e3704b0ff9a85` |
| `optimizationLevels`    | `[0, 1, 2]` | `[0]`                                                              |
| `removedTests`          | —           | 19 directories, 1,749 files, 24,555,382 bytes                      |

PY-12: Not in the archive `tests` No, no, no, no, no, no. `.opt-1.pyc`,`.opt-2.pyc`.

** 4th floor real-loopback** (Python) `-r2`, the remaining four resources are the same as the 10th and 11th of 13:

| Numbers | Result                                                                                                                                                                          | Evidence                                                |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 12      | Failure: environmental issues. The main repository directory does not build Windows portal shim, and the five tools report "missing Windows portal sim" and `-r2` Not relevant. | `desktop-e2e-20261104031408905-p7668-d4b0e58fe911ea8d`  |
| 13      | Passes (11 minutes 22 seconds). Run again after building shim, shim is the same byte as in worktree                                                                             | `desktop-e2e-20261104032512269-p10072-7dba50e5772a734e` |

Time taken to unpack (preload process log) `extracting` Present. `checking` the interval. LibreOffice, no change in resources, by contrast:

| Numbers | Python Resources | Python Unpacking | LibreOffice Unpackage | Time-consuming with example |
| ------- | ---------------- | ---------------- | --------------------- | --------------------------- |
| 10      | `-r1`            | 138 sec          | 138 sec               | 14 min 11 sec               |
| 11      | `-r1`            | 146 sec          | 135 seconds           | 13 min 36 sec               |
| 12      | `-r2`            | 60 sec           | Not Arrival           | Failed                      |
| 13      | `-r2`            | 57 sec           | 132 sec               | 11 min 22 sec               |

- Python was reduced from about 2.4 minutes to about 1 minute, a reduction of about 59 per cent. The decline was close to that of the number of documents (55 per cent).
- Time-consuming downloading phase E2E Download barrier control does not represent real download time and does not compare.

## macOS Arm64 Steps

On Mac (arm64). Windows x64 is done by Windows side and can be done simultaneously.

1. Pull `feat/preinstalled-tools-python-trim` Branch, installation dependency.
2. Run engineering tests, all passed. POSIX Patterning example `prepares a relocatable overlay…`) Skipped on Windows, only implemented here:

   ```sh
   pnpm test:engineering scripts/preinstalled-tools/python scripts/preinstalled-tools/common/inputs.test.ts
   ```

3. Use it. `python-darwin-arm64.json` Make two copies of the new output catalogue (placed outside the warehouse) and enter the directory to follow the 12 caches:

   ```sh
   node scripts/preinstalled-tools/python/convert.mjs \
     --recipe scripts/preinstalled-tools/python/recipes/python-darwin-arm64.json \
     --input-dir <input cache> --output-dir <output directory-a>
   ```

Twice. `.tar.gz` Bytes and SHA-256 Must be the same.

4. Check PY-12:
   - `tar -tzf <r2>.tar.gz | grep -cE '/tests/|\.opt-[12]\.pyc$'` Output `0`.
   - `.artifact.json` Medium `provenance.bytecode.optimizationLevels` Yes. `[0]`;`provenance.removedTests` Lists the deleted directories.
   - Records `-r1` and `-r2` bytes of files, archived bytes and installed bytes.
5. Press [12](12-macos-arm64-full-chain.md) Playback real-loopback Candidates `conversation-session/manual-review/pending/conversation-session-preinstalled-tools-real-loopback.test.ts`:
   - `PIXCODE_E2E_MANUAL_REVIEW=1`.
   - `PIXCODE_E2E_PREINSTALL_ARTIFACTS` Point one. JSON Numerical files with five description paths in the order of Python, qpdf, Pandoc, Popper, LibreOffice. Python, use the new one. `-r2`. qpdf, Pandoc, LibreOffice darwin-arm64 Resources. Poppler Descriptions Generated by Current Rules in Same Archive `timeouts-20261030/poppler/poppler-26.10.0-darwin-arm64-r2.artifact.json`, the time limit for running the check is 60 seconds. Poppler Description in 12 List `11/resources/mac-r2-first` Or the old 10-second time limit, do not follow (see)macOS Arm64 Record attempt-01 The reason for the failure of 02).
   - `PIXCODE_E2E_PREINSTALL_UPGRADE_ARTIFACT` Continues the 12 qpdf upgrade resource.
   - `PIXCODE_E2E_DOCUMENT_PYTHON`,`PIXCODE_E2E_DOCUMENT_SAMPLES`,`PIXCODE_E2E_LIBREOFFICE_SYSTEM_APP`,`PIXCODE_E2E_LIBREOFFICE_DEFAULT_PROFILE` Same as 12.
   - Run:`pnpm --filter @pixcode/desktop test:e2e -- --spec ./test/e2e/conversation-session/manual-review/pending/conversation-session-preinstalled-tools-real-loopback.test.ts`.
   - Failed batch to keep original record and rerun cannot be written for first time.
6. The result is written in the promissory note."macOS Arm64 Records section, which `-r2` bytes of downloads and installs [Python Specification](../../preinstalled-tools/python.md)"Scope" section. This will include: resources SHA-256 Is it consistent with the bytes, the two productions, PY-12 Results, E2E Evidence catalogue name and result, Python's time-consuming from start to unpack to ready.
7. Delivery `.artifact.json`,`.tar.gz`,`.bytecode.json` and create a log for publication.

## macOS Arm64 Record

2026-11-04, aircraft macOS 26.5.2(25F84)arm64. Branch `feat/preinstalled-tools-python-trim`, HEAD `bdafbb09292b8ce54930852d4d149c640794701b`, freshness passed. Save evidence in task files `15/`.

### Engineering tests

- `pnpm test:engineering scripts/preinstalled-tools/python scripts/preinstalled-tools/common/inputs.test.ts`: 5 documents, 15 examples adopted.
- POSIX Layout Example `prepares a relocatable overlay and constrains every preinstalled distribution` Execute and pass on this machine without skipping (verbose log) `15/logs/engineering-verbose.log`).

### Production and duplication

- Enter input cache to follow 09 `09/inputs`, no new downloads. Two-time productions to each of them. `15/resources/mac-a`,`15/resources/mac-b` 80 seconds, 69 seconds, all exit codes are zero. Production of logs `15/logs/convert-mac-{a,b}.log`.
- The three documents were identical by bytes:

| Documentation    | Bytes     | SHA-256                                                            |
| ---------------- | --------- | ------------------------------------------------------------------ |
| `.tar.gz`        | 115169488 | `50e1a962b7f53bfe50b349c2596d2d99616cb51adef3018f8f9bf7ca7f816fbd` |
| `.artifact.json` | 44324     | `b3f6bc6b4dd39f985773bfa21eef687d51159865afca52e2b8163ef30980428c` |
| `.bytecode.json` | 685887    | `003b0a6bb9f79d6c465fa9107494a229a17360e3c232cd8691002ead58957cfb` |

- resourceId Yes. `python-3.12.16-20261026-darwin-arm64-r2`. Delivery file is as `15/resources/mac-a` Three of these documents and the above-mentioned production logs.

### PY-12

- `tar -tzf <r2>.tar.gz | grep -cE '/tests/|\.opt-[12]\.pyc$'` Output `0`.
- `provenance.bytecode.optimizationLevels` Yes. `[0]`.3242 source files were all compiled and 0 failed.
- `provenance.removedTests` Lists 19 directories with a total of 1,747 files, 24,369,350 bytes: pandas 1 (1,143 files), Numpy 13, matlotlib 1, mpl_toolkits 3, certifi 1 embedded in pip.
- Run check: E2E Python has reached "Establishing Release Complete" through running checks in all four batches.
- PY-01: attempt-04 It's through. All four plugs passed. `bin/pixcode-python` Run, exttx check interpreter is `-r2` Additional Area `overlay/bin/python`, the formula is `C1=5`,`D1=#DIV/0!`, pdf2image with pre-packaged `pdftoppm`(`15/attempt-04/real-document-results/main.json`).attempt-03 The mainstream claims were also adopted, but the subsequent steps in the batch failed.
- Installed pre-assembly `python/` 10,017 entries (9,086 files, 6 links, 925 directories), none `.opt-1.pyc`,`.opt-2.pyc`, site-packages No, not at all. `tests/`(`python-base-before.json`). The file collection and summary of the pre-assembled area has not changed since the 16 packages were imported under the default cache settings and the probe package was installed in the additional area with the pip. `finish.json` It's... `pythonBaseUnchanged: true`). So only 0-level byte codes are compiled without missing the default cache to run.
- PY-12 Yes. macOS Arm64 meets.

### `-r1` and `-r2` Comparison

`-r1` As 09 `09/resources/mac-first-final`,`-r2` For this one. `mac-a`. Number of entries from the archive.

| Item                              | `-r1`       | `-r2`       |
| --------------------------------- | ----------- | ----------- |
| Archive Entry                     | 23,325      | 10,339      |
| of which normal files             | 21,923      | 9,228       |
| of which directory                | 1,393       | 1,102       |
| of which symbol link              | 9           | 9           |
| `.pyc`                            | 14,190      | 3,242       |
| `.opt-1.pyc`,`.opt-2.pyc`         | 9,460       | 0           |
| site-packages `tests/` Next Entry | 6,502       | 0           |
| Archive bytes                     | 173,350,995 | 115,169,488 |
| Bytes installed                   | 544,706,594 | 311,814,470 |

### E2E(real-loopback)

- Enter: Python for this `-r2`, qpdf, Pandoc, popper, LibreOffice and qpdf upgrade resources continue; `PIXCODE_E2E_DOCUMENT_*`,`PIXCODE_E2E_LIBREOFFICE_*` Same as 12. Run scripts `15/scripts/run-e2e.sh`, environmental records `15/logs/attempt-NN.env.txt`. Four times. HEAD `bdafbb09292`, only two changes to this section.

| Batch      | Start Mode                             | run ID                                                  | Result   | Time-consuming with example | Python Unpack ready   | Lose it.                                 |
| ---------- | -------------------------------------- | ------------------------------------------------------- | -------- | --------------------------- | --------------------- | ---------------------------------------- |
| attempt-01 | Agent SessioniTerm2 Medium CLI)        | `desktop-e2e-20261104032449454-p60436-188c8039dd309a10` | **FAIL** | 79.4 seconds                | 51.2 sec (6.4 + 44.8) | Poppler Run Check 10 seconds out of time |
| attempt-02 | User in iTerm2 Direct running in shell | `desktop-e2e-20261104033927821-p19074-ca56561d85646ea6` | **FAIL** | 72.0 sec                    | 47.0 sec (5.3 + 41.7) | Poppler Run Check 10 seconds out of time |
| attempt-03 | User in Terminal.app Runs in shell     | `desktop-e2e-20261104034806849-p52875-cb39f13ed4d63aac` | **FAIL** | 64.7 sec                    | 6.4 sec (5.3 + 1.1)   | python-on Reopening dialogue masked      |
| attempt-04 | User in Terminal.app Runs in shell     | `desktop-e2e-20261104035907600-p4613-48f7f9ab00810c6f`  | **PASS** | 113.9 seconds               | 7.2 sec (6.1 + 1.2)   | —                                        |

- The first complete passage was attempt-04, the record of the first three failures is kept and not written for first adoption.
- attempt-01 Another session is running at startup E2E. Scripts wait until after 03:24 Z, and the two do not run simultaneously. attempt-02 Zero-four, nothing else at startup. E2E.
- attempt-01, attempt-02 The point of failure is the same:
  - Python `-r2` qpdf, Pandoc is ready in order.
  - Runcheck for Poppler `pdftoppm -v` Failed in 10 seconds. `errorKind: runtime`. Poppler has the same resources as 12 and the promissory note has not changed it. The 10-second time limit is derived from the old description of 12, for the following reasons. "attempt-01, 02 of Poppler's Timeout Reasons".
  - Four plugins, switches, upgrades and deletions were not implemented. Original Log As `15/logs/attempt-0{1,2}.log` Twice failed. HOME Retained.
- attempt-03:
  - Five tools are in order by Python, qpdf, Pandoc, Popper, LibreOffice. Python check 1.1 seconds, Popper check 0.1 seconds.
  - Main process passed (see above) PY-01).
  - The next command after closing Python is passed: the plugin interpreter chooses to drop into the system `/Library/Developer/CommandLineTools/usr/bin/python3` Five tools. `installation.json` No change `python-off.json`). It's... PY-02 The first half.
  - Point of failure: Test at 03:50:23.007 click on Python switch. 03:50:23.043 has become closed. 03:50:23.044 Test sent Escape. 03:50:23.784 Test to reopen the dialogue box and click the Help menu by `data-state="open"` It's... `dialog-overlay` Block it. `element click intercepted`).
  - Existing logs and snapshots do not record the dialog state, so it is not certain that Escape has not closed the preloading tool dialogue box or that another dialog has opened. Switches during execution of command as `disabled`(`PreinstalledToolsDialog.tsx` It's... `disabled={pending}`) Escape may not have returned at the time of the order. This point is a lead to be verified, not a conclusion.
  - The logic of this test has not changed since 12. 12th attempt-05{\cHFFFFFF}{\cH00FFFF} All through this section. attempt-04 This paragraph was adopted under the same conditions, so it was an occasional failure and did not recur for reasons not confirmed.
  - Switches, upgrades and deletions were not implemented. Original Log As `15/logs/attempt-03.log` It's a failure. HOME reserved.
- attempt-04 Full pass, cover 12 main scenes:
  - The download order is Python, qpdf, Pandoc, Popperper, LibreOffice, followed by an upgrade of qpdf. Six requests, six completed, and up to one transmission. Python check 1.2 seconds, Popper check 0.1 seconds.
  - Original session: Bash snapshot created before downloading; The same. Agent Process completes the main process, the closing/opening of the five tools and the end-checking of the process(s)`main.json`,`<tool>-off.json`,`<tool>-on.json`,`finish.json` Medium `agentPid` Same.
  - I'll see you on the main process. PY-01. Word and PPT Transferd PNG Checked one by one, Chinese is complete, no missing words or tailors, and attempt-03 It's... PNG Bytes are consistent.
  - Switches: All five tools will be switched on first. PY-02, QP-02, PD-02, PP-05, LO-06). Interprets after closing Python choose to drop into the system `python3`, turn it on and restore it to `-r2` It's... `overlay/bin/python`.
  - Additional area: Pile the probes `overlay/` It's... site-packages(`addon.json` Yes. `overlay-only` The pre-assembly area is unchanged (see above) PY-12).
  - LibreOffice Return and Guidance: Failed pre-assembly down to system LibreOffice and actually run once, not try again after cancellation, temporary configuration directories are cleared and guidance text is given when no tools are available (`fallback-results.json`).
  - Upgrade: App restarted qpdf from `-r1` Raise to `-r2`, running back and forth; Old qpdf Recycles at next App startup (`deletion-evidence.json` It's... `oldQpdfRemovedOnAppRestart: true`).
  - Delete: Five tools deleted by UI, all in state `not-installed`(`five-tools-deleted.png`).
  - End of period: valid both before and after the application of the signature; The user default LibreOffice configuration has not changed (`finish.json`).
  - A total of 3 processes started independently by App (%1)PID 10886, 18098, 19139), corresponding to two real restarts. Three exit records. SIGKILL, same as 12 records, not written as normal exit.
  - Original Log As `15/logs/attempt-04.log`, the list of evidence is `15/attempt-04/`. Adopted instalment not to be retained HOME.
- Python's time to start unpacking to ready:
  - `-r1`(12 approvals) attempt-05 12.6-19.9 seconds, of which 11.5-18.0 seconds. 12 The total batch was 11.5-18.2 seconds.
  - `-r2`(Postnotes) Terminal.app Down attempt-03 04: 6.4-7.2 seconds, of which 5.3-6.1 seconds. Four batches of this note are unpacked in 5.3 to 6.4 seconds.
  - iTerm2 Down attempt-01 And the first time, the slow path (see the next item) is taken, and the Python check takes 41.7 to 44.8 seconds, without the comparison. These two, Python. `-r2` All are within 180 seconds to pass the check.
- attempt-01, 02 for Poppler 's timeout:
  - Time limits are derived from the old description. Step 5 of the promissory note requires that the remaining four resources be maintained in the list of 12,12. `11/resources/mac-r2-first` Run check. `timeoutMs` It's 10000. `6efaff26adc` The time limit for running a Poppler check has been changed to 60 seconds, same archive (SHA-256 `9e30c3c8…`) The description generated by the new rule is `timeouts-20261030/poppler`,`timeoutMs` For 60000. So these two failures came from acceptance input, not from the current product time frame.
  - The first check is slow, depending on the start E2E The terminal program is not authorized in the system to set up the Privacy and Security Developer Tool. The same Poppler archive for the first time since the unpacking to the new directory `pdftoppm -v`(Scripts) `15/scripts/time-poppler-first-run.sh`):

    | Measurement                              | Starter                             | Developer Tool Authorization                        | First time `pdftoppm -v`   |
    | ---------------------------------------- | ----------------------------------- | --------------------------------------------------- | -------------------------- |
    | `diagnostic-poppler-tar{,-2}.txt`        | Agent SessioniTerm2)                | None                                                | 21.8 seconds, 18.0 seconds |
    | `diagnostic-poppler-tar-3.txt`           | Agent SessioniTerm2, not restarted) | I've been authorized to do so. iTerm2 Not restarted | 19.6 sec                   |
    | `poppler-first-run-terminal-01.txt`      | Terminal.app                        | Yes.                                                | 0.137 seconds              |
    | `poppler-first-run-iterm-restart-01.txt` | iTerm2(Renewed after authorization) | Yes.                                                | 0.113 seconds              |

  - Four. E2E The batch is consistent with this: iTerm2 Unauthorized attempt-01 Python check in 02 41.7 - 44.8 seconds, Popper more than 10 seconds; Terminal.app It's authorized. attempt-03, the Python check takes 1.1 to 1.2 seconds, the Popper uses 0.1 seconds.
  - iTerm2 Not to restart after authorization, but still slowly; We can't afford to lose the power. So the authorization is. iTerm2 \_Other Organiser There is no separate measurement of "re-starting only, not authorizing". Terminal.app There's always authorization, all measurements fast. The determination is decisive. Mechanisms within the system were not reconciled.
  - After authorization and resumption, the chain of the process continues to pass. `iTermServer-3.7.2`(Not in place) iTerm.app In the bag, check fast. So, uh... iTermServer This does not affect the entry into force of the authorization.
  - `com.apple.provenance` Not determining: iterm-restart-01 Unpacked. `pdftoppm` with this attribute, for the first time still 0.113 seconds; terminal-01 Not with, too. Terminal.app The documents that are written are sometimes accompanied, sometimes not. attempt-03 It's... `.env.txt` Take... attempt-04 ) for reasons not checked. The previous assumption that "the first time the file was slow" was not valid.
  - This workstree's Electron carries this property, which is different from the 12 recorded Electron. attempt-03 And so, 04, with the same Electron is fast, so it's not the determining factor.
  - 12 The same condition may be that the App failed when the App was pulled up by ChromeDriver and passed after the independent start (app is responsible for the process). No validation.
  - Impact on users: Users opened from Finder or Dock PixCode , usually takes a slow path. The time-consuming slow path has been written in one step of the running check of the generic specification, which is covered by the current time frame (Python 180 seconds, Popper 60 seconds). attempt-01 Python. `-r2` It's a slow path to pass the check. Adopted attempt-04 It's going fast.
  - The promissory note did not remove the attributes and did not ease the time limit for inspection.

- Uncertified: macOS 13/15 The real machine was first run (PY-10); Python-specific upgrades PY-07, the promissory note is upgraded with the same qpdf as 12. Candidatures maintained `manual-review/pending`.

## Blocked by

None. Resources entering the official catalog still press [14](14-release-cdn-and-catalog.md) Deal.

## Comments

- 2026-11-04: Users review and pass specifications. macOS Arm64 re-production and acceptance together; This note is not signed.
- 2026-11-04: The user decided to remove the acceptance of "recording the cumulative time of scanning in the Defender log", and the time-consuming comparison of the unpackage is sufficient to indicate the effect.
- 2026-11-04: Receiving and inspection completed, tickets closed. Another 11 found. darwin-arm64 Poppler's final description is still the old description of the 10-second time limit, already [11](11-poppler-resource.md) The Comments are changed to a new description of 60 seconds, which is not a change in the promissory note.
- If you want to sign the Windows resource later, you change the archive and... resourceId.(b) Promissory notes before the signature programme is determined; The two things can be merged into a single re-production and acceptance, which is decided by the user.
