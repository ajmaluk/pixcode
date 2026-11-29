const survey = await __host.ask("ask#1", __host.createActor("actor#1", "Surveyor"), "list the slowest test files");
const plan = await __host.hole("hole#0c74657b", "Decide groups", `the slowest is ${survey.slowest}`, __src => eval(__src), async () => {
    __host.enterPhase("Grouping");
    const draft = await __host.ask("hole#0c74657b/ask#1", __host.createActor("hole#0c74657b/actor#1", "Grouper"), `group by module ${survey.slowest}`);
    __host.report("hole#0c74657b/report#1", { groups: draft.groups.length });
    return draft;
});
const order = await __host.hole("hole#2288ec75", "Decide order", void 0, __src => eval(__src));
const done = await __host.ask("ask#2", __host.createActor("actor#2", "Executor"), `execute ${plan.groups.length} groups, running ${order} first`);
return await __host.hole("hole#062accf6", "Verdict", `execution result: ${done}`, __src => eval(__src));
