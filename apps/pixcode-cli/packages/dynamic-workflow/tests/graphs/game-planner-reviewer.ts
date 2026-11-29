// Planner-Reviewer Workflow: Generate a reviewed development plan for a 3D HTML mini-game

interface TechStack {
  renderer: string;        // Rendering scheme, such as "Three.js (CDN)"
  libraries: string[];     // Dependent libraries and introduction methods
  fileStructure: string[]; // File/module structure
}

interface Milestone {
  name: string;
  scope: string[];
}

interface Risk {
  risk: string;
  mitigation: string;
}

interface GamePlan {
  title: string;
  genre: string;
  concept: string;
  coreLoop: string[];
  mechanics: string[];
  techStack: TechStack;
  controls: string[];
  progression: string[];
  artStyle: string;
  ui: string[];
  milestones: Milestone[];
  risks: Risk[];
  acceptanceCriteria: string[];
}

interface ReviewIssue {
  severity: "blocker" | "major" | "minor";
  area: string;
  description: string;
  suggestion: string;
}

interface ReviewVerdict {
  verdict: "approve" | "revise";
  score: number;
  strengths: string[];
  issues: ReviewIssue[];
  focusNext: string[];
}

const planner = agent("Planner", {
  system:
    "You are a senior game designer and frontend 3D engineer. Create a development plan for a 3D mini-game that runs directly in the browser." +
    "Hard constraints: pure frontend, Three.js from a CDN, single HTML file preferred, no build step, target 60fps." +
    "The plan must be concrete, executable, and scoped to a playable prototype in 1-3 days, with clear win/lose conditions and testable acceptance criteria.",
});

const reviewer = agent("Reviewer", {
  system:
    "You are a strict game plan reviewer. Review only the given plan text and do not speculate beyond it." +
    "Review dimensions: 1) feasibility (pure frontend / no build / runs in the browser) 2) fun and clarity of the core loop " +
    "3) technical correctness 4) scope control 5) testability of acceptance criteria." +
    "Approve only when score >= 8 and there is no blocker; otherwise require a revise and give actionable suggestions.",
});

const MAX_ROUNDS = 3;

log("Round 1: Planner generates the first plan");
let plan: GamePlan = await planner.ask<GamePlan>(
  "Create a complete development plan for a 3D HTML mini-game: choose a concrete game concept and explain why, " +
  "covering the core loop, mechanics, tech stack (Three.js CDN), controls, difficulty progression, art style, UI, " +
  "milestones, risks, and acceptance criteria. Output a GamePlan."
);

log("Round 1: Reviewer review");
let verdict: ReviewVerdict = await reviewer.ask<ReviewVerdict>(
  "Review the following game development plan:\n" + JSON.stringify(plan, null, 2)
);

let round = 1;
while (verdict.verdict !== "approve" && round < MAX_ROUNDS) {
  round = round + 1;
  log(
    "Reviewer requires a revision (score " + verdict.score + "/10, " +
    verdict.issues.length + " issues), entering round " + round
  );
  plan = await planner.ask<GamePlan>(
    "Revise the plan based on the review feedback, focusing on focusNext and blocker/major issues, and keep the GamePlan structure:\n" +
    "Review feedback:\n" + JSON.stringify(verdict, null, 2) +
    "\n\nCurrent plan:\n" + JSON.stringify(plan, null, 2)
  );
  verdict = await reviewer.ask<ReviewVerdict>(
    "Review the revised game development plan for round " + round + ":\n" + JSON.stringify(plan, null, 2)
  );
}

log("Review finished: " + verdict.verdict + ", final score " + verdict.score + "/10, across " + round + " rounds");
return { finalPlan: plan, finalReview: verdict, rounds: round };
