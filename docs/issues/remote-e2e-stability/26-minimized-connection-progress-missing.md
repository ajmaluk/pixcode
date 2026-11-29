# No progress card for the main interface after closing the connection wizard

Status: done

Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5`, patch 09. Batch `r3-server-20261011150809016-2aeaba` It's... `three-screen` Failed in 141.0 seconds. Independence TCP Targets have been connected and held in hand, and returned to the main interface after clicking "Close" to confirm that the project area is visible; Not yet, five seconds later. `remote-connection-minimized`. The video shows the normal main interface and the project line, and precludes pre-set errors in finding sidebar cards only on the set page.

[Three-screen wizard contract](../remote-connection-ux/10-three-screen-wizard-and-selection.md) Requires to show continuous progress in the project area after collection, and to keep and restore the wizard if the result of the failure is a failure. Current `RemoteConnectionMinimizedProgress` No, not at all. slot.container , and then return directly to the nulla; Source code maintains the Slot definition with Root projecter, but the current sidebar was not found against `RemoteConnectionProgressSlot` the mount.

```text
Connection pending → Collapse wizard → Return to project area
  → No progress container registered → No progress card and no recovery entry for the card
```

This round does not modify business realization. This does not prove that the connection has been cancelled; The subsequent "failure to retain, resume and not repeat dial numbers" assertion did not arrive because of the lack of a progress card. The same deficiencies were observed in the back-office segment, which was to be recorded as failing.

Evidence: above batches `three-screen` (a) Failed videos and logs; Patch, 08, check. `index.json` Could not close temporary folder:%s

## 2026-10-20 Review: original side objectives replaced by new contracts

Upstream `08b88d058f` It's...[Backstage connection and visible recovery](../remote-connection-ux/22-background-connection-and-explicit-resume.md) Explicitly move progress to settings card or incomplete connection, and delete old sidebar slot. The sidebar position originally requested for the promissory note is no longer applicable and should not continue to be a current operational shortcoming; Could not close temporary folder:%s

Recent statusing `52cd1bc1d3` It's... `r3-server-pending-52cd-b-pending-uiwalkthrough` Completed 45 group forensics, no paragraph errors. Group 34/35/36 presents, respectively, background progress on the settings page, backstage failure and failure details after user clicks. This proves that the current receiver position and visible recovery path are available and does not mean that the old sidebar entry is restored. Test screenshots indicate that you are updating the settings page simultaneously and adding a direct assertion that you are setting the card position in the content area and that you are not automatically ejecting. After a patch. `r3-server-pending-52cd-c-pending-uiwalkthrough` 1/1 Passed, 45 sets of depositions failed; No skipping, retrying, missing fixture, or title responding protocol error. The example is still pending manual review, and this pending will not be processed properly.
