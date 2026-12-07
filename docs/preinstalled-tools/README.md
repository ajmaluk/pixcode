# Preloading tool

Status: ready-for-agent

2026-10-29: This paper is a generic specification of pre-assembly tools and replaces [01 — LibreOffice preload](../issues/document-tool-preinstall/01-libreoffice-preinstall.md) In public contracts. Design decisions have been confirmed item by item and 2026-10-29 users have passed. I'll see you at the execution. [02～14](../issues/preinstalled-tools/02-agent-bin-entry-libreoffice.md). This article is also a local Issue and does not contain a duplicate text.

| Specifications                                                                               | Contents                                                                      |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| [Python](python.md)                                                                          | Interpreters, prepackages, attachments, plugin call writing                   |
| [LibreOffice](libreoffice.md)                                                                | Official package conversions, package fonts, plugins, unified entrances       |
| [Poppler](poppler.md)                                                                        | pdftoppm etc. commands, rewrite paths and font configurations at installation |
| [Pandoc](pandoc.md)                                                                          | Official binary, platform versions                                            |
| [qpdf](qpdf.md)                                                                              | conda-forge Source                                                            |
| [Agent Side entrance.](../../apps/pixcode-cli/docs/design/v2/preinstalled-document-tools.md) | `PIXCODE_PREINSTALLED_TOOLS_AVAILABLE`, PATH And Bash.                        |
| [Document-type official plugin](../document-skills-plugin.md)                                | Plugin source and dependencies                                                |
| [Legal confirmation.](../issues/preinstalled-tools/01-license-review.md)                     | To-do before resource enters official catalog                                 |

## Objective

Document plugins rely on Python, Popper, Pandoc, qpdf and LibreOffice. These procedures may not be available on the user computer. Agent Installing them midway will slow down and make them vulnerable to failure.

PixCode We'll prepare these procedures from the back of the plane. Agent Use. There are only three rules:

1. A pre-packaged version of a tool is ready and the tool is "Agent Use prepackaged version to open: Agent With pre-packaged versions.
2. Otherwise: Agent Use the program that already exists on this computer.
3. Neither: the plugin first suggests that the pre-packaged version is not ready or closed, and then the user chooses to wait for the pre-package or to process the plugin as it was (e.g. by setup.md Installation). The five tools are consistent.

Preloading does not replace the tools and libraries on which the plugin depends, e.g. does not replace Python packages for plugins with other packages. The call writing of the plugin and the guidance of the tool when it is missing can be modified.

When you add a tool, only the catalog entries, resource converters and tool specifications are added, without changing the code of the pre-assembled link. A branch written by a tool name does not appear in the chain code.

## Current tool

| toolId        | Display Name | Access.                                      | Entry mode      | Specifications                   |
| ------------- | ------------ | -------------------------------------------- | --------------- | -------------------------------- |
| `python`      | Python       | `pixcode-python`                             | Special purpose | [python.md](python.md)           |
| `qpdf`        | qpdf         | `qpdf`                                       | First.          | [qpdf.md](qpdf.md)               |
| `pandoc`      | Pandoc       | `pandoc`                                     | First.          | [pandoc.md](pandoc.md)           |
| `poppler`     | Poppler      | `pdftoppm`,`pdftotext`,`pdfimages`,`pdfinfo` | First.          | [poppler.md](poppler.md)         |
| `libreoffice` | LibreOffice  | `pixcode-soffice`                            | Special purpose | [libreoffice.md](libreoffice.md) |

The order of the table is the catalog order, the dialogue box card order and the automatic preparation order. Python ranks first because both the plugin script and the LibreOffice unified entrance are required to use it. The rest, by volume, ranged from small to large.

Selection rules: The main process of the plugin is actually called by the relying preload, even if the plugin is not listed or installed. The plugin states that the optional dependency "Quest the user before loading" is not pre-packaged. Outside the scope, see "not in the current period".

## Terminology

- ** Tools**: a set of relevant procedures, used `toolId` Marking, for example `poppler`.
- **Resource**: a fixed version of a tool archived on a set of platforms, used `resourceId` Identification.`resourceId` The corresponding content remains unchanged; Content changes have to be new `resourceId`.
- **catalog**: list of tools and resources built with App.
- ** Entrance**: fixed access catalogue `bin/` A small script to transfer the call to the preloader.
  - ** Pre-entry**: entry name is the same as the system command name, e.g. `pdftoppm`.`bin/` Line up. Agent PATH At the top, so... Agent Find it first.
  - ** Dedicated entrance**: entrance name belt `pixcode-` Prefixes, for example `pixcode-python`. It is only used when the plugin is called visible, and does not change the user's `python3`.
- ** Issued identity**:`production`,`preview`,`development`. Each published identity uses a separate root directory. The identity is determined by the runtime environment and the regulation flavor, not by the back-end environment.
- ** Installation record**:`tools/<toolId>/installation.json`. It is the only fact that this tool is currently in its version.
- ** Auto preload**: global switches, default on. Determines whether App is automatically prepared on startup.
- **Agent Use pre-assessed version**: One switch for each tool, with default access. Decision Agent Whether to use a pre-packaged version of this tool.

## Factual sources and derivatives

```text
Single source of truth (written only by the preinstalled process) Derived results (preinstalled process rebuilds left)
catalog (built-in in App, read-only) ──► Target resources of each tool
Settings: Automatic pre-installation ──► Whether to queue for preparation when the app starts
Settings: "Use pre-installed version of Agent" for each tool ─┐
Installation record tools/<id>/installation.json ─┴► Entry of the tool in bin/
                                          Entry exists = record is valid and switch is on
Agent PATH = bin/ + original PATH ← Host is injected once when starting the Agent and remains unchanged thereafter.
```

- The entry is driven only by " Install Record + Switch ", and does not read catalog. Upon an upgrade, the entry for the old version remains valid until the new version is ready (see Upgrade).
- Installs a record-keeping access definition. The definition of entry is copied from the resource list at the time of publication, so the old version of the entry is still generated as defined in the old version.
- Main, Host and UI do not save the second fact of " installed " or " switch ".

## Contents

```text
<data root>/.pixcode/preinstalled-tools/<publish-as>/
├─ bin/ fixed entry directory, written only by the pre-installation process
│   pdftoppm pdftotext pdfimages pdfinfo qpdf pandoc pixcode-python pixcode-soffice
│ (Each entry on Windows is <name>.exe and <name>.shim, and .retired/)
└─ tools/<toolId>/
    ├─ installation.json installation record, that is, the release point
    ├─ versions/<resourceId>/ version directory: decompressed resources
    └─ staging/ temporary area
```

- The data root is the user home directory by default; The rules for customised data directories remain unchanged.
- There is no App version in the path. The goal of a tool when an app is upgraded `resourceId` No change. Re-use already installed and do not re-download.
- The sub-trees of each tool are independent of each other. Preparation, clean-up, deletion and occupancy inspections only serve this tool.
- The written directory required by the tool is placed in your own version of the directory, which is created and deleted with the version. For example, the additional area of ​​Python, see [Python Specification](python.md#additional-area).

## Catalog and Resource List

Catalog is a list of tools. Every tool has `toolId`,`displayName` and a number of resources. The list of fields for each resource is as follows.

| Fields                          | Meaning                                                                                                                                                          |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `toolId`,`resourceId`,`version` | Resource identity                                                                                                                                                |
| `platforms`                     | Apply platform list, each of which is `{platform, arch}`                                                                                                         |
| `binaryArch`                    | The structure of the process itself. Could be different from the applicable platform, e.g. x64 resource declaration to Windows arm64, run on a system simulation |
| `archive`                       | Format fixed to `tar.gz`; bytes, SHA-256,`path`(relative to downloading base site) POSIX Path, see Download Address)                                             |
| `installedSizeBytes`            | Bytes after depression, which is also the upper limit when depressed                                                                                             |
| `requiredFiles`                 | The relative path that must exist after installation must include all entry targets                                                                              |
| `rewrite`                       | Optional. Files to be rewrited at installation:`{path, placeholder, mode}`,`mode` Yes. `text`,`binary` or `binary-dir-prefix`                                    |
| `entries`                       | List of entry points:`{name, target, args, env}`.`env` Every one is... `set`,`default`(effective only when the caller is not set) or `unset`                     |
| `runtimeChecks`                 | Run a check list, at least one:`{entry, args, expectedOutput, timeoutMs}`                                                                                        |

Path fields are in resource POSIX Relative path, no free slots,`.`,`..`, backslash or disc.`args` and `env` The following placeholders can be used and replaced by pre-assembly processes when used:

