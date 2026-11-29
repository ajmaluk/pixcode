# PixCode release runbook

PixCode's first public release is **v1.0.0**. The root `package.json`
version is the single source of truth for installer names, the desktop
app version, and update manifests.

## Fresh-history v1.0.0 setup (one time)

The public repository starts from a single initial commit. Run this only
after the Mac verification gate passes (typecheck, lint, targeted tests,
and the site deploy):

```bash
bash /Users/uk/Development/pixcode-fresh-v1.0.0.sh
```

The script asks for confirmation, creates an orphan branch from the
current working tree, commits it as `PixCode v1.0.0`, replaces `main`,
tags `v1.0.0`, and force-pushes both. The tag push starts the Release
workflow. If the remote has other branches or tags, delete them after
the force-push so no old history stays reachable.

## How a release ships

1. Bump `version` in the root `package.json`.
2. Commit and push, then tag: `git tag v<x.y.z> && git push origin v<x.y.z>`.
   The Release workflow (`.github/workflows/release.yml`) selects the
   full build matrix, verifies typecheck/lint, builds installers for
   macOS (Apple Silicon + Intel), Windows (x64 + ARM64) and Linux
   (x64 + ARM64), creates the GitHub release, and publishes auto-update
   manifests to the Cloudflare update API.
3. The website download section picks the new release up automatically
   from the GitHub API; installed apps see it through
   `https://pixcode.uthakkan.in/api/v1/releases/electron/manifest`.

## Saving GitHub Actions minutes

- Manual workflow runs default to a **smoke** build (Linux x64 only) and
  never publish. Use them to test workflow changes cheaply.
- A manual full release needs `platforms=all` **and**
  `publish_release=true`; partial platform builds can never publish.
- Preview builds use channel `3`. Promote by cutting a stable tag or by
  republishing the manifests on channel `1`.

## Local workflow simulation

Before pushing workflow changes, simulate the release logic locally:

```bash
node scripts/publish-release.mjs --version 1.0.0 --dir <artefact dir> \
  --require-all \
  --asset-base https://github.com/ajmaluk/pixcode/releases/download/v1.0.0
```

`--require-all` fails unless artefacts exist for all six platforms, and
the generated manifests put the macOS zip first so electron-updater can
install it.

## One-time setup

- Repository secrets for manifest publishing:
  `CLOUDFLARE_API_TOKEN` (Workers KV edit on the PixCode account) and
  `CLOUDFLARE_ACCOUNT_ID`. Without them the workflow still publishes the
  GitHub release and skips only the manifest step.
- Signing (optional, later): Apple Developer ID + notarization
  credentials and a Windows Authenticode certificate as secrets; remove
  `CSC_IDENTITY_AUTO_DISCOVERY=false` from the workflow when they exist.
  Until then installers are unsigned and macOS/Windows show a
  first-launch confirmation.

## Manual publish (no CI)

Build locally (`pnpm bundle:desktop -- --os mac --arch arm64`), upload
the artefacts to a GitHub release, then run the publish command above
and the printed wrangler commands (or add `--upload` once R2 is enabled
and artefacts should live on `pixcode.uthakkan.in/releases/`).

## Forced update

Set KV key `client-config` to `{"minimalVersion":"<x.y.z>"}` to block
older clients at launch. See `workers/update-api/README.md`.
