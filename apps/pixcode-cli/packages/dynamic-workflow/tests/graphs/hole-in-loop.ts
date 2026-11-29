// A hole in a plain `for` loop (hole-in-for-of covers the for...of form): one step,
// reached per round with that round's bindings, its result carried into the next round's
// `fixes`. The fill is written once and its body runs per reach.
interface Fix {
  patch: string;
}
const paths = await files.glob("src/**/*.ts");
const fixes: string[] = [];
for (let i = 0; i < paths.length; i += 1) {
  const note = await agent(`Review-${i}`).ask<string>(`review ${paths[i]}`);
  const fix = await hole<Fix>("Decide the fix", `file ${i} ${paths[i]}: ${note}`);
  fixes.push(fix.patch);
}
return fixes;
