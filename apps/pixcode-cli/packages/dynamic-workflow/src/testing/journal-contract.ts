/**
 * JournalStorePort Contract Suite: Write once, run many. In the first stage, a pair of memory is implemented to run, and in the second stage, SQLite is reused.
 * Inject the implementation under test with factory `() => JournalStorePort`, covering the write-read semantics and isolation of run/actor/node/event.
 *
 * The reason why it lives in src/ (not tests/): SQLite is implemented in @pixcode/adapters and needs to be
 * `@pixcode/dynamic-workflow/testing` sub-path imports the same package. vitest is still devDependency——
 * This file is only executed in the consumer's test process and does not enter any runtime path.
 *
 * Use cases are separated into sibling modules by topic (journal-contract-runs/-script/-nodes/-artifacts/-events/-isolation/-reads.ts,
 * The shared fixtures are in journal-contract-helpers.ts; reason for splitting: oxlint max-lines limit is 400 lines). This document only retains
 * Entry: In the same describe, each group of use cases is registered in the order before splitting, and the grouping and order of the suite remain unchanged.
 */

import { describe } from "vitest";
import type { JournalStorePort } from "../engine/index.js";
import { registerRunCases } from "./journal-contract-runs.js";
import { registerScriptCases } from "./journal-contract-script.js";
import { registerNodeCases } from "./journal-contract-nodes.js";
import { registerArtifactCases } from "./journal-contract-artifacts.js";
import { registerEventCases } from "./journal-contract-events.js";
import { registerIsolationCases } from "./journal-contract-isolation.js";
import { registerReadCases } from "./journal-contract-reads.js";

export function runJournalStoreContract(factory: () => JournalStorePort): void {
  describe("JournalStorePort contract", () => {
    registerRunCases(factory);
    registerScriptCases(factory);
    registerNodeCases(factory);
    registerArtifactCases(factory);
    registerEventCases(factory);
    registerIsolationCases(factory);
    registerReadCases(factory);
  });
}
