# 01 - Desktop document tool preloading: LibreOffice

Status: in-progress

2026-10-29: The pre-loading chain has been re-established as a universal design and the details of the implementation of this document have been moved out. For general contracts, see [Preloading tool](../../preinstalled-tools/README.md) I'll see you in the part of LibreOffice. [LibreOffice Specification](../../preinstalled-tools/libreoffice.md).(a) Keep the issue statement, the first decision, the user story and the implementation record; In case of conflict with the new specifications, the new specifications will prevail.

Current deliveries: 02-09 have been completed for acceptance and inspection; 10 Four other objectives have been produced, Linux arm64 due to GLIBC 2.28 The threshold is blocked; 11 Only local real pack loopback pass, wait for real CDN;12 Hold ready-for-human. Early unauthorized and unaccepted records are historical processes, and the most recent results are shown at the end of each vote.

2026-10-28 (subsequent revision confirmed): managed version selected by actual acceptance; 26.2.x, then the target for publication. Versions of the system are available without a threshold for the version, including the development version. Environmental variables are located only on logs and no reason why they are not available for management can block the system program. (b) Rerun with a system program after cleaning, configuration and endorsement of this process when managed execution fails; Cancel not running again. When neither is available, the desktop first indicates the " preloading not ready " and the reason for it, and the user chooses to wait or press setup.md By Agent Install. Turning off automatic preloading still gives priority to the already managed version. The following contracts replace the threshold of the version in the historical record and the mandatory waiting rule.

2026-10-27: Product coverage, interaction and resource delivery division of labour confirmed. This document also functions as a spec with Issue locally and does not contain a duplicate text.

2026-10-27 (second round review): confirm system version retreat, stand-alone configuration, Chinese fonts, plugin changes, segregation installation by release, deletion and clean-up, Agent For seven decisions on the particle size, see "Decision Record".

2026-10-27 (third round): for confirmation of no initiative, only one application window, no open source version being considered during this period, option A being used for the management interface, and only target versions being shown for upgrades, see Records of Decision-Making, items 8-12.

2026-10-27 (fourth round): confirm that the pre-loading service is operated in an independent resident process, that the resource package is converted from the official binary system, and that the development phase is only on-board macOS Aarm64 is fully validated, see "Records of decision-making" items 13-15. Implements the breakdown of 02-12 ticket under this directory.

## Problem Statement

User-Count PixCode When processing a document, an official document plugin already exists, but LibreOffice, which is needed to execute conversion and formula recalculation, is not necessarily available. Agent (b) The possibility of temporarily searching for installation packages, processing download sources and installation privileges in the middle of a mission; The software that has been downloaded may also be unable to be reused because of its inconsistent location. Users see the first task without results, repeat downloads, installation failures, and Agent The switch to existing office software resulted in bullet windows and work disruption.

It is not enough simply to provide a download address. Users need to know the pace of preparation and the reasons for failure, and subsequent missions can steadily find the same program available. The installation success cannot be based solely on a compressed disk or command exit code; Document conversion, Chinese display and table recalculation must be physically validated.

## Solution

By PixCode Manage a separate LibreOffice, prepared in the backstage of the machine for sharing of the machine's documentation tasks. Only LibreOffice will be taken over in the first instalment; The Python, Node and other dependencies are still being treated in accordance with existing mechanisms and are subsequently expanded.

