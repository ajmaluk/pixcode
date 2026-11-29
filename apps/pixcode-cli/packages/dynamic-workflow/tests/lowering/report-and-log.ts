// report vs log belong to their respective places in the same downgrade product: report has site (__host.report(siteId, item)),
// log None (__host.log(msg)). This is the same judgment as the git.log/top-level log group - the identity is declared,
// Not spelled; the difference is only that report is the **top-level containerless** generated site function.
interface Finding {
  path: string;
  note: string;
}

const scout = agent("scout");
log("scanning");
const paths = await files.glob("src/**/*.ts");
report({ phase: "scanned", total: paths.length });

const findings: Finding[] = [];
for (const path of paths) {
  const note = await scout.ask<string>(`review ${path}`);
  report({ path, note });
  findings.push({ path, note });
}

log("done");
report({ phase: "done", total: findings.length });
return findings;
