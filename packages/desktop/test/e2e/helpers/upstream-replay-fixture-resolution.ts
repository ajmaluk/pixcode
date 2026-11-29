import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { dirname, join } from "node:path";

export type UpstreamReplayFixtureMode = "compatible" | "strict-case-local";
export type UpstreamE2EHttpMode = "capture" | "replay";

export async function resolvePluginReplayFixturePaths({
  fixtureRoot,
  specs,
}: {
  fixtureRoot: string;
  specs: readonly string[];
}): Promise<string[]> {
  // Reason: The old compatible entry returns the directory, and the replay loader throws EISDIR when reading the JSON file.
  // Expands only the realm's JSON files; does not recursively load subdirectories, nor change case-local precedence.
  const directories = ["plugin-mcp-skill", "plugin-management"]
    .filter((domain) => specs.some((spec) => spec.includes(`${domain}-`)))
    .map((domain) => join(fixtureRoot, domain));
  const files = await Promise.all(
    directories.map(async (directory) => {
      const entries = await readdir(directory, { withFileTypes: true }).catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return [];
          throw error;
        },
      );
      return entries
        .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
        .map((entry) => join(directory, entry.name))
        .sort();
    }),
  );
  return files.flat();
}

export function resolveUpstreamE2EHttpMode({
  explicitReplayFixture,
  manualReview,
  requestedMode,
}: {
  explicitReplayFixture: boolean;
  manualReview: boolean;
  requestedMode?: string;
}): UpstreamE2EHttpMode {
  if (manualReview && explicitReplayFixture) {
    if (requestedMode === "capture") {
      throw new Error(
        "E2E_PROVIDER_REPLAY_FIXTURE_PATH cannot be combined with E2E_PROVIDER_HTTP_MODE=capture.",
      );
    }
    return "replay";
  }
  if (manualReview) {
    if (requestedMode && requestedMode !== "capture") {
      throw new Error(
        "Manual review defaults to capture; set E2E_PROVIDER_REPLAY_FIXTURE_PATH for pending replay.",
      );
    }
    return "capture";
  }
  return requestedMode === "capture" ? "capture" : "replay";
}

export function resolveUpstreamE2EHttpModeForWorker({
  caseLocalReplayFixtureAvailable = false,
  explicitReplayFixture,
  requestedMode,
  specs,
}: {
  caseLocalReplayFixtureAvailable?: boolean;
  explicitReplayFixture: boolean;
  requestedMode?: string;
  specs: readonly string[];
}): UpstreamE2EHttpMode {
  const captureFlags = new Set(
    specs.map((spec) => {
      const normalized = spec.replaceAll("\\", "/");
      return (
        (normalized.includes("/manual-review/") && !caseLocalReplayFixtureAvailable) ||
        normalized.endsWith("/upstream-provider.test.ts")
      );
    }),
  );
  if (captureFlags.size > 1) {
    throw new Error(
      "A single E2E worker cannot mix replay and capture specs because their provider HTTP modes differ.",
    );
  }
  return resolveUpstreamE2EHttpMode({
    explicitReplayFixture,
    // Upstream provider smoke and manual-review of missing fixtures verify the real upstream; there is certainty
    // The pending case of the case-local fixture uses replay to avoid the true model shape from destroying the precise assertion.
    manualReview: captureFlags.has(true),
    requestedMode,
  });
}

export function hasUpstreamCaseLocalReplayFixtureForWorker({
  caseFixtureDir,
  pathExists = existsSync,
  specs,
}: {
  caseFixtureDir: string;
  pathExists?: (path: string) => boolean;
  specs: readonly string[];
}): boolean {
  const caseNames = specs
    .map(resolveConversationSessionCaseName)
    .filter((caseName): caseName is string => Boolean(caseName));
  return (
    caseNames.length > 0 &&
    caseNames.length === specs.length &&
    caseNames.every((caseName) => pathExists(join(caseFixtureDir, `${caseName}.json`)))
  );
}

interface ResolveUpstreamReplayFixturePathsOptions {
  caseFixtureDir: string;
  caseManifestDir: string;
  commonFixturePath: string;
  configuredFixturePaths: string[] | null;
  legacyFixturePaths: string[];
  mode: UpstreamReplayFixtureMode;
  pathExists?: (path: string) => boolean;
  pluginFixturePaths: string[];
  specs: string[];
}

