# 10 — Other Platform Resource Package outputs (structure check)

Status: in-progress

## Parent

[01 - Desktop document tool preloading: LibreOffice](01-libreoffice-preinstall.md)

## What to build

Extension of the 09 conversion tool to produce resource packages and inventory entries for the remaining five objectives for subsequent manual or stand-alone missions to be operationally validated. The promissory notes are only structured and do not operate on the target platform (spec decision 15).

- macOS x64: Same as arm64, removed from dmg `.app`.
- Windows x64, arm64: From official MSI , which will provide the VC++ running library with the package and record the source and permission of the running library in the resource package.
- Linux x64, arm64: Deleting the program catalogue from the official deb package.
- All packages are added to the Chinese package fonts, permission instructions and official source access, and the list entry is exported.

## Acceptance criteria

- [ ] The five resource packages can be duplicated by tools and validated on-time by the 02 compact.
- [ ] (a) Structural check is passed: the necessary documentation is complete; Windows packages contain VC++ running libraries; Archive format, size and SHA-256 Recorded.
- [ ] Each package is not certified as " not running validation on the target platform ", written in the inventory description and in the inspection form12.

## Blocked by

- [09 — Official package conversion tool and macOS arm64 resource kit](09-converter-tool-and-macos-arm64-package.md)

## Authentication

On this plane. macOS Arm64 completed, not running on target platform.

- Re-entry test first completed, then modified: coverage MSI Unpacking, deb unpacking, running library complete, required files and list fields. Run with `pnpm test:engineering <document>`.
- On-site check and structural check of each of the five products, and record the results.
- The promissory note is not blocked. See 12 for actual running validation.

## Comments

### 2026-10-28 – Local tools completed, real resource package captured

- Keep the check. `in-progress`, no new committee. ♪ With what's already in place `23cd234c639` (a) The basis of the tool to be submitted for final baseline 09; 09 Share prefixed to independently submitted `f7dbeb5c2de`,`037bf23dc61`.
- Local conversion path completed: macOS x64 Full application of duplicate signature and private font view; Windows Press PE to structure from MSI Merge module selection original VC++ DLL♪ And form ♪ app-local Operate the library and keep its sources, actual summaries and licences; Linux by libarchive only extracts deb data, does not run installation scripts and checks ELF64 and GNU version-needs The glibc 2.28 ceiling. The procedures for other platforms were not implemented.
- Update spec 01 before it is achieved: clearly define the limited input, structural check and the receiving and inspection boundary to supplement the operating library; All generation descriptions maintained `runtime: not-run`.12 Increase only input stocks and non-operational status, remaining `ready-for-human`, did not perform its validation mission.
- (b) Recovering two repertoireable defects of the 09 source download: the response exceeding the byte of the formula aborted before writing disks, avoiding unlimited response to the full disk; The simultaneous download to uncovered atom source cache release must be consistent with the current formulation. The return of the works was preceded by a failure to observe and validate the repairs; No general download queues added.
- Final inspection passed: Root `pnpm typecheck`,`pnpm lint`(172 items already warning, 0 error)`pnpm architecture:check --changed`(0 violation); Production tools stand-alone Lint 0 warning, 0 error; Changes in format, diff and competitive word checks passed. Unmodified CLI Source, Do Not Repeat CLI Full-scale check. Open-source alarms have only been struck with a coverpage document and a package script, and the internal production directory has been excluded as a whole.
- Project kit validation: 24 passed. The conversion branch that covers the five targets, GNU ar/deb Data extraction, origin and error PE/ELF Structure, normal/delayed VC++ import, run library missing/licence missing, supplementary resources not able to cover original files, relative links, glibc caps, same for duplicate archive, download limit and co-entry protection. GPG, MSI, DMG External orders use controlled boundaries; This cannot be the basis for declaring a genuine signature or the actual platform operational success.
- Official input: the remaining five 26.8.1 installation packages and signature documents have been downloaded; Actual size of installation package and SHA-256 Consistent with official metadata, fixed formulations retain these values. Five real conversions. `spawn gpg ENOENT` Stopped, the official installation package was not mounted or extracted; The size of the archive and the summary are not yet ready for delivery after conversion.
- Blockage: GnuPG installation permit pending confirmation; Windows. `msiextract` Nor has it been installed and has it been authorized to do so. Not implemented real GPG Validation, 5 official resource packages output/repeat comparison, authenticity PE/ELF/Run library/glibc structural check and any target platform run. No MR is sent or created, and no desktop is run E2E.
- The evidence is stored in a local coordination directory: `10-downloaded-inputs.json`,`10-real-attempts.json`,`10-local-tests-final.log` With all the red/green returns logs. Complete 09+10 to be submitted for patches to be saved and reserved for work areas to be verified as necessary; Unfinished items are not written as adopted.

