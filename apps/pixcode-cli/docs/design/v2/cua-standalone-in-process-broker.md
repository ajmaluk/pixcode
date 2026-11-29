# Computer Use for standalone CLI: in-process broker

Status: Phase 1 (macOS, Windows; darwin/win SEA single-file releases can be used directly; the addon needs to be explicitly specified to run the source code).

## background

When starting the CLI (`app-server --stdio`) on the desktop, a set of CUA credentials are injected: broker socket and plugin authority.
The CLI captures them into in-process snapshots and then directs them to inject the official `node_repl`; `node_repl` connects the signed
`PixCode Computer Use` Helper. The user does not have this set of credentials when running `pixcode` directly in the terminal, `node_repl`
CUA runtime is not created and Computer Use is not available.

External Helper cannot be used by independent CLI (actual test on 2026-11-13):

- SDK lazy startup uses `open` to pull up the installed Helper. The Helper startup gate requires the launcher to be a signed PixCode and directly refuses to start;
- Even if the Helper is already running, the peer gate requires that the connecting process and its responsible process are signed by an allowed Team, and unsigned nodes are rejected.

Relaxing these two doors will allow any process of the same user to borrow PixCode's existing TCC authorization, which will affect all users who have PixCode installed, so it will not be relaxed.
In-process solutions also have similar risks, but the scope is different, see "Safety Boundary and Accepted Risks".

## plan

The independent CLI runs the broker in the `node_repl` process (the same `runHelper` implementation as the Helper) and connects itself:

```
pixcode (top-level CLI, darwin or win32, host credentials not received)
  │ Self-signed credential group { socket: "in-process", pluginAuthority: <random> }
  ▼
bootstrap ── Consistent with desktop: Inject credentials into official node_repl's env
  ▼
pixcode __pixcode-plugin-host → node_repl-host
  │ socket == "in-process"
  ├─ First CUA call: startInProcessComputerUseBroker (this process, random socket)
  └─ createComputerUseRuntime ── unix socket / named pipe ──▶ same process broker
TCC body for macOS: Terminal App that launches pixcode; Windows does not have TCC
```

### Shape determination (only entry: CLI `main.ts`)

The CLI self-signs the credential group when the following conditions are met at the same time:

1. Top-level CLI process: not protocol server (`app-server` / `agent-server` / storage migration), not `__pixcode-plugin-host`;
2. `process.platform` is `darwin` or `win32`;
3. No host credentials were captured after entry cleaning.

The protocol server will never be self-signed: the desktop, SSH/WSL/Docker remote use the protocol server, and the CLI on the remote machine
You should not take control of a remote desktop due to lack of credentials. Credentials only exist in the in-process snapshot and are not written back to any child process env;
`node_repl` is obtained in the same way as the desktop form (bootstrap directional injection → plugin-host recovery after verification).

### Do not add environment variables

The socket field uses the sentinel value `in-process` (CLI side constant `PIXCODE_CUA_IN_PROCESS_BROKER_SOCKET` in `@pixcode/shared/runtime-env`; node_repl side constant `IN_PROCESS_BROKER_SOCKET` in `@pixcode/pixcode-cua/broker/socketPath`, because node_repl The bundle must not introduce shared runtime-env, the two places are nailed to be equal by testing), reuse the existing one
`PIXCODE_CUA_PERMISSION_BROKER_SOCKET`. Downstream authority verification, official CUA server determination, plugin-host
There is no need to change the recovery logic.

### In-process broker (`startInProcessComputerUseBroker` of `@pixcode/pixcode-cua/broker/server`)

- The native addon is loaded and monitored only when CUA is called for the first time; it is reused later. If the startup fails, it will not be cached and will be tried again next time.
- socket: `mintBrokerSocketPath()`. macOS is a randomly named unix socket in the user's private 0700 directory; Windows is a randomly named named
  pipe(`\\.\pipe\pixcode-cua-helper-<hex>`). Each `node_repl` process has one copy and does not conflict with each other.
- No peer verification is installed, and there is no token handshake. This is an accepted risk, not "no risk". See "Safety Boundary and Accepted Risk".
- No socket singleton lock, no idle self-retirement; the life cycle follows the `node_repl` process, and stops when `dispose`.
- Do not register `process.exit` / signal handling: the life cycle of the host process is managed by `node_repl`.
- Disable virtual cursor and PiP (first stage).
- Use user-level controller lease (`createCuaControllerLease`). It is obtained when the first action is taken and is released when the `node_repl` process exits.
  What concurrency it blocks and what it does not block, see "Concurrency Control".