- Automatic preload default opens. App Checking the resources required for the current version after start-up, re-engineered, and unprepared from specified CDN Stand by backstage. Regular chat does not wait for download, does not depend on the user to call one of the first Skill, and does not make download conditional on the start of a single plugin.
- Prepares to perform silently in the background without any hints or displays the status of the help menu item. The user opens the Preload Tool dialogue box to see the status and cause of failure.
- Add " preloading tools" after "resource managers" in the top right corner help menu. Click to open the Prepackage Tool dialogue box to focus on automatic preloading switches, LibreOffice version, status, progress, cause of failure and operation buttons. General settings page does not repeat this switch.
- The automatic preloading switch is a permanent setup. No automatic start-up of preparation after closure, but current downloads continue; Immediately stop using Undown for the current operation. Installed programs are retained and continue to be available, and the switch can still be downloaded or retried manually when off, and manual operations do not change the switch.
- dialogue box provides " delete ", which is used for disk recovery. Next time the new target version is ready, the old version will be deleted.
- PixCode Priority is given to self-managed, validated versions. When the managed version is not ready, you can use LibreOffice (open version, including the developed version) which is already installed in the system, and you can tell the user why the system version and the managed version are not used. The preparation process does not require administrator privileges and does not modify the installation and configuration of user office software.
- The document task can start normally. By the time you have to use LibreOffice, you have no managed or available version of the system. Agent Description of pre-loading not in place and the reason for it, retention of the results, choice of user to wait or press setup.md Install. When the desktop has a release target, you can view the exact progress and avoid it in the Help preloading tool Agent Repeats downloads with background. After the preparation is completed, the user will allow it. Agent Go on. The first version does not add an automatic suspension, automatic resumption or automatic re-issuance mechanism.
- Displays the reasons in the dialogue box when you are ready to fail and allows a re-test, without skipping the necessary check and declaring the task completed.
- First-end target version fixed by PixCode is confirmed at the time of publication. Resources are still stored independently. CDN, does not enter the main installation package; Do not track the latest version independently or upgrade automatically on a regular basis.
- Unfinished downloads are not repeated after cancellation or exit and are redownloaded next time; Full and available installation is directly reused.
- Project implementers are responsible for collating and validating the platform resource packs, and resource issuers are responsible for deployment CDN And provide a download address.

```mermaid
flowchart TD
    A[App starts and automatic pre-installation is enabled] --> B[Native resource service checks target version]
    M[User downloads or retries in dialog box] --> B
    B --> C {whether the resource is ready}
    C -->|Yes| R[Reuse verified program]
    C -->|No| D[Background silent download, verification, decompression, running check]
    D -->|Success| R
    D -->|Failure| E[Dialog shows reason and allows retry]
    D -->|Cancel or exit|
    T[Document task requires LibreOffice] --> Q{Is the managed version ready}
    Q -->|Yes| U[Program managed using PixCode]
    Q -->|No| S{Does the system have LibreOffice (not limited to version)}
    S -->|Yes| SU [Use system version and specify]
    S -->|No| W[Explain the reason and retain the results, the user can choose to wait or install]
    W --> V [Continue when ready and requested by user]
    V --> Q
```

## Decision-making records

| #   | Problem                                                                | Decision                                                                                                                                                                                                                                                                                                                                                                      |
| --- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The managed version is not ready, the system is installed LibreOffice  | Revert to system version. Both old and developed versions of the system are available and are independently configured. Agent A description of the version of the system and the reasons for the failure of the system. Once the managed version is ready, priority is always given to the managed version.                                                                   |
| 2   | LibreOffice Configuration Directory                                    | Use PixCode Special configuration template, which contains the recalculated macro and font replacement settings. Every time you call to a stand-alone temporary directory, you call to close the list. Both managed and system versions are called in this way. Do not read and write user default configuration.                                                             |
| 3   | Chinese Fonts                                                          | A small number of Chinese fonts are placed in the controlled LibreOffice's own font directory, and are not loaded into the system font directory. Document-specific fonts are used when they exist in the system; When not available, replace it with a Chinese type of packaged font.                                                                                        |
| 4   | Plugin scripts and description changes                                 | Redirect the plugin warehouse, then import and upgrade it in a synchronized process. Do not keep local patches in this warehouse.                                                                                                                                                                                                                                             |
| 5   | Location of installation of official, preview and development editions | Installed separately by publication. The release versions do not share installation directories and operations in progress.                                                                                                                                                                                                                                                   |
| 6   | Delete and Clear                                                       | dialogue box provides delete, which is not allowed when the call is in use. Next time the new target version is ready, the old version will be deleted. "Clean all data" does not delete the resource(s) under management; Clean-up is not provided on the Resource Manager ' s storage page. Clears the last interrupted temporary installation directory on startup.        |
| 7   | Agent A state to describe.                                             | Only the distinction between "ready" and "not ready" is made. (a) Provide reasons when not ready; When the desktop has a resource target, you are prompted to see the " Help preloading tool " to see the correct state, and the user chooses to wait or install.                                                                                                             |
| 8   | Active tip                                                             | Don't do it. Prepare for silent execution in the backstage; Neither the start nor the failure will be played Toost, and the help menu entry will not be displayed or marked. The user opens the Preload Tool view.                                                                                                                                                            |
| 9   | Multiple Window                                                        | PixCode Only one application window is available and this function does not consider multiple windows.                                                                                                                                                                                                                                                                        |
| 10  | Open Source                                                            | The current period does not take into account resource distribution and switches for the open source version.                                                                                                                                                                                                                                                                 |
| 11  | Manage Interfaces                                                      | Use option A, Tools Card: a dialogue box in the main window, switch on top, one card for each tool. The system installed LibreOffice is not shown in the dialogue box.                                                                                                                                                                                                        |
| 12  | Show and use when upgrading                                            | Shows only the status of the current target version. The old managed version is not shown and is not given anymore. Agent Use; When the new version is ready, delete it at the next start.                                                                                                                                                                                    |
| 13  | Preloading services in process                                         | Create a new independent resident preloading tool process. Main pulls it up on App start, advises when App exits, and forwards messages between windows and it, without saving the preload status. The process was re-started by Main after the unexpected exit; The new process cleans up the temporary directory, restores the state and does not automatically redownload. |
| 14  | Source of the resource kit                                             | Use the LibreOffice official binary and check the official signature. The official installation packages for each platform are converted to a uniform archive format and Chinese accompanying fonts are added before publication. Do not compile itself. Resource packs PixCode CDN, run without downloading from a public mirror.                                            |
| 15  | Validation range                                                       | The development phase is only on-line. macOS Arm64 is fully validated on. The resource packages for the other five objectives are produced by conversion tools and structural checks are performed; Physically run and validated by manual work or by a different task. The platform as a whole is not declared complete until it is completed.                               |