| Placeholder                             | Value                                                                                                 |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `${INSTALL_DIR}`,`${INSTALL_DIR_URL}`   | The absolute path of the version directory, and its file URL                                          |
| `${CHECK_TEMP_DIR}`,`${CHECK_TEMP_URL}` | Check independently created temporary directories and their file for each run URL, delete after check |

`entries[].target` is the path to the version directory.`env` For each use `{name, action, value}`,`action` Yes. `set` or `default`;`unset` Use `{name, action}`No, I don't. `value`.`archive` Use `format`,`sizeBytes`,`sha256` and `path` field.

Catalog verify:

- `toolId` (a) Unique; The same tool has at most only one resource on the same platform.
- All tools have different entry names. Name `pixcode-` The opening is the special entrance and the rest is the front entrance.
- `requiredFiles` Include all entry targets;`runtimeChecks[].entry` It must be the portal to this resource.
- Catalog only accepts `archive.path`, does not accept a complete download address, a visible download list or geographical grouping.

### Download Address

Catalog does not write a full address. Downloading address by Main `archive.path` Could not close temporary folder:%s

```text
Candidate address = <base address>/<archive.path> (path is URL-encoded by segment)

Base address list:
  PIXCODE_PREINSTALLED_TOOLS_CDN_BASE_URL is set ──► Just use it (comma separated, in writing order)
  Not set ──► https://cdn-zcode.z.ai/zcode/preinstalled-tools
```

- 2026-12-05: The site domain `pixcode.uthakkan.in` only serves the marketing site and returns 404 for `/releases/preinstalled-tools/*`; the default points back at the legacy asset CDN that actually hosts the published archives. Deployments can still override the base.
- Historical (2026-11-06): User confirmed the default was only `pixcode.uthakkan.in`, no longer selected by language or time zone CDN. The candidate in the overwrite variable is still tried in configuration order, and only the first location is reserved for the duplicate base site. The 2026-12-05 note above supersedes the default host.
- Rules don't distinguish. `PIXCODE_ENV` And publish the identity. Start an App preset when downloading from an Intranet or other server is required `PIXCODE_PREINSTALLED_TOOLS_CDN_BASE_URL`. It's with `PIXCODE_REMOTE_ASSET_CDN_BASE_URL` Independence of each other: Remote resources divided into directories by App version, pre-assessed resources by `resourceId` subdirectories.
- When a variable contains an invalid address (not https or https, e. g. missing protocol), the tool description is routinely taken from the catalog and the target of all the tools is `null`Main wrote the wrong log; Do not go back to the official base site and avoid using the public network silently when the settings are wrong. This does not mean that the tool has been removed from the catalog: the installed version, the entrance and the Python attachment remain unchanged and is shown as " no target but installed version ". `ready`.
- The structure of the server catalogue is determined by the issuance of an order, see "Resource Production and Dissemination". Official CDN Use the same structure as the Intranet server so the same catalog can be downloaded.

### List of built-in resources (2026-11-06)

Confirm that access has been uploaded and checked for oversized, SHA-256 and CDN Accessible 15 archives.`catalog.json` Retains the identity, platform, running check, routing and summary of the resource description as the App builds it; Only by issuing rules `archive.path`, do not download the remote list on startup.

| Tools       | macOS arm64                               | macOS x64                               | Windows x64                            |
| ----------- | ----------------------------------------- | --------------------------------------- | -------------------------------------- |
| Python      | `python-3.12.16-20261026-darwin-arm64-r1` | `python-3.12.16-20261026-darwin-x64-r2` | `python-3.12.16-20261026-win32-x64-r2` |
| qpdf        | `qpdf-12.4.2-darwin-arm64-r1`             | `qpdf-12.4.2-darwin-x64-r1`             | `qpdf-12.4.2-win32-x64-r1`             |
| Pandoc      | `pandoc-3.1.12.2-darwin-arm64-r1`         | `pandoc-3.8.1-darwin-x64-r1`            | `pandoc-3.13-win32-x64-r1`             |
| Poppler     | `poppler-26.10.0-darwin-arm64-r2`         | `poppler-26.10.0-darwin-x64-r1`         | `poppler-26.10.0-win32-x64-r1`         |
| LibreOffice | `libreoffice-26.8.1-darwin-arm64-r2`      | `libreoffice-26.8.1-darwin-x64-r2`      | `libreoffice-26.8.1-win32-x64-r3`      |

- Platform selection based only on resources stated `platforms`. Windows arm64 only x64 analog entries for Pandoc, Popper; This batch does not have Linux resources and does not project targets for missing platforms.
- Reuse existing serial preparation, size and size SHA-256 The verification, operational inspection and atomic installation records are published without adding another installation path.
- Normal E2E (a) A list of empty resources that are visibly injected into the five tools; Resource category E2E Use their respective clips. Only real. CDN Accept and accept examples using built-in lists and defaults CDN, to avoid bulk downloading of unrelated tests at start-up.
- CDN Byte reconciliations are not a substitute for original acceptances or legal findings of each platform; Existing relevant to-do status maintained.

Approximate:

- Main read the built-in catalog on App startup, press the current `process.platform` and `process.arch` Resources are selected for each tool, with no resource target for the tool `null`.
- Main generates download addresses by previous section.
- Main gives the assembly results to the pre-assembly process. Host does not receive catalog, nor waits for this step.
- Inline catalog to retain five tool descriptions for the current period; Use of empty tools without available resources `resources`, does not leave an example address or unverified resource identity. The 'no published resources ' of this article does not mean that a separate UI tool list is created.
- Only open E2E Compiles the construction of switches.`PIXCODE_E2E_PREINSTALLED_TOOLS_CATALOG` You can overwrite the built-in catalog. Production construction ignores this variable even if it inherits it.
- The list is not available when the catalog itself is not readable or verified: Main writes an error log and the list of tools given to the prefilling process is not available, rather than an empty list. The tool is unknown and the pre-assembly process does not clear the main entrance or remove any catalogue of tools; dialogue box does not have a tool card. The next available start of the list is aligned with the normal rules. Empty list only means that there is no tool.

## Process and Status

The pre-assembly process follows the first design:

- It's an independent resident. utilityProcess. Main pulls it up on App start, advises it to close when you exit, and forwards the message between the window and it. Main does not save preload status.
- It is not in Host because Host created and destroyed with the window, and this machine tool does not belong to any workspace. It's not in Scheduler either, because Scheduler doesn't have a hair. HTTP, the download failure cannot be accompanied by a stop time job.
- When it accidentally exits after the initialization of the report, Main pulls it back up. New process cleaning, rechecking disks, but not automatically downloading.
- It is considered to have failed to start when it exits before the initialization of the report is completed (e.g. when the installation package damage has failed to load the module). Main does not pull it up anymore, waiting and subsequent queries and operations end with an error until the next App starts. An immediate rebooting can only lead to an unlimited start-up cycle.dialogue box, see "UI ".
- Only open E2E Compiles the construction of switches.`PIXCODE_E2E_PREINSTALLED_TOOLS_EXIT_BEFORE_INIT=1` Allow preloading process to exit before initialization and to verify the previous one (PT-30, PT-31). Production construction ignores this variable even if it inherits it.
- The directory or set-up failure at the time of initialization remains in the process, as demonstrated by the failed state of re-trying, and the process does not exit and does not recur.

Within the process:

```text
Preinstallation process (one per publishing identity)
├─ Settings: Automatic pre-installation, "Agent use pre-installed version" for each tool
├─ Prepare queue: serial, only execute one tool at a time
├─ owner[python] status, operation in progress, deletion
├─ owner[qpdf] … Same as above
└─ Entry maintenance: Press "Installation Record + Switch" to write bin/
        ▲ Command {type, toolId} │ Complete status {autoInstallEnabled, tools[]}
        └──────────── Main Forward ◄──────────┘──► Dialog box
```

State of each tool:

