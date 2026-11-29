import { chmod, mkdtemp, rm, mkdir, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createNodeSkillAdapter } from "../src/skills/index.js";

describe("NodeSkillAdapter", () => {
  it.each(["plugin", "pixcode"] as const)(
    "limits nested Skill discovery only for plugin roots (%s)",
    async (source) => {
      const root = await mkdtemp(join(tmpdir(), "pixcode-skill-root-boundary-"));
      try {
        await writeSkill(root, "parent", "Parent skill");
        await mkdir(join(root, "child"));
        await writeSkill(join(root, "child"), "child", "Child skill");
        const result = await createNodeSkillAdapter().discoverSkills({
          roots: [{ path: root, priority: 0, scope: "user", source }],
          workingDirectory: root,
        });
        expect(result.skills.map((skill) => skill.name).sort()).toEqual(
          source === "plugin" ? ["parent"] : ["child", "parent"],
        );
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  );

  it("discovers project skills from SKILL.md metadata", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-skills-"));
    const skillDir = join(dir, ".pixcode", "skills", "demo-skill");

    try {
      await mkdir(skillDir, { recursive: true });
      await writeFile(
        join(skillDir, "SKILL.md"),
        [
          "---",
          "name: demo-skill",
          "description: Use this for demo workflows",
          "---",
          "",
          "# Demo",
        ].join("\n"),
      );

      const adapter = createNodeSkillAdapter({ homeDirectory: join(dir, "home") });
      const outcome = await adapter.discoverSkills({ workingDirectory: dir });

      expect(outcome.skills.map((skill) => skill.name)).toEqual(["demo-skill"]);
      expect(outcome.skills[0]?.description).toBe("Use this for demo workflows");
      expect(outcome.diagnostics).toEqual([]);
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("filters out skills disabled via config (enable:false path)", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-skills-"));
    const keptDir = join(dir, ".pixcode", "skills", "kept-skill");
    const disabledDir = join(dir, ".pixcode", "skills", "disabled-skill");

    try {
      await mkdir(keptDir, { recursive: true });
      await mkdir(disabledDir, { recursive: true });
      await writeSkill(keptDir, "kept-skill", "Stays available");
      await writeSkill(disabledDir, "disabled-skill", "Should be filtered");

      const adapter = createNodeSkillAdapter({
        homeDirectory: join(dir, "home"),
        disabledPaths: [join(disabledDir, "SKILL.md")],
      });
      const outcome = await adapter.discoverSkills({ workingDirectory: dir });

      // Only keep skills that have not been disabled; load reuse discover should also reject disabled items
      expect(outcome.skills.map((skill) => skill.name)).toEqual(["kept-skill"]);
      await expect(
        adapter.loadSkill({ name: "disabled-skill", workingDirectory: dir }),
      ).rejects.toThrow(/Skill not found/);
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("loads skill body without frontmatter", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-skills-"));
    const skillDir = join(dir, ".pixcode", "skills", "agent-skill");

    try {
      await mkdir(skillDir, { recursive: true });
      await writeFile(
        join(skillDir, "SKILL.md"),
        [
          "---",
          "name: agent-skill",
          "description: Agent-compatible skill",
          "---",
          "",
          "# Agent Skill",
          "",
          "Follow this workflow.",
        ].join("\n"),
      );

      const adapter = createNodeSkillAdapter({ homeDirectory: join(dir, "home") });
      const loaded = await adapter.loadSkill({ name: "agent-skill", workingDirectory: dir });

      expect(loaded.content).toContain("# Agent Skill");
      expect(loaded.content).not.toContain("description:");
      expect(loaded.baseDirectory).toBe(skillDir);
      expect(loaded.truncated).toBe(false);
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("discovers user skills imported as directory symlinks", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-skills-"));
    const sourceSkill = join(dir, "external-skills", "linked-skill");
    const userSkillRoot = join(dir, "home", ".pixcode", "skills");
    const linkedSkill = join(userSkillRoot, "linked-skill");

    try {
      await mkdir(sourceSkill, { recursive: true });
      await mkdir(userSkillRoot, { recursive: true });
      await writeSkill(sourceSkill, "linked-skill", "Imported via symlink");
      await symlink(sourceSkill, linkedSkill, process.platform === "win32" ? "junction" : "dir");

      const adapter = createNodeSkillAdapter({ homeDirectory: join(dir, "home") });
      const outcome = await adapter.discoverSkills({ workingDirectory: dir });
      const loaded = await adapter.loadSkill({ name: "linked-skill", workingDirectory: dir });

      expect(outcome.skills.map((skill) => skill.name)).toEqual(["linked-skill"]);
      expect(outcome.skills[0]?.description).toBe("Imported via symlink");
      expect(outcome.skills[0]?.path).toBe(join(linkedSkill, "SKILL.md"));
      expect(outcome.diagnostics).toEqual([]);
      expect(loaded.content).toContain("# Body");
      expect(loaded.baseDirectory).toBe(linkedSkill);
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("filters disabled skills when the scanned skill is a symlink to the configured path", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-skills-"));
    const sourceSkill = join(dir, "cloud-skills", "linked-disabled-skill");
    const userSkillRoot = join(dir, "home", ".pixcode", "skills");
    const linkedSkill = join(userSkillRoot, "linked-disabled-skill");

    try {
      await mkdir(sourceSkill, { recursive: true });
      await mkdir(userSkillRoot, { recursive: true });
      await writeSkill(sourceSkill, "linked-disabled-skill", "Disabled by real path");
      await symlink(sourceSkill, linkedSkill, process.platform === "win32" ? "junction" : "dir");

      const adapter = createNodeSkillAdapter({
        homeDirectory: join(dir, "home"),
        disabledPaths: [join(sourceSkill, "SKILL.md")],
      });
      const outcome = await adapter.discoverSkills({ workingDirectory: dir });

      expect(outcome.skills).toEqual([]);
      await expect(
        adapter.loadSkill({ name: "linked-disabled-skill", workingDirectory: dir }),
      ).rejects.toThrow(/Skill not found/);
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("loads skills without frontmatter by folder name", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-skills-"));
    const skillDir = join(dir, ".pixcode", "skills", "plain-skill");

    try {
      await mkdir(skillDir, { recursive: true });
      await writeFile(join(skillDir, "SKILL.md"), "# Plain Skill\nFollow this workflow.");

      const adapter = createNodeSkillAdapter({ homeDirectory: join(dir, "home") });
      const outcome = await adapter.discoverSkills({ workingDirectory: dir });
      const loaded = await adapter.loadSkill({ name: "plain-skill", workingDirectory: dir });

      expect(outcome.skills.map((skill) => skill.name)).toEqual(["plain-skill"]);
      expect(outcome.skills[0]?.description).toBe("");
      expect(outcome.skills[0]?.frontmatterKeys).toEqual([]);
      expect(outcome.diagnostics).toEqual([]);
      expect(loaded.content).toContain("# Plain Skill");
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("keeps same-name skills from different paths", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-skills-"));
    const projectSkill = join(dir, ".pixcode", "skills", "same-skill");
    const userSkill = join(dir, "home", ".pixcode", "skills", "same-skill");

    try {
      await mkdir(projectSkill, { recursive: true });
      await mkdir(userSkill, { recursive: true });
      await writeSkill(projectSkill, "same-skill", "Project description");
      await writeSkill(userSkill, "same-skill", "User description");

      const adapter = createNodeSkillAdapter({ homeDirectory: join(dir, "home") });
      const outcome = await adapter.discoverSkills({ workingDirectory: dir });
      const loaded = await adapter.loadSkill({ name: "same-skill", workingDirectory: dir });

      expect(outcome.skills.map((skill) => skill.description).toSorted()).toEqual([
        "Project description",
        "User description",
      ]);
      expect(loaded.metadata.description).toBe("User description");
      expect(outcome.diagnostics.map((diagnostic) => diagnostic.code)).not.toContain(
        "skill_duplicate_name",
      );
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("discovers project skills from ancestors up to the worktree root", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-skills-"));
    const nestedDirectory = join(dir, "packages", "core");
    const rootSkill = join(dir, ".pixcode", "skills", "root-skill");

    try {
      await mkdir(join(dir, ".git"), { recursive: true });
      await mkdir(nestedDirectory, { recursive: true });
      await mkdir(rootSkill, { recursive: true });
      await writeSkill(rootSkill, "root-skill", "Root-level agent skill");

      const adapter = createNodeSkillAdapter({ homeDirectory: join(dir, "home") });
      const outcome = await adapter.discoverSkills({ workingDirectory: nestedDirectory });

      expect(outcome.skills.map((skill) => skill.name)).toEqual(["root-skill"]);
      expect(outcome.skills[0]?.rootPath).toBe(join(dir, ".pixcode", "skills"));
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("keeps same-name skills from nearest and ancestor roots", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-skills-"));
    const nestedDirectory = join(dir, "packages", "core");
    const ancestorSkill = join(dir, ".pixcode", "skills", "same-skill");
    const nearestSkill = join(nestedDirectory, ".pixcode", "skills", "same-skill");

    try {
      await mkdir(join(dir, ".git"), { recursive: true });
      await mkdir(nestedDirectory, { recursive: true });
      await mkdir(ancestorSkill, { recursive: true });
      await mkdir(nearestSkill, { recursive: true });
      await writeSkill(ancestorSkill, "same-skill", "Ancestor description");
      await writeSkill(nearestSkill, "same-skill", "Nearest description");

      const adapter = createNodeSkillAdapter({ homeDirectory: join(dir, "home") });
      const outcome = await adapter.discoverSkills({ workingDirectory: nestedDirectory });

      expect(outcome.skills.map((skill) => skill.description).toSorted()).toEqual([
        "Ancestor description",
        "Nearest description",
      ]);
      expect(outcome.diagnostics.map((diagnostic) => diagnostic.code)).not.toContain(
        "skill_duplicate_name",
      );
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("discovers skills under .agents/skills", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-skills-"));
    const skillDir = join(dir, ".agents", "skills", "agents-dir-skill");

    try {
      await mkdir(skillDir, { recursive: true });
      await writeSkill(skillDir, "agents-dir-skill", "Lives under .agents/skills");

      const adapter = createNodeSkillAdapter({ homeDirectory: join(dir, "home") });
      const outcome = await adapter.discoverSkills({ workingDirectory: dir });

      expect(outcome.skills.map((skill) => skill.name)).toEqual(["agents-dir-skill"]);
      expect(outcome.skills[0]?.source).toBe("agents");
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("loads plugin skills by fully qualified plugin alias", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-plugin-skills-"));
    const pluginRoot = join(dir, "superpowers");
    const manifestDir = join(pluginRoot, ".claude-plugin");
    const skillRoot = join(pluginRoot, "skills");
    const skillDir = join(skillRoot, "test-driven-development");
    const roots = [
      {
        path: skillRoot,
        scope: "system" as const,
        source: "plugin" as const,
        priority: 0,
      },
    ];

    try {
      await mkdir(manifestDir, { recursive: true });
      await mkdir(skillDir, { recursive: true });
      await writeFile(
        join(manifestDir, "plugin.json"),
        JSON.stringify({ name: "superpowers", version: "5.1.0" }),
      );
      await writeSkill(skillDir, "test-driven-development", "Superpowers TDD");

      const adapter = createNodeSkillAdapter({ homeDirectory: join(dir, "home") });
      const outcome = await adapter.discoverSkills({ roots, workingDirectory: dir });
      const skill = outcome.skills[0];

      expect(skill).toMatchObject({
        name: "test-driven-development",
        pluginName: "superpowers",
        qualifiedName: "superpowers:test-driven-development",
      });
      await expect(
        adapter.loadSkill({
          name: "superpowers:test-driven-development",
          roots,
          workingDirectory: dir,
        }),
      ).resolves.toMatchObject({
        metadata: {
          name: "test-driven-development",
          qualifiedName: "superpowers:test-driven-development",
        },
      });
      await expect(
        adapter.loadSkill({
          name: "test-driven-development",
          roots,
          workingDirectory: dir,
        }),
      ).resolves.toMatchObject({
        metadata: {
          name: "test-driven-development",
        },
      });
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("parses multiline descriptions from .agents/skills frontmatter", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-skills-"));
    const foldedSkillDir = join(dir, ".agents", "skills", "folded-skill");
    const literalSkillDir = join(dir, ".agents", "skills", "literal-skill");

    try {
      await mkdir(foldedSkillDir, { recursive: true });
      await mkdir(literalSkillDir, { recursive: true });
      await writeFile(
        join(foldedSkillDir, "SKILL.md"),
        [
          "---",
          "name: folded-skill",
          "description: >",
          "  First trigger sentence.",
          "  Second trigger sentence.",
          "---",
          "",
          "# Body",
        ].join("\n"),
      );
      await writeFile(
        join(literalSkillDir, "SKILL.md"),
        [
          "---",
          "name: literal-skill",
          "description: |",
          "  First trigger sentence.",
          "  Second trigger sentence.",
          "---",
          "",
          "# Body",
        ].join("\n"),
      );

      const adapter = createNodeSkillAdapter({ homeDirectory: join(dir, "home") });
      const outcome = await adapter.discoverSkills({ workingDirectory: dir });
      const byName = new Map(outcome.skills.map((skill) => [skill.name, skill]));

      expect(byName.get("folded-skill")?.description).toBe(
        "First trigger sentence. Second trigger sentence.",
      );
      expect(byName.get("literal-skill")?.description).toBe(
        "First trigger sentence.\nSecond trigger sentence.",
      );
      expect(outcome.diagnostics).toEqual([]);
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("merges .pixcode/skills and .agents/skills with .pixcode winning same-name loads", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-skills-"));
    const pixcodeSkill = join(dir, ".pixcode", "skills", "dup");
    const agentsSkill = join(dir, ".agents", "skills", "dup");
    const agentsOnlySkill = join(dir, ".agents", "skills", "agents-only");

    try {
      await mkdir(pixcodeSkill, { recursive: true });
      await mkdir(agentsSkill, { recursive: true });
      await mkdir(agentsOnlySkill, { recursive: true });
      await writeSkill(pixcodeSkill, "dup", "From .pixcode");
      await writeSkill(agentsSkill, "dup", "From .agents");
      await writeSkill(agentsOnlySkill, "agents-only", "Agents only");

      const adapter = createNodeSkillAdapter({ homeDirectory: join(dir, "home") });
      const outcome = await adapter.discoverSkills({ workingDirectory: dir });
      const loaded = await adapter.loadSkill({ name: "dup", workingDirectory: dir });

      expect(outcome.skills.map((skill) => skill.name).toSorted()).toEqual([
        "agents-only",
        "dup",
        "dup",
      ]);
      expect(outcome.skills.map((skill) => skill.description).toSorted()).toEqual([
        "Agents only",
        "From .agents",
        "From .pixcode",
      ]);
      expect(loaded.metadata.description).toBe("From .pixcode");
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  // Bugfix regression (one directory missing): When the skill root itself contains SKILL.md, the root itself is a skill (plugin manifest
  // skills array item semantics). Previously, only one level of subdirectories was scanned, resulting in such root scan results being always empty.
  it("discovers a skill whose SKILL.md sits directly in the skill root", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-skills-root-own-"));
    const rootOwnSkill = join(dir, "bundle", "engineering", "tdd");
    const nestedSkill = join(dir, "bundle", "nested-skill");

    try {
      await mkdir(rootOwnSkill, { recursive: true });
      await mkdir(nestedSkill, { recursive: true });
      await writeSkill(rootOwnSkill, "tdd", "Root-own skill");
      await writeSkill(nestedSkill, "nested-skill", "Nested skill");

      const outcome = await createNodeSkillAdapter().discoverSkills({
        roots: [
          { path: join(dir, "bundle"), priority: 0, scope: "user", source: "plugin" },
          { path: rootOwnSkill, priority: 1, scope: "user", source: "plugin" },
        ],
        workingDirectory: dir,
      });

      // When the same SKILL.md is hit by "root itself" and "parent directory one-level scan", duplicates are removed based on the path, and only one is found.
      expect(outcome.skills.map((skill) => skill.name).sort()).toEqual(["nested-skill", "tdd"]);
      expect(outcome.totalDiscovered).toBe(2);
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("returns no skills and no diagnostics for an empty skill root", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-skills-empty-root-"));
    const emptyRoot = join(dir, "empty");

    try {
      await mkdir(emptyRoot, { recursive: true });
      const outcome = await createNodeSkillAdapter().discoverSkills({
        roots: [{ path: emptyRoot, priority: 0, scope: "user", source: "plugin" }],
        workingDirectory: dir,
      });

      expect(outcome.skills).toEqual([]);
      expect(outcome.diagnostics).toEqual([]);
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  // Bugfix regression (review follow-up): Shared scan helper swallowed all errors into empty arrays, resulting in permission errors
  // (EACCES, etc.) degenerates into silent empty, skill_scan_failed diagnostic never triggers. helper contract changed to
  // Only ENOENT/ENOTDIR is swallowed (missing directories are normal), and other errors are thrown to the caller for diagnosis.
  // On Windows, chmod 000 cannot deprive the directory of read permissions and skips it.
  it.skipIf(process.platform === "win32")(
    "reports a scan diagnostic when the skill root is unreadable",
    async () => {
      const dir = await mkdtemp(join(tmpdir(), "pixcode-skills-eacces-"));
      const lockedRoot = join(dir, "locked");
      const skillDir = join(lockedRoot, "hidden-skill");

      try {
        await mkdir(skillDir, { recursive: true });
        await writeSkill(skillDir, "hidden-skill", "Should stay hidden");
        await chmod(lockedRoot, 0o000);

        const outcome = await createNodeSkillAdapter().discoverSkills({
          roots: [{ path: lockedRoot, priority: 0, scope: "user", source: "plugin" }],
          workingDirectory: dir,
        });

        expect(outcome.skills).toEqual([]);
        expect(outcome.diagnostics).toEqual([
          expect.objectContaining({
            code: "skill_scan_failed",
            path: lockedRoot,
            severity: "warning",
          }),
        ]);
      } finally {
        await chmod(lockedRoot, 0o755).catch(() => {});
        await rm(dir, { force: true, recursive: true });
      }
    },
  );

  it("ignores node_modules and dot directories directly under a skill root", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-skills-"));
    const skillsRoot = join(dir, ".pixcode", "skills");
    const realDir = join(skillsRoot, "real-skill");
    // Bugfix (ZCT-2070384010482601984): The agent side and desktop side share the exclusion policy,
    // The node_modules/point directory should not be treated as a skill directory, and the judgments at both ends should be consistent.
    const nodeModulesDir = join(skillsRoot, "node_modules", "dep-skill");
    const dotDir = join(skillsRoot, ".cursor");

    try {
      await mkdir(realDir, { recursive: true });
      await mkdir(nodeModulesDir, { recursive: true });
      await mkdir(dotDir, { recursive: true });
      await writeSkill(realDir, "real-skill", "Real skill");
      await writeSkill(nodeModulesDir, "dep-skill", "Should be ignored");
      await writeSkill(dotDir, "cursor-skill", "Should be ignored");

      const adapter = createNodeSkillAdapter({ homeDirectory: join(dir, "home") });
      const outcome = await adapter.discoverSkills({ workingDirectory: dir });

      expect(outcome.skills.map((skill) => skill.name)).toEqual(["real-skill"]);
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });
});

async function writeSkill(dir: string, name: string, description: string): Promise<void> {
  await writeFile(
    join(dir, "SKILL.md"),
    ["---", `name: ${name}`, `description: ${description}`, "---", "", "# Body"].join("\n"),
  );
}

describe("Additional directory skills", () => {
  it("Preserve the ability to name names, load as directory qualified names, and do not read additional directory ancestors", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-additional-skills-"));
    try {
      const main = join(root, "frontend"),
        extra = join(root, "backend");
      for (const dir of [main, extra, root]) {
        const skill = join(dir, ".agents", "skills", "review");
        await mkdir(skill, { recursive: true });
        await writeFile(
          join(skill, "SKILL.md"),
          `---\nname: review\ndescription: review\n---\n${dir}`,
        );
      }
      const adapter = createNodeSkillAdapter({
        homeDirectory: join(root, "home"),
        additionalDirectories: [extra, extra, main],
      });
      const result = await adapter.discoverSkills({ workingDirectory: main });
      expect(result.skills).toHaveLength(2);
      expect(result.skills.map((s) => s.qualifiedName)).toContain("backend/review");
      const loaded = await adapter.loadSkill({ workingDirectory: main, name: "backend/review" });
      expect(loaded.content).toBe(extra);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
