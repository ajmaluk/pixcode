# Preloading tool: Python

For general contracts, see [Preloading tool](README.md). This article only writes about Python's own sources, content, entry and call mode.

## Role

- Run the Python script for the document plugin and provide the package required for the plugin.
- Do not take over the user. `python3` and `pip`. Users running in their own projects `python3`Still with your own Python.
- Plugin requires Python 3.11 or higher versions, such as docx plugins `scripts/document.py:34` Use `datetime.UTC`. Preload 3.12 Meets this requirement.

## Source

- Interpretor: python-build-standalone CPython 3.12.x `install_only_stripped` Build. All six targets are homegrown, including Windows arm 64. Linux construction requires only glibc 2.17.
- At the time of the study, the candidate was a member of the research. `20261026`, CPython 3.12.16. The final version is based on recipe.
- Permission: CPython PSF-2.0.`install_only` Package only with CPython `LICENSE.txt`. OpenSSL, SQLite, libffi, Tcl/Tk text of the licence from the third-party library, from the same rebase complete package `python/licenses/` Directory takes out, put in resource `LICENSES/`.
- Package: PyPI Official Wheel, by File SHA-256 Locked. Do not use the source package, do not compile it yourself.
- macOS X64 `python-3.12.16-20261026-darwin-x64-r2` Outputs: 2026-11-05. Finish production using x64 Node and Rosetta on the arm64 mainframe and keep the original platform/structure check;147 Mach-O The maximum minimum system requirement is 13.0. Four matching pip starter templates declare the source and summary by file. See the structure and Rosetta running evidence. [13](../issues/preinstalled-tools/13-other-platform-verification.md#macos-x64-resource-completion-2026-11-05), does not mean the original acceptance of Intel Mac is complete.

## Prepackage

| PyPI Name                | Import Name  | Plugin used                        |
| ------------------------ | ------------ | ---------------------------------- |
| openpyxl                 | `openpyxl`   | xlsx                               |
| XlsxWriter               | `xlsxwriter` | xxx (env_check will check it)      |
| defusedxml               | `defusedxml` | docx, pptx                         |
| python-docx              | `docx`       | docx, pdf                          |
| lxml                     | `lxml`       | docx, pdf                          |
| reportlab                | `reportlab`  | pdf                                |
| pypdf                    | `pypdf`      | pdf                                |
| pikepdf                  | `pikepdf`    | pdf                                |
| pdfplumber pdfminer.six) | `pdfplumber` | pdf, xlsx                          |
| pypdfium2                | `pypdfium2`  | pdf                                |
| pdf2image                | `pdf2image`  | pdf (it calls Poppler) `pdftoppm`) |
| Pillow                   | `PIL`        | pdf, docx, xlsx                    |
| python-pptx              | `pptx`       | pptx                               |
| matplotlib               | `matplotlib` | docx, xlsx, pdf                    |
| pandas                   | `pandas`     | xlsx, docx, pdf                    |
| numpy                    | `numpy`      | xlsx, docx, pdf                    |

Reliance on these packages is fixed by locked files.

Unprepackaged packages:

| Package     | Reason                                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------------------- |
| PyMuPDF     | The law won't pass.                                                                                     |
| markitdown  | The main plugin process was not called; It's brought through magika onnxruntime, about 164 MB           |
| adjustText  | Only `pdf/typesetting/charts.md`, an example of the comment appears; It brought in scipy, about 112 MB. |
| pytesseract | Require testeract master                                                                                |

When these packages are required, Python will be pre-installed in the original process and the packages will be filled in the additional areas (see below).

## Version Lock

- Each platform generates a lock file to write a copy:`uv pip compile --python-platform <platform> --only-binary :all:`Take the file, Hashi.
  - macOS Set `MACOSX_DEPLOYMENT_TARGET=13.0`, with the least supported desktop macOS The version is identical.
  - Linux targets manylinux_2_28 with desktop GLIBC The floor is consistent.
- Each platform takes the most recent version of "the above-mentioned limits are met and the platform has the wiel". The differences between the versions of the platforms are recorded in recipe. Each platform runs the same set of plugins for acceptance.
- 2026-10-29 by PyPI official sheel with macOS 13.0/manylinux_2_28 Differences in binding resolution:
  - pikepdf: macOS Arm64 is 8.13.0, macOS x 64 is 9.11.0 and the remaining target is 10.17.0. Arm64 sheel minimum mark for 9.11.0 macOS 14.0, x 64 Wheel mark 13.0; So we can't merge the two structures into one."macOS All with 9.x". Actual Mach-O The inspection found that the arm64 sheel markings of 8.14.0, 8.15.0, 8.15.1. macOS 11, Repository still requires 14.0;8.13.0. All Mach-O Top requirement 12.0, use that version.
  - cryptography: macOS x64 is 48.0.1, Windows arm64 is 46.0.3, and the remaining target is 50.0.2.
  - Full fixed version, every wiel URL/Summary is stored in recipe and lock files. The successful resolution does not mean that the true binary or corresponding platform has been validated for operation.

