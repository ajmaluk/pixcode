# Agent listing attachment

## Behavior and Boundaries

The Agent tool description points only to the `<system-reminder>` in the conversation. The complete catalog notifies the model through an
`agent_listing_delta` attachment; it does not change profile
execution permissions. Configuration refresh is governed by the [parent context refresh contract](./subagent-runtime-refresh.md); listing consumes only this round's valid catalog and creates no separate configuration loading or notification state.

`AgentDefinitionsSnapshot.activeAgents` is the normalized valid catalog. The Runtime reads it through the dependency-injected
synchronous, I/O-free `getAgentDefinitions()`; the default entry uses the normalized snapshot of startup-period profiles.
The local integration entry loads and fixes a snapshot at the start of a new parent turn, and listing, runner, and plugin-reference share that definition.
Later requests in the same round and automatic compact do not reload; same-name configuration changes append no catalog reminder.
Configuration load failure ends this round during parent-round preparation; listing needs no available degradation switch, and existing catalog history remains unchanged.
The collector does not complete built-in types, cache name lists, or read files; single-entry formatting retains existing name, description, and tool semantics.

The Agent description copy is fixed as the lean version of the first-party MCS branch.
Continuation guidance uses `Use SendMessage with the agent's ID to continue a previously spawned agent with its context intact; a new Agent call starts fresh.`;
currently only agent ID addressing is supported, without introducing name addressing via `or name`.
Definition source uses ``Each agent type's model, reasoning effort, and tools come from its definition (`.pixcode/agents/*.md` frontmatter).``;
it follows the definition-source sentence pattern and replaces it with PixCode's Markdown directory, without adding an unsupported SDK `agents` entry; actual load paths, override priority, and execution behavior are unchanged.
The concurrency prompt is retained only in the first listing, and the description deletes the duplicate sentence; background default behavior and isolation retain their current state.

This provider-visible contract is limited to the above first-party MCS branch. Tests with MCS off validate the existing
PixCode compatibility path: they do not additionally introduce serialization behavior merging a reminder into the last tool_result, nor claim
byte-for-byte identity for all non-MCS requests. The historical continuity source exclusion policy retains its current state, and listing together with other
ordinary attachments accepts existing legitimate-position judgment without bypassing those boundaries.

## Sole Fact and Timing

The sole deduplication fact is structured attachment history on the current branch that remains valid after compact.
After applying `addedTypes` and `removedTypes` in order, it compares against the current definitions' exact name set.
Additions are sorted by name with localeCompare, removals by string sort; a rename is equivalent to deleting the old and adding the new.
When computing removals, it directly traverses the notified set; it sorts only after confirming additions/deletions, without copying the complete set into a temporary array.
Same-name description/tools/model changes produce no delta; with no change or when the currently valid tools have no Agent, nothing is appended.
When the notified set is empty, `isInitial=true`, including adding again after all are removed; an empty catalog has no first notification.

```mermaid
sequenceDiagram
    participant R as Runtime
    participant D as Definitions entry
    participant H as Current valid history
    participant F as Generic attachment projection
    participant P as Provider
    R->>D: Read activeAgents
    R->>H: Scan listing metadata and compute additions/deletions
    opt Changes exist and Agent is available
        R->>H: Commit attachment after persistence
    end
    R->>F: Current valid history
    F->>F: Reorder, MCS collection, position validation
    F->>P: Legitimate system or user system-reminder
    P-->>R: tool_use
    R->>R: Complete the full tool_result batch
    Note over R,H: Repeat collection on next request; append nothing when unchanged
```

Before each ordinary model request, collection occurs after compact and tool filtering. Output-token continuation retains the existing private
request branch and does not change incomplete tool_use/tool_result pairing. Read/persistence failure throws upward,
is not interpreted as an empty catalog, and does not write failure into the notified set. Without a SessionStore, runtime history can still be committed.

## Persistence, Projection, and Compact

Metadata carries runtime-validated `addedTypes`, `addedLines`, `removedTypes`, `isInitial`, and
`showConcurrencyNote`; persistence retains the original text, and recovery does not reverse-derive names from body text. The initial catalog carries the concurrency prompt.
Missing/illegal structured data does not count toward the notified set, and an old session supplements the first catalog on the next request.

Validation and defensive copying remain at persistence-recovery and MessageHistory write/replace boundaries; a delta newly generated within a request comes from the same collector. The collector reads only valid history's `addedTypes` / `removedTypes` and does not repeatedly
parse metadata, copy arrays, or create validation Sets in each request. It still rebuilds the set from valid history without adding a cursor cache;
illegal metadata filtering, historical copy isolation, and provider-visible content remain unchanged.

