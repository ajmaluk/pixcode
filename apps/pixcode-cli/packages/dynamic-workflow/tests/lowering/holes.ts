// Holes lower to `__host.hole(siteId, name, prompt ?? void 0, (__src) => eval(__src), body?)`
// (execution-engine.md, "lowering" rows for hole): the evaluator is emitted AT THE SITE so its
// direct eval runs in the hole's lexical scope; a filled hole passes its lowered body as the
// fifth argument and the same body comes back as text in `holeBodies`. Body sites carry the
// hole's own `hole#<hash>/` prefix; the outer ids are the ones a script without the body has.
interface Survey {
  slowest: string;
}
interface Plan {
  groups: string[][];
}
interface Verdict {
  pass: boolean;
}
const survey = await agent("Surveyor").ask<Survey>("list the slowest test files");
const plan = await hole<Plan>("Decide groups", `the slowest is ${survey.slowest}`, async () => {
  phase("Grouping");
  const draft = await agent("Grouper").ask<Plan>(`group by module ${survey.slowest}`);
  report({ groups: draft.groups.length });
  return draft;
});
const order = await hole<string>("Decide order");
const done = await agent("Executor").ask<string>(`execute ${plan.groups.length} groups, running ${order} first`);
return await hole<Verdict>("Verdict", `execution result: ${done}`);
