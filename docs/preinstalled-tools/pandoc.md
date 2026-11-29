# Preloading tool: Pandoc

For general contracts, see [Preloading tool](README.md).

## Role

Docx plugin called in Bash `pandoc` Read Word document contents:`routes/read.md` Medium `-t plain` and `-t markdown`and `routes/edit.md`,`routes/format.md`. Plugin does not use Pandoc to generate delivery files.

`pandoc` It's the front entrance. The name of the command to which the plugin calls remains unchanged. Plugin pressed when command cannot be found [Guide when tools are not available](README.md#plugin-call-rules) Process: The desktop end first shows the Help preload tool, and then the user chooses to wait or continue as it stands.

## Source and Version

- This post is part of our special coverage #GitHubReleases.recipe fixed file URL and SHA-256.
- Each platform takes the latest version of the " System that can run on the lowest support on the desktop ". Official macOS Binary is more demanding from a newer version macOS♪ And so ♪ macOS In an older version:

| Platform               | Version   | Annotations                                                                                                  |
| ---------------------- | --------- | ------------------------------------------------------------------------------------------------------------ |
| darwin-arm64           | 3.1.12.2  | Minimum system 12.0.3.1.12.3 Number of requests                                                              |
| darwin-x64             | 3.8.1     | Minimum system 13.0.3.8.2 Start of claim 15.0                                                                |
| linux-x64, linux-arm64 | 3.13      | Static link, no. GLIBC Request                                                                               |
| win32-x64              | 3.13      | Official zip                                                                                                 |
| win32-arm64            | 3.13(x64) | Officially no arm64 version. Use win32-x64 Resources, run by Windows 11 x 64 simulations;`binaryArch` to x64 |

- The above version of the data is from official binary. Mach-O Head, ultimately subject to recipe and packing checks.
- 2026-11-05 Reproduced `pandoc-3.8.1-darwin-x64-r1`, describes the current 60-second running inspection time frame; The archive is bytes consistent with the original product. Word reading in Chinese is validated by Rosetta; This does not change the rules governing the use of primary resources by arm64 users, nor does it mean that the Intel Mac primary acceptance is complete. See you at the evidence. [13](../issues/preinstalled-tools/13-other-platform-verification.md#macos-x64-resource-completion-2026-11-05).
- conda-forge The new version was simply repackaging the official binary, and the minimum system version was not lower, so it was not needed.
- 3.8.1: The user machine does not necessarily have Rosetta on the arm64 run by Rosetta x 64, and there will be a system hint when installed.
- Do not compile yourself: the cost of maintaining the Haskell tool chain is high. Plugins are used to read content only in Pandoc, and the old version is less risky. The output of each platform is compared with the same sample at the time of acceptance; When differences affect reading, self-compilation is assessed.

## List of resources

| Fields                      | macOS, Linux | Windows      |
| --------------------------- | ------------ | ------------ |
| Access. `pandoc` Objectives | `bin/pandoc` | `pandoc.exe` |
| `rewrite`                   | None         | None         |

- Run check:`pandoc --version`, output must contain `pandoc <Version>`. Timeout 60 seconds: Windows on Defender scan about 240 MB before first execution `pandoc.exe`, 8.6-11.3 seconds (see one step of running inspection of generic specifications), and the original 10 seconds will cause the new installation to fail.
- macOS Official binary belt Devloper ID signature and hardened runtime, remaining unchanged.
- \_Other Organizer`windowsSigning` Yes. `none`. Official `pandoc.exe` There is a valid signature (SignPath Foundation), which remains unchanged. See generic specifications [Windows Signature](README.md#windows-signature).

## Allow

- GPL-2.0-or-later,`COPYRIGHT` The document lists the exceptions and the licences of the static link library. The official compression package is unlicensed and packaged from the corresponding version of the source compression package, which is inserted `LICENSES/`.
- `SOURCES.json` Records the source address and summary. Source Compressor Package Upload to CDN Archiving.
- Fulfilling the obligation of distribution, see [Legal confirmation.](../issues/preinstalled-tools/01-license-review.md).

## Volume (%2)macOS Arm64 Based)

- Resources:`pandoc-3.1.12.2-darwin-arm64-r1`.
- Download archive: **35113160 bytes**; List installation bytes: ** 18132312 bytes**.
- The installation of bytes is the calibre of the archive development content and is not the space allocated by the file system. The actual size of the other platforms is based on their respective resource lists.

## Receiving and Inspection

| ID    | Preconditions and Operations                                                                                         | Results to be observed                                                               |
| ----- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| PD-01 | The same docx samples (in Chinese, tables, tables) are executed on each platform `pandoc -t plain` and `-t markdown` | Complete content; The differences in the output of each platform should be recorded. |
| PD-02 | Close the Pandoc'Agent Use prepackaged version"                                                                      | `command -v pandoc` Point to system version or not found                             |
| PD-03 | macOS 13, real-time running. darwin-x64 and darwin-arm64 Resources (manual)                                          | It's running. There's no system window.                                              |
| PD-04 | Windows arm64 real (manual)                                                                                          | x64 Simulation to run; Press when running check failed `runtime` Report              |
