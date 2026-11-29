// A filled hole without markers: the hole's own phase holds the fill's ask (`<hole id>/ask#1`),
// named after the hole and standing between the two outer phases; the body's `return` is a
// return from the hole, not a top-level return. The hole id is the key of its name.
interface Verdict {
  pass: boolean;
}
phase("Review");
const findings = await agent("Reviewer").ask<string>("review the changes");
const verdict = await hole<Verdict>("Verdict", `review result: ${findings}`, async () => {
  return await agent("Judge").ask<Verdict>(`decide accordingly: ${findings}`);
});
phase("Wrap up");
return agent("Recorder").ask<string>(`record ${verdict.pass ? "pass" : "return"}`);
