// The tail form `return await hole<T>(...)`: the script's end is open. The site carries `tail`,
// the hole feeds the sink, and — with no marker anywhere — the hole is the script's only phase.
interface Verdict {
  pass: boolean;
}
const findings = await agent("Reviewer").ask<string>("review the changes");
return await hole<Verdict>("Verdict", `review result: ${findings}`);
