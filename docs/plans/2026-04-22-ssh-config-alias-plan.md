# SSH Config Alias Connection Plan

## Background

Current SSH Dialog can only be manually filled out by users `host / port / username / password / privateKeyPath`. For already. `~/.ssh/config` It's got a lot of maintenance in it. SSH Users of the link are less efficient and can easily repeat and fill errors.

The goal is to get the user on board. SSH Direct selection in dialog `~/.ssh/config` , and automatically fill the configuration of the configuration in the existing form, and continue with the existing remote connection process.

## Objective

- Yes. SSH Dialog SSH Adds a lias drop-down menu to the configuration area.
- Down-to-down menu displays the machine SSH is a direct connectable arias in config.
- When the user selects alias, automatically fills the corresponding input box with fields that can be mapped to the current form.
- After autofilling, the user can continue to modify the field manually and then start the connection.
- Do not destroy the existing ones. `RemoteTarget`, long-range historical records, automatic reconnection, desktop/ web compatible borders.

## Non-target

- v1 does not do the ability to "put the lias name directly to the backend and complete it in the OpenSSH run-time syntax."
- v1 does not guarantee full support `ProxyJump`,`ProxyCommand`,`Match exec`,`IdentityAgent` Like OpenSSH advanced capabilities.
- V1 Not From SSH Reads or fills passwords in config.
- v1 does not use the name of arias as a permanent primary key for remote historical records and automatic reconnection.

## User Experience

### Interactive Positions

- The entrance. SSH Second step of the dialog `Fill in the connection configuration` Medium.
- Only when the connection is `SSH` .
- Dropdown Menu SSH Top of the configuration area, at `Host / Port` Before that, the semantics are used as the " Quick Filling Table " entry.

### Interactive behaviour

- SSH When the form was first displayed, the machine was loaded with lazy weight. SSH List of configlias.
- If read successfully:
  - Displays an optional drop box, the default value is empty.
  - Each option displays the name of the arias with additional summaries, if necessary, for example `user@host:port`.
- If you don't read the lias:
  - Drop-down frames can be displayed without displaying, or displaying empty-status tips.
- After user selects a lias:
  - `HostName -> host`
  - `Port -> port`
  - `User -> username`
  - `IdentityFile -> privateKeyPath`
  - If it exists `IdentityFile`, switch authentication to `Private Key`
- After autofilling, the user can still manually modify any field.
- If the user manually changes the key field that the lias has filled in, emptys the current lias selection state and avoids UI misleading to "still strictly equals the lias configuration".

### Errors & Downgrades

- Read SSH When config fails, the user is not prevented from continuing to fill the form manually.
- UI displays only one light hint, for example."SSH Config read failed, still allowing manually input of connection information.
- Webend Unreader `~/.ssh/config`, returns the empty list.

## Definition of programme boundary

This capability is defined as:

> Pass. SSH Quick prefilling of existing SSH Form, move on to the existing one. `connectRemote()` The link's finished.

This means:

- Alias is just " configuration source ", not a new connection protocol.
- The backend still consumes the expanded specific field instead of the arias name.
- If an arias relies on OpenSSH for run-time capabilities, v1 will only extract static fields that can be mapped to existing forms and do not commit to a full recurrence command line `ssh alias` The whole act.

This boundary must be consistent with the document, avoiding the error of "lias auto-filling forms " to " fully compatible OpenSSH alias straight chain ".

## Structure Droppoint

### Layering principle

This capability should be re-enacted with existing platform capabilities and not allow UI to read local documents directly:

```text
Desktop main / runtime
  -> preload
    -> IPlatformService
      -> useRemoteConnectionForm
        -> SSH dialog UI
```

Reason:

- `~/.ssh/config` is the host local file, which can only be read from the desktop platform level.
- The UI layer is responsible only for display and form status and does not access local file systems.
- This and current Docker/ WSL I'm gonna find out. `IPlatformService` The hierarchical approach is consistent.
- The Web model can naturally downgrade to empty capacity without polluting existing remote connection service layers.

### Non-recommended practice

- Don't be. `packages/ui` Read directly inside. `~/.ssh/config`
- Do not stuff the parsing logic in the React component
- Do Not Modify Existing `RemoteTarget` Turn it into... `alias | host`
- Do not allow remote history to save only the names of the lias, otherwise SSH Config reconnection will drift

## Data Model

Recommendation in `packages/shared` Add a platform return type, such as:

```ts
export interface SSHConfigAliasOption {
  alias: string;
  host?: string;
  port?: number;
  username?: string;
  privateKeyPath?: string;
  source?: string;
}
```

Note:

