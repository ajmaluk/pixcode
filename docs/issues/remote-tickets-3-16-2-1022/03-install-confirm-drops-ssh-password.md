# Installation confirmed handover lost SSH Password, report."SSH Authentication Failed

Status: done

belong to:[01 Dispensary records](01-ticket-triage.md) § Authentication failed. Sample confirmed: ZCT-2113085028132474880(with logs) First candidate: ZCT-2113021923315200000. Line number by `v3.16.2` Yes.

## phenomena

3.15 Upgrading users, SSH Login with a password. The remote is not loaded. Enter connections from sidebar items (or project tab reconnection), Post "needs installation", User "installation and continuation" at wizard point, about 0.4s post-report SSH Could not close temporary folder:%s

## Mechanisms identified

```text
Sidebar project "Connection" → requestRetainedRemoteProjectConnection (ui/src/project-sidebar/remote-project-connection.ts:43-122)
  sourceId = getWorkspaceSourceServerId(...) → There is no migrated Profile and history sourceServerId → null (:82)
  profile = undefined (:91-92 only find Profile by sourceServerId)
 └─ Host remote-projects.connectHost (desktop/src/host/index.ts:3774-3811) Find Profile according to your own rules
     → Authentication with saved password successful → probe not installed → SourceServerInstallRequiredError
 └─ UI openWizard({ preferredTarget: host.target (no secret), no preferredProfileId, initialFailure: install-required }) (:99-101)
 └─ Wizard applyPreferredTarget (remote-connection-flow/index.ts:1498-1529, :1502 clear password) → setPendingInstallConfirmation
 └─ "Install and continue" handleConfirmInstall (:1090-1101): no credential access control (compare handleStartPendingRemoteConnection:1157-1166)
 └─ Connect to target without password or private key; Windows does not have SSH_AUTH_SOCK → ssh2 try only ["none"]
     → All configured authentication methods failed → sshAuth.ts:72-80 "SSH authentication failed"
```

- Sample log (+08:00): 09:47:57, 09:48:02 `connectHost FAIL SourceServerInstallRequiredError`(Host authentication successful with two stored passwords); 09:48:10.763 `User confirms installation`; At the time, there was only one thing... `passwordCredentialKey`None `sourceServerId`,`sourceServers: []`;09:48:11.205 `remote-authentication-failed`,`confirmSourceServerInstall: true`. The same host has the same password: Host side succeeded and Renderer installation confirmed that the 0.43s was rejected.
- Probe: `git archive v3.16.2` The real UI module. Profile None sourceServerId , confirm installation `onConnect` Received SSH #Target no password; Yes. sourceServerId . The control tape is stored with the password. Repair Lines HEAD The results are the same.
- Violation of specifications:[Project Navigator](../../remote/project-first-remote-navigation-spec.md) "Accuracy is required to be carried interactively."

## Nature

Achieved bug. There's a design debt behind it: Profile/Based on the evidence of the renderer and the host, the mapping rules were not consistent with each other.

## We need confirmation.

By virtue of the attribution. Optional orientation:

1. Minimal modification: used during hand-over `SourceServerInstallRequiredError` Already brought `profileId` Patch `preferredProfileId`, by allowing the wizard to read the branches of the evidence; Or get UI to look for Profile's rules and host's `remoteProjectHostIdForProfile` Unanimously.
2. `handleConfirmInstall` and `handleStartPendingRemoteConnection` Use of the same warrant: SSH When there is no password and there is no private key, the "substance" is changed.
3. Fundamental orientation: Connection after installation confirmed by Host Press profileId Parsing evidence that Renderer no longer spell secret (single data source).

## 3.16.3 Status

Remediation line not repaired at clinic session (2026-10-22): certified relevant `57b1af9e1d`,`54bfa36560`,`4d2039642d`,`1e58d74c03`,`70cb10602b` None covered. Since then, repairs have been made in this branch, as recorded below.

## Authentication requirements

- UI Monometry: Migration password Profile None sourceServerId, enters the installation confirmation from the project entrance, asserting that the connection to target is supported by a certificate or a certificate of access.
- Desktop E2E: 3.15 The migration password is Profile, the source Server is not installed at the remote end, entered from the sidebar item and installed.

## Implementation record (2026-10-22)

Use of minimum modifications (directive 1). Direction 3 "by Host by profileId The deductions are more extensive, not done, and still a design debt.

- First error measurement: sidebar entrance `remote-projects.connectHost` RPC Get Host's waiting point wrong, but... RPC \_Other Organiser `profileId`(`packages/rpc/src/channelServer.ts`,`channelClient.ts`) The hands-on lines are not read at the interface.
- Restoration:
  - RPC Error Passage `profileId`(server/client White list and `channels.shared.ts` Type).
  - `requestRemoteProjectConnection` , and then click the `profileId` And the goal is... SSH Time, turn over. `preferredProfileId`, the guide goes what's already there. `handleSelectProfile`, load the Profile certificate before entering the installation confirmation. WSL/Docker The target is not supported by evidence and the original handover is followed.
- Not added `handleConfirmInstall` Under a doorbar: The fixation of the entrance will give the exact Profile, the doorbar is under the hood and is not joined.
- Authentication:
  - Single measure:`packages/rpc/test/channels.test.ts`(profileId It's all over the place. `packages/ui/test/remoteProjectConnectHandoff.test.ts`(Transfer of shape sidebar items) `preferredProfileId`),`packages/ui/test/useRemoteWorkspaceHistoryDirectoryProjection.test.ts`(tab path switch), both failed before repair.
  - E2E `conversation-session-ssh-remote-legacy-install-handoff`(pending, machine Docker) SSH): Preset 3.15 old passwords with App self-encrypted secret, cold-started migration complete; Sidebar LIH-01) and recovered old tab()LIH-02) Confirms that the installation is on-line with a stored password. It's only two cases that were reported at the time of the restoration. SSH Authentication failed". Runtime Log Confirm Sidebar Catch Copy `code=source-server-install-required` and `profileId`. Proof, run. See the overlay matrix. R3A-LEGACY-INSTALL-HANDOFF.