| Fields            | Meaning                                                                                                                                                                                                                                                                                  |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `toolId`          | Tool Identity                                                                                                                                                                                                                                                                            |
| `target`          | Target resources:`resourceId`,`version`,`archiveSizeBytes`,`installedSizeBytes`; In resourceless `null`                                                                                                                                                                                  |
| `installed`       | Installed resources:`resourceId`,`version`,`installedSizeBytes`; Not installed `null`                                                                                                                                                                                                    |
| `status`          | `ready`: What has been installed is the target, or there is no target but there is an installed version.`not-installed`: The target is not installed and an old version may be installed at this time.`preparing`: Targets are in line or in preparation.`failed`: Last prepared failure |
| `phase`           | `queued`,`downloading`,`verifying`,`extracting`,`checking`                                                                                                                                                                                                                               |
| `downloadedBytes` | Number of bytes downloaded during download                                                                                                                                                                                                                                               |
| `error`           | `network`,`interrupted`,`disk-space`,`checksum`,`extract`,`runtime`,`unsupported`                                                                                                                                                                                                        |
| `deletionBlocked` | The most recent deletion was rejected for occupation.                                                                                                                                                                                                                                    |
| `agentEnabled`    | The tool's "Agent Use pre-assembly version switch                                                                                                                                                                                                                                        |
| `entryOutOfSync`  | The entrance has not yet been aligned with the facts that have been preserved; Be independent of pre-prepared error and clear after successful alignment                                                                                                                                 |

Command:`set-auto-install {enabled}`,`set-agent-enabled {toolId, enabled}`,`sync-entries {toolId}`,`prepare {toolId}`,`cancel {toolId}`,`delete {toolId}`. Preload, Main and preloading processes are verified according to schema; Only the main window can send the command.

- Any change is pushed to the full state. Window subscriptions and queries for initial snapshots; After receiving the push, ignore the late initial snapshot. The command reply does not overwrite the delivery state.
- Both switches are stored in the current setup and are written only by preloading process: Auto preload continued `preinstalledToolsAutoInstall`; Add switches for each tool `preinstalledToolsAgentDisabled`The content is closed. `toolId` list, default is all on. Saves the existing settings Queue. Updates the only switch value in the memory as soon as it is saved successfully, then aligns the entry and pushes the status; The entry IO failed to restore the old switch value. Saves the original value when saving failed, prompts in the dialogue box to try again, without playing Toast.

## Ready.

### Line

- When the real App starts and automatically preloads, add the target's uninstalled tool to the queue in the catalog order. This is also the case when the user opens the automatic preload switch. The pre-assembly process is not automatically queued after collapse and restarts.
- Adds the tool to the queue when the user point " downloads " updates " or " retrys ". Repeat the request to join the existing in-transit operation and not repeat the download.
- Queue at a time to implement only one tool, so as not to cover both bandwidth and disks, and to make space checks more accurate.
- The "cancelled downloads" affect the tool only: it is suspended as it is being implemented and moved out of the queue. Other tools continue.
- Closing the automatic preload does not cancel the queued or ongoing preparation, but only affects the subsequent App start.
- Delete the request and wait for the tool to be executed after it has been put into operation.

### Installation services

```text
Queue → Download (including verification) → Unzip → Rewrite and resign → Move to version directory → Run check → Write installation record → Write entry
                                                                     ▲The only publishing point
Failure or cancellation before release: delete this version directory and staging; the old installed version will not be affected and continue to be used.
Entry alignment failure after release: retain records and version directories, mark entryOutOfSync, and wait for retry or next entry maintenance
```

1. ** Platform inspection**: the current platform is not available `platforms`, Report before downloading `unsupported`.
2. ** Space inspection**: the available space to read the file system in which the statusing is located requires at least the sum of the number of bytes in the archive and the number of decompressed bytes. At any stage. ENOSPCAll reports. `disk-space`, is not covered by a stage error.
3. ** Download**: Follow the first download rule.
   - Each time preparing to create a new host network adapter, read the current agent, noProxy and custom CA. This network setup is shared with all candidate addresses prepared for the same time. Try read again next time.
   - Try a candidate address in the order in which it is scheduled. Each candidate writes a new temporary file from zero and recalculates, SHA-256 And progress. If you fail, clean up and try the next one. Cancel immediately.
   - When all the candidates failed, the most profound error in the report was the failure to verify priority over the interruption and the failure of the connection. Each failure is recorded separately in the log.
   - Response to normal end but not the same size or summary, yes `checksum`; The response was interrupted, yes. `interrupted`.
   - Don't continue. After cancellation, failure or withdrawal, the next time starts from scratch.
4. ** free pressure**: current decompression tar.gz. Keeps the symbol link and the enforceable permissions. Rejects the cross-border path, the link to the resource and the type of unsupported entry. Expand bytes Over `installedSizeBytes` Times fail. Reporting when format or path is illegal `extract`.
5. ** Required documents**:`requiredFiles` Report when Missing `checksum`.
6. ** Rewritten and resigned**:
   - Yeah. `rewrite`, replaces the placeholder with the absolute path of the final version of the directory.`binary` Keep every mode NUL End the full suffix of the string, replace all placeholders, fill the original length with 0 bytes at the end of the entire paragraph, and not insert it after the path prefix NUL. Not at the end of the file NUL, at the end of the document. Length Press UTF-8 Byte calculations; Version directory path report when it is longer than placeholder `unsupported`, and write two bytes in the log.`text` mode.
   - `binary-dir-prefix` Mode to change placeholder position to the absolute path of the version of the directory, use `/` Fills the original length of the placeholder, does not move the suffix and does not write 0 byte. Every placeholder must be behind `/`, NUL or end of file, otherwise packing failed. Only visible file-by-file statements in recipe, converter not available `has_prefix` or the automatic choice of equivalent metadata; Keep the original without a declaration `binary` Mode. The Windows resource for the current period cannot state the pattern and the package failed when the declaration is made. Length in excess of sum macOS Resign rules and `binary` Same.
   - Yes. macOS Yes, it's been changed. Mach-O Use the file `codesign --force --sign -` Redo. ad-hoc Signature. The unredacted document retains the upstream signature.
   - No statement. `rewrite` Resources skip this step.
7. ** Move to version directory**: rename the contents of statusing to `versions/<resourceId>`. If there are any recorded residues in the target position, an occupation check is performed before they are removed.
   - Windows Up, rename back `EPERM`,`EBUSY` or `EACCES`, wait and try again: the waiting period doubles from 50 milliseconds to a maximum of 2 seconds once and a maximum of 15 seconds from the first failure. Each time you retest a warn log, including the number of errors, the number of times and the time you have waited. This period will be cancelled and immediately suspended.15 seconds to fail, report the original error. `runtime`. Other errors and other platforms are not retried.
   - Reason: The entire directory cannot be renamed as long as one file in Windows ' directory is opened by another program and is not allowed to be deleted when it is opened. The security software will open new files for scanning within a period of time after they are written.2026-11-05 On a Windows 11 x64 module containing the Defense and Flying Company Safety Modules of the Golden Hills, it was determined that Popper had failed at this step four times. `EPERM`; The same archive was depressed in 2 seconds before changing name, and the Popperer 5 times 3 times, qpdf 5 times failed 5 times, all successfully after retrying and waiting for a maximum of 1594 ms. The fact that the immediate change of name took place 10 times meant that the occupancy started later than written, making it easier for the resources that took longer to decompress them. Whether it is a document or a catalogue that is occupied or occupied by which procedure is not directly evidenced. See worksheets. ZCT-2118196504844603392.
