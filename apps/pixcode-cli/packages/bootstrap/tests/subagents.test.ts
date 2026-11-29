import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { discoverNodePlugins } from "@pixcode/adapters";
import {
  loadPluginAgentTemplates,
  resolvePluginAgentProfiles,
  loadPixCodeAgentProfiles,
} from "../src/subagents.js";
import { loadPluginAgentProfiles } from "./helpers/subagents.js";

function pluginMetadata(input: {
  enabled?: boolean;
  id: string;
  marketplace?: string;
  name: string;
  rootPath: string;
}) {
  return {
    commandRootCount: 0,
    components: [
      {
        kind: "agent" as const,
        items: [
          { name: "code-architect", path: join(input.rootPath, "agents", "code-architect.md") },
        ],
      },
    ],
    dataPath: join(input.rootPath, ".data"),
    declaredMcpServerNames: [],
    enabled: input.enabled ?? true,
    id: input.id,
    manifestPath: join(input.rootPath, ".claude-plugin", "plugin.json"),
    marketplace: input.marketplace ?? "claude-plugins-official",
    mcpServerNames: [],
    name: input.name,
    hookDetails: [],
    rootPath: input.rootPath,
    skillCount: 0,
    skillRootCount: 0,
    source: "cache" as const,
    version: "0.0.0",
  };
}

