# Preloading tool: LibreOffice

For general contracts, see [Preloading tool](README.md). This post writes about LibreOffice's sources, resource production, portals and plugins as a single portal. The records of the first period of implementation and acceptance are available. [01](../issues/document-tool-preinstall/01-libreoffice-preinstall.md) With the 02-12.

## Role

Document plugins are rotated using LibreOffice PDF, PPT Conversion, old version `.doc` Turn. `.docx` and the table formulae are recosted.

- LibreOffice is an ordinary tool in pre-assembled links:`toolId` Yes. `libreoffice`The special entrance. `pixcode-soffice`No occupation. `soffice` That name.
- The pre-assembled link no longer contains LibreOffice-specific codes, environment variables or installation log format.
- The logic for correctly calling LibreOffice (independent configuration, recalculating macros, font replacement, failure to run again) is a unified plugin entry. The user's own LibreOffice also needs these logics.

## Platform and version

| Platform     | Version | Source       | Status                                                                                                        |
| ------------ | ------- | ------------ | ------------------------------------------------------------------------------------------------------------- |
| darwin-arm64 | 26.8.1  | Official dmg | r2 Output is completed and the real operation of the machine is approved; Deployed CDN                        |
| darwin-x64   | 26.8.1  | Official dmg | r2 Outputd, structural check and common access validation with Rosetta; Intel Mac pending original acceptance |
| win32-x64    | 26.8.1  | Official msi | r3 Outputs produced; Windows really runs the acceptance.real-loopbackIt's adopted.                            |
| win32-arm64  | 26.8.1  | Official msi | r3 Outputd, structural check passed, not operational; No previous output                                      |
| linux-x64    | 25.8.7  | Official deb | Outputs, all ELF We need it. GLIBC Not higher than 2.28, not operational                                      |
| linux-arm64  | —       | —            | Blockage: 26.8.1, 26.2.6 and 25.8.7 GLIBC 2.34                                                                |

- Existing first-generation products use r1. Use r2 for the current formulation and check through general packing Mach-O Minimum system version not higher than 13.0,`LICENSES/` and `SOURCES.json`, the new list field is recreated. Windows formulation then raised to r3, complete MSI Empty directories (see Source and Conversion below). Actual outputs and validation records are available [07](../issues/preinstalled-tools/07-packaging-common-and-libreoffice.md), the existence of a formulation does not represent an output.
- 2026-11-06 deployed `pixcode.uthakkan.in` and access to the built-in list darwin-arm64 r2, darwin-x64 r2, win32-x64 r3; The table of contents and the summary are based on an built-in list of resources for generic specifications. The production download targets of other platforms are not deduced from the existence of formulations.
- Production portal to `scripts/preinstalled-tools/libreoffice/convert.mjs`; I'll see you at the public gate and group address. [Resource production tools](../../scripts/preinstalled-tools/README.md).
- The installed LibreOffice does not have a threshold, old and developed versions can be used. The managed version is selected by actual acceptance and is not used as a threshold for the system version.

## Source & Conversion

