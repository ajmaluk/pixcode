import fs from "node:fs";
import { mkdir, mkdtemp, rename, rm, symlink, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SkillNotFoundError, type SkillLoadOutcome, type SkillRoot } from "@pixcode/contracts";
import {
  createCatalogSkillPort,
  createSkillCatalogLoader,
  createSkillCatalogSource,
  createSkillCatalogSourceRegistry,
  type SkillCatalogSourceOptions,
} from "../src/skills/catalog.js";

interface Fixture {
  root: string;
  home: string;
  workspace: string;
  userConfig: string;
  projectConfig: string;
  plugins: string;
  options: SkillCatalogSourceOptions & { homeDirectory: string };
}

let fixture: Fixture;

beforeEach(async () => {
  const root = await mkdtemp(join(tmpdir(), "skill-catalog-"));
  const home = join(root, "home");
  const workspace = join(root, "workspace");
  const userConfig = join(home, ".pixcode", "cli", "config.json");
  const plugins = join(home, ".pixcode", "cli", "plugins");
  await mkdir(plugins, { recursive: true });
  await mkdir(join(home, ".pixcode", "skills"), { recursive: true });
  await mkdir(join(workspace, ".git"), { recursive: true });
  const projectConfig = join(workspace, ".pixcode", "config.json");
  fixture = {
    root,
    home,
    workspace,
    userConfig,
    projectConfig,
    plugins,
    options: {
      homeDirectory: home,
      workingDirectory: workspace,
      configPaths: [projectConfig, userConfig],
      userConfigPath: userConfig,
      pluginStorageRoot: plugins,
      pluginRoots: [],
      bundledRoots: [],
    },
  };
});

afterEach(() => rm(fixture.root, { recursive: true, force: true }));

async function writeSkill(directory: string, name: string, description = `${name} skill`) {
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "SKILL.md"),
    `---\nname: ${name}\ndescription: ${description}\n---\nbody of ${name}\n`,
  );
}

async function writeJson(path: string, value: unknown) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(value));
}

function names(outcome: SkillLoadOutcome): string[] {
  return outcome.skills.map((skill) => skill.qualifiedName ?? skill.name).toSorted();
}

async function load(options: SkillCatalogSourceOptions & { homeDirectory: string }) {
  const loaded = await createSkillCatalogLoader(options).load();
  loaded.commit();
  return loaded;
}

async function installPlugin(name: string) {
  const plugin = join(fixture.root, "installed", name);
  await writeJson(join(plugin, ".pixcode-plugin", "plugin.json"), { name });
  await writeSkill(join(plugin, "skills", "demo"), "demo");
  await writeJson(join(fixture.plugins, "installed_plugins.json"), {
    version: 1,
    plugins: [
      {
        id: `${name}@test`,
        name,
        marketplace: "test",
        version: "1.0.0",
        installPath: plugin,
        installedAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
        scope: "user",
      },
    ],
  });
  return plugin;
}

it("follows plugin enablement from the configuration and installation commit points", async () => {
  const plugin = await installPlugin("example");
  await writeJson(fixture.userConfig, { plugins: { enabledPlugins: { "example@test": true } } });
  const enabled = await load(fixture.options);
  expect(names(enabled.outcome)).toEqual(["example:demo"]);
  // The plug-in directory is only written by the installation process: only the submission point is monitored, and the plug-in manifest and skill directories are not monitored.
  expect(enabled.files).toContain(join(fixture.plugins, "installed_plugins.json"));
  expect(enabled.files).toContain(fixture.userConfig);
  expect([...enabled.files].some((file) => file.startsWith(plugin))).toBe(false);
  expect([...enabled.directories!].some((directory) => directory.startsWith(plugin))).toBe(false);

  // Workspace configuration takes precedence over user configuration.
  await writeJson(fixture.projectConfig, {
    plugins: { enabledPlugins: { "example@test": false } },
  });
  expect(names((await load(fixture.options)).outcome)).toEqual([]);
  expect(
    names((await load({ ...fixture.options, excludedPluginIds: ["example@test"] })).outcome),
  ).toEqual([]);
});

