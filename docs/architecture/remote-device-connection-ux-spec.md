# Remote Device Connection Entry and State Display Specification

Current interaction contracts covering SSH / WSL / Docker and development Server entries. Three-screen wizards and five-state tables are the sole display rules;
original five-step wizards, device grouping, and connect-and-chat UI no longer apply.

2026-10-12 confirmed next-round goals: [Project Creation and Remote Connection Management Separation](../issues/remote-connection-ux/15-project-device-selection-and-connection-management.md)
(ready-for-agent, not yet implemented). When implementing that ticket, generic three-screen entries, mixed discovery lists, connection-success-must-enter-directory, sidebar collapsed progress positions, and close-clearing-all-drafts related rules are replaced by target specifications;
five states, error classification, logs, credential saving, and installation confirmation still follow this document. The following current-state and historical verification records do not mean new goals are complete.

- Project entries, in-place reconnection, disconnection, and restart recovery see [Project Navigation Specification](../remote/project-first-remote-navigation-spec.md).
- Identity, installation, and version gates see [R3 Main Specification](r3-source-server-remote-architecture.md); Provider automatic delivery see [Specialized Specification](../remote/provider-provisioning.md).
- Device management provides no model editing/manual synchronization entries; model settings always bind to local Environments. Skill/MCP/plugin synchronization maintains respective scopes.
- Does not change workspace identity, Host/task owner, Desktop continuous, or phone replayable boundaries.
- Acceptance and evidence see [case catalog](../conversation-session-case-catalog.md) and [coverage matrix](../testing/conversation-session-e2e-coverage-matrix.md); real runs do not equal manual promotion.

## Three-Screen Wizard and Unified Selection (2026-09-28, RDUX-10)

This section replaces descriptions of old five-step sidebar wizards, offline recent directories not clickable, and collapsed failures automatically popping dialogs. Project/chat entry tops display only "Select device → Connect → Select directory"; settings entries do not display step bars (see RDUX-27). New forms belong to the first screen, and first entries mark no steps complete. Dialog top edges are fixed at 10% from viewport tops, heights stretch downward with content, and long lists scroll internally.

- First screens are always searchable unified lists, grouped by saved devices (including states and recent directory chips), SSH config Hosts, WSL distributions (Windows only), and running Docker containers (only when Docker is available). Clicking items connects immediately; offline recent directories are likewise clickable, retaining directory intent until connection and opening. Discovery loading and failures do not block other sources or manual entries.
- Bottoms provide new SSH, manual WSL (Windows only), and Docker; development Server entries and prompts appear only in development runtimes. Form layouts see RDUX-27: hosts and ports side by side, authentication segmented switching, passwords showable/hideable, advanced options collapsed, footers left return to list and right connect.
- Forms use real form; Enter submits, ports validate as decimal integers 1–65535, hosts and usernames trim leading/trailing spaces. Screen switches move focus to first operable controls, form screens to host fields; after selecting aliases, associated labels display. Docker dropdowns and manual inputs are mutually exclusive with label associations; distinguish Docker unavailable from no running containers.
- When config Hosts lack passwords, supplement them on connection screens; do not require re-entering Host information. When usernames are missing, return to filled forms. Existing Profiles lacking credentials continue existing supplement-credential flows.
- Collapsing only changes visibility, retaining all drafts, aliases, targets, and requests. Project area tops display two-line cards: device names and stage percentages, current stages, progress bars below; percentages are completion proportions of existing stages. After failures, remain collapsed, cards take danger colors and display reasons until clicked to restore views. Success enters directory screens (directly opens if directories exist), cards disappear.
- Restoring collapsed cards restores only the same flow; new explicit connection entries have independent intent identifiers, and idle flows in failure, cancellation, form, or pending-credential states yield to that intent. Even if Profile, WSL distribution, or target values are identical, they must be reconsumed using latest parameters; before acceptance revoke old epochs, clean pending confirmations and old directory intents, and late credentials/results must not revive old flows. During actual link establishment/updates or connected pending directory selection, retain current flows without preempting resources.
- Closing cancels current connections, revokes request ownership, and clears all form drafts; persisted input histories are retained. Late discovery/credential/connection results after closing must not reopen old flows.
- Exception (2026-10-30, ZCT-2116085848489570304): while remote updates initiated by wizards themselves are in progress (including waiting for forced-update confirmation), closing (title-bar close, Esc, clicking masks) equals collapsing. Local machines cannot stop remote updates; collapsing retains original intent, after updates complete continue reconnecting and opening original projects, and completion results follow background completion prompts. Background cards' "Cancel" still abandons this connection intent, while started remote updates continue to completion. Confirming device identities ("Use as new device") is not updates; closing during progress still follows closing: revoke intent, late confirmation results no longer continue connections, and no background cards remain.
- When selection, configuration, and directory screens proactively collapse, corresponding restore cards are also provided; non-connection states do not fake progress. Directory navigation paths are retained by wizards, browser instance unmounting revokes old requests, and after restoration old responses cannot overwrite new directories. Connection-success closing removes cards, changing targets clears directory paths.

```text
List / Form → useRemoteConnectionFlow (sole wizard session owner) → existing connection commands
                   ├─ current requestId / epoch → results, wait points, directory intent
                   ├─ collapse → same session directly renders sidebar cards (portal only registers DOM containers)
                   └─ close → revoke epoch / cancel requests / clear drafts
Desktop continuous and phone replayable Host, attachment, snapshot, and recovery boundaries retain existing contracts.
```

Acceptance seams follow parent specifications: wizard DOM + service ports, and real SSH Desktop E2E (config first-connection operation volume, offline recent directories, collapsed failures, and closing drafts). Complete layouts for connecting and directory screens see RDUX-11.

## New Connection Form (RDUX-27, 2026-10-14)

