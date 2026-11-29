# Windows CUA Source Development Runbook

This runbook covers only the local development chain on a Windows logged-in user desktop. It does not apply to SSH, WSL, Docker, remote workspaces, or phone `/remote`; those paths cannot start or attach to the Windows Computer Use Helper.

## Prepare the Source Helper

First build the JavaScript Helper and local N-API addon in the `pixcode-cua` source root:

```powershell
$pixcodeCuaRoot = 'D:\path\to\pixcode-cua'
Set-Location $pixcodeCuaRoot
pnpm install
pnpm rebuild:native
pnpm build
pnpm test
```

After the build, the two files declared by `package.json.pixcodeCuaRuntime.windows` must exist. The current contract example is:

```text
<pixcode-cua>\dist\windows-helper.js
<pixcode-cua>\build\Release\ax_native.node
```

After every change to `pixcode-cua` source, run `pnpm rebuild:native` again (when the native addon changed) and `pnpm build`. There is no need to repackage the PixCode product.

If Windows Smart App Control is in enforcement mode, a newly compiled `ax_native.node` not signed by a Trusted Root Program CA will be refused loading by Code Integrity; successful compilation does not mean the current machine can execute it. Live smoke then exits with 2 before creating the Helper/fixture and reports the native addon blocked or unavailable. Do not automatically disable system security policy for source acceptance; use a build with trusted development signing, or re-verify on a dedicated development machine that allows local unsigned native modules. Product signing and installer closure are outside this runbook's phase.

## Start the Desktop Development Environment

The official `pixcode-cua` plugin must already be enabled. Then run in the PixCode source root:

```powershell
$pixcodeRoot = 'D:\path\to\z-code'
Set-Location $pixcodeRoot
$env:PIXCODE_CUA_DEV_MODE='1'
$env:PIXCODE_CUA_DEV_ROOT=$pixcodeCuaRoot
pnpm dev:desktop:prod
```

`PIXCODE_CUA_DEV_MODE=1` is the existing one-knob bundle: it simultaneously enables internal development features. Do not replace or split it into new environment variables. `PIXCODE_CUA_DEV_ROOT` is used only to resolve source build artifacts and is allowed only for the desktop-local Windows Host.

`PIXCODE_CUA_DEV_ROOT` must point directly at the physical source root: the root directory cannot be a symlink/junction, and `package.json`, the contract entry, and nativeAddon must also be non-link regular files whose `realpath` lies inside that root. Admission failure does not fall back to installer resources; fix the directory layout rather than using links to bypass isolation.

If `PIXCODE_CUA_DEV_ROOT` is not set, `pnpm dev:desktop:prod` binds by default to this repository's installed producer (`<repo>\node_modules\@pixcode\pixcode-cua`, the version pinned by the `pnpm-workspace.yaml` catalog, from the same source as product staging), corresponding to `scripts/dev-desktop-cua-env.mjs`. This is only a default: when this runbook verifies your own producer changes, set the variable explicitly as above; the explicit value always takes precedence. In dev, Electron's `process.resourcesPath` points at `node_modules/electron/dist/resources`, which has no `tools/cua-helper`, so with nothing set the product branch necessarily fails with `invalid-runtime-manifest`.

The expected process and communication chain is:

```text
PixCode desktop Host Process
  └─ Node/Electron child: the entry declared by package.json
       ├─ the nativeAddon declared by package.json
       └─ \\.\pipe\pixcode-cua-<random>

official pixcode-cua plugin ── authenticated broker RPC ──┘
```

Broker token authentication has been removed wholesale by the node_repl refactoring: the connection gate is now native peer-identity (code-signature / `parentProcessPid`), and the Helper environment no longer injects any broker token. `PIXCODE_CUA_PERMISSION_BROKER_TOKEN` now exists only as **hostile input that must be stripped** (see `must-not-be-forwarded` in `windowsCuaDevRuntime.test.ts` and the cli-side `pixcode-cua-plugin-host-authority` test), no longer as a credential source; nothing in the source injects it anymore. Do not confuse it with browser-use's `PIXCODE_NODE_REPL_BROWSER_BROKER_TOKEN`, which belongs to the node_repl browser broker, a different chain. The only remaining formal credentials are the socket + `pluginAuthority` pair, handed by the Host through `buildCuaProductHelperAgentEnv()` to the official plugin, with no override accepted from user-written plugin configuration. `pluginAuthority` is currently the sole sensitive credential and must not appear in child argv, process titles, logs, error text, telemetry, or copyable UI text.

