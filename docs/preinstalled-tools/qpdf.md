# Preloading tool: qpdf

For general contracts, see [Preloading tool](README.md).

## Role

pdf plugin called in Bash `qpdf` For split and merge pages, volume optimization, encryption and repair, see `pdf/briefs/process-advanced.md` §qpdf section.

`qpdf` It's the front entrance. The name of the command to which the plugin calls remains unchanged. Plugin pressed when command cannot be found [Guide when tools are not available](README.md#plugin-call-rules) Process: The desktop end first shows the Help preload tool, and then the user chooses to wait or continue as it stands.

## Source and Version

- Integrated use of the six platforms conda-forge It's... `qpdf` Packages and their dependent closed packages, using the same version.recipe fixes the filename and the file name of each package SHA-256.
- No official binary: official Linux package request GLIBC 2.34 above the desktop floor 2.28; Official macOS Package requirements macOS 15.0, higher than the minimum desktop support 13.0.
- conda-forge The Linux package uses glibc 2.17 baseline, macOS Package requirement 11.0, Windows arm64 has original package.
- The current fixed input version of the six platforms is 12.4.2. Full closed and produced state is based on recipe and evidence production;`.inputs.json` It represents only fixed sources and does not represent output or operation.
- macOS X64 `qpdf-12.4.2-darwin-x64-r1` Completed 2026-11-05, complete recipe fixed 10 load files, including 6 Mach-O, the highest minimum system requirement is 11.0. Repositioning, Repositioning, Under Chinese Space PathPDF Inspection and AES-256 Encryption decryption has been verified by Rosetta; Intel Mac still sees the original acceptance. [13](../issues/preinstalled-tools/13-other-platform-verification.md#macos-x64-resource-completion-2026-11-05).

## Crop & & Rewrite

- Keep Only `qpdf` The command and its dynamic library are closed. Deletes headers, pkgconfig, static libraries and documents.
- Read while packing `info/has_prefix`or a new package `info/paths.json` Medium. `prefix_placeholder` / `file_mode`.(a) Convergence when both exist; Rewrite declaration of all retention documents entered `rewrite`, the trimped file does not generate a suspended declaration. Pack check will reject undeclared build prefixes.

## List of resources

| Fields                    | macOS, Linux | Windows                |
| ------------------------- | ------------ | ---------------------- |
| Access. `qpdf` Objectives | `bin/qpdf`   | `Library/bin/qpdf.exe` |

Run check:`qpdf --version`, output must contain `qpdf version <Version>`.

\_Other Organizer`windowsSigning` Yes. `pixcode`See the generic specifications. [Windows Signature](README.md#windows-signature).2026-11-04 Reconciliation `qpdf-12.4.2-win32-x64-r1`: 12 PE files, 6 VC++ run libraries signed by Microsoft remain unchanged, 6 without signatures (`qpdf.exe` and 5 DLL) To sign.

## Allow

- Apache-2.0(Alternative) Artistic-2.0).`NOTICE` Sphlib MIT Declaration. Depending on the package's permission to pack. `info/licenses/` Yes.
- `LICENSES/` Summary LICENSE, NOTICE, and rely on the package's license text.`SOURCES.json` Records the source address and summary.
- Libgcc, libstdxx package for Linux GCC Runtime except `share/licenses/`.recipe visible retention of the licence document and use of fixed official sources GCC `COPYING3` Completion GPL-3.0 Text; Do not use conda to build scripts BSD LICENSE Instead of running library licences. Additional permission to enter the same size as SHA-256, source retained with recipe; The distribution of the conclusions is still confirmed by the judiciary.

## Volume (%2)macOS Arm64 Based)

- Resources:`qpdf-12.4.2-darwin-arm64-r1`.
- Download archiving: **421220 bytes**; List installation bytes: **1065398 bytes**.
- The installation of bytes is the calibre of the archive development content and is not the space allocated by the file system. The actual size of the other platforms is based on their respective resource lists.

## Receiving and Inspection

| ID    | Preconditions and Operations                                     | Results to be observed                                                   |
| ----- | ---------------------------------------------------------------- | ------------------------------------------------------------------------ |
| QP-01 | pdf Detachment, Merge, Encryption and Repair Commands for Plugin | Results can be read and checked with page and encryption status by pypdf |
| QP-02 | Close qpdf'Agent Use prepackaged version"                        | `command -v qpdf` Point to system version or not found                   |
| QP-03 | Windows arm64 real (manual)                                      | Native pack is runable                                                   |