### Permissions

macOS: When accessibility/screen recording permissions are missing, the authorization object is **Terminal App** (Terminal, iTerm, Orca, etc.), not PixCode.
Windows: No TCC, no authorization required; but when pixcode is run with normal permissions, UIPI does not allow it to send input or read to a program running as administrator
Its UI tree.
`get_app_state` defaults to `include_screenshot=false`. The absence of a picture does not mean the lack of screen recording permission.

## Safety Boundaries and Accepted Risks

The broker listens to a local socket and does not verify the identity of the peer after connecting. When receiving the request, it performs AX reading, screenshots and input as the identity of this process.

| Platform | Who can be blocked | Who cannot be blocked | Consequences |
|---|---|---|---|
| macOS | Other users (runtime directory 0700) | Any process with the same uid. Random file names cannot stop it, `readdir` can list | The same uid process without TCC authorization (LaunchAgent, sub-processes of other Apps, implanted dependencies) can borrow the auxiliary functions and screen recording authorization of **Terminal App**: screenshot, read UI tree, send keyboard and mouse |
| Windows | Rely on the default ACL of named pipe (the effect on other users has not been independently verified) | Any process of the same user | Processes of the same user and the same integrity level can directly call UIA and send input, which does not constitute additional privilege escalation |

Exposure window: from first CUA call to `node_repl` exit. Sessions that have not used CUA will not be monitored.

Why Accept (Phase 1):

- The requirement is that "colleagues can use it after getting a binary version", and it is clearly accepted that the CLI mode does not require external authentication for the time being.
- The impact is limited to users who actively run the standalone CLI and authorize the terminal on macOS; it does not affect users who only use the PixCode client. Desktop Helper
  The signature door (Background section) remains as is.

Risk acceptance is documented in the MR description for this feature. When any of the following conditions is true, you must first complete the peer verification before expanding the scope of use:

- Standalone CLI turns on computer-use by default, or is released to external users;
- The broker's exposure window becomes longer (such as a resident background process).

Optional complement method (not implemented):

1. Verify that the peer pid is equal to the process pid. The caller is the Worker bridge of the same process, and native already has `getPeerCredentials`.
2. Require the connection to present `pluginAuthority` and other tokens private to this process, otherwise the distribution will be refused.

## Concurrency control

A controller lease is a user-level file lock. Who is involved in it is mutually exclusive:

| Combination | Whether mutually exclusive | Description |
|---|---|---|
| macOS: Standalone CLI ↔ Desktop Helper | Yes | Latecomers receive `CUA_CONTROLLER_BUSY` |
| macOS: Two independent CLIs | Yes | Same as above |
| Windows: Independent CLI ↔ Desktop Helper | **No** | Desktop Windows Helper (`runWindowsDevHelper`) does not accept controller lease, both sides can send keyboard and mouse at the same time, interrupting each other |
| Windows: Two independent CLIs | Yes | But see takeover issues below |

Known limitations (not repaired in the first stage):

- **Long holding time**: lease is not released until `node_repl` exits. On macOS, when pixcode in the terminal uses CUA once and does not exit, the desktop version
  CUA will always return `CUA_CONTROLLER_BUSY`. Desktop can’t take over either: before taking over, make sure the holder is the real Helper App
  (`helperPidEvidence`), the in-process broker is not satisfied, and the takeover fails. Users need to exit pixcode in the terminal.
- **Identity verification is not performed during takeover on Windows**: `helperPidEvidence` directly identifies the holder as a Helper on non-darwin platforms, and will verify the holder during takeover.
  pid sends `SIGTERM`; pid cannot be found to be reused on Windows. When the holder has exited and the pid is reused by another process, the takeover may terminate the unrelated process.
- Repair direction: release the lease after the action is completed or idle for a period of time; add a fail-closed branch to Windows identity verification; let the desktop Windows Helper
  Access lease.

## platform

- macOS, Windows: supported at this stage. Windows Desktop Helper itself is the node process running `runHelper`, and the in-process broker is the same implementation as it.
  Just without fork or Windows Helper composition root (`runWindowsDevHelper`).
- Linux: No self-signing, unchanged behavior (CUA not available).

## Publications (SEA)

