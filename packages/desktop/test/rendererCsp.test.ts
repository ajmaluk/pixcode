import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const rendererHtml = readFileSync(
  resolve(import.meta.dirname, "../src/renderer/index.html"),
  "utf8",
);

function readScriptSrcDirective(): string[] {
  const policy = rendererHtml.match(
    /http-equiv="Content-Security-Policy"[\s\S]*?content="([^"]+)"/,
  )?.[1];
  expect(policy, "renderer index.html should declare a Content-Security-Policy").toBeTruthy();
  const scriptSrc = policy
    ?.split(";")
    .map((directive) => directive.trim())
    .find((directive) => directive.startsWith("script-src"));
  expect(scriptSrc, "renderer CSP should declare script-src").toBeTruthy();
  return scriptSrc?.split(/\s+/) ?? [];
}

describe("desktop renderer Content-Security-Policy", () => {
  it("allows the bundled Shiki oniguruma WASM to compile", () => {
    // Shiki runs the WASM engine so long-lived renderers do not exhaust V8 code space.
    // Without wasm-unsafe-eval the CSP rejects every preview/diff highlight with a CompileError.
    expect(readScriptSrcDirective()).toContain("'wasm-unsafe-eval'");
  });

  it("keeps JavaScript eval blocked", () => {
    const scriptSrc = readScriptSrcDirective();
    expect(scriptSrc).not.toContain("'unsafe-eval'");
    expect(scriptSrc).not.toContain("*");
    expect(scriptSrc).toContain("'self'");
  });
});
