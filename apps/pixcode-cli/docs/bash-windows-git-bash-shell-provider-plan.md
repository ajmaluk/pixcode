# Windows Shell Provider phased implementation plan

> **Requirements for the execution agent:** When implementing this plan, you must execute it step by step and use `superpowers:executing-plans`. All task steps are tracked using checkbox (`- [ ]`).

**Goal:**Phase 1 adds Git Bash automatic parsing for the `Bash` tool on Windows and reserves an external shell injection port; Phase 2 then connects the "Integrated Terminal Shell" setting item, the current local shell enumeration and UI joint debugging.

**Architecture:** Continue to use `Bash` as the provider-visible tool, and continue to use `ExecutionPort` as the only process boundary. Phase 1 only adds shell provider selection to the internal execution path of `command.shellProfile === "posix-bash"`, giving priority to using externally injected shell override, secondly automatically detecting Git Bash, and finally falling back to the existing `ComSpec` / `cmd.exe`. Phase 2 maps user selections to the shell override of Phase 1 through AppSettings and SettingsPage, without putting UI selection logic into the adapter.

**Tech stack:** TypeScript, Node.js `child_process.spawn`, `path.win32`, `path.posix`, Vitest adapter/core tests, existing `ExecutionPort` contract, PixCode AppSettings, SettingsPage.

---

## Stage Boundary

### Phase 1: Windows Bash shell resolve + external injection port

At this stage, do:

- Windows `Bash` tool automatically detects Git Bash.
- Keep `ComSpec ?? "cmd.exe"` fallback when Git Bash is not detected.
- Added internal shell override contract to allow external shells to be actively specified when constructing `ExecutionRequest`.
- override only takes effect in the Bash tool internal path of `shellProfile === "posix-bash"`.
- cwd capture changed from "select wrapper by platform" to "select wrapper by actual shell dialect".
- No new settings page, no enumeration of the current local shell, no UI joint debugging.

During this phase of acceptance, the execution link must be able to accept such external injections:

```ts
const request: ExecutionRequest = {
  command: {
    mode: "shell",
    command: "arr=(a b); printf '%s\\n' \"${arr[1]}\"",
    shellProfile: "posix-bash",
    shellOverride: {
      dialect: "git-bash",
      id: "git-bash:C:\\Program Files\\Git\\bin\\bash.exe",
      label: "Git Bash",
      path: "C:\\Program Files\\Git\\bin\\bash.exe",
      source: "user-config",
    },
  },
  cwd: "C:\\repo",
  captureCwdAfterSuccess: true,
};
```

### Phase 2: User configurable "Integrated Terminal Shell"

At this stage, do:

- Added the Windows only "Integrated Terminal Shell" drop-down in the settings panel.
- The first drop-down item is "Automatic selection".
- The remaining items in the drop-down are from the current natively aware shell options.
- After the user actively selects a shell, that selection becomes the highest priority for Bash shell resolve.
- When the user selects "auto-select" or has no settings, return to Phase 1's auto-detection of Git Bash, and then fallback to `cmd.exe`.
- Added shell enumeration service, setting persistence, UI, i18n, and joint debugging testing.

Not to be done at this stage:

- Don't treat WSL as a native Bash fallback.
- No new provider-visible `PowerShell` tool is added.
- Does not change the default behavior of generic `ExecutionPort` shell mode.

## Target behavior baseline

### Windows Git Bash resolver

Git Bash automatically parses the order:

1. Check `C:\Program Files\Git\bin\bash.exe`.
2. Check `C:\Program Files (x86)\Git\bin\bash.exe`.
3. Find `git` in PATH, and then reverse `..\..\bin\bash.exe` from the `git.exe` location.
4. If neither is found, return `null` and the caller will fallback.

Windows path and Git Bash path require bidirectional conversion:

- Windows path -> Git Bash path:
  - `C:\repo` or `C:/repo` -> `/c/repo`
  - UNC `\\server\share` -> `//server/share`
  - Replace backslashes with slashes in other cases
- Git Bash path -> Windows path:
  - `//server/share` -> `\\server\share`
  - `/cygdrive/c/repo` -> `C:\repo`
  - `/c/repo` -> `C:\repo`
  - Replace slashes with backslashes in other cases

The bash provider is not a bare shell path, but a provider shape:

- `type: "bash"`
- `shellPath`
- `detached: true`
- `buildExecCommand(command, options)`：
  - Generate POSIX shell wrapper
  - optional source shell snapshot
  - Disable `extglob` / zsh extended glob
  - Execute user commands via `eval <quoted command>`
  - Write `pwd -P` to cwd capture file
  - On Windows, convert the temp/cwd file path to the Git Bash path and then embed the shell script
- `getSpawnArgs(commandString)`:
  - Returns `["-c", "-l", commandString]` when there is no snapshot
  - Skip `-l` when there is a snapshot
- spawn env contains `SHELL=<shellPath>` and `GIT_EDITOR=true`

Windows does not set a startup threshold: when Git Bash is missing, it falls back to `cmd.exe` instead of letting the CLI fail to start or prompt for installation.

### Provider-visible boundary

- This feature should not change the provider-visible `Bash` tool name. Even though Windows internally uses Git Bash for execution, the model still sees the `Bash` tool.
- The shell provider only affects the executor and does not affect the tool exposure or tool description branches.
- If PixCode subsequently adds provider-visible `PowerShell` tool, the shell tool wording of the main prompt needs to be re-evaluated. This capability is not part of this program.

## Current PixCode status

Checked PixCode files:

- `apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts`
- `apps/pixcode-cli/packages/contracts/src/interfaces/execution.port.ts`
- `apps/pixcode-cli/packages/adapters/src/exec/index.ts`
- `apps/pixcode-cli/packages/adapters/src/exec/bash-shell-provider.ts`
- `apps/pixcode-cli/packages/adapters/src/exec/cwd-capture.ts`
- `apps/pixcode-cli/packages/adapters/src/exec/outputEncoding.ts`
- `apps/pixcode-cli/packages/core/src/tool/read-file-state.ts`
- `packages/shared/src/protocol.ts`
- `packages/shared/src/validationAppSettings.ts`
- `packages/services/src/system/system.ts`
- `packages/services/src/system/systemService.ts`
- `packages/ui/src/SettingsPage.tsx`
- `packages/ui/src/settingsPageHelpers.tsx`
- `apps/pixcode-cli/docs/design/v2/tool/04-bash.md`
- `apps/pixcode-cli/docs/bash-shell-provider.md`
- `apps/pixcode-cli/docs/bash-cwd-persistence-plan.md`

Current execution link:

1. `Bash` handler creates `ExecutionRequest`:
   - `command.mode = "shell"`
   - `command.shellProfile = "posix-bash"`
   - foreground command set `captureCwdAfterSuccess = true`
2. `NodeExecutionAdapter.spawnChild()`:
   - Build env via `buildExecutionEnv()`
   - Create cwd capture wrapper via `createCwdCapturePlan(request, platform)`
   - Resolve spawn shape through `resolveExecutionCommand(capturePlan.command, ...)`
   - Use `shell`, `cwd`, ​​`env`, stdio, timeout, output budget to execute child processes