export function resolveUpstreamReplayFixturePaths({
  caseFixtureDir,
  caseManifestDir,
  commonFixturePath,
  configuredFixturePaths,
  legacyFixturePaths,
  mode,
  pathExists = existsSync,
  pluginFixturePaths,
  specs,
}: ResolveUpstreamReplayFixturePathsOptions): string[] {
  if (configuredFixturePaths) {
    if (mode === "strict-case-local") {
      // Reason for fix: strict CI can once again bypass the case-local contract and load the legacy pool if it accepts explicit fixture overrides.
      throw new Error(
        "E2E_PROVIDER_REPLAY_FIXTURE_PATH cannot be used with strict-case-local replay fixtures.",
      );
    }
    return uniquePaths(configuredFixturePaths);
  }

  const caseNames = uniquePaths(
    specs
      .map(resolveConversationSessionCaseName)
      .filter((caseName): caseName is string => Boolean(caseName)),
  );
  const caseFixturePaths = caseNames.map((caseName) => join(caseFixtureDir, `${caseName}.json`));
  // After the conversion, the fixture is no longer explicitly specified; the original parser only recognizes conversation, causing plug-ins and UI use cases to lose the response of this case.
  // Load by existing domain fixtures to avoid bringing the entire plugin response pool into a single use case.
  const additionalCases = specs.flatMap((spec) => {
    const relative = spec.replaceAll("\\", "/").split("/test/e2e/")[1];
    if (!relative) return [];
    const parts = relative.replace("manual-review/pending/", "").split("/");
    const name = parts.at(-1)?.replace(/\.test\.ts$/, "");
    const domain = parts.length === 1 ? "ui-shell" : parts[0];
    if (!name || name.includes("*") || !domain || domain === "conversation-session") return [];
    const fixturePath = join(
      dirname(caseFixtureDir),
      domain === "plugins" ? "plugin-management" : domain,
      `${name}.json`,
    );
    if (!pathExists(fixturePath)) return [];
    return [{ fixturePath, manifestPath: join(dirname(caseManifestDir), domain, `${name}.json`) }];
  });

  if (mode === "strict-case-local") {
    const missingPaths = [
      ...(pathExists(commonFixturePath) ? [] : [`common fixture: ${commonFixturePath}`]),
      ...additionalCases
        .filter(({ manifestPath }) => !pathExists(manifestPath))
        .map(({ manifestPath }) => `case manifest: ${manifestPath}`),
      ...caseNames.flatMap((caseName) => {
        const manifestPath = join(caseManifestDir, `${caseName}.json`);
        const fixturePath = join(caseFixtureDir, `${caseName}.json`);
        return [
          ...(pathExists(manifestPath) ? [] : [`case manifest: ${manifestPath}`]),
          ...(pathExists(fixturePath) ? [] : [`case fixture: ${fixturePath}`]),
        ];
      }),
    ];
    if (missingPaths.length > 0) {
      throw new Error(
        `Strict case-local Upstream replay fixtures are incomplete:\n${missingPaths
          .map((path) => `- ${path}`)
          .join("\n")}`,
      );
    }
  }

  return uniquePaths([
    ...(pathExists(commonFixturePath) ? [commonFixturePath] : []),
    ...caseFixturePaths.filter(pathExists),
    ...additionalCases.map(({ fixturePath }) => fixturePath),
    ...(mode === "strict-case-local" ? [] : pluginFixturePaths),
    // Reason for fix: formal CI must make the missing matcher fail directly, and the case-local fixture false green can no longer be replaced by the historical shared pool.
    ...(mode === "strict-case-local" ? [] : legacyFixturePaths),
  ]);
}

function resolveConversationSessionCaseName(spec: string): string | null {
  const normalized = spec.replaceAll("\\", "/");
  if (!normalized.includes("/test/e2e/conversation-session/")) {
    return null;
  }
  const fileName = normalized.split("/").at(-1) ?? "";
  if (!fileName.endsWith(".test.ts") || fileName.includes("*")) {
    return null;
  }
  return fileName.slice(0, -".test.ts".length);
}

function uniquePaths(paths: string[]): string[] {
  return [...new Set(paths)];
}
