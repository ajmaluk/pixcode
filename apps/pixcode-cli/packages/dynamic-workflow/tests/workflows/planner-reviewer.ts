// Test corpus, **not** the author’s example: the static in `findings.findings.map((f) => agent("judge")…)` at the end
// The name was left on purpose, don't "fix" it. This script will hit DuplicateActorName during runtime and get one during compilation.
// 9006 (docs/execution-engine.md "Amend-resume"), so it cannot be submitted -
// The corpus needs exactly this shape: this file and tests/graphs/planner-reviewer.ts are two copies of the same source code.
// The latter graph snapshot (tests/graphs/expected/planner-reviewer*.txt) pins the analyzer to the signature in the fan-out
// All artifacts of "actor" (`ActorNode.family`, actor tags, cause and effect diagrams). Change to
// `` agent(`judge-${f.testId}`) `` Will move both sides together `ActorSite.namePattern` That one**another**
// On the code path, this is equivalent to deleting this coverage; for corpus exemptions to 9006, see tests/helpers/analysis-corpus.ts.
// (Comments are only added to this copy: the snapshot of the graphs copy records the line number. Adding a line of comments is a fake diff.)
// The author's examples to copy are in packages/bundled-skills/skills/dynamic-workflows/.
interface Flaky {
  findings: {
    testId: string;
    /** 0-1, how confident the scan is */
    confidence: number;
  }[];
}

interface Review {
  approved: boolean;
  feedback: string;
}

const findings = await agent("scanner").ask<Flaky>("Find flaky tests");
log(`found ${findings.findings.length} findings`);

const planner = agent("planner", "You plan fixes...");
const reviewer = agent("reviewer", { system: "You critique plans..." });

let feedback = "none";
for (let round = 0; round < 5; round++) {
  const plan = await planner.ask<string>(`Plan fixes. Feedback: ${feedback}`);
  const review = await reviewer.ask<Review>(`Critique: ${plan}`);
  if (review.approved) return plan;
  feedback = review.feedback;
}

const verdicts = await Promise.all(
  findings.findings.map((f) => agent("judge").ask<Review>(`Judge: ${f.testId}`)),
);
return verdicts.filter((v) => v.approved).length;