## Resource content

```text
versions/<resourceId>/
├─ python/ pre-installed area: official interpreter and pre-installed packages
│ └─ lib/python3.12/EXTERNALLY-MANAGED (python\Lib\EXTERNALLY-MANAGED for Windows)
├─ overlay/ additional area: the virtual environment built during packaging, additional packages installed by Agent are written here
│ └─ pyvenv.cfg home points to the interpreter directory of python/
├─ pixcode/constraints.txt “Name==Version” of all pre-installed packages
├─ LICENSES/
└─ SOURCES.json
```

The converter makes the following adjustments on the basis of official construction:

- Remove command scripts generated by pip, e. g. `python/bin/pip3`,`python/bin/pdfplumber`♪ On Windows ♪ `python\Scripts\*.exe`. These scripts write down the absolute path of the builder, and the installation directory is disabled. At the same time, from the counter. `RECORD` Remove the entries from the deleted files and avoid any duplication of the residual random slaging shebang summary effects; Keep records and summaries of other documents. Keep the interpreter itself. Plugin Unique `-m module` or the script path calls.
- Put it in the standard library directory `EXTERNALLY-MANAGED` Mark. The pip and uv will refuse to install the package directly to the preloader. It's just protection: user plus `--break-system-packages` It can be bypassed; The virtual environment is not affected by it.
- Remove preload site-packages Medium `tests`, any depth, for example `pandas/tests`,`numpy/_core/tests`,`matplotlib/tests`. These are upstream self-assembled tests, which are not imported by plugins or running checks.
  - Only by directory name `tests` Precise match. No, no, no, no. `test`,`testing`,`_testing` \_Other Organiser`numpy.testing`,`matplotlib.testing`,`pandas._testing` It's an open module. Do not delete the directories in the standard library and additional areas.
  - Deletes the bytes before they are compiled, so they will not generate pyc. At the same time, from the counter. `RECORD` Delete the entries of the deleted document, as in the deletion of the command script.
  - Recording (resource description) `provenance.removedTests`) Lists the deleted directories (relative to the path of the resource root directory), the number of files and the number of bytes by path. The records remain unchanged when the same input is duplicated.
  - Impact:`numpy.test()`,`pandas.test()` Waiting for the function to run the upstream test. This is not a supported use.
  - Reason: Windows Defense real-time protection scans every newly written file, and the number of files directly determines the break time for the first installation (see [Time-consuming logs for unpacking 13](../issues/preinstalled-tools/13-other-platform-verification.md)).2026-11-04 Reconciliation `python-3.12.16-20261026-win32-x64-r1`: There are only two references outside the test directory `tests`, doesn't affect the running.`openpyxl/reader/excel.py` Yes. `try` in import,`ImportError` Processed;`reportlab/platypus/tables.py` Only `__main__`.
- When you've finished loading the wiel, deleting the test directory, and building the additional area, yes. `python/` Entire pre-compile bytes, use `compileall --invalidation-mode unchecked-hash`, fixed time for compilation `PYTHONHASHSEED=0`and use `-s <staging root directory>` Remove the package path prefix.(a) Fixed compilation parameters such as an interpreter and an optimisation level; The existing timestamp cache must also be converted to this mode and cannot be bypassed by the existence of the cache.
  - Only generate caches at optimised level 0 (the default runs used) `.cpython-312.pyc`), do not generate `-O`,`-OO` Use `.opt-1.pyc`,`.opt-2.pyc`. No plugs, no entrances, no running checks. `-O` or `-OO` Run, do not set `PYTHONOPTIMIZE`.
  - It's used. `-O` or `-OO` When running the prefill interpreter, Python compiles the cache at import and writes it into the prefill area `__pycache__`. This is not a supported use; PY-03 Only overwrite the main plugin process and `-m pip install`.
  - Reason: Previous generation of 0, 1, 2 levels, pyc number is `.py` Three times more.`win32-x64-r1` Medium `.opt-1`,`.opt-2` The cache was 9,538 documents, 174 MB, or 41 per cent of all documents.
