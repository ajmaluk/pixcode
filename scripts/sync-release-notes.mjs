#!/usr/bin/env node
// Keeps every published changelog surface in sync with docs/releases/changelog.json.
//
// Authored source: docs/releases/changelog.json
// Generated (checked in):
//   CHANGELOG.md
//   packages/shared/src/release-notes.generated.ts
//   site/src/data/changelog.generated.ts
//
// Usage:
//   node scripts/sync-release-notes.mjs           write generated files
//   node scripts/sync-release-notes.mjs --check   fail when a generated file is stale
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const repoRoot = join(here, "..");
export const sourcePath = join(repoRoot, "docs/releases/changelog.json");

const GENERATED = [
  {
    path: join(repoRoot, "CHANGELOG.md"),
    render: renderChangelogMarkdown,
  },
  {
    path: join(repoRoot, "packages/shared/src/release-notes.generated.ts"),
    render: (data) => renderTypeScript(data, "shared"),
  },
  {
    path: join(repoRoot, "site/src/data/changelog.generated.ts"),
    render: (data) => renderTypeScript(data, "site"),
  },
];

const SECTION_ORDER = ["features", "improvements", "fixes"];
const SECTION_TITLES = {
  features: "Features",
  improvements: "Improvements",
  fixes: "Fixes",
};
const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function fail(message) {
  throw new Error(message);
}

function requireText(value, label) {
  if (typeof value !== "string" || value.trim() === "") {
    fail(`${label} must be a non-empty string.`);
  }
  return value.trim();
}

function numericVersion(version) {
  const [major, minor, patch] = version.split(/[.+-]/, 3).map(Number);
  return major * 1_000_000 + minor * 1_000 + patch;
}

export function validateChangelog(data) {
  if (!data || typeof data !== "object" || !Array.isArray(data.versions)) {
    fail("changelog.json must contain a versions array.");
  }
  if (data.versions.length === 0) fail("changelog.json must contain at least one version.");
  const seen = new Set();
  let previousRank = Number.POSITIVE_INFINITY;
  return data.versions.map((entry, index) => {
    const label = `versions[${index}]`;
    if (!entry || typeof entry !== "object") fail(`${label} must be an object.`);
    const version = requireText(entry.version, `${label}.version`);
    if (!VERSION_PATTERN.test(version)) fail(`${label}.version is not a valid version.`);
    if (seen.has(version)) fail(`${label}.version ${version} is duplicated.`);
    seen.add(version);
    const rank = numericVersion(version);
    if (rank >= previousRank) {
      fail("changelog.json versions must be ordered newest to oldest.");
    }
    previousRank = rank;
    const date = requireText(entry.date, `${label}.date`);
    const parsedDate = Date.parse(`${date}T00:00:00Z`);
    if (
      !DATE_PATTERN.test(date) ||
      Number.isNaN(parsedDate) ||
      new Date(parsedDate).toISOString().slice(0, 10) !== date
    ) {
      fail(`${label}.date must be a real YYYY-MM-DD date.`);
    }
    const headline = requireText(entry.headline, `${label}.headline`);
    const summary = requireText(entry.summary, `${label}.summary`);
    if (!Array.isArray(entry.sections) || entry.sections.length === 0) {
      fail(`${label}.sections must contain at least one section.`);
    }
    const kinds = new Set();
    const sections = entry.sections.map((section, sectionIndex) => {
      const sectionLabel = `${label}.sections[${sectionIndex}]`;
      if (!section || typeof section !== "object") fail(`${sectionLabel} must be an object.`);
      if (!SECTION_ORDER.includes(section.kind)) {
        fail(`${sectionLabel}.kind must be one of ${SECTION_ORDER.join(", ")}.`);
      }
      if (kinds.has(section.kind)) fail(`${label} repeats the ${section.kind} section.`);
      kinds.add(section.kind);
      if (!Array.isArray(section.items) || section.items.length === 0) {
        fail(`${sectionLabel}.items must contain at least one item.`);
      }
      const items = section.items.map((item, itemIndex) =>
        requireText(item, `${sectionLabel}.items[${itemIndex}]`),
      );
      return { items, kind: section.kind };
    });
    sections.sort(
      (left, right) => SECTION_ORDER.indexOf(left.kind) - SECTION_ORDER.indexOf(right.kind),
    );
    return { date, headline, sections, summary, version };
  });
}

