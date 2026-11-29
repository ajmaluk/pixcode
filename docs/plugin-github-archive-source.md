# Public GitHub Plugin Source Git-Free Installation Specification

## Status

- Date: 2026-08-06
- Baseline: `origin/staging`
- Decision: Public GitHub HTTPS sources preferentially use GitHub Archive; Git is not bundled inside Desktop or Agent packages.

## Problem and Root Cause

Current Marketplace and plugin entry `github`, `git`, legacy `url`, and `git-subdir` sources eventually all
enter `execFile("git", ...)`. This makes plugin management capability implicitly depend on the host running the PixCode Agent having Git installed:

- Desktop local workspace depends on local Git;
- standalone CLI depends on Git on the CLI's host;
- SSH, WSL, and Docker workspaces depend on Git inside the remote Agent Host, not Git inside Desktop.

Startup discovery, enable/disable, and session injection for installed plugins only read the local installed cache and do not themselves need Git. The problem belongs to
a design gap at the "remote source materialization" boundary and should not be solved by adding special branches in UI, Desktop main, or relay.

## Goals

1. All anonymously readable `github.com` HTTPS Marketplace and plugin sources can still refresh,
   validate, describe, install, and update when the system has no Git.
2. GitHub Archive shares download, limits, secure extraction, and proxy capabilities with existing explicit ZIP, but does not confuse the two integrity semantics:
   explicit ZIP validates `sha256`, while GitHub Archive binds Git `sha` / `commit` / `ref`.
3. Marketplace snapshot and installed plugin cache always retain a complete,
   offline-readable old version before and after failure, cancellation, or process abnormality.
4. Batch refresh isolates failures by Marketplace; one source failing cannot block other sources or delete the last successful snapshot.
5. Private repositories, SSH, non-GitHub Git services, and sources that truly need advanced Git semantics continue to use system Git; when Git is absent, return
   a structured, actionable diagnostic.
6. The same adapter implementation takes effect on macOS, Windows, and Linux, and in Desktop local, standalone CLI,
   and SSH/WSL/Docker Agent Hosts.

## Non-Goals

- Do not bundle or download a Git executable, and do not introduce libgit2/isomorphic-git.
- Do not create a new credential protocol for private GitHub tokens/SSH keys.
- Do not change plugin enablement, Hook trust, MCP, Skill, Subagent, or session injection semantics.
- Do not sink plugin business state into Desktop main, remote relay, or mobile clients.
- Do not implement an integrated distributed transaction across multiple JSON files/directories; each replaced target uses a same-directory recovery marker and
  deterministic backup, recovering the commit window before the next state load or plugin discovery.

## Target Chain

```text
Settings / CLI command
        |
        v
plugins protocol -> workspace Agent Host (local / SSH / WSL / Docker)
        |
        v
source classifier
        |
        +-- public github.com HTTPS / github shorthand
        |       |
        |       v
        |   pin = sha/commit > ref > HEAD
        |       |
        |       v
        |   GitHub Archive REST zipball (HTTPS -> codeload redirect)
        |       |
        |       v
        |   bounded download -> secure extract -> semantic validation
        |
        +-- private/auth/SSH/non-GitHub/submodule/LFS
                |
                v
             system Git
                |
                +-- unavailable -> structured actionable diagnostic

validated source tree
        |
        v
same-volume staging copy
        |
        v
write transaction marker
        |
        v
target -> backup ; staging -> target ; authority JSON writes transactionId
        |                         |                    |
        +------ failure ----------+--> backup -> target rollback
                                                   |
                                                   v
                                  finalize removes backup + marker
        |
        +------ process exit -----> next read cross-checks authority generation

startup / discovery / enable / session injection
        |
        +----------------------------> installed cache only (no HTTP, no Git)
```

## Source Classification and Pin

### GitHub Archive Candidates

The following sources preferentially use Archive when the repository URL can be normalized to `https://github.com/<owner>/<repo>[.git]` and the Marketplace
does not declare `sparsePaths`:

- Marketplace `{source:"github", repo, ref?, path?}`;
- Marketplace `{source:"git", url, ref?, path?}`;
- plugin entry `{source:"github"}`, `{source:"git"}`, `{source:"url"}`,
  `{source:"url", type:"git"}`, `{source:"git-subdir"}`.

Only HTTPS URLs for `github.com` / `www.github.com` and `owner/repo` shorthand are accepted. SSH, `git://`,
URLs with userinfo, and other hosts do not enter Archive routing. The repository URL must parse exactly owner and repo, rejecting
extra tree/blob page paths.

Archive ref selection order is fixed as:

```text
source.sha || source.commit || source.ref || "HEAD"
```