3. `resolveExecutionCommand()` only calls `resolvePosixBashShell()` when `platform !== "win32"`.
4. Use `resolveShell()` in shell mode on Windows, which is `ComSpec ?? "cmd.exe"`.

Current Windows constraints:

- `docs/design/v2/tool/04-bash.md` is currently written to use `ComSpec` / `cmd.exe` for the Windows default shell mode, and must not default to secretly searching Git Bash. Phase 1 requires updating this contract: Git Bash automatic detection only allows the `shellProfile === "posix-bash"` internal path to take effect in the Bash tool.
- `cwd-capture.ts` currently selects wrapper by `platform`:
  - Windows: `cmd.exe` syntax, use `%ERRORLEVEL%` and `exit /b`
  - Non-Windows: POSIX syntax, use `$?` and `pwd -P`
- So if you enable Git Bash directly on Windows without refactoring cwd capture, the `cmd.exe` wrapper will be thrown into Bash for execution, and the foreground Bash command will be broken.

Existing reusability capabilities:

- `read-file-state.ts` can now normalize `/c/...` Git Bash drive alias under Windows.
- `outputEncoding.ts` has been added to the UTF-8 text environment for the child process and handles Windows output decoding.
- `buildExecutionEnv()` already handles env keys with Windows case-insensitive semantics.
- Background execution no longer performs cwd capture, so background mainly requires shell resolution and output path to remain stable.
- `AppSettings` already has terminal related fields: `terminalInheritSystemProfile`, `terminalFontFamily`. Phase 2's "Integrated Terminal Shell" should follow the AppSettings persistence path, but cannot reuse the font/profile fields.

## Target Contract

### Phase 1 resolver priority

Shell selection priority for Windows `Bash` tool:

1. If `ExecutionCommand.shellOverride` exists, `source === "user-config"`, path is still executable, and dialect is a Windows dialect supported by the adapter, use this override.
2. If there is no override, or the override has expired, Git Bash will be automatically detected:
   - `C:\Program Files\Git\bin\bash.exe`
   - `C:\Program Files (x86)\Git\bin\bash.exe`
   - `git.exe` in PATH reverses `..\..\bin\bash.exe`
3. When automatic detection fails, fallback to the current `ComSpec ?? "cmd.exe"` behavior.

Phase 1 does not add an environment variable for reading shell path:

- Shell explicit selection is only injected via the internal `shellOverride`
- Switch PowerShell without environment variables
- Windows users are not required to install Git Bash

### Phase 2 User Settings Contract

Setting items:

- UI Copywriting:`Integrated terminalShell`
- Display scope: Windows only; based on host `systemService.info().platform === "win32"`, not browser platform.
- default value:`automatic selection`
- After the user actively selects a shell: the highest priority is mapped to `shellOverride` of Phase 1.
- User recovery `automatic selection` After: Clear override,Walk Phase 1 Automatic detection Git Bash,Again fallback `cmd.exe`.

It is recommended to set the shape internally:

```ts
export type IntegratedTerminalShellSelection =
  | {
      mode: "auto";
    }
  | {
      mode: "shell";
      dialect: "cmd" | "git-bash";
      id: string;
      label: string;
      path: string;
    };
```

illustrate:

- Phase 2's native enumeration can discover more shells, but the first version only supports `cmd` and `git-bash` as Bash execution dialects.
- PowerShell does not integrate with the Bash tool in this plan. To support PowerShell, a provider-visible `PowerShell` tool or separate runtime semantics should be added.
- WSL does not support local Bash fallback in this plan. WSL should be designed as a remote/workspace adapter.

## Explicitly do not do it

- No new provider-visible `PowerShell` tool is added.
- No new Windows startup threshold is added (the absence of Git Bash/PowerShell does not prevent startup).
- Don't add WSL as default Bash provider.
- Do not run local Windows workspace through `wsl.exe`.
- Do not change generic `mode: "shell"` calls without `shellProfile`.
- `.cmd` / `.bat` / `.exe` resolution without changing argv-mode.
- Phase 1 does not add settings schema, UI, or shell enumeration service.
- Phase 2 does not change provider-visible Bash result content and Bash permission policy.

## WSL Decisions

WSL does not enter this round of implementation.

reason:

- Git Bash is a Windows process and basically shares a Windows file system view that can be placed inside an existing local `ExecutionPort`.
- WSL is another Linux runtime and filesystem boundary. `C:\repo`, `/mnt/c/repo`, `/home/user/repo`, `\\wsl$\...` all require clear workspace identity, filesystem adapter, artifact, background log, and Read/Edit path mapping semantics.
- If you use `wsl.exe -- bash -lc ...` as a shell fallback, provider-visible Bash may appear to succeed, but the command has actually slipped into another file system and process environment.

WSL follow-up suggestions:

- Design WSL as a remote/workspace adapter, referencing SSH/remote workspace boundaries, rather than as a native Windows `Bash` fallback.

## Shell dependency impact area

| Region | Current Dependencies | Phase 1 Impact | Phase 2 Impact | Planned Action |
| --- | --- | --- | --- | --- |
| Bash handler | Always set `shellProfile: "posix-bash"` | No need to read settings | Need to inject override from runtime/settings | Phase 2 Inject in handler dependency layer, do not let UI logic enter adapter |
| Execution contract | `shellProfile?: "posix-bash"` | Add internal `shellOverride` | AppSettings is mapped to `shellOverride` | Contract comments clearly indicate the internal purpose |
| Shell resolver | Only find bash/zsh on `platform !== "win32"` | Add Windows override/Git Bash/cmd fallback | Use user-selected priority | resolver returns shell dialect / spawn plan |
| Cwd capture | Select wrapper by `platform` | Change by shell dialect | Reuse the user's selection of cmd/git-bash | Add `ShellDialect` aware wrapper |
| Captured cwd readback | Directly use the file content as host path | Git Bash returns `/c/...` | Same as Phase 1 | `statSync` forwards to Windows path |
| Temp/cwd capture file path | Directly embed host path | Git Bash requires `/c/...` | Same as Phase 1 | Convert to Git Bash path before embedding shell |
| Spawn `cwd` | Node spawn uses request cwd | Git Bash can accept Windows cwd | Same as Phase 1 | Keep Windows host path |
| Env | Windows env key is case-independent | Git Bash adds `SHELL`, `GIT_EDITOR` | The same is added when the user selects Git Bash | Reuse existing env key processing |
| Output decoding | Windows may be code page | Git Bash is usually UTF-8 | Same as Phase 1 | Keep the existing decoder and add UTF-8 verification |
| Stdin | Close stdin after writing | Shell selection should not be affected | Same as Phase 1 | Supplement Windows real-world prompt case |
| Background Bash | Without cwd capture | The resolver should still take effect | The user's choice of shell should still take effect | Make up background shellProfile test |
| Output artifact | The result path is Windows host path | provider-visible file path should still be host path | Same as Phase 1 | Do not convert artifact/log path in result content |
| Read-state | Processed `/c/...` alias | Git Bash path occurrence probability increased | Same as Phase 1 | Reuse and cover as needed |
| Permission/parser | Bash parser assumes Bash-ish syntax | Bash syntax under Windows is more realistic | Same as Phase 1 | This plan does not change the permission policy |
| Hooks/config runner | generic shell or explicit hook shell | should not be affected by Bash shellProfile | settings should not affect hooks | `shellProfile` continues to be used internally by the Bash tool only |
| Settings/AppSettings | No shell selection field | No change | Add `integratedTerminalShell` | schema + settings service normalization |
| System service | Only `info()` | No change | Add shell enumeration method | Return candidates only on Windows |
| SettingsPage | Terminal profile/font | Do not change | Windows only drop-down | Use host platform to determine display |
| Web remote | Operate through host service | No change | Setting updates will still use the existing host service | No new independent agent runtime |