8. ** Run-check**: perform every check by entry definition. The goal, parameters and environment are exactly the same as the entrance.`${CHECK_TEMP_*}` Points to a provisional directory for this inspection. Stdout must be included when merged with stderr `expectedOutput`. Timeout, non-zero exit or output discrepancies reported `runtime`This includes resources that operate through the simulation of systems. Both cancel and overtime end the whole process tree: macOS and Linux check to start in an independent process group and close the whole process group over or off because of the entrance `exec` When the target is set, only the direct child process will leave its offspring behind (e.g. Linux LibreOffice) `soffice.bin`); Windows entrance is shim, after shim, its target ends with its offspring (see [Windows entrance shim](windows-entry-shim.md#windows-entrance-shim)). Call back after stdout closes with stderr and then cleans up. Future generations who have volunteered to leave the group of the process are excluded. Failed Log Record Resources `binaryArch` and the structure of the aircraft `hostArch`, allows for post-export logs to be followed; It is not assumed that the simulation is supported on the basis of these failures, nor does it distinguish errors by tool.
   - `timeoutMs` The system ' s first security check of new documents must be accommodated.macOS The first time you load a newly written program and library is checked individually, and the process stops at the stage of the dyld map library without output.2026-10-30 macOS 26.5.2 (arm64) from: Popper `pdftoppm -v` First about 21-24 seconds, again 0.02 seconds; Python import check first about 45-63 seconds, again about 1.8 seconds. The results of the check are cached by document and remain valid after the renaming of the catalogue.
   - Windows Microsoft Defender real-time protection scans the full file for the first time on the newly written large program, during which the process is not started.2026-11-03 from Windows 11 (x64, Defender Default Settings): Pandoc `pandoc.exe`(approximately 240 MB) Operation checks sometimes take about 0.24 seconds, sometimes 9.2-10.04 seconds; The corresponding scan of the Diffender log records is 8593-11128 ms. The end time corresponds to the end of the inspection. The original 10-second cap thus occasionally fails. It is not confirmed when the scan was skipped and whether the scan results were still valid after the change of name.
   - The check is running in the final version of the directory, so after the check, the entry is called for the first time without waiting for a system check. Don't make another preheat.
9. ** Published **: Installation records are first written in "Temporary file + name", rename with the same retest rule as step 7. The installation record is the only posting point. The common function then aligns the portal to the tool by the full amount of the installed record and the saved switch; Closes the entry and opens the entry with a written entry. Failed to align entry only `entryOutOfSync`, the released installation is not withdrawn.
10. ** End of session**: delete status. The end of the release failed to withdraw the released installation.

Phase corresponds to UI: Step 3 Yes `downloading`Summary check. `verifying`- Step 4-7. - Yes. `extracting`Step eight. Yes. `checking`.

Install record fields:`schemaVersion`,`toolId`,`resourceId`,`version`,`platform`,`arch`,`installationDir`,`installedSizeBytes`,`requiredFiles`,`entries`(Definition of entry in resource list, placeholders replaced when writing)`installedAt`.of which `installedSizeBytes`,`requiredFiles` and `entries` The resource list was copied from the time it was issued, so App was able to reconcile and use the old version after it was upgraded. Strictly verify the schema while reading and check `installationDir` Yes. `versions/<resourceId>`in the records `requiredFiles` It's all there.

### Order of cancellation and release

Follow the first rule:

- There was no delay between the last cancellation of the inspection and the release of the access.
- The issuance of access was cancelled without delay. The cancellation that overlaps with it is ranked after its outcome: successful writing remains ready; If you fail to write, you report the real failure and clean up.
- Cancel the operation and suspend it upon arrival prior to the access release; Clean-up is completed and the old operation is released before the uninstalled state is pushed and subsequent re-tests are avoided to join the cancelled operation.
- The late progress, error or completion message of the old operation does not override the status of the new operation.

## Upgrade

Before the new version is ready, Agent Continues to use older versions already installed.

```text
Old App: python record = r1, entry pixcode-python → r1
New App: The target of python in the catalog = r2, and the targets of other tools remain unchanged.
  Rest of tools: record = target → do nothing, entry is always available
  python: record r1 ≠ target r2 → status = not-installed, installed = r1
     Automatic pre-installation is on → queued to prepare r2; off → wait for the user to click "Update"
     During preparation: the entrance still points to r1, and the Agent is used as usual
     r2 release: atomic replacement installation record → rewrite pixcode-python to point to r2
     The next time the real app is started: delete the version directory of r1 (if any process occupies it, keep it until later)
```

- When the new version fails, the old version continues to be available, and the card displays both the reason for the failure and the version currently in use.
- The old version used during the upgrade was not accepted and accepted by the new App plugin. If the new plugin relies on a new version of the functionality, the call will fail and the call will be reversed by the plugin: LibreOffice to rerun the system version, press Python [Python Specification](python.md#When there is a problem)Deal.
- This Article replaces 01 Decision #12.

## Access.

### Injection

- Desktop Local Host Starter Agent ♪ When, put ♪ `<publish root>/bin` Add Agent PATH ♪ In the front and inject ♪ `PIXCODE_PREINSTALLED_TOOLS_AVAILABLE=1`. Paths are calculated by the data root and release identity according to fixed rules and do not depend on catalog or wait for the preloading process.
- The desktop of this machine is always injected. When resources are not available for the current platform, the plugin may still indicate " Help preloading tool ", which is displayed in the dialogue box.
- Remote working area (%2)SSH, WSL, Docker, Web service provider and independence CLI Don't inject. Agent Process management uses only the values given by the executionend Host at the spawn border and does not inherit the same name as the shell or deployment command.
- Agent I'll see you later. [Agent Side entrance.](../../apps/pixcode-cli/docs/design/v2/preinstalled-document-tools.md).

### Entry file

- When alignment is successful, the entrance exists when and only when the installation record of the tool is checked, and "Agent Use pre-assembled version of the switch to open. Temporary differences due to IO failure `entryOutOfSync` It was made clear that the derivative result was not treated as the fact of a second switch.
- The content of the entry is generated by the definition of the entry in the installation record, with the target using an absolute path.
- POSIX: a sh script, settings `env` Later. `exec` Run Target and Add `args`, re-advertise the caller parameters.
- Windows: Each entry is a shim executable `<name>.exe` Add a profile `<name>.shim`.him reads configuration, sets the environment, starts the target, returns the exit code of the target. All Callers (Git Bash, PowerShell, cmd, Python list parameters, Node) `execFile`, MCP It's... cross-spawnIt's all found in a normal implementable document. No sh entrance and `.cmd`. Configure format, shim behavior, write and undo [Windows entrance shim](windows-entry-shim.md).
- Each entry file is written with " Temporary file + name ". Running on Windows `.exe` You can't be covered, you can't remove it, you can't replace it. See. [Windows entrance shim](windows-entry-shim.md#bin-directory-and-access-maintenance).

### Maintenance

| Events                        | Entry Operations                                                                                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Initialize preloading process | Full re-establishment by " Install Record + Switches " of each tool: Write to the due entry and remove redundant files. Record unreconciled tool does not keep entry |
| Release a new version         | Write installation records first, and then align the portal to the full amount of the saved switch (writing when open, undoing when off)                             |
| Closes a switch on a tool     | Remove access to this tool after saving settings                                                                                                                     |
| Opens a switch on a tool      | Write entry if there is a valid record after saving settings                                                                                                         |
| Delete                        | Deleting the entrance and doing other things (see "Deleting and cleaning")                                                                                           |

- Publishs, switches, initializes and retrys to share a function that aligns a single tool entry in full with the " Installation Record + Saved Switch "; The settings and removal of the failed tags are performed in this function without maintaining a different copy of the switch by event.
- Do not roll back to install records or switch settings when the entry has failed to write or remove. Preload the tool to be marked `entryOutOfSync` And send a complete state, no more preparation failed. `error`.
- Card prompt "Switches saved, but not yet effective, please try again., which provides a stand-alone " try again " button without replacing the original download, update or delete button; The Chinese-English version enters internationalized resources and does not expose the term "entry point" to users. Log recording tool, failed orientation and IO error.
- Retry Command `sync-entries {toolId}` Rebuild access to the tool, without downloading or changing settings, only by installing records and saving switches. The markings are removed from any subsequent access maintenance success; Unscheduled automatic re-trying and subsequent release, upgrading or initialization of natural restoration must also use saved values.
- When the first step to remove the entry fails, delete the suspension, install records and versions of the directory to be kept and display the same hint. The order of successful path, occupancy check, release and version recovery remains the same.

Writing sequence ensures that when any step collapses, the worst result is the absence of an entry point, which does not point to the deleted program. The next initial reconstruction can be restored. This is ensured by the order of writing and does not depend on waiting time.

### Scope of entry into force

- Every Bash command opens a new shell. Press again. PATH Find the program. So the additions and deletions from the entrance Agent The next command is effective, as are open sessions, which do not need to be restarted. Agent.
- The command that is running is not affected. If the same program is called repeatedly within a command, shell may have cached the old path; When the entrance is removed, this call will fail and the next order will return to normal.
- Coverage: Agent ♪ Bash and backstage ♪ ♪ Bash, hooks, ♪Agent Started MCP stdio services (inheritance) Agent Environment, MCP Configure Self-Setting PATH except from time to time) and the subprocesses they initiate, e. g. pdf2image `pdftoppm`.
- Do not cover: App's terminal panel, remote workspace, Web server, stand-alone CLI.

### Known risks, need to be measured.

- Windows Git Bash login program changes PATH In the order (specified), CLI Resume in snapshots and back paths `<bin>` Top of the line, see. [Agent Side entrance.](../../apps/pixcode-cli/docs/design/v2/preinstalled-document-tools.md).
- Other shell commands back when Bashir failed to create snapshots `-c -l` Execute, rc file may change order (in extrapolation).
- Windows Original `.cmd` The entrance has two problems on the real machine: it can't be found without a shell caller. Runs the caller to exit code 1 when removing the entry. Change to shim as confirmed by the user for reasons and results [Windows entrance shim](windows-entry-shim.md#Why change). The parameters of shim are faxed, exit code, drop-off and end-of-process tree and are validated on the Windows Truth machine according to the acceptance form of the document.

## Delete and Clear

### Delete

```text
The user deletes a tool (after confirmation in the confirmation box)
 1. Delete the entry of the tool in bin/ → use the system version for new calls instead
 2. Check the process occupancy: the program path is the user's process in the version directory
    ├─Occupied or unable to confirm →Restore the entrance; the status is maintained, and the card prompts "is being used by Agent"
    └─ No occupation → 3. Delete installation record → 4. Delete version directory
```

- Deletes only for this tool, recycling all its versions of the directory. Deletes do not change two switches.
- The preparation, deletion and clean-up of the same tool is executed by the owner line of the tool. App Runs a single instance, each posting identity has only one pre-assembly process and therefore does not need a lock or tag on the disk.
- Process occupancy check follows the first test: macOS Use it. `lsof` Check mapping, Linux reading `/proc/<pid>/exe`, Windows readable path to the process. The timeout or failure of the probe is considered to be "unconfirmable" and cannot be allowed to be deleted.
  - Windows exceptions: system processes and powering processes cannot read paths (e.g. input methods) `ctfmon`This type of process is permanent and cannot always be considered "unconfirmable", otherwise the tool will never be deleted. This compares process names: the same name (without case-sensitive) as a document in a version of the directory is occupied; Otherwise it doesn't count. Legacy risk: does not cover processes where path is not read and the program has been renamed.
  - Linux exceptions: ssh-agent This type of non-restorablenon-dumpable) This user process, read `exe` Rejected (%2)EACCES). It's time to read. `/proc/<pid>/cmdline` argv [0]: it is an absolute path and falls within the version directory according to the true path, even if occupied; Otherwise it doesn't count. Use absolute path for entry. `exec` object, so the program started through the portal argv[0] must be in the version directory. Read `exe` Other failures are still considered "unconfirmable".
