# MR, Version, and Dynamic Configuration Delivery

This page explains how template/model configuration is delivered; it does not authorize maintainers to auto-release. Creating an MR, merging, releasing a version, and changing the online configuration pointer are distinct actions, each keeping its own result and responsibility.

## Git and MRs

The production configuration is the only editing source; the test configuration and necessary docs/tests are submitted in the same MR. Content changes use a new revision; both environment files keep the same revision, with content derived per environment. After a merge conflict, re-check the latest upstream revision — do not merely resolve the text conflict while reusing a version number already occupied by different content.

An MR description lists at least template and model additions/deletions, default enable/disable, concrete capability/Map/URL differences, production/test derivation results, official evidence, real verification and its gaps, impact on existing instances/selections, delivery method, and rollback plan. Content is organized in these five sections:

| Section            | What this domain should explain                                                                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TL;DR              | The concrete problem and the behavior after the change; real file counts and added/deleted lines                                                                                                              |
| Goals              | Background, prior behavior, the entry points/models integrated or corrected, design intent, and acceptance conditions; bugfixes attach root-cause evidence, feedback links, and this directory's work records |
| Change scope       | Actual changes to production/test configuration, code, tests, and this directory's specifications and inventory, plus non-goals                                                                               |
| Verification       | Actual commands and results, the Key/region/plan/protocol matrix, unverified items; regression cases for bugfixes, with evidence for interaction changes                                                      |
| Risks and rollback | Existing instances, personal overrides, target client versions, rollout method, and recovery plan                                                                                                             |

Commit titles use `<type>(<scope>): <subject>`, for example `docs(provider)` for documentation cleanup; content changes are distinguished from pure documentation. File scale comes from `git diff --shortstat origin/staging...HEAD`, and the description contract follows the repository's `pixcode-mr` skill — do not fabricate root causes, feedback links, or verification results.

Create/update MRs with the repository's `pixcode-mr` tool: on a clean feature branch, first run `python3 .agents/skills/pixcode-mr/scripts/pixcode_git_workflow.py setup` to check authentication, write the five-section description to a temporary UTF-8 file, then run `python3 .agents/skills/pixcode-mr/scripts/pixcode_git_workflow.py mr --description-file <description-file> staging`. The tool preserves push hooks, finds an MR with the same source/target, and creates one only when missing. Check the real MR URL returned; generating only a prefilled link does not count as successful creation. Body changes to an existing MR must also be updated via glab and verified. On authentication failure, keep the local results and do not write credentials into the description or commands.

Ordinary catalog changes go through configuration MRs; new protocols, Access, Adapters, Logo resources, or UI behavior need corresponding code and tests — do not skip checks on the grounds that it is "just a model update". Changes lacking a Key clearly keep real-API pending-verification items in the MR, with default enablement decided by maintenance-scope principles; a missing Key is not an extra exception-approval matter.

## Choosing a delivery method

| Situation                                                                                                                               | Delivery method and conditions                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Routine template/model maintenance                                                                                                      | Ship the complete configuration with a product version, verifying the final package resources                                               |
| Uses only fields, protocols, and capabilities the target client already supports, with a genuine need to update the catalog/rules early | Dynamic configuration may be evaluated; it still comes from reviewed Git content and final-file verification                                |
| New Schema/Access/protocol, Adapter behavior, image resources, or UI capability                                                         | Deliver client capability first; do not just push JSON to old clients                                                                       |
| Live content is wrong                                                                                                                   | Corrected content is released at a higher revision; fix the Git/package baseline at the same time so the two paths do not diverge long-term |

Equal `schemaVersion=1` does not prove all old clients understand new fields, values, or Maps. Before a dynamic update, confirm the actual decoder, Adapter, and known behavior for the target product version/platform; do not verify only on a development branch. Canary rollout, version routing, executors, and permissions follow the actual control plane; this repository provides no one-click configuration release/auto-rollback tool that may be assumed to exist.

