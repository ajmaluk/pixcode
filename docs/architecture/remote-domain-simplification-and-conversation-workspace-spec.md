# Remote Workspace Projection and Persistence Compatibility

Current specification. The remote no-project chat UI has been disabled; project entry, directory selection, disconnect, and navigation recovery are defined by the [Project Navigation Specification](../remote/project-first-remote-navigation-spec.md).
This document retains compatibility-read and persistence constraints and no longer contains the connect-and-chat design or completed implementation phases.
The original plan, RCONV scenarios, and review basis can be queried with `git show a17a875588b8d66c2bee49236292e174df651363:docs/architecture/remote-domain-simplification-and-conversation-workspace-spec.md`.

## Domain and State Ownership

- Source identity, Profile, canonical key, and migration follow [R3 Master Specification](r3-source-server-remote-architecture.md) §3 and §9.
- Device physical connections belong to the Window Host's Manager; workspace attachments belong to the Registry. A device being online does not mean a project is ready.
- The UI's read-only join is provided by `RemoteWorkspaceProjection`; for the five display states, see the [UX Specification](remote-device-connection-ux-spec.md).
- `openWorkspaces` contains only remote workspaces; `executionContexts` may contain local and remote ones. Source fields must not be injected into local tabs.
- The workspace key uses `workspaceIdentity?.trim() || workspacePath`; path is for I/O, and names and connection methods do not participate in identity equality.
- Settings, Dialog, and Sidebar reuse the same join, filtering only by surface, and do not each compute Source/attachment readiness.
- Commands/controllers reuse the existing Service/Manager/Registry; for current project connection intent, see the navigation specification, and do not restore the old `open-conversation` UI.
- Main/relay holds no task/session/stream truth; desktop continuous and phone replayable keep their respective recovery boundaries.

```text
Source Directory + Host Manager/Registry + TabStore
  → RemoteWorkspaceProjection → Settings / Wizard / Project Navigation
Explicit user action → existing Controller → Host authoritative services
```

## Navigation Selection and Compatibility Projection

- The new version restores and writes back only `lastActiveWorkspace`, using null to clear; project/connection membership belongs to Host SQLite.
- `lastWorkspaceSession`, `recentProjects`, and `lastActiveTabIndex` are degraded compatibility projections derived by the Host from committed membership and cannot serve as the new version's cold-start open set.
- Only legacy settings imports missing `lastActiveWorkspace` read the old lists; the old version's active-first deferred backfill still needs to prevent resurrection after close and failed recovery overwriting persistence.
- The current Renderer's live/disconnected tabs are a runtime navigation cache. A Source coming online reattaches only the current existing tabs; it does not recreate attachments for all directories from old compatibility fields.
- Explicit close releases only that window's attachment; it does not delete devices, Profiles, project membership, backing directories, or remote tasks, and does not implicitly disconnect the whole device.
- Credential references in historical snapshots do not transfer ownership. History updates, capacity trimming, and removal can produce cleanup intent only for `remote-workspace:`-owned credentials; `connection-profile:` credentials are managed by the Source Directory and must not be deleted even if reprojection removes the reference.
- Legacy fallback credentials are retained during rekey/recovery; explicit close may clean up only old credentials that are exclusive and not referenced by other owners.
- The current persistence fact source is [Virtual Project F5](../superpowers/specs/2026-09-09-virtual-project-design.md); for device and window recovery, see [Renderer Reattach](../remote/desktop-remote-session-renderer-reattach.md).

## 5. Persistence Design

### 5.1 Near-Term Compatibility Plan

Keep `lastWorkspaceSession` as a Host-derived degraded compatibility projection:

- Remote entries add `workspacePurpose?: WorkspacePurpose`, defaulting to `project`;
- New-version recovery reads only `lastActiveWorkspace`; old fields do not reverse-overwrite Host project entries, and Renderer and Web/Mobile do not write that membership projection;
- `sourceServerWorkspaceHistory` represents only known **project** history;
- Historical conversation backing workspace data is retained, but remote conversation entries no longer enter UI navigation or automatic recovery;
- Target/credential still keep old fields for old-version compatibility, and new controllers prefer resolving through Profile.

The `lastWorkspaceSession` entry schema is a non-strict object, and old versions strip unknown optional purpose fields, so this field can evolve safely; when old versions read a remote entry missing purpose, they still treat it as `project`.

### 5.2 Source History Rules

`SourceServerWorkspaceHistoryEntry` does **not** add `workspacePurpose`. The existing schema is `.strict()`; if the new version writes a new field, a single history validation failure when falling back to an old version would degrade the entire AppSettings to defaults, and any later settings update by the old version could overwrite the original settings accordingly.

- project: continues to write `sourceServerWorkspaceHistory` and may appear in recent projects, project counts, and the project selector;
- conversation: must not call the ordinary `recordWorkspaceOpen` to write project history.

A top-level AppSettings field stores each device's resolved canonical conversation path as retained compatibility data:

```ts
interface RemoteConversationWorkspaceRecord {
  workspacePath: string;
  lastResolvedAt: number;
}

interface AppSettings {
  remoteConversationWorkspaceBySourceServerId?: Record<
    string, // sourceServerId
    RemoteConversationWorkspaceRecord
  >;
}
```

This field must sit at the non-strict AppSettings top level; old versions safely ignore the entire unknown field, and it must not be embedded in strict schemas such as `SourceServerRecord`, `ConnectionProfile`, or `SourceServerWorkspaceHistoryEntry`.
When using this record, `workspacePath` is only for remote IO/display; `workspaceIdentity` must continue to be derived through the unified `buildServerRemoteWorkspaceIdentity({ sourceServerId, workspacePath })`, and neither the map key nor a path suffix may be treated as identity.
Once an old version writes settings back, it may discard this new field; after the new version reconnects to the Source, it must be able to rebuild it idempotently and cannot treat it as remote data authority or an unrecoverable record. When a device is explicitly deleted, clean up the corresponding map entry; mere disconnect does not clean up.

Purpose must not be guessed from path prefixes such as `.pixcode/workspace/default`.

### 5.3 Long-Term R4 Simplification

After the old-version fallback window ends, converge the open set into a reference structure:

```text
openWorkspaceSet:
  ordered workspaceKey[]
  activeWorkspaceKey
  per-key purpose
```

Devices, routes, known workspaces, and runtime targets are no longer repeatedly embedded in the open set; they are resolved by the Source Directory + Profile.
This implementation makes no destructive replacement and first establishes only a compatibility adapter.

## Historical Conversation Compatibility and Remaining Migration

- Missing purpose defaults to `project`; historical purpose may be corrected only when a Source canonical record matches the path exactly, not by directory-prefix guessing.
- Disabling the UI does not delete underlying capabilities, the canonical path map, remote sessions, or task data; the UI is no longer automatically restored from historical conversation open entries.
- The R4 reference-oriented open set and target/credential duplicate-field cleanup still await the end of the fallback window; old readers are retained and cannot be implemented alongside documentation cleanup.
- Idle Source idle TTL remains an undecided product item; see R3-ISSUE-026.

## Acceptance Boundaries

Retain RCONV-08/12/13/14/15 active-first, explicit close, rekey, partial-load write-back, and non-owner/failure recovery protections; old connect-and-chat UI scenarios such as RCONV-01–05 are historical contracts and are no longer used for new product acceptance.
Identity and multi-window isolation are still covered by R3 regression; for stable IDs and evidence, see the [case catalog](../conversation-session-case-catalog.md) and [coverage matrix](../testing/conversation-session-e2e-coverage-matrix.md).
Documentation cleanup did not rerun or raise any test status.