- Residual risk: When a call has found an entry and no real program has been started, it is in the second step. This caller said "No documents found", and the next command will be changed to the system version. This will be followed by the LibreOffice UDI "one time after failure in the version of the system".
- (a) Midway collapse: before the installation records are deleted, the tools are still available and the next initialization of the re-entry point; The installation record is deleted and the residue catalogue is removed from the start-up cleanup.

### Start cleanup.

- Each initialization emptys the status of each tool.
- (a) When the real App starts (not counting the restart of the pre-assembly process), apply the same rule to each tool: keep only the directory of the versions to which the installation records are directed; The rest of the directories are checked for occupancy before they are deleted, and any occupation is retained until later. This rule covers both the old version of the upgrade, the removal of the residuals of the stopover and the residuals of the interruption of installation.
- No tool available in the current catalog: Undo the portal and delete all of its directories according to the same rule. This is the case only when the list is available; Downloading the base address is not valid, just let the target be `null`, does not remove the catalog; This clean-up is not done when the list is not available.
- " Clear all data" does not delete pre-assessed resources. The storage pages of the resource managers show them separately and do not provide for clean-up.

## Plugin Call Rules

Plugin changes only the mode of call and the guidance that is missing, and does not replace dependency. The tools are written in the corresponding specifications.

- **A tool to pre-empt the entrance**: Plugin continues to use the original command name. When the command is not found, press the Guidance when Tools are not available below.
- **Python**: running scripts and installation packages `"$(command -v pixcode-python || command -v python3)"`. PowerShell. Script first. `pixcode-python`, and then use the old Python to select logic. Project doors are forbidden to show nudity in skills `python` or `python3` Call. See [Python Specification](python.md#plugin-call-rules).
- ** LibreOffice**: continued call through a single entry for plugins. See [LibreOffice Specification](libreoffice.md#Uniform entry for plugins).
- **Guidance when tools are not available** (five tools are consistent; Poppler, including pdf2image, could not be found in the Poppler report:
  - Yes. `PIXCODE_PREINSTALLED_TOOLS_AVAILABLE` When, stop, don't install anything. Description "Purpose version is not ready or closed, please look in the Help preload tool" and then choose by the user: Waiting to be prepared (or to open the switch) or continue as the plugin is originally available, e.g. by allowing Agent Press setup.md Or rely on a description of the installation, or switch to the alternatives available for the plugin.
  - If this variable is not available, keep the previous installation guide for the plugin.
  - Agent Only " pre-assembled versions are usable " and do not distinguish " not installed " from " switches are closed ". The exact status is seen in the dialogue box.
- Do not change the system hint, do not change the App Plugin Agent Protocol, do not add Agent Tools. No automatic suspension, resumption or re-issuance of tasks. User hands down the tool after it's ready Agent Go on.

## UI

The entry and layout continue with the first phase:

- In the upper right corner help menu, the preloading tool is located after the Resource Manager.macOS The primary menu bar does not add an entry.
- No initiative: no preparation and no failure to prepare, ToastHelp menu entry does not show status or tag.
- The modular dialogue box in the main window, from top to bottom, is the title " Preloading Tools " and the description " These tools are installed on this machine for document assignments."; Displays a hint when currently opening a remote working area;"Auto preloading" switches;(a) Separators; Each tool has a card in the same order as the catalog.
- Each time a dialogue box is opened, the complete state is read, while the card range shows " Reading... " during reading. The read ended when the read ended with an error and the status was not yet received, and the alarm "preloading tool failed to start in the card area. Please restart. PixCode (a) Try it later; If it still fails, please use the Help Export Log to provide feedback.". There is no tool card at this time, no automatic preloading switch is available, and no readout buttons are provided: the preloading process will not resume before the next App starts (see Process and State). Then, when you receive a status push, you will be shown by push.
- dialogue box follows [DESIGN.md](../../DESIGN.md) colour, state map, theme, internationalization and keyboard rules.

Each card from top to bottom is:

1. Toolname and status label.
2. Use description, text by text for each tool.
3. Information rows and progress bars (in preparation).
4. "Agent Use pre-assembled version of a switch to indicate that "after closing, Agent Use the {name} already available on this computer."
5. The operational button in the lower right corner.

Show card(s)`{current}` It's an installed version.`{version}` Is the target version:

| Situation                              | Status Label                  | Info Line                                                                                                   | button          |
| -------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------- |
| No target, not installed               | Not installed (neutral)       | This tool is not available in the current version.                                                          | None            |
| No target, installed                   | Ready (successful)            | This tool is not available in the current version. Using version {current}                                  | Delete          |
| Not installed                          | Not installed (neutral)       | About X MB needs to download, about Y GB after installation                                                 | Download        |
| Old version, new version not installed | Updateable (neutral)          | Using version {current}. New version {version} needs to download about X MB, about Y GB after installation  | Update, Delete  |
| Line up.                               | In preparation (ongoing)      | Waiting for the other tools to be ready...                                                                  | Cancel Download |
| Downloading                            | In preparation (ongoing)      | Progress bar, plus "downloading downloaded/ total MB"                                                       | Cancel Download |
| Check, depress, check.                 | In preparation (ongoing)      | A scrollbar without percentages is added with "validing files...", "depressing..." or "checking to run... " | Cancel Download |
| Ready                                  | Ready (successful)            | Version {version} Use YGB                                                                                   | Delete          |
| Prepare to fail.                       | Preparation failure (failure) | A cause of failure.                                                                                         | Try again       |

- Add " is using version {current}" at the end of the information line where old versions are available, and add "delete" buttons when you are ready to fail.
- "Updated" is only a tag file, and the status is still `not-installed`: Agent The old version is being used and the card cannot be shown as "uninstalled".
- X, Y and version numbers are taken from resource lists and installation records.

The first issue of the failed case follows:

| Reason        | Documentation                                                                                                                     |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `network`     | Could not close temporary folder:%sCheck the network or proxy settings.                                                           |
| `interrupted` | Download aborted, please try again.                                                                                               |
| `disk-space`  | The disk space is insufficient and requires approximately ZGB available space.(Z is the sum of bytes for archiving and expansion) |
| `checksum`    | Downloaded files are corrupted, please try again.                                                                                 |
| `extract`     | Unpressure failed, please try again.                                                                                              |
| `runtime`     | The tool cannot be run on this computer. Please provide feedback through the Help Export Log.                                     |
| `unsupported` | The current system is not supported.                                                                                              |

Delete:

- Confirm box title "Delete {name}?, the text "will release approximately YGB disk space."
- Add "Auto preload opening, next start" on auto preload opening PixCode We'll redownload."
- A tool can add an additional sentence to its own deletion description, such as Python is "Agent Additional Python packages installed will also be deleted."
- buttons are Cancel and Delete (hazardous style).
- The alarm "{name}" was displayed in the card when it was occupied Agent Use, please try again later."

All texts enter internationalized resources and English is translated into the same sense. Use description and deletion description for each tool to be used `toolId` Differentiate the key.

## Resource production and dissemination

- Packing tool in `scripts/preinstalled-tools/`:`common/` Public capacity (archiving, abstracting, publishing lists, binary structural checks, aggregation of permits and sources, prefix scanning); Each tool has a directory, a converter and recipe.
- recipe fix all inputs: upstream files URL and SHA-256, if available, with a signature. The first output of the converter does not contain a resource description of the downloaded address; Issue commands to replace `archive.path`, generate the catalog entry.
- `archive.path` Fixed to `<toolId>/<resourceId>/<resourceId>.tar.gz`by issuing an order based on resource identity and not to accept hand-filling. Archive this path at each base site when uploading.
- Do not change after uploading the same path. Old `resourceId` Do not delete it for downloading the app version of the old catalog still in use. Any changes in the archive must be new. `resourceId`.
- `runtimeChecks` Written in Resource Description and Catalog, not in Archive. Adjustments only `runtimeChecks`(e.g. timeout), archive byte and CDN The path is the same. No change. `resourceId`; Rerun the converter to check the size of the archive SHA-256 Same as the original value, recreate the catalog entry.
- Conda Converting Public Level to Read Old also `info/has_prefix` & New `info/paths.json` It's... `prefix_placeholder` / `file_mode`. Both metadata must be consistent when they exist simultaneously; Generate files that are only actually saved after cropping `rewrite`, does not leave a statement pointing to the deletion of the pkgconfig, front file, etc.
- Conda package only HTTP Enter recipe available at source address `sourceArchives` Visible Supplement HTTPS Assets (file name, URL, Size, SHA-256). Only accept the same address host/path/query It's... HTTP → HTTPS Equivalent, the summary must be consistent with the original recipe and actually download or read the cache to check the size and summary; Do not automatically guess the address, and do not allow any change of source. Original HTTP The address is kept in a certificate of origin or a log to verify the product.`SOURCES.json` Write verified HTTPS Address.
- Conda Allows priority in packages `info/licenses/`; The package will leave the permission. `share/licenses/` When the load path is equal, the relative path is listed by recipe visible. When complete authorized text is missing, only fixed official URL, Size and SHA-256, which is supplemented by explicit additional input; Build your own license cannot impersonate a library licence, and the absence of the licence still refuses to make it. This is not a substitute for legal confirmation.
- Checks that must be made when packing, and any failure will not yield:
  - ID file for the resource root directory `zcode-tool-resource.json` Same as recipe. Run with only catalog SHA-256, do not read this file anymore.
  - Archive-internal identities keep the legacy prefix: `zcode-tool-resource.json` and `zcode/constraints.txt` (Python). The published archives are hash-pinned; renaming them to `pixcode-*` makes every download pass its checksum and then fail extraction. Keep the legacy names in `catalog.json` (`requiredFiles`, `PIP_CONSTRAINT`, and the Python `overwrite` placeholder), `PREINSTALLED_TOOL_ARCHIVE_IDENTITY_FILE`, and the authoring scripts.
  - All Mach-O Minimum system version not higher than 13.0 (lowest supported desktop) macOS The version.
  - All ELF We need it. GLIBC Not higher than 2.28.
  - Structure of all PEs and `binaryArch` Unanimously. Exceptions: Recipe can declare an exception to the structure of an upstream data file (e.g. a starter template) that will not be loaded, each with an accurate relative path, SHA-256, source and use, wildcards are not allowed. - The document must be the same bytes as the document in the verified source (official signature or fixed summary). Upstream upgrades lead to summary changes when packing fails and re-read before updating recap. - Only structural consistency checks are exempted and other packaged inspections are carried out as usual. - Entry targets, operational targets,`rewrite` An exception cannot be made to the target, and to the dependency library that can be reached by the import schedule from the entry point. Import tables cannot be exhaustively dynamically loaded components, and the remaining running-time uses are checked by declaration and review. - The route of the declaration does not exist, the summary does not match, or the document could have been checked through the structure and the packing failed if no exceptions were required.
  - The path to the package environment (staging, temporary directory, cache directory, user home directory and user name) does not appear in the resource.
  - Known repositioned placeholders (e.g. conda prefixed placeholders) can only appear in declared places `rewrite` by the document.
  - Upstream build path: Recipe can state the prefix of the diagnostic build path in the upper binary and identify the source. Only those prefixes can be included in the same bytes as the upstream documents in the verified source (official signature or fixed summary); The file generated or added when packing cannot contain any undeclared absolute build path.resource view,`fonts.conf`,`pyvenv.cfg`,`constraints.txt` and `LICENSES/` The upstream path exemption does not apply to documents generated or added. The path to the current package environment and the undeclared repositioned placeholder are always rejected and are not affected by the exemption.
  - Python byte code()`.pyc`) is the only file that can inherit the upstream path exemption and must be satisfied at the same time: - corresponding `.py` From verified sources (official signature or fixed summary) and the document remains unchanged. - Resource-borne interpreter, fixed compilation parameters (`unchecked-hash`, to pack prefixes and optimize levels) and `PYTHONHASHSEED=0` Recompiled independently, with the same result as the pyc bytes. - Every upstream path prefix that appears in pyc has been stated in recipe and also appears in the corresponding `.py` Medium. - Only pyc, with a declared upstream prefix requiring succession immunity, will implement this certificate; Pyc walk ordinary scans without building paths. Packaging failed when the results of the redacting were inconsistent, and the log listed the specific documents without returning the direct permission. - This is a packaged environment path and undeclared. `rewrite` The placeholders are still rejected in pyc; This exception cannot be used for other generated files. Check the button. `.pyc` The document format is placed on the public level and does not follow the branch of the tool name and does not add the generic " derivative file " framework.
  - Runs without relying on the build path and is supported by a running check and a certificate of acceptance of the installation path with spaces and Chinese, not by static scans.
  - Root directory has `LICENSES/`(Vocabulary text for all components and NOTICE) and `SOURCES.json`(upstream source address of each component compared to SHA-256).
  - `requiredFiles` All exist; The sequence, privileges and time of the archive entries are fixed, and the results are consistent. Resources are required for Windows signatures, a function of which can be found in unsigned intermediate files, see "Windows signatures".
- GPL The component's source compression package is uploaded with the resource to CDN Archiving.
- Resources must be available before entering official datalog. [Legal confirmation.](../issues/preinstalled-tools/01-license-review.md) Conclusions. Develop and test the use of local loopback resource services without this to-do blocking.
- The version of each tool is fixed by us and is written to report after acceptance with a plugin. Any upgrade, use a new one. `resourceId` And re-approval. Platforms can use different versions and differences are recorded in recipe.
- No resources will be compiled for the current period. Windows portal shim is App's own code, not a resource.

### Windows Signature

Smart application control for Windows 11SAC) Intercepts exe, dll and pyd without a credible signature or cloudy credibility in a mandatory mode. The resource is an upstream, but unsigned, PE file signed with an App coded certificate. The signature does not change the function of the procedure.

** Range**: use of each Windows resource `windowsSigning` Declaration.

| Value     | Meaning                                                                  | Used during the period                                                                                     |
| --------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `pixcode` | Sign step to PE file in resource                                         | Python, qpdf, Poppler                                                                                      |
| `none`    | Do not sign. It must be written. `reason`, retain as it is at production | Pandoc (official procedure signed); LibreOffice (without a signed file, document conversion does not load) |

Nothing. `windowsSigning` Windows failure, production failed.

** Which documents are to be signed**`pixcode`):