## Verify the Source Helper

First confirm the source Helper is built as in the previous section, then run the opt-in real-device test:

```powershell
Set-Location $pixcodeRoot
$env:PIXCODE_CUA_DEV_MODE='1'
$env:PIXCODE_CUA_DEV_ROOT=$pixcodeCuaRoot
pnpm exec vitest run packages/services/test/windowsCuaDevHelper.integration.test.ts
```

`PIXCODE_CUA_DEV_MODE=1` is equally required here as when starting the desktop development environment: it is the one-knob bundle enabling the internal development runtime/features (see above); setting only `PIXCODE_CUA_DEV_ROOT` is not enough.

The broker's connection gate is native peer-identity (`getPeerCredentials` / code-signature / `parentProcessPid`), and Windows-side peer verification has not landed yet. **Since producer `37a0c9ef`, that gate is temporarily open on Windows** (the producer-side constant `WINDOWS_PEER_IDENTITY_GATE_TEMPORARILY_OPEN`; otherwise the packaged build structurally cannot obtain a dev exemption — `PIXCODE_RUNTIME_ENV=production` injected by `app.isPackaged` makes every localDev criterion permanently false and the Helper necessarily fails to start). The broker therefore no longer reports `refusing to start an unauthenticated broker` for a missing opt-in, but starts unauthenticated with one stderr warning line (`peer identity verification temporarily disabled`): any local process on Windows can connect to this named pipe. Once M5's native peer primitives land, the constant is reclaimed, the gate closes automatically, and the refuse-to-start behavior above returns with it.

The test runs only when all four hold: Windows, `PIXCODE_CUA_DEV_ROOT` set, a valid producer contract, and the contract-declared entry/nativeAddon present. It verifies the real child, random named pipe, health/`broker_info`, read-only app enumeration, the official plugin environment pair, `pluginAuthority` non-leakage, and child exit after `stop()`. The external MCP tool name is `list_apps`; the source broker's actual read-only RPC name is `list_applications`, and the test calls through that existing mapping without adding aliases or changing the plugin tool surface.