## File structure

### Phase 1 Documents

- Modified: `apps/pixcode-cli/docs/design/v2/tool/04-bash.md`
  - Updated Windows contract to allow `Bash` tool best-effort to use Git Bash.
  - Document that shell override is an internal execution injection port, not a provider-visible schema.
  - Keep "Git Bash not required" and "fallback to cmd.exe" guarantees.

- Modified: `apps/pixcode-cli/docs/bash-shell-provider.md`
  - Added note: Windows shell provider is covered by this phased plan.
  - Retain the historical semantics of the original macOS/Linux plan.

- Modified: `apps/pixcode-cli/packages/contracts/src/interfaces/execution.port.ts`
  - Added `ExecutionShellDialect` / `ExecutionShellOverride`.
  - Added `shellOverride?: ExecutionShellOverride` to shell command.
  - The comment states that it is only used by the Bash tool's internal execution path.

- Modified: `apps/pixcode-cli/packages/adapters/src/exec/bash-shell-provider.ts`
  - Added Windows Git Bash resolver.
  - Added Windows path <-> Git Bash path conversion helper.
  - Add shell provider metadata.

- Modified: `apps/pixcode-cli/packages/adapters/src/exec/cwd-capture.ts`
  - Add shell dialect aware cwd capture.
  - Preserve existing cmd wrapper and POSIX wrapper.
  - Convert cwd capture file path and readback path under Git Bash.

- Modified: `apps/pixcode-cli/packages/adapters/src/exec/index.ts`
  - Access shell provider metadata.
  - Pass shell dialect into cwd capture.
  - generic shell mode remains unchanged.

- Modification: `apps/pixcode-cli/packages/adapters/tests/exec.test.ts`
  - Added override priority, resolver, cwd capture, readback, fallback, background focus single test.

### Phase 2 Documents

- Modify: `packages/shared/src/protocol.ts`
  - Added `IntegratedTerminalShellSelection` and `AppSettings.integratedTerminalShell`.

- Modify: `packages/shared/src/validationAppSettings.ts`
  - Add settings schema / patch schema.
  - Normalized null values ​​are `{ mode: "auto" }` or `undefined`.

- Modify: `packages/services/src/setting/settingService.ts`
  - Normalized `integratedTerminalShell` patch.

- Modify: `packages/services/src/system/system.ts`
  - Added `listIntegratedTerminalShells(): Promise<IntegratedTerminalShellOption[]>`.

- Modify: `packages/services/src/system/systemService.ts`
  - Enumerate `cmd.exe` and Git Bash under Windows.
  - For non-Windows, an empty list is returned, or only candidates for subsequent support of the current platform are returned; the UI of this plan only consumes Windows.

- Modify: `packages/ui/src/SettingsPage.tsx`
  - Read and save `integratedTerminalShell`.
  - Pull system shell options.

- Modify: `packages/ui/src/settingsPageHelpers.tsx`
  - Render "Integrated Terminal Shell" dropdown under Windows only conditions.
  - The first item is "Automatic selection".

- Modification: `packages/ui/src/i18n/locales/zh-CN.ts`
  - Added Chinese copywriting.

- Modification: `packages/ui/src/i18n/locales/en-US.ts`
  - Added English copy.

- Modified: `apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts`
  - Shell override after reading Phase 2 mapping from runtime dependencies.
  - Pass in `command.shellOverride` when constructing `ExecutionRequest`.

- Modification: related tests
  - `packages/shared/test/pixcodeEndpoint.test.ts` or settings schema existing test file.
  - `packages/services/test/settingService.test.ts`.
  - `packages/services/test/systemService.test.ts`.
  - `packages/ui/test/settingsDataBaseDirControl.test.ts` or add settings shell row test.
  - `apps/pixcode-cli/packages/core/tests/bash-handler.test.ts`.

## Phase 1 implementation tasks

### Task 1: Update Bash Windows contract spec

**Files:**

- Modify: `apps/pixcode-cli/docs/design/v2/tool/04-bash.md`
- Modify: `apps/pixcode-cli/docs/bash-shell-provider.md`

- [ ] **Step 1: Update Windows contract copy**

Replace the current absolute "Don't secretly look up Git Bash" rule with this:

```markdown
- Windows `Bash` tool may best-effort use Git Bash when Git for Windows is already installed and detectable. Git Bash remains optional: if it cannot be resolved, `Bash` falls back to the existing `ComSpec` / `cmd.exe` shell path.
- Windows `Bash` tool may accept an internal shell override from PixCode runtime settings. A valid user-configured override has higher priority than automatic Git Bash detection.
- PixCode must not require Git Bash, MSYS2, Cygwin, or WSL to run the built-in `Bash` tool.
- Generic `ExecutionPort` shell mode on Windows continues to use `ComSpec` / `cmd.exe`; Git Bash auto-detection and shell override apply only to `command.shellProfile === "posix-bash"` created by the `Bash` tool.
```

- [ ] **Step 2: Record the missing processing of Git Bash**

Instructions for joining:

```markdown
PixCode does not add a Git Bash path environment variable or Windows startup gates. Missing Git Bash is a fallback condition, not a startup failure.
```

- [ ] **Step 3: Run document check**

run:

```bash
git diff --check -- apps/pixcode-cli/docs/design/v2/tool/04-bash.md apps/pixcode-cli/docs/bash-shell-provider.md
```

Expected: No whitespace error.

### Task 2: Add internal shell override contract

**Files:**

- Modify: `apps/pixcode-cli/packages/contracts/src/interfaces/execution.port.ts`
- Modify: `apps/pixcode-cli/packages/adapters/tests/exec.test.ts`

- [ ] **Step 1: Write the override priority failure test first**

New test:

