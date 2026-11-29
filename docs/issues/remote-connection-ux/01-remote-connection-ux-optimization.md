# Remote connection interaction and visual experience optimization

Status: in-progress

2026-10-10 Summary: 12 executed sub-votes to doe; ssh-agent/Default Key Assessment Still ready-for-human, does not automatically arrange or achieve. The parent ' s vote retains the original problem range and pending matters and does not copy the official specification ' s status sheet, error sheet and process.

2026-10-12 Add [15 — Separation of project creation from remote connection management](15-project-device-selection-and-connection-management.md), Status ready-for-agent. The ballot is an identified interactive target for the next round and has not yet been implemented; The scope below describes the original contract in which the 02-14 batch was retained,15 and the alternative range for access, connection completion and draft return is based on the text.

## Problem and Current Specification

The original problem was the difficulty of understanding the connection error, the inconsistent state, the long lead path, the lack of post-wire content and recovery access, and the fragmentation of equipment management and visual rules. The current facts are maintained by the following documents:

- [Connect UX](../../architecture/remote-device-connection-ux-spec.md) Five-state, error, three-screen wizards, equipment cards, logs, installation previews, updates and accessibility.
- [Project Navigator](../../remote/project-first-remote-navigation-spec.md): Tilt project, retention of catalogue intent, reconnection in situ, navigational restoration and historical data boundaries.
- [R3 Master Specification](../../architecture/r3-source-server-remote-architecture.md): Identity, Host/Source Authority, version and migration.
- [Design specifications](../../../DESIGN.md): Theme, semantic colour and component scale.

### Scope and boundaries

- ** Ranged by interactive processes** without changing the semantics of the field model, the connector and the task protocol; Only the contractual extensions listed below are allowed.
  - `sourceServerId` The three-tier model remains unchanged.
  - The navigation contract for "Playing Project + Connected and Selected Directory" remains unchanged.
- ** The permissible contractual changes are limited to the following five** (sections 4, 5 at 2026-09-29, confirmed by the user, for the purpose of servicing [11 — Connect Middle Screen to Selected Directory](./11-connecting-and-directory-screens.md)):
  1. Connects the error code set extension.
  2. Add "Recent Operations Log for Reading Devices" to the service level.
  3. Updates the reminder to re-record it for a permanent saving. It belongs to UI local preferences, not protocol.
  4. Manage snapshots to provide read-only installation previews: release versions, remote physical installation paths and installation package size. The size of the package does not pretend to be depressive.
  5. Provides a read-only list of tasks running at the remote end: a projection of the activities along the existing tasks owner, a copy of which is available at www.un.org. `running-tasks --json` and manage snapshots to be submitted to the mandatory update confirmation interface; The old remote end, which did not support the capability, clearly indicated that the list was not available.
  - Items 4 and 5 do not change the operation, connect, and durability `status.json` Format, area identity segregation or desktop `continuous` Cell phone `replayable` Restore semantics.
- **Shrink and dissensitization of progress logs ** Behavior repair of major processes and host side, no new contract.
- **ssh-agent and the default key is not committed. ** Supporting config IdentityFile/IdentityAgentDefault `~/.ssh/id_*`, ssh-agent(Windows above OpenSSH interface or Pageant) require a separate assessment of service level changes and cross-platform differences, and the results are presented to the user for a scheduling decision.
- ** Change desktop end only. ** Cell phone Web `/remote` No adjustment, only return, guaranteed no return.
- ** Impacts only the recovery of the desktop end. ** Changes related to the restoration of time series only work on the desktop `continuous` Resume, cell phone. `replayable` The restoration of the border remains the same.

## Submission and evidence

