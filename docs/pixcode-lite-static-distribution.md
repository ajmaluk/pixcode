# PixCode Lite Static Distribution

## Background

PixCode Lite is a local Web form that does not install the Desktop App. The intranet download source hosts only static release resources, and the user machine is responsible for running Node.js, the local HTTP server, PixCode services, and the agent runtime.

The current intranet download source is an ordinary static file service and provides no npm registry metadata API:

```text
http://intranet.example.invalid:12345/pixcode/deps/
  -> /Users/dev/shared/pixcode/deps/
```

Therefore PixCode Lite does not depend on `npx --registry`. Release artifacts are placed under the `pixcode-lite` directory, the installation entry preferentially uses `install.sh`, and the tarball serves as a directly downloadable alternative artifact.

## Goals

- The build script can generate locally a PixCode Lite release directory uploadable to a static download source.
- The release directory contains the installation script, version manifest, archive, and checksum files.
- The user machine requires only an existing Node.js; no Node runtime is bundled with PixCode Lite.
- `pixcode-lite serve` by default randomly selects an available port, binds `127.0.0.1`, and automatically opens the browser.
- When the user explicitly passes `--host 0.0.0.0`, LAN access is allowed and an access token is enabled by default.

## Non-goals

- Push/upload is not written into the build script. Upload targets are temporary, and build artifacts should be publishable to any static source.
- No npm registry is implemented.
- The mobile Web remote-control relay is not reused, and `/remote`'s replayable recovery semantics are not changed.
- One shared server serving multiple isolated users is not supported; execution happens on the installer's own machine or server.

## Architecture

```text
Intranet static download source
  /pixcode/deps/pixcode-lite/
    install.sh
    latest.json
    releases/<version>/
      pixcode-lite-<version>.tar.gz
      sha256.txt

User machine
  ~/.pixcode/lite/releases/<version>
  ~/.pixcode/lite/current -> releases/<version>
  ~/.local/bin/pixcode-lite

Runtime
  pixcode-lite serve [--host <host>] [--port <port>]
      |
      v
  Node local server
    |-- packages/web/dist static resources
    |-- /ws RPC
    |-- createLocalServices()
    |-- bundled pixcode.cjs app-server --stdio
      |
      v
  Browser accesses the Web UI
```

PixCode Lite uses ordinary Web mode same-origin `/ws`, not mobile remote control:

```text
Lite Web:
browser -> local server -> local services -> local agent runtime

Mobile Remote:
mobile browser -> relay -> desktop main -> existing host/services -> existing runtime
```

## Current ordinary Web support boundary

Here "ordinary Web" means the browser directly connecting to `@pixcode/server`'s same-origin `/ws`, including the development environment's Web entry and the PixCode Lite page opened by `pixcode-lite serve`; it does not include mobile `/remote`.

Current ordinary Web has no Desktop window-level Local Host process and therefore no Window Host Controller. The left-side global task list depending on the Window Host Controller to aggregate local and remote sources is temporarily unsupported on ordinary Web / PixCode Lite; when the Controller is unavailable, no separate aggregation or fallback logic is implemented in the Web renderer.

```text
Current ordinary Web / PixCode Lite:
browser
  -> @pixcode/server /ws
     -> createLocalServices()
        -X-> Window Host Controller
        -X-> Controller-based left-side global task list

Current Desktop and mobile /remote:
Desktop renderer -----------------------+
                                        v
mobile /remote -> relay/main passthrough -> Desktop Window Local Host
                                        |
                                        v
                                Window Host Controller
                                        |
                                        +-> local source
                                        +-> SSH / WSL / Docker / Server source
```

This boundary limits only the global task list and multi-source aggregation depending on the Window Host Controller; it does not mean ordinary Web's existing `/ws` capabilities such as static pages, files, terminal, and sessions are wholly unavailable, nor does it change the existing chains of Desktop local, Desktop remote workspaces, or mobile `/remote`.

Only after the Lite / Browser Controller Runtime (or an architecturally confirmed equivalent server-side Controller boundary) is implemented, with ordinary Web, Desktop, and mobile `/remote` regression verification completed, will ordinary Web's global task list be supported again. For the target architecture, see `docs/architecture/unified-pixcode-lite-server-multi-server-plan.md`.

## Command behavior

Default command:

```bash
pixcode-lite serve
```

Default behavior:

- `--host` defaults to `127.0.0.1`.
- When `--port` is omitted, an available port is randomly found.
- When binding a local address, the browser opens automatically by default.
- With `--host 0.0.0.0`, the browser does not open automatically by default.
- With `--host 0.0.0.0`, an access token is generated by default and output in the URL as `?token=...`.

Common server startup:

```bash
pixcode-lite serve --host 0.0.0.0 --port 3030 --no-open
```

## Security boundary

Local `127.0.0.1` startup does not force a token. When binding `0.0.0.0`, a token must be generated by default, and the server performs token validation on `/api/*` and `/ws`. When the browser first accesses with `?token=...`, the server writes a same-origin cookie, and subsequent same-origin WebSockets automatically carry the cookie.

Static resources can be read from the LAN; RPC entries that can truly read/write files, execute commands, and access the agent must be token-protected.

## Release directory

The build script generates only a local directory, for example:

```text
dist/pixcode-lite/
  install.sh
  latest.json
  releases/<version>/
    pixcode-lite-<version>.tar.gz
    sha256.txt
```

Upload is a temporary action and is not scripted. The current intranet upload target is:

```text
/Users/dev/shared/pixcode/deps/pixcode-lite/
```

## Verification

After completion, verify at least:

- `pnpm --filter @pixcode/server test -- serverInfoHttp.test.ts` covers static resources and token protection.
- `pnpm --filter @pixcode/web build` confirms the Web bootstrap can read `/api/server-info`.
- `node scripts/build-pixcode-lite.mjs --skip-build` can generate the release directory and tarball.
- After extracting the tarball, running `node bin/pixcode-lite.mjs serve --port 0 --no-open` can start the server and output a URL.
- Before committing, run `pnpm typecheck` and `pnpm lint`.
