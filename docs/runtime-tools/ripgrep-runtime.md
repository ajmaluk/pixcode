# Ripgrep Runtime

## Background

- PixCode Agent Yes. GUI desktop, SSH remote, WSL When Docker executes the shell, it is not stable to rely on the host machine. `rg` Put it in. `PATH`
- We'll meet in the same environment. GUI / Non login shell lost `bun`,`nvm` Problem with the path

## Programme

- `packages/shared/src/runtime-tool-runtime.ts` Uniform declaration built-in `bfs`,`ripgrep`,`ugrep` runtime tool
- Local desktop/SEA And Linux remote. `ripgrep` Fixed to Microsoft `ripgrep-prebuilt v14.1.1-1`; macOS arm64/x64, Linux arm64/x64 With Windows x64/arm64 From All `${PIXCODE_DEPS_BASE_URL}/native-search-tools/ripgrep-v14.1.1-1` Download Fixed SHA-256 . Microsoft Original Archive, no longer from native-search Producer build. Selected macOS Archived no more than 12.0, Linux uses a musl static archive without glibc, Windows two structures reject dynamics CRT Build dependent on what should be a static link, so upgrade RG without change PixCode Minimum distribution limit for the previous system. Darwin remote projecter retains history for the time being `v13.0.0-10` Resources, not shared versions of metadata, desktop download
- `packages/services/src/runtime-tools/runtimeCommandEnv.ts` On host/ server startup:
  - Try playing back from login shell `PATH`
  - Then put the built-in tool directory append to `PATH`;`rg` Retain the order's priority. `find` / `grep` By embedded-search Prelude directly uses the package absolute path
  - It's also infusion. `PIXCODE_BFS_BINARY`,`PIXCODE_RG_BINARY`,`PIXCODE_UGREP_BINARY`
- PixCode Agent The subprocess continues through the clean runtime env, which does not require separate processing of the entrances.

## Resource Layout

### Local desktop

```text
packages/desktop/bundled-tools/<platform>/ripgrep/rg(.exe)
resources/tools/ripgrep/rg(.exe)
```

### Remote

```text
mock-cdn/releases/<version>/tools/linux-<arch>/{bfs,ripgrep,ugrep}/<binary>
~/.pixcode/server/tools/{bfs,ripgrep,ugrep}/<binary>
```

Linux remote (including WSL, Linux SSH With Linux Docker) `bfs 4.1.1-2`, `ugrep 7.8.4-1` With Microsoft `ripgrep 14.1.1-1`. Darwin remote continues to deploy history `ripgrep 13.0.0-10`, without the Linux migration; Rg13 assets issued in the old version also continue to be retained.

## Result

- Local GUI On startup, PixCode Agent/Terminal restores login shell `bun`
- Host already exists. `rg` The user version continues to be used on a priority basis; Nothing. `rg` I don't think so. PixCode Agent Run package versions directly locally and remote
- desktop/SEA With Linux remote to use handbags `bfs` / `ugrep`; system when tools are missing or not enforceable `find` / `grep`