```ts
it("uses a valid user-configured Windows Git Bash override before auto detection", () => {
  const resolved = resolveExecutionCommand(
    {
      mode: "shell",
      command: "printf 'ok\\n'",
      shellProfile: "posix-bash",
      shellOverride: {
        dialect: "git-bash",
        id: "git-bash:D:\\Tools\\Git\\bin\\bash.exe",
        label: "Git Bash",
        path: "D:\\Tools\\Git\\bin\\bash.exe",
        source: "user-config",
      },
    },
    {
      env: {
        COMSPEC: "C:\\Windows\\System32\\cmd.exe",
        PATH: "C:\\Windows\\System32",
      },
      exists: (path) =>
        path === "D:\\Tools\\Git\\bin\\bash.exe" ||
        path === "C:\\Program Files\\Git\\bin\\bash.exe",
      platform: "win32",
    },
  );

  expect(resolved).toMatchObject({
    args: ["-c", "-l", expect.any(String)],
    cwdDialect: "git-bash",
    file: "D:\\Tools\\Git\\bin\\bash.exe",
    shell: false,
  });
});

it("falls back to auto detection when the user-configured shell no longer exists", () => {
  const resolved = resolveExecutionCommand(
    {
      mode: "shell",
      command: "printf 'ok\\n'",
      shellProfile: "posix-bash",
      shellOverride: {
        dialect: "git-bash",
        id: "git-bash:D:\\Missing\\bash.exe",
        label: "Git Bash",
        path: "D:\\Missing\\bash.exe",
        source: "user-config",
      },
    },
    {
      env: {
        COMSPEC: "C:\\Windows\\System32\\cmd.exe",
        PATH: "C:\\Windows\\System32",
      },
      exists: (path) => path === "C:\\Program Files\\Git\\bin\\bash.exe",
      platform: "win32",
    },
  );

  expect(resolved).toMatchObject({
    cwdDialect: "git-bash",
    file: "C:\\Program Files\\Git\\bin\\bash.exe",
    shell: false,
  });
});
```

- [ ] **Step 2: Add type to contract**

Add: before `ExecutionCommand`:

```ts
export type ExecutionShellDialect = "cmd" | "posix" | "git-bash";

export interface ExecutionShellOverride {
  /**
   * Stable id from settings/UI. Adapter must not parse semantics from this field.
   */
  id?: string;
  /** Human-readable label for diagnostics only. */
  label?: string;
  /** Absolute shell executable path in host OS path syntax. */
  path: string;
  /** Shell syntax and cwd capture dialect used by this shell. */
  dialect: ExecutionShellDialect;
  /** Current supported source. Future callers may add internal test/runtime sources explicitly. */
  source: "user-config";
}
```

Add in shell command shape:

```ts
      /**
       * Internal shell override selected by PixCode runtime settings. This is only honored for
       * Bash tool commands with shellProfile === "posix-bash"; generic shell execution must ignore it.
       */
      shellOverride?: ExecutionShellOverride;
```

- [ ] **Step 3: Run contract typecheck**

run:

```bash
pnpm --filter @pixcode/contracts typecheck
```

Expectation: PASS. If the package does not have a separate typecheck script, run the latest package-level typecheck covering the contracts and specify the command in the verification record.

### Task 3: First fix the failed tests of Windows Git Bash resolver and path conversion

**Files:**

- Modify: `apps/pixcode-cli/packages/adapters/tests/exec.test.ts`

- [ ] **Step 1: Write resolver failed test**

New test:

```ts
it("resolves Windows Git Bash from the default Program Files path for posix-bash", () => {
  const resolved = resolveExecutionCommand(
    {
      mode: "shell",
      command: "printf 'ok\\n'",
      shellProfile: "posix-bash",
    },
    {
      env: {
        COMSPEC: "C:\\Windows\\System32\\cmd.exe",
        PATH: "C:\\Windows\\System32",
      },
      exists: (path) => path === "C:\\Program Files\\Git\\bin\\bash.exe",
      platform: "win32",
    },
  );

  expect(resolved).toMatchObject({
    args: ["-c", "-l", expect.any(String)],
    cwdDialect: "git-bash",
    file: "C:\\Program Files\\Git\\bin\\bash.exe",
    shell: false,
  });
});

it("falls back to ComSpec when Windows Git Bash cannot be resolved", () => {
  const resolved = resolveExecutionCommand(
    {
      mode: "shell",
      command: "dir",
      shellProfile: "posix-bash",
    },
    {
      env: {
        COMSPEC: "C:\\Windows\\System32\\cmd.exe",
        PATH: "C:\\tools",
      },
      exists: () => false,
      platform: "win32",
    },
  );

  expect(resolved).toEqual({
    args: [],
    cwdDialect: "cmd",
    file: "dir",
    shell: "C:\\Windows\\System32\\cmd.exe",
  });
});
```

- [ ] **Step 2: Add path conversion test**

Added test for helper export:

```ts
expect(windowsPathToGitBashPath("C:\\repo\\sub")).toBe("/c/repo/sub");
expect(windowsPathToGitBashPath("C:/repo/sub")).toBe("/c/repo/sub");
expect(windowsPathToGitBashPath("\\\\server\\share\\repo")).toBe("//server/share/repo");
expect(gitBashPathToWindowsPath("/c/repo/sub")).toBe("C:\\repo\\sub");
expect(gitBashPathToWindowsPath("/cygdrive/d/repo")).toBe("D:\\repo");
expect(gitBashPathToWindowsPath("//server/share/repo")).toBe("\\\\server\\share\\repo");
```

- [ ] **Step 3: Run targeted tests and confirm if they fail first**

run:

```bash
pnpm --filter @pixcode/adapters test -- --run tests/exec.test.ts -t "Windows Git Bash"
```

Expected: Pre-implementation FAIL, either because the Windows Git Bash resolver/path helper doesn't exist yet, or Windows still fallsback to ComSpec.

### Task 4: Implement Windows shell provider resolver

**Files:**

- Modify: `apps/pixcode-cli/packages/adapters/src/exec/bash-shell-provider.ts`
- Modify: `apps/pixcode-cli/packages/adapters/src/exec/index.ts`

- [ ] **Step 1: Add structured provider shape**

New:

```ts
export interface BashShellProvider {
  dialect: ExecutionShellDialect;
  envOverlay?: Record<string, string>;
  file: string;
  getSpawnArgs(command: string): string[];
  shell: boolean | string;
}
```

`ResolvedSpawnCommand` added:

```ts
export interface ResolvedSpawnCommand {
  args: string[];
  cwdDialect: ExecutionShellDialect;
  envOverlay?: Record<string, string>;
  file: string;
  shell: boolean | string;
}
```

- [ ] **Step 2: Add Windows Git Bash resolver helper**

accomplish:

```ts
const WINDOWS_GIT_BASH_PATHS = [
  "C:\\Program Files\\Git\\bin\\bash.exe",
  "C:\\Program Files (x86)\\Git\\bin\\bash.exe",
] as const;

export function resolveWindowsGitBashShell(
  env: NodeJS.ProcessEnv,
  exists?: ExecutableCheck,
): string | undefined {
  for (const candidate of WINDOWS_GIT_BASH_PATHS) {
    if (isExecutableCandidate(candidate, exists)) return candidate;
  }

  const gitExe = windowsExecutableCandidates("git", env).find((candidate) =>
    isExecutableCandidate(candidate, exists),
  );
  if (!gitExe) return undefined;

  const inferred = win32.normalize(
    win32.join(win32.dirname(gitExe), "..", "..", "bin", "bash.exe"),
  );
  return isExecutableCandidate(inferred, exists) ? inferred : undefined;
}
```