- Hash mode does not depend on file time and is compatible with a fixed time archive. The pre-assembly area is read only under the contract, so the source code is not checked at the time of import; A manual modification of the pre-asset source code may not be effective, which is not a supported use.
- Packing check:`python/` Every one that can be compiled. `.py` It's all the same. `unchecked-hash` Mode pyc. Failed documents are recorded item by item and cause of error and are not prevented from packing for such documents; Unimplemented compilation or incomplete inspection cannot be considered an exception to the failure of compilation. Stagging Roots in Records `<staging>`, including where the compiler is converted by repr; The record does not contain the current package path, which is the same as the record when the same input is repeated.
- Generate pyc that still contains upstream path constants in the original source code, according to generic specifications `.pyc` Format check: Original source source remains unchanged from summary, prefix is present in both source code and declared, using resource interpreter and independently recompiled by by bytes from fixed parameters. Only this type of pyc requires a derivative certificate and does not ease the door for other generated files.
- Do not set while running `PYTHONPYCACHEPREFIX` or `PYTHONDONTWRITEBYTECODE`. Cachebooks for new packages in the additional area are usually generated in the attachment area, and caches for plugin scripts are usually written in the plugin directory without adding a new cache directory or running-time environmental contract.
- Do not modify directory privileges.

2026-10-29 Reconciling macOS Fixed input for arm64: original pip 26.2.2 in `python/lib/python3.12/site-packages/pip/_vendor/distlib/` Inside `t32.exe`,`w32.exe`,`t64.exe`,`w64.exe`,`t64-arm.exe`,`w64-arm.exe`. Its code is read only when generating Windows command scripts and does not directly execute the original templates. Recipe records the exact path, the exact path, the four nonarm64 templatesSHA-256, verified sources and uses of inputs; Templates that match the two structures are not listed as exceptions. Other platforms must check their own inputs before declaring, and cannot copy this list.

## Additional Area

Agent Additional installed packages are placed in an additional area and are not written in the pre-loading area. The new package cannot then change the version of the prepackaged package. Attached areas are in the version directory, and upgrades and deletions are processed with the version and do not require additional directories or installation steps.

Build additional areas when packing:

1. Create virtual environments with pre-assembled interpreter `overlay/`, parameters `--system-site-packages --without-pip`. The additional area is borrowed from the pre-assembly pip.
2. POSIX Let's go. Let's go. `overlay/bin/python` When the link is changed to the pointer `../../python/bin/python3.12` is the relative link. Delete `activate` Waiting for unusable scripts.
3. Take it. `pyvenv.cfg` in which the builder's absolute path is replaced by a placeholder and is on the list `rewrite` Medium `text` Mode statement. When installed, the common rewrite step replaces the placeholder with a true version of the directory.

Fixed version of the prepackage: entry settings `PIP_CONSTRAINT=${INSTALL_DIR_URL}/pixcode/constraints.txt`. Use file URL The path in the pip configuration file is not used because the pip splits the bound path by a blank, and the user directory with spaces (commonly on Windows) makes an error; file URL. The space is encoded.

Effects:

```text
pixcode-python module search order
1. The plug-in’s own directory (sys.path.insert, PYTHONPATH)
2. Standard library of pre-installed interpreter
3. Additional area site-packages ← Agent additional installed packages
4. site-packages in the pre-installation area ← pre-installation package

pixcode-python -m pip install X
  → pip comes from the preinstallation area, and the package is written into the additional area
  → The constraint file fixes the version of the pre-installed package:
```

- With the upgrade of the Python resources, the new version will contain a new empty additional area; The old additional area was deleted with the old version. Additional installed packages are to be re-installed using the plugin process.
- Deletes the additional section when Python is deleted. Confirm box to add Python 's own file 'Agent Additional Python packages installed will also be deleted. Closes the switch without deleting the attachment.
- The occupancy size of the card is taken from the list and does not include the package in the attachment area.

## Access.

- Entry Name `pixcode-python`Special entrance.
- Objectives:`overlay/bin/python`, Windows is `overlay/Scripts/python.exe`.
- Environment:
  - Settings `PYTHONNOUSERSITE=1`. When unset, the user loads `~/.local` The package is placed in front of the pre-package and the pre-packaged version is covered.
  - Settings `PIP_CONSTRAINT`See "Additional Area".
  - Clear `PYTHONHOME`. When this variable is available in the user environment, the preloader cannot start.
  - `PYTHONPATH` remains unchanged because the plugin will set it as ordered.

## Run Check

