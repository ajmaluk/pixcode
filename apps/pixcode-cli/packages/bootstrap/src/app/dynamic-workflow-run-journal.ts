// ============================================================
// Dynamic Workflow Run Service: journal capability detection and store narrowing
// ============================================================
// dynamic-workflow-run-service.ts reaches the upper limit of oxlint max-lines (400 lines), and replace journal/
// The structural narrowing of the task link store and the four sets of capability detection are split into this document; the public side is still from dynamic-workflow-run-service.ts
// Export.
//
// Every detection here follows the same discipline: store is a port and the implementation is replaceable, so detection is based on capabilities rather than instanceof;
// Absence means **visible downgrade** (corresponding to the read surface not being implemented/returning to empty/not being constructed), and will never be silently returned to the memory implementation.

import type { DwfRunIntrospectionQueries, DwfRunSessionListItem } from "@pixcode/adapters/storage";
import type { CreateSessionTaskLinkInput, Logger, SessionStorePort } from "@pixcode/contracts";
import type { JournalStorePort, RunRecord, StoredEvent } from "@pixcode/dynamic-workflow";

/** Task link is dropped into the library (production is SqliteSessionStore; testing is passed to spy). */
export interface DynamicWorkflowTaskLinkStore {
  createSessionTaskLink(input: CreateSessionTaskLinkInput): Promise<unknown>;
}

/**
 * task link Structural narrowing of the storage area. Same processing as {@link resolveDynamicWorkflowJournalStore}:
 * store is a port, and the implementation is replaceable, so it is detected by capabilities instead of instanceof. Skip building link when missing——
 * The actor session itself is still in the library, but there is one less belonging edge in the session tree (it can be downgraded without affecting the correctness of the run).
 */
export function isDynamicWorkflowTaskLinkStore(
  store: SessionStorePort | undefined,
): store is SessionStorePort & DynamicWorkflowTaskLinkStore {
  return (
    typeof (store as { createSessionTaskLink?: unknown } | undefined)?.createSessionTaskLink ===
    "function"
  );
}

/**
 * Narrow out the dwf journal from the session store. Structural judgment rather than instanceof - store is a port,
 * Implement replaceable (precedent: isScriptWorkflowStore, script-workflow-utils.ts).
 */
export function resolveDynamicWorkflowJournalStore(
  sessionStore: SessionStorePort | undefined,
  logger?: Logger,
): JournalStorePort | undefined {
  const candidate = sessionStore as
    | (SessionStorePort & { workflowJournalStore?: () => JournalStorePort })
    | undefined;
  if (typeof candidate?.workflowJournalStore !== "function") {
    // Visible degradation: Port not constructed → CreateWorkflow returns stub diagnostics. Never return the memory journal——
    // That would make run appear to be running, but silently throw everything away when the process exits.
    logger?.info?.("Dynamic workflow run service disabled: session store has no dwf journal", {
      event: "dynamic_workflow.run_service.unavailable",
      module: "bootstrap.app",
      reason: "session_store_missing_workflow_journal_store",
    });
    return undefined;
  }
  return candidate.workflowJournalStore();
}

/**
 * Host side journal side: engine port + narrow query for orphan convergence and enumeration.
 *
 * Deliberately **not widening** the engine's {@link JournalStorePort}: the engine only reads and writes its own row according to runId, never according to the parent session
 * Find run - these two queries are the requirements of the host. Adding the domain port is equivalent to requiring each journal implementation to do things that the engine does not do.
 * responsible (the memory implementation does not provide them). Same processing as {@link isDynamicWorkflowTaskLinkStore}: capability detection
 * Instead of instanceof, store is a port, implementation replaceable.
 */
interface DynamicWorkflowJournalStore extends JournalStorePort {
  listNonTerminalRuns(parentSessionId: string): RunRecord[];
  /**
   * Runs under a certain parent session name, most recently updated first, up to limit items (enumeration surface, service listRunsForSession).
   *
   * Return {@link DwfRunSessionListItem} instead of `RunRecord`: `RunRecord` is deliberately not timed (the engine does not
   * care), and the enumeration side should report `updatedAt`. Narrow projection does not read `result_json` (unbounded product, list is not displayed),
   * But **retain failure** - the predicate of `resumable` depends on failure.code.
   */
  listRunsByParentSession(parentSessionId: string, limit: number): DwfRunSessionListItem[];
}

