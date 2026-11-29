// Callback invocation family (docs/analysis.md), the motivating
// script: a fan-out written as `Array.from({ length: TOTAL }, (_, i) => agent(...).ask(...))`.
// The mapper is a per-element callback per the registry, so its body is a `fanout` region
// INSIDE phase#1 (not a detached body swept to the end under `unphased`), the worker lane
// carries `within=fan-out#1`, and the summarizer's ask follows the join. Cardinality is
// absent: `{ length: TOTAL }` is not an array literal (the card renders as `many`).
interface Item {
  /** The number of this worker. */
  id: number;
  /** One sentence: An interesting mathematical fact about numeric ids. */
  fact: string;
  /** Worker self-assessed interest level 1-5. */
  funScore: number;
}

interface WorkflowReport {
  /** Answer what the user asked in two or three sentences. */
  conclusion: string;
  /** The product of all 50 workers. */
  items: Item[];
  /** What was checked in this run and how was it checked. */
  verified: string[];
  /** What is not covered and why. */
  notCovered: string[];
}

phase("launch 50 independent workers concurrently");
const TOTAL = 50;
log(`fan-out: ${TOTAL} independent workers, all dispatched at once`);

const items = await Promise.all(
  Array.from({ length: TOTAL }, (_, i) =>
    agent(`worker-${i}`, {
      system: "You are a tiny worker in a parallel stress test. Answer only the one number assigned to you and do not add extra context.",
    }).ask<Item>(
      `Give one interesting mathematical fact about the number ${i} in a single sentence, and rate its fun from 1-5. Also put the number itself in the returned id field.`,
    ),
  ),
);

phase("aggregate the outputs of 50 workers");
const summary = await agent("summarizer", {
  system: "You aggregate the results of parallel workers and output only a concise summary.",
}).ask<string>(
  `Below are the number facts returned by ${TOTAL} parallel workers (a JSON array). Write a 2-3 sentence summary: which numbers were covered, approximately what the average fun score was, and which entries were most interesting.\n${JSON.stringify(items)}`,
);

const avg = items.reduce((s, it) => s + (it.funScore || 0), 0) / Math.max(items.length, 1);
const result: WorkflowReport = {
  conclusion: `All 50 workers completed concurrently; average fun score ${avg.toFixed(1)}. Summarizer remarks: ${summary}`,
  items,
  verified: [`All ${items.length}/${TOTAL} workers returned output with id, fact, and funScore`],
  notCovered: ["this is a pure parallelism demo; worker results were not independently reviewed"],
};
return result;