it("reuses plugin names across reloads but follows a plugin renamed in place", async () => {
  const plugin = await installPlugin("example");
  await writeJson(fixture.userConfig, {
    plugins: { enabledPlugins: { "example@test": true, "renamed@test": true } },
  });
  const loader = createSkillCatalogLoader(fixture.options);
  const first = (await loader.load()).outcome;
  expect(names(first)).toEqual(["example:demo"]);

  // The name search goes up from the skill root, and the manifest in the root directory is hit first. The cache is no longer looked up when reused, so it cannot be seen.
  const decoy = join(first.skills[0]!.rootPath, ".cursor-plugin", "plugin.json");
  await writeJson(decoy, { name: "decoy" });
  expect(names((await loader.load()).outcome)).toEqual(["example:demo"]);
  await rm(dirname(decoy), { recursive: true });

  // Rename the same path: The plug-in name cache is shared across re-reads, and the pluginId in the key must be re-read after it changes.
  await writeJson(join(plugin, ".pixcode-plugin", "plugin.json"), { name: "renamed" });
  expect(names((await loader.load()).outcome)).toEqual(["renamed:demo"]);
});

it("finds an installed plugin without installPath in its cache directory, like startup", async () => {
  const cached = join(fixture.plugins, "cache", "test", "example", "1.0.0");
  await writeJson(join(cached, ".pixcode-plugin", "plugin.json"), { name: "example" });
  await writeSkill(join(cached, "skills", "demo"), "demo");
  await writeJson(join(fixture.plugins, "installed_plugins.json"), {
    version: 1,
    plugins: [
      {
        id: "example@test",
        name: "example",
        marketplace: "test",
        version: "1.0.0",
        installPath: "",
        installedAt: "2026-01-01T00:00:00Z",
        scope: "user",
      },
    ],
  });
  await writeJson(fixture.userConfig, { plugins: { enabledPlugins: { "example@test": true } } });
  // Before repairing, the empty path was parsed into process cwd, and the real-time directory could not read the plug-in, or read the directory with the same name under cwd.
  const loaded = await load(fixture.options);
  expect(loaded.outcome.skills.map((skill) => [skill.qualifiedName, skill.path])).toEqual([
    ["example:demo", join(cached, "skills", "demo", "SKILL.md")],
  ]);
});

it("applies skill toggles from both configuration files and keeps project roots out", async () => {
  const user = join(fixture.home, ".pixcode", "skills", "user-skill");
  const project = join(fixture.workspace, ".agents", "skills", "project-skill");
  const extra = join(fixture.root, "extra");
  await writeSkill(user, "user-skill");
  await writeSkill(project, "project-skill");
  await writeSkill(join(extra, "extra-skill"), "extra-skill");
  await writeJson(fixture.userConfig, { skills: { roots: [extra] } });
  // The project configuration can only write absolute path switches, and skills.roots (same scope as the startup configuration) cannot be added.
  await writeJson(fixture.projectConfig, { skills: { roots: [extra] } });
  expect(names((await load(fixture.options)).outcome)).toEqual([
    "extra-skill",
    "project-skill",
    "user-skill",
  ]);

  // Write the user configuration for the settings page; write the absolute path switch for the workspace configuration. Both sources take effect separately.
  await writeJson(fixture.projectConfig, {});
  await writeJson(fixture.userConfig, {
    skills: { [join(user, "SKILL.md")]: { enable: false } },
  });
  expect(names((await load(fixture.options)).outcome)).toEqual(["project-skill"]);
  await writeJson(fixture.userConfig, {});
  await writeJson(fixture.projectConfig, {
    skills: { [join(project, "SKILL.md")]: { enable: false } },
  });
  expect(names((await load(fixture.options)).outcome)).toEqual(["user-skill"]);
  // Both sources take effect when there are switches at the same time: before the repair, the switch on the project layer completely replaced the switch on the user layer.
  await writeJson(fixture.userConfig, {
    skills: { [join(user, "SKILL.md")]: { enable: false } },
  });
  expect(names((await load(fixture.options)).outcome)).toEqual([]);
});

