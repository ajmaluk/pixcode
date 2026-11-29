# After the compatible version was successfully connected, the device card lacks a deferred update hint

Status: ready-for-human

Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5`, test patch 07. Batch `r3-server-20261011125749338-152f05` It's... `version-optional` Failed in 214.2 seconds. Version folders use the full current runtime and only modify the compiled version and compatible metadata, which does not represent a real future version.

## Run Fact

Initial version is `3.15.1` Plugin installed as `3.16.0`, minimum=`3.15.0`. After Connect A/B All restore new attachment, the final remote end remains `3.16.0` No forced downgrading has occurred. The device card is waiting for 30 seconds to show only connected, SSH Original A/B The item and the disconnect/editor/ log portal do not have an updated hint or a " later " button. `version-policy.json` Saved two. restoredProjects And complete. optionalPanelText; This time, the problem of reading the frame of the sheet while setting the page is just mounted has been ruled out. Delays the reminder and resets the reset assertion that the page has not yet arrived.

```text
Compatible later Server versions → Original A/B recovery → Open remote device settings
  → There is still no update prompt for the card within 30 seconds → Unable to verify “later” and deduplication
```

## Contracts and boundaries

[Equipment card upgrade contract](../remote-connection-ux/13-settings-device-cards-and-updates.md) Ask for optional updates Use neutral banners and " Later/ Update ", without playing toast. The current compatibility determination records different and compatible endpoints as optional updates; Under this binder version, the orientation of the update should be the desktop end, which cannot be mistaken for the remote end having to be upgraded. Setup card code already exists `upgradeTarget=controller` , but the corresponding status is not received or displayed on the current page. The projection of the connection compatible to the device card needs to continue to be located; Business codes were not changed during the current round and normal recovery items were not recorded as connectivity failures.

Evidence: above batches `version-optional` It's... `version-policy.json`, run logs and failed video.