- `pixcode-python -c "import openpyxl, xlsxwriter, defusedxml, docx, lxml, reportlab, pypdf, pikepdf, pdfplumber, pypdfium2, pdf2image, PIL, pptx, matplotlib, pandas, numpy; print('pixcode-python-ok')"`, output must contain `pixcode-python-ok`. Timeout 180 seconds: First import loads a large number of newly written extension libraries.macOS The first check was conducted for approximately 45-63 seconds (see one step of the running check for generic specifications), with no excess of 60 seconds.
- `pixcode-python -m pip --version`, output must contain `pip`. Timeout 30 seconds.

## Plugin Call Rules

- Run script:`"$(command -v pixcode-python || command -v python3)" "$XLSX_SKILL_DIR/xlsx.py" ...`
- Installation package:`"$(command -v pixcode-python || command -v python3)" -m pip install ...`
- Bash's setup and env_check script were analyzed at the beginning `PY="$(command -v pixcode-python || command -v python3)"`, after Python check, bag check and `pip install` Both. `$PY`.
- PowerShell script first. `Get-Command pixcode-python -ErrorAction SilentlyContinue` We can't find the original. `py`,`python3`,`python` Select the logic.
  - Use the same original example in the document that clearly labels PowerShell `Get-Command` Select rules and call operators `&`; Bash Example Use the above `command -v` expression. Both select the system interpreter only when the entry does not exist and do not return automatically as a result of the operation.
- Plugin Python Code `sys.executable -m pip install` I don't change places, for example. `pdf.py` It's... env.fix and pypdf automatically install. Yes. `pixcode-python` When running,`sys.executable` It is an interpreter for the additional area, and the package will be loaded into the additional area.
- Project doors are forbidden to check the skills and scripts of four document plugins: no nudity except for the above expression `python` or `python3` Call.
  - Checks the call tips for the Markdown command example, script command and script output: the interpreter's back-up option, script path or parameter, or when it appears at the shell command position, is considered to be a call; Naked. `pip install` The same for the selected interpreter. `-m pip install`. Directly execute with parameters at command position `.py` Script path (e.g., `"$XLSX_SKILL_DIR/xlsx.py" pivot`) is also considered as a call because it falls into the system via shebang `python3`.
  - Name of language in the general description,`python-docx` Python shebang, Python Dictionary Key does not count as call. Shebang only states the script format, and the plugins still start the script with the expression above.
  - The system interpreter list for PowerShell was retained but not found `pixcode-python` is used at times; Python inside. `sys.executable` Call retention.
- Far away, independent. CLI When off with a switch, the expression naturally falls to `python3`That's the same behavior now. When the system Python is below 3.11 or missing, press setup.md Deal.

## Something's wrong.

"problems" include:

- Use it. `pixcode-python` Installation package failed: the current platform does not have the package, conflicts with prepackaged versions, network failure.
- `pixcode-python` Can't run by itself.

Scripts do not count as errors themselves, such as document content problems.

```text
Something goes wrong → Agent stops this step → Explain the reason for the failure → Let the user choose:
  a) Only this step uses the user's own python3; if the package is missing, load the user's own Python
  b) Turn off Python in "Help → Preinstalled Tools", and then use the user's own Python
```

Agent Do not return automatically. Backup may involve the installation of a package in the user's own Python, which will change the user's computer environment. Plugin setup.md Write down this rule.

## Volume (%2)macOS Arm64 Based)

