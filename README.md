# PixCode

<div align="center">
  <img src="public/logo/icons/1024x1024.png" alt="PixCode" width="128" height="128" />
</div>
<p align="center">
  <a href="https://pixcode.uthakkan.in">Website</a>
</p>

PixCode is an AI coding workspace with desktop, browser, and terminal interfaces. Model access is bring-your-own-key (BYOK): you configure your own provider endpoint and API key, and this repository ships no model quota or proxy gateway.

### Key Capabilities & Bundled Plugins

- **BYOK Model Providers**: Configure OpenAI, Anthropic, Google, DeepSeek, OpenRouter, Ollama, or OpenAI/Anthropic-compatible endpoints directly from **Settings → Model providers**.
- **20 Bundled Official Plugins**: Ready to enable/connect in **Settings → Plugins**:
  - **Documents & Media**: `Documents` (DOCX), `PDF`, `Presentations` (PPTX), `Spreadsheets` (XLSX), `Visualize`, `Image Search` (local Wikimedia Commons + Openverse MCP), `Design`, and `PixCode Sites`.
  - **Browser, Desktop & Mobile Automation**: `Browser Use` (built-in browser), `Computer Use`, `Android Emulator`, `iOS Simulator`, and `Node REPL Host`.
  - **Connected Services**: `GitHub` (`gh` device-flow auth), `GitLab` (`glab` OAuth auth), and `Canva` (Canva MCP OAuth).
  - **Extensibility & Migration**: `Plugin Creator`, `Skill Creator`, `PixCode Guide`, and `Restore Legacy Sessions`.
- **MCP Servers**: Add `stdio`, `http`, or `sse` MCP servers with OAuth authorization flows and workspace trust approvals.
- **Workspaces & Remote Control**: Local desktop workspaces, SSH/WSL remote workspaces, browser mode (`pixcode --web`), and mobile Web Relay pairing.
- **Bot Channels & Automations**: Start and steer tasks via **Feishu**, **Telegram**, **WeChat (Weixin)**, and **Webhook** channels; track multi-turn goals with `/goal` and scheduled automations.

This repository is derived from Apache-2.0 licensed upstream PixCode v4.0.0 and contains the clients, backend services, shared UI, and Agent CLI and runtime source code.

## Versioning

PixCode derives from upstream PixCode v4.0.0 and does not follow the upstream release cadence; this fork versions independently and publishes notes on GitHub Releases.

Upstream attribution and third-party licenses are in [NOTICE.md](NOTICE.md) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Setup

Install Git, Node.js **24.14.0**, and pnpm **10.33.2**. [mise.toml](mise.toml) is the source of truth for tool versions. Run all development and packaging commands below from the repository root.

```bash
pnpm bootstrap
```

`pnpm bootstrap` installs workspace dependencies, prepares local desktop runtime assets, and runs `build:bootstrap`.

The Agent CLI and runtime source code lives in [apps/pixcode-cli/](apps/pixcode-cli/) as a regular directory included when you clone this repository. No separate checkout or Git submodule initialization is required.

Additional setup and build commands:

| Command                        | Purpose                                                                                                                             |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install`                 | Install dependencies                                                                                                                |
| `pnpm prepare:desktop-runtime` | Prepare desktop runtime assets, including remote assets by default                                                                  |
| `pnpm prepare:remote-assets`   | Prepare remote runtime assets separately                                                                                            |
| `pnpm bootstrap:with-remote`   | Set up dependencies and local and remote assets, then build the relevant packages sequentially; skip the desktop application bundle |
| `pnpm build`                   | Recursively run each workspace package's build script, including its asset preparation steps                                        |

The default `bootstrap` skips remote asset preparation and is suitable for local desktop development. Run the corresponding preparation command when working with remote workspaces or validating remote distribution assets.

## Development and Usage

### Desktop

```bash
pnpm dev:desktop

