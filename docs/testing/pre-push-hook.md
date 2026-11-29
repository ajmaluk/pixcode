# Pre-push Hook

Husky. `.husky/pre-push` Use the current PATH Node / pnpm in, execute `pnpm verify:pre-push`. Do not force reliance on mise, nor do you automatically install tools, stash workspaces or skip failed checks.

```text
Git push ref input → clean Git local env → workspace and target check
                                      → Remote target list consistency → lint → Outdated document wording → schema → Architecture tool testing → Changed architecture check → Affected project testing
```

- Suspended, unsustained or untracked changes prevent push; Ignore the Git ignored file.
- Hook Every non-deleted target is first parsed to committee, then to current HEAD Comparison; Note labels can point to HEAD; Delete ref can be checked by target, more ref by item.
- Hook Continue Pass PIXCODE_PRE_PUSH_STDIN Pass ref and SHA, structural inspection and engineering tests use real push baselines.
- Structure baseline priority: visible parameters or environment variables, CI variables, push remote SHA, upstream merge-base, default branch merge-base, HEAD. First priority. origin/staging. Actual achievement scripts/architecture/git-base.mjs.
- The invalid visible architecture baseline has failed. Project Test Remote SHA / First move merge-base / Manual upstream baseline semantics; The invalid baseline cannot be passed silently.
- Git local env must be cleaned and the temporary Git warehouse of the engineering test avoided mishandling the current warehouse.
- Checking the wording of an outdated document (`pnpm docs:stale-phrases:check`,`scripts/check-stale-doc-phrases.mjs`: When the rule has been changed, the old language is often left in other documents reproducing the rule. Script registration is invalid. Scanning. `docs/` and `apps/pixcode-cli/docs/` Markdown, when it occurs, fails and points to existing rules; `docs/plans/`,`docs/v4-refactor/` It's a history, not a check. The rule was changed by adding the old version to the registration form.
- Remote Target List Consistency Check (LET)`pnpm check:e2e-remote-targets`) Direct comparison of troop statement and disclosure JSON, does not depend on the impact chart. Only private Harness directories skip when they do not exist; The absence, damage or drift of the queue list prevents push and checks that the document is not rewrited.
- Any failure to check prevents push; Workspace inspections can also be performed independently scripts/check-push-worktree.mjs.

## Test Borders

App Single Test Pressed [Test Specifications](unit-test-quality.md) Decommissioned; No more rooting. test: unit, test: unit: affected, test: coverage or lint-staged Test entrance.

- Project: pnpm test: engineering < Document >, for an accurate list scripts/engineering-test-files.json.
- Project increment: pnpm test: engineering: affected --base < Start of the mission>;--dry-run The list of selected official dependents can be previewed. pre-push Use --scope push; Selecting only items, CLI/CUA Still at the independent entrance. (a) The full selection of skipping by existing rules and not passing them; Use pnpm for visible full volume test: engineering.
- Project execution tool returns: pnpm test: engineering-tools.
- Structure and delivery tool: pnpm test: architecture; schema: pnpm db: schema: check.
- Node Engineering Test: Node-test as per affected documents.
- CUA: pnpm --filter @pixcode/pixcode-cua test; Agent CLI Press apps/pixcode-cli/AGENTS.md Implementation.
- Desktops and browsers retain existing accesses and life cycles, which are not replaced by engineering checks.

The projectVitest uses an independent process to perform real IO tests to avoid the simultaneous distribution of Git, build and original modules. None of the tests were implemented, zero collections, platform jumps or environmental failures. Only affected engineering tests are run on a daily basis, with no default full volume.
