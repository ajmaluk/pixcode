# Memory dual branch convergence implementation plan

## 1. Current goal and sole authority

- Applicable request form: Anthropic Messages + `mid-conversation-system-2026-04-07`
- Acceptance object: final provider request body

The order of behavioral authority is fixed as: Memory spec → Semantic fixture → Production generator/adapter/E2E. old capture, history
Phase records and intermediate Context objects no longer define the current behavior; historical execution evidence is retained by Git, and the second active copy is not maintained in this file.
contract.

Three behaviors share the same retrieval branch switch: Main pointer, AutoMem index filtering, and Selector startup.

| branch                    | Main pointer | `MEMORY.md` index | Selector     | `relevant_memory`       |
| ------------------------- | ------------ | ----------------- | ------------ | ----------------------- |
| `default-index` (current) | Yes          | Load              | Do not start | Do not inject           |
| `semantic-recall`         | No           | Do not read       | Start        | Inject after tool batch |

```text
PROJECT_MEMORY_SEMANTIC_RECALL_ENABLED = false
                       |
                       v
        resolveProjectMemoryRetrievalBranch()
                       |
          +------------+-------------+
          |                          |
   default-index              semantic-recall
   pointer + index            selector + recall
   no selector                no pointer/index
```

Extraction, Dream handler, foreground writing, Custom Agent Memory, Settings master switch and
The Desktop/mobile/protocol boundary does not participate in this retrieval branch.

Fixed process for each Phase:

- [ ] Reread the spec and related implementation first.
- [ ] Patch failing tests or provider-visible fixtures first.
- [ ] Only implements the freezing behavior of this Phase.
- [ ] Run focused tests, typecheck/lint and scope self-review.
- [ ] Update this document checklist and verification evidence.
- [ ] No commit is submitted throughout the process.

## 2. Phase 0: Convergence of spec and acceptance authority

- [x] Register dual branch matrices and three common branch switches in Memory spec.
- [x] Make it clear that the two sets of provider-visible behaviors are mutually exclusive, and the current active branch is `default-index`.
- [x] Explicitly do not add new configurations, runtime preferences, protocols, environment variables or test setters.
- [x] Update MEM01/MEM07 catalog and coverage matrix; WDIO only covers the current default active path.
- [x] Annotate fixture metadata with `default-index | semantic-recall | both`.
- [x] Name the Main prompt fixture semantics as default and semantic.

## 3. Phase 1: Only branch authority and three connections

- [x] Replace `semantic-recall.ts` which only expresses one-sided semantics with `project-memory-retrieval-branch.ts`.
- [x] Original `PROJECT_MEMORY_SEMANTIC_RECALL_ENABLED=false` is defined only once in this module.
- [x] Add pure `resolveProjectMemoryRetrievalBranch(boolean)`, mapped as
      `default-index | semantic-recall`.
- [x] Other production code only consumes derived `ACTIVE_PROJECT_MEMORY_RETRIEVAL_BRANCH`.
- [x] Main prompt: default has pointer, semantic has no pointer, and the rest of the text is exactly the same.
- [x] Main index: read, project and seed read-state only by default; semantic is skipped before file I/O.
- [x] Recall lifecycle:semantic talent start/consume;default No scanning, no request, no injection.
- [x] compact/resume/context refresh follows the existing session initialization semantics and does not add branch state.

Exit criteria: Modify the only boolean to switch three production behaviors. There is no pointer/index and Selector/Recall at the same time.
Enabled paths.

## 4. Phase 2: dual-branch fixture, single test and trajectory

- [x] Added `main-memory-default-index.md` and `main-memory-semantic-recall.md` exact fixtures.
- [x] Keep `main-memory-index.md`, selector request and recalled-memory MCS fixtures.
- [x] resolver table driver overrides `false -> default-index`, `true -> semantic-recall`.
- [x] Prompt test covers both branches verbatim and proves that only pointer segments differ.
- [x] Index test proves that the semantic branch does not call `readTextFile`, does not project, and does not seed read-state.
- [x] Recall test proves default start/consume no-op; semantic after real selector prefetch and complete tool
      Only inject `relevant_memory` once after batch.
- [x] provider-body test freezes both Main body, Selector request and Recall MCS, and rejects mixed combinations.
- [x] headless CLI scripted provider recognizes two sets of branch contracts at the same time; the current build executes the default trajectory.
- [x] Do not copy the second set of WDIO and do not add a new product test entrance.

## 5. Phase 3: Full link verification and scope closing

- [x] Core retrieval/context/recall focused tests.
- [x] Adapter Memory/MCS final wire tests.
- [x] Headless CLI Memory trajectory E2E.
- [x] MEM08 fixture contract with real Electron WDIO default replay.
- [x] `pnpm typecheck`, `pnpm lint`, `git diff --check`.
- [x] `rg` Audit primitive boolean is defined only once, all callers only consume derived branches.
- [x] Audit staged, unstaged, untracked diff, no unplanned configuration, protocol, UI, Dream trigger, retry, fallback,
      observer, repository, or persistent task.
- [x] Update validation commands, results and residual risk; keep changes uncommitted.

## 6. Clarify non-goals

No changes will be made this time:

- session-scoped lifecycle of app-global `memoryEnabled`.
- `features.memory`, `memory.use`, root, permissions or file protocols.
- Extraction snapshot/scheduler, Dream handler, Custom Agent Memory.
- Desktop/mobile/relay protocol and UI.
- `/dream` or any Memory management entry.
- Read tool, secret/PII scanner, foreground observer.
- timeout, retry, keyword fallback, Repository, job DB or persistent cursor.
- Differences in dynamic system prompts under other request forms.

## 7. This round of verification evidence

- Core: 5 files / 71 tests passed.
- Adapter: 2 files / 7 tests passed.
- Headless `default-index`: 7 Main, 0 Selector, 5 Extraction, 2 Custom Agent, request and index
  Fixture mutex assertion passes.
- Headless temporary single point switching `semantic-recall`: 8 Main, 2 Selector, 5 Extraction, 2 Custom Agent,
  Contains existing facts Recall and Extraction facts across session Recall; constant has been restored to `false` after validation.
- Electron WDIO: `conversation-session-memory.test.ts` 1 passing, covering the current default active path,
  Extraction, Custom Agent and Settings disabled gate.
- Full position `pnpm typecheck` passed; full position `pnpm lint` passed (0 error, 52 existing warnings);
  `git diff --check` passes.
- Scope audit confirms that there are no new configurations, environment variables, Settings, protocols, UI, Dream trigger, retry, fallback,
  observer, Repository, or persistent state; current constants remain false and all changes remain uncommitted.