/** Whether the journal has narrow queries required for orphan convergence (the production SQLite implementation does, the engine's memory implementation does not). */
export function supportsNonTerminalRunQuery(
  journal: JournalStorePort,
): journal is JournalStorePort & Pick<DynamicWorkflowJournalStore, "listNonTerminalRuns"> {
  return (
    typeof (journal as Partial<DynamicWorkflowJournalStore>).listNonTerminalRuns === "function"
  );
}

/** Whether journal has enumeration narrow query. Two queries are detected independently: if one is missing, only the corresponding reading surface will be downgraded, not consecutively. */
export function supportsRunEnumeration(
  journal: JournalStorePort,
): journal is JournalStorePort & Pick<DynamicWorkflowJournalStore, "listRunsByParentSession"> {
  return (
    typeof (journal as Partial<DynamicWorkflowJournalStore>).listRunsByParentSession === "function"
  );
}

/**
 * Journal with run introspection query (access base of `ListWorkflowRuns` / `GetWorkflowRun`).
 *
 * The **only source** of signatures is adapters' {@link DwfRunIntrospectionQueries} (`import type`, runtime
 * zero dependencies). I deliberately don’t copy it by hand here: these four queries are not on the engine’s {@link JournalStorePort} (the engine never
 * enumeration run, nor aggregate counting), so they can only be connected by capability detection - once the signature drifts, the compiler will say nothing,
 * This will only silently downgrade the two tools to "This session does not have this capability."
 */
export interface DynamicWorkflowIntrospectableJournal
  extends JournalStorePort, DwfRunIntrospectionQueries {}

/**
 * Whether the journal has the "activity interval of each life" reading surface (for the duration of the completion card, see
 * `docs/dynamic-workflow/transcript-and-notifications.md`"How long it took").
 *
 * **Independent detection, not merged into the four of {@link supportsRunIntrospection}**: Those four are detected together because they are common
 * Supports the availability of two tools, while this one supports only one number. The consequence of lacking it is that the duration returns to the "wall clock of this life" - an updated
 * The conservative answer is, it's not a broken tool, so it shouldn't be tied to the availability of `GetWorkflowRun` (memory that comes with the engine)
 * The journal does not provide it, and the run in the memory journal cannot survive the process).
 */
export function supportsRunLifeSpans(
  journal: JournalStorePort,
): journal is JournalStorePort & Pick<DwfRunIntrospectionQueries, "listRunLifeSpans"> {
  return typeof (journal as Partial<DwfRunIntrospectionQueries>).listRunLifeSpans === "function";
}

/**
 * Whether the journal has a reading interface for "page turning events based on the number of entries and bytes" (event log, docs/execution-engine.md
 * "Reading the journal"). Independent detection for the same reason as {@link supportsRunLifeSpans}: event log returns when it is missing
 * Only page turning is based on the number of entries (in the case of a memory journal, its run cannot survive the process and will not save large pages).
 */
export function supportsEventPages(
  journal: JournalStorePort,
): journal is JournalStorePort & Pick<DwfRunIntrospectionQueries, "listEventPage"> {
  return typeof (journal as Partial<DwfRunIntrospectionQueries>).listEventPage === "function";
}

/**
 * Event pages on journals without {@link supportsEventPages} read: only based on the number of entries, take one more to determine `hasMore`.
 * The byte world cannot be fulfilled here - to know how big an event is, you have to read it out first - and this type of journal (memory implementation)
 * I couldn't save a large page in the first place.
 */
export function pageByCountOnly(
  journal: JournalStorePort,
  runId: string,
  page: { afterSequence?: number; limit: number },
): { events: StoredEvent[]; hasMore: boolean } {
  const read = journal.listEvents(runId, {
    types: "all",
    reportItems: "all",
    ...(page.afterSequence === undefined ? {} : { afterSequence: page.afterSequence }),
    limit: page.limit + 1,
  });
  const hasMore = read.length > page.limit;
  return { events: hasMore ? read.slice(0, page.limit) : read, hasMore };
}

/**
 * Whether journal has run introspection query. **Four items together**: Ability is holistic (the list requires listRuns, and the details require another three items),
 * A partially present implementation will simply cause a tool to blow up at runtime, rather than visibly degrading it.
 */
export function supportsRunIntrospection(
  journal: JournalStorePort,
): journal is DynamicWorkflowIntrospectableJournal {
  const candidate = journal as Partial<DwfRunIntrospectionQueries>;
  return (
    typeof candidate.countNodesByStatus === "function" &&
    typeof candidate.getRunRow === "function" &&
    typeof candidate.listRecentLogEvents === "function" &&
    typeof candidate.listRuns === "function"
  );
}
