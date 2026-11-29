# 08: Marketplace Plugin Category

Status: done

**Parent:** [Data Synchronization: Push the in-house configuration to remote devices](../../remote/data-sync.md)

**What to build:** The "plugin" category adds the marktplace plugin installed on this machine and only handles the scope as user plugin.

- New: web source (github / git / url) directly at the remote end of add marketplace; The source of the local directory category for personal source first takes the source mirror of the marktplace list and selected plugin to a remote end and then adds. , then installs at a remote end, sets up the active status and syncs the options for the security subset.
- Comparison: Only the version numbers in the overview at both ends.
- Update: Checking "update" is allowed only if the latest version of the remote source is exactly the same as this version of the machine.
- A remote version is not optional because it cannot be specified or downgraded.
- Orphaned Installed Plugin Show it as "source deleted" and not synchronized; Builtin Plugin Do not list.
- During the remote add / install line shows "stop" and the user can stop this item alone. The bullet windows could not be removed and the delivery could not be closed.

**Blocked by:** [07: Inline Plugin Classification](07-inline-plugin-category.md)

## Acceptance criteria

- [x] Candidatures contain only the marktplace plugins with scope as user; Builtin Plugin The plugins with the official resource pack are not listed.
- [x] Alignment Key As `name@marketplace`; Versions are taken from overviews at both ends, the same version being "Synced".
- [x] New process reuses the existing add / mirror / install / enable/ configure capability. Organised with the source / target as the parameter, do not write "this machine is the source" and keep the possibility of later pull.
- [x] Updates are available only if the latest version of the remote source is the same as this version of the machine, otherwise the line cannot be selected because the last version of the remote source is not consistent with the machine. Update remote verification versions after completion; When inconsistent with this machine, the mark is failed.
- [x] A long-range version displays yellow "discrepancies" when it is newer, and the line is not tickable.
- [x] Orphaned Installed Plugin(The source has been deleted) Unsyncable, for "the source has been deleted"; The mirror does not support cross-markplace dependency, and the item cannot be synchronized when encountered and the reason is explained.
- [x] Each one can fail alone.
- [x] Show "stop" in line during remote add / install to reuse existing `cancelPluginOperation`; Stops only for that line. The bullet windows were not cancelled in a comprehensive manner; The closure of the bullet windows is still prohibited during the push.
- [x] It's all in Chinese and English.
- [x] The test is completed and the code is changed.

## Verification

- Seam 2: Fake HQ / Remote Agent Service & Overview, claiming to compare versions, update the options, move to the far end, process Orphaned and Builtin, stop calling by line `cancelPluginOperation`, and the final result of the order of call.
- Seam 1: Export and import of the Personal Source mirror archive (continue existing plugin sync service testing).
- Seam 3: Send a Marketplace plugin with a new bullet window to a local directory source with a remote assertion that it is installed and enabled in a consistent state. Overwrite Original WPL-011 Take the example of the scene.