Only SEA built-in `computer-use` for darwin and win targets (`darwin-arm64`, `darwin-x64`, `win-arm64`, `win-x64`)
Plug-in; not built-in in linux target, behavior remains unchanged. The plug-in seed has two types of runtime files in addition to the source plug-in files:

| seed path | source | purpose |
|---|---|---|
| `native/ax_native.node` | darwin target is compiled according to target isolation on the macOS host; in other cases, use `packages/pixcode-cua/build/Release/ax_native.node` | AX of in-process broker / screenshot / input primitive |
| `node_modules/<sharp runtime closure>` | Same as desktop `resolveSharpRuntimePackageNames(target)` | Screenshot encoding |

- When building darwin target on macOS host, `build-sea` copies `binding.gyp` and `src/native` to the target every time
  SEA staging directory, run `node-gyp rebuild --arch=<arch>` there and package it with the product. Don’t read or change
  `packages/pixcode-cua/build`: Desktop development and E2E use the host architecture addon, `--all` changing the architecture midway will make them invalid;
  Each recompilation also ensures that the current source code is packaged, regardless of which architecture `build/Release` is at that time. Abort the target if compilation fails.
- The win target still takes `build/Release` (only macOS is automatically compiled at this stage; the win addon requires MSVC and can only be compiled on Windows).
  Therefore, `pnpm build:sea` without platform parameters on macOS will fail in win target, and the error message will be
  `--darwin --linux` only hits these two platforms; on Windows hosts, still run `node-gyp rebuild --arch=<arch>` first.
- The architecture of the addon must be verified during the build period to be consistent with the target (darwin reads Mach-O, win reads PE machine), and if it does not match, the target is aborted.
  Do not produce CUA-deficient binaries.
- `ci-cli-sea.mjs` For darwin / win target, first `node-gyp rebuild --arch=<arch>` to rebuild the addon, and then run SEA. CI for macOS
  The runner is arm64, the Windows runner is x64, and cross-architecture relies on this step (the same method as desktop `build:cua-helper` and `build:windows`).
  The darwin target will be isolated and recompiled in `build-sea`. ​​This CI step is repeated for darwin, so the CI will not be changed for the time being.
- The open source placeholder producer has no addon: `computer-use` is not built-in when the placeholder package is detected, and it is not compiled.
- Runtime lookup: node_repl checks `$PIXCODE_CUA_PLUGIN_ROOT/native/ax_native.node` on the first CUA call and passes it on if it exists
  broker. sharp is resolved by `node_modules` under the plugin root.
- When running the source code (`tsx main.ts`), the plug-in root does not have `native/`, and the default search for addon is from `process.argv[1]` (CLI entry).
  `build/Release`, the product under `packages/pixcode-cua` cannot be found, and the first CUA call will report `ax_native.node not found`.
  Source code operation must set `PIXCODE_CUA_HELPER_ADDON=<repo>/packages/pixcode-cua/build/Release/ax_native.node` (for development only,
  Variables already exist, not new).

### After colleagues get the binary

macOS:

1. `xattr -d com.apple.quarantine ./pixcode && chmod +x ./pixcode` (SEA only has ad-hoc signature);
2. `./pixcode login`;
3. Set the system settings to turn on "Accessibility" and "Screen Recording" for the terminal App running pixcode, and restart the terminal.

Windows: Use it directly after `.\pixcode.exe login`; select "Run anyway" when intercepting SmartScreen.

## To-do

- The guidance text when permissions are missing points to the terminal App.
- Peer verification ("Safety Boundaries and Accepted Risks").
- Lease release timing, Windows takeover identity verification, Windows Desktop Helper access lease ("Concurrency Control").

## verify

- `node-repl-host`: The sentinel value goes to the in-process broker; the real socket goes to the external Helper (original behavior).
- `shared`: Self-signing only takes effect when there is no host credentials and does not overwrite the host credentials.
- CLI: protocol server and plugin-host are not self-signed.
- SEA: The build fails when the seed of darwin / win target contains `native/ax_native.node` and sharp; linux does not contain `computer-use`; addon architecture does not match.
- Windows: Use the `js` tool of node_repl MCP to call `list_apps` / `get_app_state` / click on real Windows (the preview VM cannot access the model interface, so the model is not passed). **Not yet completed. **
- End-to-end: Run `pixcode` on the terminal (source code and SEA binary once each), and let the model adjust `list_apps` / `get_app_state`.
