// any is almost always a mistake - rejection, forcing the use of unknown or a concrete interface instead.
interface WithAny {
  blob: any;
}

const g = agent("g");
const v = await g.ask<WithAny>("go"); // error
log(JSON.stringify(v));
