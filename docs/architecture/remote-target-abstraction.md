# Remote Target abstraction

## Background

The remote path's core implementation has long not been SSH-specific:

- `packages/server/src/remote/connect.ts` depends only on `IRemoteBackend`
- deploy / stdio handshake / RPC proxy are all reusable

What truly bound capability to SSH was the desktop → main → host entry protocol layer:

- shared types used `SSHConnectOptions`
- the legacy remote Host init payload used `sshOptions`
- the host directly constructed `SSHBackend` in the entry branch

This meant every new remote form (WSL, Docker) would copy a `ConnectWSL` / `InitWSL` / `setupWSLConnection` set.

## This change

Three steps are now complete:

- Phase 0: unify the connection contract without changing the deploy / handshake main flow
- Phase 1: connect the WSL / Docker backends to the unified target
- Phase 2: connect platform probing and the unified remote connection UI to the desktop / web entries

### Unified target

The shared layer adds the `RemoteTarget` discriminated union:

- `kind: "ssh"`
- `kind: "wsl"`
- `kind: "docker"`

`IPlatformService.connectRemote()`, `PlatformChannels.ConnectRemote`, and the Main→Window Host `ConnectRemoteWorkspace` payload all uniformly pass `target`. After R1, Main only thinly forwards the request, and the `RemoteConnectionRegistry` inside the Window Host holds connection reuse and logical session lifecycle.

### Backend factory

`packages/server/src/remote/create-backend.ts` converts a `RemoteTarget` into an `IRemoteBackend`:

- SSH: reads the private key, then creates `SSHBackend`
- WSL: creates `WSLBackend`
- Docker: creates `DockerBackend`

The Window Host control layer thus no longer cares about the concrete transport; it only:

1. Receives `ConnectRemoteWorkspace { requestId, target }`
2. Calls `createRemoteBackend(target)`
3. Hands it to `connectRemote()`
4. Allocates a `remoteSessionId` and exposes a scoped attachment with strictly validated identity/path

### Platform probing and unified UI

`IPlatformService` adds three host capabilities:

- `isDockerAvailable()`
- `listWSLDistros()`
- `listDockerContainers()`

Desktop dynamically calls the probing functions in `@pixcode/server/remote` through the main process; the Web side keeps empty implementations.

The UI entry no longer splits into `SSHDialog` / `WSLDialog` / `DockerDialog`; it is unified into one remote connection dialog:

- SSH is always shown
- WSL is shown only on Windows desktop
- Docker is shown only when the local Docker daemon is available

When adding a transport, the entry layer then needs only:

1. The shared target type
2. A backend factory branch
3. The platform probing capability
4. One mode in the unified dialog

## Results

- The existing SSH path remains usable
- WSL can reuse the same deploy / handshake / RPC path without new host/main protocols
- Docker can reuse the same deploy / handshake / RPC path without new host/main protocols
- Remote entry naming is no longer bound to a concrete transport

## Current state

- `kind: "ssh"`: usable
- `kind: "wsl"`: usable, preferring direct file copy through `\\wsl.localhost\` / `\\wsl$\`; when unavailable it falls back to shell streaming upload
- `kind: "docker"`: usable, connecting directly to the local container through `docker exec` + stdin streaming writes; uploaded files are created by the container's current user, avoiding ownership mismatches on later replacement
- desktop UI: SSH / WSL / Docker can be selected from the unified remote dialog
- web UI: only SSH is retained; WSL / Docker probing capabilities are empty implementations and their entries are not shown

## Later suggestions

1. Retain and verify that "Docker via SSH" does not regress
2. Add finer e2e coverage for the remote dialog (WSL/Docker tab switching, container selection)
3. Add more backend capabilities as needed (for example Docker all containers / WSL default distro metadata)