`sha` / `commit` are Git object identities; `ref` and `HEAD` may change with the remote. Neither equals the SHA-256 of ZIP bytes
and cannot be written to or reused as the `sha256` field.

### System Git Routing

The following sources retain system Git:

- SSH, non-GitHub hosts, URLs with credentials or requiring authentication;
- Marketplaces declaring `sparsePaths`; Archive has not yet implemented path projection equivalent to Git sparse checkout and
  cannot first download the whole repository in a way that breaks existing large-repository availability;
- Archive returns 401, 403, or 404, which may indicate a private repository or one not anonymously readable;
- The extracted target path is confirmed to depend on a submodule, or the target plugin file is a Git LFS pointer;
- Legacy sources that cannot be safely and unambiguously normalized to a GitHub repository.

Archive timeout, connection failure, 5xx, limit, or security validation failure does not automatically switch to Git, avoiding repeated execution of the same network/malicious-package error
as another unpredictable path. Only classifications that "need Git semantics/authentication" fall back.

When system Git is absent, the diagnostic code is `plugin_git_unavailable`, and the message must explain: the source, why that source needs Git,
and the recovery method of installing Git on the current Agent Host or switching to public GitHub HTTPS/explicit ZIP.

## Download and Extraction Safety

When GitHub Archive and explicit ZIP GET downloads encounter connection reset (`ECONNRESET` or native fetch
`UND_ERR_SOCKET`), they wait a cancellable 250ms and then retry only the current URL once. Each redirect recalculates the proxy
and follows the rule of clearing custom headers across origins. Before retry, no plugin directory is written or activated; after final download success, the
original digest, size, and extraction validation still complete. Certificate errors, cancellation, timeout, HTTP errors, and content validation failures do not automatically retry and do not
bypass proxy or certificate validation. Persistent connection interruption still returns a source diagnostic, and the old cache remains unchanged.

GitHub Archive uses the official `repos/{owner}/{repo}/zipball/{ref}` REST endpoint and reuses
the underlying HTTP ZIP materializer in `zip-source.ts`:

- Remote allows only HTTPS; test fixtures allow only loopback HTTP;
- Uses the unified proxy/CA/NO_PROXY network environment;
- At most 5 redirects, and custom headers are not forwarded across origins;
- Archive maximum 100 MB, extracted maximum 250 MB, at most 20,000 entries, single file maximum 50 MB;
- Rejects zip-slip, absolute paths, symlinks, and special files;
- GitHub Archive automatically strips the unique top-level directory, then resolves plugin or Marketplace `path` inside it;
- `sparsePaths` does not enter Archive routing and continues to be executed by system Git sparse checkout.

Explicit `{source:"url", type:"zip"}` continues to enforce `sha256`. GitHub Archive does not require an archive SHA-256,
but if the source provides a commit pin, the download URL must bind that commit.

## Atomic Cache Activation

Marketplace snapshot and installed plugin cache share the following directory commit protocol:

```text
prepare:  target parent/.<name>.stage-XXXXXX
validate: manifest inside stage, target path, version, and compatibility checks pass
intent:   write .<name>.transaction.json (owner + transactionId + authorityPath)
commit:   target -> .<name>.backup
          stage  -> target
state:    known/installed JSON records the same cacheTransactionId
cleanup:  delete backup and transaction marker
rollback: when the second rename fails, backup -> target
recovery: if authority contains transactionId retain target, otherwise restore backup
```

- staging and target must be in the same parent directory, ensuring rename does not cross filesystems;
- The backup name is deterministic, and the transaction marker records the same-directory stage name, process owner, transactionId, and authoritative state
  file; recovery code refuses to clean paths that do not match that target prefix;
- Cancellation before commit: delete staging, old target unchanged;
- After commit starts, cancellation is no longer treated as failure; activation and state recording complete, avoiding "new directory effective but installed record not written";
- Cleanup failure only records/appends diagnostics and does not roll back the successfully installed new version;
- When an ordinary read finds the owner still alive, it does not execute recovery: before authoritative state records transactionId it reads backup, after recording it reads
  target; therefore overview/runtime discovery will not seize the writer's rollback resource or see cross-generation state;
- After process exit, recovery reading uses the same `cacheTransactionId` in `known_marketplaces.json` / `installed_plugins.json`
  as the commit criterion: if present, retain the new target; if absent, restore the old backup (for first installation, remove
  the not-yet-committed new target);
- When asynchronous runtime discovery encounters residue from a dead transaction, it likewise first executes the above recovery, then hands the target path to the session.
  It cannot directly return backup: the session will hold Skill/Hook/component paths for a long time, and later detail reading or installation triggering recovery would rename backup
  to target, immediately invalidating paths in the session; the normal path with no residue does not enter recovery;