## Delivery with a version

1. The merged production source and derived test source each pass checks.
2. Build with the real `PIXCODE_ENV` and check the revision, hash, and target templates of the actual packaged/embedded content, not just the source. For environment source selection, Desktop/CLI/SEA/Server resource locations, and cache requirements, see this directory's [configuration specification](./configuration.md#template-and-model-rule-configuration-specification).
3. Record the product version containing the commit and the test/production artifacts, and confirm the configuration the target Host adopts after install; an existing valid cache at a higher revision may keep taking precedence, so do not infer effectiveness from a package upgrade alone.
4. Per this change, check newly added instances and existing inheriting instances, personal overrides, and actual model requests. Record uncovered platforms/remote modes.

## Dynamic rollout when necessary

Existing clients use a two-stage download: the control plane's `/api/v1/client/configs` returns `data.configs.builtin_provider_config_json` by app_version/platform; that field is an HTTP or HTTPS download URL whose content is the complete Release. A missing field means no release this time and does not clear existing configuration.

```mermaid
sequenceDiagram
    participant M as Maintainer/Publisher
    participant C as Control plane and CDN
    participant H as Host or standalone CLI
    participant R as Registry
    M->>M: Verify Git content, target clients, final file, and hash
    M->>C: Upload a new versioned URL
    M->>C: After download comparison succeeds, update the corresponding environment/version pointer
    H->>C: Get the URL and download the complete Release
    H->>H: Validate the version and atomically update Active
    H->>R: Publish the complete combination once Account and Builtin versions align
    M->>H: Verify the adopted revision and actual newly created Model requests
```

Operating order:

1. Confirm necessity, target clients/platforms, production or test environment, release responsibility and authorization, and record the previous content and recovery plan.
2. Prepare the final file from the Git content to be delivered, run Decoder, completeness, and this round's rule/request verification on that file, and record its hash. Production and test are verified and delivered separately; the two files at the same revision must not be mixed.
3. Upload a **new URL**, verify the hash/complete content after download, then switch the corresponding control-plane pointer. Do not overwrite a long-cached old URL, and do not hand-edit JSON online temporarily to bypass Git.
4. Verify actual clients' download results, Active revision, complete Registry, and requests from subsequently created Models. A successful download is not successful adoption, and page-list changes do not mean all callers are updated.
5. Watch affected entry points for authorization issues, parameter rejections, tool streams, and user feedback; recover per the boundaries below. Record adoption evidence and update the work item's delivery state.

Production, test, App Hosts, and standalone CLIs share the downloader, all allowing HTTP / HTTPS; production delivery uses the maintainer-configured HTTPS address, with HTTP kept for scenarios such as temporary testing; clients do not force-route by environment. URLs allow no userinfo, follow no redirects, and carry no account Token/Key; the two requests share a 20-second total budget, and the body is limited by actual bytes to 10,000,000. The [download implementation](../../packages/provider-node/src/pixcode-builtin-download.ts) governs; do not copy a second release client.

HTTP support is a client-code capability; changing remote JSON cannot lift an old client's HTTPS restriction. Before releasing an HTTP address, confirm the support scope by client version. This round adds no environment switch and does not auto-switch protocols. HTTP download failure retains valid local configuration just like HTTPS.

Verification record from before the test retirement merged on 2026-10-28 (the related App unit tests are now retired; desktop E2E and CLI tests remain): 28 shared download-boundary and failure-retention checks and 12 standalone CLI Registry checks passed; a real HTTP socket covered body-timeout cancellation and a subsequent successful download. Desktop BR117-F01 verified that after an HTTP download request actually arrived and returned 500, Team switching and Start model selection still succeeded. No configuration content or revision was changed, and no online download address was switched.

## Effectiveness and recovery boundaries