This section defines forms shared by settings-entry "New connection" and project/chat-entry "New SSH connection". Only display and frontend interaction change, not connection flows, protocols, or form-state semantics. Implementation tickets see [#27](../issues/remote-connection-ux/27-new-connection-form-polish.md).

```text
Settings entry                                   Project/chat entry
┌ New connection                     — × ┐      ┌ ① Select device ─ ② Connect ─ ③ Select directory  — × ┐
│ root@10.0.0.5:2222 (live preview)   │      │ New connection [SSH]                         │
│ [▣SSH|▣WSL|▣Docker]  Import from SSH config ▾ │ user@host:22                           │
│ (🔗Associated Host dev-box ×)        │      │ Host + port / username / authentication / advanced options │
│ Host + port / username / authentication / advanced│      ├────────────────────────────────────────┤
├──────────────────────────────────┤      │ ← Return to list                      [Connect] │
│                 [Cancel] [Add and connect]│      └────────────────────────────────────────┘
└──────────────────────────────────┘
```

- **Header**: both entry titles are "New connection", with no explanatory sentences. Below titles, monospace fonts live-preview connection targets (SSH `user@host:port`, Docker container names, WSL distributions); when unfilled, light placeholders display. Project/chat entries display type tags beside titles; settings entries do not, because type switching already expresses types. Settings entries do not display step bars.
- **Type switching**: SSH / WSL (Windows only) / Docker use segmented controls, each with type icons; selected items use corresponding type colors' light backgrounds, strokes, and foregrounds (same source as `RemoteConnectionKindTag`). Each type-switching item is itself a connection type tag, within DESIGN.md "type tokens only for type tags" allowed scope; other tabs retain neutral selected states.
- **SSH config import**: only settings entries provide "Import from SSH config ▾" on the right of type-switching rows, opening existing searchable popovers; when no Hosts exist buttons are disabled with reasons, and read failures give warnings below without blocking manual entry. After selecting Hosts, SSH type-color association tags "Associated Host xxx ×" and "modifying any field automatically removes association" display above hosts. × only removes associations, retaining filled values. Project/chat entries provide no alias entries (previous-screen lists already provide config Hosts); when returning to forms from lists, association tags still display. Edit-connection dialog alias selection remains in advanced options.
- **Field layout**: hosts and ports on same rows (ports about 6rem, side by side on narrow screens too), usernames occupy rows alone; "Authentication method" labels and segmented controls share rows, credential inputs follow immediately. Advanced options are compact text triggers with no separator dashed lines. Field labels use `text-ui-sm`.
- **Paste splitting**: when pasting `user@host`, `user@host:port`, or `ssh user@host -p N` (including `[IPv6]:port`) in host boxes, split into hosts, usernames, and ports, displaying success prompts "Recognized …" below hosts; other content pastes unchanged. Pasting counts as manual modification and removes alias associations. Triggers only on paste.
- **Focus**: when forms open, focus is on hosts. After importing Hosts, focus moves to first empty required fields; when all are filled, moves to main operations.
- **Validation**: validate on submission, errors display below corresponding fields (`aria-invalid` + `aria-describedby`), focus moves to first erroneous fields; thereafter fields becoming valid clear errors. Footers no longer display validation text, main operations are not disabled. Real connection failures still use top error bars. Validation rules' sole source is `collectRemoteFormFieldErrors`, reused by `buildRemoteTarget` and edit-connection dialogs.
- **Docker / WSL**: delete top explanatory paragraphs. Docker input methods (select running containers / manual input) use neutral segmented controls; when Docker is unavailable, warning cards display below selectors, and when no running containers exist neutral prompts display. Container candidate rows display Docker type-color icon blocks on the left. WSL running-as-root reminders retain warning cards.
- **Color scheme**: reuse only existing tokens. Type colors are used for type switching, association tags, candidate-row icon blocks, and project-entry type tags; warning cards use `warning-surface`, paste recognition uses `success`, field errors use `destructive`; main operations and authentication-method switching remain neutral.
- **Footer**: settings entries right-align "Cancel" and "Add and connect"; project/chat entries left "← Return to list", right "Connect". Footers have only one separator line.

## Wizard P0 and Flow Ownership (2026-09-27, RDUX-04)

When manually creating connections directly reuses already-online connections, display "This device is already connected through `<connection description>`, existing connections were used directly". Descriptions come from connection targets Hosts actually reuse, not this form's values; passwords or private-key passphrases not participating in authentication this time are not saved and do not overwrite existing credentials. Prompts remain visible after entering directories or original projects, and connection descriptions reuse unified display models (e.g. `SSH · dev@host:22`). Whether prompts belong to original new intents, credential supplementation, installation confirmation, and update retries continue existing behavior; selecting saved devices, settings-page connections, online-device directory selection, and background reconnections do not prompt. Host connection results carry optional `reusedConnectionTarget` (desensitized targets), passed through by Main by requestId; UI snapshots cannot guess reuse. Window registries can project existing entries' reuse; when entries are missing, must continue consuming Manager physical connection reuse results. Before Host link establishment, register only profiles without new credentials; only after actual connections complete without reuse commit this time's credentials; failures, cancellations, same-device merges, or concurrent joins do not overwrite saved values; the sole wait-point exception is discovering upgrade needs after actual authentication: only requests executing authentication can save credentials at that wait point, calls joining the same request cannot submit another password; management services can continue updates under original profiles.

Wizard entry intent, installation waiting, cancellation, collapse/close, and result destinations are held solely by `useRemoteConnectionFlow`; form drafts continue `useRemoteConnectionForm`, real connections and credentials still belong to Hosts. Missing credentials stop at connection steps, main operation "Supplement password" returns to configuration and focuses passwords or private-key passphrases; after supplementation retain original directories and download methods. During connection, main operation "Cancel connection" immediately revokes that request's UI ownership; proactive cancellation displays "Cancelled", retains retry entries, and does not enter error panels.

```mermaid
stateDiagram-v2
  Configuration --> Connecting: Submit / create requestId
  Connecting --> WaitingForCredentials: Missing saved credentials
  WaitingForCredentials --> Configuration: Supplement password / focus
  Connecting --> WaitingForInstallation: Confirmation needed
  WaitingForInstallation --> Connecting: Agree to install / retain result intent
  WaitingForInstallation --> Cancelled: Cancel
  Connecting --> Cancelled: Cancel / revoke requestId
  Connecting --> DirectoryOrOriginalProject: Current request succeeds
  Connecting --> Error: Current request fails
  Cancelled --> Connecting: Retry / new requestId
```

Collapsing only hides current flows, success enters directories, failures retain sidebar results (per RDUX-10); closing revokes current requests and releases unconfirmed sessions. Late results of revoked requests cannot overwrite subsequent flows, late temporary sessions are only recycled. This extraction does not change Host, workspace identity, Desktop continuous, or phone replayable recovery boundaries.

## Unified Display Contract (2026-09-27, RDUX-03)

This section replaces four-state mappings, pending→offline, states borrowing connection type colors, and engineering terminology in following text and old design specifications; old connection flows are constrained by [Project Navigation Contract](../remote/project-first-remote-navigation-spec.md). Layout contracts see this document's RDUX-10/11/13 and project navigation specifications.

### Remote Connection Display Model (Unified UI Display)

A pure-function module mapping "device and project connection facts" to "display results users see". The following interfaces **can only** take state display from here and must not compute it themselves:

- Sidebar project rows, detail cards, session headers, session banners
- Settings-page device rows, wizards, task-row device tags
- "Open remote project" menus
- Create-project dialog device selection (layouts see [Create Project Dialog Layout](../specs/project-editor-dialog-ui.md))

Remote-control Headers read attachments under existing workspaceIdentity session resolvers and do not require tabs to carry remoteSessionId. Device names are obtained from shared window project-directory Hosts corresponding to the same identity, with Desktop device-management names taking priority; borrowing other devices by path is forbidden. After connection removal, display not connected; after re-registration, update; do not add connections or retries.

Existing three mapping sets are deleted and merged into this module: device aggregate state mappings, sidebar project connection state mappings, settings-page state tags and display helpers.

Inputs:

| Input                         | Meaning                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------- |
| Device aggregate state        | Device-level states from Source authoritative projections                                   |
| Project attachment state      | Whether project mounts are ready; devices online does not equal projects ready              |
| Installation and identity     | Not installed / installed / identity pending confirmation (connection targets have changed) |
| Upgrade needs                 | None / optional update / remote must update / local Desktop must update                     |
| Disconnection source          | User proactive disconnection / abnormal disconnection / not yet connected at startup        |
| Automatic recovery progress   | Currently attempt n of 3                                                                    |
| Recent errors                 | Classified connection error codes and stages                                                |
| Credential completeness       | Whether saved passwords or private-key passphrases are missing                              |
| Connection method and address | SSH / WSL / Docker, and addresses, distributions, or container names                        |
| Device display name           | User-changed names take priority, defaults use SSH alias                                    |

Outputs:

| Output                          | Description                                                                                                                                               |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Visible state                   | One of 5                                                                                                                                                  |
| State copy and short state text | Short text replaces device names in project rows                                                                                                          |
| Semantic color                  | Success / in progress (new) / neutral / warning / danger                                                                                                  |
| Icon                            | Project rows have only one icon slot                                                                                                                      |
| Main operation                  | Connect / Disconnect / Cancel connection / Update remote / Update Desktop / Install and connect / Confirm new device / Supplement password / Retry / None |
| Cause and fix operation         | From error classification                                                                                                                                 |
| Recovery progress copy          | E.g. "Automatic recovery 2/3"                                                                                                                             |
| Connection description          | E.g. `SSH · dev@localhost:2222`, generated by connection method                                                                                           |

5 visible states:

| Visible state     | Triggering facts                                                                                                                                                                       | Semantic color                                              | Project-row icon         | Main operation                                          |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------ | ------------------------------------------------------- |
| Connected         | Devices online and project attachments ready                                                                                                                                           | Success (displayed only in detail cards and settings pages) | Neutral cloud, no marker | Disconnect                                              |
| Connecting        | Explicit connections, in-place reconnections, or automatic recovery in progress; or devices online but attachments not ready                                                           | In progress                                                 | Single spinner           | "Cancel connection" in wizards, none elsewhere          |
| Not connected     | User proactive disconnection, not yet connected at startup, offline before automatic recovery                                                                                          | Neutral                                                     | Crossed-out cloud        | Connect                                                 |
| Needs handling    | Installation needed, remote must update, local must update, identity pending confirmation, missing credentials                                                                         | Warning                                                     | Cloud + `!`              | Corresponding operations by cause                       |
| Connection failed | Most recent explicit connection failed or automatic recovery exhausted, and causes do not belong to "Needs handling"; or devices online but this read of that device's projects failed | Danger                                                      | Cloud + `✕`              | Fix operations by error classification, default "Retry" |

Determination rules:

- **"Needs handling" takes priority over "Connection failed".** As long as executable fix actions exist, display "Needs handling".
- **User proactive disconnection always maps to "Not connected".**
- **"Updating" overwrites old copy**, no longer displaying previous "needs update" or error copy.
- **Optional updates do not change visible states**, affecting only settings-page device-row auxiliary information (neutral "Can update to vX") and expansion-area banners. Settings navigation displays no aggregate state dots (removed 2026-10-24).
- **Non-online states must have text** (short state text or detail-card text) and cannot be expressed by color alone.
- **When devices are online but project reads fail** (e.g. remote databases cannot open), that device's project rows display "Connection failed", detail cards display error classification and "Copy error", and original text is this read's error. Errors come only from sidebar most-recent read results, are not persisted, and are not written back to device states. After next reads succeed, automatically return to "Connected". Do not add retry loops; continue existing read triggers (directory changes, window focus, etc.). When devices are not online, do not use read errors and still display by connection states. If devices are not yet online when reads start, this read's rejection does not count as read failure: when connections complete during reads, project rows still display "Connecting" and must not treat pre-read rejections as post-online failures.

### Connection Error Classification

- **Error-code contract.**
  - Main processes and hosts produce one error code from error-code sets plus one non-empty message for every transport or deployment failure.
  - Domain error codes adapters have confirmed take priority over `cause` text inference; unclearly classified `AggregateError` and stage wrappers continue searching inner error codes.
  - When messages are empty or unrecognizable, classify as "Unknown", never discarding error responses because schema validation fails. This is exactly the root cause of "forever stuck at connecting when connections are refused".
  - Probes classify only remote environment checks' own failures as "precheck failed": probe scripts exit nonzero. When remote platforms are unsupported, classify as "remote system unsupported": uname reports Windows (e.g. MSYS); probe scripts fail because targets are Windows native shells (stderr contains cmd/PowerShell features, e.g. `CommandNotFoundException`, `is not recognized as`); architectures are not x64/arm64 (e.g. riscv64). Stderr with only garbled text (containing illegal UTF-8) is not Windows evidence: POSIX login-shell startup scripts and WSL `wsl.exe` UTF-16LE prompts produce garbled text, and such failures still classify as "precheck failed" retaining original stderr as diagnostics; Windows hosts with only GBK and other local-encoding errors without above English features likewise display precheck failed, a known tradeoff. When Linux remote glibc is below bundled runtime 2.28 floors or is musl, do not classify as errors; only display `warn` in connection logs noting detection results and possible startup failures, continue installation or connection, and add no confirmation steps; subsequent real installation or startup failures still report by their stages. Transport failures when establishing connections or executing probe commands (e.g. handshake timeouts, connections disconnecting before handshakes) receive no stage fallback; when unrecognizable classify as "Unknown"; when disconnection automatic recovery exhausts budgets, display "Automatic recovery stopped" accordingly without prompting installation-environment problems.
  - Shared types and runtime schemas extend synchronously. When UI encounters unrecognized error codes, fall back to "Unknown" generic copy, retaining backward compatibility.
- **Classification and display:**

| Classification                                  | Typical sources                                                                      | Title                                           | Fix operation                                                                                                                                                                                                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication failed                           | Password or private key incorrect                                                    | SSH authentication failed                       | Modify password or private key: re-enter passwords or private-key passphrases in place on connecting screens (same interaction as "Password needed"); when usernames or private-key files must change, return to forms, focus that field and mark errors |
| Missing credentials                             | No saved passwords or passphrases                                                    | Password needed                                 | Supplement password (belongs to "Needs handling")                                                                                                                                                                                                        |
| Additional verification needed                  | Interactive prompts explicitly require dynamic codes (e.g. `Verification code`, OTP) | Server requires additional verification         | View details; two-factor verification currently unsupported, prompt to use private keys or SSH agent instead, do not display password inputs                                                                                                             |
| Connection refused or unreachable               | ECONNREFUSED, EHOSTUNREACH, ECONNRESET                                               | Cannot connect to host                          | Check address and port; retry                                                                                                                                                                                                                            |
| Timeout                                         | ETIMEDOUT                                                                            | Connection timeout                              | Retry                                                                                                                                                                                                                                                    |
| Host not found                                  | ENOTFOUND                                                                            | Host not found                                  | Modify host                                                                                                                                                                                                                                              |
| Host key changed                                | host key mismatch                                                                    | Host identity has changed                       | View security notes, do not provide one-click ignore                                                                                                                                                                                                     |
| Download, upload, precheck, installation failed | Deployment stages; precheck includes only remote environment check failures          | State separately which stage failed             | Retry; only for SSH with local download, additionally provide "Use device direct download instead"                                                                                                                                                       |
| Remote space or permissions insufficient        | Deployment or startup stages                                                         | Remote space insufficient / no write permission | View details                                                                                                                                                                                                                                             |
| Remote system unsupported                       | Windows native hosts, non-x64/arm64 architectures                                    | This device's system is unsupported             | View details; explain only Linux / macOS x64 and arm64 are supported, Windows should use WSL instead; do not provide download retry                                                                                                                      |
| Version incompatible                            | Handshake stages                                                                     | Update needed                                   | Update remote or update Desktop (belongs to "Needs handling"); when Desktop is older, wizards and device expansion areas additionally have secondary action "Switch remote to <version>", requiring second confirmation                                  |
| User cancelled                                  | Cancelling installation or connections                                               | Cancelled                                       | Reconnect, and do not display in error styles                                                                                                                                                                                                            |
| Unknown                                         | Fallback                                                                             | Connection failed                               | Retry + details                                                                                                                                                                                                                                          |

- **Original errors** collapse in "Details" and can be copied.
- **Copy** distinguishes by connection method, giving WSL and Docker variants. All copy is available in Chinese and English.
- **Display locations**: errors display in place in wizard panels, device expansion areas, session banners, or project rows. Toasts are only for background events and must carry "View details" able to jump to corresponding devices.
- **Fallback when capabilities are insufficient**: if host-key changes cannot be reliably identified by current transport layers, classify as "Unknown" and do not guess.

### Terminology and Copy

| Words users see          | Meaning and usage                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Remote device            | One remote machine; one WSL distribution or one Docker container each counts as one                                 |
| Connection               | One way to access a device, displayed by connection descriptions; when multiple exist call them "other connections" |
| Project / Task           | Unchanged                                                                                                           |
| PixCode Server           | Appears only in installation and update scenarios                                                                   |
| Distribution / Container | Replace distro, and command names such as docker exec and docker cp, respectively                                   |

- **Words forbidden in interfaces**: link, route, Source Server, generation change, canonical history, canonical, direct-tcpip, remote component, device short ID. Device IDs can be copied only in "More → Device information".
- **Identity generation changes rewritten in user language**: e.g. "connection target identity has changed" + "Use as new device".
- **"Connecting" stage copy** generated separately for SSH, WSL, and Docker.
- **New and rewritten copy** must all have Chinese and English, and English copy must likewise validate project-row widths.

### Design System

- **Add "in progress" semantic colors**, including surface and foreground tokens, written into design specifications and token documents. "Connecting" no longer borrows SSH type colors or amber.
- **SSH, WSL, Docker type tokens** are used only on type tags; new-connection form type switching, association tags, and candidate icon blocks belong to type tags (RDUX-27).
- **Clean noncompliant forms**: font sizes outside type scales, hardcoded colors, arbitrary-value colors, icon sizes and radii outside specifications.
- **Dark themes**: review contrast of state tags, sidebar, and settings navigation.

### Display Ownership and Acceptance

```text
Host connection states / Directory installation identities → existing management snapshots
Project attachments / automatic recovery facts → UI pure-function display models → states, main operations, colors everywhere
User operations → existing connection wizards / update commands → Host owners → next snapshots
desktop continuous and mobile replayable attachment recovery paths retain original boundaries
```

- Device error codes/original text and project errors are input separately: project errors may already be localized and cannot overwrite device-error original text used for authentication classification. Root forwards existing project recovery facts to headers/task rows through read-only Context; display results retain profileId producing states so correct connections are fixed.
- Two public seams: `resolveRemoteConnectionPresentation` state projections, `classifyRemoteConnectionError` error classification; they hold no mutable business state.
- Table-driven coverage of parent-specification state combinations, all 02 public error codes and unknown fallback, SSH/WSL/Docker copy, and local-download gates.
- Components use DOM assertions for model outputs; first reproduce local update direction, pending states, double spinners, and invisible recovery-progress problems.
- After proactive disconnection, sidebar and settings are both neutral not connected; real SSH E2E validates and synchronizes case catalogs.
- Token contrast, forbidden-word, and Chinese-English key consistency checks; Desktop light/dark themes/narrow screens and existing phone recovery regression.

## Device Names and Compatibility

### Project-Row Device-Name Display Preference

Remote device page bottoms use "Preferences" titles, providing "Hide project-row device names" beside startup automatic reconnection, default off. This is a local UI display preference and does not belong to Source or connection configurations; all Desktop windows synchronize immediately and retain after restart, phone remote control does not consume it. Project-row hiding scope and complete identity details follow [RDUX-HIDE-DEVICE](../remote/project-first-remote-navigation-spec.md). Chinese-English copy and light/dark themes continue existing Switch row layouts.

### Device Default Names

- When new Sources first handshake, if current SSH Profiles' `target.sshConfigAlias` is non-empty, default `displayName` is the trimmed alias.
- Without aliases, continue using `hostname · osUser`; when both are missing, fall back to `sourceServerId`.
- Existing Sources' `displayName` always takes priority, avoiding overwriting user renames.
- New Sources discovered after identity change confirmation use the same rules.
- Aliases still do not participate in `workspaceIdentity`, Profile deduplication, or device identity determination.

### SSH Credential Downgrade Compatibility and Self-Healing

- Source Profiles remain current-version SSH credential authority; when writing `lastWorkspaceSession` for old Desktops, each workspace uses independent `remote-workspace:<legacyIdentity>:*` mirrors, avoiding old versions deleting shared Profile secrets when closing one workspace.
- Rollback snapshots must first write Profile secrets to legacy mirrors through `credentialService`, then write corresponding credential keys; when mirror writes fail, forbid committing settings references.
- When the same exact SSH route has multiple legacy workspaces, non-sensitive target metadata still takes the latest `lastOpenedAt` entry, passwords/private-key passphrases separately take the latest "actually valued" entries. Values local machines cannot decrypt count as "no value", are skipped without rewriting original records, and must not fail Directory initialization.
- Profile migration writes `connection-profile:<profileId>:*` references only after secret copying succeeds; empty references no longer propagate into new dangling references.
- `SourceServerDirectory.initialize()` performs idempotent audits on SSH Profiles that completed migrationVersion=1: when canonical secrets are missing or undecryptable, recover only from legacy siblings with the same `routeKey`; when no real secrets are found, retain "interactive credentials needed" semantics without fuzzy matching.
- Host Directory connections handle likewise: undecryptable Profile secrets equal missing, `resolveProfileTarget` returns `credentials-required`, startup reconnection skips that Profile without affecting other devices; after credential supplementation overwrite original keys, and editing/deleting Profiles does not fail because of that value.
- Renderer reads of Profile secrets handle likewise (device connection flows, original-project reconnection): undecryptable equals missing. When connecting that device from sidebar projects or settings pages, connection screens display credentials need supplementation, not generic connection failures; after supplementation overwrite original keys.
- Dialogs must not call SSH when neither password nor private-key authentication chains are complete; connection screens display credentials need supplementation and allow returning to configuration. That gate is defense in depth and does not replace mirror and migration fixes.
- Does not modify workspace identity, Profile schema, credential encryption formats, or Mobile attachment semantics.

### Menus and Collapsing

- Device More menus use stable minimum widths, action rows use no-wrap layouts; content and viewports still constrain maximum usable widths.
- Device More menus provide "Remove device" in all installed states (online, offline, failed, retrying, upgrade needed, updating, etc.); removal deletes only local records and credentials without depending on remote connections, and Host `removeSourceServer` first idempotently disconnects then deletes records. "Show in sidebar" is provided only when devices have open projects; clicking exits settings and activates that device's open task workspace without depending on device online states; expanding sidebars, scrolling to project rows, or automatic focus is not required. Menus must not show empty content. Positions and availability of "Restart remote service" and "Stop remote service" see [RDLC-01](#stop-and-restart-remote-service-rdlc-01); "Reinstall remote service" see [RDRI-01](#reinstall-remote-service-rdri-01-2026-10-24).
- Collapse buttons are no longer gated by `loading || connectedSessionId`; visible at every step.
- Collapsing is not closing and does not clean state; closing semantics retain original contracts.

## Installation and Update Progress

- While automatic or manual updates are in progress, subtitles display "Updating remote service", taking priority over last connections' upgrade-needed errors; after failures or cancellation, retryable error scenes are still retained. Collapsed background cards likewise display as in progress (stages and progress, or waiting for forced-update confirmation) without displaying last connections' upgrade-needed errors.
- While wizard-held updates are in progress (including waiting for forced-update confirmation), connection screens' "Return to configuration" is disabled; closing equals collapsing (see RDUX-10). Reason: reconnecting after returning to configuration would initiate another connection to the same device during update uploads (ZCT-2116085848489570304). During device-identity confirmation, "Cancel connection" is likewise disabled and "Return to configuration" is disabled accordingly; closing does not equal collapsing.
- **"Cancel connection" during updates (2026-11-03, ZCT-2117527614209818624)**: available only when Host snapshots report that route `updateCancelable` (update local stages: checking devices, resolving and locally downloading installation packages, see R3 §6.3), with error-panel main buttons consistent with footer buttons. After clicking, submit `cancelSourceUpdate` to Hosts; when Hosts return cancelled, wizards enter "Cancelled" and can retry; when Hosts have entered remote stages (snapshots not yet delivered), do not cancel, wizards remain updating, and buttons disable with next snapshots. After entering remote stages (precheck, upload, extraction, verification, restart), both buttons return to disabled and "Return to configuration" is always disabled. Background cards' "Cancel this connection" likewise cancels this update in local stages; in remote stages it still only abandons original intent while updates complete normally. Updates initiated outside wizards are unaffected by wizard cancellation.
- Local installation-package downloads display "Downloading", percentages, sizes, speeds, and estimated remaining times in installation stages, same as upload progress. Previously that segment had no logs and wizards displayed only "Updating".
- Download/upload progress in wizards, device update logs, and recent logs merges by transport type and resource identifier: the same resource displays only the latest row (including time, percentage, size, and speed), different resources each occupy one row. Ordinary stage, warning, and error logs retain order; log row counts equal Host-returned record counts. Merging completes when Hosts write operation logs (see "Connection Logs and Failure Contract" below), with structured progress and remote-download-output plain-text progress using the same rules; UI directly displays query results without second merging. Wizard connecting real-time logs do not go through Host operation logs and merge by the same transport keys.
- When other entries connect the same device during updates, Hosts return `source-server-update-in-progress` (R3 §6.3). Wizards and project entries display it as wait point "Remote service is updating", main operation retry, while displaying that device's update logs; it does not count as connection failure and triggers no new updates. Subtitles display "Updating remote service"; collapsed background cards display as wait points (in-progress tones, waiting prompts, device rows prompt needs handling) without displaying connection failures.

```text
Wizard updating ── "Return to configuration" disabled ── Close = collapse ── Update complete ── Continue original intent (reconnect, open original project)
     ├─ Local stages (updateCancelable) ── "Cancel connection" available ── cancelSourceUpdate ── Cancelled, can retry
     └─ Remote stages ────────────────── "Cancel connection" disabled
Other-entry connect ── Host rejects update-in-progress ── Wait point "Remote service is updating" + retry
                                                    └─ Collapse ── Background cards: waiting prompts, not failures
Identity confirmation in progress ── Close ── Revoke intent (no collapse, no background cards)
```

- Upload percentages indicate only archive transport and cannot represent installation completion. Immediately after transport enter extraction stages; remote CLI outputs line-by-line JSON events `{type:"source-server-install-progress", phase}` through optional `--progress`, with phase `verify-archive`, `extract`, `verify`, or `restart`. Default CLI output and last-line result JSON are unchanged.
- Adapters validate and forward progress during command execution, reusing Host operation logs; unknown/non-progress output is not a basis for stages or success. Failures still use exit codes and final results, retaining staging cleanup, running-task guards, and rollback semantics.
- Connection-screen installation stages display localized sub-descriptions for uploading, extracting, verifying installation packages, or verifying service files; only current upload stages display percentages. Other stages retain in-progress indicators without simulating percentages. `restart` enters existing "Start service and handshake" steps until real handshakes and connection readiness complete.

```text
before: upload 100% -> [extract / verify / restart, no events] -> result
after:  Adapter upload/extract -> CLI verify-archive/extract/verify/restart
        -> Host operation log -> UI phase projection -> handshake -> ready
```

Progress facts belong to remote installers, connection states still belong to Host managers; UI only projects existing events. Do not add persisted states or retries, and do not change Desktop continuous and phone replayable session recovery boundaries. SSH/WSL/Docker share Adapter progress parsing.

Acceptance: during delayed verification, verification already displays without upload percentages; stages are visible before commands end; chunked output and non-JSON logs do not affect results; verification/restart failures cannot display ready; during automatic updates there are no old failure subtitles, and after cancellation/failure errors remain visible.

## Connection Logs and Failure Contract

- SSH, WSL, and Docker connection-failure "Feedback" entries enable diagnostic-log upload by default, and users can uncheck before submission. Prefilled most-recent 30 lines of desensitized connection logs and diagnostic ZIPs are two materials; logs in body text cannot disable attachment defaults; submission and recovery selection follow [Feedback Log Semantics](../feedback-simplified-flow.md#log-semantics).
- Hosts forward only progress connection pipelines proactively report through `onLog`; console and other services' diagnostic output does not enter user-visible logs. Uniformly filter absolute paths, credentials, tokens, connection profiles, and device identifiers; paths with spaces filter by quote or explicit path-field boundaries, retaining non-path failure causes after paths; unquoted path tails that cannot be disambiguated remain conservatively masked, retaining only explicit diagnostics such as exit codes; wizards, recent logs, and feedback use identical filtering results. Known secrets such as passwords and private-key passphrases mask only by complete tokens (when both ends of secrets are letters, digits, or underscores, adjacent characters cannot also be such characters); substring replacement is forbidden, otherwise short passwords would change fixed copy such as `device` into `[redacted]ice`, reverse-inferring passwords.
- Waiting for installation confirmation records as info. Failure responses always include non-empty messages and shared-registered error codes; confirmed domain codes take priority over cause text inference, and unclearly classified AggregateError and stage wrappers use recognizable inner errors. SSH authentication and known private-key decryption failures receive `remote-authentication-failed` from SSH adaptation boundaries, and stage fallback does not overwrite that classification; in this connection attempt, when keyboard-interactive names, descriptions, or prompt text explicitly require dynamic codes or two-factor verification (`verification code`, `one-time`, `OTP`, `passcode`, `second factor` / `two-factor`, `2FA`, `MFA`, `authenticator`, dynamic code, dynamic password) and authentication ultimately fails, SSH adaptation boundaries assign `remote-authentication-unsupported` without prompting "check username, password, or private key". Prompt rounds and counts are not evidence: after wrong passwords, servers repeating `Password:` in the same round, or other-text challenges (e.g. `LDAP Password:`) all retain `remote-authentication-failed`, preserving in-place password-supplementation entries; when keywords are not recognized, fall back to authentication failure, a direction letting users continue supplementing credentials. That record belongs only to single connection attempts: when automatic recovery reuses the same SSH backend to reconnect, judge anew without reusing prompts seen in previous connections. Authentication-success flows are unchanged: every prompt still answers the same password; UI Chinese-English classification synchronizes, and old codeless text retains compatibility fallback. Connection refused/unreachable, timeout, DNS, trusted host-key errors, download, upload, precheck, installation, space, permissions, cancellation, and unknown classify separately, with Chinese-English mappings synchronized.
- Host connection management services are sole owners of recent operation logs; each device retains at most 100 lines of the most recent connection or update, only in runtime memory. When writing upload/download progress, retain only the latest row of the same transport: those with `progress` merge by stage, remote wget/curl bypass-output plain-text progress (without `progress`) merges by transport type and resource identifier, with key parsing shared with wizard real-time logs through `@pixcode/shared` `getRemoteTransferProgressKey`. Reason: plain-text progress once appended every second, and slow-network downloads exceeding about 100 seconds would squeeze out same-operation start, precheck, and warning logs, with sidebar elapsed times also distorting as first logs were squeezed out. Not-yet-handshaken connections isolate by profile; after handshakes they belong to sourceServerId, and different routes of the same device share recent operations. New operations replace old logs, and late output from old operations cannot overwrite new operations. Internal reconnections after updates belong to the same update. Connections rejected during updates are not new operations and neither write nor replace update logs.
- `getRecentOperationLogs(profileId)` queries belonging devices' latest logs, readable after closing/reopening wizards or settings pages; clean up when devices/routes are deleted and Hosts exit. Settings-page device expansion areas and incomplete connections both provide "View recent logs"; sidebar/chat project-menu remote identity details read the same logs during connection, displaying only stages, progress, and elapsed times without raw logs (see [Connection Progress Details](../remote/project-first-remote-navigation-spec.md#details-of-connection-progress-2026-10-15)). Query results are display projections, and UI maintains no independent log histories.

```text
Connection/update → SourceServerConnectionManager accepts operations → explicit progress → unified filtering → bounded in-memory logs
                                                └→ event notifications → UI queries latest logs
Failure → shared error classification + non-empty messages → Host schema → Main → Chinese-English copy
```

This contract involves only device connection management RPC and connection logs, without changing task-stream Desktop continuous / Mobile replayable recovery boundaries.

## Connecting and Directory Screens (RDUX-11, 2026-09-29)

Per passed prototype 06: connection screens use device names, connection methods, and complete addresses as titles; vertical stages are establishing channels (SSH / WSL / Docker named separately), identifying devices, installing components, and starting connections. Connections carrying project directories (opening existing remote projects, restoring last projects, reconnecting remote project tabs) add one stage "Open project directory" after starting connections, subtitles displaying "Reading <directory>"; Source online does not mean that complete stages, only window connection readiness counts as completion. When remotes do not return within 30 seconds, that stage fails, displaying "Remote reading project directory had no response for 30 seconds" and handling suggestions (Mac folder-access authorization, network drives, or external drives), main operation retry (2026-10-21, R8; Host-side rules see [Remote Project Directories](../remote/project-first-remote-navigation-spec.md#24-remote-project-catalogue-deleted-externally)). Device-level connections (directory `/`) remain four stages, and directory-read failures belong to "Start connection". Stage counts depend only on whether this connection carries project directories: pre-dial waits (reading saved credentials, supplementing passwords or private-key passphrases) likewise displayed by this intent without reusing previous connections' directories. There is no "connection ready" stage; success directly enters directories or restores specified projects. Current stages are bold and display elapsed times, completed items retain durations; installation substeps display upload/download progress, sizes, speeds, and estimated remaining times; when speeds are unknown, explicitly display estimating. Waiting for passwords/private-key passphrases, installation, device reinstallation confirmation, forced-update confirmation, and classified errors all embed in corresponding stages; connection-failure error panels additionally have "Reinstall remote service" ([RDRI-01](#reinstall-remote-service-rdri-01-2026-10-24)). Logs collapse by default and expand on failure, copy logs appear only after expansion. While running or waiting for user handling, footers left "Continue in background", right "Cancel connection"; failure terminal states change to left "Return to list", right "Close", without rewriting existing failures as proactive cancellation. After cancellation, retries are allowed. Installation-completion markers display installation complete and waiting to start, without regressing to verifying files.

Installation information comes from Host remote probing and the same release descriptions: versions, absolute installation paths, actual installation-package byte counts (explicitly marked as installation-package space usage, without impersonating compressed-package sizes as extracted usage); unknown information displays "Temporarily unavailable" without fake values. Read-only installation previews neither upload nor install; after confirmation reuse existing installation commands. Running-task lists come from remote task owners' activity projections, and forced updates still pass force=false guards first. When old remotes provide no lists, explicitly display lists unavailable without faking tasks. When additional reads of installation previews, release metadata, or running-task lists fail, retain confirmed installation/forced-update wait points and display information unavailable; release resolution and verification actually needed for installation continue failing strictly, without bypassing force=false guards or confirming forced updates for users.

```text
User selection/retry → wizard flow owners (requestId / epoch) → Host connection owners
                   ↑ read-only states, installation previews, logs, task activity projections ↓
              Inline confirmation → existing installation/identity confirmation/update commands
Cancel/close → immediately settle cancellation telemetry → revoke epochs → discard late results; collapsing only changes visibility
Explicit new entries → flow owners clean old wait points/intents → new epochs consume; card restoration retains original epochs
Directory chips → browser latest navigation requests → success paths → open projects
```

Directory screens display complete paths, recent and remote records on separate rows; chip navigation must update directory content, and earlier requests cannot overwrite new navigation. Read failures display friendly causes, and during failures or loading unconfirmed directories cannot open; footers retain "Select later". Device names can save in place, success displays "Saved", failures retain drafts and display feedback; state bars display only connection states, connection methods/routes, and known versions without repeating device names or filling placeholders.

First-use explanations restore original "Local offline, tasks keep running" introduction pages, removing one-line prompts on directory pages. Display after proactive connection success and before continuing device completion/directories/original projects; first explicit remote directory browsing on already-connected devices reuses the same confirmation entry. Background completion and startup silent recovery do not pop dialogs; background results display only when users explicitly continue. When existing confirmation boxes occupy, connection flows retain completion actions and continue after release; confirmation closing or entry changes revoke. When collapsing during read-state reading or saving, completion results must also be retained, waiting for explicit user continuation without automatically popping introductions or delivering original completion callbacks. Only clicking "Got it" writes `remoteBoundaryIntroAcknowledgedVersion: 1`; display, cancellation, unmounting, read failures, and expired responses cannot record read. Version 2 includes both old dialog confirmation and one-line prompt automatic read, which cannot be reliably distinguished, so users without new markers set (including old-field version 2) uniformly review once more, and new marker 1 does not repeat. Old fields retain `remoteBoundaryOnboardingVersion?: 2` only for rollback compatibility and cannot serve as new-version confirmation basis. Persisted old-field version 3 migrates before complete schema validation to old-field 2 and new marker 1; SettingService reads through existing write locks to re-read, migrate, and atomically save, and migration cannot overwrite concurrent preference updates. After old clients strip new markers they can still read and save original settings, and rollback does not depend on additional compatible-version releases; rollback then upgrade allows displaying introductions once more. Read/save failures retain unread without turning explanation faults into connection failures; subsequent proactive use can confirm again. Introduction-page appearance and copy reuse original components, Escape/masks do not count as confirmation; after operation entryEpoch/form epochs expire, do not continue old navigation. Desktop continuous and phone replayable task owners, identity isolation, and recovery chains are unchanged.

Introduction-page body Chinese copy is "Close PixCode or put this computer to sleep,\nremote tasks keep running.", explicitly breaking after commas; English is "Remote tasks keep running, even when you close PixCode or put your computer to sleep.", using balanced wrapping without fixed break positions. Body text retains line breaks and allows narrow windows to continue wrapping, avoiding last lines with only one or two Chinese characters. Continue existing dialog widths, font sizes, and themes; at default 14px font sizes Chinese and English are both two lines, at 16px Chinese remains two lines and English may be three lines. Visual verification directly mounts real dialogs, covering Desktop and 390px narrow windows, light/dark themes, and 14/16px font sizes, without connecting remote servers.

```text
Original behavior: directory prompts display → automatically record old marker 2
Existing old marker 3 → schema migration → SettingService write-lock saves old marker 2 + new marker 1
New behavior: proactive connection success / explicit use of connected devices → introduction pages → Got it → new marker 1 → original flows
Background completion → wait for user continuation ────────────────────────────┘
Cancel/change entries → revoke original epochs → discard late results
```

Acceptance: wizard DOM covers inline waits, authentication retries, cancellation and late responses, real installation information, stages and transport, directory navigation/errors/renaming; real SSH covers authentication failures/connection refused/first-installation information/non-blocking explanations, screenshots cover light/dark themes and 900px.

Running-task list contracts: Core continues deriving activity sets from `turn.started/turn.terminal` owner facts, isolating by `workspaceIdentity || workspacePath` + sessionId; adds optional lists to Supervisor heartbeat/task-activity. `running-tasks --json` read-only returns those lists (unknown is null), Hosts read them after forced-update guard rejection and display through management snapshots. That extension does not modify persisted `status.json`, version rollback formats, App ↔ Agent messages, Desktop continuous, or phone replayable delivery.

## Settings Protection, Edit Connections, and Machine Annotation (RDUX-05)

- Connection edit dialogs reuse existing connection fields; device names and connection names validate and save separately, and device-name errors must not display connection-name errors. Dangerous-operation confirmation defaults focus to cancel and cannot execute dangerous operations by default with Enter; before disconnection, inline explanations prompt impacts.
- Settings pages uniformly do not display "Currently editing: local machine / <device name> (remote)" prompt rows or their icons, covering conventional, plugin, MCP, skill, command, hook, and subagent lists and edit forms; Desktop and phone, light/dark themes, and Chinese-English are consistent. Scope menus retain device names, and settings read/write ownership continues existing service scopes.
- Device operations deduplicate and mutually exclude by the same sourceServerId (profileId when unidentified); unrelated device operations and read-only details/log viewing remain available and cannot lock entire panels because one device updates for a long time.
- "Manage in settings" and starting updates only locate corresponding devices (expand and highlight that device row, see RDUX-13 "Locating"); only explicit "View details" intent opens failure details. Devices currently failing does not mean all locating actions must pop modals.
- Failure causes and update information for different connections of the same device display independently; only identical causes of the same Profile can deduplicate, without using another connection's update banners to obscure failures.

## Settings Device List and Update Prompts (RDUX-13)

Device lists (changed 2026-10-24 to compact lists + inline expansion, replacing 2026-10-15 device-card layouts):

- **Lists and sorting**: each identified device occupies one row, all rows in the same list container. Order is reverse "recent use": online devices first; other devices take the newer of "recently online" and "recently opened projects"; equal times retain snapshot order. Order computes only once after panels mount and snapshots first become ready. Afterwards device-state changes update only row content without moving positions; devices newly appearing in snapshots insert at the very top; removed devices disappear directly. Only re-entering pages (including settings navigation remounting panels) re-sorts. No sorting switches are provided, nor are long-unconnected devices separately collapsed.
- **Search**: "Devices (N)" title rows permanently have search boxes on the right. After trimming search terms, case-insensitively substring-match device names, any connection address, hostnames, and known project display names; with no matches display empty states inside lists. No state filtering is provided.
- **Collapsed rows**: left to right are connection-method icons, device names, connection addresses (monospace, truncated, title gives full text), auxiliary information, short states, main operations, "More", and expansion arrows.
  - Auxiliary information takes one item by priority: when devices have pending connection histories, display warning icons and "N pending", title "Connection history needs handling"; otherwise when optional updates exist and "Later" has not been clicked, display "Can update to vX" in neutral colors (same conditions as expansion-area optional-update banners, not displayed during updates); otherwise online displays "N projects", offline displays "Recently online X".
  - When list-container widths are below 36rem, addresses move to second rows below device names and auxiliary information hides, ensuring same-name devices remain distinguishable.
  - Rows display main operations only when handling is needed, e.g. Connect, Retry, Update remote, Update Desktop, Reinstall and connect, Use as new device, Supplement password. Connected devices' "Disconnect" and "Edit" go into "More" menus.
  - Clicking device-name buttons or blank row areas toggles expansion; main operations, "More", and their menus do not trigger expansion. Device-name buttons provide `aria-expanded`.
- **Short states**: inline state tags display only short states, e.g. display "Update needed" rather than "Needs handling · Update needed", colors still by five states. Automatic recovery counts display normally ("Connecting · Automatic recovery 2/3"). Other locations such as connection wizards still display complete labels.
- **Expansion rules**: on entering pages all collapse; multiple rows can expand simultaneously; expansion states exist only in panel memory and reset on panel remount. Failed devices do not auto-expand; after expansion, "Recent logs" still follows failure default-expansion rules.
- **Expansion areas**: content is original device-card bodies, in order: in-progress operation progress blocks (see table below), connection rows, error or update banners, multiple pending-identity other connections, recent projects, footers, connection histories needing handling. Expansion areas uniformly retain 16px padding on all sides, avoiding first-row content tight against title rows; internal blocks retain 12px spacing, consistent across Desktop and narrow screens and light/dark themes.
  - **Connection rows**: connection descriptions use type tokens, preferring actual online connections; followed by remote versions, and when offline followed by "Recently online". When devices have only one connection, do not display "Current / Default"; with multiple connections, mark "Current" and "Default" with the same neutral small tags.
  - **Recent projects**: under small title "Recent projects", list known projects in reverse `lastOpenedAt`, each row folder icons, display names, complete remote paths (monospace, truncated, title gives full text), and relative opening times; when that project is already open in this window add "Open" tags. Default displays 3 rows; beyond that provide "Show all (N)" expanding inside expansion areas, without unopenable +N. Clicking first resolves unique existing entries from shared project directories by Source and directory, passing preferredProjectEntryId, preferredProfileId, and preferredDirectoryPath, directly opening original projects after connection without entering creators; when original entries cannot be determined, retain current pages and prompt selecting from sidebars. Entry and connection-completion validation see [Project Navigation](../remote/project-first-remote-navigation-spec.md#2-entry-and-connection-order). With no projects display "0 projects".
  - **Footers**: below one separator line place "Other connections (N)" and "Recent logs" folding entries, expanded content displaying sequentially below footers. Recent logs collapse by default; when device display states are failed they expand by default, and after manual user switching user choices govern. Log boxes use `bg-surface` without borders. Remaining connections after expansion have persistent, wrappable operations without second-layer card borders.
- **"More" menu**: in order Edit, Disconnect (connected only; menu item permanently carries "After disconnecting, remote tasks will keep running."), Show in sidebar (only when that device has open projects); after separator, device information (version, hostname, system user, device ID) and Copy device ID; then Restart remote service, Reinstall remote service (RDRI-01), Stop remote service (RDLC-01); finally Remove device. Disconnect still does not pop confirmation.
- **Progress display**: when collapsed, use 2px progress lines at row top edges and state tags to indicate progress; after expansion progress lines hide and complete progress displays at expansion-area tops. Clicking inline operations such as "Update remote" does not auto-expand; "View or handle" and "Cancel this connection" exist only in expansion-area progress blocks. While background connections exist, that device's operations remain mutually-exclusion disabled (RDUX-05); as soon as background connections stop waiting for users (waiting input, completed, failed, or cancelled), collapsed rows display "Needs handling", avoiding disabled main operations without explanations.

  | Scenario                                                                                                     | Collapsed                                                                                         | Expanded                                                                                                                                                                                          |
  | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Background connections (wizard minimized)                                                                    | Progress lines grow by percentage; states are "Connecting N%"                                     | Background connection progress blocks: titles, percentages, current stages, progress bars, "View or handle", "Cancel this connection"; after completion "Connection completed · Continue / Close" |
  | Background connections waiting user input (supplement password, confirm installation, confirm forced update) | No progress lines; states are "Needs handling" (warning colors)                                   | Progress blocks display "Waiting for confirmation or supplementary information" and "View or handle"                                                                                              |
  | Background connections completed, failed, or cancelled (waiting users to continue, handle, or close)         | No progress lines; states are "Needs handling" (warning colors)                                   | Progress blocks display "Connection completed · Continue / Close", or failure causes and "View or handle / Cancel this connection"                                                                |
  | Update remote                                                                                                | Progress lines grow by update progress, looping when no progress values; states are "Updating N%" | Update banners display stages, progress bars, and "Update logs (N)"                                                                                                                               |
  | Automatic recovery                                                                                           | Progress lines loop; states are "Connecting · Automatic recovery n/3"                             | Tops display "Automatically recovering connection (n/3)", processes write to recent logs                                                                                                          |
  | Other connecting (startup reconnection, etc.)                                                                | Progress lines loop; states are "Connecting"                                                      | Processes write to recent logs                                                                                                                                                                    |

- **Locating**: all entries locating a device share one-time intent `{ sourceServerId, details? }`, including project-menu "Remote device settings", pending detail entries, update-failure toast "View details", initiating updates from toasts, and settings new-connection completion. When snapshots are ready and target devices exist, sequentially clear search terms, expand only target rows, scroll-center and focus target rows' device-name buttons; target rows highlight persistently (`bg-selected` plus left brand-color vertical bars). After users click other rows, collapse that row, or leave pages, highlights disappear without timers. Only explicit details intent with existing failed connections opens failure details.
- **Page order**: explanatory copy and "New connection" → "Devices (N)", search boxes and device lists → "Incomplete connections" without sourceServerId (collapsed by default, supporting retry, deletion, and post-confirmation cleanup) → archived connections → connection preferences. Identified devices retain device rows even when offline or needing reinstallation.
- **Font sizes**: per DESIGN.md font-size roles: page explanations, device names, banners, project names, group titles, and preference titles use `text-ui-base`; addresses, auxiliary information, project paths and times, preference explanations, and logs use `text-ui-sm`; `text-ui-xs` only for badges, tags, and counts.

```text
Panel mount → snapshots ready → sort once by recent use → deviceOrder (panel memory)
  ├─ Device state changes        → update only row content, positions unchanged
  ├─ Snapshots show new devices      → insert at very top
  └─ Devices removed          → delete from lists
Locating intent { sourceServerId } → snapshots ready and targets exist
  → clear search → expand only target rows → scrollIntoView(center) + focus → highlight target rows
  Users click other rows / collapse target rows / leave pages → highlights clear
Progress: Host management snapshots (states, recovery counts) + background connection progress (sole wizard owner) + Host operation logs
  → collapsed: top-edge progress lines + short states      expanded: complete progress blocks
```

Sorting, expansion, search terms, and highlights are all in-panel display states, neither persisted nor written back to Hosts; progress and logs only read existing owners (Host management snapshots, background connection progress, Host operation logs), and panels maintain no second state copies.

Optional updates display only neutral "Can update to vX" in device-row auxiliary information and neutral banners in expansion areas (Later/Update), without toasts; mandatory updates use warning banners in expansion areas explaining versions and impacts, operations only on device rows. Automatic prompt deduplication keys are sourceServerId + availableVersion, persistently saved in versioned UI local preferences; disconnection, connection changes, and restarts do not clear them. Later hides same-device same-version optional banners and inline "Can update to vX", effective within this renderer run, settings-panel remounts do not clear, and after application restarts they become visible again. Persistent deduplication does not hide devices' operable update states. Proactive updates display existing stages/progress; success toasts, failure toasts can open that connection's details and recent logs.

```text
Host state events → management snapshots → five-state display models → device rows
                        → notification controllers → UI persistent deduplication (device + target version)
User updates → updateSource(force=false) → running-task guards
         → read same Host snapshot task lists → user confirmation → force=true
```

Task lists read only from existing owners; when old remotes have no lists, explicitly display unavailable. Project identities, Desktop continuous, and phone replayable all continue original contracts. Acceptance covers failed-connection classification, recent-project sorting and expanding all, other-connection current/default, restart and reconnection deduplication, Later lifecycles, forced-update lists; device-list recent-use sorting and freezing, search matching and empty states, expansion / collapsing, after locating expanding only target rows with persistent highlights, collapsed and expanded progress display, background connections waiting input / completed / failed / cancelled showing "Needs handling", inline optional-update prompts and Later, short states, disconnect and edit located in "More" menus, settings navigation without state dots; light/dark themes and 1440 / 900 / 480px widths.

## Stop and Restart Remote Service (RDLC-01)

2026-10-20 confirmed, implementation tickets see [Stop and Restart the Remote Service](../issues/remote-daemon-lifecycle/01-stop-restart-remote-service.md);
CLI semantics see [R2 §8.1](r2-server-cli-and-daemon.md#81-stop---wait-and-whole-process-tree-restart-2026-10-20), Host closure see
[R3 Main Specification](r3-source-server-remote-architecture.md) §8.4.5.

- **Entries**: only in device-row "More" menus, after "Device information" and "Copy device ID" and before "Remove device", grouped separately by separators.
  "Stop remote service" uses destructive menu items. Sidebar, session banners, failure details, and phone / Web provide no entries.
- **Semantics**: restart = restart whole devices' remote services and connect; stop = local machines first disconnect and stop automatic recovery, then stop remote services, remaining not connected.
  Stopping leaves no persistent markers; whether to reconnect at next startup is still decided by "Reconnect automatically at startup".

| Device state                                                                    | Restart remote service                                     | Stop remote service              |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------- |
| Connected                                                                       | Available; reconnect after completion                      | Available; becomes not connected |
| Not connected (user disconnected)                                               | Available; connect after completion                        | Available; remains not connected |
| Connection failed                                                               | Available; connect after completion                        | Available; becomes not connected |
| Connecting / updating / other operations in progress on this device             | Disabled                                                   | Disabled                         |
| Needs handling                                                                  | Hidden                                                     | Hidden                           |
| Most-recent-handshake remote versions below first supported versions or unknown | Disabled, prompt "Available after updating remote service" | Same as left                     |

- **Availability details**: "Needs handling" is judged by five-state models' `pending`, including installation needed, upgrade needed, identity pending confirmation, and credentials needed, all hidden.
  When SSH passwords are unsaved but devices display not connected, menu items remain available and clicking gives credential-supplementation prompts. Version-gate prompts display as one line of small weakened text
  inside disabled menu items without depending on hover (disabled menu items do not respond to pointers). Availability is uniformly computed by `resolveSourceServerLifecycleActionAvailability`
  (`packages/ui/src/lib/sourceServerUpdateAction.ts`), shared by stop and restart; first supported version constants see R3 §8.4.5.
  "Restart remote service" is an ordinary menu item before "Stop remote service"; both dangerous confirmations share generic interruption explanation copy
  `settings.source.remoteServiceInterruptionDescription`, with `data-confirm-intent` respectively `source-server-restart`
  and `source-server-stop`.

- **Confirmation**: after clicking, first read running tasks, then pop destructive confirmations (default focus cancel, Enter does not execute). Explanations sequentially include: will interrupt all running tasks on this device
  without automatic resumption; task lists (reusing forced-update display, displaying device provided no list when unreadable); PixCode on other computers
  may restart remote services; only for stop with "Reconnect automatically at startup" enabled, prompt that next PixCode opening will restart remote services.
  Implementation landing (2026-10-21): reads through management service `getSourceRunningTasks(sourceServerId)`, results are "lists" or "unavailable".
  Each list row is `sessionId — workspacePath`, sharing `formatSourceServerRunningTasks` with forced updates; empty lists display one line
  "This device currently has no running tasks"; unavailable displays "Device provided no task list" (stop / restart dedicated keys, not reusing `remote.runningTasksUnavailable` containing "forced update").
  When remote services are not running, `running-tasks` fails; when remote services have just started and before Core first heartbeats (10-second
  cycles), outputs `null`, both displaying unavailable. When reads encounter
  `credentials-required`, do not open confirmations, and inline errors and toasts give credential-supplementation prompts; other read failures continue confirmations as unavailable.
  Reads, confirmations, and execution are within the same `source:<id>` mutual exclusion, and both menu items disable during reads. Explanations are concatenated by
  `getRemoteServiceLifecycleDescription` (`packages/ui/src/lib/sourceServerUpdateAction.ts`), with blank lines between paragraphs;
  confirmation boxes use `scrollableDescription` to height-limit explanation areas with scrolling and long-path wrapping, titles and buttons remain visible, and other confirmation boxes are unaffected.
- **Feedback**: success and failure both toast and write to that device's "Recent logs"; failure toasts can open failure details. During restart devices display "Connecting";
  when restart fails, devices with original recovery intent enter existing automatic recovery, otherwise display connection failed (Host `failed`). When stop fails, remain not connected and can stop again.
  When SSH credentials cannot be obtained silently, give credential-supplementation prompts: new error copy `settings.source.error.credentials-required` (roughly "Cannot automatically obtain
  SSH credentials, please connect this device once first"), shared by device expansion-area inline errors and failure toasts; updates encountering the same error code also use that copy.
  When remote services are unresponsive, display dedicated copy.
- **Copy**: uniformly call them "remote service", interfaces do not show daemon, Supervisor, or Core; Chinese-English synchronized. New English copy uniformly uses "remote service"
  (e.g. "Restart remote service", "Stop remote service"). Existing installation explanations' original "background daemon" changed to "remote service" on 2026-10-21,
  with no terminology-test exemptions.

```text
Device-row "More" → getSourceRunningTasks → confirmation → stopSource / restartSource
  → Host connection managers (stop disconnects first; restart registers lifecycle operation flights) → transport exec remote CLI
  → management snapshots and operation logs → five-state display models → device rows / sidebar / headers (phones only passively display disconnection and recovery)
```

## Reinstall Remote Service (RDRI-01, 2026-10-24)

Source: [Installed Releases Damaged and Cannot Self-Heal](../issues/remote-startup-failures-3-16/03-corrupted-release-recovery.md) (A2).
After remote release files are damaged, `serve --daemon` fails at Node loading stages and interfaces display only "Connection failed"; same-version reinstallation was previously rejected by
immutable conflicts. Server fix semantics see [R2 immutable promote](r2-server-cli-and-daemon.md); this section defines user entries.
Entry positions confirmed per prototype plan C (prototypes archived on branch `prototype/a2-reinstall-entry`).

- **Semantics**: use same-version archives carried by local Desktops to reinstall remote services, then connect. Damaged program files are wholly replaced,
  while projects, tasks, settings, login information, and device identities are unchanged. Without damage, installers reuse releases unchanged, with effects equal to one update-chain restart.
- **Execution chain**: reuse update chain `runSourceServerUpdate` → management service `updateSource` → Host `updateServer`, without adding Host interfaces,
  states, or error codes. Running-task guards, forced-update confirmation, `updating` states, operation logs, and progress display all continue updates.
- **Entries (three places, sharing the same availability rules and confirmation)**:
  1. Device-row "More" menus: between "Restart remote service" and "Stop remote service", ordinary menu items with one line of weakened explanation
     "Reinstall with local version, retaining projects and tasks".
  2. Device-row expansion-area error bars: when devices are "Connection failed", provide buttons to the right of error text. Failed devices do not auto-expand (RDUX-13), and collapsed rows
     can still enter from "More".
  3. Connection-wizard failure pages: when devices are "Connection failed", provide secondary buttons after "Retry" in error-panel button rows. Sidebar "Connect", session-banner
     "Reconnect", and input-box error-bar "Reconnect" all open that page for failed devices, so do not add separate buttons for each.
     Phone / Web remote control does not display remote-device failures and provides no entries.

| Device state                                                                                             | "More" menu | Error bars / wizard failure pages |
| -------------------------------------------------------------------------------------------------------- | ----------- | --------------------------------- |
| Connected / Not connected                                                                                | Available   | —                                 |
| Connection failed                                                                                        | Available   | Display                           |
| Connecting / updating / other operations in progress on this device                                      | Disabled    | —                                 |
| Needs handling (installation needed, upgrade needed, identity pending confirmation, missing credentials) | Hidden      | Hidden                            |
| Uninstalled (main operation already "Reinstall and connect")                                             | Hidden      | Hidden                            |
| Most-recent-handshake remote versions higher than local versions                                         | Hidden      | Hidden                            |

- **Availability-rule details**: uniformly computed by `resolveSourceServerReinstallAvailability` (`packages/ui/src/lib/sourceServerUpdateAction.ts`).
  No remote minimum-version thresholds: installation is executed by local-version CLI inside archives without depending on remote control commands. When remote versions are higher than local,
  the same entries are actually downgrades, and downgrades still take existing downgrade confirmation, so hide them. When wizards have no saved connections (Profiles), do not display.
- **Wizard device-state sources**: wizards' own failures decide only whether failure panels appear; whether devices are "Connecting / updating" reads Host management snapshots,
  using the same projections as device cards. When device cards or other windows are updating or restarting the same device, wizard failure pages display no entries, restoring after operations end and return to connection failed.
  Hosts allow same-device updates to coexist and will not block second reinstallations, so UI cannot leave that judgment to Hosts. Stops in progress have no independent snapshot states and
  are rejected by Host lifecycle mutual exclusion.
- **Confirmation**: ordinary confirmations (non-destructive), `data-confirm-intent="source-server-reinstall"`, title "Reinstall remote service?",
  explanation "Will reinstall PixCode Server {local version} on {device}. Damaged program files will be replaced, projects, tasks, settings, and login information will all be retained."
  Confirmation button "Reinstall". When remotes have running tasks, update chains' `force=false` is rejected by guards, then existing "Force update this device?" confirmations pop.
- **Feedback**: device cards continue update toast channels, using "{device} reinstalled and reconnected" / "{device} reinstallation failed…"; failure toasts can open
  that connection's failure details. Wizard failures display in original error panels, and after success continue original connection intent under post-update rules (without triggering automatic-update loops).
- **Copy**: uniformly call them "remote service"; Chinese-English synchronized, English is "Reinstall remote service".
- **Acceptance**: R3A-BLD-12 (pending). 2026-10-24 macOS → Linux arm64 Docker PASS, run `local-docker-20261024053234-87ead8`.

```text
Device-row "More" / device-row expansion-area error bars / wizard failure pages
  → confirmation (source-server-reinstall) → runSourceServerUpdate (force=false → forced confirmation on guard rejection)
  → Host updateServer → transport uploads same-version archives → remote bootstrap CLI `update --from-archive`
  → immutable promote: reuse / repair damaged copies / conflict failure → current.json → connectForSource
  → management snapshots → device cards / wizards continue original connection intent
```

## Visual and Accessibility Finishing (RDUX-A11Y, 2026-09-29)

- Remote UI, sidebar device tags, and settings-navigation auxiliary text use `remote-foreground-muted`, reaching 4.5:1 on actual surfaces of four built-in themes; type tags and five-state tags validate separately without avoiding contrast by reducing font sizes.
- Authentication and resource-download segmented buttons provide localized group names and `aria-pressed`; input labels associate unique ids. Connection states provide readable semantics, and dynamic state tags use polite live regions.
- Remote input placeholders uniformly sans, path values retain mono. Explanatory text uses natural wrapping and `text-pretty`, step numbers and directory buttons follow radius specifications.
- Dialog close names switch with languages; project drag previews retain device names consistent with project rows (same Source name projections).
- In sidebar project rows and chat-box project lists, project names retain `text-ui-base`, device names retain `text-ui-sm`; both text segments align by text baseline in the same container, cloud icons and selection markers remain vertically centered in outer layers. Long names retain single-line ellipsis without squeezing row-end operations; Desktop and narrow screens, light/dark themes, and 14/16px interface font sizes all follow this rule.
- Keyboard covers wizard forms, password show/hide, download selection, directory confirmation, sidebar details/More, and settings-card operations; light/dark × Chinese-English × 1400/900px screenshots all fix sidebars at 264px.

Historical candidates' expansion, active items, and password show/hide are all held by field components; input values continue returning to owners through original forms' `onChange`.

```mermaid
stateDiagram-v2
    Closed --> Open: focus / click input boxes
    Open --> Open: input filtering / arrow keys change active items
    Open --> Closed: Enter fills selected values
    Open --> Closed: Escape / Tab / external interaction
```

When history opens, focus remains in input boxes, `aria-activedescendant` points to active candidates; Escape only closes candidates, Tab continues native focus movement. Password show/hide buttons do not submit forms.