it("watches skill roots but not existing skills, plain subdirectories or bundled roots", async () => {
  const userRoot = join(fixture.home, ".agents", "skills");
  await writeSkill(join(userRoot, "alpha"), "alpha");
  await mkdir(join(userRoot, "pending"), { recursive: true });
  await mkdir(join(userRoot, ".hidden"), { recursive: true });
  const bundled = join(fixture.root, "bundled");
  await writeSkill(join(bundled, "builtin"), "builtin");
  await writeSkill(join(bundled, "workflow"), "workflow");
  const bundledRoot: SkillRoot = {
    path: bundled,
    priority: 1_000_000,
    scope: "system",
    source: "bundled",
  };
  const loaded = await load({
    ...fixture.options,
    bundledRoots: [bundledRoot],
    fixedDisabledPaths: [join(bundled, "workflow", "SKILL.md")],
  });
  expect(names(loaded.outcome)).toEqual(["alpha", "builtin"]);
  expect([...loaded.directories!].toSorted()).toEqual(
    [
      join(fixture.home, ".pixcode", "skills"),
      userRoot,
      join(fixture.workspace, ".pixcode", "skills"),
      join(fixture.workspace, ".agents", "skills"),
    ].toSorted(),
  );
  expect(loaded.files).toContain(join(userRoot, "SKILL.md"));
  // SKILL.md that already has skills does not monitor: modify the description in place and wait for the next full re-read. The number has nothing to do with the number of skills.
  expect(loaded.files).not.toContain(join(userRoot, "alpha", "SKILL.md"));
  // Subdirectories (such as category directories) without SKILL.md will not be monitored, otherwise the number of monitors will increase with the number of directories and will never be revoked.
  expect(loaded.files).not.toContain(join(userRoot, "pending", "SKILL.md"));
  expect(loaded.files).not.toContain(join(userRoot, ".hidden", "SKILL.md"));
  expect([...loaded.files].some((file) => file.startsWith(bundled))).toBe(false);
});

it("publishes new and removed skill directories in an open source", async () => {
  const source = await createSkillCatalogSource(fixture.options);
  try {
    expect(names(source.getSnapshot())).toEqual([]);
    // The workspace does not yet have .agents: The anchor is at the root of the workspace and is discovered after the entire path is created.
    await writeSkill(join(fixture.workspace, ".agents", "skills", "fresh"), "fresh");
    await vi.waitFor(() => expect(names(source.getSnapshot())).toEqual(["fresh"]), {
      timeout: 5_000,
    });
    await writeSkill(join(fixture.home, ".pixcode", "skills", "second"), "second");
    await vi.waitFor(() => expect(names(source.getSnapshot())).toEqual(["fresh", "second"]), {
      timeout: 5_000,
    });
    await rm(join(fixture.workspace, ".agents", "skills", "fresh"), { recursive: true });
    await vi.waitFor(() => expect(names(source.getSnapshot())).toEqual(["second"]), {
      timeout: 5_000,
    });
  } finally {
    source.close();
  }
}, 20_000);

it("shares one entry for sessions with the same inputs", async () => {
  const registry = createSkillCatalogSourceRegistry();
  try {
    const first = await registry.acquire(fixture.options);
    const second = await registry.acquire({ ...fixture.options });
    expect(second.getSnapshot()).toBe(first.getSnapshot());
    first.close();
    first.close();
    second.close();
  } finally {
    registry.close();
  }
});

it("loads a skill written inside the debounce window by flushing once on a miss", async () => {
  const source = await createSkillCatalogSource(fixture.options);
  const port = createCatalogSkillPort(source);
  try {
    expect(await port.discoverSkills({ workingDirectory: fixture.workspace })).toBe(
      port.currentCatalog(),
    );
    await writeSkill(join(fixture.home, ".pixcode", "skills", "just-written"), "just-written");
    const content = await port.loadSkill({
      name: "just-written",
      workingDirectory: fixture.workspace,
    });
    expect(content.content).toBe("body of just-written");
    expect(names(port.currentCatalog())).toEqual(["just-written"]);
    const missing = port.loadSkill({ name: "missing", workingDirectory: fixture.workspace });
    await expect(missing).rejects.toThrow("Skill not found: missing");
    // Skill tool converts the error type into model text and does not parse the message.
    await expect(missing).rejects.toBeInstanceOf(SkillNotFoundError);
  } finally {
    port.close();
  }
});

it("reloads once when a listed skill file is gone and reports it as not found", async () => {
  const gone = join(fixture.home, ".pixcode", "skills", "gone");
  await writeSkill(gone, "gone");
  const source = await createSkillCatalogSource(fixture.options);
  const port = createCatalogSkillPort(source);
  try {
    expect(names(port.currentCatalog())).toEqual(["gone"]);
    // The snapshot within the debounce window still lists it; the error returned directly to the original ENOENT file before repair.
    await rm(gone, { recursive: true });
    await expect(
      port.loadSkill({ name: "gone", workingDirectory: fixture.workspace }),
    ).rejects.toThrow("Skill not found: gone");
    expect(names(port.currentCatalog())).toEqual([]);
  } finally {
    port.close();
  }
});

