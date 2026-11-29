// report is a site but is not a node in either picture: it sends progress rather than order, and nothing can wait for it.
// So there is nothing for an edge to represent ("Sites" in docs/analysis.md: report has sites
// But it is not a node or a step).
//
// This snapshot of the fixture is the executable form of the exclusion rule: each of the following report calls should not
// Any nodes or edges left in .txt / .actor.txt / .causality.txt should not be treated as sinks.
// (`plan` flowing into report does not generate a data edge, only the one flowing into reviewer.ask counts).
interface Plan {
  steps: string[];
}

const planner = agent("planner");
const reviewer = agent("reviewer");

const plan = await planner.ask<Plan>("draft a plan");
report({ phase: "planned", steps: plan.steps.length });

const reviews: string[] = [];
for (const step of plan.steps) {
  const verdict = await reviewer.ask<string>(step);
  report({ phase: "reviewed", step, verdict });
  reviews.push(verdict);
}

report({ phase: "done", total: reviews.length });
return reviews;