Listing is an ordinary source-owned attachment reusing existing reordering, MCS collection, position validation, and provider
serialization. When MCS is enabled and position is legitimate, it can merge with other reminders into system body text; when MCS is off or position is
illegitimate, it uses a user `<system-reminder>`. It is not added to a non-MCS/no-reorder exclusion table, nor does listing
expand the generic anchor scope. Internal history and metadata are not rewritten because of provider reordering. Shared projection is classified as provider context
and generates no user bubble, turn starter, background wake-up, or new UI prompt. Desktop continuous and mobile
replayable continue using existing host/stream boundaries, adding no runtime, queue, or message delivery path.

Compact uses the same collector, with actually retained messages as deduplication history, placing necessary listings into
postCompactReminderEntries and committing them after persisting them with the summary. Full compaction supplements the full amount; partial compaction
supplements only missing items; the next ordinary request does not repeat them. Supplemented tokens count toward truePostCompactTokenCount.
When microcompact clears only tool results, no supplementation is needed. Cold resume, fork, and rewind recover metadata from the valid branch.
No database table or migration is added, and old messages are not backfilled/rewritten.

Automatic compaction obtains this round's listing tool set through a lazy-read entry, reading it only after passing compaction-threshold and rapid-refill judgments;
when compaction is skipped, no tool contract is additionally built. Ordinary requests still read current tools after MCP initialization, retain this round's disable rules,
and do not reuse an old set across MCP initialization; tool-read failure still throws upward and does not count as compaction failure.

## Acceptance

Tests are allocated by responsibility boundary, pruning repeated profile × MCS × compact crossings; each new logic item retains direct assertions:

| Coverage location                                   | Responsible assertions                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `agent-listing.test.ts`                             | Default definitions snapshot; first, empty catalog, duplicate, additions/deletions, exact names/renames, same-name metadata, delete-all then add again; valid-history reconstruction/partial retention/fork/rewind; metadata validation and copy isolation; adjacent reminders, MCS position degradation, and anchor regression without listing                     |
| `agent-listing-runtime.test.ts`                     | Replacing definitions after a tool batch in the same turn, deduplication in later user rounds, Agent unavailable; pure synthetic/mixed-text recovery; ordinary and post-compact live/cold equivalence, supplementation before commit/no repetition next round; definitions/persistence failure; reactive compact hides Agent. Reuses the same Runtime/store fixture |
| `agent-listing-wire.test.ts`                        | Release-configuration first-party `claude-fable-5-1` through the real Anthropic adapter: body text, role, wrapper, order, and tool pairing for the first send/after a complete tool batch, covering the MCS switch; Core does not repeat this serialization assertion set                                                                                           |
| Existing tool/source tests, shared projection tests | Description lean copy, source registration/validation, provider context classification, and no turn trigger; tool filtering follows automation/idle-time restrictions                                                                                                                                                                                               |
| Formal Desktop I21/SA                               | Original four profile types' non-MCS trajectories plus one general-purpose MCS scenario; all check parent-request first send/post-tool deduplication, child with no Agent/listing, execution completion, and no fake user message in UI; prunes MCS repetition for the other three profile types                                                                    |

- Run related unit tests, formal Electron E2E, architecture, typecheck, lint, E2E type checking, and coverage audit; record actual results and artifacts.

## Test-Narrowing Reverification

Production code was unchanged. Statement/branch/function/line coverage for the 5 new core files is all 100%; 558 layered related tests passed.
Formal Electron passed 2/2 on the first run: 10 parent requests each had one catalog, and 5 child requests had no Agent/listing; artifact:
`packages/desktop/.e2e-artifacts/desktop-e2e-20260914124036720-p33068-abdaaec9eb6005b6/`.
An Explore background-notification assertion found by separately expanded regression reproduces on HEAD; the coverage audit still has the existing reference/statistics drift below, and unrelated code was not fixed.

## 2026-09-14 Generic Attachment Integration Reverification

- Listing's non-MCS and no-reorder special cases and generic anchor expansion were withdrawn; the two generic provider projection files are
  completely identical to original HEAD. The source adds only lifecycle registration and a descriptor.
- Assertions were first modified to reproduce 7 failures (source, role, first-send reordering, adjacent reminders, no-Agent reactive
  compact), then the special cases were withdrawn. Finally, 385 tests in 14 focused files passed, plus 1 shared UI projection test.
- All 4 `agent-listing-wire.test.ts` tests passed: release configuration resolves first-party `claude-fable-5-1`,
  goes through the actual Anthropic adapter, and fetch returns a local fixture. MCS is on by default; both the first send and after two complete tool results
  obtained independent system strings consistent with the expected projection. The explicitly-off branch validates the existing user fallback.
