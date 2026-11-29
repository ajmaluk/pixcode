// A hole in a helper called twice: one site, two issues (like any helper ask), one phase. The
// hole is awaited inside the helper, so it is not the tail form even though the helper returns it.
interface Verdict {
  pass: boolean;
}
async function judge(topic: string): Promise<Verdict> {
  const findings = await agent(`Review-${topic}`).ask<string>(`review ${topic}`);
  return await hole<Verdict>("Verdict", `review result for ${topic}: ${findings}`);
}
const front = await judge("frontend");
const back = await judge("backend");
return front.pass && back.pass;
