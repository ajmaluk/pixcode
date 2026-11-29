import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { OFFICIAL_DESIGN_REQUIRED_SEED_PATHS } from "../../../apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-definitions.js";
import { REMOTE_AGENT_OFFICIAL_PLUGIN_REQUIRED_RELATIVE_PATHS } from "../src/remote/pixcodeAgentOfficialPluginAssets.js";

// The design rule files and scripts are read/executed on demand in the session. If the remote copy is missing, it will only fail when used; a required path before remote deployment.
// Therefore all required paths to the local seed must be overridden. The server does not rely on bootstrap when running. Here, the two lists are mechanically compared.
describe("remote official plugin required paths", () => {
  it("design covers all required paths to local seed (references consistent with disk, 7 runtime scripts, hooks)", () => {
    const remote = new Set<string>(REMOTE_AGENT_OFFICIAL_PLUGIN_REQUIRED_RELATIVE_PATHS);
    const missing = OFFICIAL_DESIGN_REQUIRED_SEED_PATHS.map(
      (path) => `design-plugin/${path}`,
    ).filter((path) => !remote.has(path));
    expect(missing).toEqual([]);
    const seeds: readonly string[] = OFFICIAL_DESIGN_REQUIRED_SEED_PATHS;
    // The rule files are read on demand, and an error will only be reported when registering one missing file: the seed list must be equal to the packaged references directory.
    const referencesDir = fileURLToPath(
      new URL(
        "../../../apps/pixcode-cli/packages/design-plugin/skills/design/references/",
        import.meta.url,
      ),
    );
    expect(seeds.filter((path) => path.startsWith("skills/design/references/")).sort()).toEqual(
      readdirSync(referencesDir)
        .filter((name) => name.endsWith(".md"))
        .map((name) => `skills/design/references/${name}`)
        .sort(),
    );
    // build-catalog.mjs / frontmatter.mjs is only generated during development and does not come with the package; it will be executed in other script sessions.
    expect(seeds.filter((path) => path.startsWith("skills/design/scripts/"))).toHaveLength(7);
  });
});