- `alias`: Display name and selection value
- `host / port / username / privateKeyPath`: Current UI Directly Consumable Fields
- `source`: optional, indicating the path of the config file in a given session, facilitating subsequent debugging and logs

This type only expresses " static spread results that can be used to prefill forms " and does not attempt to carry the complete OpenSSH configuration set.

## Platform interface design

### Shared

Yes. `packages/shared/src/platform.ts` It's... `IPlatformService` Add:

```ts
listSSHConfigAliases(): Promise<SSHConfigAliasOption[]>;
```

Synchronization is also required:

- `packages/shared/src/channels.ts`
- `packages/client/src/globals.d.ts`
- `packages/desktop/src/preload/index.ts`
- `packages/desktop/src/renderer/src/main.tsx`
- `packages/web/src/main.tsx`
- `packages/shared/src/web-remote-control.ts`
- Platform proxy file for relay in the old warehouse (removed, currently external relay does not carry the business)
- `packages/desktop/src/main/webRemoteControlManager.ts`

### Desktop

Add a corresponding to the desktop Main IPC Handler, for forwarding and organization only, does not carry the interpretive operations:

- Receives renderer's `listSSHConfigAliases` Request
- Forward to host process / service SSH config read and solve alias
- Returns field results suitable for UI prefilling
- Anomalous recording `warn` Log and return `[]`

At the same time, clear lines of responsibility are defined:

- main process maintains " Schedule Layer ", not embedded SSH config parsing logic
- Parsing achieved in host process / service, easy to test and reuse
- If the follow-up extends to remote transfer, use the same service capability

### Web

- Normal web mode returns `[]`
- Web remote control mode to follow the list of lias of desktop machines
- v1 If web remote transmissible, we must also keep the type of link compatible and not leave the interface unique to the desktop

## Parsing Policy

### Cross-platform constraints (must be met)

It has to be compatible. macOS / Linux / Windows, not only by class Unix scenario:

