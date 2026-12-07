# Release changelog and "What's new"

Status: implemented with this change.

## Product rule

Every PixCode release publishes one changelog entry grouped by change kind: features, improvements,
and fixes. The entry is shown in three places that must agree:

1. `CHANGELOG.md` at the repository root for source users and release automation.
2. The website `/changelog` page, which lists every version from newest to oldest.
3. A "What's new" dialog in PixCode Desktop and Web the first time a user starts a build newer
   than the last version they acknowledged.

New installs do not see the dialog; their first launch records the running version as seen. A user
who updates from an older build sees the dialog once, with the release's grouped changes, a version
and date header, and a close control (X, Esc, or the acknowledge button). Dismissing it records the
running version for that client. Reopening the app does not show it again until a newer version is
seen.

## Source of truth

`docs/releases/changelog.json` is the only authored copy:

```text
versions[]
  version    required, semver-shaped, unique
  date       required, YYYY-MM-DD
  headline   required, one short line
  summary    required, one paragraph
  sections[] required, ordered
    kind     "features" | "improvements" | "fixes"
    items[]  required, non-empty list of user-facing statements
```

`pnpm release-notes:sync` regenerates the checked-in consumers:

```text
CHANGELOG.md
packages/shared/src/release-notes.generated.ts
site/src/data/changelog.generated.ts
```

`pnpm release-notes:check` fails when any generated file is stale. The shared module exposes the
typed data plus `getReleaseNotes(version)`; the site page and the in-app dialog read their generated
copy, so the dialog and the website can never drift.

## In-app dialog owner

`packages/ui/src/ReleaseNotesDialogController.tsx` owns the version gating and drives the existing
`packages/ui/src/root/PostUpdateReleaseNotesDialog.tsx`; it is mounted once by `Root`.

```text
Root mount
  -> current = PIXCODE_VERSION
  -> notes = getReleaseNotes(current)
  -> no notes: record current, render nothing
  -> stored version absent (new install): record current, render nothing
  -> stored version is current or newer: record current, render nothing
  -> stored version is older: open dialog
  -> user closes (X / Esc / Got it): record current
```

The existing desktop `onPostUpdateReleaseNotes` channel stays acknowledged by the main updater
contract and is not used to decide visibility: the dialog is a pure function of the running version
and the client's stored acknowledgement, which also covers Web reloads and builds whose update feed
has no notes payload. Release note content stays in English; the dialog chrome (title, section
labels, close, "View all releases") is localized.

## Failure handling

Storage failures (restricted WebView, private mode, disabled storage) must not break startup: when
reading fails the dialog stays closed for that session; when writing fails the dialog may appear
again next launch. Malformed stored values are treated as absent. The dialog never blocks app
startup, never starts a network request, and never triggers an update check.

## Acceptance

1. A build newer than the stored acknowledged version shows one "What's new" dialog with the
   release's grouped changes; X, Esc, and "Got it" all dismiss it and record the version.
2. A first launch, a relaunch on the same version, and a downgrade show no dialog.
3. The `/changelog` website page lists every version in `docs/releases/changelog.json` with the
   same headlines, dates, and grouped items.
4. `pnpm release-notes:check` fails if `CHANGELOG.md`, the shared module, or the site data differ
   from the canonical JSON, or if the newest entry does not match the root package version.