## User Stories

### Autopreparation and manual control

1. As users of the desktop end for the first time, I would like to default on the automatic preparation of LibreOffice, so that the environmental preparation can be completed before the start of the document assignment.
2. As a desktop user, I would like to be prepared to proceed quietly in the background so that ordinary chats and other tasks are not interrupted by downloading or hinting.
3. As a user who uses only coding, I would like to turn off the autopreset to control additional downloads and disk occupancy.
4. As the user of the shutdown auto preloading, I hope that next time we start App, we don't start preparation automatically, so that my choice will remain valid.
5. As a user who shuts down automatic preloads, I hope to be able to download LibreOffice manually, so that whenever documentation capacity is needed, it can be prepared as necessary.
6. As a user of manual downloads, I hope that the operation does not automatically open preload switches so that one-time operations do not change long-term preferences.
7. As a user who already has installed, I hope to be able to use it once it has been closed, so that the task does not lose its tools by closing the switch.
8. As a downloading user, I would like to turn off the autopreset to affect only subsequent auto-preparation, so that the long-term preference is controlled separately from the current operation.
9. As a user in the process of downloading, I hope that the current download will be cancelled separately so that this preparation can be stopped immediately.
10. As a user who cancels the download, I would like to cancel the automatic preloading switch so that the next start can still be processed according to the preference I have saved.
11. As a user who restarts the App, I want the uncompleted downloads to be restarted and the completed installation to be used directly so that the status and download behavior are clearly visible.
12. As users who want to recycle disks, I would like to delete the installed LibreOffice in the preloading tool dialog so that you do not have to search for the installation directory.
13. As users of the Upgrading App, I hope that the old version of the resource will be automatically cleaned up when the new version is ready so that disk occupancy does not accumulate with the upgrade.

### Harmonization of access and clear feedback

14. As a desktop user, I would like to find a preloading tool in the Help Menu to quickly see whether the document environment is available.
15. As users, I want to preload and install information in the same dialogue box so that you do not have to look back and forth between the help menu and the settings page.
16. As a user, I want to see LibreOffice's current status and version to know if it's available.
17. As a user waiting to be prepared, I would like to see the downloading progress and the validation, decompression and so on, so as to know that the process is still working.
18. As a user who has encountered a failure, I would like to see the reasons for failure understood and a re-test entry to know how to proceed.
19. As a user, I would like to see the workspace switch or the closed dialogue box do not interrupt the background preparation to see the behavior does not affect the installation.
20. As a Chinese and English user, I hope that the menus, status, progress and errors are in the appropriate language to understand the readiness of the tool.
21. As users of dark or light themes, I would like the dialogue box to be clearly readable so that the status and available operations can be accurately identified.
22. As users operating with smaller desktop windows or keyboards, I would like to be able to open, browse and close the dialogue box and operate the buttons, so that they are not limited by window size or input mode.

