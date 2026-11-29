# Shared Architecture Gate and AI Governance

## Goals

Architecture rules are a repository-wide shared capability and do not belong to any single business refactoring. All code changes pass through the same path:

```text
Code change → policy resolution → dependency graph and change closure → rule checks and ratchet → reading pack and report
```

Rules apply only to modules with `managed: true` (`managedOnly`); legacy modules remain unmanaged and are not constrained by structural rules. The guarantee that "new code must follow these constraints" comes from `unmanaged-new-file`: source files that are new relative to the comparison baseline and first committed after `global.newFilesEnforcedSince` must fall inside a managed module, otherwise they are blocked; untracked files are always treated as new. The effective date keeps long-lived branches from being retroactively judged and avoids branches writing legacy entries into the shared baseline and conflicting. Legacy violations enter a deterministic baseline; new violations block, and the baseline can be updated only through explicit commands and PR review.

### Legacy Admission for a Designated Upstream

`build:desktop:app` sets `GIT_DEPTH: "0"` at the job level so the Runner fetches the full history before the architecture check. A shallow clone truncates the ancestor chain and makes already-merged admission commits be misjudged as unmerged. This setting applies only to this job and does not change other jobs' fetch depth; the checker still strictly validates commit ancestry.

When merging an upstream that contains newer source but has not yet enabled new-file governance, the policy may register in `global.acceptedUpstreamCommits` the upstream `commit`, the full SHA of the pre-merge `previousHead`, and the acceptance `reason`. Both commits must exist locally and already be ancestors of HEAD; pre-commit validation also allows ancestors of Git's current `MERGE_HEAD`, so a `--no-commit` merge can be validated before committing. Branch names, abbreviated SHAs, missing objects, or commits not belonging to the current merge all fail the check, without automatically fetching or updating the policy. Admission covers only paths that exist in the upstream and did not exist before the merge; it does not expand modifications of pre-existing files into exemptions.

Classification applies only to `unmanaged-new-file`: a candidate file must already be tracked, exist at the same path in the designated commit, and have Git content and file mode in both the index and the working tree identical to that commit before it can be admitted as upstream legacy. Modified, renamed, new, and untracked files continue to require a managed module. Edits after a merge conflict also count as modifications; authors, commit messages, path prefixes, or dates do not substitute for content verification.

```text
Real push / CI change scope → new-file candidates
  → validate the fixed upstream commit is indeed merged
  → same path, index and working tree all identical to upstream: exempt only from new-module registration
  → other candidates: apply the new-module registration rule
Complete change scope → the original structural, dependency, cycle, type, and test checks
```

Admission does not change the push/CI comparison baseline, does not alter the changed closure, does not write violations to `.architecture-baseline.json`, and does not exempt other rules in managed modules; the original effective date is unchanged. When re-merging an already-registered fixed upstream, paths introduced by some admission commit in the past may match the as-is content of any registered upstream; they must still satisfy index, working tree, and mode all being identical. Later local edits require module registration again even if the path is no longer new relative to the push base. Acceptance covers as-is merges, repeated merge updates, conflict modifications, index/working-tree inconsistencies, renames, untracked files, later modifications, invalid commits, and other rules still blocking.

This round's own post-merge adaptations are closed out by responsibility: the project menu, drag preview, and project connection display belong to `project-sidebar`; workflow saving and project-ownership binding belong to `project-workflow`; the device connection wizard belongs to `remote-connection-flow`, keeping a single hook controller and its closure without splitting state by line count, and keeping the requestId/entry epoch and late-result discard rules. Storage startup adaptation belongs to the Host Worker and `project-storage`, child-session fact repair belongs to `task-facts`, and CLI subagent configuration parsing belongs to an independent pure configuration module. Only implementation boundaries and import locations are adjusted, without changing product flows, migration SQL, or attachment semantics; existing behavior cases continue to verify these public entry points.

## Specification Sources

- The root `architecture-policy.yaml` is the organization-level policy: module paths, layers, allowed edges, global thresholds, and exceptions.
- A module's `module.ts` is its local dependency declaration: `id`, `requires`, `provides`, and public entry points.
- The actual import graph is generated from source and cannot be maintained by hand.
- The feature graph describes only product capabilities and impact surface; it does not carry architecture gate responsibilities.

