# Web App Docker Image Spec

## Goal

Provide a locally runnable complete Web App Docker image containing Web static assets, the `@pixcode/server` HTTP/WS service, and the PixCode agent app-server. The image is used for local Docker verification and does not replace the desktop remote control shared-host architecture.

## Runtime Structure

```text
browser
  |
  | http://localhost:3030
  v
Node gateway
  |-- static files: packages/web/dist
  |-- /api/* proxy
  `-- /ws* proxy
       |
       v
@pixcode/server entry-http
  |
  | stdio
  v
pixcode.cjs app-server
  |
  | app data
  v
/data/.pixcode
  |-- v2        app settings, task index
  `-- cli       agent session DB, logs, rollout
```

## Image Contents

- The base image is specified through the `NODE_BASE_IMAGE` build arg, defaulting to `node:24-bookworm-slim`.
- The builder stage executes:
  - `pnpm install --frozen-lockfile`
  - `packages/desktop/scripts/prepare-agent-node-bundle.mjs`
  - `pnpm --filter @pixcode/server build`
  - `pnpm --filter @pixcode/web build`
- The runtime stage exposes only one port, default `3030`.
- The runtime stage retains the server's pnpm runtime dependencies, because `entry-http.js` externalizes packages such as `ssh2`, `node-pty`, and `undici`.

## Data and Workspace

- `HOME=/data`
- `PIXCODE_DATA_BASE_DIR=/data`
- `PIXCODE_STORAGE_DIR=/data/.pixcode`
- The default workspace is `/workspace`

The startup script only seeds `/workspace` when `setting.json` is missing or the workspace list is empty, and does not overwrite model, account, or task data in an existing volume.

## Local Usage

```bash
pnpm docker:build:web-app
pnpm docker:run:web-app
```

Variables that can be overridden:

```bash
IMAGE=pixcode-web-app:dev NODE_BASE_IMAGE=node:24-bookworm-slim pnpm docker:build:web-app
PORT=3030 DATA_VOLUME=pixcode-web-data WORKSPACE_DIR="$PWD" pnpm docker:run:web-app
```

Visit `http://localhost:3030/`.