- Formal Electron I21/SA passed 2/2 on the first run with no retry; two capabilities × four profile types. Actual packet capture had
  16 parent requests in total (8 system listings, 8 user listings), each with only one catalog; all 8 child
  requests had no Agent or listing. Assertions include catalog body retention, role/wrapper/order, complete tool pairing,
  child execution completion, and no fake user message in UI. MCS Electron uses a model configuration explicitly declaring MCS capability, and the release configuration's first-party model
  is covered by the wire test above; no online model service was called.
- Artifact: `packages/desktop/.e2e-artifacts/desktop-e2e-20260914120729653-p63978-8d35aec89b130289/`.
  `network-capture/upstream-provider.json` contains actual requests; `agent-listing-verification.json` contains per-request
  check results; the projection fixture is a comparison result (not a process packet capture).
- Root `pnpm typecheck`, `pnpm lint`, Core/Adapters typecheck, Core lint, Desktop E2E
  typecheck, and fixture check passed. Root lint has 42 pre-existing warnings and Core lint has 10;
  architecture has 0 violations, and the CLI remains an unmanaged module, so this result is not equivalent to completing managed-boundary coverage.
- The expanded Core + Adapters full initial run had 4084 passed / 84 failed. Among these, 3 were cache assertions caused by an old catalog location,
  whose original assertions were restored, with 176 tests in their two files passing; isolated reruns of the four files containing 6 timing failures had
  147 passed / 3 skipped. Other same-name failures reproduce in an independent copy of original HEAD, and unrelated implementation was unchanged.
  After adding HEAD's release configuration to the baseline copy, configuration-related cases were separately rechecked to avoid treating a copy's missing file as a baseline failure.
- The Adapters bundled lint script found no files because of ignore; explicit `--no-ignore` revealed existing max-lines
  errors, all in Adapters production files not modified this time. The conversation coverage audit still has existing D19/I74/I75
  references, statistics, and generated-document drift. Detailed command output is saved in the artifact's `validation/`,
  and these gates are not reported as all passing. Windows, Linux, and mobile GUI were not separately verified on real devices.

## 2026-09-14 Old Contract Verification Record

The following record belongs to the pre-correction contract that "listing is always user" and proves only old implementation execution results; it cannot serve as proof of the current
provider-visible contract. The current contract must rerun focused/wire and formal Electron verification.

- 20 new listing collection, Runtime, and persistence tests and 1 shared projection test all passed.
- Core full run: 2397 passed, 18 failed, 36 skipped, 2 todo. Independently exported original HEAD
  `ae7b0928a8` reproduced exactly the same 18 failures in the same dependency environment, with no new failures.
  Failures concentrated on browser client/manifest migration paths and documentation, unbound resume error assertions,
  and two background notification wrapping assertions; this change does not modify those baseline issues.
- `pnpm architecture:check --changed`: 0 violations; root `pnpm typecheck`,
  `pnpm lint`, Core typecheck/lint, Desktop `typecheck:e2e`, and case fixture check all passed.
- Formal Electron command: `pnpm --filter @pixcode/desktop test:e2e -- --spec ./test/e2e/conversation-session/subagents/conversation-session-subagent-prompt-assembly.test.ts`.
  I21/SA passed 1/1, including four scenario groups: general-purpose, Explore, custom, and isolated custom.
  Actual parent requests totaled 8, each containing only one user listing; all 4 child requests had no Agent or listing.
  Responses used a case-local provider replay fixture and called no real model service.
- E2E artifact: `packages/desktop/.e2e-artifacts/desktop-e2e-20260914094914319-p65512-58d2158db972bffc/`;
  `summary.md` contains results, and `network-capture/upstream-provider.json` contains actual request packet capture.
- `pnpm audit:conversation-session-coverage` did not pass; original HEAD reproduces the same problems:
  D19/I74/I75 automation abbreviation references, expired matrix statistics, and three expired generated review documents.
  The I21 expansion adds no case count and does not refresh unrelated coverage baselines.
- The real-device verification environment was macOS Electron; Windows, Linux, and mobile remote control were not separately run on real devices.
  Mobile provider-context classification is covered by shared projection unit tests, and delivery paths are unchanged.

Same-day lean-copy supplementary reverification: 66 related Core tests passed, as did root/Core typecheck and lint, E2E
typecheck, fixture check, and architecture. Formal Electron I21/SA's four scenario groups passed again,
with artifact `desktop-e2e-20260914105041342-p8117-87dcf4e0620cd911`; packet-capture assertions confirm continuation and definition-source
copy exist, the description has no concurrency prompt, and that prompt appears only once in listing. This change modified only copy and did not rerun the Core full suite or coverage audit.

## Implementation Notes

A listing delta generates only an intermediate meta user message during formatting; the final provider role is decided by later reordering, MCS collection, and
position validation; the formatter intermediate state must not be treated as the final provider role. The old conclusion that "the description carries the catalog by default"
is only a historical baseline, and this spec replaces its current implementation description.