Note that this file is outside `pnpm typecheck` coverage (`packages/services/tsconfig.json`'s `include` contains only `src`) and skips by default in CI. When service-layer symbols it references are deleted in a refactor, there is therefore neither a type error nor a test failure; it only explodes as a `ReferenceError` on first real-device run on Windows locally. After changing the CUA credential contract, this file must be run locally once; do not rely on a green CI.

## Verify Packaged Resources

Product-resource acceptance and source override are two independent paths. When building the product, `PIXCODE_CUA_DEV_ROOT` must be removed and the repository config file passed explicitly to the `--dir` command:

```powershell
Set-Location $pixcodeRoot
Remove-Item Env:PIXCODE_CUA_DEV_ROOT -ErrorAction SilentlyContinue
$env:PIXCODE_CUA_HELPER_RUNTIME_PACKAGE_DIR=$pixcodeCuaRoot
$env:PIXCODE_SKIP_REMOTE_ASSETS='1'
$env:PIXCODE_TARGET_OS='win32'
$env:PIXCODE_TARGET_ARCH='x64'
pnpm --filter @pixcode/desktop build
pnpm --filter @pixcode/desktop exec electron-builder `
  --config electron-builder.config.js --win --x64 --dir
Remove-Item Env:PIXCODE_CUA_HELPER_RUNTIME_PACKAGE_DIR
```

`PIXCODE_CUA_HELPER_RUNTIME_PACKAGE_DIR` only selects the build-time producer and does not enable the installer's source runtime override; at runtime only `PIXCODE_CUA_DEV_ROOT` is recognized. When the local producer commit has not been pushed yet, the former must be used to complete staging while keeping the workspace/lockfile pointing at a remotely fetchable upstream commit.

Windows native files are signed while electron-builder copies `extraResources`, so the staging manifest's hashes describe only pre-copy bytes. Windows `afterPack` first checks the actual build context's win32/arch, then refreshes hashes from the final signed bytes and strictly revalidates. When the target environment variables disagree with `--win/--x64` (or `--arm64`), the build fails directly.

`electron-builder.config.js` is not a default filename electron-builder auto-discovers. Omitting `--config` bypasses `extraMetadata.version`, the Windows CUA `extraResources`, and the afterPack configuration, so it is not a valid product build command.

Real lifecycle acceptance uses two explicit variables, avoiding the test accidentally reading a development directory or the current process:

```powershell
$env:PIXCODE_CUA_PRODUCT_RESOURCES_PATH = `
  (Join-Path $pixcodeRoot 'packages\desktop\dist\win-unpacked\resources')
$env:PIXCODE_CUA_PRODUCT_EXECUTABLE = '<executable Electron 41.0.3 x64 executable>'
pnpm exec vitest run packages/services/test/windowsCuaProductHelper.integration.test.ts
Remove-Item Env:PIXCODE_CUA_PRODUCT_RESOURCES_PATH
Remove-Item Env:PIXCODE_CUA_PRODUCT_EXECUTABLE
```

The test first resolves the product manifest using the resources path, current architecture, and Electron `41.0.3`, overriding only the resolved `command` with the explicit executable; root, entry, addon, and dependency closure remain fixed from the packaged resources. It verifies ready/health/`broker_info` PID agreement, then `stop()`s and, within a bounded deadline, confirms new pipe connections fail, the exact owned PID disappears, and the token is absent from argv and captured logs. When the two variables are missing, the real lifecycle cases must show as skipped; the invalid packaged root case always runs and asserts the stable `WindowsCuaDevRuntimeResolutionError`.

A local machine with Windows Application Control enabled may refuse a branded exe whose release signing is incomplete; do not disable system policy. An exact, hash-verified Electron 41.0.3 executable with the same ABI may then be used to complete packaged-resources/ABI acceptance, but the report must state clearly that this does not equal final branded/signed exe acceptance. The final conclusion still requires CI/a signing machine to complete `rcedit`, native-file/EXE signing, afterPack, and the branded exe lifecycle. The specific paths, versions, hashes, live smokes, and local build limits of 2026-07-29 are recorded in `docs/cua/windows-product-runtime.md`.

The Windows pointer real-device smoke must explicitly opt in on an unlocked interactive desktop:

```powershell
Set-Location $pixcodeCuaRoot
pnpm rebuild:native
pnpm build
$env:PIXCODE_CUA_WINDOWS_POINTER_LIVE='1'
pnpm smoke:windows:pointer
Remove-Item Env:PIXCODE_CUA_WINDOWS_POINTER_LIVE
```

The smoke accepts only one `active=true` live foreground app, using its exact `{pid,bundle_id,name}` as `app_ref`. It moves the cursor at most 24 coordinate units toward its display's center, sends an `amount:0` wheel probe through the same scoped path, then restores the original position in `finally` and verifies a two-pixel tolerance; finally it uses a five-second `hold_key` to verify Helper shutdown can wake the wait within 1.5 seconds, release the key, and exit cleanly. The script is off by default; without the opt-in it does not start the Helper or move the cursor.

The Windows native text clipboard smoke likewise must explicitly opt in on an unlocked interactive desktop:

```powershell
Set-Location $pixcodeCuaRoot
pnpm rebuild:native
pnpm build
$env:PIXCODE_CUA_WINDOWS_CLIPBOARD_LIVE='1'
pnpm smoke:windows:clipboard
Remove-Item Env:PIXCODE_CUA_WINDOWS_CLIPBOARD_LIVE
```

The script starts its own uniquely identifiable Helper, confirms `clipboard=true`, reads the original text, writes a random marker, reads it back exactly, and restores and rechecks the original text in `finally`. stdout outputs only boolean summaries, not the original text, marker, token, or pipe. The script is off by default; without the opt-in it exits before starting the Helper. Before running, note:

The `CF_UNICODETEXT` smoke can save and restore text only; if the system clipboard also contains images, file lists, or app-private formats, those non-text formats cannot be restored by this script; the operator should first confirm overwriting is acceptable.

The Windows WGC visual smoke likewise must explicitly opt in on an unlocked ordinary interactive desktop:

```powershell
Set-Location $pixcodeCuaRoot
pnpm rebuild:native
pnpm build
$env:PIXCODE_CUA_WINDOWS_SCREEN_CAPTURE_LIVE='1'
pnpm smoke:windows:screen-capture
Remove-Item Env:PIXCODE_CUA_WINDOWS_SCREEN_CAPTURE_LIVE
```

It creates only two controlled WPF windows: a green/magenta checkerboard target and an opaque blue occluder. The script automatically verifies `screen=true`, `screenshot=true`, the selected display's PNG/bounds, pixel equivalence of the target window before and after complete occlusion, `capture_app(include_screenshot=true)`, the `state_id` returned by the official MCP `get_app_state` and a `state_image` safe-button click, fixed minimized failure, and clean Helper/fixture exit. stdout prints only booleans, dimensions, fixed result codes, and exit facts, not images, window titles, temporary paths, tokens, or pipes. Without opt-in, on a locked screen, on a non-default input desktop, or when blocked by native signing policy, the script exits 2 before starting any Helper/fixture.

The Windows canonical 30-tool total acceptance runs on the same controlled desktop:

```powershell
Set-Location $pixcodeCuaRoot
pnpm rebuild:native
pnpm build
$env:PIXCODE_CUA_WINDOWS_TOOL_SURFACE_LIVE='1'
pnpm smoke:windows:tool-surface
Remove-Item Env:PIXCODE_CUA_WINDOWS_TOOL_SURFACE_LIVE
```

The script calls 28 non-clipboard tools directly through the official `buildServer` + MCP client, verifying that `open_application({app:{pid}})` only resolves/activates the existing WPF fixture without a second launch, UIA/WGC observation, display, `state_image`, all pointer/keyboard, element action/focus, wait, and stop. `read_clipboard` / `write_clipboard` remain the responsibility of the clipboard companion smoke, which restores the original text exactly; the union of the two must match the canonical 30-tool manifest exactly. The script saves and restores the cursor, releases held input, and waits for clean Helper/fixture exit; when off by default or precheck fails, it creates no subprocesses.

Then verify the official plugin's fail-closed boundary:

```powershell
pnpm --filter @pixcode/pixcode-cua-plugin test
```

That command executes `tests/pixcode-cua-plugin-host-authority.node-test.ts` directly. The file contains only Host authority credential-boundary tests; the script no longer depends on Node's `--test-name-pattern`, so a missing file, load failure, or assertion failure all fail the verification command and cannot produce a zero-match false green.

Three things should be checked: without broker credentials, usable CUA tools are zero or return an explicit unavailable; valid Host-injected credentials preserve the official server configuration; tokens in user-handwritten plugin configuration are never accepted.

The command first runs the plugin launcher's own tests, then builds CLI dependencies and runs the official `__pixcode-plugin-host` authority credential tests. The latter verify that the Host-injected canonical product/broker/socket configuration is preserved and reject user-authored env or argv overriding broker credentials; it does not accept a user token as a credential source.

When running generic broker unit tests on Windows, live server/client cases must connect to a per-case unique `\\.\pipe\pixcode-cua-test-<random>` and must not hand a `b.sock` under a temporary directory to Node `net.listen()`. Authentication, protocol, dispatch, timeout, and shutdown timing should still execute over a real named pipe; assertions depending on POSIX file nodes such as `0600/0700`, symlinks, stale Unix sockets, and unlink execute only on macOS/Linux. The corresponding boundary is:

```text
win32 ──> \\.\pipe\pixcode-cua-test-<random> ──> live transport / protocol tests
posix ──> <private tmpdir>/broker.sock       ──> live transport + fs security tests
```

## Logs, Security, and Limits

During development, trace session/Helper lifecycles preferentially from PixCode service logs and `~/.pixcode/cli/log`, `~/.pixcode/cli/debug`, and `~/.pixcode/cli/rollout`; Helper stderr is for local diagnostics only. Before copying or submitting logs, broker tokens, random pipe paths, and other connection credentials must be checked and removed.

Windows locked screens, Session 0, or non-interactive user desktops must fail closed; the Helper cannot inject input and cannot disguise a non-interactive state as usable. Windows pointer operations require the target `app_ref` PID to still be the sole foreground app at the dispatch instant; negative-coordinate secondary screens use virtual desktop mapping; `left_mouse_up` serves only as cleanup for an already-pressed mouse button and may release after focus changes. The Windows native text clipboard uses `CF_UNICODETEXT` with an N-API async worker and reports `clipboard=true` only when both the interactive-desktop precheck and the read/write dual exports hold; it uses no PowerShell, external commands, or Electron fallback. Windows screenshots use WGC with an N-API async worker: displays are captured by selected bounds, and windows are rechecked twice, before and after, by HWND/PID/full executable/bounds; minimized, locked screen, target change, and higher integrity levels all fixed-fail closed. The current PNG is 8-bit BGRA SDR, retains the system default capture border, and does not promise HDR/color-management fidelity. Further UIA worker isolation is not yet complete; blank pixels or other fallbacks must not masquerade as success.

### Windows Launcher and GUI Process Identity

Before `open_application` launches, one UIA application PID/identity snapshot must be collected asynchronously. If the launcher PID can be reliably resolved by UIA, it should always be preferred; only Windows may rebind a windowless launcher to a GUI child, and the child must simultaneously satisfy: absent from the pre-launch snapshot, non-empty canonical executable identity, exact equality with the identity resolved from the launcher, currently still exposed by UIA, and a unique candidate. Old processes, name/basename-only matches, same names at different paths, or multiple new candidates must all fail closed; guessing via `active` or the first enumeration item is forbidden.

Win11's `notepad.exe` is an App Execution Alias; command text or basename cannot be assumed to be process identity. The current implementation queries the process's full executable path through native `processExecutablePath(pid)` immediately after `spawn` returns a PID; real-device returns are the real `...\Notepad\Notepad.exe` inside WindowsApps. Cross-PID rebinding may use only that full path, with no fallback to alias text, name, or basename. UIA registration can lag spawn by about 2 seconds on real devices, so the resolver uses a bounded `30×100ms` wait; extending the budget cannot relax the snapshot, full-path, live revalidation, or uniqueness conditions. Non-Windows platforms keep the original bundle/name resolution semantics and do not enter launcher→GUI child rebinding.

A Windows direct preferred/launcher PID is also not trustworthy stable identity on its own. Before accepting `applicationInfo(preferredPid)`, the resolver must normalize its live `bundle_id` to a full executable path and compare it exactly against the canonical full executable path read immediately after launch; on mismatch that PID must not be returned, and the search continues for the unique new GUI candidate satisfying all constraints in the previous paragraph, failing closed if no safe candidate exists. When the canonical lookup is missing, throws, or returns a non-absolute path, the preferred PID must not be treated as evidence of this launch's success even if UIA can already see it directly. This rule prevents PID reuse and the TOCTOU of "process identity changes after reading launcher identity but before UIA accepts"; non-Windows direct PIDs keep their original behavior.

When Windows `axSource` / UIA is missing, the backend must reject `open_application` before spawn, and the resolver must defensively return `null`, never a `launchHint`; non-Windows keeps the existing no-`axSource` fallback.

Windows packaged apps cannot use the executable-path rebind above. An app like Calculator is hosted by `ApplicationFrameHost.exe`, whose host executable is neither an AUMID nor proof of a specific app identity. Packaged apps must receive the exact AUMID via `bundle_id`, activate through native `IApplicationActivationManager`, then resolve a unique PID exactly from the visible top-level HWND's `PKEY_AppUserModel_ID`; zero or multiple PID candidates both fail closed. Later `get_app_state` and actions prefer the PID returned by `open_application`. Ordinary Win32 apps continue to pass an explicit executable name (e.g. `notepad.exe`) with the full-path validation rules unchanged; guessing from localized titles, basenames, active state, or the first enumeration item is forbidden.

Official CUA provider-visible tool names remain only `mcp__computer-use__*`. The Agent accepts the model-occasionally-generated `mcp__computer_use__*` one-way runtime alias only for official servers that have passed Host authority validation, restoring the canonical name before permission, hook, event, history, and MCP dispatch. Third-party MCP servers do not receive that alias, and global hyphen/underscore normalization is forbidden.

## Real-Device Acceptance Record (2026-07-29)

This round, on Windows 11 10.0.26200 x64, interactive Session 1, Node 24.18.0 (ABI 137), and pnpm 10.33.2, started from the source desktop and verified the official `computer-use@pixcode-plugins-official` chain. Acceptance was limited to the local desktop continuous chain; SSH, WSL, Docker, remote workspaces, and phone `/remote` were neither started nor attached, and Phase 1 requested no screenshots throughout.

Real-device testing first exposed two Windows launch-identity defects: the default runner's `windowsHide: true` made the modern Notepad process succeed while its first GUI window started hidden; modern Notepad also hands the launcher PID returned by `spawn` to another child PID holding the visible window. The final fix makes the runner explicitly show the GUI and completes Windows-only rebinding with "pre-launch PID snapshot + launcher full executable path + post-launch new PID + `applicationInfo` live revalidation + unique candidate". Old active same-name windows, same basenames at different paths, multiple candidates, and name-only identity are all locked to fail closed by RED tests.

The retained official-plugin live smoke results are:

- After the Managed Host injected socket/token/authority, `__pixcode-plugin-host` successfully initialized the `pixcode-cua` MCP and listed 30 tools;
- `list_apps`, shell-less `open_application(notepad.exe)`, and screenshot-less UIA `get_app_state` succeeded;
- The editor was clicked by element target, `type` wrote `PixCode Windows CUA Phase 1`, and a refreshed UIA state verified it exactly;
- After `Ctrl+A` succeeded, only a read-only re-observation was made without replaying the action; a replacement `type` wrote `PixCode Windows CUA Phase 1 Replacement`, again verified exactly by refreshed UIA state;
- Log scanning found no token or full pipe; Helper lifecycle events were low-frequency `info`/`warn`, without taking macOS Helper.app/TCC, SSH, WSL, or Docker paths.

The recovery smoke of the same real `WindowsCuaHelperHost` also passed: the generation 1 child was terminated after exact PID/parent/executable/entry validation and the old pipe refused connections; the same Host then produced generation 2 with pipe and token both rotated while `pluginAuthority` stayed exactly the same; after the final `stop()`, the child exited. After the source PixCode closed, main, Host, Helper, and the official plugin-host had no orphans, and the pre-close pipe refused connections after closing.

The provider-driven task remains incomplete: the first bounded retry after waiting out the backoff window was still rate-limited; after backing off about 45 more minutes, a new task `sess_049c964a-c225-4e7f-8147-dcdd53a24c4f` was started from the current source desktop and sent exactly one complete Notepad instruction. The corresponding model I/O contains the official `mcp__computer-use__*` tool surface, but `tool_use=0` and `tool_result=0`; after the model had "worked for 1 second" it still returned `The service is currently rate limited. Please retry later.` before the first tool call. There was no second send, Notepad did not start, and no capture/replay can substitute. The source app then waited for Host cleanup through the normal app-quit chain and exited, with no Helper, plugin-host, watcher, or Notepad orphans from this round. The direct official-plugin smoke must therefore not be passed off as model-task success; the status remains `BLOCKED/NEEDS_CONTEXT`.

After completing Windows CUA unit-test portability governance and backing off again, a new task `sess_70f5f0a4-f1de-4bda-9840-e9693cb6e3da` was created on the source desktop, again sending exactly one complete Notepad instruction. That task's sole `main_turn` model I/O was rate-limited after 941ms; the request had 48 tools injected, 30 of them official `mcp__computer-use__*` tools, but the response was still `tool_use=0`, `tool_result=0`. The UI showed "worked for 2 seconds" and returned the same rate-limit text. The session title generator separately made 6 internal, tool-less rate-limit retries; they were not user-instruction resends and did not enter CUA. Notepad did not start and no write action was dispatched. On exit, this process's close-to-tray was first disabled through a non-persistent main-process setting, then the formal `before-quit -> Host dispose -> agent/plugin/Helper cleanup` ran; finally the source Electron, Windows Helper, source CUA plugin-host, app-server, watcher, ports 5174/9229, and Notepad had no leftovers, and the user's persisted close-to-tray remained `true`. This round still cannot complete provider-driven Notepad acceptance; the status remains `BLOCKED/NEEDS_CONTEXT`, and it must not be sent again automatically.

In the earlier Task 8 gate, pixcode-cua's typecheck, lint, build, and full test all exited 0; the full run then was 107 passed / 6 skipped files and 1952 passed / 67 skipped / 18 todo tests. After two review-strengthening rounds, C1 focused was 2 files / 24 tests and C2 delivery-state focused was 4 files / 116 tests, both exit 0. `pnpm test:unit:affected` ran at the then HEAD and in an isolated clean worktree at exact `bb8798db1c` under the same Windows / Node / pnpm / lockfile environment: base was 29 failed files / 100 failed tests / 1 unhandled, and HEAD this time was 31 / 102 / 1. Set differencing showed all 29/100 baseline failures still present at HEAD; the HEAD-only ones were a 30-second `animatedSidePanePanelLayout` timeout and a 15-second `workspaceShellRemoteMobileLayout` timeout, neither on the Task 8 code path, and an independent review had previously obtained 29/100 at the same HEAD, making them full-suite-load-related unstable timeouts. That comparison found no C1/C2 regression, but the brief's exit-0 gate cannot be self-changed into a pass; an explicit waiver from the gate owner or independent governance of the Windows full baseline is still needed.

Windows unit-test baseline governance continued afterward: generic broker/auth/Node Helper live tests switched to per-case unique named pipes, and macOS `.app`, LaunchServices, codesign, `/usr/bin/unzip`, and POSIX mode/symlink assertions were precisely classified by platform. After independent review, broker round-trip/lifecycle, installer injection state machines, Helper PID evidence, and owner/reaper pure decision logic were restored as Windows-must-run; `pnpm exec vitest run packages/services/test/cua` is now 38 files passed, 788 tests passed, 35 platform skips, 2 todo, exit 0. All authentication, NDJSON, dispatch, timeout, graceful-stop, and Node Helper lifecycles still run over real Windows named pipes. Running `pnpm test:unit:affected` again dropped it from 31 files / 102 tests / 1 unhandled to 17 files / 17 tests / 0 unhandled, with 936 files / 8017 tests passed; the remaining failures are all outside CUA files, the gate remains exit 1, and no whole-repository pass is claimed.

This round also completed the Windows native text clipboard chain: the TypeScript adapter reports capability only when the interactive-desktop precheck passes and the native addon has both async read and write exports, and the broker waits for Promise completion; the native layer uses `CF_UNICODETEXT`, an independent 250ms mutex budget, bounded `8×10ms` `OpenClipboard` retries, and an 8 Mi UTF-16 code-unit limit. No PowerShell, external commands, or Electron fallback were introduced, and SSH, WSL, Docker, remote workspaces, and phone `/remote` were unchanged.

The first clipboard live smoke on 2026-07-29 cannot be recorded as passing: the Helper was normally ready and `broker_info.capabilities.clipboard=true`, but before reading the original text `OpenClipboard(NULL)` already returned access denied; the foreground app in the same environment was `LockApp`. The script wrote no marker, changed no clipboard, and exited its own Helper cleanly. Twenty read-only diagnostics all returned `unavailable`, and Win32 read-only diagnostics likewise confirmed `OpenClipboard` access denial; the interactive-desktop gate was therefore not relaxed and no fallback added. Re-verified afterward on an unlocked ordinary interactive desktop, the pointer live smoke passed completely and restored the cursor, the clipboard live smoke wrote/read back a random Unicode marker and then restored the original text exactly, and Helpers all exited 0. The pre-run read-only format check was `formatCount=2`, `textOnly=true`; this evidence proves only the text-clipboard loop and does not extrapolate to image or file formats.

In the latest gate after clipboard implementation, pixcode-cua's native rebuild, typecheck, lint, build, and full test all exited 0; clipboard-related focused was 8 files / 139 tests, and the full run was 115 passed / 6 skipped files with 2016 passed / 67 skipped / 18 todo tests. The PixCode source Helper real-child integration was 1 file / 2 tests, CUA service regression was 38 files / 788 passed / 35 skipped / 2 todo, the official plugin build and credential boundary were 6 tests, and main-repository typecheck/lint both exited 0. The latest `pnpm test:unit:affected` remains exit 1: 13 files / 17 tests failed, 940 files / 8135 tests passed, and none of the 17 failures is in a CUA test file; failures are distributed across existing UI timeout/source-text assertions, bot locks, Git/CI, and desktop-environment areas. The CUA focused gate therefore passes, but no whole-repository unit-test pass is claimed.

The same day also completed the WGC visual loop: the native addon gained display/window async capture ABIs, broker `screenshot` retains the selected secondary-screen origin, `capture_app` binds the validated window PNG/bounds to the UIA snapshot, and `state_image` projects by those bounds. The controlled WPF fixture genuinely created an HWND, wrote the PID/HWND/bounds handshake, responded to the private close signal, and exited 0; the visual smoke's default gate and simulated locked-screen gate both proved exit before subprocess creation. Early loading once showed Smart App Control / Code Integrity 3077/3033, but after cleaning and rebuilding the native addon the source binary loaded successfully on the same machine with `isScreenCaptureSupported=true`. The complete WGC live smoke then passed: selected display PNG/bounds, before/after pixel equivalence of a completely occluded window, `capture_app`, official MCP `get_app_state` → `state_image` event click, fixed minimized failure, and clean exit of the Helper and both fixtures. This proves the current source development loop runs; Trusted Root Program CA signing, installers, and product release remain later closures and cannot be inferred as solved distribution from a source pass.

The same round's canonical tool-surface live smoke was also all green: the 30 tools registered by the official server match the manifest exactly, all 28 non-clipboard tools made real MCP calls, and the two clipboard items are covered by the companion smoke above. Real-device testing found and fixed two design defects in the process: the PID branch once sent a window title to the launcher by mistake, causing a second launch; Windows `*_to_app` keyboard handlers once returned unavailable for lack of macOS per-pid primitives before validating the foreground PID. Now a PID only resolves/activates an existing process under double confirmation; Windows keyboard converts to global `SendInput` only after UIA proves `app_ref.pid` is the sole foreground app. The final observation/display/pointer/keyboard/semantic/focus/runtime groups were all true, the cursor was restored, and the Helper/WPF fixtures all exited 0. This change still has not entered SSH, WSL, Docker, remote workspaces, phone `/remote`, installers, or the release closure.

At final closeout, the WGC smoke was all green three consecutive times after fixes. Two Windows PowerShell 5.1 compatibility problems in the acceptance fixture itself were found along the way: Dispatcher delegates under StrictMode cannot rely on local HWND/window/timer closures; UTF-8 without BOM + LF Chinese comments can be misread by 5.1 under the ANSI code page, swallowing newlines and merging the next statement into the comment. The fixture now explicitly uses script-scope live HWND/window/timer; both WPF fixtures retain UTF-8 BOM regression assertions. The minimize signal is confirmed only after `IsIconic(HWND)` is true and can no longer substitute "signal consumed" for Win32 state facts.

The latest source gate is: pixcode-cua Windows focused 16 files / 158 tests, full run 122 passed / 6 skipped files with 2105 passed / 67 skipped / 18 todo tests, native rebuild, build, typecheck, and lint all exit 0; the screen, pointer, clipboard, and 30-tool surface real-device smokes all exit 0, clipboard text and cursor both restored, with no Helper/fixture orphans. PixCode focused integration is 4 files / 175 passed / 1 skipped, `pnpm --filter @pixcode/pixcode-cua-plugin test` totals 6 tests, and main-repository typecheck/lint both exit 0. Running the plugin's bare `node --test` is not a valid gate because it lacks the package `build` prerequisite; the package test command above must be used.

The latest `pnpm test:unit:affected` remains exit 1: 13 failed files / 20 failed tests, 940 passed files / 8132 passed tests / 104 skipped / 2 todo. Failures are distributed across existing agent timing, UI timeouts, bot locks, Git/CI, and desktop text assertions, with no CUA source or CUA test files. Windows local source CUA functionality and 30-tool runtime evidence are therefore closed out, but that conclusion cannot be extrapolated to formal signing, installers, HDR/color management, whether the provider actually chooses to call tools, or the whole-repository non-CUA baseline.

## Clean Shutdown

After closing the desktop app or stopping the development process, the Host first stops accepting new work, then sends Helper shutdown, closes the named pipe, and waits for the child to exit. Task Manager can confirm no leftover `windows-helper.js` Node/Electron child remains; if one still exists, retain sanitized logs and stop using that broker until the cause is fixed.
