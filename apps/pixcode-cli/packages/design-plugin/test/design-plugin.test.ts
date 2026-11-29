import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Design workflow plug-in design: entry skills + design resources + SessionStart injection.
// The plug-in seed, default enablement and hook execution on the host side are covered by the tests of bootstrap / build-sea / desktop. Only the plug-in content is tested here.
const pluginRoot = fileURLToPath(new URL("../", import.meta.url));
const skillRoot = join(pluginRoot, "skills", "design");

function read(relative: string): string {
  return readFileSync(join(skillRoot, ...relative.split("/")), "utf8");
}

function listMarkdown(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".md"))
    .map((name) => join(dir, name));
}

const ruleFiles = () => [join(skillRoot, "SKILL.md"), ...listMarkdown(join(skillRoot, "references"))];

describe("design plugin structure", () => {
  // The original use case is compared item by item with another design package, and the comparison object is not in this warehouse;
  // After being built into PixCode, it was changed to directly pin the package content, and the assertion remains unchanged.
  it("Bundle skills: four method-type sub-skills are complete; the third-party skill collection only comes with SKILL.md and does not come with the upstream promotion page", () => {
    const skills = join(pluginRoot, "skills", "design", "design-resources", "skills");
    for (const kept of ["design-review", "plan-design-review", "design-consultation", "brand-guidelines"]) {
      expect(existsSync(join(skills, kept, "SKILL.md")), kept).toBe(true);
    }
    expect(existsSync(join(skills, "plan-design-review", "sections", "review-sections.md"))).toBe(true);
    expect(existsSync(join(skills, "design-consultation", "sections", "proposal-and-preview.md"))).toBe(true);
    // No sub-skills of the original text are not included in any upstream version.
    expect(existsSync(join(skills, "competitive-ads-extractor"))).toBe(false);
    // Sub-skills with independent licenses come with the original upstream license in the directory; the main license is Open Design's Apache-2.0.
    expect(readFileSync(join(skills, "frontend-design", "LICENSE.txt"), "utf8")).toContain("Apache License");
    expect(readFileSync(join(skills, "taste-skill", "LICENSE"), "utf8")).toContain("Copyright (c) 2026 Leonxlnx");
    const resources = join(pluginRoot, "skills", "design", "design-resources");
    expect(readFileSync(join(resources, "LICENSE.md"), "utf8")).toContain("Copyright 2026 Open Design contributors");
    expect(readFileSync(join(resources, "NOTICE.md"), "utf8")).toContain("https://github.com/nexu-io/open-design");
  });

  it("Skill discovery only scans skills/next level: only the entry skill design, nested skills in design-resources will not be registered separately", () => {
    const entries = readdirSync(join(pluginRoot, "skills"), { withFileTypes: true }).filter((e) => e.isDirectory());
    expect(entries.map((e) => e.name)).toEqual(["design"]);
    expect(existsSync(join(pluginRoot, "skills", "design", "SKILL.md"))).toBe(true);
  });
});

