# Contributing to PixCode

Thanks for helping. PixCode is an Apache-2.0 fork of PixCode; the fastest way to get a change
merged is to keep it small, explained, and verified.

## Before you start

- Read [AGENTS.md](AGENTS.md) — it defines the architecture rules, logging rules, and the
  verification commands this repository expects.
- For behaviour changes, add or update the spec in `specs/` first. Say what the product rule is,
  who owns the state, which interfaces change, and how it will be verified.
- Never commit credentials, tenant URLs, or customer data. Real keys belong in the gitignored
  `.env.local`.

## Environment

`mise.toml` pins Node.js 24.14.0; pnpm 10.33.2 is required.

```bash
pnpm bootstrap   # install dependencies and prepare local runtime assets
```

## Checks that must pass

```bash
pnpm typecheck
pnpm lint
pnpm architecture:check --changed
pnpm exec oxfmt --check <files you touched>
```

`pnpm fmt:check` currently reports pre-existing formatting drift in files unrelated to your
change; format the files you touch instead of reformatting the repository.

Tests: use the entry point of the package you changed (`pnpm test:engineering <file>` for
engineering tests, the CLI/CUA suites for those packages). Do not add app-level unit tests that
the testing policy retires.

## Commits and pull requests

- Conventional commit subjects (`feat:`, `fix:`, `chore:`, `docs:` …).
- One logical change per pull request; include the verification you ran and its real result.
- Bug fixes need the trigger scenario, the root-cause evidence, the mechanism of the fix, and the
  regression coverage. Unknown root causes stay labelled as unknown.
- Do not reintroduce upstream PixCode trademarks, icons, or marketing assets. Attribution lives in
  [NOTICE.md](NOTICE.md) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md); keep both intact.

## Licensing

By contributing you agree your work is licensed under Apache-2.0, the license of this repository.

## Code of conduct

Participation is covered by [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