- The first two bytes are `MZ`, and there is no valid Authenticode signature. The judgement is based on the content of the document and not on the extension.
- A file with a valid signature retains its original signature and does not re-sign, e.g. a file signed by Microsoft 's VC++ run library, Python Software Foundation.
- Non-PE files are not sent into the signature tool. CI used to hand non-PE files over to the signature tool, SafeNet token is in bad condition, and all signatures behind the same job failed.
- Recipe is available. `windowsSigning.exclude` Excludes files. Each writing is precise relative path and cause, and wildcards are not allowed. Template files that are copied and added to content only for running, such as the starter template for pip. The addition would invalidate the signature and make it more easily intercepted than the non-signed procedure. Signing steps fail when the path to the declaration does not exist, is not PE or has a valid signature. Is not a template of this type to be checked when reviewing recipe.
- Windows Resources `rewrite` Could not point to the PE file. Rewriting at installation would damage the signature, so packing failed.

** Process**:

```text
recipe ──► Converter (any Windows authoring machine)
             │ Perform all package checks
             ▼
           Unsigned intermediate archive + intermediate resource description
             │ Made twice, byte by byte identical
             ▼
           Signing steps (Windows signing runner for CI, certificate only here)
             │ 1. Unlock the intermediate archive
             │ 2. Call scripts/sign-windows.ps1 file by file
             │ 3. Verification after signature
             │ 4. Repackage with fixed entry order, permissions and time
             ▼
           Final archive + final resource description ──► Release command ──► catalog entry
```