- SSH Config path harmonization based `os.homedir()` Parsing, collating. `.ssh/config`
- Windows, next priority. `PATH` Lee. `ssh.exe`, compatible system OpenSSH common location detection
- If the operating environment does not exist, it will not be enforceable `ssh`, automatically back to the internal light-scale resolution, without blocking errors
- Harmonize path and separator processing, avoid `\` / `/` Discrepancies lead to failure of resolution

### Recommended policy

Recommended a two-part resolution:

1. Scan `~/.ssh/config` and `Include` Enlarged files, collect the lias list
2. Yes, lias, use controlled `ssh -G <alias>` Parsing final results, extracting the required fields

Reason:

- `ssh -G` Closer to the user's real command line behavior
- It reduces handwritten writing. SSH config parsing inconsistencies between rules and OpenSSH actual conduct
- Yeah. `Include` higher compatibility of default values, overlay order

### Implementation of protection and performance borders

To avoid `ssh -G` The interaction of bullet windows causes a shaking which must be protected:

- Single `ssh -G` Set timeout (e.g. 1s~2s), timeout immediately failed and retreated
- Limit the number of times (e.g. 2-4) to avoid the extra time of the lias to be filled in instantaneously CPU/IO
- Sets the maximum number of cases that can be solved, and only pre-N items will be resolved and a downscaling hint will be given when the time is exceeded
- Any arias resolution failure affects only the item and does not affect the return of the whole list
- Short-time Cache for Parsing Results TTL) avoid double scanning and execution when bullet windows are open repeatedly
- Implementation `ssh -G` Interactive input capability is disabled to prevent passwords/promise blocking

### Backup strategy

If the current environment is unable to implement `ssh -G`, backslides to the internal light-scale resolution:

- Identification `Host`
- Identification `HostName`
- Identification `Port`
- Identification `User`
- Identification `IdentityFile`
- Identification `Include`

### arias filter rules

Shows only " directly clickable ", not the following mode:

- `*`
- Ham `?` Models
- Ham `!` The Negaded Mode
- Multiple patterns mixed with unstable semantics

This avoids the erroneous display of the " rule template " as a " directly connected node ".

## Field Map Rules

| SSH config field | Table Fields     | Annotations                         |
| ---------------- | ---------------- | ----------------------------------- |
| `HostName`       | `host`           | If missing, back to the lias itself |
| `Port`           | `port`           | Keep number to string conversion    |
| `User`           | `username`       | Fill directly                       |
| `IdentityFile`   | `privateKeyPath` | Take First Available Value          |

Supplementary rules:

- If there's only... `Host` Nothing. `HostName`, using the lias itself `host` Prefill.
- If it exists `IdentityFile`, switch to `Private Key` Method of accreditation.
- If not available `IdentityFile`, do not automatically switch to `Password`, maintain the current authentication and avoid overwhelming passwords entered by the user.
- Do not write password fields when filling automatically alias.

## Form status design

Recommendation in `useRemoteConnectionForm` Add the following:

- `sshConfigAliases`
- `sshConfigAliasesLoading`
- `sshConfigAliasesError`
- `selectedSshConfigAlias`
- `applySshConfigAlias(alias: SSHConfigAliasOption)`
- `clearSelectedSshConfigAlias()`

Status responsibilities:

- `useRemoteConnectionForm` Loading, cacheing, applying, lias
- `RemoteConnectionFields` Only to render and call

This will allow the "platform data loading" and "UI presentation" to remain within the functional boundaries of the existing Hook + component.

## History and Reconnection Strategy

Remote history records should still be kept after expansion SSH Target, not the name of the liaas itself.

Reason:

- The current remote connection and automatic reconnection are based on `RemoteTarget` Field-specific jobs
- The name of the link is not a stable syntax, and the user can change it at any time. `~/.ssh/config`
- Next reconnection will be "Current" if only the name of the lias is saved SSH Config content "hidden change, resulting in unpredictability of permanence

Therefore:

- This time only uses alias as a source for "initializing forms"
- The history is still as it stands. `host / port / username / privateKeyPath / credential key` Logical sustainability
- Workspace to heavy, session association, cache key to continue following `workspaceKey = workspaceIdentity?.trim() || workspacePath`
- Continue to re-utilise the uniform tool for the construction and matching of a remote workspace identity `buildRemoteWorkspaceIdentity`) does not introduce a special lias idity rule

## UI Documentation Recommendations

Add i18nkey:

- `ssh.configAlias`
- `ssh.configAliasPlaceholder`
- `ssh.configAliasEmpty`
- `ssh.configAliasLoadFailed`
- `ssh.configAliasDescription`

Documentary orientation:

- Chinese:`SSH Configure alias (optional)`
- English: `SSH Config Alias (Optional)`

## Implementation steps

### Phase 1: Platform capability access

- Shared Increase `SSHConfigAliasOption`
- `IPlatformService` Increase `listSSHConfigAliases()`
- Asktop preload / renderer /main / web fallback
- Web remote control type connect compatible

### Stage 2: desktop solver landed

- Add a new desktop runtime tool to read resolution SSH config
- First achieves the extraction and base field map of the lias list
- Try first. `ssh -G`, return light-scaled resolution after failure
- Add to `Include`, mode, lias, `IdentityFile` Single measure

### Stage 3: UI access

- Read and cross-check the root directory first `DESIGN.md` ensuring that colours, layers, round corners, dimensions, responsiveness, themes and i18n rules are not compromised
- `useRemoteConnectionForm` Load the lias list and the selected status
- `RemoteConnectionFields` Render Pull & & Tips
- \_Other Organiser
- Clears the selection status of the lias when the user manually edits key fields

### Phase 4: Testing and Return

- UI Monometric
- single test
- e2e Overwrite SSH Dialog Drop Selection and Field Autofill
- Run! `pnpm typecheck`
- Run! `pnpm lint`

## Test Recommendations

### Unit Test

- SSH config par:
  - Individual
  - Multiple
  - `Include`
  - Filters when containing mode entries
  - `IdentityFile` Ripping
- Form status:
  - Fill back right after choosing lias
  - `IdentityFile` Cut when it exists. `privateKey`
  - Clears the selection status of lias after manual editing

### E2E

- SSH Dialog appears after opening, lias lower
- After selecting lias `host / port / username / privateKeyPath` Automatically update
- No lias without blocking manual connections

## Risks and care

### Risk 1: User expects "lias equal to complete OpenSSH compatibility"

This is the greatest product risk. The need to clearly inform:

- V1 Supported by "alias auto-fill tables"
- Not Full Recapture `ssh alias` All Semantics of the

### Risk 2: Discrepancies between the resolution results and the actual OpenSSH behaviour

Mitigation modalities:

- Priority `ssh -G`
- Only extract the current UI real consumer fields
- No false commitments to unsupported complex configurations

### Risk 3: Web / desktop behavioral split

Mitigation modalities:

- Keep interfaces unified
- web explicitly returns empty arrays
- Do not allow UI to rely directly on desktop-specific objects

## Conclusions

It is recommended that this function be defined as:

> Yes. SSH Add an on-site based machine to the dialog `~/.ssh/config` , and then fill in the pre-select SSH Form and continue with existing `connectRemote()` Process connection.

The advantages of this programme are:

- Consistent with current stratum
- Existing `RemoteTarget`, remote historical records, automatic reconnective effects minimal
- User value is clear
- You can deliver high frequency scenes first, and then, depending on feedback, decide whether to continue to extend to full OpenSSH syntax support
