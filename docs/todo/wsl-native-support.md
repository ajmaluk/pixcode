# Native WSL Support to the realization plan

> Status (2026-07-15): Implemented and harmonized Remote The Target structure is absorbed, and this paper is retained as a historical plan. Current facts `docs/architecture/remote-target-abstraction.md`, `packages/server/src/remote/wsl-backend.ts` and harmonize remote connection UI as applicable; Independently below `InitWSL` / `WSLDialog` The programme did not become the current interface.

## Overview

Support natives on Windows WSL Connect, pass. `wsl.exe` Start direct, host process, no go. SSH Network protocol. Reuse Existing `IRemoteBackend` Abstract, replace only the transfer layer.

## Core thinking

Existing SSH Remote architecture:

```
Main → spawnHostProcess(InitRemote) → Host Process → SSHBackend → remote server
```

WSL Structure:

```
Main → spawnHostProcess(InitWSL) → Host Process → WSLBackend → wsl.exe → WSL internal server
```

The difference is achieved only in the backend: SSH Go to Network + SFTP, WSL Come on. `child_process.spawn("wsl.exe", ...)` + Direct access to file systems`\\wsl$\`).

---

## Step 1: WSLBackend Achieved

** Documents**: `packages/server/src/remote/wsl-backend.ts`

Achieved `IRemoteBackend` Interface, use `wsl.exe` Alternative SSH:

```typescript
interface WSLBackendOptions {
  distro?: string; // Use WSL by default. Default distro
}
```

### Methodological implementation strategies

| Methodology             | SSH Achieved             | WSL Achieved                                                                                    |
| ----------------------- | ------------------------ | ----------------------------------------------------------------------------------------------- |
| `detect()`              | `ssh exec "uname -s/-m"` | `wsl.exe -d <distro> -- uname -s/-m`                                                            |
| `upload(local, remote)` | SFTP Upload              | `fs.copyFile(local, wslToWindowsPath(remote))`Pass. `\\wsl$\<distro>\` UNC Paths Direct Copying |
| `exec(cmd)`             | `ssh exec cmd`           | `child_process.spawn("wsl.exe", ["-d", distro, "--", "bash", "-c", cmd])`Return to stdio stream |
| `exists(path)`          | `ssh exec "test -f"`     | `wsl.exe -- test -f <path>` Or directly. `fs.access(wslToWindowsPath(path))`                    |
| `readFile(path)`        | `ssh exec "cat"`         | `fs.readFile(wslToWindowsPath(path))` or `wsl.exe -- cat <path>`                                |
| `dispose()`             | `client.end()`           | There's no need for special cleaning.                                                           |

### Path Conversion Tool

```typescript
// Linux path → Windows UNC path
// ~/.pixcode/server/node → \\wsl$\Ubuntu\home\user\.pixcode\server\node
function wslToWindowsPath(linuxPath: string, distro: string): string;
```

- `~` We need to pass first. `wsl.exe -d <distro> -- echo $HOME` Get actual home directory
- Use `\\wsl$\<distro>` or `\\wsl.localhost\<distro>` Prefix (Win11 recommended)

### Attention

- `upload()` Directly Node.js `fs.copyFile` Pass. UNC Path copy, than `wsl.exe -- cp` It's faster.
- `exec()` Returned `StdioStream` Packaging required `child_process.ChildProcess` It's... stdin/stdout/stderr
- `chmod +x` It still needs to be passed. `wsl.exe -- chmod +x` Execute (Windows fs does not support Unix permission slots)

---

## Step 2: WSL Test Tool

** Documents**: `packages/server/src/remote/wsl-detect.ts`

Provision WSL Available detection and distro list:

```typescript
// Check whether the current system is Windows and WSL is installed
async function isWSLAvailable(): Promise<boolean>;

// List installed WSL distros
interface WSLDistro {
  name: string; // e.g. "Ubuntu-22.04"
  isDefault: boolean;
  state: "Running" | "Stopped";
  version: 1 | 2; // WSL 1 or 2
}
async function listWSLDistros(): Promise<WSLDistro[]>;
```

### Means of implementation

- `isWSLAvailable()`: `process.platform === "win32"` + Try Implementation `wsl.exe --status`
- `listWSLDistros()`: Implementation `wsl.exe -l -v --all`, parsing table output
  - Note:`wsl.exe -l -v` The output is... UTF-16LE Encoding. Need to decode correctly.
  - Default distro used `*` Tags

### Attention

- WSL 1 Not supported `\\wsl$\` UNC Path access, need to mark and alert UI users to upgrade to WSL 2
- Non Windows Platform Direct Return `isWSLAvailable() = false`

---

## Step 3: Type definition and message protocol extension

### 3.1 Add WSLConnectOptions

** Documents**: `packages/shared/src/index.ts`

```typescript
export interface WSLConnectOptions {
  distro?: string; // If left blank, use the default distro
}
```

### 3.2 Add Zod Validation

** Documents**: `packages/shared/src/validation.ts`

```typescript
export const wslConnectOptionsSchema = z.object({
  distro: z.string().optional(),
});

