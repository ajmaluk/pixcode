import { readFileSync, writeFileSync } from "node:fs";

export function rewriteFormalSpecImports(specPath) {
  const original = readFileSync(specPath, "utf8");
  // Bug root cause: pending spec has two more directories than formal spec. Only rewriting helpers/pages will make
  // The case-local file fixture drifts to packages/desktop/fixtures after being corrected and ENOENTed at runtime.
  const rewritten = original.replace(
    /(?:\.\.\/){3,}(?=(?:helpers|pages|bots|fixtures)\/)/gu,
    (prefix) => prefix.slice(6),
  );
  if (rewritten !== original) {
    writeFileSync(specPath, rewritten, "utf8");
  }
}
