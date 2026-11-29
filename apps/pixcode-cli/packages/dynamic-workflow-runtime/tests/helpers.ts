/**
 * Integration test shared assembly: script text → real schema synthesis + real validate + real lowering → sandbox process
 * → Engine Core → AutoDriver. The entire phase-1 pipeline (short of a real model) runs through here.
 */

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  InMemoryJournalStore,
  buildAskSpecs,
  collectSites,
  createWorkflowProgram,
  synthesizeAskSchemas,
  validate,
  type AskSpec,
  type Caps,
  type JsonSchema,
  type RunSettlement,
  type ValidateFn,
} from "@pixcode/dynamic-workflow";
import { runWorkflowScript } from "../src/index.js";
import { AutoDriver, type AutoDriverConfig } from "./auto-driver.js";

/** Adapt the real validator to the engine's ValidateFn contract (schema: JsonSchema → unknown parameter relaxation). */
const validateFn: ValidateFn = (schema, value) => validate(schema as JsonSchema, value);

/**
 * Synthesize ask specifications from script text: specification constructor {@link buildAskSpecs} in the walking package (traverse by site table,
 * untyped site explicit notation `{typed:false}` - the engine treats the absence of the site as a wiring error and hard fails).
 *
 * Also demonstrates "compile once": a ts.Program feeds the site table and schema synthesis at the same time.
 */
export function askSpecsFor(scriptText: string): Map<string, AskSpec> {
  const workflow = createWorkflowProgram(scriptText);
  const table = collectSites(workflow);
  const { schemas } = synthesizeAskSchemas(workflow, table);
  return buildAskSpecs(table, schemas);
}

interface RunScriptResult {
  settlement: RunSettlement;
  journal: InMemoryJournalStore;
  driver: AutoDriver;
}

interface RunScriptOptions extends AutoDriverConfig {
  caps?: Caps;
  timeoutMs?: number;
  journal?: InMemoryJournalStore;
  runId?: string;
  /** External cancellation signal (resume test uses it to interrupt the first trip in execution and create running records). */
  signal?: AbortSignal;
}

const DEFAULT_CAPS: Caps = { maxConcurrency: 16 };

/**
 * A separate run cwd for each test file. harness writes the entry file to `<cwd>/.pixcode/workflow-runs/<runId>.mjs`
 * And **reserved**; almost all tests use runId "run". If process.cwd() is shared, parallel test files will overwrite each other's same
 * Entry files (scripts that a subprocess runs into another file) also leave archives in the package directory. vitest isolates modules by file,
 * This constant is therefore one copy per file; use cases within the file are serialized, and overwriting with the same name is harmless.
 */
export const TEST_CWD: string = mkdtempSync(join(tmpdir(), "dwf-test-cwd-"));

/** Run a script using a real pipeline; AutoDriver automatically plays the model according to asks/worldReads in opts. */
export async function runScript(scriptText: string, opts: RunScriptOptions = {}): Promise<RunScriptResult> {
  const journal = opts.journal ?? new InMemoryJournalStore();
  const driver = new AutoDriver(journal, {
    asks: opts.asks,
    worldReads: opts.worldReads,
    artifacts: opts.artifacts,
    onStartAsk: opts.onStartAsk,
  });
  const settlement = await runWorkflowScript({
    scriptText,
    cwd: TEST_CWD,
    runId: opts.runId ?? "run",
    caps: opts.caps ?? DEFAULT_CAPS,
    askSpecs: askSpecsFor(scriptText),
    validate: validateFn,
    makeDriver: (sink) => {
      driver.attach(sink);
      return driver;
    },
    timeoutMs: opts.timeoutMs ?? 20000,
    ...(opts.signal === undefined ? {} : { signal: opts.signal }),
  });
  return { settlement, journal, driver };
}
