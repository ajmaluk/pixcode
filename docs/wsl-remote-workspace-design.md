# WSL Remote Workspace Support Design

## Background

PixCode currently supports SSH and Docker remote connections. This document records the implementation design for WSL (Windows Subsystem for Linux) support.

## Implementation Status

### ✅Completed

- [x] `WSLBackend` class (`packages/server/src/remote/wsl-backend.ts`)
- [x] `WSLDetect` utility (`packages/server/src/remote/wsl-detect.ts`)
- [x] `createRemoteBackend` factory supports wsl (`packages/server/src/remote/create-backend.ts`)
- [x] UI layer KindStep adds WSL option
- [x] UI layer SettingsStep supports WSL form
- [x] UI layer ConnectingStep supports WSL
- [x] Internationalization copy (en-US / zh-CN)
- [x] Feedback module supports WSL connection failures

## SSH vs WSL Core Differences

| Dimension         | SSH                                | WSL                                              |
| ----------------- | ---------------------------------- | ------------------------------------------------ |
| Connection method | TCP network protocol, ssh2 library | Local subprocess, wsl.exe                        |
| Authentication    | Password/private key/SSH Agent     | Windows user identity (no authentication needed) |
| File system       | SFTP / exec pipe                   | Windows path mapping `\\wsl$\Distro`             |
| Deployment path   | Remote `~/.pixcode/server`         | WSL path `/home/user/.pixcode/server`            |

## Current Release Lifecycle

WSL uses a window-scoped pooled Remote Host: logical workspace
sessions in the same window with the same normalized distro/user share one Host, one `wsl.exe` server launcher, and one `pixcode-server`. Each session still retains an independent
`remoteSessionId`, attachment, and `workspaceKey`. Minimizing, hiding to tray, renderer reload, and mobile `/remote`
attachment disconnect do not directly destroy the Host.

```text
Single workspace last reference closes
  -> Host releases preparation/Agent runtime by workspace generation
  -> With running tasks, defer to terminal
  -> Same workspace quickly reopened waits for acquire ACK first, then attaches RPC port

Last Host owner closes
  -> Retain 60-second idle TTL, during which the same Host/server can be reused

Real window close / app quit / update install
  -> RemoteSessionManager snapshots and deduplicates Remote Hosts
  -> Main sends Host Dispose and waits for Host exit
  -> Host releases services in stages
  -> RemoteConnection synchronously stdin.end(), waits for remote stdio close
  -> WSLBackend waits for wsl.exe subprocesses it created to exit
  -> After grace timeout, kill only the child recorded by that backend
```

The release process must not call `wsl --terminate` or `wsl --shutdown`. A WSL distro may still show Running; this is distribution-level
runtime state and does not mean PixCode's Host, `wsl.exe`, or remote `pixcode-server` is still held. Any fallback may only act on
subprocesses explicitly spawned by the current backend, and must not scan by process name or terminate the user's other tasks in the same distro.

Main's Remote Host set includes WSL/SSH shared Hosts, Docker/Server dedicated Hosts, and Bot remote runtimes.
App exit and update install use the same idempotent wait barrier; after the barrier starts, creating new Remote Hosts is rejected to avoid new processes falling outside the snapshot.

## Design: Composition Pattern + Unified Interface

### Core Idea

Reuse the `IRemoteBackend` interface (`packages/server/src/remote/backend.ts`), create a `WSLBackend` implementation class, and replace ssh2 with `wsl.exe` subprocesses.

### Directory Structure

```
packages/server/src/remote/
├── ssh-backend.ts          # Existing SSH implementation
├── wsl-backend.ts          # New WSL implementation
├── backend.ts              # IRemoteBackend interface
├── connect.ts              # Connection flow orchestration (needs modification)
└── detectEnv.ts            # Environment detection (reusable)
```

### WSLBackend Implementation

