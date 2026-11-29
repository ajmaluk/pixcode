# 16 - Windows Resource Signature: Python, qpdf, Popper

Status: needs-info

## Parent

[Preloading tool](../../preinstalled-tools/README.md). The rules are set out in the generic specifications. [Windows Signature](../../preinstalled-tools/README.md#windows-signature)and [Python](../../preinstalled-tools/python.md#windows-signature),[qpdf](../../preinstalled-tools/qpdf.md),[Poppler](../../preinstalled-tools/poppler.md),[Pandoc](../../preinstalled-tools/pandoc.md),[LibreOffice](../../preinstalled-tools/libreoffice.md#preloading-tool-libreoffice) The respective Windows signature instructions.

## Background

Smart application control for Windows 11SAC In mandatory mode, intercepts exe, dll and pyd without a credible signature or cloudy credibility. Newly installed Windows 11 may be in SAC Assessment model or mandatory model. Most of the pre-assessed PE files are from python-build-standalone PyPI and conda-forge No signatures.

2026-11-04 Reconciliation of current Windows x64 resources:

| Resources                              | PE File | \_Other Organiser | No signature. | Signature of promissory note |
| -------------------------------------- | ------- | ----------------- | ------------- | ---------------------------- |
| `python-3.12.16-20261026-win32-x64-r2` | 163     | 10                | 153           | 147                          |
| `poppler-26.10.0-win32-x64-r1`         | 39      | 6                 | 33            | 33                           |
| `qpdf-12.4.2-win32-x64-r1`             | 12      | 6                 | 6             | 6                            |
| `pandoc-3.13-win32-x64-r1`             | 1       | 1                 | 0             | 0                            |
| LibreOffice win32-x64                  | 231     | 216               | 15            | 0                            |

- Python's six less signed are pip's starter templates, see Python specifications.
- LibreOffice does not load documents without signing them. The user decided LibreOffice not to sign.

App's Windows signature is already running in CI, and the promissory note returns it:

- `scripts/sign-windows.ps1`: Call vsigntool and SafeNet token, sign one file at a time. Includes retrying within the same rule, single timeout, time stamping service retreats, and process end tree when stuck.
- `packages/desktop/scripts/sign-windows-hook.cjs`: Just put `MZ` Sends the initial file to the signature tool.
- `packages/desktop/electron-builder.config.js` Medium `assertSignedWindowsResourceExecutable`: used `Get-AuthenticodeSignature` Verify Status As `Valid`, the signature certificate fingerprint is consistent with the App master program.
- Windows Packing job running on tape `windows` , set up `PIXCODE_ENABLE_WINDOWS_SIGN=1`and `VSIGNTOOL_RETRY_COUNT`,`VSIGNTOOL_RETRY_DELAY_SECONDS`,`VSIGNTOOL_ATTEMPT_TIMEOUT_SECONDS`. Signing certificate only on this runner.

## What to build

- **Recide field** `windowsSigning`:
  - Value as `pixcode` or `none`.`none` It must be written. `reason`.
  - `pixcode` I can bring it. `exclude`, each writing precise path and cause.
  - Windows review failed when this field was missing.
- **Recide change**
  - Python win32-x64 and win32-arm64 Use it. `pixcode`,`exclude` Lists the six starter templates of the pip.
  - qpdf win32-x64, win32-arm64 and Poppler win32-x64♪ With ♪ `pixcode`.
  - Pandoc win32-x64 And LibreOffice's two Windows access `none`.
- ** Converter check**: Windows resources `rewrite` Could not close temporary folder:%s The other behaviour of the converter remained unchanged, with the output being unsigned intermediate filing.
- ** Signature order**: placed `scripts/preinstalled-tools/common/`, only runs on Windows.
  - Input: Intermediate archive and intermediate resource description.
  - Step: Unopen the archive; Select the document to sign by specification, call-by-show `scripts/sign-windows.ps1`; Complete all verifications in specifications; Repackaging with archive functions on the public level; Write final resource description and `provenance.windowsSigning`.
  - Select the file, check the sum and compare "after removing the signature" in a testable function. The signature program may be replaced for use in engineering tests.
- ** Issued orders**: `windowsSigning` Yes. `pixcode` Resources, no. `provenance.windowsSigning` When refused.
- **CI job**: add manual-activated job, for example `sign:preinstalled-tools:windows`.
  - Runs on Windows Signature Runner, signing environment variables are the same as Windows Packs job.
  - Enter one or more intermediate files, output final archiving and resource description, as job description.
  - You can't pack a job with Windows. `resource_group` Line up.
  - Add a new CI script `opensource/export.config.json` The exclude.
- **resourceId**:
  - For initial release, the signature copy should follow the current number: Python win32-x64 `-r2`, qpdf win32-x64 `-r1`, Poppler win32-x64 `-r1`. The unsigned version was never uploaded and the "posted without modification" of the specification was not affected (the user decision 2026-11-04).
  - Once the signature version is uploaded, any changes in content will be replaced by specifications. `resourceId`.
  - macOS And Linux resources remain unchanged.

## Acceptance criteria

- [ ] Users review the specifications and promissory notes.
- [ ] Project tests are completed, failed, implemented and passed:
  - Missing `windowsSigning`;`exclude` Points to non-existent, non-PE documents or signed documents; `rewrite` Points to the PE file.
  - Select files only `MZ` and signature status; The signed file and the non-PE file are not sent to the signature application.
  - The signature program failed; Not after signing. `Valid` or without a time stamp; Two fingerprints of certificates from the same resource; The signed document is different from the original document when the signature is removed; Other documents have been modified.
  - Issue order denied without signature record `pixcode` Resources.
  - No real certificate is required to test the self-signed certificate or double-signed program.
- [ ] CI Signature Job for Python, qpdf, Popper win32-x64 The intermediate archives are run once each and all are verified. Record the number of signed documents, the total time spent and the average time spent on a single file per resource.
- [x] The certificate fingerprints of the signed document are consistent with the fingerprints of the main program in the current App installation package. (2026-11-04 manual signature version, see Comments)
- [ ] The intermediate archive is produced twice as originally done, by the same bytes.
- [x] With the three resources after signing plus the existing resources of Pandoc and LibreOffice [13](13-other-platform-verification.md) Level 4 rerun. real-loopback, the results are adopted. (2026-11-04 manual signature version, see Comments)
- [ ] It's opening. SAC On the mandatory Windows 11 x 64 virtual machine:
  - Five tools can be downloaded, installed and run through;
  - The four document plugins ran once each and were successful;
  - In the CodeIntegrity event log, no interceptions were recorded under the pre-filled directory. LibreOffice was also included as proof that it did not have a signed document that it would not indeed be loaded.
- [ ] Yes. [01](01-license-review.md) in which we use our own certificates to give to a third party (including GPL and the signature does not change the content of the procedure.
- [ ] Synchronizes the specifications of the tools resourceId And volume numbers.

## To be confirmed

1. ** Where is the intermediate archive?**: Where does the signature runner get the intermediate archive? For example, Windows Runner's shared directory, Intranet file server, or by an artifact of the previous job.
2. ~ **qpdf number** ~: Decision has been taken to use the current number for the first release, see what to build.
3. **Signature rules and certificates**:
   - Timetamp Back Rule `pixcode` And the master rule. `zcodedigicert` Is it the same certificate? If not, by specification, two fingerprints from the same resource would fail.
   - `sign-windows.ps1` Default `-m 3` What type of signature? Is it? SHA-1 Add SHA-256 Double?
4. **SAC Virtual machine**: where to start SAC - Forced patterns of cleanness 11? SAC It can only be opened on a completely new installed system.

## Blocked by

- No code dependent. CI Job relies online on items 1 and 3 "to be confirmed"; SAC Receiving and inspection relies on item 4.

## Comments

- 2026-11-04: Users decide LibreOffice not to sign. The specifications and promissory notes are submitted to the user for review before they are realized.
- 2026-11-04: No CI job for development, user decides to sign manually directly on Windows signature runner:
  - Sign by the same way as App Installer: Call by File `scripts/sign-windows.ps1`.(a) By promissory note: Python 147, qpdf 6 and Popper 33 for 186; The 6 starter templates of the pip are not signed.
  - All 186 files were signed successfully, using 15.8 minutes and 3.7 seconds in single files. All Status As `Valid`, with a time stamp, only one certificate fingerprint, consistent with the App master program; The time-tamp back rule was not triggered.
  - After removing the signature, 186 files are identical to the original bytes. Repackage with a public layer archive function, with the entry name and permissions unchanged, except for the signed file changes.
  - Signature Version 4 Layer real-loopback Adopted (14th).
- 2026-11-04: Open on one SAC(State 1) Windows 11 test: all signature versions are functional. However, neither the original version nor the newly compiled non-signed control procedures were stopped, so it was not possible to prove whether the signature was necessary. The user decided not to trace it and to publish it as a signed version.
- 2026-11-05: Windows x 64 resources (signed Python, qpdf, Popper, and Pandoc, LibreOffice) have been uploaded to the Intranet test server and tested on two computers with a test branch package. The installation of Poppler on another computer is not related to the signature. See step 7 of the specification "Asset Services".
