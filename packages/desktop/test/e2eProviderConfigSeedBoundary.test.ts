import { readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("../wdio.conf.ts", import.meta.url), "utf8");
const seedHelperSource = readFileSync(
  new URL("./e2e/helpers/model-provider-restart-config.ts", import.meta.url),
  "utf8",
);
const e2eRoot = new URL("./e2e/", import.meta.url);

describe("Desktop E2E Provider seed boundary", () => {
  it("Normal WDIO fixtures no longer write the old model-providers.json", () => {
    expect(source).not.toContain("E2E_MODEL_PROVIDERS_FILE");
    expect(source).toContain("seedPersonalProviderConfig");
  });

  it("Normal WDIO fixture no longer copies Provider to old CLI Config", () => {
    const writerStart = source.indexOf("function seedE2EWorkerModelStreamConfig");
    const writerEnd = source.indexOf("async function seedModelOutputTokenProviders");
    const cliWriterSource = source.slice(writerStart, writerEnd);

    expect(writerStart).toBeGreaterThanOrEqual(0);
    expect(writerEnd).toBeGreaterThan(writerStart);
    // Only the write boundaries of Provider seed are constrained here. Other E2Es (e.g. workspace plugin) will also
    // To legally read and write the same CLI config, the Provider contract cannot be indirectly expressed by the number of full file references.
    expect(cliWriterSource).toContain("E2E_CLI_CONFIG_FILE");
    expect(cliWriterSource).not.toContain("provider:");
    expect(cliWriterSource).not.toContain("model:");
  });

  it("Personal Config seed no longer takes the old Provider Store DTO as input", () => {
    expect(source).not.toMatch(/\bModelProviderConfig\b/u);
    expect(seedHelperSource).not.toMatch(/\bModelProviderConfig\b/u);
    expect(seedHelperSource).not.toContain("isModelProviderModelConfig");
    expect(seedHelperSource).not.toContain("resolveModelProviderApiFormat");
  });

  it("E2E observations and assertions no longer rely on the old Provider Store top-level DTO", () => {
    const legacyReferences = collectTypeScriptSources(e2eRoot).filter(({ source }) =>
      /\bModelProviderConfig\b/u.test(source),
    );

    expect(legacyReferences.map(({ path }) => path)).toEqual([]);
  });
});

function collectTypeScriptSources(root: URL): Array<{ path: string; source: string }> {
  const result: Array<{ path: string; source: string }> = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const child = new URL(`${entry.name}${entry.isDirectory() ? "/" : ""}`, root);
    if (entry.isDirectory()) {
      result.push(...collectTypeScriptSources(child));
    } else if (extname(entry.name) === ".ts") {
      result.push({
        path: join(root.pathname, entry.name),
        source: readFileSync(child, "utf8"),
      });
    }
  }
  return result;
}
