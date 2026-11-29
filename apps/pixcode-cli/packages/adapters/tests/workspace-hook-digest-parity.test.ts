import { mkdtempSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createConfig } from "../src/config/index.js";
import {
  buildWorkspaceHookBundleSnapshot,
  readWorkspaceHookProjectSources,
  resolveWorkspaceHookRuntimeRoot,
  workspaceHooksConfigSchema,
  type WorkspaceHooksConfig,
} from "@pixcode/shared/workspace-hook-discovery";

const roots: string[] = [];

function makeRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "pixcode-hook-runtime-parity-"));
  roots.push(root);
  return root;
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

async function readJsonIfDefined(path: string): Promise<unknown | undefined> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as unknown;
  } catch {
    return undefined;
  }
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { force: true, recursive: true })));
});

/**
 * D17/M2 dual builder parity (real entry version on runtime side):
 * This test compares two **real** assembly products——
 *   actual: Runtime's createConfig (config-factory) product sources.project.workspaceHookSnapshot,
 *           The hierarchy contains DefaultRuntimeConfig.hooks/user config/project candidates/env/cli;
 *   reference: Assembly formula image of Settings (services/hooksService.loadHooks),
 *           That is, runtimeRoot = resolve([user.hooks, ...project hooks]), sources = project candidates
 *           (Both the services side and shared can directly call the same batch of APIs).
 * Changes in hierarchical order, merge semantics, and default values ​​on either side cause two snapshots to fork (bundleDigest or one-by-one snapshots).
 * resolved field is inconsistent), it must turn red here. Previously, both sides of the parity test on the services side were Settings.
 * A copy of the logic (Runtime never enters the equation) cannot change the Runtime fork; this test fills in the real side of the Runtime.
 */