export const hostInitWSLMessageSchema = z.object({
  type: z.literal("init-wsl"),
  wslOptions: wslConnectOptionsSchema,
  remoteAssets: remoteAssetDirsSchema,
});
```

Update `hostIncomingMessageSchema` Add `hostInitWSLMessageSchema`.

### 3.3 Extension HostMessesageTypes

** Documents**: `packages/shared/src/channels.ts`

```typescript
export const HostMessageTypes = {
  InitLocal: "init-local",
  InitRemote: "init-remote",
  InitWSL: "init-wsl", // New
  Dispose: "dispose",
  Broadcast: "broadcast",
} as const;
```

### 3.4 Add Platform Channel

```typescript
export const PlatformChannels = {
  ...
  ConnectRemote: "pixcode:connect-remote",
  ConnectWSL: "pixcode:connect-wsl", // New
  ListWSLDistros: "pixcode:list-wsl-distros", // New
  ...
};
```

Yes. `PlatformChannelMap`. Adds the corresponding type map.

---

## Step 4: Host Production Extension

** Documents**: `packages/desktop/src/host/index.ts`

In existing `InitLocal` / `InitRemote` Add by Branch `InitWSL` Branch:

```typescript
} else if (msg.type === HostMessageTypes.InitWSL) {
  logger.info(`initializing WSL connection, distro=${msg.wslOptions.distro ?? "default"}`);
  try {
    const connection = await setupWSLConnection(msg.wslOptions, msg.remoteAssets);
    // The logic of subsequent registration services is completely consistent with InitRemote
    // file/system/terminal/pixcode task/session → from WSL (remote)
    // setting/credential/broadcast → local
    ...
    parentPort.postMessage({ type: HostResponseTypes.Connected });
  } catch (err) {
    parentPort.postMessage({ type: HostResponseTypes.Error, error: String(err) });
  }
}
```

### setupWSLConnection

```typescript
async function setupWSLConnection(
  options: WSLConnectOptions,
  remoteAssets: RemoteAssetDirs,
): Promise<RemoteConnection> {
  const { WSLBackend } = await import("@pixcode/server/remote");
  const backend = new WSLBackend(options);
  return connectRemote(backend, remoteAssets);
  // connectRemote() is completely reusable - it only relies on the IRemoteBackend interface
}
```

---

## Step 5: Main Access Extension

** Documents**: `packages/desktop/src/main/index.ts`

### 5.1 Add createWSLWindow Functions

References `createRemoteWindow`, create `createWSLWindow`:

```typescript
async function createWSLWindow(options: WSLConnectOptions) {
  //Same structure as createRemoteWindow
  // the difference:
  // 1. Window title: `PixCode - WSL (${options.distro ?? "default"})`
  // 2. Send InitWSL message instead of InitRemote
  // 3. The parsing logic of remoteAssets is the same
}
```

### 5.2 Registration IPC handler

```typescript
ipcMain.handle(PlatformChannels.ConnectWSL, async (_event, rawOptions) => {
  const parsed = wslConnectOptionsSchema.safeParse(rawOptions);
  if (!parsed.success) return { success: false, error: formatZodError(parsed.error) };
  try {
    await createWSLWindow(parsed.data);
    return { success: true };
  } catch (err) {
    return { success: false, error: String(err) };
  }
});

ipcMain.handle(PlatformChannels.ListWSLDistros, async () => {
  const { listWSLDistros } = await import("@pixcode/server/remote");
  return listWSLDistros();
});
```

---

## Step 6: Preload Bridge Extension

** Documents**: `packages/desktop/src/preload/index.ts`

Yes. `window.pixcode` \_Other Organiser

```typescript
connectWSL: (options: WSLConnectOptions) =>
  ipcRenderer.invoke(PlatformChannels.ConnectWSL, options),
