# Remote connection flow

Single hook owner of the connection wizard; the controller holds the form, current stage, requestId and entryEpoch in the same closure, and does not maintain a second connection or item truth value.

`requestRemoteProjectConnection` is a public entrance for existing projects that failed to hand over to this owner. The original directory is retained together with the upgraded `profileId` confirmed by the Host. The wizard verifies the line against the latest snapshot and continues with the actual connection parameters; does not guess the account from WSL's omitted user parameters. The entrance is moved from Root into this module, and the sidebar consumes `contract.ts` together with Root.

The asynchronous handover of the original project saves the non-sensitive failedTarget to avoid reading the latest Profile first and losing the old target or mixing in new credentials. Upgrade recovery verifies the failed target identity before using the latest profile; both WSL installation and upgrade use the Host's resolved identity. Update and force confirmation pass the same non-sensitive expectedTarget, and the Host verifies and fixes the target again at the execution entry; changing the address with the same ID terminates the old recovery and provides a retry, and does not follow the new address.

If the first installation fails, the Profile will still be retained, and the actual WSL release version and user will be fixed with Host's `resolvedWslTarget`; if the installation preview fails to read, the target will not be changed. Synchronizing the WSL form when the connection target is accepted, omitting items is cleared, and returning the configuration does not restore old input. Existing requestId/entryEpoch revocation rules also override install waits, late snapshots, and old acknowledgments.

```text
Explicitly open → connect/install/upgrade → onConnectionReady → project owner select and save directory
                        ├→ device-management → Release exclusive attachment → Deliver entry owner
                        ├→ Clear the original project ID/directory → onSelectProject → Restore the original project
                        └→ Existing directory step → onSelectProject
Close/change entry → increment entryEpoch → late connection, confirmation and directory result invalidation
```

Device-management creates a new entry without specifying Profile/Source/Target and directly enters the default SSH classification form. Discovery candidates within the type only need to fill in the configuration and are connected only after explicit submission. Switching types or SSH targets clears old credentials and late discovery results must not override other types of selections. The completion callback of device-management only delivers the Source identity; the new button is clearly "Add and Connect". The original directory and old caller default completion behavior remain unchanged.

The Source Manager still owns the connection and identity; onConnectionReady takes over when the project is created without preparing the session. Temporary attachment cancellation remains independent of device connection lifecycle. Minimize retention requests and truly close release intent; force-update's pending Promise completes to false on uninstall.

The index retains the complete hook, and the order of calls and side effects is consistent with the original implementation; the process is not broken up to limit the number of rows. Desktop continuous and mobile replayable both reuse the original service and do not rewrite the transmission or persistence in this module.

## Background operations and explicit continuation

```text
Root unique connection flow → background visibility → set device card/unfinished items (read-only projection)
                         ├─ Failed/Pending → View the same flow without reconnecting
                         └─ Success → one-time result → explicit continuation → valid original owner
Cancel/entry replacement → Cancel entryEpoch → Old results, old continuations, and late confirmations have no side effects
```

Project directories, existing projects, draft new devices, and chat all use Root's connection entrance. The background completion does not call the navigation or the original owner; explicitly continue to consume the results of the current entryEpoch once. The setting only displays the same operation and does not save a copy of the connection or log. The background cancellation notifies the original owner to lift the suspension, but does not activate the original tab. Host connection facts, credentials, continuous/replayable boundaries unchanged.

`connect-device` of an existing device returns the intention to keep the original project tab. After the connection is successful, continue the directory or existing project selection. Only `add-device` returns the intent to enter settings; both reuse the same flow of Root. Snapshot read failures during explicit background continuation must also check entryEpoch, and old failures after cancellation or replacement must not reopen the pop-up window.

Root only reopens the original process when an existing process occupies the entrance, and does not accept the second connection intention. When controlled `open` changes from closed to open, it must also enter the same background recovery entrance: request to remove the background mark in transit, and complete the request to complete the consumption action once; you cannot just change the visibility of the pop-up window. Restore cards, completion notifications and general settings entries reuse the same result and entryEpoch. Repeated restores do not duplicate connections or navigation.

The completion entry that successfully connects for the first time will first display the original continuous running introduction. Click "Got it" to persist `remoteBoundaryIntroAcknowledgedVersion: 1`, and then continue the existing completion branch; background completion is delayed until explicit continuation. Check entryEpoch after each await, invalid intent cannot write read or continue navigation. Table of contents and project forms are no longer automatically marked as read. If the new mark is missing (including the old field version 2), it will be read once; the old field will no longer be judged as read, and the existing version 3 will be migrated by setting the owner.

When the first introduction encounters an existing confirmation box, the flow retains the completed action, and re-enters after the confirmation box is released; the action is canceled when the confirmation is closed or the entry is changed. Reading the read status, waiting for confirmation, or closing during saving are all transferred to the same background completion entrance, and the introduction or result is delivered only after explicit continuation.

```text
Successfully connected → Confirmed occupation → Flow reservation completed → Cancel close → Introduction → Original completion
                         └→ Confirm to close/change the entrance → epoch invalid → discard
Read/Save Introduction → Collapse → Background Retention → Explicit Continue → Verify Device → Original Complete
```

The device completion callback can wait for the asynchronous qualification verification of the original owner. The flow passes in the deliverable predicate based on the existing entryEpoch and minimizedRef; the return party is checked before navigation, and only the existing background completion entry is folded during the process. The callback refuses to inherit connection errors, retries, and cancellations and cannot be converted to cancellation to unlock early. When the explicit background is closed again after continuing, the late error only updates the same background operation and does not pop up the window again.

Explicit continuation of background completion notifications and progress cards first restores foreground visibility synchronously, and then reads Source/Membership. Root restores the commit gate that initiated the chat with the original visibility notification; asynchronous verification must not leave a gap that can be sent to the old target. Cancellation, refolding, and invalidation intentions follow the original cleanup rules.