- At startup, among compatible valid packaged/Active candidates, the higher revision is chosen; online lower versions are ignored, same version with same content is unchanged, and same version with different content is rejected. A same-number cache content conflict at startup falls back to the trusted packaged candidate.
- Provider and Model rules are replaced as a whole; structural validity does not guarantee business correctness. Download failure retains the baseline, with no promise that erroneous business configuration rolls back automatically.
- The Host/standalone CLI owns refreshing, checking once a minute. After success, the download interval takes the first-hop response's `clientConfigRefreshIntervalSeconds` (60–3600 seconds, default one hour), timed from the start of the round, with a 5-second tolerance on the due judgment; configured at 60 seconds, it actually refreshes once a minute. Failures back off exponentially by the minute up to one hour. Manual force bypasses the due limit but not a valid lease; when an ordinary refresh is in flight in the same process, force waits for it to finish and then force-refreshes once (the in-flight ordinary refresh may reuse the URL and skip the CDN), and concurrent forces merge into that one.
- The first hop is requested every round; when `builtin_provider_config_json` equals the last successfully downloaded URL and less than one hour has passed since the last download, the CDN is skipped and the round is recorded as unchanged. The "one hour" and the due judgment use the same 5-second tolerance, otherwise a round arriving slightly early at a one-hour interval would defer another hour. The CDN is re-downloaded when the URL changes, after more than one hour, or on manual force. The control file additionally records `releaseUrl` and `releaseDownloadedAt`; when missing, it downloads as needed without affecting revision judgment. Publishing new configuration therefore requires a new URL (see step 3 of the operating order above), otherwise it takes effect only after up to one hour.
- The cache is isolated by platform, App version, and control-plane Endpoint; changing the CDN URL does not reset the source version. Test/production content consistency cannot be judged by equal revision alone.
- Managed Workers do not download independently; mobile uses the target Host. When Builtin and Account are not aligned, the previous complete Registry is retained; states must not be published mixed.
- Personal intent is not overwritten, and existing execution Models do not change in place; do not promise that current requests or all existing runs switch immediately.
- Rollback releases **a higher revision carrying verified old behavior/corrected content**. Merely pointing the URL back to a lower revision cannot roll back already-upgraded clients; client-code incompatibility requires a corrected client or a verified delivery restriction.

Implementation references: [Release Source](../../packages/provider-node/src/pixcode-builtin-provider-config-source.ts), [refresh coordination](../../packages/provider-node/src/pixcode-builtin-remote-synchronizer.ts), [Registry version pairing](../../packages/provider/src/registry-service.ts). This round did not query the current online pointer; no historical online revision substitutes for today's production state.

### Refresh cadence acceptance

| ID     | Precondition → action                                                                    | Assertions                                                                                                                                                      |
| ------ | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BIR-01 | First-hop interval 60 seconds, URL unchanged → wait two rounds; then change to a new URL | The first hop runs about every 60 seconds; the round with an unchanged URL does not request the CDN; the new URL takes effect automatically within one interval |
| BIR-02 | Continuing BIR-01, URL unchanged → click "Refresh" on the settings page                  | The CDN for the same URL is re-downloaded                                                                                                                       |

- E2E: `packages/desktop/test/e2e/settings/providers/manual-review/pending/provider-builtin-refresh-cadence.test.ts` (manual-review, not in CI). The case sends no model requests, but as manual-review without a case-local fixture it defaults to capture and needs explicit replay: `E2E_PROVIDER_HTTP_MODE=replay E2E_PROVIDER_REPLAY_FIXTURE_PATH=<storehouse>/packages/desktop/test/e2e/fixtures/upstream/common.json pnpm test:e2e -- --spec <the above documents>`.
- Cadence details are covered by the CLI test `apps/pixcode-cli/packages/bootstrap/tests/process-provider-builtin-refresh-cadence.test.ts`: due tolerance, URL reuse and the one-hour fallback (including slightly-early rounds), force while an ordinary refresh is in flight, interval bounds, revocation and failure backoff, and standalone CLI scheduling.