Extract and reuse the existing `windowsExecutableCandidates()` helper in `index.ts`, ensuring that argv-mode resolution and Git Bash detection use the same set of PATH/PATHEXT rules.

- [ ] **Step 3: Add path conversion helpers**

accomplish:

```ts
export function windowsPathToGitBashPath(value: string): string {
  if (value.startsWith("\\\\")) return value.replaceAll("\\", "/");
  const driveMatch = value.match(/^([A-Za-z]):[/\\]?/u);
  if (driveMatch) {
    const rest = value.slice(2).replaceAll("\\", "/");
    return `/${driveMatch[1]!.toLowerCase()}${rest.startsWith("/") ? rest : `/${rest}`}`;
  }
  return value.replaceAll("\\", "/");
}

export function gitBashPathToWindowsPath(value: string): string {
  if (value.startsWith("//")) return value.replaceAll("/", "\\");
  const cygdrive = value.match(/^\/cygdrive\/([A-Za-z])(\/|$)/u);
  if (cygdrive) {
    const rest = value.slice(`/cygdrive/${cygdrive[1]}`.length).replaceAll("/", "\\");
    return `${cygdrive[1]!.toUpperCase()}:${rest || "\\"}`;
  }
  const drive = value.match(/^\/([A-Za-z])(\/|$)/u);
  if (drive) {
    const rest = value.slice(2).replaceAll("/", "\\");
    return `${drive[1]!.toUpperCase()}:\\${rest}`;
  }
  return value.replaceAll("/", "\\");
}
```

- [ ] **Step 4: override takes precedence over auto detection**

Implementation priorities:

```ts
function resolveWindowsBashShellProvider(options: {
  env: NodeJS.ProcessEnv;
  exists?: ExecutableCheck;
  override?: ExecutionShellOverride;
}): BashShellProvider | undefined {
  const override = options.override;
  if (override?.source === "user-config" && isExecutableCandidate(override.path, options.exists)) {
    if (override.dialect === "git-bash") return createGitBashProvider(override.path);
    if (override.dialect === "cmd") return createWindowsCmdProvider(options.env, override.path);
  }

  const gitBash = resolveWindowsGitBashShell(options.env, options.exists);
  return gitBash ? createGitBashProvider(gitBash) : undefined;
}
```

`resolveExecutionCommand()` only calls this helper when `command.mode === "shell" && command.shellProfile === "posix-bash"`. generic shell mode does not read `shellOverride`.

- [ ] **Step 5: Run resolver test**

run:

```bash
pnpm --filter @pixcode/adapters test -- --run tests/exec.test.ts -t "Windows Git Bash|user-configured Windows Git Bash"
```

Expected: resolver/path conversion/override priority test PASS; Git Bash tests involving foreground cwd capture may still fail until Task 5 completes.

### Task 5: Change cwd capture to shell dialect aware

**Files:**

- Modify: `apps/pixcode-cli/packages/adapters/src/exec/cwd-capture.ts`
- Modify: `apps/pixcode-cli/packages/adapters/src/exec/index.ts`
- Modify: `apps/pixcode-cli/packages/adapters/tests/exec.test.ts`

- [ ] **Step 1: Change the parameters of `createCwdCapturePlan`**

Change to:

```ts
export function createCwdCapturePlan(
  request: ExecutionRequest,
  options: {
    dialect: ExecutionShellDialect;
    platform: NodeJS.Platform;
  },
): CwdCapturePlan
```

- [ ] **Step 2: Generate wrapper according to dialect**

use:

```ts
const wrappedCommand =
  options.dialect === "cmd"
    ? createWindowsCmdCwdCaptureCommand(request.command.command, cwdFilePath)
    : createPosixCwdCaptureCommand(
        request.command.command,
        options.dialect === "git-bash" ? windowsPathToGitBashPath(cwdFilePath) : cwdFilePath,
      );
```

- [ ] **Step 3: Git Bash readback path to Windows path**

Change `readCapturedCwd` to:

```ts
export function readCapturedCwd(
  cwdFilePath: string | undefined,
  options: { dialect: ExecutionShellDialect },
): string | undefined
```

Convert before `statSync(value)`:

```ts
const hostValue = options.dialect === "git-bash" ? gitBashPathToWindowsPath(value) : value;
```

- [ ] **Step 4: Parse shell provider only once in `spawnChild`**

Recommended process:

```ts
const env = buildExecutionEnv(...);
const resolvedCommand = resolveExecutionCommand(request.command, {
  cwd: request.cwd,
  env,
  platform: this.platform,
});
const capturePlan = createCwdCapturePlan(request, {
  dialect: resolvedCommand.cwdDialect,
  platform: this.platform,
});
const spawnCommand =
  capturePlan.command === request.command
    ? resolvedCommand
    : applyResolvedShellProvider(resolvedCommand, capturePlan.command);
```

Note when implementing: Do not call the resolver again because of the cwd capture wrapper, resulting in inconsistency in override/auto detection.

- [ ] **Step 5: Add cwd capture test**

New:

```ts
it("uses POSIX cwd capture syntax for Windows Git Bash", () => {
  const plan = createCwdCapturePlan(
    {
      command: {
        mode: "shell",
        command: "cd subdir",
        shellProfile: "posix-bash",
      },
      captureCwdAfterSuccess: true,
    },
    { dialect: "git-bash", platform: "win32" },
  );

  expect(plan.command.command).toContain("__pixcode_status=$?");
  expect(plan.command.command).toContain("pwd -P >");
  expect(plan.command.command).not.toContain("%ERRORLEVEL%");
});
```

Add a pure function test:

```ts
expect(normalizeCapturedCwdForHost("/c/path/to/repo", "git-bash")).toBe("C:\\path\\to\\repo");
expect(normalizeCapturedCwdForHost("C:\\path\\to\\repo", "cmd")).toBe("C:\\path\\to\\repo");
```

- [ ] **Step 6: Run cwd tests**

run:

```bash
pnpm --filter @pixcode/adapters test -- --run tests/exec.test.ts -t "cwd capture"
```

Expectation: The existing POSIX and cmd cwd capture tests are still PASS; the new Git Bash cwd capture test is PASS.

### Task 6: Keep generic Windows execution behavior unchanged

**Files:**

- Modify: `apps/pixcode-cli/packages/adapters/tests/exec.test.ts`

- [ ] **Step 1: Keep generic shell fallback test**

Preserve or update assertions:

```ts
it("keeps generic Windows shell commands on the legacy shell path", () => {
  const resolved = resolveExecutionCommand(
    {
      mode: "shell",
      command: "dir",
      shellOverride: {
        dialect: "git-bash",
        id: "git-bash:C:\\Program Files\\Git\\bin\\bash.exe",
        label: "Git Bash",
        path: "C:\\Program Files\\Git\\bin\\bash.exe",
        source: "user-config",
      },
    },
    {
      env: {
        COMSPEC: "C:\\Windows\\System32\\cmd.exe",
        SHELL: "C:\\Program Files\\Git\\bin\\bash.exe",
      },
      exists: () => {
        throw new Error("Git Bash resolver should not run without shellProfile");
      },
      platform: "win32",
    },
  );

  expect(resolved).toEqual({
    args: [],
    cwdDialect: "cmd",
    file: "dir",
    shell: "C:\\Windows\\System32\\cmd.exe",
  });
});
```