- The intermediate and final archives are the same `resourceId`. Only the final archive is uploaded and the intermediate archive is not uploaded.
- Sign Call `scripts/sign-windows.ps1`. Signing rules, retrying and time stamping back are the same as the App installation package.
- The signature carries a time stamp and the results vary from one signature to another. The final archiving does not require the same bytes of duplicates; Recurrence is guaranteed by intermediate filings and the following verifications.

** The verification of the signature** does not result in any failure:

- Every signed document,`Get-AuthenticodeSignature` The status is `Valid`And with a time stamp.
- All signed documents are within the same resource, with the same fingerprints on the signature certificate. Time-tampback rules fail here if they change certificates.
- When the signature is removed, each signed document is the same bytes as the original file in the intermediate archive. The signature can only add a certificate form and modify the checksum and certificate table of contents entry at the head of the PE.
- Other documents and directories are the same bytes as intermediate files.`requiredFiles`,`entries`,`rewrite` and `runtimeChecks` No change.
- Divide `exclude`, the resource no longer has a valid signature of a PE file.

** Records produced**: final resource description `provenance.windowsSigning` Records:

- Size and Middle Archive SHA-256;
- Fingerprints of signed certificates;
- The signed documents, those that retain their original signature and those that are excluded are sorted according to the path.

** Published:**`windowsSigning` Yes. `pixcode` Windows resources, not in the resource description `provenance.windowsSigning`, the command refused to generate the catalog entry.

** Install**: pre-assembly only check in catalog SHA-256, do not check the Authenticode signature. The installation does not change the PE file, so the signature is valid on the user computer.

** Signature does not solve problems**:

- AppLocker or WDAC Strategy. However, pre-package tools and App sign with the same certificate, and the pre-loading tools are also released when the enterprise presses the publisher to release App.
- Segregation or hint of third-party security software.
- Defender scans the time of the new file.
- Python attachment: Agent The package that was later packed with pip, and the command starter generated by pip, were not signed. Yes. SAC It's possible to be intercepted in a mandatory mode.

## Security and isolation

- Catalog follows the app and does not download the list while running. Download content to SHA-256 Yes.
- Neither installation nor operation requires administrator privileges, does not write the system installation directory, does not modify the system PATH, does not install fonts to the font directory of the system and does not modify the user ' s office software configuration.
- The official, preview and development versions are issued independently and are not shared.
- It's the only way to get ahead. Agent and its subprocesses do not affect the user ' s own terminals. User can close by toolAgent Use pre-packaged versions".
- Preload Unoptimal SSH, WSLDocker or independent CLI Deployment. Web and mobile phones do not create new management portals; Mobile phones are still used in their operating environment when they control their own missions.

## Testing and acceptance

### Main acceptance cut-off

- As Desktop E2E For the main external cut: start trigger preparation from the help menu and real App, watch UI, download requests, directories, entrances and Agent The result of the order. Tests only operate open access and do not directly modify store or private status.
- Download malfunctions, slow response and simultaneous requests to use existing controls HTTP Resource services. Small test resources only demonstrate state and interaction; Platform compatibility, privileges, fonts, conversions and formulae recalculations must use real resources.
- Do not add an App business monometer. Changes in the behaviour of engineering tools were made after completion of the re-entry test.

### Necessary scenes

The following is a list of acceptances and inspections to be achieved and does not imply automated coverage.