# Use the test environment
pnpm dev:desktop:test
```

`pnpm dev:desktop` defaults to `pnpm dev:desktop:prod` and uses production service configuration. The startup script prepares local runtime assets, builds the desktop Agent, then starts Electron and source watchers.

Set `PIXCODE_DATA_BASE_DIR` to use a separate development data directory. For example, on macOS / Linux:

```bash
PIXCODE_DATA_BASE_DIR="$HOME/.pixcode-dev-home" pnpm dev:desktop:test
```

### Remote Features (SSH/WSL)

First run `pnpm bootstrap:with-remote` to prepare the remote assets (mock-cdn), then `pnpm dev:desktop`; when connecting to a remote project, choose "Download locally, then upload" for the asset source. In development, assets come from the local `packages/desktop/mock-cdn` and local build artifacts and are uploaded to the remote over SFTP, without accessing the CDN.

### Web Development

Use development mode when editing Web or backend source code:

```bash
pnpm dev:web

# Set the backend workspace (macOS / Linux)
PIXCODE_SERVER_WORKSPACE=/path/to/project pnpm dev:web
```

This starts both the Web development server (default: `http://localhost:5173`) and the backend (default: `http://localhost:3030`). Open the Web development server in your browser. `/ws` and general `/api` requests are proxied to the local backend; `/api/v1/oauth/token` is proxied separately to the configured product service.

After changing Agent source code, run `pnpm --filter @pixcode/cli... build` and restart the service. To validate the complete distribution, extract and run it as described under Packaging → CLI distribution below.

### CLI distribution

The command-line distribution includes the TUI, Web client, and Agent behind one `pixcode` command. With no arguments it starts the TUI; a leading `--web` starts Web mode; all other arguments go to the existing Agent CLI. Both modes run locally without Electron.

```bash
# Start the terminal UI by default
pixcode

# Start the Web interface
pixcode --web

# Set the project and port without opening a browser automatically
pixcode --web --workspace /path/to/project --port 3030 --no-open

# Show CLI or Web options
pixcode --help
pixcode --web --help
```

In Web mode, it uses the current directory as the workspace, listens on `127.0.0.1` without token authentication by default, selects an available port, and opens a browser. Use the URL printed in the terminal and press `Ctrl+C` to stop the service. For LAN access, use `--host 0.0.0.0`; listening on a non-local address generates an access token by default. Use the token-bearing URL printed in the terminal. Set a token with `--token`, or disable token authentication with `--no-token`.

When starting the general Web service's HTTP entry directly, it binds `127.0.0.1` by default. Binding a non-loopback host requires `PIXCODE_SERVER_AUTH_TOKEN` or Supabase authentication; startup fails closed otherwise. When Supabase authentication is enabled on a non-loopback host, also set `PIXCODE_SERVER_OWNER_SUBJECTS` and/or `PIXCODE_SERVER_OWNER_EMAILS` to the only accounts allowed to control the server; other verified accounts receive `403 Forbidden`. Loopback development may omit the owner allowlist. When creating the service programmatically, use the `authToken` and `supabaseAuth` options.

See Packaging below for build instructions. `pnpm build:pixcode` only creates the distribution; it does not replace an existing `pixcode` on `PATH`. If the command still points to an older installation or another checkout, check it with `command -v pixcode` on macOS / Linux or `where.exe pixcode` on Windows.

### CLI Source Development

See the [CLI usage guide (Chinese)](apps/pixcode-cli/docs/usage/README.md) for model configuration, non-interactive runs, tools and extensions, batch evaluation, and trajectory capture.

Use the source entry when developing the TUI or Agent:

```bash
pnpm --filter @pixcode/cli dev --help
pnpm --filter @pixcode/cli dev

# Build the CLI and its workspace dependencies
pnpm --filter @pixcode/cli... build
node apps/pixcode-cli/packages/cli/dist/pixcode.cjs --help
```