The policy file and module declarations must validate each other (rule `manifest-policy-mismatch`), forbidding modules not covered by the policy or unknown dependencies in module declarations.

Import edges are built by Node and TypeScript's real resolution: relative paths, `package.json` `imports` (`#src/*`), `tsconfig.json` `paths` (`@/*`), and workspace package names plus `exports` (conditional exports and `dist/` targets mapped back to `src/`). A 2026-09 review found the first version resolved only relative paths, so cross-package dependencies built no edges at all and module-dependency / deep-import / cycle / layer-direction were blind to `@pixcode/*` imports; this was fixed with regression tests.

Configuration reading uses TypeScript's JSONC parser, supporting block comments, line-end comments, and trailing commas while preserving globs inside strings.
Comments must not be stripped with regular expressions: `@/*`, `#src/*`, and later `src/**/*.ts` or script arguments like `cache-*/**`
would be misjudged as comments, making whole packages or path mappings disappear. Regression requires both alias forms to trigger real layer-direction violations.

## Rules

The rule engine checks layer direction, module dependency declarations, public entry points, circular dependencies, UI/Domain implementation boundaries, required module files, file and contract sizes, public method counts, and lint disables. The owner field is output with the report, and state-write authorization will connect to the same rule interface after the specific state modules complete their manifest declarations. Rule numbers and fix suggestions are maintained centrally in `scripts/architecture`, and AGENTS.md provides only the entry point.

## Commands and Execution

```text
pnpm architecture:check
pnpm architecture:check --changed
pnpm architecture:report
pnpm architecture:baseline:update
pnpm architecture:context <module-id>
pnpm architecture:adopt <module-id> --root <dir> [--layer domain|app|adapters|ui] [--owner <group>]
```

The `--changed` comparison baseline is selected in order: `--base <sha>` or `PIXCODE_PRE_PUSH_BASE` > CI merge-request variables (`CI_MERGE_REQUEST_DIFF_BASE_SHA`, etc.) > the remote sha from pre-push stdin > `@{upstream}` > the default branch merge-base (maintained by `scripts/architecture/default-branch.mjs`, preferring `origin/staging`) > `HEAD`. The report's second line prints the baseline actually used. A 2026-09 review found the first version used only `git diff HEAD`, so in clean CI checkouts and pre-push the diff was empty and the gate effectively checked only cycles; this was fixed.

`architecture:adopt` registers a directory as a managed module: it reverse-derives `requires` from real imports, generates the missing four-piece skeleton (`module.ts`, `contract.ts`, `contract.example.ts`, `CONTRACT.md`) without requiring or generating App unit tests, registers it in the policy file, and preserves comments. Its reason to exist is making "registering a module" cheaper than "bypassing the rules".

Local and CI use the same checker. `--changed` resolves the complete dependency graph but blocks only on this change and its necessary impact closure; global policy, circular dependencies, and baseline growth are always checked. CI must not automatically refresh the baseline; `baseline:update -- --changed` replaces only entries inside the change closure and does not discard records outside it. File paths in violations and the baseline are posix paths relative to the repository root, stable across machines. The checker's own regression test is `pnpm test:architecture`, wired into `verify:pre-push` and CI's lint task.

### Git File Enumeration and CI Caches

On 2026-09-10, the macOS packaging task failed at the file enumeration stage: the Runner-retained `.electron-builder-cache` was not Git-ignored, and `git ls-files --others --exclude-standard` output exceeded `execFile`'s default buffer. The fix is owned by the existing change-collection entry point in `scripts/architecture/index.mjs`, without changing business modules, policy, or baseline.

- The root `.electron-builder-cache/`, `.electron-cache/`, `.pnpm-store/`, and `.npm-cache/` are CI persistent caches and are added to `.gitignore`; CI's cache paths and cleanup-exclusion settings are retained, rather than solving this by deleting caches every time.
- Tracked files still compare against `HEAD`, and untracked files still obey Git ignore. Both commands use NUL-delimited streaming output, avoiding fixed `maxBuffer` caps and neither trimming path whitespace nor corrupting non-ASCII filenames.
- The collection entry point merges and deduplicates filenames; when a Git process fails it rejects the check and does not treat failure or partial output as an empty change passing. No caches, versions, or background processes are added, and CI comparison-baseline semantics are not modified.