- [ ] **Step 2: Keep argv mode test**

run:

```bash
pnpm --filter @pixcode/adapters test -- --run tests/exec.test.ts -t "Windows .cmd"
pnpm --filter @pixcode/adapters test -- --run tests/exec.test.ts -t "Windows .exe"
```

Expected: Existing `.cmd` / `.bat` / `.exe` argv-mode tests still PASS.

### Task 7: Add real Windows direction shell provider coverage

**Files:**

- Modify: `apps/pixcode-cli/packages/adapters/tests/exec.test.ts`
- Modify: `apps/pixcode-cli/real-world-test-prompt/bash-shell-provider.md`

- [ ] **Step 1: Run integration tests when Windows + Git Bash is available**

If the running environment is Windows and Git Bash is detected, add gated integration test:

```ts
it.skipIf(process.platform !== "win32" || !hasGitBash())(
  "runs Bash syntax through Git Bash on Windows",
  async () => {
    const adapter = createNodeExecutionAdapter();
    const result = await adapter.run({
      command: {
        mode: "shell",
        shellProfile: "posix-bash",
        command: "arr=(a b); printf 'array=%s\\n' \"${arr[1]}\"",
      },
      captureCwdAfterSuccess: true,
      timeoutMs: 5000,
    });

    expect(result.status).toBe("completed");
    expect(result.stdout.text).toContain("array=b");
  },
);
```

- [ ] **Step 2: fallback integration test does not depend on the development machine**

By injecting resolver or plain unit path coverage, it does not depend on whether Git Bash is installed on the current machine:

```ts
expect(resolveExecutionCommand(dirCommand, existsAlwaysFalseWindowsOptions)).toEqual({
  args: [],
  cwdDialect: "cmd",
  file: "dir",
  shell: "C:\\Windows\\System32\\cmd.exe",
});
```

- [ ] **Step 3: real-world prompt plus Windows segment**

join in:

```markdown
## Windows Git Bash addendum

If this session is running on Windows, execute Bash calls that print `$0`, `${BASH_VERSION:-}`, `pwd -P`, an array expression, and process substitution.
```

Don't write expected output in prompt files.

### Task 8: Phase 1 full verification

**Files:**

- No code files beyond previous tasks.

- [ ] **Step 1: Run adapter focused tests**

run:

```bash
pnpm --filter @pixcode/adapters test -- --run tests/exec.test.ts
```

Expectation: PASS.

- [ ] **Step 2: Run core Bash tests**

run:

```bash
pnpm --filter @pixcode/core test -- --run tests/bash-handler.test.ts
```

Expectation: PASS.

- [ ] **Step 3: Run Bash conformance tests**

If the current branch has these tests, run:

```bash
pnpm --filter @pixcode/core test -- --run tests/bash-run-conformance.test.ts tests/bash-result-mapping.test.ts
```

Expected: PASS, or only known pre-existing skips.

- [ ] **Step 4: Run static check**

run:

```bash
pnpm lint
pnpm typecheck
```

Expectation: PASS. If repo-wide checks fail due to unrelated workspace issues, record the specific failure and run package-level checks that cover this change.

## Phase 2 implementation tasks

### Task 9: Add settings schema

**Files:**

- Modify: `packages/shared/src/protocol.ts`
- Modify: `packages/shared/src/validationAppSettings.ts`
- Modify: `packages/services/src/setting/settingService.ts`
- Modify: `packages/services/test/settingService.test.ts`

- [x] **Step 1: Add AppSettings type**

In `protocol.ts` add:

```ts
export type IntegratedTerminalShellDialect = "cmd" | "git-bash";

export type IntegratedTerminalShellSelection =
  | {
      mode: "auto";
    }
  | {
      mode: "shell";
      dialect: IntegratedTerminalShellDialect;
      id: string;
      label: string;
      path: string;
    };
```

In `AppSettings` add:

```ts
  /** Windows Bash tool shell selection. Undefined or auto means runtime auto-detects Git Bash then falls back to cmd.exe. */
  integratedTerminalShell?: IntegratedTerminalShellSelection;
```

- [x] **Step 2: Add validation schema**

In `validationAppSettings.ts` add:

```ts
const integratedTerminalShellSchema = z.union([
  z.object({
    mode: z.literal("auto"),
  }),
  z.object({
    mode: z.literal("shell"),
    dialect: z.enum(["cmd", "git-bash"]),
    id: z.string().trim().min(1),
    label: z.string().trim().min(1),
    path: z.string().trim().min(1),
  }),
]);
```

`appSettingsObjectSchema` uses:

```ts
  integratedTerminalShell: integratedTerminalShellSchema
    .default({ mode: "auto" })
    .optional(),
```

`appSettingsPatchSchema` uses:

```ts
  integratedTerminalShell: integratedTerminalShellSchema.optional(),
```

- [x] **Step 3: settingService normalization**

In `normalizeSettingsPatch()` add:

```ts
  if (
    "integratedTerminalShell" in normalizedPatch &&
    normalizedPatch.integratedTerminalShell?.mode === "auto"
  ) {
    normalizedPatch.integratedTerminalShell = undefined;
  }
```

- [x] **Step 4: settings test**

New:

```ts
it("normalizes integrated terminal shell auto selection back to default", async () => {
  const service = createSettingServiceForTest();
  await service.update({
    integratedTerminalShell: {
      dialect: "git-bash",
      id: "git-bash:C:\\Program Files\\Git\\bin\\bash.exe",
      label: "Git Bash",
      mode: "shell",
      path: "C:\\Program Files\\Git\\bin\\bash.exe",
    },
  });
  await service.update({ integratedTerminalShell: { mode: "auto" } });

  const settings = await service.get();
  expect(settings.integratedTerminalShell).toBeUndefined();
});
```

### Task 10: Add native shell enumeration service

**Files:**

- Modify: `packages/shared/src/protocol.ts`
- Modify: `packages/services/src/system/system.ts`
- Modify: `packages/services/src/system/systemService.ts`
- Modify: `packages/services/test/systemService.test.ts`

- [x] **Step 1: Add shell option type**

In `protocol.ts` add:

```ts
export interface IntegratedTerminalShellOption {
  dialect: IntegratedTerminalShellDialect;
  id: string;
  label: string;
  path: string;
  source: "system" | "path";
}
```

- [x] **Step 2: Add method to system service interface**

In `ISystemService` add:

```ts
  listIntegratedTerminalShells(): Promise<IntegratedTerminalShellOption[]>;
```

- [x] **Step 3: systemService Windows enumeration**

Implementation order:

```ts
const options: IntegratedTerminalShellOption[] = [];
options.push({
  dialect: "cmd",
  id: `cmd:${process.env.ComSpec ?? "cmd.exe"}`,
  label: "CMD",
  path: process.env.ComSpec ?? "cmd.exe",
  source: "system",
});
const gitBash = resolveWindowsGitBashShell(process.env);
if (gitBash) {
  options.push({
    dialect: "git-bash",
    id: `git-bash:${gitBash}`,
    label: "Git Bash",
    path: gitBash,
    source: "system",
  });
}
return dedupeShellOptions(options);
```

