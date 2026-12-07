# 09 — Official package conversion tool and macOS arm64 resource kit

Status: done

## Parent

[01 - Desktop document tool preloading: LibreOffice](01-libreoffice-preinstall.md)

## What to build

(a) To develop an engineering tool to convert the LibreOffice official installation package into a resource package in compliance with the 02 contract; Output first and fully validated on-board macOS Arm64 resource kit.

> 2026-12-05 correction: archive-internal identities keep the legacy `zcode-tool-resource.json` name (the published, hash-pinned archives contain it; renaming broke extraction). Current contract: [preinstalled-tools README](../../preinstalled-tools/README.md).

- Tool flow (spec "Resource production, distribution and in-house installation"): download or read the official package of the specified version GPG Signing from dmg `.app` • Add Chinese-based fonts (in this LibreOffice's own font directory), license instructions and official source acquisition methods into a single archive output list entry (size, size)SHA-256, entry, required documents, running checks)
- No self-authorization, no changes to the official binary system. The tool should be structured to facilitate the addition of other platforms.
- Select the Chinese-language font to be packed, with at least one lineless liner and one liner, and confirm that the font permit is distributed with the package.
- Adds an additional internally published script to the Export Exclusion List by the open source constraint.

## Acceptance criteria

- [x] The tool duplicates the same official package and produces the same archive and inventory entries.
- [x] The resource package is verified by running time of the 02 contract; An official package whose signature did not match was rejected.
- [x] The system windows, such as Gatekeeper, are not present when the current non-administer user directory is depressible; `.app` . The signature is valid, the symbol link is complete and the executing permissions are complete.
- [x] Do it with a stand-alone configuration. Word, PPT Turn. PDF: The document specifies the Chinese font to use the system font when it exists in the system, and the Chinese font to be packaged when it does not exist, with no missing box.
- [x] Font name, source and license, and the license description for LibreOffice are recorded in the resource pack and spec 01.

## Blocked by

- [02 — Installation contract and Agent Environmental injection](02-install-contract-and-agent-env.md)

## Authentication

All on board. macOS Arm64 is done.

- Re-entry tests for re-engineering before conversion. Test coverage: Signature check, required documents, symbol link and permission retention, list fields, and output repeatable. Run with `pnpm test:engineering <document>`.
- Real Run: In this temporary directory, depress the resource package as a normal user, run with a stand-alone configuration Word, PPT The conversion of the Chinese sample to preserve the product amplification as visual evidence.
- `codesign` Verify `.app` Signature; At first run, it was confirmed that there was no system bullet window.
- Run `node opensource/tools/mr-reminder.mjs` Checks the open source export alarm.

## Comments

### 2026-10-28 — Regressive constraints of key verifications

- Project re-entry has to be checked GPG and the order of the parameters of the keyring, fixed public key import and " signing file, install package "; The signature command cannot be generated in archive if it fails.
- macOS (a) Strict codesignal verification must be performed before and after copying and access structures must be read with the true parameters of the libo; Publication is refused at any time when a signature fails or when the structure is not in line.
- Verify these returns with isolated copy variants to refuse to delete signature checking, switch GPG Enter, damage the accomplishment of the lipo parameters; This is not a substitute for genuine official certification.

### 2026-10-28 — shared pre-contract delivery

- First update spec 01: Conversion output does not include URL (b) Strict metadata; Submitted by the publisher URL Then create a complete running time list to avoid forging undeployed items CDN Address.
- Archive identity file as `zcode-tool-resource.json`, share strict scheme with 03; Tools, resource versions, systems and architecture must be matched before running.
- This phase will only deliver shared schema, release adapters and re-entry projects, and does not mean that the official resource pack has passed GPG, signature, Gatekeeper or document effects acceptance.
- Root typecheck, Lint (172 items already waring, 0 error, achectecture (0 description) and release of project test 2/2 passed; Freezing of access to installation.
- Official macOS Arm64 26.8.1 Installation packages and two fixed versions of Chinese fonts have been downloaded and the actual summary recorded; The installation of the package summary is in line with the officially published values. GPG Licences for the installation of software have yet to be confirmed and therefore no official procedures have been implemented.

### 2026-10-28 — Essential for archival identity

- The shared product and the running time list are now mandatory. `zcode-tool-resource.json` Make it a requirement to prevent only the entry and the identity documents from being missed when the reuse is activated.
- Roots and CLI typecheck/lint• Adoption of the structural inspection; Issuance of engineering tests 2/2, affected CLI Installation contract with Bash Rapid Test 16/16 passed. New task tree first constructed CLI Rerun after relying CLI Testing; Initial Missing `@pixcode/contracts` Environmental errors in construction products are ruled out.
- Original shared contract submitted as `f7dbeb5c2de`; This supplement does not represent the completion of the real resource acceptance.

### 2026-10-28 – Locally achieved, real resource validation blocked

- Shared pre-contracts submitted: `f7dbeb5c2de`,`037bf23dc61`. Converter, formulation, current archive, publication CLI Retain the work with the additional work as unsubmitted; The promissory note continues. `in-progress`.
- Locally achieved by "Summary and GPG ♪ Read only ♪ DMG • Original signature/structure/required file independent font resource view certainty archive unpublished description 'executed. No sign-off, no forgery. CDN The address does not cover the existing product.
- Implemented: root typecheck, Lint (already warning, zero error), achitecure (0 integration), freeze relying on installation, change format and diff inspection; Production/publication of engineering tests 9/9. Scripts stand alone for 0 warning, 0 error. Share-sharing contracts to supplement CLI typecheck/lint 16/16 with installation contract/Bash snapshot test passed.
- Project tests use controlled command boundaries and small files to verify error fingerprints/mistakes, long relative links and enforceable privileges, duplicate files, non-coverage of existing products and visible features URL Published. They don't prove it. GPG Or the official process can be run.
- Actual input: Official downloaded macOS arm64 26.8.1 DMG(298845477 bytes), SHA-256 `ca074e0b13571efb30a31fc531c5f95e997030637325e5d5de92d67aefdf0dfc`), corresponding signatures, public keys and two fixed versions of fonts and licences. (a) The formulation retains the summary of the actual source document; A summary of the archive is not available for delivery after conversion.
- The real creation command is in `spawn gpg ENOENT` Stopped, official procedures have not yet been mounted or executed; Authorization for software installation remains to be confirmed. No GnuPG, LibreOffice or other system software has been installed.
- Unverified: True signature and wrong signature rejected, official package duplicate output, authentic `.app` Signature and Gatekeeper, Word/PPT Convert, Chinese font replacement, actual non-administrator running. with Chinese and spaces DOCX/PPTX Enter, but not generated or checked PDF, does not declare visual acceptance pass.
- Local evidence to coordinate the catalog `09-*` Log and `evidence-ticket09` (a) Preservation; No desktops added or run E2E. Open-source alarms only have an active Coverage document hit item, adding an in-house script to the export exclusion.

### 2026-10-28 — macOS Arm64 Real resources and acceptance

- Six, 26.8.1 official entries have been made to secure complete fingerprints. GPG; Native GPG Both the wrong signature and the wrong fingerprinting were rejected. First conversion of production macOS Temporary path beyond GPG Socket limit; Independent keyring is moved to temporary root, the project is green and the real conversion is passed, and no signature has been skipped.
- macOS Arm64 archive is 330995379 bytes, SHA-256 `ee7e0a35855da07aa759fb5d587b84de1856d3de977b40b7173d783580b3db5c`. The two complete production conversion files are consistent with the bytes of the artifact description; Original `.app` The signature, relative link within the package, privileges, actual service unpacking and required documents/identity checks are passed.
- The normal user Chinese space path is actually running 26.8.1.1. Word／PPT, system fonts and package fonts, formulae and GUI and sent evidence to 07; Gatekeeper returns accepted/ Notarized Devloper ID without blocking the bullet window. The pre- and post-call signature is valid and the copy of this task test, as modified in the diagnosis, has been restored.
- The font is still fixed CJK SC and Noto Serif CJK SC, complete. OFL, LibreOffice licence and source kept. Resource description maintained unpubliced, CDN By the publisher.
- Linux x 64's alternative to compliance 25.8.7, based only on GLIBC 2.28 Structural evidence, without change in promissory notes macOS version or minimum version of the system. Final commit and main integration check to be recorded in the integration phase.

### 2026-10-28 – Final local acceptance and acceptance

- macOS Reproduction of arm64, actual service unpacking/identity check, common user running, Word/PPT The Chinese font and signature acceptance has been completed, and Status is done. The archive is still unpubliced; Real. CDN Deployment to 11. 09/10 Tool Modules are cross-referenced, submitted jointly with the main grouping, and do not remove documents that cannot be independently run by ballot number.

### 2026-10-28 — Final submission record

- Final integration `8d5b8529d7d9b42db91fedb561f6a330ca54810d`, contains an interdependent 09/10 converter and platform module. Final production and related engineering inspections 87/87 passed (31 of which were produced); root typecheck, Lint, achitecure, format and diff check passed. Other Platforms Operating & CDN Not counted as receipt and inspection of promissory notes.

### 2026-10-28 – 26.2.x Candidates

- Validation of official 26.2.6 as per confirmed decision. macOS The actual procedure is 26.2.6.3, `LSMinimumSystemVersion` 11.0.0; Fixed fingerprint GPG, the original signature, the converted codesign and the Gatekeeper are all approved.
- Actual macros, formula caches (SUM= 5, error scan (#)DIV/0, the missing font replacement of the package is compatible with the existing headless system program. The return of the PingFang system is not stable: once PDF (a) The order of the text is different from that expected; 26.2.6 Use in independent vs. input STSongti-TC 26.8.1 Retain PingFangSC. Pages in Chinese are visible, but do not meet the acceptance requirements for font retention in the specified system; It was not claimed to be the cause of the confirmed third party.
- This round is under control. macOS 26.8.1 Resources. 26.2.6 Still available as a user system version, the real App has validated the pre-use system 26.2.6.3 to 26.8.1 when the managed session is ready.
- Candidates are used for local acceptance only, not published CDN:`libreoffice-26.2.6-darwin-arm64-r1` size `329112912` bytes, SHA-256 `a339b89bf00e7656240fe24d0720c46e96a40d2d0c4b1df742ff4f568daa6a5a`. The real running evidence is marked as `libreoffice-followup-20261028`; No changes were made to the existing resource identity or system verification.