This entry runs the Agent CLI directly and does not handle the distribution's `--web` switch. Use `pnpm dev:web` for Web development, or the extracted `bin/pixcode.mjs` shown below to test the unified command.

### UI Plugin development

See the [UI Plugin guide](UI_PLUGIN.md) for the Excalidraw workflow, supported APIs, plugin installation and updates, and host debugging.

**Plugin PRs must declare whether they affect a UI Plugin and list the plugin names in the PR template.** See the [required plugin-type declaration](UI_PLUGIN.md#declare-the-plugin-type-in-pull-requests).

## Configuration

The root [.env.example](.env.example) provides sample service URLs and build configuration. Copy it to `.env` as needed and place local overrides in `.env.local`. Select the Desktop development environment with `dev:desktop:test` or `dev:desktop:prod`.

| Setting                                | Purpose                                                                                 |
| -------------------------------------- | --------------------------------------------------------------------------------------- |
| `PIXCODE_DATA_BASE_DIR`                | Base directory for application data, stored under its `.pixcode/` subdirectory          |
| `PIXCODE_SERVER_WORKSPACE`             | Workspace path for the Web backend                                                      |
| `PIXCODE_SERVER_HOST`                  | HTTP/WebSocket bind host; defaults to loopback `127.0.0.1`                              |
| `PIXCODE_SERVER_AUTH_TOKEN`            | Static API/WebSocket token; required for non-loopback binds unless Supabase auth is set |
| `PIXCODE_SUPABASE_URL`                 | Supabase project URL used to verify access tokens                                       |
| `PIXCODE_SERVER_OWNER_SUBJECTS`        | Comma-separated Supabase subjects allowed to control the server                         |
| `PIXCODE_SERVER_OWNER_EMAILS`          | Comma-separated Supabase emails allowed to control the server                           |
| `PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE` | Path to a local provider configuration file; uses the built-in configuration when unset |
| `PIXCODE_DIST_BASE_URL`                | Download base URL used by the CLI distribution installer                                |

Runtime variables can be set explicitly in the environment of the startup command. See [config/README.md](config/README.md) for the default configuration shipped with the client.

## Packaging

See [third-party/README.md](third-party/README.md) for notice generation, distribution checks, and where the notices are included in each distribution.

### Desktop

```bash
pnpm bundle:desktop

# Set the target platform and CPU architecture
pnpm bundle:desktop -- --os win --arch x64

pnpm bundle:desktop -- --help
```

The default target is macOS arm64, and the default output directory is `packages/desktop/dist/`. `--os` accepts `mac`, `win`, or `linux`; `--arch` accepts `x64` or `arm64`. Packaging and signing require the tools and configuration for the target platform.

Install: open the DMG and drag **PixCode** into Applications. Local builds are unsigned; if macOS blocks the first launch, run:

```bash
sudo xattr -rd com.apple.quarantine /Applications/PixCode.app
```

### CLI distribution

Run `pnpm build:pixcode` to build the CLI/TUI, backend, and Web client, collect the TUI native libraries, workers, and runtime dependencies, then assemble the distribution. Running the distribution still requires Node.js; use the version specified in `mise.toml`.

Before packaging, set the download base URL with `PIXCODE_DIST_BASE_URL` in `.env`, `.env.local`, or the process environment, or pass it through `--base-url`. The URL below is a placeholder; replace it with your hosting URL when publishing:

```bash
pnpm build:pixcode --base-url https://downloads.example.com/pixcode/

# When PIXCODE_DIST_BASE_URL is already configured
pnpm build:pixcode

# Repackage existing Agent, backend, and Web build outputs
pnpm build:pixcode --skip-build

# Show options for the version, output directory, and more
pnpm build:pixcode --help
```

The version defaults to the root `package.json` version. Output is written to `dist/pixcode/`:

- `releases/<version>/pixcode-<version>.tar.gz`: runtime package.
- `releases/<version>/sha256.txt`: checksum file.
- `latest.json` and `install.sh`: version index and installer.

Upload the entire directory to the configured download base URL. The installer downloads the runtime package from that URL, installs it to `~/.pixcode/runtime` by default, and creates the `pixcode` command in `~/.local/bin`. Override these directories with `PIXCODE_DIST_HOME` and `PIXCODE_DIST_BIN_DIR`, respectively.

After installation, check or install CLI updates with the same feed:

```bash
pixcode update --check   # Report installed and latest versions
pixcode update           # Download, verify, and switch the current release
```

The installed release reads the feed URL from its `package.json` (`distribution.baseUrl`); set
`PIXCODE_DIST_BASE_URL` to override it. The running process keeps the old code and the next launch
uses the new release. In the TUI, `/update`, `/update check`, and `/update install` use the same
updater. Source checkouts and the Agent bundled with PixCode Desktop do not self-update; update
Desktop instead.

## Release notes

Every release is documented in [CHANGELOG.md](CHANGELOG.md) and on
[pixcode.uthakkan.in/changelog](https://pixcode.uthakkan.in/changelog). PixCode Desktop and Web also
show a one-time "What's new" dialog after a version change; closing it records the version.

Release notes are authored once in `docs/releases/changelog.json`. Run `pnpm release-notes:sync`
after editing it to regenerate `CHANGELOG.md`, the shared in-app notes, and the website data;
`pnpm release-notes:check` fails when any generated copy is stale. The newest entry must match the
root `package.json` version.

Existing Lite users should switch to the new build command, environment variables, and installer. Installation does not remove old Lite directories or migrate/delete session data.

To test a packaged build locally, extract and run it directly without uploading or installing it:

```bash
pixcode_version=$(node -p "require('./dist/pixcode/latest.json').version")
mkdir -p dist/pixcode/debug
tar -xzf "dist/pixcode/releases/$pixcode_version/pixcode-$pixcode_version.tar.gz" \
  -C dist/pixcode/debug
# Start the TUI by default
node dist/pixcode/debug/pixcode/bin/pixcode.mjs

# Start Web mode
node dist/pixcode/debug/pixcode/bin/pixcode.mjs --web \
  --workspace "$PWD" --port 3030 --no-open
```

Open `http://127.0.0.1:3030` to validate the complete flow, with one backend serving the Web pages and running the Agent. The port must be available; if `pnpm dev:web` is already running, choose another `--port`.

## Repository Structure

| Directory                                            | Responsibility                                                                          |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `packages/desktop`                                   | Electron Main, Host, Renderer, and desktop packaging                                    |
| `packages/web`                                       | Web client                                                                              |
| `packages/server`                                    | HTTP / WebSocket services and remote connections                                        |
| `packages/pixcode-server-cli`                        | Standalone server startup and process management                                        |
| `packages/ui`                                        | Shared React components, hooks, and Zustand state                                       |
| `packages/services`                                  | Business services and persistence                                                       |
| `packages/shared`, `packages/rpc`, `packages/client` | Shared protocols and types, RPC framework, and Agent client SDK                         |
| `packages/provider`, `packages/provider-node`        | Common provider capabilities and Node implementations                                   |
| `apps/pixcode-cli`                                   | Agent CLI, TUI, runtime, and tools                                                      |
| `scripts`, `config`, `third-party`                   | Build and maintenance scripts, built-in configuration, and third-party notice materials |

## Project Notice

See [NOTICE.md](NOTICE.md) for feature and promotion scope, maintenance policy, execution and data risks, licensing, and third-party copyright information.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. It lists the pinned
toolchain, the checks this repository expects, and the spec-first rule for behaviour changes.

## Security

Report vulnerabilities privately to **support@uthakkan.in**; the policy is in [SECURITY.md](SECURITY.md).

## License

Apache-2.0 — see [LICENSE](LICENSE). This repository is a modified version of PixCode; upstream
attribution and third-party licenses are in [NOTICE.md](NOTICE.md) and
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
