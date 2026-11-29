# SSH Config Alias

## Goal

Yes. SSH Connect to the bullet window to support the direct selection of the machine `ssh config` It's... `Host alias`, reduce manual filling `host/port/user/privateKey` The cost.

## Behavior

- SSH Add under Mode `SSH Config Alias` Drop the box and load the candidature as lazy as necessary.
- Automatically fill back after selecting alias:
  - `HostName -> host`
  - `Port -> port`
  - `User -> username`
  - `IdentityFile -> privateKeyPath`
- When alias Ham `IdentityFile` , the authentication mode is automatically converted to `privateKey`.
- Follow-up manual changes by user SSH Key fields (%1)host/port/username/privateKey) clears the "chosen lias" state and avoids misleading.
- Created through lias SSH Remote workspace will write arias as non-sensitive connection metadata into remote target snapshot.
- When a source device is first identified through the lias, the lias are the default name of the device; Equipment that already exists or has been manually renamed is not covered by subsequent handshakes.
- Left Queue and Chat Area SSH If you bring a lias, the title of the area is as `<workspaceName> [SSH: <alias>]`, for example `root [SSH: linux-arm64]`; Keeps the original working-space name/ original host support information when no arias or historical records are available.
- Webend remote-control The scene returns the empty list and is compatible.

## Implementation Notes

- The ability to resolve is sinking. `packages/services/src/system/sshConfigAlias.ts`, desktopmain only do platform channels for forwarding.
- Support `Include` Expand, single lias filter (exclusion) `*`/ wildcard/negative pattern/More patter host line.
- Use Priority `ssh -G` Get final configuration; And with a protection strategy:
  - Single arias timeout (1.5s)
  - Complementary ceiling (3)
  - Quantity ceiling (200)
  - Cache TTL(30s)
  - Failed quarantine and regression to local resolution
- `SSHConnectOptions` / `SSHRemoteTargetSnapshot` Save Optional `sshConfigAlias` Fields; This field does not participate in the workspace activity calculation, avoiding that the user renames arias or changes to the same target arias result in the same remote workspace being splitting by mistake.
- The default name of the source device is only read on the first handshake to create the record; The project is still not part of the equipment identity, the Profile Heavy or the workspace identity.
- Recovery, reconnection failure and tab durability continue `workspaceIdentity?.trim() || workspacePath` As isolation key; lias is only used for the UI display.
- Compatibility macOS / Linux / Windows:
  - Configure the entrances to be unified from `os.homedir()` Parsing `~/.ssh/config`
  - Windows, extra detection is common. OpenSSH/Git `ssh.exe` Path
  - None `ssh` Revert to Local Parsing when Executable