function renderChangelogMarkdown(data) {
  const lines = [
    "# Changelog",
    "",
    "All notable changes to PixCode are documented in this file. The format is based on",
    "[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). This file is generated from",
    "`docs/releases/changelog.json` by `pnpm release-notes:sync`; edit the JSON instead.",
    "",
  ];
  for (const entry of validateChangelog(data)) {
    lines.push(`## [${entry.version}] - ${entry.date}`, "", `### ${entry.headline}`, "");
    lines.push(entry.summary, "");
    for (const section of entry.sections) {
      lines.push(`#### ${SECTION_TITLES[section.kind]}`, "");
      for (const item of section.items) lines.push(`- ${item}`);
      lines.push("");
    }
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

function renderTypeScript(data, target) {
  const entries = validateChangelog(data);
  const header = [
    "/* eslint-disable max-lines -- Generated release notes data; edit docs/releases/changelog.json instead. */",
    "// Generated by scripts/sync-release-notes.mjs from docs/releases/changelog.json.",
    "// Do not edit by hand.",
    "",
    'export type ReleaseNoteKind = "features" | "improvements" | "fixes";',
    "",
    "export interface ReleaseNoteSection {",
    "  kind: ReleaseNoteKind;",
    "  items: readonly string[];",
    "}",
    "",
    "export interface ReleaseNoteEntry {",
    "  version: string;",
    "  date: string;",
    "  headline: string;",
    "  summary: string;",
    "  sections: readonly ReleaseNoteSection[];",
    "}",
    "",
  ];
  const body = `export const RELEASE_NOTES: readonly ReleaseNoteEntry[] = ${JSON.stringify(
    entries,
    null,
    2,
  )};\n`;
  const footer =
    target === "shared"
      ? "\nexport function getReleaseNotes(version: string): ReleaseNoteEntry | null {\n  return RELEASE_NOTES.find((entry) => entry.version === version) ?? null;\n}\n"
      : "\n";
  return `${header.join("\n")}${body}${footer}`;
}

export async function loadChangelog() {
  const raw = await readFile(sourcePath, "utf8");
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    fail(`changelog.json is not valid JSON: ${error instanceof Error ? error.message : error}`);
  }
  return parsed;
}

export async function buildGeneratedFiles() {
  const data = await loadChangelog();
  const rootPackage = JSON.parse(await readFile(join(repoRoot, "package.json"), "utf8"));
  const versions = validateChangelog(data);
  if (versions[0].version !== rootPackage.version) {
    fail(
      `Newest changelog version ${versions[0].version} does not match package.json version ${rootPackage.version}.`,
    );
  }
  return Promise.all(
    GENERATED.map(async (target) => ({
      content: target.render(data),
      path: target.path,
    })),
  );
}

export async function checkGeneratedFiles() {
  const files = await buildGeneratedFiles();
  const stale = [];
  for (const file of files) {
    const current = await readFile(file.path, "utf8").catch(() => null);
    if (current !== file.content) stale.push(relative(repoRoot, file.path));
  }
  return stale;
}

async function main() {
  if (process.argv.includes("--check")) {
    const stale = await checkGeneratedFiles();
    if (stale.length > 0) {
      console.error(`Release notes are stale: ${stale.join(", ")}`);
      console.error("Run `pnpm release-notes:sync` and commit the generated files.");
      process.exitCode = 1;
      return;
    }
    console.log("Release notes are in sync.");
    return;
  }
  const files = await buildGeneratedFiles();
  for (const file of files) {
    await writeFile(file.path, file.content);
    console.log(`[release-notes] wrote ${relative(repoRoot, file.path)}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
