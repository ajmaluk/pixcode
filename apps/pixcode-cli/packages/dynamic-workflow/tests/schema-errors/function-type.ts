// Function types are not serializable - rejected (top-level function types and method members on objects both count).
interface WithMethod {
  transform: (input: string) => number;
}

const g = agent("g");
const v = await g.ask<WithMethod>("go"); // error
log(JSON.stringify(v));
