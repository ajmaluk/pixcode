import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

// Detection and false positives of the page review script on small fixtures; when there is no Playwright/Chromium, the browser case is skipped and the reason is printed, and when CI is set up, it fails directly.
const repoRoot = fileURLToPath(new URL("../", import.meta.url));
const scripts = join(repoRoot, "skills", "design", "scripts");
const fixture = (name: string) => join(repoRoot, "test", "fixtures", "audit", name);
const skeletons = join(repoRoot, "skills", "design", "design-resources", "design-skeletons");
const text = (...args: string[]) => spawnSync(process.execPath, [join(scripts, "audit.mjs"), ...args], { cwd: repoRoot, encoding: "utf8", timeout: 200_000 }).stdout;

function audit(...args: string[]) {
  const run = spawnSync(process.execPath.includes("bun") ? "node" : process.execPath, [join(scripts, "audit.mjs"), ...args, "--json"], { cwd: repoRoot, encoding: "utf8", timeout: 120_000 });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr, report: run.status === 0 ? JSON.parse(run.stdout) : null };
}

const available = audit(fixture("base.html"), "1440").status === 0;
if (!available) {
  if (process.env.CI) throw new Error("audit.mjs cannot find Playwright or Chromium; browser cases must not be skipped in CI");
  console.warn("audit.test.ts: no Playwright or Chromium, skipping browser cases");
}
const keys = (r: { report: Array<{ mustFix: Record<string, string[]> }> }) => new Set(r.report.flatMap((w) => Object.keys(w.mustFix)));

