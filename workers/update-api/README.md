# PixCode update API

Cloudflare Worker that serves desktop auto-update manifests, the forced-update
client config, and release artefacts for `pixcode.uthakkan.in`. The marketing
site itself stays on Cloudflare Pages; this Worker only owns `/api/*` and
`/releases/*`.

## Endpoints

- `GET /api/v1/releases/electron/manifest?platform=darwin-arm64&channel=1` —
  electron-builder `latest.yml` for that platform/channel (404 until a release
  is published; the desktop client treats that as "no update").
- `GET /api/v1/client/configs` — `{ code: 0, data: { configs: { forceUpdate: { minimalVersion } } } }`.
- `GET /releases/<version>/<file>` — installer artefact from R2 (immutable cache).

Platforms: `darwin-arm64`, `darwin-x64`, `windows-x64`, `windows-arm64`,
`linux-x64`, `linux-arm64`. Channels: `1` stable, `3` preview.

## Setup (once)

1. Create the KV namespace and R2 bucket:
   `wrangler kv namespace create pixcode-update-manifests`
   `wrangler r2 bucket create pixcode-releases`
2. Put the KV namespace id into `wrangler.toml` (`REPLACE_WITH_KV_NAMESPACE_ID`).
3. Deploy: `wrangler deploy` from this directory.

## Publishing a release

Build the desktop artefacts, then from the repository root:

```bash
node scripts/publish-release.mjs --version <x.y.z> --dir packages/desktop/dist --upload
```

This uploads artefacts to R2 and per-platform manifests to KV. Promote a
preview build to stable by re-running with `--channel 1`.

## Forced update

Set the minimum supported version in KV key `client-config`:

```bash
wrangler kv key put --binding MANIFESTS client-config '{"minimalVersion":"4.1.0"}'
```

Clients below that version are blocked at launch with a download prompt.
Remove the key (or set `0.0.0`) to disable forced updates.
