// Forward coverage: both normal JSON shapes and `unknown` pass, not a single diagnostic should be present.
// The purpose of this fixture is to prevent "making the report check so strict that no one can use it" - `unknown` in the launcher
// is legal any-JSON, and a large number of intermediate values ​​in the script are unknown.
interface Finding {
  path: string;
  line: number;
  note?: string;
}

const g = agent("g");
const text = await g.ask<string>("go");
const anything: unknown = JSON.parse(text);

report({ paths: ["a.ts", "b.ts"], total: 2, clean: false, extra: null });
report(anything);
report(text);
report([1, 2, 3]);
const finding: Finding = { path: "a.ts", line: 3 };
report(finding);