describe("audit.mjs", () => {
  it("classify: count by signature, first inherit the hits on the original content of the baseline; the style keys of the skeleton baseline are inherited by signature; the contrast variation is calculated as new; external links and error reports are never inherited", async () => {
    const { classify, summarize } = await import(pathToFileURL(join(scripts, "audit.mjs")).href);
    const base = summarize({
      smallText: [["smallText|span|11", '11px span "c" @0,0']],
      lowContrast: [["lowContrast|p", '3.00:1 16px p "x" @0,0', 3]],
      edge: [["edge|p|L", 'L4 R0 p "x" @0,0']],
      externalResource: [["externalResource|fonts.googleapis.com", "e"]],
      consoleError: [["consoleError|x", "f"]],
    });
    const hits = {
      smallText: [["smallText|span|11", '11px span "a" @0,0'], ["smallText|span|11", '11px span "b" @0,9'], ["smallText|span|11", '11px span "c" @5,5'], ["smallText|p.note|10", "d"]],
      lowContrast: [["lowContrast|p", '2.95:1 16px p "y" @0,0', 2.95], ["lowContrast|p", '2.50:1 16px p "z" @0,0', 2.5]],
      edge: [["edge|p|L", "g"], ["edge|p|L", "h"]],
      externalResource: [["externalResource|fonts.googleapis.com", "e"]],
      consoleError: [["consoleError|x", "f"]],
    };
    const counted = classify(hits, base);
    expect(counted.own).toEqual({ smallText: ['11px span "a" @0,0', '11px span "b" @0,9', "d"], lowContrast: ['2.50:1 16px p "z" @0,0'], edge: ["h"], externalResource: ["e"], consoleError: ["f"] });
    expect(counted.inherited).toEqual({ smallText: 1, lowContrast: 1, edge: 1 });
    const skeleton = classify(hits, base, true);
    expect(skeleton.own).toEqual({ smallText: ["d"], lowContrast: ['2.50:1 16px p "z" @0,0'], edge: ["h"], externalResource: ["e"], consoleError: ["f"] });
    expect(counted.items.edge).toEqual(["g"]);
    const project = classify(hits, base, false, true);
    expect(project.own.externalResource).toBeUndefined();
    expect(project.items).toMatchObject({ externalResource: ["e"], consoleError: ["f"] });
    expect(classify(hits, base, true, true).own.externalResource).toEqual(["e"]);
  });

  it.skipIf(!available)("bad cases: every measurable defect class is detected; echoLabel goes to advisory only", () => {
    const { report } = audit(fixture("bad.html"), "1440");
    const found = keys(report);
    for (const k of ["smallText", "lowContrast", "truncated", "tightLeading", "textCollision", "edge", "externalResource"]) expect(found.has(k), k).toBe(true);
    expect(report.report[0].advisory.echoLabel?.length).toBe(1);
  }, 120_000);

  it.skipIf(!available)("clean cases: equivalent pricing tiers, headings on dark positioning layers, horizontally scrolling tables, SVG-scaled text, emoji, and wrapped label groups report no must-fix", () => {
    const { report } = audit(fixture("clean.html"), "1440,390");
    expect(report.total, JSON.stringify(report.report.map((w: { mustFix: unknown }) => w.mustFix))).toBe(0);
    expect(report.report[0].advisory.echoLabel).toBeUndefined();
    expect(report.report[0].advisory.repeatedText).toBeUndefined();
    expect(report.report[0].echoes).toEqual([]);
    // Equivalent pricing brackets are no longer reported as identicalPeers: the original prompt itself said "the brackets should be the same", which is equivalent to withdrawing itself.
    expect(report.report[0].advisory.identicalPeers).toBeUndefined();
  }, 120_000);

  it.skipIf(!available)("echo inventory: decorative copies are compared per page; aria-hidden and data-audit-skip do not disable it, and suppression markers enter the report", () => {
    const { report } = audit(fixture("echo-deco.html"));
    const w = report.report[0];
    expect(w.slides).toBe(3);
    expect(w.mustFix, JSON.stringify(w.mustFix)).toEqual({});
    // 196px copy of aria-hidden on page 1, maximum font size with data-audit-skip on page 2: one for each decoration basis.
    expect(w.echoes.map((e: string[]) => e[0])).toEqual(["decorativeEcho", "decorativeEcho"]);
    expect(w.echoes[0][1]).toContain("div.shout");
    expect(w.echoes[0][1]).toContain("repeats h1");
    expect(w.echoes[1][1]).toContain("div.motif");
    expect(w.echoes[1][1]).toContain("repeats h2");
    // The div.motif on page 3 only has the same text as the title on page 1: the cross-page is not the same view, and the footer is not properly referenced.
    expect(w.echoes.map((e: string[]) => e[1]).join()).not.toContain("Permissions");
    expect(w.suppressed.ariaHidden.count).toBe(1);
    expect(w.suppressed.auditSkip.count).toBe(1);
    expect(w.suppressed.auditSkip.at.join()).toContain("div.motif");
  }, 120_000);

  it.skipIf(!available)("echo inventory: a heading that is not an adjacent sibling, another heading in the same section, control copy, and chart labels each report once; duplicates enter repeatedText, and the inventory is sorted by specificity", () => {
    const w = audit(fixture("echo-wide.html"), "1440").report.report[0];
    expect(w.mustFix, JSON.stringify(w.mustFix)).toEqual({});
    const msgs = w.echoes.map((e: string[]) => e[1]);
    expect(msgs, JSON.stringify(w.echoes)).toHaveLength(5);
    expect(w.echoes.map((e: string[]) => e[0])).toEqual(["echoLabel", "echoLabel", "echoLabel", "echoLabel", "repeatedText"]);
    expect(msgs[0]).toContain("Latency budget");
    expect(msgs[0]).toContain("repeats h2");
    expect(msgs.find((m: string) => m.includes("Quarterly revenue"))).toContain("repeats h2");
    expect(msgs.find((m: string) => m.includes("Export CSV"))).toContain("repeats button");
    expect(msgs.find((m: string) => m.includes("Tail latency"))).toContain("repeats text");
    expect(msgs[4]).toContain("uptime");
  }, 120_000);

  it.skipIf(!available)("echo inventory has no false positives: TOC items, tab names, headers and footers, sr-only text, legends and data labels, the same button on every card, the same word in different sentences, and values already given by accessible names", () => {
    const w = audit(fixture("echo-ok.html"), "1440").report.report[0];
    expect(w.mustFix, JSON.stringify(w.mustFix)).toEqual({});
    expect(w.echoes, JSON.stringify(w.echoes)).toEqual([]);
    // Both skeletons and projects will use aria-hidden, and the report must count the recognized suppression tags.
    expect(w.suppressed.ariaHidden.count).toBe(4);
  }, 120_000);

  it.skipIf(!available)("slides: audit page by page, detecting defects on non-current pages too", () => {
    const { report } = audit(fixture("deck.html"));
    expect(report.report.map((w: { width: number }) => w.width)).toEqual([1920]);
    expect(report.report[0].slides).toBe(3);
    expect(report.report[0].mustFix.smallText?.length).toBe(1);
    expect(audit(fixture("deck-label.html")).report.report[0].slides).toBe(2);
  }, 120_000);

  it.skipIf(!available)("slide behavior: arrow keys not paging, missing print styles, and speaker notes drawn on the page are must-fix; the baseline does not inherit; compliant slides report nothing", () => {
    const bad = audit(fixture("deck.html")).report.report[0].mustFix;
    for (const k of ["deckPaging", "deckPrint", "notesOnScreen"]) expect(bad[k]?.length, k).toBe(1);
    expect(audit(fixture("deck.html"), "--baseline", fixture("deck-label.html")).report.report[0].mustFix.deckPaging?.length).toBe(1);
    const ok = audit(fixture("deck-ok.html")).report;
    expect(ok.total, JSON.stringify(ok.report[0].mustFix)).toBe(0);
    expect(ok.report[0].slides).toBe(2);
  }, 120_000);

  it.skipIf(!available)("standalone files: ../ paths, images that fail to load, and disabled zoom are must-fix; skipped heading levels and small touch targets at phone widths go to advisory; inline body links do not count", () => {
    const [desk, mob] = audit(fixture("assets.html"), "1440,390").report.report;
    expect(desk.mustFix.localPath, JSON.stringify(desk.mustFix)).toEqual(["img ../outside.png"]);
    expect(desk.mustFix.brokenImage?.length).toBe(2);
    expect(desk.mustFix.noZoom?.length).toBe(1);
    expect(desk.advisory.headingSkip?.length).toBe(1);
    expect(desk.advisory.smallTarget).toBeUndefined();
    expect(mob.advisory.smallTarget, JSON.stringify(mob.advisory)).toHaveLength(1);
    expect(mob.advisory.smallTarget[0]).toContain("button.x");
  }, 120_000);

  it.skipIf(!available)("pages that grow while scrolling: pre-scrolling follows the page up to 50 screens; infinite loading ends normally and reports an incomplete scan, while finite loading reaches the bottom", () => {
    const r = audit(fixture("growing.html"), "1440");
    expect(r.status).toBe(0);
    expect(r.report.report[0].scrollCapped).toBe(true);
    // Lazy loading that only lasts two screens: the 9px small characters that appear only after scrolling to the end must be detected and are not counted as incomplete scanning.
    const once = audit(fixture("growing-once.html"), "1440");
    expect(once.report.report[0].scrollCapped).toBe(false);
    expect(Object.keys(once.report.report[0].mustFix)).toContain("smallText");
    // A screen is added asynchronously 200ms after scrolling to the bottom: you have to wait a while before pre-scrolling and then recheck the height, and follow up to check out the small characters at the end.
    const late = audit(fixture("growing-late.html"), "1440");
    expect(late.report.report[0].scrollCapped).toBe(false);
    expect(Object.keys(late.report.report[0].mustFix)).toContain("smallText");
    // A screen that arrived after 900ms missed the recheck: if it is not scanned, it must be reported as incomplete and cannot be pretended to be scanned.
    expect(audit(fixture("growing-too-late.html"), "1440").report.report[0].scrollCapped).toBe(true);
    // The one that arrived late and is less than half the screen: scrollTo is sandwiched at the old bottom. This one has never entered the viewport, and the scan is reported as incomplete.
    expect(audit(fixture("growing-tiny-late.html"), "1440").report.report[0].scrollCapped).toBe(true);
    expect(audit(fixture("clean.html"), "1440").report.report[0].scrollCapped).toBe(false);
    // The page header in the document flow shrinks after scrolling, returns to the top, and becomes taller again: the page has no new content, and the scan cannot be reported as incomplete.
    expect(audit(fixture("collapsing-header.html"), "1440").report.report[0].scrollCapped).toBe(false);
  }, 300_000);

  it.skipIf(!available)("text output ends with next: must-fix count, review screenshots, operate with a real pointer plus probe.js; slides add paging and printing", () => {
    const run = spawnSync(process.execPath, [join(scripts, "audit.mjs"), fixture("deck.html")], { cwd: repoRoot, encoding: "utf8", timeout: 120_000 });
    const next = run.stdout.slice(run.stdout.indexOf("\nnext:"));
    expect(next, run.stdout).toContain("fix the 4 must-fix");
    expect(next).toContain(join(scripts, "probe.js"));
    expect(next).toContain("page.mouse.click");
    expect(next).toContain("print preview");
    const page = spawnSync(process.execPath, [join(scripts, "audit.mjs"), fixture("clean.html"), "1440"], { cwd: repoRoot, encoding: "utf8", timeout: 120_000 }).stdout;
    expect(page).toContain("must-fix is 0");
    expect(page).not.toContain("print preview");
    // --json also needs to bring next: otherwise probe.js and the entire interactive check will be lost on this path.
    expect(audit(fixture("clean.html"), "1440").report.next).toContain(join(scripts, "probe.js"));
  }, 120_000);

  it.skipIf(!available)("--baseline: hits from the skeleton count as inherited only; must-fix covers new hits and same-signature hits beyond the baseline count", () => {
    const { report } = audit(fixture("derived.html"), "1440", "--baseline", fixture("base.html"));
    const w = report.report[0];
    expect(w.mustFix.smallText).toHaveLength(2);
    expect(w.mustFix.smallText.join()).toContain("p.note");
    expect(w.mustFix.lowContrast).toHaveLength(1);
    expect(w.inherited).toEqual({ smallText: 1, lowContrast: 1 });
  }, 120_000);

  it.skipIf(!available)("--baseline: recolors that do not worsen inherit contrast hits, while worsening ones count as new; extra same-class small text and external fonts remain must-fix", () => {
    const better = audit(fixture("palette-better.html"), "1440", "--baseline", fixture("palette-base.html")).report.report[0];
    expect(Object.keys(better.mustFix).sort()).toEqual(["externalResource", "smallText"]);
    expect(better.mustFix.smallText).toHaveLength(3);
    expect(better.inherited).toEqual({ smallText: 1, lowContrast: 3 });
    const worse = audit(fixture("palette-recolor.html"), "1440", "--baseline", fixture("palette-base.html")).report.report[0];
    expect(worse.mustFix.lowContrast).toHaveLength(3);
    expect(worse.inherited).toEqual({ smallText: 1 });
  }, 120_000);

  it.skipIf(!available)("skeleton baseline: extra cards from the skeleton's own class names inherit style keys by signature; only newly added small text is must-fix", () => {
    const w = audit(fixture("skeleton-derived.html"), "1440", "--baseline", fixture("skeleton/example.html")).report.report[0];
    expect(Object.keys(w.mustFix)).toEqual(["smallText"]);
    expect(w.mustFix.smallText).toHaveLength(1);
    expect(w.mustFix.smallText[0]).toContain("p.fine");
  }, 120_000);

  it.skipIf(!available)("no false positives: sr-only text, full-width rows with padding, and paragraphs; text in full-bleed still respects margins, and media does not count", () => {
    expect(audit(fixture("a11y-rows.html"), "1440,390").report.total).toBe(0);
    const bleed = audit(fixture("full-bleed.html"), "1440,390").report;
    for (const w of bleed.report) expect(Object.keys(w.mustFix)).toEqual(["edge"]);
    for (const w of bleed.report) expect(w.mustFix.edge).toHaveLength(1);
    expect(bleed.report[0].mustFix.edge[0]).toContain("h1");
  }, 120_000);

  it.skipIf(!available)("carousels do not count as slides: audit as pages at 1440 and 390; a centered shrinking poster uses the poster itself as the canvas", () => {
    const car = audit(fixture("carousel.html")).report;
    expect(car.report.map((w: { width: number; kind: string }) => [w.width, w.kind])).toEqual([[1440, "page"], [390, "page"]]);
    expect(car.report[1].mustFix.smallText).toHaveLength(1);
    const poster = audit(fixture("poster-flex.html")).report.report;
    expect(poster).toHaveLength(1);
    expect(poster[0].kind).toBe("canvas");
    expect(Object.keys(poster[0].mustFix)).toEqual(["canvasBounds"]);
    expect(poster[0].mustFix.canvasBounds[0]).toContain("p.over");
  }, 120_000);

  it("--baseline points to the audited page itself: warn and discard the baseline, defects will not be counted as inheritance and must-fix will be cleared", () => {
    const self = audit(fixture("bad.html"), "1440", "--baseline", fixture("bad.html"));
    expect(self.stderr).toContain("is the audited page itself");
    if (!available) return;
    const plain = audit(fixture("bad.html"), "1440");
    expect(self.report.total).toBe(plain.report.total);
    expect(self.report.total).toBeGreaterThan(0);
    expect(self.report.report[0].inherited).toEqual({});
    expect(self.report.baselineIgnored).toContain("ignored");
  }, 200_000);

  it.skipIf(!available)("another baseline with identical content still inherits: an infinitely animated cursor and periodically refreshed data score 0 across three runs", () => {
    const dir = mkdtempSync(join(tmpdir(), "pixcode-design-baseline-"));
    try {
      const copy = join(dir, "live-copy.html");
      copyFileSync(fixture("live.html"), copy);
      for (let i = 0; i < 3; i++) expect(audit(fixture("live.html"), "--baseline", copy).report.total).toBe(0);
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  }, 200_000);

  it.skipIf(!available)("text density: pages that pile information into paragraphs go to advisory; articles and structured pages report nothing", () => {
    const dense = audit(fixture("dense.html"), "1440").report.report[0].advisory;
    expect(dense.textWall?.length).toBeGreaterThanOrEqual(4);
    expect(dense.denseFirstView).toHaveLength(1);
    for (const f of ["article.html", "structured.html"]) {
      for (const w of audit(fixture(f), "1440,390").report.report) {
        expect(w.advisory.textWall, f).toBeUndefined();
        expect(w.advisory.denseFirstView, f).toBeUndefined();
      }
    }
  }, 120_000);

  it.skipIf(!available)("no false positives: disabled controls, sup, stacked SVG labels, tight-leading display headings, and Chinese headings at 18px or larger", () => {
    expect(audit(fixture("disabled.html"), "1440,390").report.total).toBe(0);
    expect(audit(fixture("tight-heading.html"), "1440,390").report.total).toBe(0);
    const svg = audit(fixture("svg-labels.html"), "1440").report.report[0];
    expect(Object.keys(svg.mustFix)).toEqual(["textCollision"]);
  }, 120_000);

  it.skipIf(!available)("supplementary checks: placeholder contrast is must-fix; opacity-0 text, misaligned left edges, and long pages without section navigation go to advisory", () => {
    const w = audit(fixture("misses.html"), "1440").report.report[0];
    expect(w.mustFix.lowContrast?.[0]).toContain("placeholder");
    for (const k of ["invisibleText", "leftEdge", "noSectionNav"]) expect(w.advisory[k]?.length, k).toBe(1);
  }, 120_000);

  it.skipIf(!available)("fixed canvas: audit once at the canvas's own size, checking overflow rather than viewport margins", () => {
    const { report } = audit(fixture("canvas.html"));
    expect(report.report).toHaveLength(1);
    expect(report.report[0].kind).toBe("canvas");
    expect(Object.keys(report.report[0].mustFix)).toEqual(["canvasBounds"]);
    expect(report.report[0].mustFix.canvasBounds).toHaveLength(1);
  }, 120_000);

  it.skipIf(!available)("truncation: no report when title contains the full text; cards with a nearby open link go to advisory; links, or cases where the full text is unknowable, remain must-fix", () => {
    for (const w of audit(fixture("truncate-reachable.html"), "1440,390").report.report) {
      expect(w.mustFix.truncated).toHaveLength(2);
      expect(w.mustFix.truncated.join()).toContain("unreachable");
      expect(w.advisory.truncated).toHaveLength(1);
    }
  }, 120_000);

  it.skipIf(!available)("truncation: truncated labels on buttons, navigation, and menu items are must-fix; no report when aria-label contains the full text; title without the full text does not count", () => {
    for (const w of audit(fixture("truncate-control.html"), "1440,390").report.report) {
      expect(w.mustFix.truncated.map((m: string) => m.split(" ")[0])).toEqual(["button.cut", "span.cut", "div.cut"]);
      expect(w.mustFix.truncated.join()).not.toContain("Annual");
    }
  }, 120_000);

  it.skipIf(!available)("unplayed opacity-0 reveals are reported even when absolutely positioned with pointer-events:none; role=tooltip is not reported; text genuinely overflowing to the right counts as edge", () => {
    const [desk, mob] = audit(fixture("reveal-overflow.html"), "1440,390").report.report;
    for (const w of [desk, mob]) expect(w.advisory.invisibleText?.join(), JSON.stringify(w.advisory)).toContain("hero claim");
    for (const w of [desk, mob]) expect(w.advisory.invisibleText).toHaveLength(1);
    expect(mob.mustFix.edge).toHaveLength(3);
  }, 120_000);

  it.skipIf(!available)("noSectionNav: a row of repeated logos does not count as a dashboard; long landing pages are still reported", () => {
    for (const w of audit(fixture("landing-logos.html"), "1440,390").report.report) expect(w.advisory.noSectionNav).toHaveLength(1);
  }, 120_000);

  it.skipIf(!available)("margins: measure text actually painted after overflow clipping; ellipsis cells at 390 are not reported", () => {
    expect(audit(fixture("edge-clipped.html"), "1440,390").report.total).toBe(0);
  }, 120_000);

  it.skipIf(!available)("collapsed: max-height:0 accordions, off-screen drawers, and pointer-events:none hints do not count toward text walls or invisible text", () => {
    for (const w of audit(fixture("folded.html"), "1440,390").report.report) {
      expect(w.mustFix, JSON.stringify(w.mustFix)).toEqual({});
      for (const k of ["textWall", "denseFirstView", "invisibleText"]) expect(w.advisory[k], k).toBeUndefined();
    }
  }, 120_000);

  it.skipIf(!available)("real projects against a redesign baseline: the project's own external links and errors are inherited and listed; standalone HTML deliverables do not inherit", () => {
    const args = [fixture("project-new.html"), "1440", "--baseline", fixture("project-base.html")];
    const proj = audit(...args, "--project").report.report[0];
    expect(proj.mustFix).toEqual({});
    expect(proj.inherited).toEqual({ externalResource: 1, consoleError: 1 });
    expect(proj.inheritedItems.consoleError[0]).toContain("legacy prop");
    expect(Object.keys(audit(...args).report.report[0].mustFix).sort()).toEqual(["consoleError", "externalResource"]);
  }, 120_000);

  it.skipIf(!available)("probe.js: off-viewport results do not count as visible; small in-place count changes count; ambient animations, timers, slow-refresh data, and focus-hover left by the previous control do not; a checkbox pseudo-element toggle inside a label counts as a control change, while a dead button with only :focus styling does not; calling changes before watch does not throw", () => {
    const code = `
      import fs from "node:fs";
      const { loadPlaywright, launch } = await import(${JSON.stringify(pathToFileURL(join(scripts, "audit.mjs")).href)});
      const browser = await launch(loadPlaywright());
      const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
      const out = {};
      // No mouse parking: focus and hover stay on the last control, as in real multi-action use.
      for (const [file, ids] of [["probe.html", ["hidden", "shown"]], ["probe-counter.html", ["add"]], ["probe-ambient.html", ["noop"]], ["probe-multi.html", ["t2", "dead", "t1", "dead"]], ["probe-switch.html", ["sw"]], ["probe-toggle.html", ["tg", "dead"]], ["probe-motion.html", ["soft", "snap"]], ["probe-instant.html", ["tab2", "sw", "more"]], ["probe-filter.html", ["filter", "drop", "fold"]]]) {
        await page.goto(${JSON.stringify(pathToFileURL(fixture("x")).href.slice(0, -1))} + file);
        await page.evaluate(fs.readFileSync(${JSON.stringify(join(scripts, "probe.js"))}, "utf8"));
        out.early ||= await page.evaluate(() => designProbe.changes());
        for (const [n, id] of ids.entries()) {
          await page.evaluate(() => designProbe.watch());
          const box = await page.locator("#" + id).boundingBox();
          await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
          await page.waitForTimeout(150);
          out[file + ":" + n + ":" + id] = await page.evaluate(() => designProbe.changes());
        }
      }
      console.log(JSON.stringify(out));
      await browser.close();`;
    const run = spawnSync("node", ["--input-type=module", "-e", code], { cwd: repoRoot, encoding: "utf8", timeout: 110_000 });
    const out = JSON.parse(run.stdout || "{}");
    expect(out.early?.error, run.stderr).toContain("watch");
    const v = (k: string) => out[k]?.visible;
    expect(v("probe.html:0:hidden"), JSON.stringify(out)).toBe(false);
    expect(v("probe.html:1:shown")).toBe(true);
    expect(v("probe-counter.html:0:add")).toBe(true);
    expect(v("probe-ambient.html:0:noop")).toBe(false);
    expect(out["probe-switch.html:0:sw"]?.controlChangedOnly, JSON.stringify(out)).toBe(true);
    expect(out["probe-toggle.html:0:tg"]?.controlChangedOnly, JSON.stringify(out)).toBe(true);
    expect(out["probe-toggle.html:1:dead"]?.controlChangedOnly, JSON.stringify(out)).toBe(false);
    expect([0, 1, 2, 3].map((n) => v(`probe-multi.html:${n}:${["t2", "dead", "t1", "dead"][n]}`)), JSON.stringify(out)).toEqual([true, false, true, false]);
    expect(out["probe.html:0:hidden"]?.hints?.join()).toContain("no result in view");
    expect(out["probe-motion.html:0:soft"]?.animated, JSON.stringify(out)).toBe(true);
    expect(out["probe-motion.html:1:snap"]?.animated, JSON.stringify(out)).toBe(false);
    expect(out["probe-motion.html:1:snap"]?.hints?.join()).toContain("no transition");
    // Hover box-shadow on the control is not its toggle animation; tab content swaps get no transition hint; an instant menu does.
    expect(out["probe-instant.html:0:tab2"]?.hints?.join() || "", JSON.stringify(out)).not.toContain("no transition");
    expect(out["probe-instant.html:1:sw"]?.animated, JSON.stringify(out)).toBe(false);
    expect(out["probe-instant.html:1:sw"]?.hints?.join()).toContain("no transition");
    expect(out["probe-instant.html:2:more"]?.hints?.join(), JSON.stringify(out)).toContain("no transition");
    // Filtering or shrinking a list is a content swap; collapsing a region is not.
    expect(out["probe-filter.html:0:filter"]?.hints?.join() || "", JSON.stringify(out)).not.toContain("no transition");
    expect(out["probe-filter.html:1:drop"]?.hints?.join() || "", JSON.stringify(out)).not.toContain("no transition");
    expect(out["probe-filter.html:2:fold"]?.hints?.join(), JSON.stringify(out)).toContain("no transition");
  }, 120_000);

  it.skipIf(!available)("probe.js: when clicking a transparent overlay without real pointer input, hints explain the cause and the remedy", () => {
    const code = `
      import fs from "node:fs";
      const { loadPlaywright, launch } = await import(${JSON.stringify(pathToFileURL(join(scripts, "audit.mjs")).href)});
      const browser = await launch(loadPlaywright());
      const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
      const probe = fs.readFileSync(${JSON.stringify(join(scripts, "probe.js"))}, "utf8"), out = {};
      await page.goto(${JSON.stringify(pathToFileURL(fixture("probe-ghost.html")).href)});
      await page.evaluate(probe);
      await page.evaluate(() => designProbe.watch());
      const box = await page.locator("#open").boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      out.ghost = await page.evaluate(() => designProbe.changes());
      await page.goto(${JSON.stringify(pathToFileURL(fixture("probe.html")).href)});
      await page.evaluate(probe);
      await page.evaluate(() => designProbe.watch());
      await page.evaluate(() => document.querySelector("#shown").click());
      out.synthetic = await page.evaluate(() => designProbe.changes());
      await page.evaluate(() => designProbe.watch());
      const b2 = await page.locator("#shown").boundingBox();
      await page.mouse.click(b2.x + b2.width / 2, b2.y + b2.height / 2);
      out.real = await page.evaluate(() => designProbe.changes());
      console.log(JSON.stringify(out));
      await browser.close();`;
    const run = spawnSync("node", ["--input-type=module", "-e", code], { cwd: repoRoot, encoding: "utf8", timeout: 110_000 });
    const out = JSON.parse(run.stdout || "{}");
    expect(out.ghost?.hints?.join(), run.stderr).toContain("invisible layer (div#scrim");
    expect(out.ghost.hints.join()).toContain("pointer-events:none");
    expect(out.synthetic?.hints?.join()).toContain("no pointer input reached the page");
    expect(out.real?.visible).toBe(true);
    expect(out.real?.hints?.join() || "").not.toMatch(/pointer input|invisible layer/);
  }, 120_000);

  it.skipIf(!available)("motion: looping under reduced motion is must-fix; transition all, layout properties, missing reduced-motion rules, two marquees, mismatched first/last frames, large unpausable loops, and script-driven movement go to advisory; easing and initial-scale treatments are no longer judged; restrained motion reports nothing", () => {
    const [desk, mob] = audit(fixture("motion-bad.html")).report.report;
    expect(Object.keys(desk.mustFix).sort(), JSON.stringify(desk.mustFix)).toEqual(["reducedMotion"]);
    expect(desk.mustFix.reducedMotion).toHaveLength(3);
    expect(Object.keys(mob.mustFix).sort()).toEqual([]);
    expect(desk.advisory.slowTransition).toHaveLength(1);
    for (const k of ["transitionAll", "layoutAnimation", "noReducedMotion", "marquee", "loopSeam", "noPauseControl"]) expect(desk.advisory[k], k).toHaveLength(1);
    // The drawing methods are left to the designer: ease-in, rebound easing, and scale(0) have no basis at the rule level and will no longer be reported for review.
    for (const k of ["easeIn", "bouncyEase", "scaleFromZero"]) expect(desk.advisory[k], k).toBeUndefined();
    expect(desk.advisory.reducedMotionScript?.join()).toContain("div.orb");
    for (const w of audit(fixture("motion-clean.html")).report.report) {
      expect(w.mustFix, JSON.stringify(w.mustFix)).toEqual({});
      expect(w.advisory, JSON.stringify(w.advisory)).toEqual({});
    }
  }, 120_000);

  it.skipIf(!available)("slowTransition: product interfaces (inferred or --surface operate) are must-fix; landing pages, unknown surfaces, and --surface persuade are advisory", () => {
    const at = (f: string, ...a: string[]) => audit(fixture(f), "1440", ...a).report.report[0];
    expect(at("slow-app.html").mustFix.slowTransition).toHaveLength(1);
    expect(at("slow-app.html", "--surface", "persuade").mustFix.slowTransition).toBeUndefined();
    expect(at("slow-landing.html").mustFix.slowTransition).toBeUndefined();
    expect(at("slow-landing.html").advisory.slowTransition).toHaveLength(1);
    expect(at("slow-landing.html", "--surface", "operate").mustFix.slowTransition).toHaveLength(1);
    // Docs with a side rail and a toolbar are not product UI; link color fades stay advisory even on operate.
    expect(at("slow-docs.html").mustFix.slowTransition).toBeUndefined();
    expect(at("slow-docs.html").advisory.slowTransition).toHaveLength(1);
    expect(at("slow-docs.html", "--surface", "operate").mustFix.slowTransition).toBeUndefined();
    const warn = spawnSync("node", [join(scripts, "audit.mjs"), fixture("slow-docs.html"), "1440", "--surface", "docs", "--json"], { cwd: repoRoot, encoding: "utf8", timeout: 110_000 });
    expect(warn.stderr).toContain('unknown --surface "docs"');
    // An unknown surface still infers: the app stays must-fix; the must-fix move is not hidden behind an earlier color fade.
    expect(at("slow-app.html", "--surface", "docs").mustFix.slowTransition).toHaveLength(1);
    expect(at("slow-mixed.html").mustFix.slowTransition?.join()).toContain("transform");
  }, 120_000);

  it.skipIf(!available)("reducedMotion: progress indicators (under role=status/progressbar/aria-busy, spinning only, background shifts within 3 seconds) keep running and are not reported; decorative loops are still reported", () => {
    const [desk] = audit(fixture("reduced-progress.html"), "1440").report.report;
    expect(desk.mustFix.reducedMotion, JSON.stringify(desk.mustFix)).toEqual([expect.stringContaining("div.blob")]);
  }, 120_000);

  it.skipIf(!available)("truncated titles and summaries inside whole-card links count as content and go to advisory, not must-fix", () => {
    for (const w of audit(fixture("truncate-card.html"), "1440,390").report.report) {
      expect(w.mustFix.truncated).toBeUndefined();
      expect(w.advisory.truncated).toHaveLength(16);
    }
  }, 120_000);

  it.skipIf(!available)("noSectionNav: a three-column testimonial wall does not count as a dashboard and is still reported; dashboard columns with column headings are not reported", () => {
    for (const w of audit(fixture("testimonial-wall.html"), "1440,390").report.report) expect(w.advisory.noSectionNav).toHaveLength(1);
    for (const w of audit(fixture("board.html"), "1440,390").report.report) expect(w.advisory.noSectionNav).toBeUndefined();
  }, 120_000);

  it("classify: Signatures with core (text, control labels, mobile phone width horizontal overflow) will never be inherited, nor will the skeleton baseline; decorative small characters will still be inherited.", async () => {
    const { classify, summarize } = await import(pathToFileURL(join(scripts, "audit.mjs")).href);
    const hits = {
      smallText: [["smallText|p.body|13|core", '13px p.body "long copy" @0,0'], ["smallText|span.tag|11", '11px span.tag "tag" @0,0']],
      lowContrast: [["lowContrast|button.cta|core", '3.00:1 14px button.cta "Buy" @0,0', 3]],
      horizontalOverflow: [["horizontalOverflow|page|core", "scrollWidth 500 > 390"]],
    };
    const base = summarize(hits);
    for (const skeleton of [false, true]) {
      const c = classify(hits, base, skeleton);
      expect(c.own.smallText, `skeleton=${skeleton}`).toEqual(['13px p.body "long copy" @0,0']);
      expect(c.own.lowContrast).toHaveLength(1);
      expect(c.own.horizontalOverflow).toHaveLength(1);
      expect(c.inherited).toEqual({ smallText: 1 });
    }
  });

  it.skipIf(!available)("must-fix totals count defects: the same item seen at both viewport sizes counts once, and items seen at only one size are marked", () => {
    const one = audit(fixture("bad.html"), "1440").report;
    const two = audit(fixture("bad.html"), "1440,390").report;
    expect(one.total).toBeGreaterThan(0);
    expect(two.total, JSON.stringify(two.perWidth)).toBe(one.total);
    expect(two.perWidth).toEqual([[1440, one.total], [390, one.total]]);
    const out = text(fixture("bad.html"));
    expect(out).toContain(`must-fix total: ${one.total} distinct`);
    expect(out).toContain(`fix the ${one.total} must-fix finding(s)`);
    // Only the three lines that exceed the width of the mobile phone should be clearly marked, so that no one thinks that there are two levels.
    expect(text(fixture("reveal-overflow.html"))).toContain("[this width only]");
  }, 200_000);

  it.skipIf(!available)("margins: full-width media is neither marked nor counted as a defect; video and h5/h6 enter the check scope, and hits state which side", () => {
    const { report, total } = audit(fixture("edge-media.html"), "1440,390").report;
    expect(total).toBe(2);
    for (const w of report) {
      expect(Object.keys(w.mustFix), JSON.stringify(w.mustFix)).toEqual(["edge"]);
      expect(w.mustFix.edge).toHaveLength(2);
      expect(w.mustFix.edge[0]).toContain("4px from the left video.inset");
      expect(w.mustFix.edge[1]).toContain("h6");
    }
    // The old format "L4 R1325" looks like two violations.
    expect(report[0].mustFix.edge.join()).not.toMatch(/\bR\d/);
  }, 120_000);

  it.skipIf(!available)("advisory: list the first item by default and state how many remain; --all lists everything", () => {
    const plain = text(fixture("truncate-card.html"), "1440");
    expect(plain).toContain("... 15 more (--all)");
    const all = text(fixture("truncate-card.html"), "1440", "--all");
    expect(all).not.toContain("more (--all)");
    expect(all.split("\n").filter((l) => l.includes("truncate") || l.includes("full rebr")).length).toBeGreaterThan(5);
  }, 200_000);

  it("Prevent non-existent screenshots from being viewed when not running", async () => {
    const { nextSteps } = await import(pathToFileURL(join(scripts, "audit.mjs")).href);
    const t = nextSteps({ notRun: true });
    expect(t).not.toContain("look at the screenshots");
    expect(t).toContain("capture the page yourself");
    expect(t).toContain("took no screenshots");
    expect(nextSteps({ total: 2 })).toContain("look at the screenshots");
  });

  it("--baseline is a placeholder or a non-existent path: review as usual after warning, no more exit 1", () => {
    const ph = audit(fixture("bad.html"), "1440", "--baseline", "<skeleton example.html or the original's snapshot>");
    expect(ph.stderr).toContain("placeholder");
    expect(ph.stderr).toContain("--baseline ignored");
    if (!available) return;
    expect(ph.status).toBe(0);
    expect(ph.report.total).toBe(audit(fixture("bad.html"), "1440").report.total);
    // The page under review does not exist or is used incorrectly.
    const miss = audit(join(tmpdir(), "no-such-page.html"), "1440");
    expect(miss.status).toBe(1);
  }, 200_000);

  it.skipIf(!available)("inheritance is not resolution: pages copied from the skeleton first show the --baseline hint, then the hits; inherited counts must be written into the deliverable", () => {
    const dir = mkdtempSync(join(tmpdir(), "pixcode-design-skeleton-"));
    try {
      const ex = join(skeletons, "docs-page", "example.html");
      const copy = join(dir, "page.html");
      copyFileSync(ex, copy);
      const out = text(copy, "1440");
      expect(out.indexOf("looks derived from"), out.slice(0, 400)).toBe(0);
      expect(out.indexOf("looks derived from")).toBeLessThan(out.indexOf("== 1440px"));
      expect(out).toContain(`re-run with --baseline ${ex}`);
      const based = text(copy, "1440", "--baseline", ex);
      expect(based).toContain("reported and not resolved");
      expect(based).toMatch(/inherited hit\(s\) are reported, not resolved/);
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  }, 200_000);

  it.skipIf(!available)("reducedMotion: two elements with the same loop name each carry coordinates instead of two identical messages", () => {
    const d = audit(fixture("motion-bad.html")).report.report[0];
    expect(d.mustFix.reducedMotion).toHaveLength(3);
    expect(new Set(d.mustFix.reducedMotion).size).toBe(3);
    for (const m of d.mustFix.reducedMotion) expect(m).toMatch(/@-?\d+,-?\d+$/);
    expect(d.advisory.reducedMotionScript[0]).toMatch(/@-?\d+,-?\d+$/);
  }, 120_000);

  it("There is an upper limit for the screenshot directory: the ones from one day ago will be cleared, and the most recent N ones will be kept within a day, and other people’s directories will not be left unchanged.", async () => {
    const { sweepShots } = await import(pathToFileURL(join(scripts, "audit.mjs")).href);
    const dir = mkdtempSync(join(tmpdir(), "pixcode-design-shots-"));
    try {
      const old = join(dir, "design-audit-old");
      mkdirSync(old);
      const then = (Date.now() - 3 * 864e5) / 1000;
      utimesSync(old, then, then);
      const fresh = ["design-audit-a", "design-audit-b", "design-audit-c"].map((n) => join(dir, n));
      fresh.forEach((d, i) => { mkdirSync(d); const t = (Date.now() - (3 - i) * 60_000) / 1000; utimesSync(d, t, t); });
      mkdirSync(join(dir, "someone-else"));
      expect(sweepShots(dir, 864e5, 2)).toBe(2);
      expect(existsSync(old)).toBe(false);
      expect(readdirSync(dir).sort()).toEqual(["design-audit-b", "design-audit-c", "someone-else"]);
      expect(sweepShots(join(dir, "gone"))).toBe(0);
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  });
});
