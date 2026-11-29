// An open hole between two phases (docs/analysis.md, "Sites", Hole sites): a step of kind
// `hole` issued in the phase it stands in, a memberless phase of its own in the control-flow
// phase table (so the rail can draw its station ahead of the run), its prompt a taint sink —
// `survey` flows into it — and its result a value of type Plan from outside the run, in the
// main agent's lane, flowing on into the executor.
interface Survey {
  slowest: string;
  count: number;
}
interface Plan {
  groups: string[][];
}
phase("Survey");
const survey = await agent("Surveyor").ask<Survey>("list the slowest test files");
const plan = await hole<Plan>("Decide groups", `the slowest is ${survey.slowest} across ${survey.count} files; decide how to group them`);
phase("Execute");
const done = await agent("Executor").ask<string>(`execute ${plan.groups.length} groups`);
return done;