### 2026-10-28 – Real conversion and fixed packages

- 6 26.8.1 Official inputs are actual GPG Check. macOS x64 The signature and link have been authentically produced and checked, the target program is not running. Windows real msiextract spent approximately 141 seconds, exceeding the original generic limit of two minutes; The 10-minute ceiling for independence with a return of red and green has been introduced, and time lapses remain a failure.
- MSI Different structures CRT The same target file name is covered. Now use File/Media 's only ID to read the same signed CAB, comply with the specifics of Component ARM64 Conditions, check actual PE; Do not guess structure by directory name. macOS The libarchive option created an error byte and changed to gcab after independent cross-checking to keep the normal/delayed import, structure, licence and integrity doorbarchive.
- 26.8.1 Both Linux packages require GLIBC 2.34, Independence GNU version-needs, specific ELF, offset and original bytes confirm the results of the production resolution. Only official 25.8.7: x64 with border probes ELF (b) Up to 2.28, so that the fixed x 64 formulation is changed to 25.8.7; The arm64 entrance and Python still need 2.34 to stop the historical search and keep the blockage.
- Keep the check. in-progress Linux arm64 has no compliance product and cannot close the whole vote with other target outputs. (a) The final product and the duplicate inventory are attached to this evidence round; All non-resident targets are operational. not-run,12 Hold ready-for-human.

The output of this round is archived as follows, without any published, unrun target program. (b) Depacking of real services, required documentation and identification clearance; Windows is also passing through the entrance/CRT Structure, import dependency, source and license check, Linux x 64 highest GLIBC It's 2.28.

| Objective     | Version | Archive bytes | SHA-256                                                            |
| ------------- | ------- | ------------: | ------------------------------------------------------------------ |
| macOS x64     | 26.8.1  |     340090151 | `bf7c54ed22e7d76d4c32c039f0b4e96878c7f87ae6e3bb91058aa545738cc44a` |
| Windows x64   | 26.8.1  |     553961488 | `82b7bf46f7f4e6398848ee515d1fcb5d86036a8d442acda6357bb5141883f373` |
| Windows arm64 | 26.8.1  |     542125206 | `8b8217936bf9435ed5f82dbb13f678b0ec72f7381ea8491ef5244fe40e792036` |
| Linux x64     | 25.8.7  |     362040180 | `66a55af5fc0e1ccb4515e75c69cbfee1fa005791ffdf3ae9214dedf0fbf06e74` |

- 4 and 09 above macOS Two complete production conversions were completed for the arm64 packages; Archive SHA-256 Same as the byte description. All packages are unpacked through real service, required documents and identification checks; Non-in-house target procedures were not implemented.
- Final production works 31/31, root typecheck, Lint (172 items have been warning, 0 error), artchitecure (0 integration), format and diff check passed. The open-source word check did not find out, and only two of the exported reminders were available. No new Child group, Incremental Hand-over Unified Submission; Not sent or published.

### 2026-10-28 — Final submission record

- Validation tools and four other objectives have been submitted: `8d5b8529d7d9b42db91fedb561f6a330ca54810d`; Not the whole vote is done. macOS x64, Windows x64/arm64, Linux x 64 complete packages of four identical conversions, and the structure and service unpackation/identity check passed; Linux arm64 still suffering GLIBC 2.28 The threshold is blocked. All off-site platforms are not operational yet, Status maintains in-progress.

### 2026-10-28 – 26.2.x Linux candidate check

- Official 262.6 Linux x 64 and arm64 install packages are all fixed fingerprints GPG Verify, actually hand over to existing conversion tool for reading ELF; Both of them. GLIBC 2.34 In excess of 2.28, downstream production was contractually refused.
- 26.2.x The Linux compatibility threshold has not been lifted. (a) The existing formula of 25.8.7 is retained as x 64; Arm64 still has no compliance products. This round did not run Linux LibreOffice and did not lower the threshold.

### 2026-10-29 – New votes to take over

- The remaining work was taken over by new tickets that were universalized by pre-packaging tools: re-outputs in accordance with the new packing rule [07](../preinstalled-tools/07-packaging-common-and-libreoffice.md) Responsible; The output and validation of Linux arm64 and other platforms by [13](../preinstalled-tools/13-other-platform-verification.md) Responsible. The status of the promissory notes remains the same.
