// Handover diagram:fan-out inside ask bring carry self loop (`Promise.all(map(async …))` The wrapper object makes it serial
// Accounting), after being expanded into a member card, it must not turn into a back edge where members are interconnected - there is no handover between family members.
interface Finding { id: string; title: string; }
interface ResearchResult { findings: Finding[]; }
interface Report { markdown: string; }

const ANGLES = [
  { key: "history", name: "research-history", brief: "history" },
  { key: "frontier", name: "research-frontier", brief: "frontier" },
  { key: "safety", name: "research-safety", brief: "safety" },
  { key: "critique", name: "research-critique", brief: "critique" },
];

phase("Parallel research");
const wrapped = await Promise.all(
  ANGLES.map(async (a) => ({
    key: a.key,
    result: await agent(a.name, { system: "researcher" }).ask<ResearchResult>(`research ${a.brief}`),
  })),
);
const corpus = wrapped.map((w) => `${w.key}: ${JSON.stringify(w.result.findings)}`).join("\n");

phase("Write final report");
const out = await agent("writer", { system: "writer" }).ask<Report>(`synthesize ${corpus}`);
return out.markdown;