describe("design official plug-in content and loading", () => {
  it("The manifest is consistent with the package version, only declares skills, does not declare MCP, and does not require configuration.", () => {
    const manifest = JSON.parse(readFileSync(join(pluginRoot, ".pixcode-plugin", "plugin.json"), "utf8"));
    const pkg = JSON.parse(readFileSync(join(pluginRoot, "package.json"), "utf8"));
    expect(manifest.name).toBe("design");
    expect(manifest.version).toBe(pkg.version);
    expect(manifest.skills).toBe("./skills");
    for (const forbidden of ["agents", "hooks", "commands", "identity", "instructions", "mcpServers", "userConfig"]) {
      expect(manifest, forbidden).not.toHaveProperty(forbidden);
    }
    expect(JSON.stringify(manifest)).not.toContain("user_config");
    expect(existsSync(join(pluginRoot, "mcp"))).toBe(false);
    expect(existsSync(join(pluginRoot, ".mcp.json"))).toBe(false);
  });

  it("The two host lists of .pixcode-plugin and .claude-plugin are consistent byte by byte.", () => {
    const pixcode = readFileSync(join(pluginRoot, ".pixcode-plugin", "plugin.json"), "utf8");
    expect(readFileSync(join(pluginRoot, ".claude-plugin", "plugin.json"), "utf8")).toBe(pixcode);
  });

  it("The entrance skill frontmatter declares design, and excludes dialog views and pptx by product.", () => {
    const entry = read("SKILL.md");
    expect(entry).toMatch(/^---\nname: design\n/);
    const description = entry.match(/^description: "([^"]+)"/m)?.[1] ?? "";
    expect(description).toContain("visualize");
    expect(description).toContain("presentations");
    // The skill description loading limit for both hosts is 1024 characters.
    expect([...description].length).toBeLessThanOrEqual(1024);
  });

  it("The rule layer files are fixed to the entrance + 11 on-demand files, each of which does not exceed the upper limit of the size; if there are more than 100 lines, there is a directory at the top, and none exceeds 500 lines.", () => {
    // 0.8.0 is divided according to the deliverables (deck / app / page / motion, the output is agreed and returned to the entrance Output), and the generated image (image.md) is received; the total size is 40 KB.
    const limits: Record<string, number> = {
      "SKILL.md": 4, "references/design-system.md": 5, "references/create.md": 4, "references/redesign.md": 4,
      "references/check.md": 3, "references/interact.md": 2, "references/catalog.md": 6, "references/deck.md": 6,
      "references/app.md": 5, "references/page.md": 5, "references/motion.md": 1, "references/image.md": 8,
    };
    const actual = ruleFiles().map((file) => file.slice(skillRoot.length + 1)).sort();
    expect(actual).toEqual(Object.keys(limits).sort());
    let total = 0;
    for (const [file, kb] of Object.entries(limits)) {
      const text = read(file);
      const bytes = Buffer.byteLength(text, "utf8");
      total += bytes;
      expect(bytes, file).toBeLessThanOrEqual(kb * 1024);
      const lines = text.split("\n").length;
      expect(lines, file).toBeLessThanOrEqual(500);
      if (lines > 100) expect(text.split("\n").slice(0, 12).join("\n"), file).toMatch(/Contents|目录/);
    }
    expect(total).toBeLessThanOrEqual(40 * 1024);
  });

  it("Relative links in entries and references can be resolved to package files starting from the file where they are located.", () => {
    const files = ruleFiles();
    const broken: string[] = [];
    let checked = 0;
    for (const file of files) {
      for (const match of readFileSync(file, "utf8").matchAll(/\]\(([^)\s]+)\)/g)) {
        const target = (match[1] as string).split("#")[0] as string;
        // "Prototype/..." is the workspace product path in the delivery example, not the package file.
        if (target === "" || target.startsWith("原型/") || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
        checked += 1;
        if (!existsSync(join(dirname(file), ...target.split("/")))) broken.push(`${file.slice(skillRoot.length)} -> ${target}`);
      }
    }
    expect(checked).toBeGreaterThan(15);
    expect(broken).toEqual([]);
  });

  it("The text of the entry and references is unified in English; except for paths, file name examples, and resource metadata referenced in the catalog", () => {
    const mixed = ruleFiles()
      .filter((file) => !file.endsWith("catalog.md"))
      .filter((file) => {
        // The skeleton blocks in deck / app / page are generated from resource metadata by build-catalog.mjs, and are not counted as main text like catalog.
        const prose = readFileSync(file, "utf8")
          .replace(/<!-- Skeletons generated[\s\S]*?<!-- End of generated skeletons\. -->/g, "")
          .replace(/^description: .*$/m, "")
          .replace(/```[\s\S]*?```/g, "")
          .replace(/`[^`]*`/g, "")
          .replace(/\]\([^)]*\)/g, "]");
        return /[\u4e00-\u9fff]/.test(prose);
      });
    expect(mixed).toEqual([]);
  });

  it("It does not retain the proprietary writing methods of the Zwork platform, nor does it name tools that are only available on a certain host.", () => {
    const banned =
      /skill:\/\/|deliver_file|zwork|memory_change|browser_tool|process\.exec|ask_user_question|tool_search|image_recognition|update_run_checklist|propose_work_plan|artifactCard|generate_image_seedream|search_image|control-browser|pixcode-file-citation|在 Browser 中|AskUserQuestion|TodoWrite|ToolSearch/i;
    const hits = ruleFiles().filter((file) =>
      banned.test(readFileSync(file, "utf8")),
    );
    expect(hits).toEqual([]);
    // The only external tool named is the generate_image of the image-generation plug-in, which only appears in the image generation rules.
    const namesTool = ruleFiles().filter((file) => /\bgenerate_image\b/.test(readFileSync(file, "utf8")));
    expect(namesTool.map((file) => file.slice(skillRoot.length).replace(/^\//, ""))).toEqual(["references/image.md"]);
  });

  it("Output conventions: file:// can be opened directly, data-pixcode-design tag, section.slide / data-variant / CSS variables; these conventions are named at the entry", () => {
    // Starting from 0.8.0, the output convention is merged into the Output section of the portal, and the slides are marked in deck.md.
    const entry = read("SKILL.md");
    const output = entry.slice(entry.indexOf("## Output"), entry.indexOf("## Evidence"));
    for (const phrase of ["file://", 'type="module"', "fetch", "<html data-pixcode-design>", "data-variant", "CSS custom properties"]) {
      expect(output, phrase).toContain(phrase);
    }
    // The host design mode counts pages according to section.slide, and the slideshow only recognizes this writing method.
    const deck = read("references/deck.md");
    expect(deck).toContain('<section class="slide">');
    expect(deck).not.toContain("<section data-slide>");
    expect(read("references/page.md")).toContain("no deck markers");
    expect(entry).toContain("file://");
    expect(entry).toContain("data-pixcode-design");
    expect(entry.split("\n").length).toBeLessThanOrEqual(500);
    expect([...(entry.match(/^description: "([^"]+)"/m)?.[1] ?? "")].length).toBeLessThanOrEqual(1024);
  });

  it("Host design mode depends on whether it is downgraded or not: if yes, it will prompt you to use it to pin comments/light modifications; if not, it will return to the browser to open + text description, and do not claim non-existent functions.", () => {
    const entry = read("SKILL.md");
    const section = entry.slice(entry.indexOf("## Output"), entry.indexOf("## Evidence"));
    expect(section).toMatch(/design mode/);
    expect(section).toMatch(/pin comments/);
    expect(section).toMatch(/open the file in a browser/);
    expect(section).toMatch(/describe (the )?changes/);
    expect(section).toMatch(/Never claim/);
    expect(read("SKILL.md")).toMatch(/design mode[^\n]*browser/);
  });

  it("adapt-canvas.mjs verifies the template hash and writes an adapted copy. Existing output is not overwritten.", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-design-canvas-"));
    try {
      const out = join(dir, "canvas.html");
      const script = join(skillRoot, "scripts", "adapt-canvas.mjs");
      execFileSync(process.execPath, [script, out], { encoding: "utf8" });
      const adapted = readFileSync(out, "utf8");
      const template = read("design-resources/skills/infinite-canvas/assets/infinite-canvas-template.html");
      expect(adapted).not.toBe(template);
      expect(adapted).toContain("prefers-reduced-motion");
      expect(() => execFileSync(process.execPath, [script, out], { encoding: "utf8", stdio: "pipe" })).toThrow();
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("gstack three sub-skills are not read by default: the rule file does not point to them", () => {
    for (const name of ["design-review", "plan-design-review", "design-consultation"]) {
      for (const file of ruleFiles()) {
        expect(readFileSync(file, "utf8"), `${file} -> ${name}`).not.toContain(`skills/${name}/`);
      }
    }
  });

  it("Generate image: The entrance is routed to image.md; adjust the generate_image of the image-generation plug-in. This plug-in does not have MCP; when the tool is missing or fails, explain it truthfully and do not draw a replacement image.", () => {
    expect(read("SKILL.md")).toContain("[image](references/image.md)");
    const image = read("references/image.md");
    expect(image).toContain("`generate_image` tool of the `image-generation` plugin");
    // Only use the three parameters truly declared by the tool, and do not make up parameters such as size, proportion, and seed.
    for (const param of ["`prompt`", "`reference_image`", "`output_path`"]) expect(image, param).toContain(param);
    expect(image).toMatch(/There is no size, ratio, seed, mask, format or transparency parameter/);
    expect(image).toMatch(/Never pass off a hand-drawn SVG, HTML or CSS picture as the generated image/);
    expect(image).toMatch(/do not resend/);
    expect(image).toMatch(/never put it in a page/);
    // The watermark and AIGC logo visible on the domestically produced images are "generated by PixCode". I have seen the model cut off on the real machine, so it must be kept expressly.
    expect(image).toMatch(/Keep the generated image's watermark and AI label: never crop, cover, blur or paint over it/);
    expect(existsSync(join(pluginRoot, "mcp"))).toBe(false);
  });

  // Design workflow entry resident injection: SessionStart hook, POSIX sh, does not rely on Node.
  describe("SessionStart injection design workflow", () => {
    const hooksDir = join(pluginRoot, "hooks");
    const runHook = (env: Record<string, string>) =>
      spawnSync("sh", [join(hooksDir, "run-hook.cmd"), "design-rules"], { encoding: "utf8", timeout: 20000, env: { PATH: "/usr/bin:/bin", ...env } });

    it("hooks.json First use sh to adjust the launcher, if it fails, then adjust it directly (market installation does not restore the executable bit), and release if there is an error.", () => {
      const hooks = JSON.parse(readFileSync(join(hooksDir, "hooks.json"), "utf8"));
      const entry = hooks.hooks.SessionStart[0].hooks[0];
      expect(entry.command).toBe(
        'sh "${CLAUDE_PLUGIN_ROOT}/hooks/run-hook.cmd" design-rules || "${CLAUDE_PLUGIN_ROOT}/hooks/run-hook.cmd" design-rules',
      );
      expect(entry.onError).toBe("allow");
      expect(entry.command).not.toMatch(/\bnode\b/);
    });

    it("Output the legal additionalContext under the PATH without Node: just a pointer to the design skill, indicating the base directory", () => {
      const run = runHook({ PIXCODE_PLUGIN_ROOT: pluginRoot.replace(/\/$/, "") });
      expect(run.status).toBe(0);
      const out = JSON.parse(run.stdout);
      expect(out.hookSpecificOutput.hookEventName).toBe("SessionStart");
      const ctx: string = out.hookSpecificOutput.additionalContext;
      expect(ctx).toContain(`relative to: ${skillRoot.replace(/\/$/, "")}`);
      expect(ctx).toContain("load the `design` skill first");
      for (const deliverable of ["HTML design", "prototype", "HTML deck", "redesign"]) {
        expect(ctx, deliverable).toContain(deliverable);
      }
      // It is enabled by default after being built in, and will be brought to every session: only a pointer + path reference is placed, and the entry body is not injected.
      // After shortening (built-in in 0.7.0), about 110 bytes are removed from the path, and the upper limit is 160 bytes from 1 KB to prevent it from growing back.
      expect(ctx).not.toContain("# 设计专家 · 工作流入口");
      expect(Buffer.byteLength(ctx.replace(skillRoot.replace(/\/$/, ""), ""), "utf8")).toBeLessThanOrEqual(160);
    });

    it("The plug-in directory can also be located when the host only provides CLAUDE_PLUGIN_ROOT", () => {
      const run = runHook({ CLAUDE_PLUGIN_ROOT: pluginRoot.replace(/\/$/, "") });
      expect(run.status).toBe(0);
      expect(JSON.parse(run.stdout).hookSpecificOutput.additionalContext).toContain(`relative to: ${skillRoot.replace(/\/$/, "")}`);
    });

    it("In Windows (Git Bash has cygpath), convert the path to C:/ so that the file tool on the Node side can read it.", () => {
      // Use fake cygpath to simulate Git Bash: -u returns the original, -m returns the drive letter path.
      const bin = mkdtempSync(join(tmpdir(), "design-cygpath-"));
      writeFileSync(join(bin, "cygpath"), '#!/bin/sh\n[ "$1" = "-m" ] && printf "C:/fake%s\\n" "$2" || printf "%s\\n" "$2"\n');
      chmodSync(join(bin, "cygpath"), 0o755);
      const run = spawnSync("sh", [join(hooksDir, "run-hook.cmd"), "design-rules"], {
        encoding: "utf8",
        timeout: 20000,
        env: { PATH: `${bin}:/usr/bin:/bin`, PIXCODE_PLUGIN_ROOT: pluginRoot.replace(/\/$/, "") },
      });
      expect(run.status).toBe(0);
      const ctx: string = JSON.parse(run.stdout).hookSpecificOutput.additionalContext;
      expect(ctx).toContain(`relative to: C:/fake${skillRoot.replace(/\/$/, "")}`);
    });

    it("Quietly exit 0 when the entry is missing or the path is wrong, without blocking the session.", () => {
      const run = runHook({ PIXCODE_PLUGIN_ROOT: join(pluginRoot, "does-not-exist") });
      expect(run.status).toBe(0);
      expect(run.stdout).toBe("");
    });
  });
});