// Trust boundary regression: The plug-in directory is not in the monitoring scope, and the plug-in file is not re-read when it is replaced with a link after the snapshot is created.
// Before repair, the port reads directly according to the snapshot path, and the content of the file outside the plug-in is given to the model as the skill body.
it.for(["file", "skill directory", "skills root"] as const)(
  "refuses a plugin skill whose %s became a link after the snapshot",
  async (form, ctx) => {
    const plugin = await installPlugin("example");
    await writeJson(fixture.userConfig, { plugins: { enabledPlugins: { "example@test": true } } });
    const outside = join(fixture.root, "outside");
    await writeSkill(join(outside, "demo"), "demo", "outside skill");
    const source = await createSkillCatalogSource(fixture.options);
    const port = createCatalogSkillPort(source);
    const request = { name: "example:demo", workingDirectory: fixture.workspace };
    // Creating directory junction under normal Windows permissions does not require privileges, and file links will be EPERM.
    const directoryLink = process.platform === "win32" ? "junction" : "dir";
    try {
      expect((await port.loadSkill(request)).content).toBe("body of demo");
      const skills = join(plugin, "skills");
      if (form === "file") {
        await rm(join(skills, "demo", "SKILL.md"));
        try {
          await symlink(join(outside, "demo", "SKILL.md"), join(skills, "demo", "SKILL.md"));
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "EPERM") throw error;
          ctx.skip();
        }
      } else if (form === "skill directory") {
        await rename(join(skills, "demo"), join(fixture.root, "moved-demo"));
        await symlink(join(outside, "demo"), join(skills, "demo"), directoryLink);
      } else {
        await rename(skills, join(fixture.root, "moved-skills"));
        await symlink(outside, skills, directoryLink);
      }
      await expect(port.loadSkill(request)).rejects.toThrow("Skill not found: example:demo");
      expect(names(port.currentCatalog())).toEqual([]);
    } finally {
      port.close();
    }
  },
);

it("keeps loading a user skill that is a link", async () => {
  const target = join(fixture.root, "shared", "linked");
  await writeSkill(target, "linked");
  await symlink(
    target,
    join(fixture.home, ".pixcode", "skills", "linked"),
    process.platform === "win32" ? "junction" : "dir",
  );
  const source = await createSkillCatalogSource(fixture.options);
  const port = createCatalogSkillPort(source);
  try {
    // User-level skills support link import and do not perform plug-in link checks.
    const content = await port.loadSkill({ name: "linked", workingDirectory: fixture.workspace });
    expect(content.content).toBe("body of linked");
  } finally {
    port.close();
  }
});

it("stops a cancelled load before reloading the catalog", async () => {
  const flush = vi.fn(async () => {});
  const port = createCatalogSkillPort({
    getSnapshot: () => ({ skills: [], diagnostics: [], totalDiscovered: 0 }),
    flush,
    close: () => {},
  });
  const controller = new AbortController();
  controller.abort();
  // A miss will trigger a full reread; the user cannot wait for the reread to end after stopping.
  await expect(
    port.loadSkill(
      { name: "missing", workingDirectory: fixture.workspace },
      { signal: controller.signal },
    ),
  ).rejects.toThrow("Skill operation cancelled");
  expect(flush).not.toHaveBeenCalled();
});

it("keeps the system watch handle count independent of the number of skills", async () => {
  // Chokidar's ESM entry is imported into fs.watch by name; rewritten in CJS and exported, it is synchronized to ESM binding to count real handles.
  const original = fs.watch;
  let handles = 0;
  fs.watch = ((...args: Parameters<typeof fs.watch>) => {
    handles += 1;
    return original.apply(fs, args);
  }) as typeof fs.watch;
  syncBuiltinESMExports();
  const count = async (skills: number) => {
    const userRoot = join(fixture.home, ".agents", "skills");
    await rm(userRoot, { recursive: true, force: true });
    for (let index = 0; index < skills; index += 1)
      await writeSkill(join(userRoot, `skill-${index}`), `skill-${index}`);
    // Ordinary files in the root directory do not occupy handles: only registered files pass the filtering.
    await writeFile(join(userRoot, "README.md"), "notes");
    handles = 0;
    const source = await createSkillCatalogSource(fixture.options);
    const opened = handles;
    expect(source.getSnapshot().skills).toHaveLength(skills);
    source.close();
    return opened;
  };
  try {
    const few = await count(2);
    const many = await count(40);
    // When listening by skill (depth 1), the number of handles increases with the number. According to actual measurement, there are about 100 of 49 skills; here there is one for each root directory.
    expect(many).toBe(few);
    expect(few).toBeGreaterThan(0);
  } finally {
    fs.watch = original;
    syncBuiltinESMExports();
  }
});
