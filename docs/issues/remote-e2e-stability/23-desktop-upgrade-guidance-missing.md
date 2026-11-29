# The details of the version doorbar do not specify that the desktop is to be upgraded

Status: ready-for-human

Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5`. Version folder using the current runtime compiled metadata variant, Server=`3.16.0`, minimum=`3.16.0`, Desktop=`3.15.1`.

## Run Evidence

Host log for patch 07 expressly rejects project connection: `PixCode Desktop 3.15.1 must be upgraded to at least 3.16.0`. The home page shows only " need to process / Please look for details and try again after doing the hints. "Test to complete the actual details operation.

Patch 08, Batch `r3-server-20261011143037600-31012b` It's... `version-controller-required` Failed in 223.4 seconds. Clicked on the banner "details" and tried to develop visible technical details; The bullet window text is still only " need to be processed / need to be updated / Please look for detailed information and do it again with a hint ", there is no desktop, the required version or the corresponding action. Video and `controllerGuidance` Consistently, the test of scanning the home page without opening the details has been ruled out.

```text
Host correctly rejects old Desktop → Main interface asks to view details
  → Open details → Still allow users to view details, without specifying the upgrade object
```

Show the same page path tab directly `workspaceSidebar.projectPath` It's also a visible case of missing files. Final remote version is still available `3.16.0`; Original Archive SHA The unaltered subsequent assertion has not yet been reached and the version field is not considered to be complete archiving.

## Scope of processing

The correct compatibility door should be maintained to pass the existing controller upgrade direction, minimum version and executable actions to the current project details UI. It should not be downgraded to the far end, nor should it allow users to speculate in the absence of directional "need to update". and [Missing optional hint for compatible versions](21-optional-update-notice-missing.md) Separate records; The current business code has not been changed.

Evidence: Patch 07 `version-controller-required` Desktop log; Patch 08 for the same name `version-policy.json`, failed videos and logs.

## Comments

2026-10-17 Turnback `r3-server-promotion-20261016-shape-current-version-controller` Use Designtop 3.16.0, Synthesis Server/minimum 3.17.0. Disable the manual connection blocking wizard and then click the banner "Details" for real, off-limits. Details now add "Leave Devices and Current" PixCode The Desktop version is incompatible and needs to be upgraded first, but it is still not specified that the desktop end should be upgraded, nor is there a minimum version and corresponding action. The case has changed from the old evidence and cannot be closed on this basis. The final remote version is 3.17.0, archive. SHA The assertion that after the failure of the details, the present round was not adopted; Optional update branch passes in independent playback.
