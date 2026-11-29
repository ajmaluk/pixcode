# 10 — qpdf and Pandoc resources

Status: done

## Parent

[Preloading tool](../../preinstalled-tools/README.md)

## What to build

Output installable qpdf and Pandoc resources. I don't know. Agent Directly in Bash `qpdf` and `pandoc`, the pre-packaged version is used, and the plugins are not modified.

This note is to be created from... conda-forge The public tool to get the package, the Popper resource will be reused. See the rules. [qpdf Specifications](../../preinstalled-tools/qpdf.md) and [Pandoc Specification](../../preinstalled-tools/pandoc.md).

- **conda-forge Public tools** (on the public level of packing):
  - Press fixed filenames and SHA-256 Download the package and unhook the conda package.
  - Press Mach-O, ELF, PE depends on the watch. Closed to solve once during packing, and the result is written in report.
  - Read `info/has_prefix` or `info/paths.json` Parity prefixing metadata to check that the two formats are consistent and only to keep the file generated `rewrite`.
  - Packed up. `info/licenses/` Summarized to `LICENSES/`; Generate by recipe in the package `SOURCES.json`.
  - Permission granted in `share/licenses/` (i) A recipe visible statement when the load path is used; Use fixed official when complete text is missing URL, Size and SHA-256 The additional licence entered does not impersonate the building script as a library licence, nor does it relax the permit ' s lack of door barriers.
- **qpdf converter**: six platforms using the same version, only retained `qpdf` And it depends on the library.
- **Pandoc converter**:
  - The versions of the platforms are based on specifications using the official binary.
  - Windows arm64 uses x64 resources: `platforms` Organisation win32-arm64,`binaryArch` For x64.
  - Allows text to be removed from the same source package. Source Package Inclusion CDN Archived list.
- ** Output**: 2 tools produced in this machine macOS Arm64 Resources. The remaining objectives are to be produced to the extent possible and structural checks are to be performed.

## Acceptance criteria

- [x] The engineering tests for the conda tool cover three types of situations:
  - Rejected if the summary does not match;
  - Packing checks failed when relying on a closed package was missing;
  - `has_prefix` All declared files entered `rewrite`.
- [x] macOS The qpdf of the arm64 was installed with a loopback. Agent Execute decorating, merging, encrypting and repairing commands, which can be checked with pypdf QP-01).
- [x] macOS Pandoc of arm64 is the same docx sample that was installed with loopback `-t plain` and `-t markdown` Output content is complete. The output is kept as a baseline in this vote, and the differences between platforms are compared in 13 (see table 2). PD-01).
- [x] Both resources were checked through full packaging, including "Mach-O The minimum system version is not higher than 13.0".

## Blocked by

- [06 — Rewrite Path and Resign at Installation](06-install-rewrite-and-resign.md)
- [07 — Packing Tool Generic Layer and LibreOffice Resource Re-output](07-packaging-common-and-libreoffice.md)

## Authentication

- Run the affected engineering tests, and the root directory. `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`.
- Switch scene QP-02, PD-02 By [12](12-macos-arm64-full-chain.md) Authentication.

## PD-01 Text Output Baseline

Platform: macOS arm64; Pandoc:3.1.12.2. Sample cases `scripts/preinstalled-tools/pandoc/fixtures/create_samples.py` Generate. Same installation resource, same session Agent Implementation `pandoc <Sample> -t plain` and `-t markdown` Of the three examples, six exit codes were 0 and all the body parts were expected to be retained.

| Example      | DOCX SHA-256                                                       |
| ------------ | ------------------------------------------------------------------ |
| chinese.docx | `b4618da516d489521ac26d0f3d864e5a186cb38350fc393fe425699ceef4b06f` |
| table.docx   | `0372886599d1532fc028cb6be40e363c98baabef36f4aec1d752638d3e387743` |
| list.docx    | `1ab70869c15d3c065d3584a9d86b964aa258856edb8dc71b39c7d4a51a12497c` |

The complete output of the plain is shown below; markdown only adds before each line header `# `, the remaining bytes are the same, and the files end with a line break.

```text
Chinese completeness example

Here is the Chinese paragraph: The contract amount is 123.45 yuan and the delivery date is October 29, 2026.
```

```text
Table sample

  -----------------------------------------------------------------------
  Item Quantity Remarks
  ----------------------- ----------------------- -----------------------
  Apple 2 first row of data

  Paper 17 second row of data
  -----------------------------------------------------------------------
```

```text
List sample

- To-do list A

- To-do item B

1. Step 1: Read the document

2. Step 2: Check the content
```

Boundaries: The first round of examples misusing the Word Title style; Pandoc put it in `meta.title` Default non-standardone plain/markdown It is not exported, so the six headings claim to be unsuccessful. Original DOCX B. Baselines of failure and AST The evidence was retained. Retain the above-mentioned baseline after changing the title of the predefined body to Heading 1, without changing or adding the plugin parameters `-s`. This only supports the integrity of the text template above, and does not mean that all Word styles are fully read with default parameters. Differences in the content of other platforms remain to be compared.