```typescript
// packages/server/src/remote/wsl-backend.ts
import { spawn, execSync } from "node:child_process";
import { createReadStream } from "node:fs";
import { Emitter } from "@pixcode/rpc";
import type {
  IRemoteBackend,
  RemoteEnvironment,
  StdioStream,
} from "@pixcode/server/remote/backend.js";

export interface WSLBackendOptions {
  distribution?: string; // WSL distribution name, e.g. "Ubuntu"
}

export class WSLBackend implements IRemoteBackend {
  private readonly distro: string;
  private disposed = false;
  private readonly disconnectEmitter = new Emitter<RemoteDisconnectEvent>();
  readonly onDidDisconnect = this.disconnectEmitter.event;

  constructor(options: WSLBackendOptions = {}) {
    this.distro = options.distribution || "Ubuntu";
  }

  // 1. Detect environment: directly execute wsl commands
  async detect(): Promise<RemoteEnvironment> {
    const platform = await this.execSimple("uname -s").catch(() => "Linux");
    const arch = await this.execSimple("uname -m").catch(() => "x86_64");
    return { platform, arch };
  }

  // 2. Upload file: Windows -> WSL path
  async upload(localPath: string, remotePath: string): Promise<void> {
    const wslDest = this.toWSLPath(remotePath);
    // Use wsl.exe cp or exec cat
    await this.execSimple(`mkdir -p "$(dirname '${wslDest}')" && cat > '${wslDest}'`);
  }

  // 3. Execute command: wsl.exe --exec
  //    Must use --exec rather than `--`: without --exec, wsl.exe hands the raw command line as a whole to the user's default shell `-c`,
  //    and double quotes added by Node let the outer shell expand `"$var"` first, so local variables become empty strings before reaching bash -lc
  //    (root cause of the 2026-09-14 WSL connection false report of "remote missing tar"). --exec parses via CommandLineToArgvW then directly execs.
  async exec(command: string): Promise<StdioStream> {
    const proc = spawn(
      "wsl.exe",
      ["--distribution", this.distro, "--exec", "bash", "-c", command],
      {
        stdio: ["pipe", "pipe", "pipe"],
      },
    );

    return {
      stdin: proc.stdin!,
      stdout: proc.stdout!,
      stderr: proc.stderr!,
      onClose: (callback: (code: number) => void) => {
        proc.on("close", (code) => callback(code ?? 0));
      },
    };
  }

  // 4. Check file existence
  async exists(remotePath: string): Promise<boolean> {
    const wslPath = this.toWSLPath(remotePath);
    const result = await this.execSimple(`test -f "${wslPath}" && echo OK`);
    return result.trim() === "OK";
  }

  // 5. Read file
  async readFile(remotePath: string): Promise<string> {
    const wslPath = this.toWSLPath(remotePath);
    return this.execSimple(`cat "${wslPath}"`);
  }

  // Utility method: Windows path -> WSL path
  private toWSLPath(path: string): string {
    // ~ expands to /home/user/
    if (path.startsWith("~")) {
      return path.replace("~", this.getHomeDir());
    }
    return path;
  }

  private getHomeDir(): string {
    try {
      return execSync(`wsl.exe --distribution ${this.distro} --exec bash -c "printf %s \\$HOME"`, {
        encoding: "utf-8",
      }).trim();
    } catch {
      return "/home/user";
    }
  }

  dispose(): void {
    this.disposed = true;
    this.disconnectEmitter.dispose();
  }
}
```

### Connection Flow Modification

```typescript
// packages/server/src/remote/connect.ts
import { SSHBackend } from "./ssh-backend.js";
import { WSLBackend } from "./wsl-backend.js";
import type { IRemoteBackend } from "./backend.js";

export type RemoteBackendType = "ssh" | "wsl";

export interface RemoteConnectOptions {
  type: RemoteBackendType;
  // SSH options
  host?: string;
  port?: number;
  username?: string;
  // WSL options
  distribution?: string;
  // Common options
  privateKeyPath?: string;
  password?: string;
}

export function createRemoteBackend(options: RemoteConnectOptions): IRemoteBackend {
  switch (options.type) {
    case "wsl":
      return new WSLBackend({ distribution: options.distribution });
    case "ssh":
    default:
      return new SSHBackend({
        host: options.host!,
        port: options.port,
        username: options.username!,
        privateKeyPath: options.privateKeyPath,
        password: options.password,
      });
  }
}
```

## Key Implementation Details

### 1. WSL Path Conversion

WSL has two access methods:

- WSL internal path: `/home/user/.pixcode`
- Windows accessing WSL: `\\wsl$\Ubuntu\home\user\.pixcode`

But to maintain consistency with SSH, using WSL internal paths is recommended.

### 2. File Upload Optimization

SSH currently uses SFTP + exec fallback; WSL can:

- Small files: `wsl.exe --exec cat` + stdin pipe
- Large files: consider `wsl.exe cp` or directly writing `\\wsl$\Distro` paths

### 3. Deploying pixcode-server

Exactly the same as SSH:

```bash
# SSH
ssh user@host "PIXCODE_SERVER_RUNTIME_ROOT=~/.pixcode/server ~/.pixcode/server/node ..."

# WSL
wsl.exe --exec bash -c "PIXCODE_SERVER_RUNTIME_ROOT=~/.pixcode/server ~/.pixcode/server/node ..."
```

### 4. Detecting Available WSL Distributions

```typescript
export async function listWSLDistributions(): Promise<string[]> {
  const output = execSync("wsl.exe --list --quiet", { encoding: "utf-8" });
  return output
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}
```

## UI Layer Changes

The connection dialog needs:

1. Add connection type selection: SSH / WSL
2. SSH mode: show host, port, username, authentication method
3. WSL mode: show distribution selection (default reads available list)

## Risks and Notes

1. **WSL version**: Requires WSL2 (supports `wsl.exe --exec`)
2. **Path separators**: Windows uses `\`, WSL uses `/`
3. **Permissions**: WSL runs as the current Windows user, no extra authentication needed
4. **Performance**: WSL communication is faster than SSH (local process vs TCP)
5. **Platform limitation**: Only available on Windows desktop

## Implementation Order

1. ✅ Define `IRemoteBackend` interface (already exists)
2. 📝 Implement `WSLBackend` class
3. 📝 Modify `connect.ts` to support creating WSL backend
4. 📝 UI layer adds WSL connection option
5. 📝 Test deployment flow