- JSON state files on platforms supporting overwrite rename directly execute same-directory atomic replacement; when the Windows target already exists, use the same
  deterministic backup + pre-read recovery protocol;
- Synchronous read entries for `known_marketplaces.json`, `installed_plugins.json`, Marketplace manifest, and installed cache
  all resolve the readable generation, so active commit and process-exit windows are not interpreted as source or plugin deletion;
- Marketplace refresh first fully loads and validates the source, then activates the snapshot; any download/parse error does not touch the old snapshot.

## Marketplace Refresh State

`KnownMarketplaceRecord` adds optional `lastRefreshFailure`:

```ts
interface MarketplaceRefreshFailure {
  code: "plugin_git_unavailable" | "plugin_archive_fetch_failed" | "plugin_marketplace_invalid";
  message: string;
  failedAt: string;
}
```

- Single-market refresh failure: save the failure, retain original `lastUpdated`, `pluginCount`, and snapshot;
- Batch refresh: continue refreshing other markets, return successful summaries and failure diagnostics;
- Next success: clear `lastRefreshFailure`, update `lastUpdated`;
- `plugins/overview` returns the failure so UI can still display it after reload/restart rather than retaining only a one-time toast;
- Installed cache and Marketplace availability are separated; source failure or removal does not affect installed plugin operation.

## Protocol and UI Behavior

- `pixcodePluginMarketplaceSummarySchema` adds optional `refreshFailure` without breaking old Agent payloads;
- `plugins/marketplace/update` uses existing optional `diagnostics` to return partial failures;
- The UI update operation must check error diagnostics and, after reloading overview, retain the Marketplace's
  `refreshFailure`; partial failure returns false, writes the shared store error state, and displays
  message/failedAt on the Marketplace source row; batch refresh must display successfully updated sources even when partially failed;
- Update entries in both new and old UI stores follow the same partial-success semantics; legacy `usePlugins`, even if retired, cannot
  report an error diagnostic as success;
- Source materialization errors uniformly remove URL username/password at the diagnostic generation boundary and clean URL userinfo in nested network
  causes; persistence, logs, protocol, and UI no longer each handle sensitive information separately;
- New diagnostic codes: `plugin_git_unavailable`, `plugin_archive_fetch_failed`; other manifest/dependency errors continue using
  existing diagnostic codes.

## Cross-Client and Remote Boundaries

- Source classification, download, extraction, Git fallback, and atomic activation all live in the pixcode-cli adapter;
- Desktop/Web/mobile call only through the typed plugin service and current workspace Agent Host;
- Remote workspace continues using `workspaceIdentity` / `remoteSessionId` to select the authoritative Agent and does not create a separate runtime;
- Remote plugin source archive sync is another path that "transfers a locally materialized directory to the remote"; this feature does not delete it;
- This change does not alter desktop `continuous` and mobile `replayable` session/task delivery.

## Acceptance and Test Order

Write failing tests first, then implement:

1. Loopback GitHub Archive fixture + PATH without Git: Marketplace add/update and plugin install succeed;
2. `sha/commit > ref > HEAD` URL selection and plugin `path` / `git-subdir` parsing;
3. Private-semantics fallback returns `plugin_git_unavailable` when Git is absent;
4. Archive network failure does not mistakenly fall back to Git;
5. When one Marketplace refresh fails, another succeeds, and old snapshot and failure state are retained;
6. Next success clears failure;
7. A public GitHub Marketplace declaring `sparsePaths` sends no Archive request and retains system Git sparse routing;
8. When a plugin subdirectory inherits ancestor `.gitattributes` LFS rules, it must fall back to Git;
9. Simulate active-read, uncommitted-exit, and committed-exit windows, reading or recovering
   state, Marketplace, and installed cache by authority transaction generation;
10. Marketplace partial refresh failure still reloads successful sources, while the store returns false and the page displays the persisted failure;
11. Both legacy and current UI stores return false for error diagnostics;
12. Git sources with URL userinfo and nested Archive causes do not write username/password into failure diagnostics;
13. When installation copy/rename injection fails, old cache and installed record are retained;
14. Explicit ZIP SHA-256, security limits, and path-protection regression;
15. Startup discovery still loads installed cache when PATH has no Git and network is unavailable;
16. Focused tests, `pnpm typecheck`, `pnpm lint`, then a real public GitHub smoke test.

Corresponding lifecycle cases: `PLM-LC-011 no-git-github-archive`,
`PLM-LC-012 isolated-refresh-atomic-cache`.