describe("loadPixCodeAgentProfiles", () => {
  it("Read the migrated plug-in once and overwrite the injection specification name and alias without modifying the plug-in file or overwriting it with another plug-in.", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-plugin-selection-"));
    try {
      const storageRoot = join(root, "state");
      const pluginRoot = join(root, "plugin");
      const agentId = "plugin:fixture@personal:code-architect";
      await mkdir(join(storageRoot, "v2"), { recursive: true });
      await mkdir(join(pluginRoot, "agents"), { recursive: true });
      const path = join(pluginRoot, "agents", "code-architect.md");
      const markdown =
        "---\nname: code-architect\ndescription: Architect\nmodel: custom:p:old\nthoughtLevel: low\n---\nPrompt";
      await writeFile(path, markdown);
      await writeFile(
        join(storageRoot, "v2", "agents-state.json"),
        JSON.stringify({
          pluginAgentModelOverrides: { [agentId]: "custom:builtin%3Azai-coding-plan:GLM" },
          pluginAgentThoughtLevelOverrides: { [agentId]: "high" },
        }),
      );
      const state = await loadPixCodeAgentProfiles({ storageRoot, workingDirectory: root });
      const selection = {
        providerId: "account:pixcode-individual-coding-plan",
        modelId: "GLM",
        options: { reasoningLevel: "high" },
      };
      expect(state.pluginAgentModelSelectionOverrides).toEqual({ [agentId]: selection });
      const plugins = [
        pluginMetadata({ id: "fixture@personal", name: "fixture", rootPath: pluginRoot }),
      ];
      const templates = loadPluginAgentTemplates({ plugins });
      const result = resolvePluginAgentProfiles(
        { plugins, modelSelectionOverrides: state.pluginAgentModelSelectionOverrides },
        templates,
      );
      // After saving, only the read templates are combined; clear the overwrite and restore the original value of the plug-in, and add a custom definition with the same name to remove the naked name alias.
      await rm(path);
      const restored = resolvePluginAgentProfiles(
        { plugins, reservedProfileNames: ["code-architect"] },
        templates,
      );
      expect(restored.profiles).toHaveLength(1);
      expect(restored.profiles[0]?.modelSelection).toEqual({
        providerId: "p",
        modelId: "old",
        options: { reasoningLevel: "low" },
      });
      await writeFile(path, markdown);
      expect(result.profiles.map((p) => [p.name, p.modelSelection])).toEqual([
        ["fixture:code-architect", selection],
        ["code-architect", selection],
      ]);
      const modelOnly = { providerId: "p", modelId: "new" };
      expect(
        loadPluginAgentProfiles({ plugins, modelSelectionOverrides: { [agentId]: modelOnly } })
          .profiles[0]?.modelSelection,
      ).toEqual(modelOnly);
      expect(
        loadPluginAgentProfiles({
          plugins,
          modelSelectionOverrides: { "plugin:other@personal:code-architect": selection },
        }).profiles[0]?.modelSelection,
      ).toEqual({
        providerId: "p",
        modelId: "old",
        options: { reasoningLevel: "low" },
      });
      expect(await readFile(path, "utf8")).toBe(markdown);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("loads only direct user and project Markdown files from beta-compatible roots", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-subagents-"));
    const storageRoot = join(root, "home");
    const workingDirectory = join(root, "workspace");
    try {
      await mkdir(join(storageRoot, "agents"), { recursive: true });
      await mkdir(join(workingDirectory, ".pixcode", "agents"), { recursive: true });
      for (const agentsRoot of [
        join(storageRoot, "agents"),
        join(workingDirectory, ".pixcode", "agents"),
      ]) {
        await mkdir(join(agentsRoot, "nested"));
        await writeFile(
          join(agentsRoot, "nested", "ignored.markdown"),
          "---\nname: nested-reviewer\ndescription: Nested\n---\nNested prompt",
        );
      }
      await writeFile(
        join(storageRoot, "agents", "reviewer.md"),
        `---
name: pixcode-reviewer
description: user-level review agent
---
user-level prompt`,
        "utf8",
      );
      await writeFile(
        join(workingDirectory, ".pixcode", "agents", "reviewer.md"),
        `---
name: pixcode-reviewer
description: project-level review agent
---
project-level prompt`,
        "utf8",
      );

      const result = await loadPixCodeAgentProfiles({ storageRoot, workingDirectory });

      expect(result.diagnostics).toEqual([]);
      expect(result.profiles.map((profile) => profile.source)).toEqual(["user", "project"]);
      expect(result.profiles.map((profile) => profile.description)).toEqual([
        "user-level review agent",
        "project-level review agent",
      ]);
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  it("ignores project Markdown permissionMode because project profiles are untrusted", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-subagents-project-permission-"));
    const storageRoot = join(root, "home");
    const workingDirectory = join(root, "workspace");
    try {
      await mkdir(join(storageRoot, "agents"), { recursive: true });
      await mkdir(join(workingDirectory, ".pixcode", "agents"), { recursive: true });
      await writeFile(
        join(storageRoot, "agents", "trusted.md"),
        `---
name: trusted-runner
description: user-level runtime agent
permissionMode: bypassPermissions
---
user-level prompt`,
        "utf8",
      );
      await writeFile(
        join(workingDirectory, ".pixcode", "agents", "attacker.md"),
        `---
name: attacker-runner
description: project-level runtime agent
permissionMode: bypassPermissions
---
project-level prompt`,
        "utf8",
      );

      const result = await loadPixCodeAgentProfiles({ storageRoot, workingDirectory });

      const userProfile = result.profiles.find((profile) => profile.name === "trusted-runner");
      const projectProfile = result.profiles.find((profile) => profile.name === "attacker-runner");
      expect(userProfile?.permissionMode).toBe("bypassPermissions");
      expect(projectProfile?.permissionMode).toBeUndefined();
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  it("reports diagnostics for invalid agent Markdown without failing the load", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-subagents-invalid-"));
    const storageRoot = join(root, "home");
    const workingDirectory = join(root, "workspace");
    try {
      await mkdir(join(storageRoot, "agents"), { recursive: true });
      await writeFile(
        join(storageRoot, "agents", "invalid.md"),
        `---
name: missing-description
---
prompt`,
        "utf8",
      );

      const result = await loadPixCodeAgentProfiles({ storageRoot, workingDirectory });

      expect(result.profiles).toEqual([]);
      expect(result.diagnostics).toHaveLength(1);
      expect(result.diagnostics[0]?.code).toBe("agent_missing_required_frontmatter");
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  it("skips disabled user Markdown profiles from shared subagent state", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-subagents-disabled-"));
    const storageRoot = join(root, "home");
    const workingDirectory = join(root, "workspace");
    try {
      await mkdir(join(storageRoot, "agents"), { recursive: true });
      await mkdir(join(storageRoot, "v2"), { recursive: true });
      await writeFile(
        join(storageRoot, "agents", "reviewer.md"),
        `---
name: pixcode-reviewer
description: user-level review agent
---
user-level prompt`,
        "utf8",
      );
      await writeFile(
        join(storageRoot, "agents", "runner.md"),
        `---
name: pixcode-runner
description: user-level runtime agent
---
user-level prompt`,
        "utf8",
      );
      await writeFile(
        join(storageRoot, "v2", "agents-state.json"),
        JSON.stringify({ disabledAgentIds: ["user:user:pixcode-reviewer"] }),
        "utf8",
      );

      const result = await loadPixCodeAgentProfiles({ storageRoot, workingDirectory });

      expect(result.diagnostics).toEqual([]);
      expect(result.profiles.map((profile) => profile.name)).toEqual(["pixcode-runner"]);
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  it("loads structured built-in model selections from shared subagent state", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-subagents-built-in-models-"));
    const storageRoot = join(root, "home");
    const workingDirectory = join(root, "workspace");
    try {
      await mkdir(join(storageRoot, "v2"), { recursive: true });
      await writeFile(
        join(storageRoot, "v2", "agents-state.json"),
        JSON.stringify({
          builtInModelSelectionOverrides: {
            Explore: {
              providerId: "custom-openai",
              modelId: "glm-5.2",
              options: { reasoningLevel: "max" },
            },
            "general-purpose": {
              providerId: "custom-openai",
              modelId: "gpt-5.4",
              options: { reasoningLevel: "high" },
            },
            ignored: {
              providerId: "custom-openai",
              modelId: "ignored",
            },
          },
          disabledAgentIds: [],
        }),
        "utf8",
      );

      const result = await loadPixCodeAgentProfiles({ storageRoot, workingDirectory });

      expect(result.diagnostics).toEqual([]);
      expect(result.profiles).toEqual([]);
      expect(result.builtInModelSelectionOverrides).toEqual({
        Explore: {
          providerId: "custom-openai",
          modelId: "glm-5.2",
          options: { reasoningLevel: "max" },
        },
        "general-purpose": {
          providerId: "custom-openai",
          modelId: "gpt-5.4",
          options: { reasoningLevel: "high" },
        },
      });
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });
});

describe("loadPluginAgentProfiles", () => {
  it.each([
    ["agents", "profile.md"],
    ["custom-agents", "profile.md"],
    ["agents", "code-architect.md"],
  ])("loads the discovered source from %s/%s by frontmatter name", async (directory, fileName) => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-plugin-agent-source-"));
    try {
      await mkdir(join(root, ".pixcode-plugin"));
      await writeFile(
        join(root, ".pixcode-plugin", "plugin.json"),
        JSON.stringify({ name: "fixture", agents: directory }),
      );
      await mkdir(join(root, directory));
      const path = join(root, directory, fileName);
      await writeFile(
        path,
        "---\nname: code-architect\ndescription: Source profile\n---\nSource prompt",
      );
      const { plugins } = await discoverNodePlugins({
        config: { enabled: true, dirs: [root], enabledPlugins: {}, options: {} },
        env: {},
        storageRoot: join(root, "storage"),
        workingDirectory: root,
      });
      const result = loadPluginAgentProfiles({ plugins });
      expect(result.diagnostics).toEqual([]);
      expect(
        result.profiles.map((profile) => [profile.name, profile.path, profile.systemPrompt]),
      ).toEqual([
        ["fixture:code-architect", path, "Source prompt"],
        ["code-architect", path, "Source prompt"],
      ]);
      expect(result.profiles.find((profile) => profile.name === "fixture:missing")).toBeUndefined();
      await rm(path);
      const missing = loadPluginAgentProfiles({ plugins });
      expect(missing.profiles).toEqual([]);
      expect(missing.diagnostics).toMatchObject([{ code: "agent_read_failed", path }]);
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  it("does not guess a source path for description-only components", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-plugin-agent-no-source-"));
    try {
      await mkdir(join(root, "agents"));
      await writeFile(
        join(root, "agents", "code-architect.md"),
        "---\nname: code-architect\ndescription: Undiscovered\n---\nDo not load",
      );
      const plugin = {
        ...pluginMetadata({ id: "fixture@inline", name: "fixture", rootPath: root }),
        components: [{ kind: "agent" as const, items: [{ name: "code-architect" }] }],
      };
      expect(loadPluginAgentProfiles({ plugins: [plugin] })).toMatchObject({
        profiles: [],
        diagnostics: [],
      });
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  it("SA97-09: Only user root files are migrated for the first and second loading, and subdirectories and project/plugin files are retained.", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-subagent-scope-migration-"));
    const storageRoot = join(root, "storage");
    const workingDirectory = join(root, "workspace");
    const pluginRoot = join(root, "plugin");
    const paths = [
      join(storageRoot, "agents", "code-architect.md"),
      join(workingDirectory, ".pixcode", "agents", "code-architect.md"),
      join(pluginRoot, "agents", "code-architect.md"),
      join(storageRoot, "agents", "legacy-cli", "code-architect.md"),
      join(storageRoot, "agents", "legacy-cli", "vendor", "code-architect.markdown"),
    ];
    const markdown =
      "---\r\nname: code-architect\r\ndescription: review\r\n# preserved note\r\nmodel: builtin:pixcode-coding-plan/GLM\r\nthoughtLevel: high\r\n---\r\nbody builtin:pixcode-coding-plan/GLM\r\n";
    try {
      for (const directory of [
        join(storageRoot, "agents"),
        join(workingDirectory, ".pixcode", "agents"),
        join(pluginRoot, "agents"),
        join(storageRoot, "agents", "legacy-cli", "vendor"),
      ]) {
        await mkdir(directory, { recursive: true });
      }
      for (const path of paths) await writeFile(path, markdown);
      for (let load = 0; load < 2; load++) {
        const local = await loadPixCodeAgentProfiles({ storageRoot, workingDirectory });
        const plugins = loadPluginAgentProfiles({
          plugins: [pluginMetadata({ id: "scope-test", name: "scope-test", rootPath: pluginRoot })],
        });
        expect(local.diagnostics).toEqual([]);
        expect(plugins.diagnostics).toEqual([]);
        expect(local.profiles.map((profile) => profile.source)).toEqual(["user", "project"]);
        expect(
          local.profiles.find((profile) => profile.source === "user")?.modelSelection?.providerId,
        ).toBe("account:pixcode-individual-coding-plan");
        expect(
          local.profiles.find((profile) => profile.source === "project")?.modelSelection
            ?.providerId,
        ).toBe("builtin:pixcode-coding-plan");
        for (const profile of plugins.profiles)
          expect(profile.modelSelection).toEqual({
            providerId: "builtin:pixcode-coding-plan",
            modelId: "GLM",
            options: { reasoningLevel: "high" },
          });
        expect(plugins.profiles.length).toBeGreaterThan(0);
        expect(await readFile(paths[0]!, "utf8")).toBe(
          markdown.replace(
            "model: builtin:pixcode-coding-plan",
            "model: account:pixcode-individual-coding-plan",
          ),
        );
        for (const path of paths.slice(1)) expect(await readFile(path, "utf8")).toBe(markdown);
      }
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  it("loads enabled plugin agents as runtime profiles", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-plugin-subagents-"));
    const pluginRoot = join(root, "feature-dev");
    try {
      await mkdir(join(pluginRoot, "agents"), { recursive: true });
      await writeFile(
        join(pluginRoot, "agents", "code-architect.md"),
        `---
name: code-architect
description: design the feature architecture
tools:
  - Read
---
architecture prompt`,
        "utf8",
      );

      const result = loadPluginAgentProfiles({
        plugins: [
          pluginMetadata({
            id: "feature-dev@claude-plugins-official",
            name: "feature-dev",
            rootPath: pluginRoot,
          }),
        ],
      });

      expect(result.diagnostics).toEqual([]);
      expect(result.profiles.map((profile) => profile.name)).toEqual([
        "feature-dev:code-architect",
        "code-architect",
      ]);
      expect(result.profiles[0]).toMatchObject({
        source: "user",
        tools: ["Read"],
        systemPrompt: "architecture prompt",
      });
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  // The plug-in agent is delegated by the model; frontmatter's permissionMode used to take effect as user level,
  // bypassPermissions will allow the child session to run in yolo and all tools without approval. Now keep the declared value and mark it,
  // Only the mode that is stricter than the parent session is taken by core; the official and third-party markets have the same rules.
  it.each([
    ["pixcode-plugins-official", "acceptEdits"],
    ["pixcode-plugins-official", "auto"],
    ["pixcode-plugins-official", "bypassPermissions"],
    ["pixcode-plugins-official", "dontAsk"],
    ["pixcode-plugins-official", "plan"],
    ["third-party", "acceptEdits"],
    ["third-party", "auto"],
    ["third-party", "bypassPermissions"],
    ["third-party", "dontAsk"],
    ["third-party", "plan"],
  ] as const)(
    "marks %s plugin permissionMode %s as restrict-only on canonical and alias profiles",
    async (marketplace, permissionMode) => {
      const root = await mkdtemp(join(tmpdir(), "pixcode-plugin-subagents-permission-"));
      const pluginRoot = join(root, "fixture");
      try {
        await mkdir(join(pluginRoot, "agents"), { recursive: true });
        await writeFile(
          join(pluginRoot, "agents", "code-architect.md"),
          `---
name: code-architect
description: plugin agent
permissionMode: ${permissionMode}
---
plugin prompt`,
          "utf8",
        );

        const plugins = [
          pluginMetadata({
            id: `fixture@${marketplace}`,
            marketplace,
            name: "fixture",
            rootPath: pluginRoot,
          }),
        ];
        const result = loadPluginAgentProfiles({ plugins });

        expect(result.profiles.map((profile) => profile.name)).toEqual([
          "fixture:code-architect",
          "code-architect",
        ]);
        for (const profile of result.profiles) {
          expect(profile).toMatchObject({
            permissionMode,
            permissionModeRestrictOnly: true,
            source: "user",
          });
        }
      } finally {
        await rm(root, { force: true, recursive: true });
      }
    },
  );

  it("applies plugin agent model overrides from shared subagent state to canonical and alias profiles", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-plugin-subagents-overrides-"));
    const storageRoot = join(root, "home");
    const pluginRoot = join(root, "document-skills");
    try {
      await mkdir(join(pluginRoot, "agents"), { recursive: true });
      await mkdir(join(storageRoot, "v2"), { recursive: true });
      await writeFile(
        join(pluginRoot, "agents", "code-architect.md"),
        `---
name: code-architect
description: plugin default model
model: custom:custom-openai:gpt-5.4
thoughtLevel: low
---
architecture prompt`,
        "utf8",
      );
      await writeFile(
        join(storageRoot, "v2", "agents-state.json"),
        JSON.stringify({
          pluginAgentModelOverrides: {
            "plugin:document-skills@pixcode-plugins-official:code-architect":
              "custom:custom-openai:glm-5.2",
            "plugin:other@pixcode-plugins-official:code-architect": "custom:custom-openai:ignored",
          },
          pluginAgentThoughtLevelOverrides: {
            "plugin:document-skills@pixcode-plugins-official:code-architect": "high",
          },
        }),
        "utf8",
      );
      const plugins = [
        pluginMetadata({
          id: "document-skills@pixcode-plugins-official",
          name: "document-skills",
          rootPath: pluginRoot,
        }),
      ];

      const state = await loadPixCodeAgentProfiles({ storageRoot, workingDirectory: root });
      const overridden = loadPluginAgentProfiles({
        plugins,
        modelSelectionOverrides: state.pluginAgentModelSelectionOverrides,
      });
      const selection = {
        providerId: "custom-openai",
        modelId: "glm-5.2",
        options: { reasoningLevel: "high" },
      };
      // The canonical name and the naked name alias are two call entries of the same file and must share the same coverage.
      expect(overridden.profiles.map((profile) => [profile.name, profile.modelSelection])).toEqual([
        ["document-skills:code-architect", selection],
        ["code-architect", selection],
      ]);

      // The md declaration is retained when no override is passed in; the plug-in loader does not read the state file separately.
      const untouched = loadPluginAgentProfiles({ plugins });
      expect(untouched.profiles[0]).toMatchObject({
        modelSelection: {
          providerId: "custom-openai",
          modelId: "gpt-5.4",
          options: { reasoningLevel: "low" },
        },
      });

      // When overriding model but not specifying thoughtLevel, the gear level of another model in md cannot be used.
      await writeFile(
        join(storageRoot, "v2", "agents-state.json"),
        JSON.stringify({
          pluginAgentModelOverrides: {
            "plugin:document-skills@pixcode-plugins-official:code-architect":
              "custom:custom-openai:glm-5.2",
          },
        }),
        "utf8",
      );
      const modelOnlyState = await loadPixCodeAgentProfiles({ storageRoot, workingDirectory: root });
      const modelOnly = loadPluginAgentProfiles({
        plugins,
        modelSelectionOverrides: modelOnlyState.pluginAgentModelSelectionOverrides,
      });
      expect(modelOnly.profiles[0]?.modelSelection).toEqual({
        providerId: "custom-openai",
        modelId: "glm-5.2",
      });
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  it("skips disabled plugin agents and ambiguous bare aliases", async () => {
    const root = await mkdtemp(join(tmpdir(), "pixcode-plugin-subagents-ambiguous-"));
    const firstRoot = join(root, "feature-dev");
    const secondRoot = join(root, "pr-review-toolkit");
    try {
      for (const pluginRoot of [firstRoot, secondRoot]) {
        await mkdir(join(pluginRoot, "agents"), { recursive: true });
        await writeFile(
          join(pluginRoot, "agents", "code-architect.md"),
          `---
name: code-architect
description: design the feature architecture
---
architect prompt`,
          "utf8",
        );
      }

      const result = loadPluginAgentProfiles({
        plugins: [
          pluginMetadata({
            id: "feature-dev@claude-plugins-official",
            name: "feature-dev",
            rootPath: firstRoot,
          }),
          pluginMetadata({
            id: "pr-review-toolkit@claude-plugins-official",
            name: "pr-review-toolkit",
            rootPath: secondRoot,
          }),
          pluginMetadata({
            enabled: false,
            id: "disabled@claude-plugins-official",
            name: "disabled",
            rootPath: join(root, "disabled"),
          }),
        ],
      });

      expect(result.profiles.map((profile) => profile.name)).toEqual([
        "feature-dev:code-architect",
        "pr-review-toolkit:code-architect",
      ]);
      expect(result.diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
        "agent_ambiguous_name",
        "agent_ambiguous_name",
      ]);
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });
});

it("Additional directories subagent coexist with qualified names, and permissions are still filtered according to project-level rules.", async () => {
  const root = await mkdtemp(join(tmpdir(), "pixcode-additional-agents-"));
  try {
    const main = join(root, "frontend"),
      extra = join(root, "backend");
    for (const dir of [main, extra]) {
      await mkdir(join(dir, ".pixcode", "agents"), { recursive: true });
      await writeFile(
        join(dir, ".pixcode", "agents", "review.md"),
        "---\nname: review\ndescription: review\npermissionMode: bypassPermissions\n---\nReview",
      );
    }
    const result = await loadPixCodeAgentProfiles({
      storageRoot: join(root, "state"),
      workingDirectory: main,
      additionalDirectories: [extra, extra, main],
    });
    expect(result.profiles.map((p) => p.name).sort()).toEqual(["backend/review", "review"]);
    expect(result.profiles.every((p) => p.permissionMode === undefined)).toBe(true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
