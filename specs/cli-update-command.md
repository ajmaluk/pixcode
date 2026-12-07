# PixCode CLI update command

Status: implemented with this change.

## Product rule

The installed PixCode CLI distribution owns its own updates. It is installed as
`<install-root>/releases/<version>/...` with `<install-root>/current` pointing at the running
release. `pixcode update` checks the configured distribution feed, downloads the latest release,
verifies its SHA-256, and atomically switches `current`; the running process keeps the old code and
the next launch uses the new release.

`/update` is the in-session CLI entry for the same workflow. It defaults to checking and installing,
while `/update check` is check-only and `/update install` is explicit. `pixcode update --check`
mirrors the check-only path for scripts. The slash form is handled by the command center in TUI and
by the local route in headless `--prompt` mode, so it never builds an app or starts a model turn;
an unsupported environment exits nonzero with the explanatory message.

The CLI distribution updater is not the Source Server updater. A Source Server installation uses
the Server CLI's own `pixcode update` / `update --from-archive` semantics against
`~/.pixcode/server`. A Desktop-bundled Agent and a source checkout do not self-update; `/update`
tells the user to update PixCode Desktop or install the CLI distribution instead.

## Interfaces

```text
latest.json
  version    required, safe path component
  tarball    required, basename inside releases/<version>/
  sha256     required, 64 hex characters

pixcode update [--check] [--json]
/update [check|install|help]

Distribution metadata:
  <release>/package.json.distribution.baseUrl   default feed base URL
  PIXCODE_DIST_BASE_URL                         explicit override
```

The release tarball must contain `pixcode/package.json` with `name: "pixcode-runtime"` and a version
equal to the manifest, plus `agent/pixcode.cjs`, `agent/provider/pixcode-builtin.json`,
`bin/pixcode.mjs`, `server/entry-http.js`, and `web/index.html`. Every archive member must stay
inside the `pixcode/` top-level directory; the updater lists the archive and rejects absolute
paths, `..` segments, and any member outside that root before extraction. The installer applies the
same member check and verifies the same required files plus `package.json` name/version before it
switches `current`. A release directory already present at the target version is never overwritten.

## State owner and event order

```text
pixcode update
  -> detect managed release + current symlink + feed base URL
  -> fetch latest.json
  -> compare current release version with latest
  -> update available: acquire <install-root>/update.lock
  -> re-read the version behind current (another updater may have finished)
  -> not newer anymore: report already installed, exit 0
  -> fail fast if releases/<latest> already exists
  -> remove .incoming-* / .current-* leftovers from interrupted runs
  -> stream tarball to a temporary file, verify SHA-256
  -> list archive members, reject paths outside pixcode/
  -> extract into releases/.incoming-<id>
  -> verify release layout and metadata
  -> rename to releases/<latest>
  -> create .current-<id> symlink, rename over current
  -> release lock, remove temporary files
  -> report that the next launch uses the new release
```

`latest.json`, the tarball name, the version, and the SHA-256 are remote input and are validated
before any installation write. The updater never downgrades: the post-lock re-read covers a second
updater finishing between the check and the lock. Concurrent updates fail on the lock instead of
racing.

The lock record stores the owner PID and start time and is written in one create-with-content call,
so a reader never mistakes a starting updater for an abandoned lock. A lock is broken only when the
owner PID is dead, the record is older than the maximum install duration, or the unreadable record
has outlived its grace period; the break re-stats the lock and only removes the file it observed.
Releasing never deletes a lock another process has taken over.

## Acceptance

1. `pixcode update --check` reports current/latest and does not write release files.
2. `pixcode update` downloads and verifies a newer release, switches `current`, and leaves the
   previous release intact.
3. A bad SHA-256, invalid manifest, unsafe archive member, missing provider config, existing target
   release, or non-current runtime leaves `current` unchanged and cleans temporary files.
4. A live lock blocks a second updater; a lock from a dead process, or one older than the maximum
   install duration, is reclaimed without deleting a lock another updater just acquired.
5. `/update`, `/update check`, and `/update install` are visible in CLI slash help and TUI
   suggestions; headless `--prompt "/update …"` answers locally without creating an app; `/update`
   in Desktop opens Settings -> Software update instead of starting a CLI update.
6. Source checkouts, Desktop-bundled Agents, Web/mobile, and Source Server installations keep their
   existing update owner and receive an explanatory response instead of a broken update.
