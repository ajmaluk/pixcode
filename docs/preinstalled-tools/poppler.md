# Preloading tool: Popper

For general contracts, see [Preloading tool](README.md). This article writes about the source, cropping, routing, font configuration and acceptance of Poppler.

## Role

Document plugins call these commands directly in Bash, as do Python library pdf2image `pdftoppm`:

| Command     | Purpose                                              | Plugin          |
| ----------- | ---------------------------------------------------- | --------------- |
| `pdftoppm`  | PDF Roll pictures for visual check and slide preview | docx, pdf, pptx |
| `pdftotext` | Ripping PDF Text                                     | pdf             |
| `pdfimages` | Ripping PDF Pictures in                              | pdf             |
| `pdfinfo`   | Read PDF Information                                 | pdf             |

All four commands are front-loaded and have the same name as the system. The name of the command to which the plugin calls remains unchanged. Plugin pressed when command cannot be found [Guide when tools are not available](README.md#plugin-call-rules) Process: The desktop end first shows the Help preload tool, and then the user chooses to wait or continue as it stands.

## Source

- Poppler Officially publishes only source code. Use of resources conda-forge \_Other Organiser`poppler`,`poppler-data`And they're dependent on closed doors.
- recipe fixes the file name and the file name of each conda package SHA-256. Use a closed bag to solve it once, and the result is written in report.
- Created macOS Arm64 Resource for Development is Poppler 26.10.0, poppler-data 0.4.12, Resources IDs `poppler-26.10.0-darwin-arm64-r2`. It contains four orders, 52 of them. Mach-O and 263 poppler-data Documentation; Mach-O The minimum system version field is 11.0 maximum.
- macOS X64 `poppler-26.10.0-darwin-x64-r1` Completed 2026-11-05, complete recipe fixed 332 load documents, including 52 Mach-O, the highest minimum system requirement is 11.0.`libpoppler.165.0.0.dylib` Bytes Statement `binary-dir-prefix`; Text extraction, rendering and normal for Chinese CMap `binary` Mode failed against Rosetta to verify. Intel Mac's original acceptance is still pending. The actual resource records for Windows x 64 are available. [13](../issues/preinstalled-tools/13-other-platform-verification.md)Linux's two targets are still only entered locks.
- The candidate version for the study is 26.10.x.conda-forge The Linux package uses glibc 2.17 baseline; It's been measured, 26.10. linux-64 Highest demand GLIBC_2.14, highest requirement on aarch64 2.17. The final version is based on recipe.
- Retain 26.10 for the current period, without reverting to 24.12 for the rewriting of the bypass path.24.12 conda package using official source code not found JBIG2 (b) Restoration of evidence of return migration;[CVE-2024-56378](https://security-tracker.debian.org/tracker/CVE-2024-56378) It involves cross-border reading of the version, which is publicly repaired to [ade9b5eb](https://gitlab.freedesktop.org/poppler/poppler/-/commit/ade9b5ebed44b0c15522c27669ef6cdf93eff84e). Resources to process user-provided PDF, the old version cannot be selected on the basis of the main process alone.

| Platform                 | Source                                                                                                                            |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| darwin-arm64, darwin-x64 | conda-forge osx-arm64, osx-64                                                                                                     |
| linux-x64, linux-arm64   | conda-forge linux-64, linux-aarch64                                                                                               |
| win32-x64                | conda-forge win-64                                                                                                                |
| win32-arm64              | Use win32-x64 Resources, run by Windows 11 x 64 simulations; In the list `platforms` Organisation win32-arm64,`binaryArch` to x64 |

## Crop

- Keep only four commands, their dynamic bank is closed (by Mach-O, ELF, PE dependency table calculations, and `share/poppler`(poppler-data) and fontconfig 's configuration directory.
- Deletes headers, pkgconfig, static libraries, documents and other commands.
- Dynamic library search by relative path: Linux `$ORIGIN/../lib`, macOS Yes. `@loader_path/../lib`. The entry does not require a library path environment variable.

## Path Rewrite

The conda package contains the path by which the death was written. Conda will rewrite them when installed; Direct decompression does not rewrite.

- libpoppler embedded poppler-data Contents `<prefix>/share/poppler`, libfontconfig embedded profile directory `<prefix>/etc/fonts`.
- Yes. macOS None of the 13 Poppler commands on Linux have parameters, environment variables or profiles that can be specified poppler-data Table of contents. Windows conda press `Library/bin` Internal DLL Location Find `..\..\share\poppler`the root of the resource. `share/poppler`. In a fixed package `windows-data.patch` Let's get rid of it. `bin`Get rid of it. `Library`; This is a list layout description and does not mean that Windows is already running for acceptance.

Consequences: poppler-data If you can't find it, you can't miss it, but the words below will be silently lost.`pdftoppm` Don't draw these words.`pdftotext` I don't get it either.

- PDF Use Identity-H/V CMap, for example `UniGB-UCS2-H`.
- PDF No Tounicode, ordering. Yes. Adobe-GB1, Adobe-Japan1, Adobe-CNS1 or Adobe-Korea1.
- CJK The font is not embedded and needs to be replaced with a system font.
- `pdftotext -enc GBK` or `-enc Big5`.

Used Chinese version of the user's own PDF This is often the case. LibreOffice exported. PDF Use Identity encoded with Tounicode and extrapolated by source code.

Processing:

- Read with conda public tools when packing `info/has_prefix` or `info/paths.json` Middle-price prefix fields; The two metadata are reconciled when they exist simultaneously. All placeholders actually kept in the file are added to the list `rewrite`, Default to retain metadata `text` or `binary` mode, does not leave a statement for the trimped file.
- 26.10 libpopppler fixes the length of the data directory string in the compilation result. NUL After filling, the subdirectories will be added to NUL Then the path actually received by the system lacks a subdirectorial.macOS, Linux recide selects by obvious file the length of the entire path slot that needs to be preserved `binary-dir-prefix`: used `/` Complete directory prefix, do not move postfix, do not insert NUL. Every prefix must be followed by `/`, NUL or the end of the document; Public packing checks for placeholders, undisclosed declarations and Windows resource statements rejecting names.
- At the time of installation, the pre-assembly process is rewritten to conform to the generic specifications. Other `binary` Continue with original file NUL Models; macOS It's been rewrited. Mach-O Redo. ad-hoc Signature. The actual running effect of Linux on the new mode is left to [13](../issues/preinstalled-tools/13-other-platform-verification.md) Authentication.
- Conda has a long placeholder and the user directory will not normally exceed it. Expiry report `unsupported`.
- Pack check will reject undeclared build prefixes and prevent leakage.

## Font Configuration

- Generate when packing `etc/fonts/fonts.conf`:
  - Only references to system font directories and user font directories, for example macOS It's... `/System/Library/Fonts`,`/Library/Fonts`,`~/Library/Fonts`; Linux's. `/usr/share/fonts`,`/usr/local/share/fonts`,`~/.local/share/fonts`; Windows system and user font directory.
  - Contains the path of the file relative to the configuration file.
  - Cache directory with user cache directory (%1)`prefix="xdg"`).
- Entry Environment Settings `FONTCONFIG_FILE=${INSTALL_DIR}/etc/fonts/fonts.conf`.
- Do not install fonts, do not modify the font configuration of the system.

## List of resources

| Fields               | macOS, Linux                                                               | Windows                                                                   |
| -------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Target for entrance. | `bin/pdftoppm`,`bin/pdftotext`,`bin/pdfimages`,`bin/pdfinfo`               | `Library/bin/<Order>.exe`                                                 |
| Entry environment    | `FONTCONFIG_FILE=${INSTALL_DIR}/etc/fonts/fonts.conf`                      | Same Left                                                                 |
| `rewrite`            | From has_prefix / paths.json, directory mode is to be declared by document | From has_prefix / paths.json(based on actually retained document scanned) |

Run check:`pdftoppm -v` and `pdftotext -v`, the output (Popper version to stderr) must contain `pdftoppm version <Version>` and `pdftotext version <Version>`. Each timeout 60 seconds: macOS Loading 49 for the first time ad-hoc It takes about 21 to 24 seconds to sign the library (see one step to run a check on the generic specification), and the original 10 seconds will fail to stabilize the whole new installation.

\_Other Organizer`windowsSigning` Yes. `pixcode`See the generic specifications. [Windows Signature](README.md#windows-signature).2026-11-04 Reconciliation `poppler-26.10.0-win32-x64-r1`: PE files 39, Microsoft signed VC++ running library 6 unchanged, unsigned 33 (4 commands and 29) DLL) To sign. Windows resources are not available `rewrite`.

## Allow

- Poppler: GPL-2.0-or-later.poppler-data: BSD-3-Clause AND (GPL-2.0-only OR GPL-3.0-only).
- Dependence: cairo for LGPL-2.1 or MPL-1.1, nss is MPL-2.0, freetype FTL or GPL-2.0, fontconfig and lcms2 are MIT, libtiff is HPNDThe rest in packages. `info/licenses/` Yes.
- `LICENSES/` Summarizes each conda package `info/licenses/`. Use a fixed official version when subcontracting without a licensed text URL, Size and SHA-256; andThis formula completes FreeType, SQLite's license and copyright notice and does not use conda to build script permits instead.`SOURCES.json` Records the upstream source address and summary of each package from the package. GPL Source compression package of components uploaded to CDN Archiving.
- Fulfilling the obligation of distribution, see [Legal confirmation.](../issues/preinstalled-tools/01-license-review.md).

## Volume (%2)macOS Arm64 Based)

- Resources:`poppler-26.10.0-darwin-arm64-r2`.
- Download archive: **32063714 bytes**; List installation bytes: **82004944 bytes**.
- The installation of bytes is the calibre of the archive development content and is not the space allocated by the file system. The actual size of the other platforms is based on their respective resource lists.

## Receiving and Inspection

| ID    | Preconditions and Operations                                      | Results to be observed                                                                   |
| ----- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| PP-01 | One in Chinese. PDF, font is not embedded, encoded `UniGB-UCS2-H` | `pdftoppm` Render the full Chinese language;`pdftotext` Take out the full text           |
| PP-02 | LibreOffice Exported Chinese PDF(Cross group)                     | Ibid.                                                                                    |
| PP-03 | pdf Plugin Through pdf2image Page                                 | pdf2image found the preset `pdftoppm`Rendering successful                                |
| PP-04 | Install directory path with spaces and Chinese                    | It's not like you're going to be able to do it.poppler-data Readable                     |
| PP-05 | Close Poppler's'Agent Use prepackaged version"                    | `command -v pdftoppm` Point to system version or not found                               |
| PP-06 | Windows arm64 real (manual)                                       | x64 Simulation of four commands to run; Press when running check failed `runtime` Report |
| PP-07 | macOS 13 and 15 real machines (manual)                            | The rewritten and resigned program does not have a system window                         |
