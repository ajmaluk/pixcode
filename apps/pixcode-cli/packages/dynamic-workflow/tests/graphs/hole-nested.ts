// A hole inside a fill: the inner one is open and keyed by its own name like any hole (no outer
// prefix, so ids do not grow with depth); its phase carries `fill=<outer id>` because the outer
// fill wrote it, and it stands in the outer hole's phase, which claims the body's first ask.
// No marker anywhere: the phase vocabulary comes from the holes alone.
interface Survey {
  slowest: string;
}
interface Plan {
  groups: string[][];
}
interface Order {
  first: string;
}
const survey = await agent("Surveyor").ask<Survey>("list the slowest test files");
const plan = await hole<Plan>("Decide groups", `the slowest is ${survey.slowest}`, async () => {
  const draft = await agent("Grouper").ask<Plan>(`group by module first ${survey.slowest}`);
  const order = await hole<Order>("Decide order", `${draft.groups.length} groups; which runs first`);
  return { groups: [[order.first], ...draft.groups] };
});
return agent("Executor").ask<string>(`execute ${plan.groups.length} groups`);