```text
Git diff / untracked file enumeration
  -> stream-parse NUL-delimited paths
  -> merge and deduplicate after both processes succeed
  -> the existing architecture check
Any Git failure -> check fails
```

Verification uses a temporary Git repository covering more than 1 MiB of untracked and tracked changes, cache ignores, special paths, and Git failure propagation. This affects only development / CI checks and involves no product UI, runtime, or persisted-data migration.

## Agent Workflow

The [architecture-governance skill](../../.agents/skills/architecture-governance/SKILL.md) applies to code changes; pure documentation tasks skip it. Before a code change, identify the expected modules and check the current baseline; re-check after the change. For cross-module changes, state-ownership changes, or unclear contracts, generate an `architecture:context` reading pack; for local changes with clear contracts, read only the related contracts, specs, and tests. Spec, verification scope, and completion conditions uniformly follow the [root AGENTS.md](../../AGENTS.md) and are not redefined in this file.

Reading packs are generated from code and policy and contain the target module's `module.ts`, `contract.ts`, examples, short CONTRACT.md, direct dependency contracts, owner, and allowed edges, without copying complete implementations.

## Rollout Order

First establish the policy, dependency graph, baseline, and report mode; then enable high-confidence structural rules; next validate contract, module manifest, and reading packs with Project/Session as the complete exemplar; finally extend to workspace identity, identity, model, automation, plugins/MCP, and other domains. A separate gate must not be copied for a single domain.

## Explicit Boundaries

Do not introduce unverified generic IoC/Event Center, do not maintain a second hand-written OWNERS dependency graph, do not let the feature graph double as policy, and do not perform a one-time whole-repository migration. Layer code volumes need not be balanced; acceptance focuses on whether decision points, boundaries, races, and reading scope converge.

## Todo103 Integration Boundaries

The policy module catalog must include `packages/provider/src` and `packages/provider-node/src`, split out by the current refactoring, so the checker can discover the source and generate the corresponding reading packs. Keep the same unmanaged registration as this round's other legacy modules; do not expand the merge into a whole-repository contract/manifest migration, and do not automatically refresh the baseline. Zero violations under the current `managedOnly: true` means only that enabled rules reported no errors; it does not prove all legacy cross-domain dependencies passed mechanical checks, and the Provider/Selection intersection still undergoes manual bidirectional review.

The CLI's independent lint likewise treats legacy `max-lines` by designated-upstream as-is files: after running each package's original oxlint arguments, it admits only that diagnostic for files whose path, content, and mode in the fixed commit all match the index and working tree. Other lint rules still block; files modified on this branch, new files, and missing/unmerged upstream commits receive no admission. The admission list is generated from Git each time, with no per-file line-count baseline maintained and no disables written into source.

The CLI's `lint` entry point enumerates the oxlint commands declared in packages/tools, preserving each package's cwd, arguments, and configuration. Non-oxlint commands or unparseable output fail explicitly and cannot silently skip new packages. Results report both the admitted legacy line-count diagnostics and the still-blocking errors.

Overlong CLI session storage, migration, gateway, and startup assembly keep their original implementations and are not split into method fragments sharing all internal state. Protocol-independent model context and residency leases go to the session-execution public entry point, eliminating V4's reverse dependency on the old protocol directory; the original runtime and records remain the state owners.

### Line-Count Rule (2026-10-10 Decision)

The default cap for ordinary source is adjusted from 400 to 800 lines. Module registration, dependency direction, public entry points, circular dependencies, and contract checks remain strict; files must not be split into fragments sharing all internal state to satisfy the line-count metric.

CLI files that already existed in this integration and exceed 800 lines, and the existing remote-connection hook moved into a module, are registered in the root `.oxlintrc.json` by exact path as line-count warnings, retaining the diagnostics while allowing commits. Other files exceeding 800 lines still error, and other lint rules are not downgraded. Line-count legacy in designated-upstream as-is files is still admitted through fixed-commit content verification, without directory-level exemptions.

The remote-connection hook's original line-count disable becomes an exact-path warning; the architecture gate registers only that file's line-count exception, while module dependencies and other rules still execute.
