// The function value is not JSON serializable - report rejects it at the call site.
// This is also proof of the report site positioning: the diagnosis falls on the report call, not elsewhere.
const compute = (n: number): number => n * 2;
report(compute); // error
report({ ok: true, count: 2 });
