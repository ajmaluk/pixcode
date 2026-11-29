# Continuous Maintenance Workflow

## Responsibilities and state

Each work item clarifies roles without fixing personal names in documents: maintainers own materials, configuration, and MRs; product owners discuss and confirm existing-configuration adjustments, deletions, and proposals beyond existing capabilities; verification collaborators provide accounts/Keys and budgets; code reviewers check rules and compatibility; release owners record version or dynamic-configuration delivery. One person may hold multiple roles, but actual results are recorded separately.

```mermaid
flowchart LR
    A[News/announcement/feedback leads] --> B[Verify official entry points and models]
    B --> C[Classify per established principles: additions proceed directly / existing changes discuss first]
    C --> D[Specs and tests first]
    D --> E[Production configuration and derived test configuration]
    E --> F[Static and applicable repository checks]
    F --> G[MR review and merge]
    G --> H[Version or dynamic-configuration delivery]
    H --> I[Confirm adoption and follow-up observation]
    E --> J[Real API verification: missing Keys listed as pending human items]
    J --> K[Record pass/fail/unexecuted, feeding back into configuration maintenance]
```

Default enablement follows maintenance principles such as popular, free, and latest; real API verification is followed up separately, and missing Keys do not block default enablement or configuration MR submission for models fitting scope and existing integration capabilities. Known protocol incompatibilities remain deferred.

Real calls prioritize Providers with leading traffic per maintainers' traffic scope; other entry points prepare independent pending-execution lists without auto-entering billed regression. Each round records actual scope, untested items, and reasons; configuration completion and real verification completion are delivered separately — see [verification priority](./validation.md#real-verification-priority).

These are maintenance stages and do not replace work items' `Status:`. This directory creates no automatic news-monitoring or auto-rollout tasks.

Maintenance items use local Markdown without creating remote Issues. Existing complete specs serve directly as work items without copying body text; this domain's new maintenance specs and research records live in this directory, retaining explicit dates, goals, acceptance, and the statuses below. For standalone Issues, the repository location is `docs/issues/<feature-slug>/<NN>-<slug>.md`, recording only state and references to this directory's specs, with maintenance background and requirements remaining complete in this directory.

| `Status:`         | Applicable conditions                                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `needs-triage`    | Leads not yet classified, scope pending judgment                                                                             |
| `needs-info`      | Missing official facts, reproduction, or other necessary information                                                         |
| `ready-for-human` | Awaiting human accounts, Keys, budgets, or product rulings                                                                   |
| `ready-for-agent` | Goals and acceptance clear, ready to implement                                                                               |
| `in-progress`     | Work has started                                                                                                             |
| `done`            | This item's declared acceptance is complete; tasks completing only configuration MRs still list undelivered state separately |
| `wontfix`         | Decided not to integrate or handle, with reasons recorded                                                                    |

Write `Status:` under file titles, use local links for dependencies, and append `## Comments` for necessary discussion. Issue state and MR, version, and dynamic-configuration delivery states are recorded separately; `done` cannot substitute for live adoption evidence.

## One configuration change

