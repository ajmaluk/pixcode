// A filled hole whose body opens with a marker: the hole's own phase claims no step, yet it
// keeps its place in the control-flow phase table through its mark node; the body's two
// phases follow it carrying `fill=<hole id>`, every site the fill wrote is `<hole id>/…`, and
// the outer ids are untouched. The body is an async arrow: a strand the outer `await` joins.
interface Survey {
  slowest: string;
}
interface Smoke {
  failed: string[];
}
interface Plan {
  groups: string[][];
}
phase("Survey");
const survey = await agent("Surveyor").ask<Survey>("list the slowest test files");
const plan = await hole<Plan>("Decide groups", `the slowest is ${survey.slowest}`, async () => {
  phase("Smoke test");
  const smoke = await agent("Smoke tester").ask<Smoke>(`run the tests in ${survey.slowest} once`);
  phase("Grouping");
  return await agent("Grouper").ask<Plan>(`group by module, starting with ${smoke.failed.length} failed cases`);
});
phase("Execute");
return agent("Executor").ask<string>(`execute ${plan.groups.length} groups`);
