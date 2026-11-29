# Release build and publishing metadata separation

## Purpose

Installers, signing, notarization, blockmaps, and the Electron Builder-generated `latest.yml` are completed at build stage. Release notes are edited by infra directly through an API into the update manifest in the shared directory; PixCode CI's manual confirmation only decides whether to continue uploading/publishing and no longer reads the repository changelog or rewrites the update manifest.

## Current CI sequence

```text
pnpm release (default release-it)
   version + CHANGELOG.md + release commit/tag/push
   |
   v
commit/tag
   |
   +--> build:macos/windows/linux
   |      installer + blockmap + base latest.yml
   |      candidate artifacts in the shared directory remain without injected releaseNotes
   |
   v
   release:approve  <--- manual release after infra finishes editing notes
          |
          v
   release:validate
      validates six platforms' update YAML, notes, installer digests, and remote components
          |
          v
   release:upload:* (RELEASE_ARTIFACT_MODE=publish)
          |
          v
   CDN preload -> gray publish -> stable publish
```

Before `release:approve`, no production OSS upload or release API is called. Installers stay in the CI runner's shared directory; after approve releases, validate runs first, and only after validation passes do upload jobs read them.

## Prerelease version boundaries

Version tags with prerelease suffixes (such as `v3.16.3-preview.1`, `-alpha.1`, `-beta.1`, `-rc.1`, and other `x.y.z-<identifier>`) keep only build and artifact notifications; they do not create production `release:approve`, `release:validate`, six-platform uploads, CDN warmup, gray, full rollout, or release-notification jobs. The rule matches the `x.y.z-` prefix, allows a lowercase `v` prefix, and does not validate whether the suffix is legal SemVer; therefore illegal SemVer tags such as `v3.16.3-rc.01` are also excluded. Build metadata in `x.y.z+build.7` does not count as a prerelease suffix.

The production remote frontend's version-directory and latest upload jobs likewise are not created in prerelease tag pipelines, avoiding references to the excluded `release:validate`; test remote frontend uploads keep their existing rules. Ordinary production tags, Preview identity, test tags, sandbox, and `ci*` branches keep their existing boundaries.

Regression evaluates first-match rules against real YAML, covering the above suffixes, custom and numeric suffixes, illegal SemVer, build metadata, production versions, and existing isolation scenarios. Desktop releases and remote production uploads declare independent expectations; production auto-upload rules accept only production versions and build metadata, keeping no prerelease branch shadowed by earlier exclusion rules. Exclusion rules are not verified through actual uploads or publishing.

## release-it boundaries

`pnpm release` runs only the default release capabilities in `.release-it.mjs` and `@release-it/conventional-changelog`: update the version, maintain the root `CHANGELOG.md`, create the release commit/tag, and push. The repository no longer mounts AI rewriting, Feishu review, or local `changelogs/vX.Y.Z*.md` generation plugins for release-it; the CI release path also no longer consumes the root `CHANGELOG.md`.

Note editing is infra's responsibility and lands directly in the runner shared directory's `latest.yml`. After all builds complete and infra finishes editing notes, the release owner releases through the `release:approve` manual gate; then `release:validate` automatically and uniformly checks six platforms' versions, non-empty notes, update YAML references, file sizes, and digests, and requires the remote manifest to contain exactly the four platforms `darwin-arm64`, `darwin-x64`, `linux-arm64`, and `linux-x64` with internal `platformArch` matching filenames. Only after integrity checks pass do platform upload jobs read the shared directory's latest content and upload.

Each time `build:remote:assets` collects the current version, it first cleans only the old `manifest-*.json` and `components/` in the shared release root, without touching the `macos-*`, `windows-*`, and `linux-*` directories written by parallel platform builds. This way same-version retries do not mix the previous remote manifest or components into the current candidate set.

## Key files

- `scripts/ci-collect-artifacts.mjs`: only collects and fixes base artifacts; no longer injects release notes.
- `scripts/validate-release-artifacts.mjs`: after approve releases and before upload, validates the integrity of six platforms and remote assets.
- `scripts/upload-oss.sh`: production uploads use `RELEASE_ARTIFACT_MODE=publish` and read the infra-edited manifest from the shared directory; a missing top-level `releaseNotes: |-` fails closed.
- `.gitlab/ci/50-release.yml`: `release:approve` confirms infra notes are ready, then `release:validate` provides the unified integrity gate, and platform upload jobs depend on validate.

## Failures and retries

- Infra has not yet written notes into the shared directory's `latest.yml`: approve must not be clicked; if released early, the validate stage rejects publishing.
- Any inconsistency in version, referenced files, size, sha512, the remote manifest's four-platform set, or remote components: the validate stage rejects publishing.
- A single platform upload failure: no rebuild needed; retry the corresponding upload job from the same shared candidate directory.