### Mandate use and results achieved

23. As a document task user, I hope Agent Use Priority PixCode LibreOffice, managed to protect against differences in the location and version of the system.
24. As a user of the LibreOffice already installed, I hope PixCode When the version is not ready, you can use the version that I already have, and you can tell me which one to use, so that the mission does not have to wait for the download.
25. As a user, I would like to see the same in-house installation for new assignments and different work areas so that the same resources are not downloaded again.
26. As users of already existing sessions, I hope that when the installation is complete, the tools will be used in the words of "continue" so that there is no need to repeat the session.
27. As an environment-ready user, I hope Agent The demonstration tool is not ready and tells me where to look for progress so that environmental issues are not misunderstood as models that are constantly thinking.
28. As a document task user, I hope that the documents that have been generated when they are not ready will be retained so that they can continue with the results that have already been produced.
29. As a user, I would like to decide when to continue the original mission after the installation has been completed, so that back-office events do not cause unauthorized re-issuance of requests or document operations.
30. As a user of office software, I hope PixCode My office software is not automatically turned on or closed because of the lack of its own environment, so that current work is not interrupted.
31. As a user receiving documents, I hope that failed conversions or inspections will be clearly reported, so that no document is received that is described as completed without the necessary validation.
32. As users of plugins, I hope that the release of individual plugins will not result in shared LibreOffice being installed or deleted over time so that the plugins can stabilize the common environment.

### Document effects and platform compatibility

33. As a Word document user, I hope this pre-assembly completes the document transfer. PDF to check the actual page break and layout.
34. As a presentation user, I hope the pre-loading program is complete. PPT Converts to check that each page is normal.
35. As a spreadsheet user, I hope that the existing formula recalculation process will use pre-assembly to obtain actual calculations and detect formula errors.
36. As a Chinese document user, I would like to see and correct the Chinese version of the conversion; Document-specific font computers are replaced by packaged Chinese fonts so that there are no missing boxes.
37. As Windows, macOS Or Linux user, I want resources matching my own system and processor so that you don't download a package that can't run.
38. As users without administrator privileges, I hope to be able to prepare for the user directory so that there is no need to turn to the administrator.
39. As a user who has installed LibreOffice, I hope PixCode Do not modify or remove my version of the system and its configuration so that the old working habits are not affected.
40. As a user who opens the remote workspace through the desktop, I hope that the preloading tool clearly shows that it manages the machine so that it does not mistakenly assume that the remote is also installed.
41. As users of multiple document tasks at the same time, I hope that calls will not contaminate each other ' s temporary file or program configuration so that the results are stable and traceable.
42. As users of both official and preview versions, I hope that the preparation of both versions will not interfere with each other so that it will not be broken by simultaneous downloads.

### Failure recovery, version and resource delivery

43. As a user, I would like to share the preparation of multiple tasks that require resources at the same time or repeat clicks to download so that many of the same packages are not downloaded at the same time.
44. As a user, I hope that when downloads are interrupted, content is damaged or running inspections fail, half-finished products will not be released, so that "ready" status is credible.
45. As a user who has already been fully installed, I hope that the new preparations that have failed will not damage the existing installations so as to preserve the basis for the resumption and continuation of work.
46. As a user, I do not hope to suddenly upgrade backstage to a version of a tool that is not validated by the current App so that the document is more stable.
47. As a maintainer, I would like the resource package to have a clear version, an applicable platform, and a validation of information and source records to allow for the location of downloads and compatibility issues.
48. As a resource publisher, I would like to receive a resource package validated by the project implementer and release information for deployment as defined CDN.
49. As project implementer, I hope that the resources of each platform will be processed through the actual files so that the " download success " will not be misreported as " functionally completed ".