listWSLDistros: () =>
  ipcRenderer.invoke(PlatformChannels.ListWSLDistros),
```

---

## Step 7: Platform Service Interface Extension

** Documents**: `packages/shared/src/platform.ts`

Yes. `IPlatformService` Add the following:

```typescript
connectWSL(options: WSLConnectOptions): Promise<{ success: boolean; error?: string }>;
listWSLDistros(): Promise<WSLDistro[]>;
```

** Documents**: `packages/desktop/src/renderer/src/main.tsx`

Desktop Access `window.pixcode.connectWSL` / `window.pixcode.listWSLDistros`.

** Documents**: `web/src/main.tsx`

Web Make Return `{ success: false, error: "WSL not supported in web mode" }` and empty arrays.

---

## Step 8: UI —— WSL Connect Dialog

** Documents**: `packages/ui/src/WSLDialog.tsx`

It's much simpler than SSHDIAlog, just a distro selector:

### Interactive flow

1. \_Other Organiser WSL"Buttons
2. Dialog, open, call automatically `listWSLDistros()` Get Available Distro List
3. Show the distro list (radio or self), default selected distro
4. Click Connect after user selects distro
5. Call `connectWSL({ distro })` New window open

### Organisation

- Loating State: Detecting distro list
- Empty status: not installed WSL or no distro, hint for installation guidance
- Error status: Connection failed, displaying error information
- WSL 1 distro: Show but mark as unoptional, tooltip hint to upgrade to WSL 2

### Location of entry

and SSH Connection entry row:

- `ChatEmptyState` Add WSL Connection button
- `WorkspaceSidebar` Add WSL Connection Options
- Only `process.platform === "win32"` Show when (through) `systemInfo.platform` (judgement)

---

## Step 9: Internationalization

** Documents**: `packages/ui/src/i18n/` Next corresponding locale file

Add key:

```
wsl.trigger: "Connect to WSL" / "Connect to WSL"
wsl.title: "WSL Connection" / "WSL Connection"
wsl.description: "Select a WSL distribution to connect" / "Select a WSL distribution to connect"
wsl.distro: "Distribution" / "Distribution"
wsl.distro.default: "Default" / "Default"
wsl.connecting: "Connecting..." / "Connecting..."
wsl.success: "Connection successful" / "Connected"
wsl.noDistro: "No WSL distributions found" / "No WSL distributions found"
wsl.wsl1Warning: "WSL 1 is not supported, please upgrade to WSL 2" / "WSL 1 is not supported, please upgrade to WSL 2"
wsl.connect: "Connect" / "Connect"
wsl.cancel: "Cancel" / "Cancel"
```

---

## Step 10: Export and module registration

### 10.1 Server Package Export

** Documents**: `packages/server/src/remote/index.ts`

Add Export:

```typescript
export { WSLBackend } from "./wsl-backend.js";
export type { WSLBackendOptions } from "./wsl-backend.js";
export { isWSLAvailable, listWSLDistros } from "./wsl-detect.js";
export type { WSLDistro } from "./wsl-detect.js";
```

### 10.2 Shared Package Export

Ensure `WSLConnectOptions`,`WSLDistro`,`wslConnectOptionsSchema` correctly exported from the shared package.

---

## Recommendations for order of achievement

1. **Step 1 + Step 2** — WSLBackend + Test Tool (core, stand-alone)
2. **Step 3** - Type and message protocol (no running time effect)
3. **Step 4 + Step 5** — Host Access + Main Access
4. **Step 6 + Step 7** — Preload + Platform interface (access to renderer)
5. **Step 8 + Step 9** — UI + Internationalization (visible user portal)
6. **Step 10** — Export Cleanup

## Risk point

1. **`wsl.exe -l -v` Output code**: UTF-16LE And it's unstable. It's different. Windows versions may vary. They need a robust resolution.
2. **UNC Path compatibility**:`\\wsl$\` Some Windows 10 versions are not available and need to be tried simultaneously `\\wsl.localhost\`
3. **node-pty Pre-edited**: required preparation linux-x64 It's... node-pty Pre-compilation of documents for WSL(with SSH Use the same set when connecting remotely to Linux)
4. **WSL 1 vs WSL 2**: WSL 1 Without a complete Linux kernel, some functions may not be compatible, and it is recommended that only support WSL 2
5. **Windows Path Permission**: pass UNC The files that are copied by the path may lack execution permission.`chmod +x` It must be passed. `wsl.exe` Implementation
