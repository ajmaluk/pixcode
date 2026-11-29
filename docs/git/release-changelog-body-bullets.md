# Release changelog body bullets

Updated: 2026-05-08

`npm run release` uses `release-it` to generate the version changelog. The release configuration moved to `.release-it.mjs` because the `writerOpts.transform` and templates of `@release-it/conventional-changelog` require JavaScript functions, which JSON configuration cannot express.

Generation rules:

- Commit headers continue to be grouped by Conventional Commits; for example, `feat` goes into `Features` and `fix` into `Bug Fixes`
- Standalone bullets in the commit body shaped like `- xxx`, `* xxx`, or `+ xxx` are appended under that commit entry
- Non-bullet paragraphs do not enter the changelog
- `BREAKING CHANGE` / `BREAKING-CHANGE` remains handled by the conventional changelog notes mechanism and is not output as an ordinary body bullet

Example:

```text
fix(web-remote): harden mobile reconnect flow

- add safe home-only services
- extend workspace reconnect timeout
```

generates:

```md
- **web-remote:** harden mobile reconnect flow ([38dd68b](...))
  - add safe home-only services
  - extend workspace reconnect timeout
```

Related implementation: `scripts/release-it/changelog-writer.mjs`.