## Current Specification

From 2026 to 10-29, the four sections of the former "Implication Commissions" "Testing Decisions" "Out of Spope" "Forther Notes" were moved to the following specifications and the second body is not kept here. For historical content see git records (in%2)`2c545cfb018` It is not possible to find a solution to this problem.

| Contents                                                                                                      | Specifications                                                                                            |
| ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Process, state, catalogue, preparation, upgrade, entrance, deletion, UI, public rules for resource production | [Preloading tool](../../preinstalled-tools/README.md)                                                     |
| LibreOffice's source, conversion, package fonts, entrances and plugins                                        | [LibreOffice Specification](../../preinstalled-tools/libreoffice.md)                                      |
| Agent environment variable and PATH                                                                           | [Desktop preloading tool portal](../../../apps/pixcode-cli/docs/design/v2/preinstalled-document-tools.md) |
| Plugin source and dependencies                                                                                | [Document-type official plugin](../../document-skills-plugin.md)                                          |

Original LOP-01~31 The scene is integrated with the PT and LibreOffice specifications of the LO. The spec section cited in the 02-12 ballot is based on the specifications of the move.

### 2026-10-29 Change in decision-making

| Decision                           | Change                                                                                                                                                                                                             |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| #1 System version back             | No change, with a single access point for the plugin; Adds the "of each tool"Agent Use prepackaged version switch, use system version directly after shutdown                                                      |
| #4 Plug-in changes upstream        | Canceled. Plugin is the only factual source of this repository                                                                                                                                                     |
| #6 Delete and clear                | When called, the deletion was refused, but replaced by the words "discrete the entrance and check the process"; Delete call marks, remove doors and delete logs of intent; Start cleanup consolidation into a rule |
| #7 Agent A state to describe.      | No change: Agent Only know if the pre-assembly version is working and prompts the help preloading tool to view                                                                                                     |
| #11 Management interface           | One card per tool                                                                                                                                                                                                  |
| #12 Display and use when upgrading | was replaced by the following: to continue to use the old version that had been installed until the new version was ready; dialogue box displays both the active and the target versions                           |

The rest of the decision remains unchanged. The scope of the first issue of "LabreOffice only, not General Package Manager" was extended to a universal pre-packaged link; The pre-assembly process is still not dependent on resolution and does not install packages as required.

## Comments

### 2026-10-28 – Implementation commenced

- Baseline:`cfc0c89c5c8261cb1b637b26d2c4fd20a02ad105`; Integrated branch: `feat/libreoffice-preinstall`.
- This time, it's from 02 to 10; We have to finish the local implementation. CDN Pre-deployment retention obstruction; 12 Maintain manual validation coverage.
- Add Desktop E2E Keep it open for review and not for self-correction. It's only here. macOS Arm64 Authentication.

### 2026-10-28 — Local Integration Submission

- Certified realization submitted as `8d5b8529d7d9b42db91fedb561f6a330ca54810d`; Submission of upstream plugin sources `2c549e1da220d26ce92cfdbe7648e945ee2c27df`. Two-axis review of Standard 0, Spec 0. Root check, CLI Independent evidence is available for inspection, 87/87 nodal engineering, 9/9 for current round P1 desktop and 1/1 for real resources loopback; Keeps the failed batch and does not rerun successfully into the original batch.
- 02～09 done;10 sustained due to Linux arm64 obstruction in-progress; Wait for the truth. CDN Hold on. in-progress;12 ready-for-human.11 Desktop Candidates All manual-review/pending No, it's not. No push, create MR or deploy.

### 2026-10-28 – Revert semantics and three P2 portals