Non-Windows returns:

```ts
return [];
```

- [x] **Step 4: systemService tests**

New:

```ts
it("lists Windows cmd and Git Bash shell options when Git Bash is detectable", async () => {
  const service = createSystemService({
    env: {
      ComSpec: "C:\\Windows\\System32\\cmd.exe",
      PATH: "C:\\Program Files\\Git\\cmd",
    },
    exists: (path) => path === "C:\\Program Files\\Git\\bin\\bash.exe",
    platform: "win32",
  });

  await expect(service.listIntegratedTerminalShells()).resolves.toEqual([
    {
      dialect: "cmd",
      id: "cmd:C:\\Windows\\System32\\cmd.exe",
      label: "CMD",
      path: "C:\\Windows\\System32\\cmd.exe",
      source: "system",
    },
    {
      dialect: "git-bash",
      id: "git-bash:C:\\Program Files\\Git\\bin\\bash.exe",
      label: "Git Bash",
      path: "C:\\Program Files\\Git\\bin\\bash.exe",
      source: "system",
    },
  ]);
});
```

### Task 11: Add Windows only drop-down to SettingsPage

**Files:**

- Read first: `DESIGN.md`
- Modify: `packages/ui/src/SettingsPage.tsx`
- Modify: `packages/ui/src/settingsPageHelpers.tsx`
- Modify: `packages/ui/src/i18n/locales/zh-CN.ts`
- Modify: `packages/ui/src/i18n/locales/en-US.ts`
- Modify: UI settings tests

- [x] **Step 1: Read design specifications**

run:

```bash
sed -n '1,240p' DESIGN.md
```

Expectation: The performer has read the color, rounded corners, controls, responsiveness, themes, and internationalization rules.

- [x] **Step 2: SettingsPage status access**

Add state in `SettingsPage.tsx`:

```ts
const [integratedTerminalShell, setIntegratedTerminalShell] =
  useState<IntegratedTerminalShellSelection>({ mode: "auto" });
const [integratedTerminalShellOptions, setIntegratedTerminalShellOptions] = useState<
  IntegratedTerminalShellOption[]
>([]);
```

After settings are loaded:

```ts
setIntegratedTerminalShell(settings.integratedTerminalShell ?? { mode: "auto" });
```

Load options when system info is Windows:

```ts
if (info.platform === "win32") {
  services.systemService
    .listIntegratedTerminalShells()
    .then(setIntegratedTerminalShellOptions)
    .catch(() => setIntegratedTerminalShellOptions([]));
}
```

Save handler:

```ts
const handleIntegratedTerminalShellChange = useCallback(
  async (selection: IntegratedTerminalShellSelection) => {
    await services.settingService.update({ integratedTerminalShell: selection });
    setIntegratedTerminalShell(selection);
  },
  [services.settingService],
);
```

- [x] **Step 3: settingsPageHelpers render drop-down**

Add `SettingsRow` in terminal settings group:

```tsx
{platform === "win32" ? (
  <SettingsRow
    label={intl.formatMessage({ id: "settings.integratedTerminalShell" })}
    description={intl.formatMessage({
      id: "settings.integratedTerminalShellDescription",
    })}
    control={
      <Select
        value={serializeIntegratedTerminalShellSelection(integratedTerminalShell)}
        onValueChange={(value) => {
          void onIntegratedTerminalShellChange(
            parseIntegratedTerminalShellSelection(value, integratedTerminalShellOptions),
          );
        }}
      >
        <SelectTrigger size="lg" className="w-[260px] min-w-0 justify-between">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="auto">
            {intl.formatMessage({ id: "settings.integratedTerminalShell.auto" })}
          </SelectItem>
          {integratedTerminalShellOptions.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    }
  />
) : null}
```

Helper functions:

```ts
function serializeIntegratedTerminalShellSelection(
  selection: IntegratedTerminalShellSelection,
): string {
  return selection.mode === "auto" ? "auto" : selection.id;
}

function parseIntegratedTerminalShellSelection(
  value: string,
  options: IntegratedTerminalShellOption[],
): IntegratedTerminalShellSelection {
  if (value === "auto") return { mode: "auto" };
  const option = options.find((candidate) => candidate.id === value);
  return option
    ? {
        dialect: option.dialect,
        id: option.id,
        label: option.label,
        mode: "shell",
        path: option.path,
      }
    : { mode: "auto" };
}
```

- [x] **Step 4: Add i18n copy**

`zh-CN.ts`：

```ts
"settings.integratedTerminalShell": "Integrated Terminal Shell",
"settings.integratedTerminalShellDescription": "The native shell used by the Bash tool under Windows. When automatic is selected, Git Bash will be tried first and fall back to cmd.exe if not found.",
"settings.integratedTerminalShell.auto": "Automatic selection",
```

`en-US.ts`:

```ts
"settings.integratedTerminalShell": "Integrated terminal shell",
"settings.integratedTerminalShellDescription": "The local shell used by the Bash tool on Windows. Auto tries Git Bash first and falls back to cmd.exe.",
"settings.integratedTerminalShell.auto": "Auto",
```

### Task 12: Map AppSettings to Bash ExecutionRequest

**Files:**

- Modify: `packages/shared/src/pixcode-protocol/index.ts`
- Modify: `packages/services/src/pixcode-agent/pixcodeAgent.ts`
- Modify: `packages/services/src/pixcode-agent/pixcodeAgentService.ts`
- Modify: `packages/services/src/node.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-operations.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/types.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/config.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/types.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/executor/call-runner.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/bash.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/bash-handler.test.ts`

- [x] **Step 1: The protocol parameter carries the current AppSettings selection**

`session/create`, `session/resume` and `session/send` all carry
`integratedTerminalShell?: IntegratedTerminalShellSelection`. Host side
`pixcodeAgentService` reads `settingService.get().integratedTerminalShell` before each request:

- To read a specific shell: send `{ mode: "shell", ... }`.
- Read `undefined`: send `{ mode: "auto" }` to clear the old override of the existing runtime.
- When the old protocol strict schema does not recognize this field, create/resume/send will be stripped according to the optional compat field and then retried.

- [x] **Step 2: bootstrap layer mapped to ExecutionShellOverride**

The mapping function is placed in `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-operations.ts`:

```ts
function integratedTerminalShellToExecutionOverride(
  selection: IntegratedTerminalShellSelection | undefined,
): ExecutionShellOverride | undefined {
  if (!selection || selection.mode === "auto") return undefined;
  return {
    dialect: selection.dialect,
    id: selection.id,
    label: selection.label,
    path: selection.path,
    source: "user-config",
  };
}
```

`createRecord()` injects `bashShellOverride` in the initial `runtimeConfig`. Already have a session
`resume/send` updates the current runtime through `record.app.runtime.updateConfig({ bashShellOverride })`;
`mode:auto` will update the field to `undefined`.

- [x] **Step 3: core executor injects Bash request according to the current runtime config**