| ID    | Preconditions and Operations                                                                                                                              | Results to be observed                                                                                                                                                                             |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PT-01 | Clean directory, default settings, start App                                                                                                              | Prepare in the order of the catalog, with only one tool downloading at the same time; The main interface and chat are available; No hints.                                                         |
| PT-02 | All set, restart and switch the area.                                                                                                                     | No downloads;(b) The entrance will be maintained; Use of the same resources in different work areas                                                                                                |
| PT-03 | Auto preload closed, not installed, restart                                                                                                               | No automatic downloads; Switch maintenance; Manual download is available without changing the switch                                                                                               |
| PT-04 | Close automatic preloading while downloading                                                                                                              | Current and queuing preparations continue; No automatic queues for next startup.                                                                                                                   |
| PT-05 | Can not delete folder:%s: No such folder                                                                                                                  | Only the tool stopped;(b) Not to publish semi-finished products; Queue to continue next; Retry Redownload                                                                                          |
| PT-06 | Exiting App, restarting                                                                                                                                   | Unfinished resources are not accounted for; Still empty; Press the switch to decide whether to redownload                                                                                          |
| PT-07 | Prepares to repeat click downloads or retests in progress                                                                                                 | Just one physical preparation.                                                                                                                                                                     |
| PT-08 | Try again as soon as it's canceled. The old news is late.                                                                                                 | Old progress, error or finish message does not overwrite new operation                                                                                                                             |
| PT-09 | Disconnection, disconnection, disk deficit, error summary, illegal archiving, missing essential documents, platform mismatches, failure of running checks | • Retesting to the failure of the case;(a) No semi-finished entrance; Old versions installed are not affected                                                                                      |
| PT-10 | Agent and custom CA; Lord CDN Unattainable.                                                                                                               | Using existing network settings; Alternatives after the main candidate has failed; Do not bypass configuration                                                                                     |
| PT-11 | Open help menus and dialogue boxes, close before opening                                                                                                  | The entry position is correct and the menu entry is not marked; One card per tool; Close the dialogue without interrupting preparation                                                             |
| PT-12 | Chinese, English, Deep Subject, Small Window, Keyboard Operations                                                                                         | Clear access to all switches, progress, errors and buttons                                                                                                                                         |
| PT-13 | The session has been created. Bash snapshot, then the tool is ready.                                                                                      | The next command for the original session is a pre-assessed version and does not need to be restarted                                                                                              |
| PT-14 | Closes the "of a tool"Agent Use prepackaged version to open again                                                                                         | After closing down, the next command will be in a system version.`command -v` The results are consistent and other tools are not affected; Restore after Open                                      |
| PT-15 | It's not ready. It's not in the system.                                                                                                                   | Plugin indicates that the pre-packaged version is not ready or closed, prompts the viewing dialogue box and is selected by the user; Not automatically installed; Five tools are consistent        |
| PT-16 | It's not ready. The system is in place.                                                                                                                   | Use system version                                                                                                                                                                                 |
| PT-17 | The new App changed only one tool `resourceId`                                                                                                            | Only download this tool; The old version continues to be available during the preparation period; Switches after publication; Next time, start deleting the old version; No other tools downloaded |
| PT-18 | Remove free tools; Remove the tool that is being called                                                                                                   | (a) First exit, deletion of records and directories, and maintenance of switches during free time; Restoring the entrance and displaying the occupancy hint                                        |
| PT-19 | Select a remote working area; Control your mission through your cell phone                                                                                | dialogue box displays the remote tip and manages the machine; Far Agent No entry directory and no variables                                                                                        |
| PT-20 | The official version runs with the preview and each is prepared                                                                                           | Individual directories are independent and do not cover each other                                                                                                                                 |
| PT-21 | Clear all data; Open Storage Page                                                                                                                         | Preloading of resources; Storage pages are shown separately and cleanup is not provided                                                                                                            |
| PT-22 | Collapse downloading or unpressure preloading process                                                                                                     | Main's rebooting;(b) Not to publish semi-finished products; Do not automatically redownload; Retry                                                                                                 |
| PT-23 | MCP Execute entry commands in stdio services and hook                                                                                                     | (c) The location of access points; Could not close temporary folder:%s                                                                                                                             |
| PT-24 | Catalog is empty or the current platform is not available                                                                                                 | The card display " The current version does not yet provide this tool."; No request for download                                                                                                   |
| PT-25 | Failed to read directory or settings at initialization                                                                                                    | Displays the failed state of the retryable; Chat is not affected; Process does not recur.                                                                                                          |
| PT-26 | Windows calls all types of caller shim calls the portal; Take down the running entrance.                                                                  | Manual authentication. See you. [Windows entrance shim](windows-entry-shim.md#Acceptance)                                                                                                          |
| PT-27 | Once the tool has been installed, put `PIXCODE_PREINSTALLED_TOOLS_CDN_BASE_URL` Start again with an error                                                 | Five cards have no targets; Installed version, entry and Python attachment reserved; Error log; No request for download                                                                            |
| PT-28 | Catalog cannot read or verify failed to start again after installed tool                                                                                  | Error log;(a) Maintaining access and tool catalogues; Next available start of inventory is back to normal.                                                                                         |
| PT-29 | Run a check to produce offspring, check time out or cancelled.                                                                                            | (b) Checking the end of the target at the time of return and its descendants; Check that the directory has been cleared; Report `runtime` Or cancel.                                               |
| PT-30 | Pre-assembly process exited before initialization of report (e.g. process file damaged)                                                                   | Main pulls up only once and does not recycle; Status query ended with an error and does not hang up; Talking is not affected.                                                                      |
| PT-31 | PT-30, and then open the dialogue box.                                                                                                                    | Displays a startup failure hint, constantly reading...; No card, automatic preloading switch not available                                                                                         |

The tool specifications are supported by document effects, fonts and Platform-related acceptances.

### Maintenance of existing candidates

The following unapproved desktops E2E Candidates are rewrited to new contracts and modified to:`conversation-session-preinstalled-tools-{env,tracer,controls,faults,delete,release-isolation,clear-data,empty-catalog,startup,real-loopback,remote-context}`.`env` Replaced by an affirmation of access to the directory and PATH Order;`delete` No longer relying on call marks; For all candidate status statement read by `toolId` Read.[Use case directory](../conversation-session-case-catalog.md) and overwhelm the matrix to be updated simultaneously. Candidatures still hold. [E2E Example life cycle](../../.agents/skills/e2e-case-lifecycle/SKILL.md) Propulsion, non-correction without manual clearance.

All the candidates have passed through. `PIXCODE_PREINSTALLED_TOOLS_CDN_BASE_URL` Point the base to the local service. Catalog only. `archive.path`. This variable is read on App start-up, and remains unchanged in the same case. So the main/candidacy is expressed in two local sites. The proxy and private CA scene requires a domain name that can only be accessed by proxy as the base site and is located separately. `conversation-session-preinstalled-tools-proxy` Candidatures, Discrepancies `faults` A common start.

### Engineering tests

- Pack a public check: Mach-O Minimum system version, GLIBC, the PE structure, the build path and reposition placeholder, the license and the source file, each with a failure example. Upstream routing exemptions are checked against prefixes, checked sources and bytes of original documents; Writing upstream paths into documents generated by packing and writing the current package environment path into any document must be refused. The source fixed summary check can be used for diagnostic pathways and architecture templates, both of which share the same source of the original document and summary facts.
- PE Structural exceptions to check precise paths, summaries, sources and uses; There are examples of failures with respect to the objectives of the prohibition, the lack of a summary, the absence of a path and the absence of an exception. Could not skip the PE check by extension or non-Windows platform as a whole.
- `.pyc` The upstream path exception overwhelms the failure use: the prefix does not appear in the source code, the source code has been changed, different compilation parameters cause bytes inconsistency, includes the current package path, and other generated files contain upstream paths. Pyc cannot be released on the head, hand-filled summary or boolean mark alone.
- Catalog schema: Repeat `toolId`multiple resources from the same platform, renamed entry points, entry targets are not required and are not secure `archive.path`The complete address or geographical grouping was rejected. Downloaded address generated in base order, path passed URL code.
- CLI: Bash, create the portal after the creation of the snapshot, and find the next command; Remove the entrance and return to the system application; PATH The order remains the same after the snapshot.
- Plugin doorbar: Skills is not naked `python` or `python3` Call; The unified entry and the profile byte of the four document plugins.

### Validation range

- The development phase is only on-line. macOS Arm64 complete validation: code check, desktop E2E, CLI Test and real resources all the way.
- Other platforms only perform resource structural checks. Windows entrance, Git Bash PATH, x64 Simulation and Linux run, validated manually or on a different task. The platform as a whole is not declared complete until it is completed.

## Order of implementation

By the vote of the `docs/issues/preinstalled-tools/` Below 02-14, dependencies are written in "Blocked by" votes. The corresponding steps are as follows:

1. Specifications: This paper, individual tool specifications, CLI Specifications (this time).
2. Contract and pre-assembly process: catalog, log and status schema band `toolId`; Molecular trees by tool; One downer per tool; Queue in rows; Two switches;(a) The entrance; Rewriting and re-signing; Simplified deletion and clean-up; Delete the old environment variable `PIXCODE_PREINSTALLED_TOOLS_RECORD` and calls for tags, deletes doors, deletes intent records. While maintaining the bag. E2E Candidates.
3. Packing tools: withdrawal `scripts/preinstalled-tools/common/`, migration LibreOffice converter; Add Python, Popper, Pandoc, qpdf converters; This aircraft output macOS Arm64 Real Resources.
4. Host: Injection PATH and `PIXCODE_PREINSTALLED_TOOLS_AVAILABLE`; Host starts no longer waiting for Main to read catalog.
5. Plugin: Modifying call writing and common access to the specifications of the tools, adding door-to-door barriers and upgrading.
6. UI: Multiple cards, switches, queues and upgrades, internationalization.
7. This is it. macOS Arm64 Real Resource Full Chain Receiving and Inspection, including Poppler's Chinese PDF Receiving and Inspection.

## Difference from 01

| 01 Provisions                                                                                                                                      | Now.                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LibreOffice only                                                                                                                                   | Five tools pre-positioned, chain undifferentiated.                                                                                                                                          |
| `PIXCODE_PREINSTALLED_TOOLS_RECORD` The installation records pointing to LibreOffice, and the records are read and checked at a single entry point | Fixed entry directory in PATH At the top, there's something else. `PIXCODE_PREINSTALLED_TOOLS_AVAILABLE=1` (a) represent the desktop of the machine; Agent Do not read installation records |
| Recording address with target identity:`records/<resourceId>/<version>-<platform>-<arch>/installation.json`                                        | `tools/<toolId>/installation.json`                                                                                                                                                          |
| Call Tags `usage/`, delete the door,`deleting-record.json`,`installationId`                                                                        | Delete. When deleted, drop the entrance before process occupancy checks.                                                                                                                    |
| Three sets of clean-up rules at startup                                                                                                            | One rule: keep only the directory to which the installation records are directed                                                                                                            |
| Decision #12: No longer use old managed versions until new versions are ready                                                                      | Keep using old versions until new versions are ready.                                                                                                                                       |
| Decision #4: Relocation of plugin changes to the upstream plugin warehouse                                                                         | I'm looking at this warehouse.                                                                                                                                                              |
| Download address with visible list or geographical grouping                                                                                        | Save Only `archive.path`; Main Download Address by List of Orderd Base Addresses                                                                                                            |
| Check archived identity files on installation                                                                                                      | Check when packing and publishing                                                                                                                                                           |
| A status, a card, command without tool ID.                                                                                                         | Each tool has a status and a card, command tape. `toolId`                                                                                                                                   |
| No utility switch pressed                                                                                                                          | Each tool has 'Agent Use pre-assembly version switch                                                                                                                                        |
| Run a check to kill LibreOffice arguments in the common code                                                                                       | Run check performed by entry definition with parameters from catalog                                                                                                                        |

## Not within the current period

- Node.js with npm packages such as docx, pptxgenjs, pdf-lib, playwright, sharp.(a) The next issue; The access mechanism for the current period must be able to cover them directly.
- Plug-in indicates an optional "first-in user" dependency: tectonic, Chromium; Ghostscript, tesseract, mentioned in tables only and not called; Need to testeract the body's pytesteract.
- Python package not called by main process: markitdown, adjustText.
- PyMuPDF: Failure to pass the law, not preloading. Install Python to an additional area by preloading the plugin process, if required by the user. See [Python Specification](python.md#additional-area).
- A separate font resource. LibreOffice resource carries its own Chinese font; The current font installation process for the plugin remains unchanged.
- It relies on resolution, user selection, online catalog, and updates published independently of App.
- Put it on. PATH At the end of the page, use the "bottom" approach.
- Take over. `python3`,`node` Such general orders with a packaged environment.
- Far end, Web, cell phones and independence CLI Deployment and management of the portal.
- (b) Automatic suspension, resumption and re-issuance of tasks; Breakpoints.
- Fixing existing deficiencies in document plugins. See [Document Plugin Impairment](../issues/document-plugin-defects/01-missing-html2pdf-script.md) Pick up the tickets.