- Four decisions have been implemented: the variables are only targeted at the current target; Any system LibreOffice version can be returned; (b) Clean up the system before reruning it once and cancel the non-rerun if the managed operation fails; When no program is available, the desktop is selected by the user to wait or Agent Installation; Turning off automatic preloading still gives priority to the already managed version. 26.2.x See 09/10 for a realistic measurement and justification for the retention of available resources.
- A unified upstream entry is used every time a record is read, and attempts are made without sharing the profile or recalculating the checkback. PDF Callers to declare private temporary products, clean up before each attempt, to prevent the successful export of the residual embezzling system of the managed failure; The return is issued only after it has proved that the failure has been made to retain the old delivery and the system has actually produced the results.
- P2: Bash merger output assertion amended; (a) The scrollbar increases positioning and removes the width transition; Use the example of the remote to finish the real first round and then press CLI The physical process name is the environment to read, and the non-empty collection must be established. Linux process.title It will overwhelm the original cmdline, so we can't just search. app-server parameter.
- Authentication: root typecheck/lint, CLI typecheck 33/33/lint, architecture, affected works 75/75, Bootstrap 48/48, SEA 45/45, Aadaps 4/4; There's no other system program found. PATH 4/4 below adopted. The upstream final 40/40 consists of true acceptance 26.8.1, four target build, definitive package and 49 plugin metadata validation approval.
- All nine small-pack candidates for this machine have been given evidence of their success: first batch `desktop-e2e-20261028074233675-p48607-a97ad98ab3ecc71b` is 6/9; env/delete `desktop-e2e-20261028084526962-p71136-aced68d2b8ccf596`, controls reduced-motion) By `desktop-e2e-20261028085916394-p1001-ce8b1da1f8a7ed6f`, release-isolation # By `desktop-e2e-20261028091602509-p30172-3d4540e1e9deb3cf`. Do not rerun them all as first.
- The real bag is finally replayed. `desktop-e2e-20261028100412567-p60573-d91a4f7331e33bad` 1/1: Discontinuation of process in depressure, confirmation of new PID, unrecorded, stagging empty and not automatically reset; Manually retry the original session from the system 262.6.3 to be administered 26.8.1 The closure of the automatic preloading is still available and the document/formula/signature and actual deletion is approved.
- Docker SSH `local-docker-20261028083608-747375` 1/1: Real first round at the far end of the plane to be isolated; 6 observed CLI Process, all without in-house installation log variables, and remote without a directory of managed resources. It's still a simulation network, which doesn't mean Linux LibreOffice is already running.
- The candidate ' s own waiting boundary and signature folder was amended during the validation: the confirmation box and the first snapshot had to wait for a visible state; Disable certificate discovery, limited language package and no time stamp for local packaging applications ad-hoc Sign to avoid errors in the certificate selection and hundreds of unrelated resource signatures. The retention process takes up a record of failure in the timeout of the probe, the failure to complete the initial session, the cut-off of the outer budget, etc., and does not expand the product ' s status machine or ease the removal of the security door.
- Remaining boundary: Standard user accounts, duly signed asar package, complete Chinese name matrix, other OS, Windows subtree belongings and real CDN (a) Still not accepted; Not closed 10/11/12, all candidates continue pending. Upstream market-wide construction is limited by the absence of a unrelated photocraft tool chain, see 08. The remaining P3 has not been extended; xlsx import does not generate bytes caches anymore.

- The final addition of cancellation/stagger return has failed before it is passed: the user cancels arrival during the end of the timeout, retains the cancellation result and does not start the system application. This branch validates the real sub-process boundaries; The remaining UIs and normal conversion paths have not been duplicated.

### 2026-10-28 — Follow-up deficiency repair and return

- System program retains a symbol link entry name, macOS The back-end detection still reads the real program catalogue. Upstream, the red and green return assigned through the entrance, and the import and upgrading of four plugins; The verification and priority levels of the managed installation records remain unchanged.
- The disk is not documented enough to be archived and expanded bytes combined. Actual desktop playback for failed candidates `desktop-e2e-20261028130949856-p51431-97aab325a8196b67` 1/1 Pass, build source evidence as fresh-stable; The folder asserted that 1024 GB extension files and 0.5 GB archive were shown as 1024.5 GB.
- The package works are locked back. GPG Enter a strict signature check and libo structure command for order, copy and copy. Normalization 11/11 adopted; Separate copies to delete signature calls and exchange GPG Parameters, damaged lipo parameters were rejected by the test and the package was not changed.
- Native Linux Snap is not operational; Validation of the actual module 's access point to the assigned boundary and the machine macOS Stable version/headless program compatible. The recovery after successive collapses is still product-selective and the process is no longer semantic; Other follow-up items remain as they are.
