import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { lintDesign } from "../skills/design/scripts/design-lint.mjs";
import { parseColor, colorKey, parseDesignSystem } from "../skills/design/scripts/design-tokens.mjs";

// design-lint: Whether the colors/fonts/spacing in the design draft come from the design system files. Machine judgment comes first, and manual work only looks at the parts it cannot control.
const skillRoot = fileURLToPath(new URL("../skills/design/", import.meta.url));
const fixtures = fileURLToPath(new URL("./fixtures/lint/", import.meta.url));
const script = join(skillRoot, "scripts", "design-lint.mjs");
const fixture = (name: string) => join(fixtures, name);
const system = () => parseDesignSystem(readFileSync(fixture("system.md"), "utf8"), "system.md");
const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8", timeout: 20000 });

describe("design-lint", () => {
  it("Color literals are unified into the same writing method: hex uppercase and lowercase and abbreviation, rgb old and new syntax, hsl", () => {
    expect(colorKey(parseColor("#FFF"))).toBe("#ffffff");
    expect(colorKey(parseColor("rgb(231 111 81 / 40%)"))).toBe("#e76f5166");
    expect(colorKey(parseColor("rgba(231, 111, 81, 1)"))).toBe("#e76f51");
    expect(colorKey(parseColor("hsl(0, 100%, 50%)"))).toBe("#ff0000");
    expect(parseColor("#12345")).toBeNull();
  });

  it("Read the four token tables of markdown design system files", () => {
    const parsed = system();
    expect(parsed.name).toBe("harbor");
    expect(parsed.colors.map((t: { token: string }) => t.token)).toEqual(["--ink", "--paper", "--accent", "--line"]);
    expect(parsed.fonts[1].value).toBe('"Source Sans 3", "PingFang SC", "Microsoft YaHei", sans-serif');
    expect(parsed.spacing).toHaveLength(4);
    expect(parsed.radii[0].value).toBe("6px");
    expect(parsed.usage).toContain("Accent only");
  });

  it("A sample report containing 3 illegal color values ​​is reported in 3 places: variable definition, style sheet, and inline style, with line numbers and the latest legal token.", () => {
    const html = readFileSync(fixture("violations.html"), "utf8");
    const { violations } = lintDesign(html, system());
    expect(violations.map((v: { value: string; line: number }) => [v.value, v.line])).toEqual([
      ["#6366f1", 7],
      ["hsl(262, 83%, 58%)", 10],
      ["rgb(17, 24, 39)", 14],
    ]);
    expect(violations.every((v: { kind: string }) => v.kind === "color")).toBe(true);
    // rgb(17,24,39) is closest to ink color --ink.
    expect(violations[2].suggestion).toBe("--ink (#14213d)");
  });

  it("Clean sample reports 0: uppercase and lowercase, rgb/rgba, same color with transparency, var(), color value in comments, #id selector, and SVG attributes are all correct.", () => {
    const html = readFileSync(fixture("clean.html"), "utf8");
    const result = lintDesign(html, system(), { spacing: true });
    expect(result.violations).toEqual([]);
    expect(result.stats.colors).toBeGreaterThanOrEqual(4);
  });

  it("Font and spacing: the main font is not reported as font in the system; px/rem that is not on the scale is not reported as spacing when --spacing is used.", () => {
    const html = `<style>p { font-family: Inter, sans-serif; margin: 12px 8px; padding: 0 1rem; }</style>`;
    const kinds = (spacing: boolean) =>
      lintDesign(html, system(), { spacing }).violations.map((v: { kind: string; value: string }) => `${v.kind}:${v.value}`);
    expect(kinds(false)).toEqual(["font:Inter"]);
    expect(kinds(true)).toEqual(["font:Inter", "spacing:12px"]);
  });

  it("If the font is written in a custom attribute with any name (such as --app-font-sans) and then quoted with var(), it will also be checked.", () => {
    const html = `<style>:root { --app-font-sans: Inter, sans-serif; --font-size-lg: 18px; --font-weight-bold: 700; } p { font-family: var(--app-font-sans); }</style>`;
    const result = lintDesign(html, system());
    expect(result.violations.map((v: { kind: string; value: string }) => `${v.kind}:${v.value}`)).toEqual(["font:Inter"]);
    expect(result.stats.families).toBe(1);
  });

  it("Custom attributes whose name contains font but whose value is not a font stack are not reported (color, number, keyword, font abbreviation)", () => {
    const html = `<style>:root { --font-color: #333; --font-display: swap; --font-lh: 1.5; --font-tracking: -0.01em; --fa-font-solid: normal 900 1em/1 "Font Awesome 6 Free"; --font-sans-fallback: Inter, sans-serif; }</style>`;
    const fonts = lintDesign(html, system())
      .violations.filter((v: { kind: string }) => v.kind === "font")
      .map((v: { value: string }) => v.value);
    expect(fonts).toEqual(["Inter"]);
  });

  it("Design system files in JSON format are also readable", () => {
    const json = parseDesignSystem(readFileSync(fixture("system.json"), "utf8"), "system.json");
    expect(json.fonts[0].value).toBe("Source Sans 3, sans-serif");
    const html = readFileSync(fixture("violations.html"), "utf8");
    expect(lintDesign(html, json).violations).toHaveLength(3);
  });

  it("CLI: Exit 1 if there is a violation and print file: lines one by one; exit cleanly 0", () => {
    const bad = run(fixture("violations.html"), fixture("system.md"));
    expect(bad.status).toBe(1);
    expect(bad.stdout).toContain(`${fixture("violations.html")}:7 [color] --brand: #6366f1 -> nearest token:`);
    expect(bad.stdout).toContain("3 violation(s)");
    const clean = run(fixture("clean.html"), fixture("system.md"), "--spacing");
    expect(clean.status, clean.stdout + clean.stderr).toBe(0);
    const json = JSON.parse(run(fixture("violations.html"), fixture("system.md"), "--json").stdout);
    expect(json.violations).toHaveLength(3);
  });

  it("When not designing the system, only general inspections and explanations will be performed, and no violations will be determined.", () => {
    const generic = run(fixture("violations.html"));
    expect(generic.status, generic.stdout + generic.stderr).toBe(0);
    expect(generic.stdout).toContain("generic checks only");
    // General check: write the color value directly without CSS variables to warning.
    expect(generic.stdout).toMatch(/warning: .*#fbf8f1 -> fix: define it once/);
    expect(run().status).toBe(2);
  });

  it("Explicitly given a file that can be read but is not designed by the design system (empty file, README, missing four token sections, JSON is not in the format): Exit 2", () => {
    const dir = mkdtempSync(join(tmpdir(), "pixcode-design-lint-"));
    try {
      const cases: Record<string, string> = {
        "empty.md": "",
        "README.md": "# Harbor App\n\nA budgeting app. Run `pnpm dev` to start.\n\n## Install\n\n- node: 24\n",
        "no-sections.md": "---\nname: harbor\n---\n\n# Harbor\n\n## Usage\n\nAccent is for primary actions only.\n",
        "bad.json": JSON.stringify({ name: "harbor", palette: { brand: "#1b2a41" } }),
      };
      for (const [name, text] of Object.entries(cases)) {
        writeFileSync(join(dir, name), text);
        const result = run(fixture("violations.html"), join(dir, name));
        expect(result.status, name).toBe(2);
        expect(result.stderr, name).toContain(name);
        expect(result.stdout, name).not.toContain("violation(s)");
      }
      // Valid .md / .json behavior unchanged.
      expect(run(fixture("violations.html"), fixture("system.json")).status).toBe(1);
      expect(run(fixture("clean.html"), fixture("system.md")).status).toBe(0);
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  });

  it("Explicitly given unreadable design system files: Exit 2, do not downgrade to general check when passed", () => {
    // violations.html has 3 violations against the real design system; if the path is written incorrectly, it cannot be passed by as 0.
    const missing = run(fixture("violations.html"), fixture("does-not-exist.md"));
    expect(missing.status).toBe(2);
    expect(missing.stderr).toContain("does-not-exist.md");
    expect(missing.stdout).not.toContain("violation(s)");
  });
});