## Comments

- Implementation submission:`bee7ca1e022e1c61b87093a0acb5dd87fa77435a`(Shared upstream diagnostic pathways and architecture templates) `checkedSourceFiles` (a) The original source facts; `f03d1b442740269738535d6b2db72024029a73de`(conda public tools, qpdf/Pandoc Converter, fixed input, sample and specification. Public correction of prefix alternative sources `eaaafdcfb1bdd654e270be21675b22b218b1d30d`, a promissory note has been combined.
- Implemented: root `pnpm typecheck`,`pnpm lint`(0 error, 172 existing warnings)`pnpm architecture:check --changed`(0 violations);`pnpm test:engineering scripts/preinstalled-tools/common scripts/preinstalled-tools/libreoffice scripts/preinstalled-tools/qpdf scripts/preinstalled-tools/pandoc` 9 Documents, 99 adopted. Fixed lock offline installation check, format, diff, relative document link check passed. Project Red and Green Evidence overwhelms summary rejections, rely on omissions, all retention prefixes, double-format conflicts, unpacking boundaries, permit missing / error summaries and systems DLL Boundary.
- Implemented macOS arm64 Actual acceptance and inspection: both resources are physically preloaded utilityProcess Installed directories with spaces and Chinese from loopback, state ready; Agent It's... `NodeExecutionAdapter` Call the preloading tool from a fixed entry at the same session. qpdf Split into 3 single pages and merge, AES-256 Encrypt/decrypt, fix damage startxref, pypdf check page, body and encryption pass. Three for Pandoc. DOCX × plain/markdown Six main text checks were conducted and the exact output was found in the above baseline; The official binary summary is identical after installation and the Apple anchor publisher signature remains valid.
- Two. macOS Arm64 resources are produced twice for certainty, archive size and SHA-256 Unanimously, all manufacturing doors are closed. qpdf highest Mach-O The minimum system version is 11.0 and the Pandoc 12.0, none above 13.0. The archives are as follows:

| Resources                       |      Bytes | SHA-256                                                            |
| ------------------------------- | ---------: | ------------------------------------------------------------------ |
| qpdf-12.4.2-darwin-arm64-r1     |  4,221,220 | `69e99de7fa0dabbfe93edc62555d7fda10b6d40105b1ef5a8122eea989c3d8cc` |
| pandoc-3.1.12.2-darwin-arm64-r1 | 35,113,160 | `9e95dff76042ad0612b9a573d849f5c529d655c53caa705ebce9eedb1d85efa3` |

- Additional structures produced by: qpdf linux-x64(7) ELF highest GLIBC Requesting 2.17); Pandoc darwin-x64(Minimum macOS 13.0), linux-x64, linux-arm64, win32-x64(Significant declaration) win32-arm64). None of these targets have been implemented and the target platform is operational. qpdf The other four targets have only fixed the same 124.2 source input, not produced, not used `.inputs.json` Considers that resources can be installed.
- First failed and modified evidence: codesign inline requirement for Pandoc is missing `=`; qpdf Authentication scripts were initially only stderr, and Agent Merge repair warnings to stdout; Six claims from the Pandoc Tile style; Linux GCC The package lacks a complete licence text; Windows Missing System dbghelp.dll A clear identification and upstream diagnostic path statement. Re-approval of the amendments; No door breaks or original failure baselines were bypassed. GCC The old runtime addition and the fixed official GPL-3.0 Texts are archived and no conclusions are adopted.
- Uncertified: macOS 13 Truth; Not current macOS Natural running of arm64 and comparison of document contents; Windows arm64 Simulation/ingen qpdf; qpdf darwin-x64, linux-arm64, win32-x64, win32-arm64 Actual resource production; Graphical interface switches, system regressions and acceptance of the five tools as a whole at the same session (continued by 12). The promissory note remains unchanged. CLI Product code, not running CLI Independence typecheck/lint/Test. Unuploaded CDN No official catalog, and legal matters and publication are reserved for 01 and 14 respectively.
- Persistence of evidence and resources delivered to integrated missions `10/` Product catalogue: `delivery.json`,`qpdf-reproducibility.json`,`validation/qpdf-results.json`Two. `loopback-*/result.json`,`pandoc-body-baseline.json`,`pandoc-installed-signature.json`,`existing-target-rechecks.json` and `logs/`. In the production of a description `validation.runtime: not-run` Maintains its meaning of "structured results only from the manufacturer" and preserves evidence of real operations separately.

- 2026-10-30 review amendment `909c0c9947c`: Old conda permission no longer relies on POSIX String suffix to compare the same host path to avoid Windows generation `LICENSES/<component>/../license.txt` rejected by schema after. Limited Windows path/ FS folder failed to recreate first, then authenticate genuine permission copying with `SOURCES.json` Success; The relevant conda 16 were adopted and the rule was rejected without permission, source and summary. The proof is... macOS on Windows Path Simulation, not original Windows production or running. (a) Resources that are not rewritten and re-downloaded; Root type, Lint, structure and affected engineering inspection passed.