- Use the LibreOffice official binary and check the official GPG Signature. Do not compile it yourself, do not change the official binary.
- Official mirrors only keep the latest editions, so the resources are available. PixCode CDN, run without downloading from a public mirror.
- Source downloads are capped by bytes in recipe, and are immediately suspended and cleaned when exceeded. Full source caches are written with uncovered atoms;, recheck the size and summary when you enter the same name.
- macOS_Other Organiser `.app`Keep the official signature sealed. Check your signature carefully before and after copying. Use `lipo` Check the structure. A separate resource view with package fonts in the installation directory `resource-base/` Medium.
- macOS Officially. `LibreOffice.app/Contents/Frameworks/LibreOfficePython.framework/Versions/3.13/lib/python3.13/site-packages/pip/_vendor/distlib/` Organisation `t32.exe`,`w32.exe`,`t64.exe`,`w64.exe`,`t64-arm.exe`,`w64-arm.exe`. These are starter templates that are read and copied when pip generates Windows command scripts, and are not operational portals or loading libraries for this resource; Deleting them would undermine the application of signature seals.file-by-file description of the exact path, according to the generic rule template that does not match the structure. SHA-256Sources and uses; The template that the architecture would otherwise match cannot be declared an exception. The path or summary changes that follow the template upgrade must be reviewed again and not released by directory or extension batch.
- Same Python `site-packages/setuptools/` Also contains `cli.exe`,`cli-32.exe`,`cli-64.exe`,`cli-arm64.exe`,`gui.exe`,`gui-32.exe`,`gui-64.exe`,`gui-arm64.exe`.`command/easy_install.py` The Windows launcher logic reads and reproduces these files as bytes, also according to the precise statement rules described above; The arm64 resource only states six mismatches.
- Linux x 64 25.8.7 `LibreOffice/program/python-core-3.11.15/lib/` Same as above. pip/distlib with setuptools templates and their reading logic. The recipe enters a line-by-line check of precise paths, summaries and uses, and only 10 templates that do not match x 64 are declared.
- Windows: Use `msiextract` Deactivate the application directory. VC++ Run Library Press MSI Only file ID of File/Media Table, From Signed Inline CAB, then select the actual PE structure, without relying on the System64 directory after general-purpose unpacking. The entrance and the bag. DLL It must be consistent with the target PE structure; Distinct Base DLL Check also VC++ cited in the import table DLL Whether it's complete or not. Lack of requirement to have a licensed source DLL Stop making it. Do not treat the redistributable installation program as app-local Run the library. The selected running library is as marked as the application directory file MSI. The source and summary is checked against the construction path door.
- Windows:`msiextract` Only extract files, not rebuild MSI An empty directory created with a CreateFolder table. Press on production MSI CreateFolder, Directory, Component, File completes these empty directories in the application directory and results are consistent with official installation. Apply directory by File Table `soffice.com` Where is it? `program` The parent directory of the directory is confirmed, not dependent `msiextract` the output directory name; Apply an entry outside the directory does not enter the resource. The assembly belt is closed when the installation conditions, the catalogue chain is broken or the directory name is unsafe.
  - Reason:`share/uno_packages/cache/uno_packages` is the cache position of the Shared Extension repository, which is in the installation directory and not in the private configuration directory that is called every time. When directories are missing, multiple LibreOffice processes are created at the same time as the first full start; The process created later was obtained when the repository was extended simultaneously `NameClashException`and then `SalAbort` End, and... `soffice.com` Still returns 0 and converts silent output. LibreOffice does not write an installation directory when the directory exists.
- Linux: Reads only the official deb data archive and merges the application directory, and does not run the manual scripts. Inspection ELF64 (a) Structure; From GNU version-needs Table to read actual requirements GLIBChigher than 2.28, unknown ABI Or stop when you are unable to read. This check does not mean that the system is shared with all the Kuchis.

## Wrap Chinese Fonts

