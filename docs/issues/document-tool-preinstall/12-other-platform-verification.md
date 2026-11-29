# 12 - Validation of operation of other platforms (manual or follow-up tasks)

Status: ready-for-human

2026-10-28 Current round of inventories: promissory notes still outstanding. macOS/Windows candidate 26.8.1; Linux x64 fixed to signed and full ELF Highest GLIBC Official 25.8.7. 26.8.1 for Linux arm64 and candidate 25.8.7 GLIBC 2.34, No products of compliance. Programs, shared libraries, all non-random targets GUI, formulae, fonts, and original PowerShell are still not running; Structural evidence is not a running acceptance. The limit on the attribution of the subtree after the first exit of the Windows launcher remains unresolved.

## Parent

[01 - Desktop document tool preloading: LibreOffice](01-libreoffice-preinstall.md)

## What to build

On the remaining five target platforms, 10 output resource packages and 11 complete processes have been validated on this machine. Do not do this at the development stage (spec decision 15); This is then done manually or on a separate mission. After all is passed, spec 01 will be marked as complete.

Priorities for the inspection of the platforms:

| Objective     | Focus                                                                                                                                    | Available Environments                                                                        |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| macOS x64     | No Gatekeeper bullet windows; Signature, Symbolic Link Complete                                                                          | MR Preview Virtual Machine macOS x64)                                                         |
| Windows x64   | Non-administer accounts are operational; VC++ Operating library is effective; Chinese username, space path and long path                 | MR Preview Virtual Machine (Windows); Windows of the CI E2E Operations                        |
| Windows arm64 | Same Windows x64                                                                                                                         | Windows ARM Device or Windows 11 ARM Virtual machine                                          |
| Linux x64     | (a) System-sharing library dependency; glibc does not require more than 2.28; Replace with a package font when Chinese fonts are missing | MR Preview Virtual Machine (Linux)                                                            |
| Linux arm64   | Same Linux x64                                                                                                                           | Resource package level available on-line Docker; The entire desktop link requires arm64 real. |

## Acceptance criteria

- [ ] Every goal is complete. LOP-19 20:15 Start in non-administrator user directory, finish Word, PPT Convert and Excel recalculate, correct in Chinese.
- [ ] Each target completes the backstage preparation of the desktop App and continues with the original session. LOP-01,16); The objectives that cannot be achieved identify the causes and residual risks.
- [ ] The evidence records the App version, the resource version and the system and architecture.
- [ ] After the adoption of all the objectives, the status of spec 01 was changed to doe and updated in the Issue index.

## Blocked by

- [10 — Other Platform Resource Package outputs](10-other-platform-packages.md)
- [11 — Access to real resources and full-link inspection and inspection](11-real-resources-and-local-full-chain.md)

## Authentication

- Before using the MR preview virtual machine, you need to push the code and create the MR and then type the preview label. Send and create MR by user-initiated.
- In the absence of an environment for a platform, the platform is marked as a blockage and the platform is not declared complete.

## 10 Production status provided (2026-10-28)

This table represents the inventory of resources received and received manually, not the result of operations. All delivered targets check input sizes, SHA-256 And fix prints. GPG 2 complete production conversions completed; The two files are identical to the description of the article. For a factual summary, see [10](10-other-platform-packages.md).

| Objective     | Version/formula suffix | Real production and structural checks                                                                    | Target Run |
| ------------- | ---------------------- | -------------------------------------------------------------------------------------------------------- | ---------- |
| macOS x64     | 26.8.1 / `darwin-x64`  | (a) The package is delivered; Signing, links, service unpacking and identity pass                        | Not Run    |
| Windows x64   | 26.8.1 / `win32-x64`   | (a) The package is delivered; Original CAB, component conditions, PE/CRT Passage of permits and services | Not Run    |
| Windows arm64 | 26.8.1 / `win32-arm64` | (a) The package is delivered; Original CAB, component conditions, PE/CRT Passage of permits and services | Not Run    |
| Linux x64     | 25.8.7 / `linux-x64`   | (a) The package is delivered; Full ELF Highest GLIBC 2.28, service unpackage and identity pass           | Not Run    |
| Linux arm64   | 26.8.1 / `linux-arm64` | No compliance package; 26.8.1 With candidates from the community 25.8.7 GLIBC 2.34                       | Not Run    |

Formula in `scripts/libreoffice/recipes/libreoffice-<Version>-<suffix>.json`. Linux arm64 only retains the rejection of input known; No threshold is lowered or self-produced. This time no 12 platform operational tasks have been performed.

## Review and addition: Windows subprocesse attribution design to be completed

- The call on Windows for the "starter first exits and the future generations process remains operational" has not yet been fully resolved. Existing `taskkill /T` Reliance Roots PID It's still here. We can't take this one. macOS POSIX The process group returns by extrapolating that Windows already has the same end-of-life assurance.
- The subsequent confirmation of the attribution of the Windows stabilization process to the program, the verification that the call has ceased when time elapsed and when cancelled, and that the independent configuration and usage markers will not be released before the remaining surviving offspring. Can't wait for a fixed or just check root. PID Quits instead of authentication.
- This time explicitly does not add a Win32 Job Object infrastructure that has not been validated by birth; This section records the known unfinished design and validation items, not simply "unexecuted tests". The promissory note continues. `ready-for-human`, Windows or other target platform not implemented.

### 2026-10-28 — Final submission record

- Platform resources production code source `8d5b8529d7d9b42db91fedb561f6a330ca54810d`; The promissory note only updates the structural evidence and the list of pending issues and does not perform the non-in-house validation. Status Hold ready-for-human; Windows Launcher does not resolve or verify subtree attribution, PowerShell, other systems and architecture operations after exit.

## Comments

### 2026-10-29 – New votes to take over

- The rest of the work was used by pre-loading tools [13](../preinstalled-tools/13-other-platform-verification.md) Take over and expand the checklist to five tools. The status of the promissory notes remains the same.