Core does not rely directly on `AppSettings` or UI/service types. `AgentRuntime` passed
`getBashShellOverride: () => this.config.bashShellOverride` inject tool executor;
`bash.ts` only consumes `context.bashShellOverride` when creating command:

```ts
const command: ExecutionCommand = {
  mode: "shell",
  command: input.command,
  shellProfile: "posix-bash",
  ...(context.bashShellOverride ? { shellOverride: context.bashShellOverride } : {}),
};
```

- [x] **Step 4: handler test**

New:

```ts
it("passes user-configured integrated terminal shell into Bash execution request", async () => {
  const execution = createMockExecutionPort();
  const handler = createBashHandler({
    execution,
    settings: {
      integratedTerminalShell: {
        dialect: "git-bash",
        id: "git-bash:C:\\Program Files\\Git\\bin\\bash.exe",
        label: "Git Bash",
        mode: "shell",
        path: "C:\\Program Files\\Git\\bin\\bash.exe",
      },
    },
  });

  await handler.execute({ command: "printf 'ok\\n'" }, createToolContext());

  expect(execution.run).toHaveBeenCalledWith(
    expect.objectContaining({
      command: expect.objectContaining({
        shellOverride: {
          dialect: "git-bash",
          id: "git-bash:C:\\Program Files\\Git\\bin\\bash.exe",
          label: "Git Bash",
          path: "C:\\Program Files\\Git\\bin\\bash.exe",
          source: "user-config",
        },
      }),
    }),
    expect.anything(),
  );
});
```

### Task 13: Phase 2 full verification

**Files:**

- No code files beyond previous tasks.

- [x] **Step 1: settings schema tests**

run:

```bash
pnpm --filter @pixcode/shared test -- --run test/pixcodeEndpoint.test.ts
pnpm --filter @pixcode/services test -- --run test/settingService.test.ts test/systemService.test.ts
```

Expectation: PASS.

- [x] **Step 2: UI settings tests**

run:

```bash
pnpm --filter @pixcode/ui test -- --run test/settingsDataBaseDirControl.test.ts
```

Expected: PASS, or the new settings shell row test PASS.

- [x] **Step 3: core Bash tests**

run:

```bash
pnpm --filter @pixcode/core test -- --run tests/bash-handler.test.ts
```

Expectation: PASS.

- [x] **Step 4: repo-level checks**

run:

```bash
pnpm lint
pnpm typecheck
```

Expectation: PASS.

Current verification record:

- `pnpm lint` passed, keeping existing warnings in the repository.
- `pnpm typecheck` has been executed; the current branch is still blocked by existing `@pixcode/shared` export missing, implicit any, TS6305 build output and other errors. The first batch of errors are not in this Phase 2 change file.
- `pnpm --filter @pixcode/bootstrap exec tsc --noEmit --pretty false` passed.
- `pnpm --filter @pixcode/core exec vitest run tests/bash-handler.test.ts -t "passes a configured Bash shell override to the execution adapter"` passed.
- `pnpm --filter @pixcode/core exec vitest run tests/bash-handler.test.ts` has been executed; there are currently 2 existing claude-code-hint/image related failures, and this Phase 2 does not handle these historical cases.

- [ ] **Step 5: Windows Manual Verification**

In a Windows + Git Bash environment:

1. Select "Automatic selection" on the settings page and execute the Bash real-world prompt.
2. Select "Git Bash" on the settings page and execute the Bash real-world prompt.
3. Select "CMD" on the settings page and execute a Bash call to confirm the fallback behavior.
4. Clear to "Automatic selection" and confirm that the next startup after setting is still automatic.

expected:

- Both automatic selection and Git Bash can run Bash syntax.
- CMD selection will not cause the process to fail to start, and cmd dialect will still be used.
- provider-visible `Bash` tool name and result shape remain unchanged.
- Mobile Web remote control will not create a new independent agent runtime, and setting changes will still take effect through the host service.

## Risk table

| Risks | Why it matters | Mitigation |
| --- | --- | --- |
| Running cmd wrapper into Git Bash | will cause Windows foreground Bash to be completely broken | Phase 1 first change cwd capture to dialect-aware |
| The user-configured shell expires | The path may become invalid after the user upgrades/uninstalls Git Bash | Fallback auto detection when the override path is not executable |
| Git Bash path conversion destroys UNC path | workspace path may be inaccessible | Fix UNC conversion test, do not use WSL path Git Bash |
| Windows users who do not have Git Bash installed change from success to failure | Will fall back to the existing user | The resolver must silently fallback to `ComSpec ?? "cmd.exe"` |
| Generic shell hooks accidentally switch to Git Bash | Will break configured hooks/plugin commands | Only takes effect for `shellProfile === "posix-bash"` |
| `.cmd` / `.bat` argv mode regression | Windows package manager relies on shim processing | Disable argv resolver and run `.cmd` tests |
| provider-visible path shape change | Model may see `/c/...` instead of `C:\...` | artifact/log path in result content remains host Windows path |
| WSL is mixed into local workspace semantics | Read/Edit/artifact may point to the wrong file system | This plan does not enable WSL fallback |
| The prompt branch drifts when switching by model | prompt may raise an error shell/search tool | This function does not change the provider-visible tool pool, does not change the prompt branch |
| SettingsPage displays invalid items in non-Windows | Will mislead macOS/Linux users | Phase 2 uses host `systemService.info().platform` to control display |
| Web remote misuses the browser platform | The mobile phone will make a wrong judgment when controlling the Windows host | Phase 2 uses the platform and shell options returned by the host service |
| UI setting logic enters adapter | Will make adapter depend on app/settings layer | Phase 1 only accepts `shellOverride`, Phase 2 maps in handler/runtime dependency layer |

## Acceptance criteria

### Phase 1

- On Windows and when Git Bash is installed, `Bash` can execute Bash syntax: array, process substitution, `[[ ... ]]`, `pwd -P`.
- When using Windows and Git Bash is not installed, `Bash` still uses `ComSpec ?? "cmd.exe"` and shell resolution does not report an error.
- Externally injected effective `shellOverride` takes precedence over autodetection.
- When the external injection path is invalid, return to automatic detection and cmd fallback.
- Generic `mode: "shell"` without `shellProfile` behaves unchanged.
- Internal argv mode continues to parse `.cmd` / `.bat` / `.exe` according to the original logic.
- Foreground cwd persistence is available under both Git Bash and cmd fallback.
- foreground failed command does not persist cwd.
- background Bash does not capture cwd and continues to write stdout/stderr log.
- No new shell path environment variable or Windows startup gate is added.
- Don't treat WSL as a native Bash fallback.

### Phase 2

- The Windows settings page displays the "Integrated Terminal Shell" drop-down, but non-Windows does not display it.
- Dropdown contains "auto-select" and natively-aware supported shell options.
- After the user selects Git Bash, the Bash execution request carries `shellOverride` and uses that shell first.
- After the user selects "Automatic selection", do not carry `shellOverride` and go to Phase 1 automatic detection.
- Setting persistence is normalized through AppSettings schema and settingService.
- UI copy has zh-CN / en-US.
- desktop local and web remote still work through the same host setting/system service link.
