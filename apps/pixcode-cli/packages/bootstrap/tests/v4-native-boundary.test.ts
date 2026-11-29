// Structural Bans (08-phasing M4 native rework, 2026-07-06 ruling):
// pixcode-protocol-v4/ is the native implementation layer of the new protocol, and it is prohibited to import any modules in the old protocol directory (pixcode-protocol/).
// Background: M4 was implemented as a "v4 command bridge translated back to server-operations" (backup backup/opus-m4-m5-20260706),
// The bridge makes the old protocol the actual executor, the green of e2e is the green of borrowing the old code, and wave 2/3 can never be deleted - this test puts "no bridge,
// "New but not old" has changed from a verbal discipline to a second hard gate outside the compilation period: anyone (including agents) who wants to take shortcuts, this test will be red first.
// The allowed direction is reverse: the binder in the old protocol directory (such as v4-bridge.ts) can import the v4 gateway for transition wiring.
// This binder is reduced one by one along with the native handler and deleted with wave 2.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const v4Dir = fileURLToPath(
  new URL("../src/pixcode-protocol-v4/", import.meta.url),
);

function collectTsFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      files.push(...collectTsFiles(fullPath));
      continue;
    }
    if (entry.endsWith(".ts")) {
      files.push(fullPath);
    }
  }
  return files;
}

/** Matches module specifiers for import/export ... from "<path>" and dynamic import("<path>"). */
function collectImportSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  const staticPattern = /(?:import|export)\s[^;]*?from\s*["']([^"']+)["']/g;
  const dynamicPattern = /import\s*\(\s*["']([^"']+)["']\s*\)/g;
  for (const pattern of [staticPattern, dynamicPattern]) {
    for (const match of source.matchAll(pattern)) {
      specifiers.push(match[1]);
    }
  }
  return specifiers;
}

/**
 * Reference characteristics of the old protocol directory: the path contains the "pixcode-protocol/" segment.
 * No need to exclude logic: "pixcode-protocol-v4/" is "-v4/" after "protocol" instead of "/", and the literals naturally do not match;
 * On the contrary, the (?!.*-v4) added earlier will mistakenly allow old directory files such as "pixcode-protocol/xx-v4.js" (lookahead false negative).
 */
function isLegacyProtocolImport(specifier: string): boolean {
  return /(?:^|\/)pixcode-protocol\//.test(specifier.replace(/\\/g, "/"));
}

describe("v4 native border ban (no bridge)", () => {
  it("No files under pixcode-protocol-v4/ may be imported into the old protocol directory (pixcode-protocol/)", () => {
    const violations: string[] = [];
    for (const file of collectTsFiles(v4Dir)) {
      const source = readFileSync(file, "utf8");
      for (const specifier of collectImportSpecifiers(source)) {
        if (isLegacyProtocolImport(specifier)) {
          violations.push(`${relative(v4Dir, file)} → ${specifier}`);
        }
      }
    }
    expect(
      violations,
      `the v4 native layer imports the legacy protocol (violates the 08-phasing M4 "no bridge" ban):\n${violations.join("\n")}`,
    ).toEqual([]);
  });
});
