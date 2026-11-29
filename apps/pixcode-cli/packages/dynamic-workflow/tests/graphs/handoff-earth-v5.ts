// Hand-off graph acceptance sample (docs/dynamic-workflow/presentation.md「The display contract」):
// the earth-v5 orchestration with prompts shortened. Five phases:
//   P1 architect alone; P2 harness + a five-member builder family (literal ROLES) and no
//   hand-offs; P3 workspace ⇄ fixer (back edge); P4 workspace → {fixer, jury-a/b/c},
//   juries → polisher (types JuryVerdict), polisher →(back) workspace, fixer →(back)
//   workspace; P5 a lone workspace card.
interface Contract {
  namespace: string;
  signatureFeatures: string[];
}
interface BuildReport {
  builder: string;
  status: "done" | "blocked";
}
interface SceneScore {
  scene: string;
  score: number;
}
interface JuryVerdict {
  sceneScores: SceneScore[];
}
interface FixReport {
  summary: string;
  gatesGreenNow: boolean;
}
interface WorkflowReport {
  gatesGreen: boolean;
  visualGreen: boolean;
  signatureFeatures: string[];
}

const INTEG_ROUNDS = 4;
const VISUAL_ROUNDS = 3;
const VISUAL_PASS = 8.6;

function consolidate(verdicts: JuryVerdict[]): { scene: string; median: number }[] {
  const rows: { scene: string; median: number }[] = [];
  for (const v of verdicts) for (const ss of v.sceneScores) rows.push({ scene: ss.scene, median: ss.score });
  return rows.sort((a, b) => a.median - b.median);
}

phase("Overall design");
const architect = agent("architect", { system: "chief designer" });
const contract = await architect.ask<Contract>("freeze the spec and contract");
report({ stage: "contract", namespace: contract.namespace });

phase("Parallel build");
const harness = agent("harness", { system: "test infrastructure engineer" });
const ROLES = ["data", "astro", "gl", "ui", "app"];
const parallelResults = await Promise.all([
  harness.ask<BuildReport>("write the three tools"),
  ...ROLES.map((r) => agent(`builder-${r}`).ask<BuildReport>(`you are builder-${r}`)),
]);
report({ stage: "build", reports: parallelResults.map((b) => b.status) });

phase("Integration and gates");
const fixer = agent("fixer", { system: "integration and repair expert" });
let gatesGreen = false;
for (let round = 1; round <= INTEG_ROUNDS && !gatesGreen; round++) {
  const asm = await world.run("node", ["tools/assemble.js"]);
  if (asm.exitCode !== 0) {
    const fix = await fixer.ask<FixReport>(`assemble.js failed\n${asm.stderr}`);
    report({ stage: `integ-${round}`, fixed: fix.gatesGreenNow });
    continue;
  }
  const acc = await world.run("node", ["tools/accept.js"]);
  gatesGreen = acc.exitCode === 0;
  if (!gatesGreen) {
    await fixer.ask<FixReport>(`accept.js did not pass\n${acc.stdout}`);
  }
}
if (!gatesGreen) {
  const failed: WorkflowReport = { gatesGreen: false, visualGreen: false, signatureFeatures: contract.signatureFeatures };
  return failed;
}

phase("Visual review");
const juryPersona = { system: "Visual review" } as const;
const juryA = agent("jury-a", juryPersona);
const juryB = agent("jury-b", juryPersona);
const juryC = agent("jury-c", juryPersona);
const polisher = agent("polisher", { system: "visual polisher" });
let rows: { scene: string; median: number }[] = [];
let visualGreen = false;
let scoredDirty = false;
for (let round = 1; round <= VISUAL_ROUNDS; round++) {
  const shoot = await world.run("node", ["tools/shoot.js"]);
  if (shoot.exitCode !== 0) {
    await fixer.ask<FixReport>(`shoot.js failed\n${shoot.stderr}`);
    continue;
  }
  const verdicts = await Promise.all([juryA, juryB, juryC].map((j) => j.ask<JuryVerdict>(`visual review round ${round}`)));
  rows = consolidate(verdicts);
  visualGreen = rows.length > 0 && rows.every((r) => r.median >= VISUAL_PASS);
  if (visualGreen) break;
  const below = rows.filter((r) => r.median < VISUAL_PASS);
  await polisher.ask<FixReport>(`visual polish ${JSON.stringify(below)}`);
  scoredDirty = true;
}
if (scoredDirty) {
  const shoot = await world.run("node", ["tools/shoot.js"]);
  if (shoot.exitCode === 0) {
    const confirm = await juryA.ask<JuryVerdict>("final verification confirmation");
    rows = consolidate([confirm]);
    visualGreen = rows.length > 0 && rows.every((r) => r.median >= VISUAL_PASS);
  }
}

phase("Final verification and delivery");
const finalAsm = await world.run("node", ["tools/assemble.js"]);
const finalAcc = await world.run("node", ["tools/accept.js"]);
const finalReport: WorkflowReport = {
  gatesGreen: finalAsm.exitCode === 0 && finalAcc.exitCode === 0,
  visualGreen,
  signatureFeatures: contract.signatureFeatures,
};
return finalReport;