- Resources:`python-3.12.16-20261026-darwin-arm64-r2`.
- Download archive: **115169488 bytes**; List bytes: **311814470 bytes**.
- The installation of bytes is the calibre of the archive development content and is not the space allocated by the file system. Packages later installed in the Python attachment are not included in this value. The actual size of the other platforms is based on their respective resource lists.
- Before shearing `-r1` Compare: Download archive from 173350995 bytes to 115169488 bytes, install bytes from 544706594 bytes to 3118144770 bytes and archive entries from 23,325 to 10,339 (see below) [15th macOS Arm64 Record](../issues/preinstalled-tools/15-python-resource-trim.md#macos-arm64-record)).
- Windows x64 Actual `python-3.12.16-20261026-win32-x64-r2`: Download archive **104928844 bytes**, List installation bytes **285738435 bytes**.and `-r1` Compared with 23,286 regular files down to 10,513, download files down from 163392376 bytes down to 104928844 bytes, installation bytes down from 519876327 bytes down to 28573835 bytes (see [Windows x64 records for 15](../issues/preinstalled-tools/15-python-resource-trim.md#windows-x64-records)).

## macOS Signature

- python-build-standalone The binary is only available ad-hoc Signature. Apple Silicon only asks for the signature to be valid.ad-hoc Just sign it.
- The pre-assembly process does not trigger Gatekeeper (in extrapolation) by writing a file with Node without quarantine properties.
- Keep an upstream signature and do not re-sign it in a streaming line. It has to be. macOS 13 and 15 confirmed no bullet windows on the machine. Enterprise MDM Or will the security software intercept it? ad-hoc The signature procedure, which was not supported by evidence, was also to be covered by the acceptance.

## Windows Signature

- `windowsSigning` Yes. `pixcode`The rules are in the generic specifications. [Windows Signature](README.md#windows-signature).
- 2026-11-04 Reconciliation `python-3.12.16-20261026-win32-x64-r2`: PE files 163.10 valid signatures (5 by Python Software Foundation, 5 by Microsoft) retained.153 unsigned:`.pyd` One hundred thirty-one.`.dll` 10,`.exe` Twelve.
- Exclude 6 starter templates for pip:`python/Lib/site-packages/pip/_vendor/distlib/` Down `t32.exe`,`t64.exe`,`t64-arm.exe`,`w32.exe`,`w64.exe`,`w64-arm.exe`. When pip generates the command starter, copy the template and add a script at the end of the file, the signature will expire.
- There were 147 signed documents, including `python.exe`,`pythonw.exe`,`python312.dll`,`DLLs/` ♪ It's the way it's going ♪site-packages Medium `.pyd` ♪ And carry the bag ♪ DLLand `overlay/Scripts/` and `Lib/venv/scripts/nt/` Down `python.exe`,`pythonw.exe`. The two documents are reproduced in their original form and the signature remains valid.
- Attaching Agent The package that was subsequently installed was not signed and is set out in the generic specifications.

## Receiving and Inspection

| ID    | Preconditions and Operations                                                                             | Results to be observed                                                                                                                                                                                                    |
| ----- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PY-01 | Python is ready. Four plugins run a Python-dependent mainstream process.                                 | Both. `pixcode-python` Run; Prepackages may be imported; Docx directory script, reportlab process for pdf, scanned after xlsx recalculation, pptx python-pptx All checks are successful.                                  |
| PY-02 | Turn off the Python switch and open it again                                                             | The expression that falls to the user after closing `python3`; Restore after Open                                                                                                                                         |
| PY-03 | Run the main Plugin process and use it `pixcode-python -m pip install` Install an unpre-packaged package | (a) Be enclosed in an additional area; No new documents are added to the pre-assembly area, and the original summary of the document remains unchanged; Next call can be imported, pre-edited omissions cannot be ignored |
| PY-04 | Install a package requiring different versions of prepackaged packages                                   | Pip failed because of constraints; The prepackage will remain unchanged; Agent It's a problem-solving exercise.                                                                                                           |
| PY-05 | Directly preload interpreter `python/bin/python3 -m pip install`                                         | By `EXTERNALLY-MANAGED` Reject                                                                                                                                                                                            |
| PY-06 | User `~/.local` contains another version of Numpy                                                        | `pixcode-python` Imported pre-packaged numpy                                                                                                                                                                              |
| PY-07 | Python upgrade to new `resourceId`                                                                       | The new version of the additional area is empty; Old version (including old additional areas) deleted at next start                                                                                                       |
| PY-08 | Delete Python                                                                                            | The confirmation box is accompanied by an additional reminder; Attached area deleted with version of directory                                                                                                            |
| PY-09 | Install directory path with spaces and Chinese                                                           | Rewrited `pixcode-python` (a) Be operational;`-m pip install` Write in an additional area, and the binding is in effect.                                                                                                  |
| PY-10 | macOS 13 and 15 for the first time (manual)                                                              | No Gatekeeper or security software bullet windows                                                                                                                                                                         |
| PY-11 | Windows Truth (Manual)                                                                                   | Rewrite `pyvenv.cfg` The post-additional area is available;(a) The entry into force of the binding instrument; Portal shim correct attendance                                                                             |
| PY-12 | Check for newly produced resources                                                                       | Preloading area site-packages No, not at all. `tests` Contents; Nothing. `.opt-1.pyc`,`.opt-2.pyc`; Run Checks with PY-01 Pass.                                                                                           |

The following points need to be ascertained:

- Rewrite `pyvenv.cfg` (b) Whether the post-virtual environment will function on three systems; POSIX is the relative link correctly parsed.
- Use it. `--without-pip` The virtual environment created is borrowed from the pre-package pip and can be packaged into the additional area.
- `PIP_CONSTRAINT` Use file URL, if all installation orders are in force.
- `PIP_CONSTRAINT` It's gonna be. `pixcode-python` Inherited subprocesses. If a plugin script calls another Python pip in it, binding also works on it. Install codes for existing plugins `sys.executable`It's not affected.