- Font: Unmodified Noto Sans CJK SC Regular and Noto Serif CJK SC Regular, SIL Open Font License 1.1.
- Source fixed to [Noto CJK](https://github.com/notofonts/noto-cjk) It's... `f8d157532fbfaeda587e826d4cd5b21a49186f7c` Submitted. Fonts and Licensed Files SHA-256 Write in recipe.
- Fonts are only valid for this LibreOffice and are not loaded into the font directory of the system. The font specified in the document is used when it exists in the system; When you do not exist, replace it with a package font.

## License & Source

- The LibreOffice original licence file is kept in the application directory. Resource Roots Directory `LICENSES/` Summarizes the licensed text of LibreOffice, the package font and the Windows VC++ running library.
- `SOURCES.json` Recording of the official installation package. URL, actual summary, complete fingerprinting of the public key and source location of the corresponding version, e.g. [26.8.1 Source](https://download.documentfoundation.org/libreoffice/src/26.8.1/).

## List of resources

| Fields                               | macOS                                                  | Windows                           | Linux                         |
| ------------------------------------ | ------------------------------------------------------ | --------------------------------- | ----------------------------- |
| Access. `pixcode-soffice` Objectives | `LibreOffice.app/Contents/MacOS/soffice`               | `LibreOffice/program/soffice.com` | `LibreOffice/program/soffice` |
| Entry parameters                     | `-env:BRAND_BASE_DIR=${INSTALL_DIR_URL}/resource-base` | None                              | None                          |
| Entry environment                    | `SAL_USE_VCLPLUGIN` Default as `osx`                   | None                              | None                          |
| `rewrite`                            | None                                                   | None                              | None                          |

- macOS The entry parameters are officially signed. `.app` Reads the package font in the resource view without modifying the application itself.
- macOS Entry environment: no header called by default `svp` The backend does not recognize the system in the real official 26.8.1 PingFang, so it is used by default `osx` Backend. Keeps the caller's settings when the caller visible sets the back end.
- Windows uses the console entrance `soffice.com`.
- Run check:`pixcode-soffice -env:UserInstallation=${CHECK_TEMP_URL} --version`, output must contain `LibreOffice <Version>`, timeout 30 seconds. The independent configuration directory ensures that the non-literate user default configuration is checked.
- Downloads do not continue. The Internet is slow and often exited from App and may have to be downloaded several times; The volume of measurements for the current period is shown below.

## Plugin Unique Entry

Each of the four document plugins is the same. `scripts/pixcode_libreoffice.py` and `scripts/libreoffice-profile/`. Plugin runs without a plugin directory search. The project doors are not allowed to check four bytes of content.

Command:`check`,`run -- <LibreOffice parameter>`,`recalc <document>`. Harmonized access is available only in the Python Standard Library, and any Python above 3.9 can be run. I'll see how it starts. [Python Specification](python.md#plugin-call-rules).

### Find Program

```text
Search again every time, no caching
1. pixcode-soffice on PATH (press PATHEXT to find on Windows, i.e. pixcode-soffice.exe) → pre-installed version
2. LibreOffice installed on the system (no version limit, including development version) → system version
3. None → Boot
     There is PIXCODE_PREINSTALLED_TOOLS_AVAILABLE: indicating that the preinstalled version is not ready or has been closed, prompting "Help → Preinstalled Tools",
                                      The user can choose to wait, turn on the switch, or let the Agent install according to setup.md
     There is no such variable: install according to setup.md
   After installation, it is still called through the unified entrance, and soffice is not called directly.
```

- When using the system version, output its version, and the reasons for not using the pre-packaged version: "not ready or closed", or "run failed: `cause'".
- When the system program exists but the version detection failed (unable to start, non-zero exit or time out), it is not processed according to "no ": the report "System LibreOffice cannot run: 'Procedures and Reasons'". Yes. `PIXCODE_PREINSTALLED_TOOLS_AVAILABLE` A description of the pre-assembly state is still attached, but no "unfinished" installation guide is given.
- (a) The symbolic link entry for the system program retains the original call path; The deciphered target is used only to check the validity of the document.
- Failed to start pre-assembly version, non-zero exit, time overtime or lack of recalculation confirmation: terminate the process, clean up configurations and logbacks, and run again with the system version. If the system version fails, report directly, and do not try again. The user cancels or the user parameter error does not trigger a runback. There is no parameter error in recalculating the file, which is reported directly before the search program.
- When the access is removed from the call, this call is processed by "start failure", again running again in the version of the system.

### Isolation every call.

- Every call, including version detection, copys the configuration template to a stand-alone temporary directory. `-env:UserInstallation=<file URL>` Enter, delete after the subprocess has exited. Path by file URL Encoding, supporting spaces and Chinese. Do not read and write a user default configuration directory.
- User arguments cannot be overwritten `-env:UserInstallation`. Pre-packaged. `-env:BRAND_BASE_DIR` This parameter is no longer transmitted at the unified entrance, as it is imported from the entrance.
- The initialization of the configuration template tag has been completed, avoiding the preset Standard macro library used by LibreOffice on its first start. Do not lower the macro security level.
- Missing Chinese font use `org.openoffice.VCL/FontSubstitutions` Candidate: SimSun Priority Noto Serif CJK SC, Sim Hei, priority noto Sans CJK SC, retain the official candidate. The installed font still gives priority to the hit. Always configuration does not have to be forced to replace existing fonts.
- System version in macOS Top: Default when there is a primary plugin next to the program `osx` (a) Backend; Only the headless program or wrapper keep the original backend is supported. Sets the environment for this sub-process only.
- This LibreOffice subprocess is forbidden to write Python bytes. Official DMG The part of the cache that is attached is not consistent with the source time, and the regeneration changes the signed sealed file.

### Recalculate

- Macro opens the target workbook from this configuration profile, prohibits macros in the execution book, prohibits automatic updating of external links, and then calculateAll, save, close.
- Macro writes a successful reply to this call. No reply, no non-zero exit or overtime is a failure and does not enter the subsequent results scan.

### Cancel and close

- Format CLI Share with direct call entrance SIGTERM Process: Cancel the main program, wait for the LibreOffice subprocess to be completed, clean up the configuration and convert the temporary directory, and then quit. Step-in API The cancellation is the responsibility of the caller.
- Sub-process creation is also protected: the system has started the program, but the creation results have not been returned, and this process group is acquired and terminated before the configuration is released.
- PDF Convert Through `temporary_outputs` Declare the temporary output path you own. Clear these paths before each attempt to prevent the successful outcome of the fraudulent system version of the document left behind by the failed pre-assembly version.

### Deleting in relation to the first instalment

- Read `PIXCODE_PREINSTALLED_TOOLS_RECORD` and install records to check the address of the records and the directory of the installation.
- `usage/` Call Tags,`deletion-gate` Inspection and `installationId` Repeat. Delete protection and replace it with the generic specification for "departure the portal before checking the process".
- The pre-assembled version will be judged by the program directory for primary plugins. The back end of the pre-assessed version is provided by the entry environment.

### Known Limits

- When the Windows launcher first exited, the attribution of the descendant process was still not fully resolved:`taskkill /T` Reliance on the survival root process, without the use of Win32 Job Object.

## Platform risk

- Windows: Confirm from MSI The release program is run without administrator ' s permission and is effective with the VC++ running library; Confirms the correct transmission of spaces, Chinese and Chinese at the shim entrance `%` File URL parameter.
- \_Other Organizer`windowsSigning` Yes. `none`See the generic specifications. [Windows Signature](README.md#windows-signature).2026-11-04 Reconciliation win32-x64: PE 231 files, 15 unsigned only Firebird database driver `fbintl.dll`, and the templates for the starters for pip, setuptools in Python, the document conversion does not load them. This conclusion is opening. SAC Force mode machine validation.
- macOS: Reservations `.app` in which the symbol link, enforceable permissions and signatures are obtained; The first run does not appear in the Gatekeeper bullet window.
- Linux: Recognition of system-sharing library dependency; GLIBC The requirement is not higher than 2.28.

## Volume (%2)macOS Arm64 Based)

- Resources:`libreoffice-26.8.1-darwin-arm64-r2`.
- Download archive: **331093482 bytes**; List bytes: **84355534 bytes**.
- The installation of bytes is the calibre of the archive development content and is not the space allocated by the file system. The actual size of the other platforms is based on their respective resource lists.

## Receiving and Inspection

| ID    | Preconditions and Operations                                                                                       | Results to be observed                                                                                                                                                                                                         |
| ----- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| LO-01 | Paths to target platforms, common users, spaces and Chinese (development only) macOS arm64)                        | Correct matching of resources; Start and complete conversion in the user directory; No administrator privileges required                                                                                                       |
| LO-02 | Word, PPT (a) Samples in Chinese and Chinese; The Chinese font specified in the document exists and does not exist | The conversion product is open and the content and page breaks are checked; Use system fonts when fonts exist, use package fonts when they do not exist and there are no missing boxes; Retain the evidence of the screenshot. |
| LO-03 | Real workbook with formulas and error examples                                                                     | Recalculates the actual execution of the macro, the cache results are correct and the formula errors are identified; Macro from the independent configuration of this call                                                     |
| LO-04 | Users are using their LibreOffice while converting or recalculating two real documents                             | Non-pollution of output and temporary configuration; The user's LibreOffice is not taken over, configuration is unchanged                                                                                                      |
| LO-05 | PDF Office rotation for plugins PDF, Word `.doc` Turn. `.docx`                                                     | It's all done through a single entrance and the results can be checked.                                                                                                                                                        |
| LO-06 | Close LibreOffice's"Agent Use prepackaged version"                                                                 | Harmonized access to system versions and output " not ready or closed "                                                                                                                                                        |
| LO-07 | Failed to run preload version (e.g. timeout), system version available                                             | Rerun the system version once it has been cleaned; Cancel not to run again                                                                                                                                                     |
| LO-08 | Preloads and system versions are not available, desktopend                                                         | The output preloading guide is not ready and is selected by the user; Do not automatically install                                                                                                                             |
| LO-09 | Call back and forth check macOS Apply Signature                                                                    | The signature is always valid.                                                                                                                                                                                                 |

The normal exit code cannot be a substitute for the correct result. Macro invisibility, missing fonts and conversion effects are to be preserved as diagnostic evidence to hide the problem by skipping a check or calling other office software.