| Submission                                                                                                                        | Record Status   |
| --------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| [02 — Connection logs and wrong compacts](02-connection-log-and-error-contract.md)                                                | done            |
| [03 — Remote connection demonstration models, 5 states and terms](03-presentation-model-states-and-glossary.md)                   | done            |
| [04 — Wizard bleeding and process controller extraction](04-wizard-p0-fixes-and-flow-controller.md)                               | done            |
| [05 — Set up page protection, edit connections and field references](05-settings-safeguards-edit-and-scope.md)                    | done            |
| [06 - Interactive prototypes and reviews](06-interaction-prototype-review.md)                                                     | done            |
| [07 — ssh-agent Evaluate with Default Key](07-ssh-agent-default-key-evaluation.md)                                                | ready-for-human |
| [08 — Breakline experience reconnected to the ground](08-disconnect-experience-and-in-place-reconnect.md)                         | done            |
| [09 — Back to square one after reconnecting or restarting](09-restore-after-reconnect-and-restart.md)                             | done            |
| [10 – Three-screen Wizard: Bones, Unified Selection Screen and Collection Progress Line](10-three-screen-wizard-and-selection.md) | done            |
| [11 — Rewrite to connect middle screens and selected directory screens](11-connecting-and-directory-screens.md)                   | done            |
| [12 — Sidebar, Session Head and Menu](12-sidebar-header-and-menus.md)                                                             | done            |
| [13 – Setup of page device cards, uncompleted connections and updates](13-settings-device-cards-and-updates.md)                   | done            |
| [14 — Visual grinding and accessibility](14-visual-polish-and-accessibility.md)                                                   | done            |
| [15 — Separation of project creation from remote connection management](15-project-device-selection-and-connection-management.md) | ready-for-agent |
| [27 — New Lined and Colored Sheets](27-new-connection-form-polish.md)                                                             | done            |

Sub-cards retain root causes, corresponding specs and running evidence. Don't mean... formal/CI Access; [Case Contents](../../conversation-session-case-catalog.md) This is the first time I've been able to get a picture. [Overwrite Matrix](../../testing/conversation-session-e2e-coverage-matrix.md) Registration of test files, pending status and evidence.

## Out of Scope

- ** Cell phone, Web `/remote` and interactive adjustments**, including R3-ISSUE-017 The device name is not true. This time only promises not to retreat.
- ** Screening or grouping of equipment and projects on a large scale (20 or more). ** Navigation continues to flatten.
- ** Free time break when the device is online but not open. ** This will change the connection to the status machine.
- ** The functional domain of the partitions of the single set page**, for example, the fixed function of the sub-intellectual body. This time only the visible label is given.
- **The hook is authentically operating in a remote area.**
- ** Line up offline messages and automatically reconnect when sent.**
- ** Field model, status machine and protocol changes other than the five contractual changes listed herein.**
- **ssh-agent and the default key supports. ** After a separate assessment, the user decides whether to schedule.
- The first five above are registered in open issues documents as a follow-up issue.

## Outstanding matters and historical basis

- Prototype evaluation was recorded in sub-vote 06; ssh-agent Evaluation by sub-vote 07 Retains user decision-making points.
- For a uniform discussion on topics outside the scope, see [R3-ISSUE-017/025–028](../../architecture/r3-source-server-remote-open-issues.md#connection-experience-follow-up-topics-outside-rdux-scope). Do not hide unfinished items into the body of history.
- (a) The original check of the old update direction, repeated updates of the notice, recovery of progress cannot be assumed to be operational evidence; Subsequent coverage is based on corresponding sub-votes and matrices.
- Whether or not the diagnostic log as a whole is further dissensitized will still require independent assessment; This round of contracts covers only the user ' s visible connection logs and feedback attachments.
- Original check-in baseline `e185847b58`, the temporary screenshot directory is `/tmp/pixcode-remote-ux-walkthrough/`, no guarantee that other machines will be available.
- The complete list of questions, user stories, original cut-off names and decision-making processes are submitted before they are sorted out and no longer serve as the second current specification:

```bash
git show a17a875588b8d66c2bee49236292e174df651363:docs/issues/remote-connection-ux/01-remote-connection-ux-optimization.md
```
