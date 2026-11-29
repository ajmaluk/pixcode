# Remote items are not constricted from symbolic link creation to realpath education

Status: ready-for-human

## 2026-11: Evidentiary boundary of operational impact

The result of the current confirmation is the formation of two workspace environment/logical session in the same physical directory. The loss of tasks, configuration errors, document overlays or errors have not been proven through actual business operations, and these consequences cannot be considered identified deficiencies. Tasks and workspaces are separated by identity, so cross-reality path and link entry to view existing tasks, read configurations and resume execution still need to be specifically validated. The current R3 new catalogue realpath contract continues to be maintained and must not be rewritten for historical mission identity. The product will not be modified and the current example will not be changed; Its operational consequences are marked to be verified.

## 2026-11-10 Redress

`local-docker-20261110104324-f9ea62` Again in the same identity readiness claim failure. `source-lines.json` Confirming the validity of the symbol link. `cd -P` Getting a real directory; Activities after New Projects identity/path Still is the link directory. In a webDriver follow-up snapshot, the original tab of the real directory and the activity of the linked directory at the same time exist, and the activity is not consummated. Article II, the lias route and its synchronous assertions were not implemented.

The current R3 Identity Specification §3.2 still lists the new directory selection realpath as known gaps and is therefore not an old assertion that should be deleted. The user requests that the product be kept unmodified and that the pending be maintained without changing the expected path or weakening the condition.

## Rewind and run evidence

Operational baseline `d31e735905cf744e75a0a93548a80acabe871ae5`, test build. Batch `r3-server-20261011105317614-4a6780`,`sourcelines`.

1. The same. SSH Creates a symbol link on the source directory A and pointing to A.
2. Creates a remote project for A and creates a draft from the project, gets a project workspace attachment.
3. Creates another item for the symbol link, and then a draft from that item.
4. Waiting for the current execution of activity to condense to A, 60 seconds after failure.

Run log at 19:51 Log Host `bound remote workspace context` Path to be `/home/dev/r3-workspace-link`, sessionId Yes. `5fd8a173-9662-4a51-8970-602e7b97a241`. Main/Renderer Used later `remote:server:<same Source ID>:/home/dev/r3-workspace-link`. Failed identity/path Still a link path; Original A's tab maintains `remote:server:<same Source ID>:/home/dev/r3-workspace-a`, sessionId Yes. `569d26f6-a878-4c6e-998e-733fa916ce0e`.

```text
project A root = realpath → workspace A / attachment 1
Project B root = symlink → workspace link / attachment 2
Expectation: The projects can be different, and the execution workspace converges to the same A through the remote realpath
```

## Contracts and impact

[R3 Identity contract](../../architecture/r3-source-server-remote-architecture.md) § 3.2 Requires to perform realpath at a remote end before opening workspace, avoiding the symlink aliases creating two identities. [Current project contract](../../superpowers/specs/2026-10-10-session-manage-upstream-integration.md) Allows multiple projects to share directories, so the old case's "no second project" assertion has been relocated; Allowing multiple projects does not allow multiple executions to occur in the same real directory.

The phenomenon is confirmed by the Host binding log and Renderer snapshot, which cannot be interpreted as merely an affirmation of the old number of items or the expiration of the sidebar selfator. The attachment that affects the same directory is attributed to the operational context of the task. (a) Specific missing call points for realpath still need to be located when operational repairs are required; This round does not modify the product code or change the expected path to symlink to eliminate the failure.

List of evidence:`packages/desktop/.e2e-artifacts/r3-server-20261011105317614-4a6780-sourcelines/`; Keep the corresponding run log in the same batch `r3-server/run-logs/`. Test helper completed project strict readiness check, which is yet to be rechecked with baseline and does not count static check E2E Pass.

## 2026-10-20 Recent Staging Revalidation

Baseline `52cd1bc1d3`Batch `r3-server-pending-52cd-b-pending-sourcelines` Still failed. This time, check the link folder: `ln -sfn` returns 0, `test -L` Success. Far away. `cd -P` / `pwd -P` Back `/home/dev/r3-workspace-a`. The subsequent activity of the real project creation portal cwd and activity still contains `/home/dev/r3-workspace-link`, and create independent session. The evidence is for the batch. `source-lines.json`, Host binding log and WebDriver failed snapshot. Article II lias lines and Provider Synchronization claims have not yet arrived, and they are not presumed to have failed.

Retainable[Project design](../../superpowers/specs/2026-09-09-virtual-project-design.md) Identity ownership boundaries: cwd / identity provided by the parent Host, which can not be rewritten by Renderer once again; Can not delete folder:%s: No such folder This is a new item from the directory browser, not a new historical task. Current `DirectoryBrowser.navigateTo` Authentication only `readdir`, maintains the input path; `projectService.readDirectory` Execute Only `normalize`, and do not parse the symbol link. So the problem should continue to be located in the new directory, where you select the path link to the root saved by the project, and you cannot rewrite the existing identity with the host binding time. The specific operational rehabilitation programme remains to be handled separately, with only test kits for validation and operational evidence for this round.