describe("workspace hook Settings/Runtime dual builder digest parity (D17 runtime entry)", () => {
  it("Runtime createConfig snapshot is consistent with the output of the Settings assembly formula digest", async () => {
    const home = makeRoot();
    const workspace = makeRoot();
    await mkdir(join(workspace, ".git"));
    const userConfigPath = join(home, ".pixcode", "cli", "config.json");
    await writeJson(userConfigPath, { hooks: { enabled: true, timeoutMs: 30_000 } });
    await writeJson(join(workspace, "pixcode.json"), {
      hooks: {
        enabled: true,
        events: {
          Stop: [
            {
              matcher: ".*",
              hooks: [{ type: "command", command: "echo parity-root", async: true }],
            },
          ],
        },
      },
    });
    await writeJson(join(workspace, ".pixcode", "config.json"), {
      hooks: {
        enabled: true,
        events: {
          SessionStart: [
            { hooks: [{ type: "process", command: "node", args: ["hook.mjs"], timeoutMs: 5_000 }] },
          ],
        },
      },
    });

    // ── Measured side: Runtime real assembly (Default layer/user/project all enter runtimeRoot)──
    const result = createConfig({
      env: {},
      projectConfigPath: undefined,
      skipUserConfig: false,
      userConfigPath,
      workingDirectory: workspace,
      workspaceIdentity: workspace,
    });
    const runtimeSnapshot = result.sources.project.workspaceHookSnapshot;
    expect(runtimeSnapshot).toBeDefined();

    // ── Reference side: Settings assembly formula (equivalent shared-API sequence of hooksService.loadHooks)──
    const { sources: projectSources } = await readWorkspaceHookProjectSources({
      workingDirectory: workspace,
    });
    expect(projectSources.length).toBeGreaterThan(0);
    const userFile = (await readJsonIfDefined(userConfigPath)) as { hooks?: unknown } | undefined;
    const parsedUser = workspaceHooksConfigSchema.safeParse(userFile?.hooks);
    const userHooks: WorkspaceHooksConfig | undefined = parsedUser.success
      ? parsedUser.data
      : undefined;
    const settingsRoot = resolveWorkspaceHookRuntimeRoot([
      ...(userHooks ? [userHooks] : []),
      ...projectSources.map((source) => source.hooks),
    ]);
    const settingsSnapshot = buildWorkspaceHookBundleSnapshot({
      workspaceIdentity: workspace,
      workspacePath: workspace,
      sources: projectSources,
      runtimeRoot: settingsRoot,
    });
    expect(settingsSnapshot).toBeDefined();

    expect(runtimeSnapshot?.bundleDigest).toBe(settingsSnapshot?.bundleDigest);
    expect(runtimeSnapshot?.hooks.map((hook) => hook.hookDeclarationDigest)).toEqual(
      settingsSnapshot?.hooks.map((hook) => hook.hookDeclarationDigest),
    );
    expect(runtimeSnapshot?.hooks.map((hook) => hook.resolvedTimeoutMs)).toEqual(
      settingsSnapshot?.hooks.map((hook) => hook.resolvedTimeoutMs),
    );
    expect(runtimeSnapshot?.hooks.map((hook) => hook.configuredEnabled)).toEqual(
      settingsSnapshot?.hooks.map((hook) => hook.configuredEnabled),
    );
    // user hooks.enabled=true must be passed to runtimeHooksEnabled=true (otherwise both sides will be closed silently)
    expect(runtimeSnapshot?.hooks.every((hook) => hook.runtimeHooksEnabled)).toBe(true);
  });

  it("Export the runtimeRoot actually used by the snapshot for toggle reconstruction to reuse the same value.", async () => {
    // Regression: The audit request is deduced by config-factory traversing all layers of default/user/project/env/cli
    // runtimeRoot, and "toggle under review" was pressed in create-app to single-layer runtimeConfig.hooks
    // Create another copy. As long as there is one difference between the two, bundleDigest is different, and toggle is misjudged as
    // snapshot_mismatch (2026-08-10 UAT actual measurement). This locks the consistency of the exported value with the snapshot,
    // Make reuse a structural constraint rather than a coincidence where two derivations happen to be equal.
    const workspace = makeRoot();
    await writeJson(join(workspace, ".pixcode", "config.json"), {
      hooks: {
        enabled: true,
        // Deliberate deviation from the default: a single-layer reconstruction would fall back to 60_000 / 32_768, thus exposing the fork.
        timeoutMs: 10_000,
        maxOutputBytes: 65_536,
        events: {
          SessionStart: [
            { matcher: "startup", hooks: [{ type: "command", command: "echo parity" }] },
          ],
        },
      } satisfies WorkspaceHooksConfig,
    });

    const config = await createConfig({ workingDirectory: workspace });
    const exported = config.sources.project.workspaceHookRuntimeRoot;
    expect(exported).toEqual({ enabled: true, timeoutMs: 10_000, maxOutputBytes: 65_536 });

    // Rebuilding with the exported runtimeRoot must reproduce the bundleDigest of the audit snapshot.
    const { sources } = await readWorkspaceHookProjectSources({ workingDirectory: workspace });
    const rebuilt = buildWorkspaceHookBundleSnapshot({
      workspaceIdentity: workspace,
      workspacePath: workspace,
      sources,
      runtimeRoot: exported!,
    });
    expect(rebuilt?.bundleDigest).toBe(config.sources.project.workspaceHookSnapshot?.bundleDigest);
  });

  it("Only one source is generated when explicit path and auto-discovery point to the same file.", async () => {
    const workspace = makeRoot();
    await mkdir(join(workspace, ".git"));
    const configPath = join(workspace, "pixcode.json");
    await writeJson(configPath, {
      hooks: {
        enabled: true,
        events: {
          SessionStart: [{ hooks: [{ type: "command", command: "echo deduplicated" }] }],
        },
      },
    });

    const runtime = createConfig({
      env: {},
      projectConfigPath: configPath,
      skipUserConfig: true,
      workingDirectory: workspace,
      workspaceIdentity: workspace,
    }).sources.project.workspaceHookSnapshot;
    const { sources } = await readWorkspaceHookProjectSources({
      workingDirectory: workspace,
      explicitProjectConfigPath: configPath,
    });
    const settings = buildWorkspaceHookBundleSnapshot({
      workspaceIdentity: workspace,
      workspacePath: workspace,
      sources,
      runtimeRoot: resolveWorkspaceHookRuntimeRoot(sources.map((source) => source.hooks)),
    });

    expect(runtime?.sourceFiles).toHaveLength(1);
    expect(runtime?.sourceFiles[0]).toMatchObject({
      canonicalPath: configPath,
      discoveryOrder: 0,
      explicitProjectConfig: false,
    });
    expect(runtime?.bundleDigest).toBe(settings?.bundleDigest);
  });

  it("The damaged candidate still occupies the discoveryOrder, and the Runtime/Settings digest of the subsequent source is not properly positioned.", async () => {
    const workspace = makeRoot();
    await mkdir(join(workspace, ".git"));
    await writeFile(join(workspace, "pixcode.json"), "{broken", "utf8");
    await writeJson(join(workspace, ".pixcode", "config.json"), {
      hooks: {
        enabled: true,
        events: {
          Stop: [{ hooks: [{ type: "command", command: "echo valid-after-broken" }] }],
        },
      },
    });
    const explicitPath = join(workspace, "explicit-hooks.json");
    await writeJson(explicitPath, {
      hooks: {
        enabled: true,
        events: {
          UserPromptSubmit: [{ hooks: [{ type: "command", command: "echo explicit" }] }],
        },
      },
    });

    const runtime = createConfig({
      env: {},
      projectConfigPath: explicitPath,
      skipUserConfig: true,
      workingDirectory: workspace,
      workspaceIdentity: workspace,
    }).sources.project.workspaceHookSnapshot;
    const { sources } = await readWorkspaceHookProjectSources({
      workingDirectory: workspace,
      explicitProjectConfigPath: explicitPath,
    });
    const settings = buildWorkspaceHookBundleSnapshot({
      workspaceIdentity: workspace,
      workspacePath: workspace,
      sources,
      runtimeRoot: resolveWorkspaceHookRuntimeRoot(sources.map((source) => source.hooks)),
    });

    expect(runtime?.sourceFiles.map((source) => source.discoveryOrder)).toEqual([1, 2]);
    expect(settings?.sourceFiles.map((source) => source.discoveryOrder)).toEqual([1, 2]);
    expect(runtime?.bundleDigest).toBe(settings?.bundleDigest);
  });
});