1. Branch from the latest staging, record the baseline commit, and run `node scripts/check-workspace-freshness.mjs`. First check this directory's current state, research records, and maintenance items to avoid duplicate projects for one vendor.
2. Collect exact entry points, protocols, original IDs, capabilities, tiers, parameter mappings, region/plan details, and retirement evidence. Prioritize the latest generation's flagships, lightweight/fast tiers, and coding models, without a separate Agent-eligibility review; items explicitly lacking tool calling or needing extra adaptation are deferred. Classify per the [addition and existing-change boundaries](./scope.md#authorization-boundaries-for-additions-and-existing-changes): in-scope additions proceed directly; any existing-configuration adjustment, downgrade, or removal first presents concrete before/after differences for discussion and confirmation.
   New templates first determine brand block, product, region, and protocol position per [vendor display order](./configuration.md#vendor-display-order); uniform appending to the end is forbidden. Template moves list before/after order, verify personal instance ordering is unaffected, and sync production/test configuration, inventory, and ordering tests.

3. Update the corresponding specification or maintenance spec in this directory, stating target behavior, rationale, non-goals, and acceptance; first write tests expressing goals and retained boundaries. New templates cover inheritance and instance identity; rule changes cover ordering, adjacent models not being mis-hit, and final requests.
4. Modify the production JSON with a new content revision; new brands add Logos/localization as needed. Run `pnpm provider:config:sync-test` and include the test JSON in Git at the same time. Change the generator only when address-conversion contracts change.
5. Run [validation](./validation.md), distinguishing production/test configuration, ordinary/plan Keys, the three protocols, and different entry points. User-interface changes add E2E per repository requirements, not just JSON-string tests.
6. Update [current state](./current-state.md) and this item's evidence; reconcile membership, default enable/disable, resolved capabilities, exact rules, and known exceptions. Review whether personal overrides were unintentionally written, request budgets modified, or other templates changed.
7. After applicable checks and diff self-review, submit a Conventional Commit and create an MR targeting staging per [MR content and operations](./delivery.md). MRs lacking measurement evidence explicitly mark pending verification without claiming rollout readiness.
8. After merging, authorized releasers execute per the [delivery specification](./delivery.md), recording actual package or dynamic-configuration adoption results; MR merging is not live-completion evidence for maintenance work.

## Minimal record per work item

Maintenance background, decisions, and acceptance records go in this directory's corresponding specifications, maintenance specs, or dated research; standalone Issues only link tasks without storing another specification body:

| Field                     | Required content                                                                                                                                                 |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity and state        | templateId / original modelId / protocol; maintenance stage and Issue Status                                                                                     |
| Scope decision            | Addition/adjustment/discontinuation; focus/general maintenance; confirmed principles applicable to additions, or human confirmation records for existing changes |
| Sources                   | Official links, publication dates, effective dates, check dates; conflicts or unknowns                                                                           |
| Configuration differences | Membership, enabled, capabilities, Maps, URLs, Access, production/test conversion                                                                                |
| Human collaboration       | Which account/Key types, regions/plans, required permissions, budgets, and secure delivery methods are missing; Secrets are not recorded                         |
| Verification              | Baseline commit/revision, configuration hashes, cases, actual request protocols, results, and uncovered items                                                    |
| Git                       | Commits, MRs, target branches, review conclusions, and follow-up tasks                                                                                           |
| Delivery                  | Planned method, compatible clients, final file hashes, actual version/dynamic revision, and adoption results                                                     |
| Follow-ups                | Owner roles, next review triggers, retirement dates, or unblocking conditions                                                                                    |

## Scope expansion and cleanup

Monthly, review whether focus/general models still fit needs, whether pending-human items sit unhandled long-term, whether aggregation catalogs miss maintained upstreams, and whether official retirements and aliases changed. Scope expansion reviews evidence and maintenance resources per confirmed principles without re-asking addition authorization item by item; candidates beyond existing protocol capabilities are deferred. Popular, free, and latest mainstream models are actively enabled by default; general legacy models keep user selection without enabling everything for version completeness. Missing Keys are recorded separately, without uniform default-disable substituting for continuous verification.

Invalid template members are handled first by real entry-point evidence; capability rules and exact rules are checked separately for uses. Deleting templates checks existing instances' template references, user custom URLs, saved model selections, and necessary migration. Restoring defaults, disabling models, removing members, and removing templates are different actions and cannot be replaced by one bulk deletion.

## Documentation sync

This directory fully carries the domain concepts, contracts, rationale, acceptance, and current inventory template maintenance needs. New rules must be explained clearly in this directory, without "see other designs/to-dos" substituting for body text; code verifies implementation, and official materials trace external facts. Historical investigations retain evidence as of their time. Entry points outside the directory and AUF may reference this place without maintaining a second current specification or executable model catalog.

Once new principles or exceptions are confirmed, update this directory's corresponding body text and affected flows immediately, without waiting for the next configuration MR. Every configuration MR checks production/test single-sourcing, current inventory, research state, and legacy entry-point navigation. Documentation-only cleanup does not incidentally fix configuration, raise revisions, or write discovered problems as already solved.
