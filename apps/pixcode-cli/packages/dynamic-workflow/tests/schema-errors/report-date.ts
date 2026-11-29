// The actual parameters of report(item) follow the same set of serializability judgments as the ask<T> result: Date is a host object, not pure data.
// The reported item crosses journal and protocol boundaries for exactly the same reason as an artifact.
const g = agent("g");
const out = await g.ask<string>("go");
report(new Date(out)); // error
