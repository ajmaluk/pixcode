// Both holes filled: the outer fill wrote `<outer>/…`, the inner fill wrote `<inner>/…` (one
// prefix level each: hole ids are name keys). The outer hole's phase claims the outer body's
// first ask; the inner hole's phase claims nothing (its body opens with a marker) but keeps its
// place and carries `fill=<outer>`, and the marker phase inside it carries `fill=<inner>`.
// Neither hole is a step any more, and `holes` is absent from the display.
interface Survey {
  slowest: string;
}
interface Plan {
  groups: string[][];
}
interface Order {
  first: string;
}
phase("Survey");
const survey = await agent("Surveyor").ask<Survey>("list the slowest test files");
const plan = await hole<Plan>("Decide groups", `the slowest is ${survey.slowest}`, async () => {
  const draft = await agent("Grouper").ask<Plan>(`group by module first ${survey.slowest}`);
  const order = await hole<Order>("Decide order", `${draft.groups.length} groups; which runs first`, async () => {
    phase("Sort");
    return await agent("Sorter").ask<Order>(`sort ${draft.groups.length} groups`);
  });
  return { groups: [[order.first], ...draft.groups] };
});
phase("Execute");
return agent("Executor").ask<string>(`execute ${plan.groups.length} groups`);
